import { randomUUID } from 'node:crypto';
import { ACHIEVEMENTS, getPlayerRank } from './shared/data/achievementsData';
import {
  DAILY_CHALLENGE_XP_BY_DIFFICULTY,
  getDailyChallengeForDate,
  toPlayableLevelConfig,
} from './shared/data/dailyChallengesData';
import {
  applySolveToDailyMissions,
  createDailyMissionsState,
  normalizeDailyMissionsState,
} from './shared/data/dailyMissionsData';
import { GAMES_DATA } from './shared/data/gamesData';
import {
  ActivityEntry,
  AchievementDefinition,
  CompletedLevelRecord,
  DailyChallengeCompletionRecord,
  DailyChallengeDifficulty,
  DailyChallengeGameId,
  DailyMissionDefinition,
  DailyMissionsState,
  Direction,
  EscapeCommandType,
  GameId,
  GameMeta,
  LevelConfig,
  LevelSubmissionProof,
  PlayerProgress,
} from './shared/types/game';
import {
  calculateLevelScore,
  calculateXpForStars,
  computeNextDailyStreak,
  computeNextWeeklyStats,
  getCanonicalUtcWeekKey,
  getPreviousDateKey,
} from './shared/utils/scoring';

/**
 * Authoritative Daily Mission Timezone Policy:
 * All Daily Missions operate strictly on UTC calendar days (00:00:00Z reset).
 * The Cloud Functions backend NEVER trusts client-supplied dateKey values;
 * mission boundaries are derived solely from the server clock (now).
 */
export const SERVER_MISSION_TIMEZONE = 'UTC' as const;

export const ALLOWED_GAME_IDS: readonly GameId[] = [
  'bug-hunter',
  'output-master',
  'code-jumble',
  'missing-code',
  'algorithm-escape',
];

const ALLOWED_GAME_ID_SET = new Set<string>(ALLOWED_GAME_IDS);

export const MAX_REQUEST_BODY_BYTES = 16_384;
export const MAX_TIME_SEC = 86_400; // 24 hours
export const MAX_MISTAKES = 500;
export const MIN_VERIFIED_SOLVE_SEC = 2;
export const UNVERIFIED_ATTEMPT_FALLBACK_SEC = 30;

export class HttpAppError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const WRONG_SUBMISSION_TYPES = [
  'wrong_line',
  'wrong_fix',
  'wrong_output',
  'wrong_order',
  'wrong_blanks',
  'escape_failed',
  'wrong_submission',
] as const;

export type WrongSubmissionType = (typeof WRONG_SUBMISSION_TYPES)[number];

const WRONG_SUBMISSION_TYPE_SET = new Set<string>(WRONG_SUBMISSION_TYPES);

export interface ServerCompleteLevelRequest {
  gameId: GameId;
  levelId: string;
  attemptId?: string;
  timeSec: number;
  mistakes: number;
  hintUsed: boolean;
  requestId?: string;
  proof: LevelSubmissionProof;
}

export interface ServerStartAttemptRequest {
  gameId: GameId;
  levelId: string;
}

export interface ServerIncorrectSubmissionRequest {
  gameId: GameId;
  levelId: string;
  attemptId: string;
  eventId: string;
  submissionType: WrongSubmissionType;
}

export interface ServerAttemptHintRequest {
  gameId: GameId;
  levelId: string;
  attemptId: string;
  eventId: string;
}

export type AttemptSessionStatus = 'active' | 'completed';

export interface AttemptHistoryEntry {
  attemptId: string;
  startedAtMs: number;
  completedAtMs: number;
  failedSubmissions: number;
  hintsUsed: number;
}

export interface ServerAttemptSession {
  attemptId?: string;
  uid?: string;
  gameId?: GameId;
  levelId: string;
  startedAtMs: number;
  failedSubmissions: number;
  hintsUsed?: number;
  lifetimeFailedSubmissions?: number;
  lifetimeHintsUsed?: number;
  restartCount?: number;
  completedCount?: number;
  status?: AttemptSessionStatus;
  lastFailedAtMs?: number | null;
  lastCompletedAtMs?: number | null;
  attemptHistory?: AttemptHistoryEntry[];
}

export interface ServerAttemptEventDoc {
  eventId: string;
  uid: string;
  gameId: GameId;
  levelId: string;
  attemptId: string;
  kind: 'incorrect_submission' | 'hint_used';
  submissionType?: WrongSubmissionType;
  createdAtMs: number;
}

export function generateServerAttemptId(): string {
  return `att_${randomUUID().replace(/-/g, '')}`;
}

function normalizeAttemptHistory(raw: unknown): AttemptHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const entries: AttemptHistoryEntry[] = [];
  for (const item of raw) {
    if (!isPlainObject(item)) continue;
    const attemptId =
      typeof item.attemptId === 'string' && item.attemptId.trim()
        ? item.attemptId.trim().slice(0, 128)
        : '';
    if (!attemptId) continue;
    entries.push({
      attemptId,
      startedAtMs:
        typeof item.startedAtMs === 'number' && Number.isFinite(item.startedAtMs) && item.startedAtMs >= 0
          ? Math.round(item.startedAtMs)
          : 0,
      completedAtMs:
        typeof item.completedAtMs === 'number' && Number.isFinite(item.completedAtMs) && item.completedAtMs >= 0
          ? Math.round(item.completedAtMs)
          : 0,
      failedSubmissions:
        typeof item.failedSubmissions === 'number' &&
        Number.isFinite(item.failedSubmissions) &&
        item.failedSubmissions >= 0
          ? Math.round(item.failedSubmissions)
          : 0,
      hintsUsed:
        typeof item.hintsUsed === 'number' && Number.isFinite(item.hintsUsed) && item.hintsUsed >= 0
          ? Math.round(item.hintsUsed)
          : 0,
    });
  }
  return entries.slice(-20);
}

export function normalizeAttemptSessionDoc(
  raw: unknown,
  fallbackLevelId: string
): ServerAttemptSession | null {
  if (!isPlainObject(raw)) return null;

  const attemptId =
    typeof raw.attemptId === 'string' && raw.attemptId.trim()
      ? raw.attemptId.trim().slice(0, 128)
      : undefined;

  const levelId =
    typeof raw.levelId === 'string' && raw.levelId.trim()
      ? raw.levelId.trim()
      : fallbackLevelId;

  const startedAtMs =
    typeof raw.startedAtMs === 'number' && Number.isFinite(raw.startedAtMs) && raw.startedAtMs > 0
      ? raw.startedAtMs
      : 0;

  const failedSubmissions =
    typeof raw.failedSubmissions === 'number' &&
    Number.isFinite(raw.failedSubmissions) &&
    raw.failedSubmissions >= 0
      ? Math.round(raw.failedSubmissions)
      : 0;

  const hintsUsed =
    typeof raw.hintsUsed === 'number' && Number.isFinite(raw.hintsUsed) && raw.hintsUsed >= 0
      ? Math.round(raw.hintsUsed)
      : 0;

  const rawLifetime =
    typeof raw.lifetimeFailedSubmissions === 'number' &&
    Number.isFinite(raw.lifetimeFailedSubmissions) &&
    raw.lifetimeFailedSubmissions >= 0
      ? Math.round(raw.lifetimeFailedSubmissions)
      : 0;

  const rawLifetimeHints =
    typeof raw.lifetimeHintsUsed === 'number' &&
    Number.isFinite(raw.lifetimeHintsUsed) &&
    raw.lifetimeHintsUsed >= 0
      ? Math.round(raw.lifetimeHintsUsed)
      : 0;

  const restartCount =
    typeof raw.restartCount === 'number' && Number.isFinite(raw.restartCount) && raw.restartCount >= 0
      ? Math.round(raw.restartCount)
      : 0;

  const completedCount =
    typeof raw.completedCount === 'number' &&
    Number.isFinite(raw.completedCount) &&
    raw.completedCount >= 0
      ? Math.round(raw.completedCount)
      : 0;

  const status: AttemptSessionStatus = raw.status === 'completed' ? 'completed' : 'active';

  return {
    ...(attemptId ? { attemptId } : {}),
    ...(typeof raw.uid === 'string' ? { uid: raw.uid } : {}),
    ...(typeof raw.gameId === 'string' ? { gameId: raw.gameId as GameId } : {}),
    levelId,
    startedAtMs,
    failedSubmissions,
    hintsUsed,
    lifetimeFailedSubmissions: Math.max(failedSubmissions, rawLifetime),
    lifetimeHintsUsed: Math.max(hintsUsed, rawLifetimeHints),
    restartCount,
    completedCount,
    status,
    lastFailedAtMs:
      typeof raw.lastFailedAtMs === 'number' && Number.isFinite(raw.lastFailedAtMs)
        ? raw.lastFailedAtMs
        : null,
    lastCompletedAtMs:
      typeof raw.lastCompletedAtMs === 'number' && Number.isFinite(raw.lastCompletedAtMs)
        ? raw.lastCompletedAtMs
        : null,
    attemptHistory: normalizeAttemptHistory(raw.attemptHistory),
  };
}

/**
 * Transitions attempt state on start/restart/retry:
 * - While an attempt is still 'active' (unresolved), restarting NEVER resets failedSubmissions
 *   or hintsUsed to 0, keeps the same attemptId, and NEVER rewinds an already-established startedAtMs clock.
 * - Only after a prior verified completion ('completed') does starting a retry begin a fresh
 *   attempt (new attemptId, fresh timer, fresh run counters) while preserving historical records.
 */
