import { User } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  ActivityEntry,
  AchievementDefinition,
  CompletedLevelRecord,
  DailyChallengeCompletionRecord,
  DailyChallengeDifficulty,
  DailyMissionDefinition,
  DailyMissionsState,
  GameId,
  LevelSubmissionProof,
} from '../types/game';
import { ACHIEVEMENTS } from '../data/achievementsData';
import { getMissionDefinition } from '../data/dailyMissionsData';

export class RewardBackendError extends Error {
  readonly code: string;
  readonly status?: number;

  constructor(code: string, message: string, status?: number) {
    super(message);
    this.name = 'RewardBackendError';
    this.code = code;
    this.status = status;
  }
}

export function isFunctionsUnavailableError(error: unknown): boolean {
  if (error instanceof RewardBackendError) {
    return (
      error.code === 'FUNCTIONS_UNAVAILABLE' ||
      error.code === 'FUNCTION_NOT_DEPLOYED'
    );
  }
  if (error && typeof error === 'object' && 'code' in error) {
    const code = String((error as { code?: unknown }).code);
    return code === 'FUNCTIONS_UNAVAILABLE' || code === 'FUNCTION_NOT_DEPLOYED';
  }
  return false;
}

export function getFunctionsBaseUrl(): string {
  const configured = import.meta.env.VITE_FUNCTIONS_BASE_URL as string | undefined;
  if (configured && configured.trim()) {
    return configured.trim().replace(/\/+$/, '');
  }
  return `https://us-central1-${firebaseConfig.projectId}.cloudfunctions.net`;
}

async function callAuthenticatedFunction<TResponse>(
  user: User,
  functionName: string,
  payload: Record<string, unknown>
): Promise<TResponse> {
  const url = `${getFunctionsBaseUrl()}/${functionName}`;
  const idToken = await user.getIdToken();

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new RewardBackendError(
      'FUNCTIONS_UNAVAILABLE',
      `Could not reach Cloud Function "${functionName}" at ${url}. Deploy Cloud Functions (firebase deploy --only functions,firestore:rules) or configure VITE_FUNCTIONS_BASE_URL.`
    );
  }

  let body: Record<string, unknown> | null = null;
  try {
    body = (await response.json()) as Record<string, unknown>;
  } catch {
    body = null;
  }

  if (!response.ok || !body?.ok) {
    const code =
      typeof body?.code === 'string'
        ? body.code
        : response.status === 404
        ? 'FUNCTION_NOT_DEPLOYED'
        : `HTTP_${response.status}`;
    const message =
      typeof body?.error === 'string'
        ? body.error
        : response.status === 404
        ? `Cloud Function "${functionName}" is not deployed yet (HTTP 404 at ${url}). Run "firebase deploy --only functions,firestore:rules" after enabling Blaze billing.`
        : `Server returned HTTP ${response.status} from "${functionName}".`;
    throw new RewardBackendError(code, message, response.status);
  }

  return body as TResponse;
}

export type WrongSubmissionType =
  | 'wrong_line'
  | 'wrong_fix'
  | 'wrong_output'
  | 'wrong_order'
  | 'wrong_blanks'
  | 'escape_failed'
  | 'wrong_submission';

export interface ServerCompleteLevelResponse {
  ok: true;
  outcome: {
    xpGainFromLevel: number;
    xpGainFromMissions: number;
    xpGainFromAchievements: number;
    totalXpGained: number;
    levelScore: number;
    stars: number;
    effectiveMistakes?: number;
    effectiveTimeSec?: number;
    hintUsed?: boolean;
    perfectRunVerified?: boolean;
    isReplay: boolean;
    unlockedBadges: Array<{ id: string }>;
    completedMissions: Array<{ id: string }>;
    progress: {
      totalXp: number;
      streakDays: number;
      lastActiveDateKey?: string;
      weeklyKey?: string;
      weeklyXp?: number;
      weeklySolvedCount?: number;
      perfectRuns: number;
      currentGameId: GameId;
      currentLevelId: string;
      completedLevels: Record<string, CompletedLevelRecord>;
      unlockedAchievements: string[];
      recentActivity: ActivityEntry[];
      dailyMissions: DailyMissionsState;
    };
  };
}

export interface ServerStartAttemptResponse {
  attemptId: string;
  startedAtMs: number;
  failedSubmissions: number;
  hintsUsed: number;
  lifetimeFailedSubmissions: number;
  status: 'active';
  completedAttemptIds: string[];
}

