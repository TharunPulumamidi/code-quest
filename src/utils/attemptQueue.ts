import { GameId } from '../types/game';
import { WrongSubmissionType } from '../lib/rewardApi';

export interface PendingWrongEvent {
  eventId: string;
  gameId: GameId;
  levelId: string;
  submissionType: WrongSubmissionType;
  attemptId?: string | null;
}

export interface PendingHintEvent {
  eventId: string;
  gameId: GameId;
  levelId: string;
  attemptId?: string | null;
}

export interface AttemptTrackingSnapshot {
  levelKey: string;
  attemptId: string | null;
  startedAtMs: number | null;
  confirmedMistakes: number;
  confirmedHintsUsed: number;
  pendingWrongEvents: PendingWrongEvent[];
  pendingHintEvents: PendingHintEvent[];
  syncError: string | null;
}

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

interface StoredAttemptQueuePayload {
  uid: string;
  levelId: string;
  attemptId: string | null;
  startedAtMs: number | null;
  pendingWrongEvents: PendingWrongEvent[];
  pendingHintEvents: PendingHintEvent[];
}

const VALID_GAME_IDS = new Set<string>([
  'bug-hunter',
  'output-master',
  'code-jumble',
  'missing-code',
  'algorithm-escape',
]);

function getDefaultSessionStorage(): StorageLike | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function getAttemptQueueStorageKey(uid: string, levelId: string): string {
  return `codequest_pending_attempt_${uid}_${levelId}`;
}

export function createEmptyAttemptSnapshot(levelKey = ''): AttemptTrackingSnapshot {
  return {
    levelKey,
    attemptId: null,
    startedAtMs: null,
    confirmedMistakes: 0,
    confirmedHintsUsed: 0,
    pendingWrongEvents: [],
    pendingHintEvents: [],
    syncError: null,
  };
}

export function enqueuePendingWrongEvent(
  snapshot: AttemptTrackingSnapshot,
  event: PendingWrongEvent
): AttemptTrackingSnapshot {
  if (snapshot.pendingWrongEvents.some((e) => e.eventId === event.eventId)) {
    return snapshot;
  }
  const normalized: PendingWrongEvent = {
    ...event,
    attemptId: event.attemptId !== undefined ? event.attemptId : snapshot.attemptId,
  };
  return {
    ...snapshot,
    pendingWrongEvents: [...snapshot.pendingWrongEvents, normalized],
  };
}

export function resolvePendingWrongEvent(
  snapshot: AttemptTrackingSnapshot,
  params: {
    eventId: string;
    confirmedMistakes: number;
    startedAtMs?: number;
    attemptId?: string;
  }
): AttemptTrackingSnapshot {
  const remaining = snapshot.pendingWrongEvents.filter(
    (e) => e.eventId !== params.eventId
  );
  return {
    ...snapshot,
    attemptId: params.attemptId ?? snapshot.attemptId,
    startedAtMs: params.startedAtMs ?? snapshot.startedAtMs,
    confirmedMistakes: Math.max(snapshot.confirmedMistakes, params.confirmedMistakes),
    pendingWrongEvents: remaining,
    syncError:
      remaining.length === 0 && snapshot.pendingHintEvents.length === 0
        ? null
        : snapshot.syncError,
  };
}

export function enqueuePendingHintEvent(
  snapshot: AttemptTrackingSnapshot,
  event: PendingHintEvent
): AttemptTrackingSnapshot {
  if (snapshot.pendingHintEvents.some((e) => e.eventId === event.eventId)) {
    return snapshot;
  }
  const normalized: PendingHintEvent = {
    ...event,
    attemptId: event.attemptId !== undefined ? event.attemptId : snapshot.attemptId,
  };
  return {
    ...snapshot,
    pendingHintEvents: [...snapshot.pendingHintEvents, normalized],
  };
}

export function resolvePendingHintEvent(
  snapshot: AttemptTrackingSnapshot,
  params: {
    eventId: string;
    confirmedHintsUsed: number;
    attemptId?: string;
  }
): AttemptTrackingSnapshot {
  const remaining = snapshot.pendingHintEvents.filter(
    (e) => e.eventId !== params.eventId
  );
  return {
    ...snapshot,
    attemptId: params.attemptId ?? snapshot.attemptId,
    confirmedHintsUsed: Math.max(snapshot.confirmedHintsUsed, params.confirmedHintsUsed),
    pendingHintEvents: remaining,
    syncError:
      remaining.length === 0 && snapshot.pendingWrongEvents.length === 0
        ? null
        : snapshot.syncError,
  };
}

/**
 * Drops queued wrong/hint events whose attempt has already been completed on the server
 * (either explicitly listed in completedAttemptIds, or tied to a prior attemptId that differs
 * from the fresh active attemptId issued after completion).
 */