export function buildNextAttemptSessionOnStart(params: {
  existing: ServerAttemptSession | null;
  uid: string;
  gameId: GameId;
  levelId: string;
  nowMs: number;
  newAttemptId?: string;
}): ServerAttemptSession {
  const { existing, uid, gameId, levelId, nowMs } = params;
  const freshAttemptId = params.newAttemptId ?? generateServerAttemptId();

  if (!existing) {
    return {
      attemptId: freshAttemptId,
      uid,
      gameId,
      levelId,
      startedAtMs: nowMs,
      failedSubmissions: 0,
      hintsUsed: 0,
      lifetimeFailedSubmissions: 0,
      lifetimeHintsUsed: 0,
      restartCount: 0,
      completedCount: 0,
      status: 'active',
      lastFailedAtMs: null,
      lastCompletedAtMs: null,
      attemptHistory: [],
    };
  }

  const prevLifetime = Math.max(
    existing.lifetimeFailedSubmissions ?? 0,
    existing.failedSubmissions
  );
  const prevLifetimeHints = Math.max(
    existing.lifetimeHintsUsed ?? 0,
    existing.hintsUsed ?? 0
  );
  const history = existing.attemptHistory ?? [];

  if (existing.status === 'completed') {
    return {
      attemptId: freshAttemptId,
      uid,
      gameId,
      levelId,
      startedAtMs: nowMs,
      failedSubmissions: 0,
      hintsUsed: 0,
      lifetimeFailedSubmissions: prevLifetime,
      lifetimeHintsUsed: prevLifetimeHints,
      restartCount: existing.restartCount ?? 0,
      completedCount: existing.completedCount ?? 0,
      status: 'active',
      lastFailedAtMs: existing.lastFailedAtMs ?? null,
      lastCompletedAtMs: existing.lastCompletedAtMs ?? null,
      attemptHistory: history,
    };
  }

  const preservedStart =
    existing.startedAtMs > 0 && existing.startedAtMs <= nowMs ? existing.startedAtMs : nowMs;

  return {
    attemptId: existing.attemptId || freshAttemptId,
    uid,
    gameId,
    levelId,
    startedAtMs: preservedStart,
    failedSubmissions: existing.failedSubmissions,
    hintsUsed: existing.hintsUsed ?? 0,
    lifetimeFailedSubmissions: prevLifetime,
    lifetimeHintsUsed: prevLifetimeHints,
    restartCount: (existing.restartCount ?? 0) + 1,
    completedCount: existing.completedCount ?? 0,
    status: 'active',
    lastFailedAtMs: existing.lastFailedAtMs ?? null,
    lastCompletedAtMs: existing.lastCompletedAtMs ?? null,
    attemptHistory: history,
  };
}

export function buildAttemptSessionOnFailure(params: {
  existing: ServerAttemptSession | null;
  uid: string;
  gameId: GameId;
  levelId: string;
  nowMs: number;
}): ServerAttemptSession {
  const { existing, uid, gameId, levelId, nowMs } = params;
  const activeExisting = existing && existing.status !== 'completed' ? existing : null;
  const baseFailed = activeExisting ? activeExisting.failedSubmissions : 0;
  const baseHints = activeExisting ? (activeExisting.hintsUsed ?? 0) : 0;
  const prevLifetime = existing
    ? Math.max(existing.lifetimeFailedSubmissions ?? 0, existing.failedSubmissions)
    : 0;
  const prevLifetimeHints = existing
    ? Math.max(existing.lifetimeHintsUsed ?? 0, existing.hintsUsed ?? 0)
    : 0;
  const preservedStart =
    activeExisting && activeExisting.startedAtMs > 0
      ? activeExisting.startedAtMs
      : 0;

  return {
    attemptId: activeExisting?.attemptId || generateServerAttemptId(),
    uid,
    gameId,
    levelId,
    startedAtMs: preservedStart,
    failedSubmissions: baseFailed + 1,
    hintsUsed: baseHints,
    lifetimeFailedSubmissions: prevLifetime + 1,
    lifetimeHintsUsed: prevLifetimeHints,
    restartCount: existing?.restartCount ?? 0,
    completedCount: existing?.completedCount ?? 0,
    status: 'active',
    lastFailedAtMs: nowMs,
    lastCompletedAtMs: existing?.lastCompletedAtMs ?? null,
    attemptHistory: existing?.attemptHistory ?? [],
  };
}

export function buildAttemptSessionOnCompletion(params: {
  existing: ServerAttemptSession | null;
  uid: string;
  gameId: GameId;
  levelId: string;
  nowMs: number;
}): ServerAttemptSession {
  const { existing, uid, gameId, levelId, nowMs } = params;
  const prevLifetime = existing
    ? Math.max(existing.lifetimeFailedSubmissions ?? 0, existing.failedSubmissions)
    : 0;
  const prevLifetimeHints = existing
    ? Math.max(existing.lifetimeHintsUsed ?? 0, existing.hintsUsed ?? 0)
    : 0;
  const runStartedAt =
    existing && existing.startedAtMs > 0 ? existing.startedAtMs : nowMs;
  const runFailed = existing ? existing.failedSubmissions : 0;
  const runHints = existing ? (existing.hintsUsed ?? 0) : 0;
  const runAttemptId = existing?.attemptId || generateServerAttemptId();

  const nextHistory: AttemptHistoryEntry[] = [
    ...(existing?.attemptHistory ?? []),
    {
      attemptId: runAttemptId,
      startedAtMs: runStartedAt,
      completedAtMs: nowMs,
      failedSubmissions: runFailed,
      hintsUsed: runHints,
    },
  ].slice(-20);

  return {
    attemptId: runAttemptId,
    uid,
    gameId,
    levelId,
    startedAtMs: runStartedAt,
    failedSubmissions: 0,
    hintsUsed: 0,
    lifetimeFailedSubmissions: prevLifetime,
    lifetimeHintsUsed: prevLifetimeHints,
    restartCount: existing?.restartCount ?? 0,
    completedCount: (existing?.completedCount ?? 0) + 1,
    status: 'completed',
    lastFailedAtMs: existing?.lastFailedAtMs ?? null,
    lastCompletedAtMs: nowMs,
    attemptHistory: nextHistory,
  };
}

/**
 * Pure atomic state transition for recording an incorrect submission event.
 * - Rejects missing/completed attempt sessions or mismatched attemptIds (prevents fabricated attempt bypasses).
 * - Deduplicates repeated/replayed eventIds idempotently without double-counting.
 * - Rejects reusing the same eventId across different levels, games, or attempts.
 */
export function applyIncorrectSubmissionEvent(params: {
  existingAttempt: ServerAttemptSession | null;
  existingEvent: Record<string, unknown> | null;
  uid: string;
  gameId: GameId;
  levelId: string;
  attemptId: string;
  eventId: string;
  submissionType: WrongSubmissionType;
  nowMs: number;
}): {
  nextAttempt: ServerAttemptSession;
  nextEventDoc: ServerAttemptEventDoc | null;
  duplicate: boolean;
} {
  const {
    existingAttempt,
    existingEvent,
    uid,
    gameId,
    levelId,
    attemptId,
    eventId,
    submissionType,
    nowMs,
  } = params;

  if (existingEvent) {
    if (
      existingEvent.uid !== uid ||
      existingEvent.gameId !== gameId ||
      existingEvent.levelId !== levelId ||
      existingEvent.attemptId !== attemptId ||
      existingEvent.kind !== 'incorrect_submission'
    ) {
      throw new HttpAppError(
        409,
        'EVENT_ID_CONFLICT',
        'eventId was already used for a different attempt, level, or event kind.'
      );
    }

    const currentAttempt =
      existingAttempt ??
      {
        attemptId,
        uid,
        gameId,
        levelId,
        startedAtMs: nowMs,
        failedSubmissions: 1,
        hintsUsed: 0,
        lifetimeFailedSubmissions: 1,
        lifetimeHintsUsed: 0,
        restartCount: 0,
        completedCount: 0,
        status: 'active',
        lastFailedAtMs: nowMs,
        lastCompletedAtMs: null,
        attemptHistory: [],
      };

    return {
      nextAttempt: currentAttempt,
      nextEventDoc: null,
      duplicate: true,
    };
  }

  if (!existingAttempt || !existingAttempt.attemptId || existingAttempt.status !== 'active') {
    throw new HttpAppError(
      409,
      'ATTEMPT_NOT_ACTIVE',
      'No active attempt session exists for this level. Start or retry the level first.'
    );
  }

  if (
    existingAttempt.attemptId !== attemptId ||
    (existingAttempt.gameId && existingAttempt.gameId !== gameId) ||
    existingAttempt.levelId !== levelId
  ) {
    throw new HttpAppError(
      409,
      'ATTEMPT_MISMATCH',
      'Provided attemptId does not match the active server attempt session.'
    );
  }

  const nextFailed = existingAttempt.failedSubmissions + 1;
  const nextLifetime =
    Math.max(existingAttempt.lifetimeFailedSubmissions ?? 0, existingAttempt.failedSubmissions) + 1;

  const nextAttempt: ServerAttemptSession = {
    ...existingAttempt,
    uid,
    gameId,
    levelId,
    failedSubmissions: nextFailed,
    lifetimeFailedSubmissions: nextLifetime,
    lastFailedAtMs: nowMs,
    status: 'active',
  };

  return {
    nextAttempt,
    nextEventDoc: {
      eventId,
      uid,
      gameId,
      levelId,
      attemptId,
      kind: 'incorrect_submission',
      submissionType,
      createdAtMs: nowMs,
    },
    duplicate: false,
  };
}

/**
 * Pure atomic state transition for recording server-observed hint usage on the active attempt.
 */