export async function startLevelAttemptApi(
  user: User,
  gameId: GameId,
  levelId: string
): Promise<ServerStartAttemptResponse> {
  const res = await callAuthenticatedFunction<
    { ok: true } & Partial<ServerStartAttemptResponse> & {
      attemptId: string;
      startedAtMs: number;
    }
  >(user, 'startLevelAttempt', { gameId, levelId });
  return {
    attemptId: res.attemptId,
    startedAtMs: res.startedAtMs,
    failedSubmissions: res.failedSubmissions ?? 0,
    hintsUsed: res.hintsUsed ?? 0,
    lifetimeFailedSubmissions: res.lifetimeFailedSubmissions ?? 0,
    status: res.status ?? 'active',
    completedAttemptIds: Array.isArray(res.completedAttemptIds)
      ? res.completedAttemptIds
      : [],
  };
}

export async function recordIncorrectSubmissionApi(
  user: User,
  params: {
    gameId: GameId;
    levelId: string;
    attemptId: string;
    eventId: string;
    submissionType: WrongSubmissionType;
  }
): Promise<{
  duplicate: boolean;
  attemptId: string;
  startedAtMs: number;
  failedSubmissions: number;
  lifetimeFailedSubmissions: number;
}> {
  const res = await callAuthenticatedFunction<{
    ok: true;
    duplicate: boolean;
    attemptId: string;
    startedAtMs: number;
    failedSubmissions: number;
    lifetimeFailedSubmissions: number;
  }>(user, 'recordIncorrectSubmission', params);
  return {
    duplicate: Boolean(res.duplicate),
    attemptId: res.attemptId,
    startedAtMs: res.startedAtMs,
    failedSubmissions: res.failedSubmissions ?? 0,
    lifetimeFailedSubmissions: res.lifetimeFailedSubmissions ?? 0,
  };
}

export async function recordAttemptHintApi(
  user: User,
  params: {
    gameId: GameId;
    levelId: string;
    attemptId: string;
    eventId: string;
  }
): Promise<{
  duplicate: boolean;
  attemptId: string;
  hintsUsed: number;
}> {
  const res = await callAuthenticatedFunction<{
    ok: true;
    duplicate: boolean;
    attemptId: string;
    hintsUsed: number;
  }>(user, 'recordAttemptHint', params);
  return {
    duplicate: Boolean(res.duplicate),
    attemptId: res.attemptId,
    hintsUsed: res.hintsUsed ?? 0,
  };
}

export async function submitLevelCompletionApi(
  user: User,
  params: {
    gameId: GameId;
    levelId: string;
    attemptId?: string;
    timeSec: number;
    mistakes: number;
    hintUsed: boolean;
    requestId?: string;
    proof: LevelSubmissionProof;
  }
): Promise<{
  xpGained: number;
  xpGainFromLevel: number;
  xpGainFromMissions: number;
  xpGainFromAchievements: number;
  perfectRunVerified: boolean;
  score: number;
  stars: number;
  effectiveMistakes?: number;
  effectiveTimeSec?: number;
  hintUsed?: boolean;
  isReplay: boolean;
  unlockedBadges: AchievementDefinition[];
  completedMissions: DailyMissionDefinition[];
  nextUserFields: ServerCompleteLevelResponse['outcome']['progress'];
}> {
  const payload: Record<string, unknown> = {
    gameId: params.gameId,
    levelId: params.levelId,
    ...(params.attemptId ? { attemptId: params.attemptId } : {}),
    timeSec: params.timeSec,
    mistakes: params.mistakes,
    hintUsed: params.hintUsed,
    proof: params.proof,
  };
  if (params.requestId) {
    payload.requestId = params.requestId;
  }

  const res = await callAuthenticatedFunction<ServerCompleteLevelResponse>(
    user,
    'completeLevel',
    payload
  );

  const unlockedBadges = res.outcome.unlockedBadges
    .map((b) => ACHIEVEMENTS.find((a) => a.id === b.id))
    .filter((a): a is AchievementDefinition => Boolean(a));

  const completedMissions = res.outcome.completedMissions
    .map((m) => getMissionDefinition(m.id))
    .filter((m): m is DailyMissionDefinition => Boolean(m));

  return {
    xpGained: res.outcome.totalXpGained,
    xpGainFromLevel: res.outcome.xpGainFromLevel ?? 0,
    xpGainFromMissions: res.outcome.xpGainFromMissions ?? 0,
    xpGainFromAchievements: res.outcome.xpGainFromAchievements ?? 0,
    perfectRunVerified: Boolean(res.outcome.perfectRunVerified),
    score: res.outcome.levelScore,
    stars: res.outcome.stars,
    effectiveMistakes: res.outcome.effectiveMistakes,
    effectiveTimeSec: res.outcome.effectiveTimeSec,
    hintUsed: res.outcome.hintUsed,
    isReplay: res.outcome.isReplay,
    unlockedBadges,
    completedMissions,
    nextUserFields: res.outcome.progress,
  };
}