export function dropCompletedAttemptEvents(
  snapshot: AttemptTrackingSnapshot,
  params: {
    activeAttemptId?: string | null;
    completedAttemptIds?: string[];
  }
): AttemptTrackingSnapshot {
  const completedSet = new Set(params.completedAttemptIds ?? []);
  const activeAttemptId = params.activeAttemptId ?? null;

  const isCompletedAttemptEvent = (eventAttemptId: string | null | undefined): boolean => {
    const resolvedId = eventAttemptId ?? snapshot.attemptId;
    if (!resolvedId) return false;
    if (completedSet.has(resolvedId)) return true;
    if (activeAttemptId && resolvedId !== activeAttemptId) return true;
    return false;
  };

  const nextWrong = snapshot.pendingWrongEvents.filter(
    (evt) => !isCompletedAttemptEvent(evt.attemptId)
  );
  const nextHints = snapshot.pendingHintEvents.filter(
    (evt) => !isCompletedAttemptEvent(evt.attemptId)
  );

  const snapshotAttemptCompleted = Boolean(
    snapshot.attemptId &&
      (completedSet.has(snapshot.attemptId) ||
        (activeAttemptId && snapshot.attemptId !== activeAttemptId))
  );

  return {
    ...snapshot,
    attemptId: activeAttemptId ?? (snapshotAttemptCompleted ? null : snapshot.attemptId),
    startedAtMs: snapshotAttemptCompleted ? null : snapshot.startedAtMs,
    pendingWrongEvents: nextWrong,
    pendingHintEvents: nextHints,
    syncError:
      nextWrong.length === 0 && nextHints.length === 0 ? null : snapshot.syncError,
  };
}

export function persistPendingAttemptSnapshot(
  uid: string,
  levelId: string,
  snapshot: AttemptTrackingSnapshot,
  storage: StorageLike | null = getDefaultSessionStorage()
): void {
  if (!storage || !uid || !levelId) return;
  const key = getAttemptQueueStorageKey(uid, levelId);
  try {
    if (
      snapshot.pendingWrongEvents.length === 0 &&
      snapshot.pendingHintEvents.length === 0
    ) {
      storage.removeItem(key);
      return;
    }

    const payload: StoredAttemptQueuePayload = {
      uid,
      levelId,
      attemptId: snapshot.attemptId,
      startedAtMs: snapshot.startedAtMs,
      pendingWrongEvents: snapshot.pendingWrongEvents,
      pendingHintEvents: snapshot.pendingHintEvents,
    };
    storage.setItem(key, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / security errors
  }
}

export function restorePendingAttemptSnapshot(
  uid: string,
  levelId: string,
  storage: StorageLike | null = getDefaultSessionStorage()
): AttemptTrackingSnapshot {
  const levelKey = `${uid}:${levelId}`;
  const empty = createEmptyAttemptSnapshot(levelKey);
  if (!storage || !uid || !levelId) return empty;

  const key = getAttemptQueueStorageKey(uid, levelId);
  try {
    const raw = storage.getItem(key);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<StoredAttemptQueuePayload>;
    if (!parsed || parsed.uid !== uid || parsed.levelId !== levelId) {
      return empty;
    }

    const storedAttemptId =
      typeof parsed.attemptId === 'string' && parsed.attemptId.trim()
        ? parsed.attemptId.trim()
        : null;

    const pendingWrongEvents: PendingWrongEvent[] = Array.isArray(parsed.pendingWrongEvents)
      ? parsed.pendingWrongEvents.filter(
          (item): item is PendingWrongEvent =>
            Boolean(item) &&
            typeof item === 'object' &&
            typeof item.eventId === 'string' &&
            item.eventId.length >= 8 &&
            typeof item.gameId === 'string' &&
            VALID_GAME_IDS.has(item.gameId) &&
            item.levelId === levelId &&
            typeof item.submissionType === 'string'
        )
      : [];

    const pendingHintEvents: PendingHintEvent[] = Array.isArray(parsed.pendingHintEvents)
      ? parsed.pendingHintEvents.filter(
          (item): item is PendingHintEvent =>
            Boolean(item) &&
            typeof item === 'object' &&
            typeof item.eventId === 'string' &&
            item.eventId.length >= 8 &&
            typeof item.gameId === 'string' &&
            VALID_GAME_IDS.has(item.gameId) &&
            item.levelId === levelId
        )
      : [];

    return {
      levelKey,
      attemptId: storedAttemptId,
      startedAtMs:
        typeof parsed.startedAtMs === 'number' &&
        Number.isFinite(parsed.startedAtMs) &&
        parsed.startedAtMs > 0
          ? parsed.startedAtMs
          : null,
      confirmedMistakes: 0,
      confirmedHintsUsed: 0,
      pendingWrongEvents,
      pendingHintEvents,
      syncError: null,
    };
  } catch {
    return empty;
  }
}

export function clearPendingAttemptStorage(
  uid: string,
  levelId: string,
  storage: StorageLike | null = getDefaultSessionStorage()
): void {
  if (!storage || !uid || !levelId) return;
  try {
    storage.removeItem(getAttemptQueueStorageKey(uid, levelId));
  } catch {
    // Ignore storage errors
  }
}

export function getDisplayedServerMistakes(snapshot: AttemptTrackingSnapshot): number {
  return snapshot.confirmedMistakes + snapshot.pendingWrongEvents.length;
}

export function getDisplayedServerHints(snapshot: AttemptTrackingSnapshot): number {
  return snapshot.confirmedHintsUsed + snapshot.pendingHintEvents.length;
}