export function applyAttemptHintEvent(params: {
  existingAttempt: ServerAttemptSession | null;
  existingEvent: Record<string, unknown> | null;
  uid: string;
  gameId: GameId;
  levelId: string;
  attemptId: string;
  eventId: string;
  nowMs: number;
}): {
  nextAttempt: ServerAttemptSession;
  nextEventDoc: ServerAttemptEventDoc | null;
  duplicate: boolean;
} {
  const { existingAttempt, existingEvent, uid, gameId, levelId, attemptId, eventId, nowMs } =
    params;

  if (existingEvent) {
    if (
      existingEvent.uid !== uid ||
      existingEvent.gameId !== gameId ||
      existingEvent.levelId !== levelId ||
      existingEvent.attemptId !== attemptId ||
      existingEvent.kind !== 'hint_used'
    ) {
      throw new HttpAppError(
        409,
        'EVENT_ID_CONFLICT',
        'eventId was already used for a different attempt, level, or event kind.'
      );
    }

    const currentAttempt =
      existingAttempt ??
      {
        attemptId,
        uid,
        gameId,
        levelId,
        startedAtMs: nowMs,
        failedSubmissions: 0,
        hintsUsed: 1,
        lifetimeFailedSubmissions: 0,
        lifetimeHintsUsed: 1,
        restartCount: 0,
        completedCount: 0,
        status: 'active',
        lastFailedAtMs: null,
        lastCompletedAtMs: null,
        attemptHistory: [],
      };

    return {
      nextAttempt: currentAttempt,
      nextEventDoc: null,
      duplicate: true,
    };
  }

  if (!existingAttempt || !existingAttempt.attemptId || existingAttempt.status !== 'active') {
    throw new HttpAppError(
      409,
      'ATTEMPT_NOT_ACTIVE',
      'No active attempt session exists for this level. Start or retry the level first.'
    );
  }

  if (
    existingAttempt.attemptId !== attemptId ||
    (existingAttempt.gameId && existingAttempt.gameId !== gameId) ||
    existingAttempt.levelId !== levelId
  ) {
    throw new HttpAppError(
      409,
      'ATTEMPT_MISMATCH',
      'Provided attemptId does not match the active server attempt session.'
    );
  }

  const nextHints = (existingAttempt.hintsUsed ?? 0) + 1;
  const nextLifetimeHints =
    Math.max(existingAttempt.lifetimeHintsUsed ?? 0, existingAttempt.hintsUsed ?? 0) + 1;

  return {
    nextAttempt: {
      ...existingAttempt,
      uid,
      gameId,
      levelId,
      hintsUsed: nextHints,
      lifetimeHintsUsed: nextLifetimeHints,
      status: 'active',
    },
    nextEventDoc: {
      eventId,
      uid,
      gameId,
      levelId,
      attemptId,
      kind: 'hint_used',
      createdAtMs: nowMs,
    },
    duplicate: false,
  };
}

export interface ServerUserProgressDoc extends PlayerProgress {
  uid: string;
  displayName: string;
  email: string;
  currentGameId: GameId;
  currentLevelId: string;
  dailyMissions: DailyMissionsState;
}

export interface ServerLeaderboardDoc {
  uid: string;
  displayName: string;
  totalXp: number;
  solvedCount: number;
  rankTitle: string;
  streakDays: number;
  specialty: string;
}

export interface ServerWeeklyLeaderboardDoc {
  uid: string;
  displayName: string;
  weekKey: string;
  weeklyXp: number;
  weeklySolvedCount: number;
  rankTitle: string;
  streakDays: number;
  specialty: string;
}

const VALID_DIRECTIONS = new Set<Direction>(['N', 'E', 'S', 'W']);

const DIR_DELTA: Record<Direction, { dx: number; dy: number }> = {
  N: { dx: 0, dy: -1 },
  E: { dx: 1, dy: 0 },
  S: { dx: 0, dy: 1 },
  W: { dx: -1, dy: 0 },
};

function turnLeft(dir: Direction): Direction {
  const order: Direction[] = ['N', 'W', 'S', 'E'];
  return order[(order.indexOf(dir) + 1) % 4];
}