export async function resetPlayerProgressApi(
  user: User
): Promise<{
  totalXp: number;
  streakDays: number;
  lastActiveDateKey?: string;
  weeklyKey?: string;
  weeklyXp?: number;
  weeklySolvedCount?: number;
  perfectRuns: number;
  currentGameId: GameId;
  currentLevelId: string;
  completedLevels: Record<string, CompletedLevelRecord>;
  unlockedAchievements: string[];
  recentActivity: ActivityEntry[];
  dailyMissions: DailyMissionsState;
}> {
  const res = await callAuthenticatedFunction<{
    ok: true;
    progress: {
      totalXp: number;
      streakDays: number;
      lastActiveDateKey?: string;
      weeklyKey?: string;
      weeklyXp?: number;
      weeklySolvedCount?: number;
      perfectRuns: number;
      currentGameId: GameId;
      currentLevelId: string;
      completedLevels: Record<string, CompletedLevelRecord>;
      unlockedAchievements: string[];
      recentActivity: ActivityEntry[];
      dailyMissions: DailyMissionsState;
    };
  }>(user, 'resetPlayerProgress', {});

  return res.progress;
}

export async function syncPublicDisplayNameApi(
  user: User,
  displayName?: string
): Promise<void> {
  await callAuthenticatedFunction<{ ok: true }>(user, 'syncPublicDisplayName', {
    ...(displayName ? { displayName } : {}),
  });
}

export interface ServerCompleteDailyChallengeResponse {
  ok: true;
  outcome: {
    dateKey: string;
    xpEarned: number;
    xpGainFromAchievements: number;
    totalXpGained: number;
    stars: number;
    completionRecord: DailyChallengeCompletionRecord;
    unlockedBadges: Array<{ id: string }>;
    dailyLeaderboardDoc: {
      uid: string;
      displayName: string;
      dailyChallengeXp: number;
      challengesCompleted: number;
      dailyStreak: number;
      lastCompletedDateKey: string;
      lastDifficulty: DailyChallengeDifficulty;
      bestTimeSec: number;
    };
    progress: ServerCompleteLevelResponse['outcome']['progress'];
  };
}

export async function submitDailyChallengeApi(
  user: User,
  params: {
    challengeId: string;
    timeSec: number;
    mistakes: number;
    hintUsed: boolean;
    requestId?: string;
    proof: LevelSubmissionProof;
  }
): Promise<{
  dateKey: string;
  xpEarned: number;
  xpGainFromAchievements: number;
  totalXpGained: number;
  stars: number;
  completionRecord: DailyChallengeCompletionRecord;
  unlockedBadges: AchievementDefinition[];
  nextUserFields: ServerCompleteLevelResponse['outcome']['progress'];
}> {
  const payload: Record<string, unknown> = {
    challengeId: params.challengeId,
    timeSec: params.timeSec,
    mistakes: params.mistakes,
    hintUsed: params.hintUsed,
    proof: params.proof,
  };
  if (params.requestId) {
    payload.requestId = params.requestId;
  }

  const res = await callAuthenticatedFunction<ServerCompleteDailyChallengeResponse>(
    user,
    'completeDailyChallenge',
    payload
  );

  const unlockedBadges = (res.outcome.unlockedBadges ?? [])
    .map((b) => ACHIEVEMENTS.find((a) => a.id === b.id))
    .filter((a): a is AchievementDefinition => Boolean(a));

  return {
    dateKey: res.outcome.dateKey,
    xpEarned: res.outcome.xpEarned,
    xpGainFromAchievements: res.outcome.xpGainFromAchievements ?? 0,
    totalXpGained: res.outcome.totalXpGained,
    stars: res.outcome.stars,
    completionRecord: res.outcome.completionRecord,
    unlockedBadges,
    nextUserFields: res.outcome.progress,
  };
}