function turnRight(dir: Direction): Direction {
  const order: Direction[] = ['N', 'E', 'S', 'W'];
  return order[(order.indexOf(dir) + 1) % 4];
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

/**
 * Returns the authoritative UTC date key (YYYY-MM-DD) from the server clock.
 */
export function getCanonicalUtcDateKey(now: Date = new Date()): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Monotonic UTC date resolver that prevents cross-date mission rollback.
 * Ignores any client-provided dateKey completely.
 */
export function resolveAuthoritativeMissionDateKey(
  existingMissionState: unknown,
  now: Date = new Date()
): string {
  const serverUtcDate = getCanonicalUtcDateKey(now);
  if (isPlainObject(existingMissionState) && typeof existingMissionState.date === 'string') {
    const storedDate = existingMissionState.date;
    if (/^\d{4}-\d{2}-\d{2}$/.test(storedDate) && storedDate > serverUtcDate) {
      // Never roll back from a later date if server clock jitter occurs
      return storedDate;
    }
  }
  return serverUtcDate;
}

function assertValidGameAndLevelIds(gameId: unknown, levelId: unknown): { gameId: GameId; levelId: string } {
  if (typeof gameId !== 'string' || !ALLOWED_GAME_ID_SET.has(gameId)) {
    throw new HttpAppError(
      400,
      'INVALID_GAME',
      `Invalid gameId. Must be one of: ${ALLOWED_GAME_IDS.join(', ')}.`
    );
  }

  if (
    typeof levelId !== 'string' ||
    levelId.trim().length < 1 ||
    levelId.trim().length > 64 ||
    !/^[a-z0-9-]+$/.test(levelId.trim())
  ) {
    throw new HttpAppError(
      400,
      'INVALID_LEVEL',
      'levelId must be a valid identifier (1-64 lowercase alphanumeric/hyphen characters).'
    );
  }

  const trimmedLevelId = levelId.trim();
  const game = GAMES_DATA.find((g) => g.id === gameId);
  const level = game?.levels.find((l) => l.id === trimmedLevelId);
  if (!game || !level) {
    throw new HttpAppError(
      400,
      'INVALID_LEVEL',
      `Unknown levelId ${trimmedLevelId} for game ${gameId}.`
    );
  }

  return { gameId: game.id, levelId: level.id };
}

function assertValidOpaqueId(value: unknown, code: string, fieldName: string): string {
  if (
    typeof value !== 'string' ||
    value.length < 8 ||
    value.length > 128 ||
    !/^[a-zA-Z0-9_-]+$/.test(value)
  ) {
    throw new HttpAppError(
      400,
      code,
      `${fieldName} must be an 8-128 character alphanumeric/hyphen/underscore string.`
    );
  }
  return value;
}

function assertJsonPayloadObject(rawBody: unknown): Record<string, unknown> {
  if (!isPlainObject(rawBody)) {
    throw new HttpAppError(400, 'INVALID_PAYLOAD', 'Request body must be a JSON object.');
  }

  let serializedBytes = 0;
  try {
    serializedBytes = Buffer.byteLength(JSON.stringify(rawBody), 'utf8');
  } catch {
    throw new HttpAppError(400, 'INVALID_PAYLOAD', 'Request payload could not be serialized.');
  }
  if (serializedBytes > MAX_REQUEST_BODY_BYTES) {
    throw new HttpAppError(
      413,
      'PAYLOAD_TOO_LARGE',
      `Request payload exceeds maximum allowed size of ${MAX_REQUEST_BODY_BYTES} bytes.`
    );
  }
  return rawBody;
}

export function validateStartAttemptPayload(rawBody: unknown): ServerStartAttemptRequest {
  const body = assertJsonPayloadObject(rawBody);
  return assertValidGameAndLevelIds(body.gameId, body.levelId);
}

export function validateIncorrectSubmissionPayload(
  rawBody: unknown
): ServerIncorrectSubmissionRequest {
  const body = assertJsonPayloadObject(rawBody);
  const { gameId, levelId } = assertValidGameAndLevelIds(body.gameId, body.levelId);
  const attemptId = assertValidOpaqueId(body.attemptId, 'INVALID_ATTEMPT_ID', 'attemptId');
  const eventId = assertValidOpaqueId(body.eventId, 'INVALID_EVENT_ID', 'eventId');

  const rawType = body.submissionType ?? 'wrong_submission';
  if (typeof rawType !== 'string' || !WRONG_SUBMISSION_TYPE_SET.has(rawType)) {
    throw new HttpAppError(
      400,
      'INVALID_SUBMISSION_TYPE',
      `submissionType must be one of: ${WRONG_SUBMISSION_TYPES.join(', ')}.`
    );
  }

  return {
    gameId,
    levelId,
    attemptId,
    eventId,
    submissionType: rawType as WrongSubmissionType,
  };
}

export function validateAttemptHintPayload(rawBody: unknown): ServerAttemptHintRequest {
  const body = assertJsonPayloadObject(rawBody);
  const { gameId, levelId } = assertValidGameAndLevelIds(body.gameId, body.levelId);
  const attemptId = assertValidOpaqueId(body.attemptId, 'INVALID_ATTEMPT_ID', 'attemptId');
  const eventId = assertValidOpaqueId(body.eventId, 'INVALID_EVENT_ID', 'eventId');
  return { gameId, levelId, attemptId, eventId };
}

/**
 * Validates and normalizes the incoming completeLevel payload with strict
 * field types, bounds, proof size limits, and allowed game IDs.
 * Any client-supplied dateKey, xp, score, or stars fields are ignored/rejected.
 */
export function validateCompleteLevelPayload(rawBody: unknown): ServerCompleteLevelRequest {
  const body = assertJsonPayloadObject(rawBody);
  const { gameId, levelId, attemptId, timeSec, mistakes, hintUsed, requestId, proof } = body;

  const validatedIds = assertValidGameAndLevelIds(gameId, levelId);

  let cleanAttemptId: string | undefined;
  if (attemptId !== undefined) {
    cleanAttemptId = assertValidOpaqueId(attemptId, 'INVALID_ATTEMPT_ID', 'attemptId');
  }

  const normalizedTimeSec = timeSec === undefined ? 0 : timeSec;
  if (
    typeof normalizedTimeSec !== 'number' ||
    !Number.isFinite(normalizedTimeSec) ||
    normalizedTimeSec < 0 ||
    normalizedTimeSec > MAX_TIME_SEC
  ) {
    throw new HttpAppError(
      400,
      'INVALID_TIME_SEC',
      `timeSec must be a finite number between 0 and ${MAX_TIME_SEC}.`
    );
  }

  const normalizedMistakes = mistakes === undefined ? 0 : mistakes;
  if (
    typeof normalizedMistakes !== 'number' ||
    !Number.isInteger(normalizedMistakes) ||
    normalizedMistakes < 0 ||
    normalizedMistakes > MAX_MISTAKES
  ) {
    throw new HttpAppError(
      400,
      'INVALID_MISTAKES',
      `mistakes must be an integer between 0 and ${MAX_MISTAKES}.`
    );
  }

  const normalizedHintUsed = hintUsed === undefined ? false : hintUsed;
  if (typeof normalizedHintUsed !== 'boolean') {
    throw new HttpAppError(400, 'INVALID_HINT_FLAG', 'hintUsed must be a boolean.');
  }

  let cleanRequestId: string | undefined;
  if (requestId !== undefined) {
    cleanRequestId = assertValidOpaqueId(requestId, 'INVALID_REQUEST_ID', 'requestId');
  }

  if (!isPlainObject(proof) || proof.kind !== validatedIds.gameId) {
    throw new HttpAppError(
      400,
      'INVALID_PROOF',
      'proof must be an object whose kind matches gameId.'
    );
  }

  validateProofStructure(validatedIds.gameId, proof);

  return {
    gameId: validatedIds.gameId,
    levelId: validatedIds.levelId,
    ...(cleanAttemptId ? { attemptId: cleanAttemptId } : {}),
    timeSec: Math.round(normalizedTimeSec),
    mistakes: normalizedMistakes,
    hintUsed: normalizedHintUsed,
    ...(cleanRequestId ? { requestId: cleanRequestId } : {}),
    proof: proof as unknown as LevelSubmissionProof,
  };
}

function validateProofStructure(gameId: GameId, proof: Record<string, unknown>): void {
  switch (gameId) {
    case 'bug-hunter': {
      if (
        typeof proof.bugLineIndex !== 'number' ||
        !Number.isInteger(proof.bugLineIndex) ||
        proof.bugLineIndex < 0 ||
        proof.bugLineIndex > 200
      ) {
        throw new HttpAppError(
          400,
          'INVALID_PROOF',
          'bug-hunter proof.bugLineIndex must be an integer between 0 and 200.'
        );
      }
      if (
        typeof proof.selectedFixId !== 'string' ||
        proof.selectedFixId.length < 1 ||
        proof.selectedFixId.length > 64
      ) {
        throw new HttpAppError(
          400,
          'INVALID_PROOF',
          'bug-hunter proof.selectedFixId must be a 1-64 character string.'
        );
      }
      return;
    }
    case 'output-master': {
      if (
        typeof proof.answer !== 'string' ||
        proof.answer.trim().length < 1 ||
        proof.answer.length > 512
      ) {
        throw new HttpAppError(
          400,
          'INVALID_PROOF',
          'output-master proof.answer must be a non-empty string of at most 512 characters.'
        );
      }
      return;
    }
    case 'code-jumble': {
      if (
        !Array.isArray(proof.lines) ||
        proof.lines.length < 1 ||
        proof.lines.length > 50 ||
        !proof.lines.every((line) => typeof line === 'string' && line.length <= 300)
      ) {
        throw new HttpAppError(
          400,
          'INVALID_PROOF',
          'code-jumble proof.lines must contain 1-50 strings of at most 300 characters each.'
        );
      }
      return;
    }
    case 'missing-code': {
      if (!isPlainObject(proof.filled)) {
        throw new HttpAppError(400, 'INVALID_PROOF', 'missing-code proof.filled must be a map.');
      }
      const entries = Object.entries(proof.filled);
      if (entries.length < 1 || entries.length > 20) {
        throw new HttpAppError(
          400,
          'INVALID_PROOF',
          'missing-code proof.filled must contain 1-20 blank entries.'
        );
      }
      for (const [key, val] of entries) {
        if (
          key.length < 1 ||
          key.length > 40 ||
          typeof val !== 'string' ||
          val.length > 128
        ) {
          throw new HttpAppError(
            400,
            'INVALID_PROOF',
            'missing-code proof.filled contains oversized key or non-string token.'
          );
        }
      }
      return;
    }
    case 'algorithm-escape': {
      if (
        !Array.isArray(proof.program) ||
        proof.program.length < 1 ||
        proof.program.length > 30
      ) {
        throw new HttpAppError(
          400,
          'INVALID_PROOF',
          'algorithm-escape proof.program must contain 1-30 command blocks.'
        );
      }
      for (const rawBlock of proof.program) {
        if (!isPlainObject(rawBlock) || typeof rawBlock.type !== 'string' || rawBlock.type.length > 32) {
          throw new HttpAppError(
            400,
            'INVALID_PROOF',
            'algorithm-escape proof.program contains an invalid command block.'
          );
        }
        if (rawBlock.uid !== undefined && (typeof rawBlock.uid !== 'string' || rawBlock.uid.length > 64)) {
          throw new HttpAppError(
            400,
            'INVALID_PROOF',
            'algorithm-escape block uid exceeds maximum length.'
          );
        }
        if (rawBlock.body !== undefined) {
          if (
            !Array.isArray(rawBlock.body) ||
            rawBlock.body.length > 10 ||
            !rawBlock.body.every((sub) => typeof sub === 'string' && sub.length <= 32)
          ) {
            throw new HttpAppError(
              400,
              'INVALID_PROOF',
              'algorithm-escape loop body is invalid or exceeds 10 instructions.'
            );
          }
        }
      }
      return;
    }
  }
}

const DAILY_CHALLENGE_GAME_ID_SET = new Set<string>([
  'bug-hunter',
  'output-master',
  'code-jumble',
  'missing-code',
]);

export interface ServerCompleteDailyChallengeRequest {
  challengeId: string;
  timeSec: number;
  mistakes: number;
  hintUsed: boolean;
  requestId?: string;
  proof: LevelSubmissionProof;
}

export function validateCompleteDailyChallengePayload(
  rawBody: unknown
): ServerCompleteDailyChallengeRequest {
  const body = assertJsonPayloadObject(rawBody);
  const { challengeId, timeSec, mistakes, hintUsed, requestId, proof } = body;

  if (
    typeof challengeId !== 'string' ||
    challengeId.trim().length < 1 ||
    challengeId.trim().length > 64 ||
    !/^[a-z0-9-]+$/.test(challengeId.trim())
  ) {
    throw new HttpAppError(
      400,
      'INVALID_DAILY_CHALLENGE',
      'challengeId must be a valid identifier (1-64 lowercase alphanumeric/hyphen characters).'
    );
  }

  const normalizedTimeSec = timeSec === undefined ? 0 : timeSec;
  if (
    typeof normalizedTimeSec !== 'number' ||
    !Number.isFinite(normalizedTimeSec) ||
    normalizedTimeSec < 0 ||
    normalizedTimeSec > MAX_TIME_SEC
  ) {
    throw new HttpAppError(
      400,
      'INVALID_TIME_SEC',
      `timeSec must be a finite number between 0 and ${MAX_TIME_SEC}.`
    );
  }

  const normalizedMistakes = mistakes === undefined ? 0 : mistakes;
  if (
    typeof normalizedMistakes !== 'number' ||
    !Number.isInteger(normalizedMistakes) ||
    normalizedMistakes < 0 ||
    normalizedMistakes > MAX_MISTAKES
  ) {
    throw new HttpAppError(
      400,
      'INVALID_MISTAKES',
      `mistakes must be an integer between 0 and ${MAX_MISTAKES}.`
    );
  }

  const normalizedHintUsed = hintUsed === undefined ? false : hintUsed;
  if (typeof normalizedHintUsed !== 'boolean') {
    throw new HttpAppError(400, 'INVALID_HINT_FLAG', 'hintUsed must be a boolean.');
  }

  let cleanRequestId: string | undefined;
  if (requestId !== undefined) {
    cleanRequestId = assertValidOpaqueId(requestId, 'INVALID_REQUEST_ID', 'requestId');
  }

  if (
    !isPlainObject(proof) ||
    typeof proof.kind !== 'string' ||
    !DAILY_CHALLENGE_GAME_ID_SET.has(proof.kind)
  ) {
    throw new HttpAppError(
      400,
      'INVALID_PROOF',
      'proof must be an object with a valid daily challenge puzzle kind.'
    );
  }

  validateProofStructure(proof.kind as GameId, proof);

  return {
    challengeId: challengeId.trim(),
    timeSec: Math.round(normalizedTimeSec),
    mistakes: normalizedMistakes,
    hintUsed: normalizedHintUsed,
    ...(cleanRequestId ? { requestId: cleanRequestId } : {}),
    proof: proof as unknown as LevelSubmissionProof,
  };
}

/**
 * Validates that a game's level catalog is strictly ordered 1..N without duplicates or gaps.
 */
export function assertValidGameLevelCatalog(gameLevels: LevelConfig[]): void {
  if (!Array.isArray(gameLevels) || gameLevels.length === 0) {
    throw new HttpAppError(500, 'INVALID_LEVEL_CATALOG', 'Game has no level definitions.');
  }
  const seenIds = new Set<string>();
  for (let i = 0; i < gameLevels.length; i++) {
    const lvl = gameLevels[i];
    const expectedNumber = i + 1;
    if (
      !lvl ||
      !Number.isInteger(lvl.levelNumber) ||
      lvl.levelNumber !== expectedNumber ||
      typeof lvl.id !== 'string' ||
      seenIds.has(lvl.id)
    ) {
      throw new HttpAppError(
        500,
        'INVALID_LEVEL_CATALOG',
        `Level catalog ordering is invalid around index ${i} (expected levelNumber ${expectedNumber}).`
      );
    }
    seenIds.add(lvl.id);
  }
}

/**
 * Fail-closed level unlock check on the server.
 * Rejects invalid/unordered level definitions and NEVER unlocks a level if its predecessor is missing.
 */
export function isLevelUnlockedOnServer(
  gameLevels: LevelConfig[],
  levelNumber: number,
  completedLevels: Record<string, CompletedLevelRecord>
): boolean {
  assertValidGameLevelCatalog(gameLevels);

  if (!Number.isInteger(levelNumber) || levelNumber < 1 || levelNumber > gameLevels.length) {
    return false;
  }

  const currentLevel = gameLevels[levelNumber - 1];
  if (!currentLevel || currentLevel.levelNumber !== levelNumber) {
    return false;
  }

  if (levelNumber === 1) {
    return true;
  }

  const previousLevel = gameLevels[levelNumber - 2];
  if (!previousLevel || previousLevel.levelNumber !== levelNumber - 1) {
    return false;
  }

  return Boolean(completedLevels[previousLevel.id]);
}

function verifyAlgorithmEscapeProgram(
  level: LevelConfig,
  program: unknown
): boolean {
  const data = level.algorithmEscape;
  if (!data || !Array.isArray(program)) return false;
  if (program.length === 0 || program.length > data.maxInstructions) return false;

  const allowedSet = new Set<EscapeCommandType>(data.allowedCommands);
  const flatOps: EscapeCommandType[] = [];

  for (const rawBlock of program) {
    if (!rawBlock || typeof rawBlock !== 'object') return false;
    const block = rawBlock as { type?: unknown; body?: unknown };
    if (typeof block.type !== 'string' || !allowedSet.has(block.type as EscapeCommandType)) {
      return false;
    }

    const type = block.type as EscapeCommandType;
    if (type === 'repeat_2' || type === 'repeat_3') {
      if (!Array.isArray(block.body) || block.body.length === 0 || block.body.length > 6) {
        return false;
      }
      const count = type === 'repeat_2' ? 2 : 3;
      const innerOps: EscapeCommandType[] = [];
      for (const sub of block.body) {
        if (
          typeof sub !== 'string' ||
          sub === 'repeat_2' ||
          sub === 'repeat_3' ||
          !allowedSet.has(sub as EscapeCommandType)
        ) {
          return false;
        }
        innerOps.push(sub as EscapeCommandType);
      }
      for (let r = 0; r < count; r++) {
        flatOps.push(...innerOps);
      }
    } else {
      flatOps.push(type);
    }
  }

  if (flatOps.length === 0 || flatOps.length > 150) return false;

  const wallSet = new Set(data.walls.map((w) => `${w.x},${w.y}`));
  const keySet = new Set(data.keys.map((k) => `${k.x},${k.y}`));

  let x = data.start.x;
  let y = data.start.y;
  let dir: Direction = VALID_DIRECTIONS.has(data.start.dir) ? data.start.dir : 'E';
  const collected = new Set<string>();

  for (const op of flatOps) {
    if (op === 'turn_left') {
      dir = turnLeft(dir);
    } else if (op === 'turn_right') {
      dir = turnRight(dir);
    } else if (op === 'if_wall_turn_right' || op === 'if_wall_turn_left') {
      const d = DIR_DELTA[dir];
      const nx = x + d.dx;
      const ny = y + d.dy;
      const blocked =
        nx < 0 ||
        ny < 0 ||
        nx >= data.gridSize ||
        ny >= data.gridSize ||
        wallSet.has(`${nx},${ny}`);
      if (blocked) {
        dir = op === 'if_wall_turn_right' ? turnRight(dir) : turnLeft(dir);
      }
    } else if (op === 'move') {
      const d = DIR_DELTA[dir];
      const nx = x + d.dx;
      const ny = y + d.dy;
      if (
        nx < 0 ||
        ny < 0 ||
        nx >= data.gridSize ||
        ny >= data.gridSize ||
        wallSet.has(`${nx},${ny}`)
      ) {
        return false;
      }
      x = nx;
      y = ny;
      const coord = `${x},${y}`;
      if (keySet.has(coord)) {
        collected.add(coord);
      }
    }

    if (x === data.exit.x && y === data.exit.y && collected.size === data.keys.length) {
      return true;
    }
  }

  return false;
}

/**
 * Independently verifies the submitted puzzle proof against canonical level data.
 */
export function verifyLevelProof(level: LevelConfig, proof: unknown): boolean {
  if (!proof || typeof proof !== 'object') return false;
  const candidate = proof as LevelSubmissionProof;
  if (candidate.kind !== level.gameId) return false;

  switch (level.gameId) {
    case 'bug-hunter': {
      const data = level.bugHunter;
      if (!data || candidate.kind !== 'bug-hunter') return false;
      if (candidate.bugLineIndex !== data.bugLineIndex) return false;
      return data.fixOptions.some(
        (opt) => opt.id === candidate.selectedFixId && opt.isCorrect
      );
    }
    case 'output-master': {
      const data = level.outputMaster;
      if (!data || candidate.kind !== 'output-master') return false;
      if (typeof candidate.answer !== 'string') return false;
      const normalizedInput = candidate.answer.trim().replace(/\s+/g, ' ');
      const normalizedExpected = data.expectedOutput.trim().replace(/\s+/g, ' ');
      const aliases = (data.acceptedAliases ?? []).map((a) =>
        a.trim().replace(/\s+/g, ' ')
      );
      return (
        normalizedInput === normalizedExpected || aliases.includes(normalizedInput)
      );
    }
    case 'code-jumble': {
      const data = level.codeJumble;
      if (!data || candidate.kind !== 'code-jumble') return false;
      if (!Array.isArray(candidate.lines)) return false;
      if (candidate.lines.length !== data.correctLines.length) return false;
      return candidate.lines.every((line, idx) => line === data.correctLines[idx]);
    }
    case 'missing-code': {
      const data = level.missingCode;
      if (!data || candidate.kind !== 'missing-code') return false;
      if (!candidate.filled || typeof candidate.filled !== 'object') return false;
      return data.blanks.every(
        (blank) => candidate.filled[blank.id] === blank.correctToken
      );
    }
    case 'algorithm-escape': {
      if (candidate.kind !== 'algorithm-escape') return false;
      return verifyAlgorithmEscapeProgram(level, candidate.program);
    }
    default:
      return false;
  }
}

export interface ServerStarEvaluation {
  stars: number;
  perfectRunVerified: boolean;
  effectiveTimeSec: number;
  effectiveMistakes: number;
  effectiveHintUsed: boolean;
}

/**
 * Computes stars and perfect-run eligibility using server-observed attempt telemetry.
 * Server-observed failedSubmissions, hintsUsed, and elapsed duration are authoritative.
 * Client-reported values can NEVER upgrade stars, shorten elapsed time, or claim perfect runs;
 * without an active server attempt session (>= 2s elapsed), 3-star / perfect-run credit is denied.
 */
export function evaluateServerStarsAndTiming(params: {
  level: LevelConfig;
  clientMistakes: number;
  clientHintUsed: boolean;
  clientTimeSec: number;
  proof: LevelSubmissionProof;
  attemptSession?: ServerAttemptSession | null;
  nowMs: number;
}): ServerStarEvaluation {
  const serverFailures = Math.max(0, params.attemptSession?.failedSubmissions ?? 0);
  const safeClientMistakes = Math.max(0, Math.min(MAX_MISTAKES, Math.round(params.clientMistakes)));
  // Server-observed failures are authoritative; client values can never reduce observed mistakes
  const effectiveMistakes = Math.max(serverFailures, safeClientMistakes);

  const serverHintUsed = (params.attemptSession?.hintsUsed ?? 0) > 0;
  // Server-observed hint events are authoritative; client cannot clear hint penalty
  const effectiveHintUsed = serverHintUsed || Boolean(params.clientHintUsed);

  const hasValidAttemptSession = Boolean(
    params.attemptSession &&
      params.attemptSession.status !== 'completed' &&
      params.attemptSession.levelId === params.level.id &&
      Number.isFinite(params.attemptSession.startedAtMs) &&
      params.attemptSession.startedAtMs > 0 &&
      params.nowMs >= params.attemptSession.startedAtMs
  );

  const serverElapsedSec = hasValidAttemptSession
    ? Math.max(
        0,
        Math.min(MAX_TIME_SEC, Math.round((params.nowMs - params.attemptSession!.startedAtMs) / 1000))
      )
    : null;

  // Never trust client timeSec as authoritative when deriving server time
  const effectiveTimeSec =
    serverElapsedSec !== null ? serverElapsedSec : UNVERIFIED_ATTEMPT_FALLBACK_SEC;

  const hintPenalty = effectiveHintUsed ? 1 : 0;
  let parPenalty = 0;

  if (
    params.level.gameId === 'algorithm-escape' &&
    params.level.algorithmEscape &&
    params.proof.kind === 'algorithm-escape'
  ) {
    const underPar =
      params.proof.program.length <= params.level.algorithmEscape.parInstructions + 1;
    parPenalty = underPar ? 0 : 1;
  }

  const totalPenalty = effectiveMistakes + hintPenalty + parPenalty;
  const rawStars = totalPenalty === 0 ? 3 : totalPenalty <= 2 ? 2 : 1;

  // Require a valid server-timed session (>= MIN_VERIFIED_SOLVE_SEC) with zero server failures
  // and zero hints before granting 3-star / perfect-run credit.
  const perfectRunVerified =
    hasValidAttemptSession &&
    serverElapsedSec !== null &&
    serverElapsedSec >= MIN_VERIFIED_SOLVE_SEC &&
    rawStars === 3;

  const stars = perfectRunVerified ? rawStars : Math.min(2, rawStars);

  return {
    stars,
    perfectRunVerified,
    effectiveTimeSec,
    effectiveMistakes,
    effectiveHintUsed,
  };
}

export function getTopGameSpecialty(
  completedLevels: Record<string, CompletedLevelRecord>,
  games: GameMeta[] = GAMES_DATA
): string {
  let topGameTitle = games[0]?.title ?? 'Bug Hunter';
  let topCount = 0;

  for (const game of games) {
    const count = game.levels.filter((lvl) => Boolean(completedLevels[lvl.id])).length;
    if (count > topCount) {
      topCount = count;
      topGameTitle = game.title;
    }
  }

  return topGameTitle.slice(0, 40);
}

export function buildServerLeaderboardDoc(params: {
  uid: string;
  displayName: string;
  totalXp: number;
  streakDays: number;
  completedLevels: Record<string, CompletedLevelRecord>;
}): ServerLeaderboardDoc {
  const safeXp = Math.max(0, Math.min(1000000, Math.round(params.totalXp)));
  const safeSolved = Math.max(
    0,
    Math.min(100, Object.keys(params.completedLevels).length)
  );
  const safeStreak = Math.max(0, Math.min(10000, Math.round(params.streakDays)));
  const safeName = (params.displayName || 'Coder').trim().slice(0, 40) || 'Coder';
  const rank = getPlayerRank(safeXp);
  const specialty = getTopGameSpecialty(params.completedLevels, GAMES_DATA);

  return {
    uid: params.uid,
    displayName: safeName,
    totalXp: safeXp,
    solvedCount: safeSolved,
    rankTitle: rank.title.slice(0, 40),
    streakDays: safeStreak,
    specialty,
  };
}

export function buildServerWeeklyLeaderboardDoc(params: {
  uid: string;
  displayName: string;
  weekKey: string;
  weeklyXp: number;
  weeklySolvedCount: number;
  totalXp: number;
  streakDays: number;
  completedLevels: Record<string, CompletedLevelRecord>;
}): ServerWeeklyLeaderboardDoc {
  const safeTotalXp = Math.max(0, Math.min(1000000, Math.round(params.totalXp)));
  const safeWeeklyXp = Math.max(0, Math.min(1000000, Math.round(params.weeklyXp)));
  const safeWeeklySolved = Math.max(
    0,
    Math.min(1000, Math.round(params.weeklySolvedCount))
  );
  const safeStreak = Math.max(0, Math.min(10000, Math.round(params.streakDays)));
  const safeName = (params.displayName || 'Coder').trim().slice(0, 40) || 'Coder';
  const rank = getPlayerRank(safeTotalXp);
  const specialty = getTopGameSpecialty(params.completedLevels, GAMES_DATA);

  return {
    uid: params.uid,
    displayName: safeName,
    weekKey: params.weekKey,
    weeklyXp: safeWeeklyXp,
    weeklySolvedCount: safeWeeklySolved,
    rankTitle: rank.title.slice(0, 40),
    streakDays: safeStreak,
    specialty,
  };
}

export function normalizeStoredUserDoc(
  raw: Record<string, unknown> | undefined,
  identity: { uid: string; displayName?: string | null; email?: string | null },
  serverDateKey: string
): ServerUserProgressDoc {
  const fallbackName =
    (identity.displayName || identity.email?.split('@')[0] || 'Coder')
      .trim()
      .slice(0, 40) || 'Coder';

  if (!raw) {
    return {
      uid: identity.uid,
      displayName: fallbackName,
      playerName: fallbackName,
      email: (identity.email ?? '').slice(0, 120),
      totalXp: 0,
      streakDays: 1,
      lastActiveDateKey: '',
      weeklyKey: '',
      weeklyXp: 0,
      weeklySolvedCount: 0,
      perfectRuns: 0,
      soundEnabled: true,
      currentGameId: 'bug-hunter',
      currentLevelId: 'bh-1',
      completedLevels: {},
      unlockedAchievements: [],
      recentActivity: [],
      dailyMissions: createDailyMissionsState(serverDateKey, identity.uid),
    };
  }

  const displayName =
    typeof raw.displayName === 'string' && raw.displayName.trim()
      ? raw.displayName.trim().slice(0, 40)
      : fallbackName;

  const totalXp =
    typeof raw.totalXp === 'number' && Number.isFinite(raw.totalXp) && raw.totalXp >= 0
      ? Math.min(1000000, Math.round(raw.totalXp))
      : 0;

  const streakDays =
    typeof raw.streakDays === 'number' &&
    Number.isFinite(raw.streakDays) &&
    raw.streakDays >= 0
      ? Math.min(10000, Math.round(raw.streakDays))
      : 1;

  const perfectRuns =
    typeof raw.perfectRuns === 'number' &&
    Number.isFinite(raw.perfectRuns) &&
    raw.perfectRuns >= 0
      ? Math.min(10000, Math.round(raw.perfectRuns))
      : 0;

  const completedLevels =
    raw.completedLevels && typeof raw.completedLevels === 'object'
      ? (raw.completedLevels as Record<string, CompletedLevelRecord>)
      : {};

  const unlockedAchievements = Array.isArray(raw.unlockedAchievements)
    ? (raw.unlockedAchievements.filter((id) => typeof id === 'string') as string[])
    : [];

  const recentActivity = Array.isArray(raw.recentActivity)
    ? (raw.recentActivity as ActivityEntry[]).slice(0, 20)
    : [];

  const effectiveDateKey = resolveAuthoritativeMissionDateKey(
    raw.dailyMissions,
    new Date(`${serverDateKey}T00:00:00Z`)
  );

  return {
    uid: identity.uid,
    displayName,
    playerName: displayName,
    email:
      typeof raw.email === 'string'
        ? raw.email.slice(0, 120)
        : (identity.email ?? '').slice(0, 120),
    totalXp,
    streakDays,
    lastActiveDateKey:
      typeof raw.lastActiveDateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.lastActiveDateKey)
        ? raw.lastActiveDateKey
        : '',
    weeklyKey:
      typeof raw.weeklyKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.weeklyKey)
        ? raw.weeklyKey
        : '',
    weeklyXp:
      typeof raw.weeklyXp === 'number' && Number.isFinite(raw.weeklyXp) && raw.weeklyXp >= 0
        ? Math.min(1000000, Math.round(raw.weeklyXp))
        : 0,
    weeklySolvedCount:
      typeof raw.weeklySolvedCount === 'number' &&
      Number.isFinite(raw.weeklySolvedCount) &&
      raw.weeklySolvedCount >= 0
        ? Math.min(1000, Math.round(raw.weeklySolvedCount))
        : 0,
    perfectRuns,
    soundEnabled: typeof raw.soundEnabled === 'boolean' ? raw.soundEnabled : true,
    currentGameId:
      typeof raw.currentGameId === 'string'
        ? (raw.currentGameId as GameId)
        : 'bug-hunter',
    currentLevelId:
      typeof raw.currentLevelId === 'string' ? raw.currentLevelId : 'bh-1',
    completedLevels,
    unlockedAchievements,
    recentActivity,
    dailyMissions: normalizeDailyMissionsState(
      raw.dailyMissions,
      effectiveDateKey,
      identity.uid
    ),
  };
}

export interface ServerCompleteLevelResult {
  xpGainFromLevel: number;
  xpGainFromMissions: number;
  xpGainFromAchievements: number;
  totalXpGained: number;
  levelScore: number;
  stars: number;
  effectiveMistakes: number;
  effectiveTimeSec: number;
  hintUsed: boolean;
  perfectRunVerified: boolean;
  isReplay: boolean;
  missionDateKey: string;
  unlockedBadges: Array<{
    id: string;
    title: string;
    description: string;
    category: AchievementDefinition['category'];
    xpBonus: number;
  }>;
  completedMissions: Array<{
    id: string;
    title: string;
    description: string;
    category: DailyMissionDefinition['category'];
    target: number;
    xpBonus: number;
    recommendedGameId?: GameId;
  }>;
  nextUserFields: {
    totalXp: number;
    streakDays: number;
    lastActiveDateKey: string;
    weeklyKey: string;
    weeklyXp: number;
    weeklySolvedCount: number;
    perfectRuns: number;
    currentGameId: GameId;
    currentLevelId: string;
    completedLevels: Record<string, CompletedLevelRecord>;
    unlockedAchievements: string[];
    recentActivity: ActivityEntry[];
    dailyMissions: DailyMissionsState;
  };
  leaderboardDoc: ServerLeaderboardDoc;
  weeklyLeaderboardDoc: ServerWeeklyLeaderboardDoc;
}

export function processServerLevelCompletion(params: {
  currentUserDoc: ServerUserProgressDoc;
  request: ServerCompleteLevelRequest;
  now?: Date;
  attemptSession?: ServerAttemptSession | null;
}): ServerCompleteLevelResult {
  const { currentUserDoc, request, attemptSession } = params;
  const now = params.now ?? new Date();
  const nowMs = now.getTime();
  const missionDateKey = resolveAuthoritativeMissionDateKey(
    currentUserDoc.dailyMissions,
    now
  );

  const game = GAMES_DATA.find((g) => g.id === request.gameId);
  if (!game) {
    throw new HttpAppError(400, 'INVALID_GAME', `Unknown gameId: ${request.gameId}`);
  }

  assertValidGameLevelCatalog(game.levels);

  const level = game.levels.find((l) => l.id === request.levelId);
  if (!level) {
    throw new HttpAppError(
      400,
      'INVALID_LEVEL',
      `Unknown levelId ${request.levelId} for game ${request.gameId}`
    );
  }

  if (
    !isLevelUnlockedOnServer(
      game.levels,
      level.levelNumber,
      currentUserDoc.completedLevels
    )
  ) {
    throw new HttpAppError(
      403,
      'LEVEL_LOCKED',
      `Level ${level.levelNumber} is locked. Complete Level ${level.levelNumber - 1} first.`
    );
  }

  if (!verifyLevelProof(level, request.proof)) {
    throw new HttpAppError(
      400,
      'INVALID_SOLUTION',
      'Submitted level solution failed server-side validation.'
    );
  }

  const evaluation = evaluateServerStarsAndTiming({
    level,
    clientMistakes: request.mistakes,
    clientHintUsed: request.hintUsed,
    clientTimeSec: request.timeSec,
    proof: request.proof,
    attemptSession,
    nowMs,
  });

  const existing = currentUserDoc.completedLevels[level.id];
  const targetXpForLevel = calculateXpForStars(level.xpReward, evaluation.stars);

  // Prevent duplicate XP farming: only award base XP on first solve, or star-upgrade delta
  let xpGainFromLevel = 0;
  if (!existing) {
    xpGainFromLevel = targetXpForLevel;
  } else if (targetXpForLevel > existing.xpEarned) {
    xpGainFromLevel = targetXpForLevel - existing.xpEarned;
  }

  const levelScore = calculateLevelScore(evaluation.stars, evaluation.effectiveTimeSec);
  const existingBestScore = existing
    ? existing.bestScore ?? calculateLevelScore(existing.stars, existing.bestTimeSec)
    : 0;

  const missionOutcome = applySolveToDailyMissions({
    current: currentUserDoc.dailyMissions,
    event: {
      gameId: level.gameId,
      levelId: level.id,
      stars: evaluation.stars,
      timeSec: evaluation.effectiveTimeSec,
    },
    dateKey: missionDateKey,
    playerSalt: currentUserDoc.uid,
  });

  const nowIso = now.toISOString();
  const updatedRecord: CompletedLevelRecord = {
    levelId: level.id,
    gameId: level.gameId,
    stars: existing ? Math.max(existing.stars, evaluation.stars) : evaluation.stars,
    bestTimeSec: existing
      ? Math.min(existing.bestTimeSec, evaluation.effectiveTimeSec)
      : evaluation.effectiveTimeSec,
    bestScore: Math.max(existingBestScore, levelScore),
    xpEarned: existing
      ? Math.max(existing.xpEarned, targetXpForLevel)
      : targetXpForLevel,
    completedAt: nowIso,
  };

  const activityEntry: ActivityEntry = {
    id: `act-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
    gameId: level.gameId,
    levelTitle: level.title.slice(0, 60),
    xpEarned: xpGainFromLevel + missionOutcome.bonusXp,
    stars: evaluation.stars,
    timestamp: nowIso,
  };

  const nextCompletedLevels: Record<string, CompletedLevelRecord> = {
    ...currentUserDoc.completedLevels,
    [level.id]: updatedRecord,
  };
  const nextActivity = [activityEntry, ...currentUserDoc.recentActivity].slice(0, 20);

  // Only increment perfectRuns when verified server-side (never solely from client stats)
  const shouldIncrementPerfect =
    evaluation.perfectRunVerified &&
    evaluation.stars === 3 &&
    (!existing || existing.stars < 3);

  const nextPerfectRuns = Math.min(
    10000,
    currentUserDoc.perfectRuns + (shouldIncrementPerfect ? 1 : 0)
  );

  const isReplay = Boolean(existing);
  const serverUtcDateKey = getCanonicalUtcDateKey(now);
  const streakOutcome = computeNextDailyStreak({
    currentStreakDays: currentUserDoc.streakDays,
    lastActiveDateKey: currentUserDoc.lastActiveDateKey,
    activityDateKey: serverUtcDateKey,
    isReplay,
  });

  const candidateState: PlayerProgress = {
    ...currentUserDoc,
    totalXp: Math.min(
      1000000,
      currentUserDoc.totalXp + xpGainFromLevel + missionOutcome.bonusXp
    ),
    streakDays: streakOutcome.streakDays,
    lastActiveDateKey: streakOutcome.lastActiveDateKey,
    perfectRuns: nextPerfectRuns,
    completedLevels: nextCompletedLevels,
    recentActivity: nextActivity,
    dailyMissions: missionOutcome.nextState,
  };

  let xpGainFromAchievements = 0;
  const unlockedBadges: ServerCompleteLevelResult['unlockedBadges'] = [];
  const nextUnlockedIds = new Set(currentUserDoc.unlockedAchievements);

  for (const ach of ACHIEVEMENTS) {
    if (!nextUnlockedIds.has(ach.id) && ach.checkUnlocked(candidateState)) {
      nextUnlockedIds.add(ach.id);
      xpGainFromAchievements += ach.xpBonus;
      unlockedBadges.push({
        id: ach.id,
        title: ach.title,
        description: ach.description,
        category: ach.category,
        xpBonus: ach.xpBonus,
      });
    }
  }

  const nextTotalXp = Math.min(
    1000000,
    candidateState.totalXp + xpGainFromAchievements
  );
  const nextUnlockedAchievements = Array.from(nextUnlockedIds).slice(0, 30);
  const totalXpGained =
    xpGainFromLevel + missionOutcome.bonusXp + xpGainFromAchievements;

  const activeWeekKey = getCanonicalUtcWeekKey(now);
  const weeklyStats = computeNextWeeklyStats({
    currentWeekKey: currentUserDoc.weeklyKey,
    currentWeeklyXp: currentUserDoc.weeklyXp,
    currentWeeklySolvedCount: currentUserDoc.weeklySolvedCount,
    activeWeekKey,
    xpGained: totalXpGained,
    solvedIncrement: isReplay ? 0 : 1,
  });

  const leaderboardDoc = buildServerLeaderboardDoc({
    uid: currentUserDoc.uid,
    displayName: currentUserDoc.displayName,
    totalXp: nextTotalXp,
    streakDays: streakOutcome.streakDays,
    completedLevels: nextCompletedLevels,
  });

  const weeklyLeaderboardDoc = buildServerWeeklyLeaderboardDoc({
    uid: currentUserDoc.uid,
    displayName: currentUserDoc.displayName,
    weekKey: weeklyStats.weeklyKey,
    weeklyXp: weeklyStats.weeklyXp,
    weeklySolvedCount: weeklyStats.weeklySolvedCount,
    totalXp: nextTotalXp,
    streakDays: streakOutcome.streakDays,
    completedLevels: nextCompletedLevels,
  });

  return {
    xpGainFromLevel,
    xpGainFromMissions: missionOutcome.bonusXp,
    xpGainFromAchievements,
    totalXpGained,
    levelScore,
    stars: evaluation.stars,
    effectiveMistakes: evaluation.effectiveMistakes,
    effectiveTimeSec: evaluation.effectiveTimeSec,
    hintUsed: evaluation.effectiveHintUsed,
    perfectRunVerified: evaluation.perfectRunVerified,
    isReplay,
    missionDateKey,
    unlockedBadges,
    completedMissions: missionOutcome.completedNow.map((m) => ({
      id: m.id,
      title: m.title,
      description: m.description,
      category: m.category,
      target: m.target,
      xpBonus: m.xpBonus,
      recommendedGameId: m.recommendedGameId,
    })),
    nextUserFields: {
      totalXp: nextTotalXp,
      streakDays: streakOutcome.streakDays,
      lastActiveDateKey: streakOutcome.lastActiveDateKey,
      weeklyKey: weeklyStats.weeklyKey,
      weeklyXp: weeklyStats.weeklyXp,
      weeklySolvedCount: weeklyStats.weeklySolvedCount,
      perfectRuns: nextPerfectRuns,
      currentGameId: level.gameId,
      currentLevelId: level.id,
      completedLevels: nextCompletedLevels,
      unlockedAchievements: nextUnlockedAchievements,
      recentActivity: nextActivity,
      dailyMissions: missionOutcome.nextState,
    },
    leaderboardDoc,
    weeklyLeaderboardDoc,
  };
}

export interface ServerDailyChallengeLeaderboardDoc {
  uid: string;
  displayName: string;
  dailyChallengeXp: number;
  challengesCompleted: number;
  dailyStreak: number;
  lastCompletedDateKey: string;
  lastDifficulty: DailyChallengeDifficulty;
  bestTimeSec: number;
}

export interface ServerCompleteDailyChallengeResult {
  dateKey: string;
  xpEarned: number;
  xpGainFromAchievements: number;
  totalXpGained: number;
  stars: number;
  completionRecord: DailyChallengeCompletionRecord;
  unlockedBadges: ServerCompleteLevelResult['unlockedBadges'];
  nextUserFields: {
    totalXp: number;
    streakDays: number;
    lastActiveDateKey: string;
    weeklyKey: string;
    weeklyXp: number;
    weeklySolvedCount: number;
    perfectRuns: number;
    currentGameId: GameId;
    currentLevelId: string;
    completedLevels: Record<string, CompletedLevelRecord>;
    unlockedAchievements: string[];
    recentActivity: ActivityEntry[];
    dailyMissions: DailyMissionsState;
  };
  leaderboardDoc: ServerLeaderboardDoc;
  weeklyLeaderboardDoc: ServerWeeklyLeaderboardDoc;
  dailyLeaderboardDoc: ServerDailyChallengeLeaderboardDoc;
}

export function buildServerDailyChallengeLeaderboardDoc(params: {
  existing?: Record<string, unknown> | null;
  uid: string;
  displayName: string;
  dateKey: string;
  difficulty: DailyChallengeDifficulty;
  xpEarned: number;
  timeSec: number;
}): ServerDailyChallengeLeaderboardDoc {
  const existing = params.existing ?? null;
  const prevXp =
    existing &&
    typeof existing.dailyChallengeXp === 'number' &&
    Number.isFinite(existing.dailyChallengeXp) &&
    existing.dailyChallengeXp >= 0
      ? Math.round(existing.dailyChallengeXp)
      : 0;
  const prevCompleted =
    existing &&
    typeof existing.challengesCompleted === 'number' &&
    Number.isFinite(existing.challengesCompleted) &&
    existing.challengesCompleted >= 0
      ? Math.round(existing.challengesCompleted)
      : 0;
  const prevStreak =
    existing &&
    typeof existing.dailyStreak === 'number' &&
    Number.isFinite(existing.dailyStreak) &&
    existing.dailyStreak >= 0
      ? Math.round(existing.dailyStreak)
      : 0;
  const prevDateKey =
    existing &&
    typeof existing.lastCompletedDateKey === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(existing.lastCompletedDateKey)
      ? existing.lastCompletedDateKey
      : '';
  const prevBestTime =
    existing &&
    typeof existing.bestTimeSec === 'number' &&
    Number.isFinite(existing.bestTimeSec) &&
    existing.bestTimeSec > 0
      ? Math.round(existing.bestTimeSec)
      : 0;

  const safeTime = Math.max(1, Math.min(MAX_TIME_SEC, Math.round(params.timeSec)));
  const yesterdayKey = getPreviousDateKey(params.dateKey);
  const nextDailyStreak =
    prevDateKey === params.dateKey
      ? Math.max(1, prevStreak)
      : prevDateKey && prevDateKey === yesterdayKey
      ? Math.min(10000, prevStreak + 1)
      : 1;

  const safeName = (params.displayName || 'Coder').trim().slice(0, 40) || 'Coder';

  return {
    uid: params.uid,
    displayName: safeName,
    dailyChallengeXp: Math.min(1000000, prevXp + Math.max(0, Math.round(params.xpEarned))),
    challengesCompleted: Math.min(10000, prevCompleted + 1),
    dailyStreak: nextDailyStreak,
    lastCompletedDateKey: params.dateKey,
    lastDifficulty: params.difficulty,
    bestTimeSec: prevBestTime > 0 ? Math.min(prevBestTime, safeTime) : safeTime,
  };
}

/**
 * Verifies today's canonical UTC Daily Coding Challenge proof, enforces single official
 * completion per UTC day, computes difficulty-based XP, and updates user, overall leaderboard,
 * and dedicated daily challenge leaderboard documents atomically.
 */
export function processServerDailyChallengeCompletion(params: {
  currentUserDoc: ServerUserProgressDoc;
  request: ServerCompleteDailyChallengeRequest;
  alreadyCompletedToday: boolean;
  existingDailyLeaderboard?: Record<string, unknown> | null;
  now?: Date;
}): ServerCompleteDailyChallengeResult {
  const { currentUserDoc, request, alreadyCompletedToday, existingDailyLeaderboard } = params;
  const now = params.now ?? new Date();
  const serverDateKey = getCanonicalUtcDateKey(now);
  const challenge = getDailyChallengeForDate(serverDateKey);

  if (request.challengeId !== challenge.id) {
    throw new HttpAppError(
      409,
      'STALE_DAILY_CHALLENGE',
      "Today's Daily Coding Challenge has rotated at 00:00 UTC. Refresh to load the active challenge."
    );
  }

  if (alreadyCompletedToday) {
    throw new HttpAppError(
      409,
      'ALREADY_COMPLETED_TODAY',
      'You have already completed today’s official Daily Coding Challenge.'
    );
  }

  if (request.proof.kind !== challenge.gameId) {
    throw new HttpAppError(
      400,
      'INVALID_PROOF',
      `Submitted proof kind "${request.proof.kind}" does not match today's challenge mode (${challenge.gameId}).`
    );
  }

  const playableLevel = toPlayableLevelConfig(challenge);
  if (!verifyLevelProof(playableLevel, request.proof)) {
    throw new HttpAppError(
      400,
      'INVALID_SOLUTION',
      'Submitted daily challenge solution failed server-side verification.'
    );
  }

  const xpEarned = DAILY_CHALLENGE_XP_BY_DIFFICULTY[challenge.difficulty];
  const safeMistakes = Math.max(0, Math.min(MAX_MISTAKES, Math.round(request.mistakes)));
  const safeTimeSec = Math.max(1, Math.min(MAX_TIME_SEC, Math.round(request.timeSec)));
  const totalPenalty = safeMistakes + (request.hintUsed ? 1 : 0);
  const stars = totalPenalty === 0 ? 3 : totalPenalty <= 2 ? 2 : 1;

  const nowIso = now.toISOString();
  const nowMs = now.getTime();

  const activityEntry: ActivityEntry = {
    id: `dc-${serverDateKey}-${nowMs}`,
    gameId: challenge.gameId,
    levelTitle: `Daily: ${challenge.title}`.slice(0, 60),
    xpEarned,
    stars,
    timestamp: nowIso,
  };
  const nextActivity = [activityEntry, ...currentUserDoc.recentActivity].slice(0, 20);

  const streakOutcome = computeNextDailyStreak({
    currentStreakDays: currentUserDoc.streakDays,
    lastActiveDateKey: currentUserDoc.lastActiveDateKey,
    activityDateKey: serverDateKey,
    isReplay: false,
  });

  const candidateState: PlayerProgress = {
    ...currentUserDoc,
    totalXp: Math.min(1000000, currentUserDoc.totalXp + xpEarned),
    streakDays: streakOutcome.streakDays,
    lastActiveDateKey: streakOutcome.lastActiveDateKey,
    recentActivity: nextActivity,
  };

  let xpGainFromAchievements = 0;
  const unlockedBadges: ServerCompleteLevelResult['unlockedBadges'] = [];
  const nextUnlockedIds = new Set(currentUserDoc.unlockedAchievements);

  for (const ach of ACHIEVEMENTS) {
    if (!nextUnlockedIds.has(ach.id) && ach.checkUnlocked(candidateState)) {
      nextUnlockedIds.add(ach.id);
      xpGainFromAchievements += ach.xpBonus;
      unlockedBadges.push({
        id: ach.id,
        title: ach.title,
        description: ach.description,
        category: ach.category,
        xpBonus: ach.xpBonus,
      });
    }
  }

  const nextTotalXp = Math.min(1000000, candidateState.totalXp + xpGainFromAchievements);
  const nextUnlockedAchievements = Array.from(nextUnlockedIds).slice(0, 30);
  const totalXpGained = xpEarned + xpGainFromAchievements;

  const activeWeekKey = getCanonicalUtcWeekKey(now);
  const weeklyStats = computeNextWeeklyStats({
    currentWeekKey: currentUserDoc.weeklyKey,
    currentWeeklyXp: currentUserDoc.weeklyXp,
    currentWeeklySolvedCount: currentUserDoc.weeklySolvedCount,
    activeWeekKey,
    xpGained: totalXpGained,
    solvedIncrement: 1,
  });

  const leaderboardDoc = buildServerLeaderboardDoc({
    uid: currentUserDoc.uid,
    displayName: currentUserDoc.displayName,
    totalXp: nextTotalXp,
    streakDays: streakOutcome.streakDays,
    completedLevels: currentUserDoc.completedLevels,
  });

  const weeklyLeaderboardDoc = buildServerWeeklyLeaderboardDoc({
    uid: currentUserDoc.uid,
    displayName: currentUserDoc.displayName,
    weekKey: weeklyStats.weeklyKey,
    weeklyXp: weeklyStats.weeklyXp,
    weeklySolvedCount: weeklyStats.weeklySolvedCount,
    totalXp: nextTotalXp,
    streakDays: streakOutcome.streakDays,
    completedLevels: currentUserDoc.completedLevels,
  });

  const dailyLeaderboardDoc = buildServerDailyChallengeLeaderboardDoc({
    existing: existingDailyLeaderboard,
    uid: currentUserDoc.uid,
    displayName: currentUserDoc.displayName,
    dateKey: serverDateKey,
    difficulty: challenge.difficulty,
    xpEarned,
    timeSec: safeTimeSec,
  });

  const completionRecord: DailyChallengeCompletionRecord = {
    dateKey: serverDateKey,
    challengeId: challenge.id,
    title: challenge.title,
    topic: challenge.topic,
    gameId: challenge.gameId as DailyChallengeGameId,
    difficulty: challenge.difficulty,
    xpEarned,
    stars,
    timeSec: safeTimeSec,
    mistakes: safeMistakes,
    hintUsed: Boolean(request.hintUsed),
    completedAt: nowIso,
  };

  return {
    dateKey: serverDateKey,
    xpEarned,
    xpGainFromAchievements,
    totalXpGained,
    stars,
    completionRecord,
    unlockedBadges,
    nextUserFields: {
      totalXp: nextTotalXp,
      streakDays: streakOutcome.streakDays,
      lastActiveDateKey: streakOutcome.lastActiveDateKey,
      weeklyKey: weeklyStats.weeklyKey,
      weeklyXp: weeklyStats.weeklyXp,
      weeklySolvedCount: weeklyStats.weeklySolvedCount,
      perfectRuns: currentUserDoc.perfectRuns,
      currentGameId: currentUserDoc.currentGameId,
      currentLevelId: currentUserDoc.currentLevelId,
      completedLevels: currentUserDoc.completedLevels,
      unlockedAchievements: nextUnlockedAchievements,
      recentActivity: nextActivity,
      dailyMissions: currentUserDoc.dailyMissions,
    },
    leaderboardDoc,
    weeklyLeaderboardDoc,
    dailyLeaderboardDoc,
  };
}

