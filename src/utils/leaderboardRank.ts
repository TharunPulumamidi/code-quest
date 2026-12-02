import {
  DailyChallengeLeaderboardEntry,
  LeaderboardEntry,
  WeeklyLeaderboardEntry,
} from '../types/game';

export type RankedEntry<T> = T & { position: number };

export function sanitizeLeaderboardText(
  value: unknown,
  fallback: string,
  maxLen = 40
): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

export function clampLeaderboardInt(
  value: unknown,
  fallback: number,
  max: number
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  const rounded = Math.round(value);
  if (rounded < 0) return 0;
  return Math.min(max, rounded);
}

/**
 * Sorts All-Time entries deterministically (XP desc, solvedCount desc, streakDays desc, id asc)
 * and assigns standard competition positions (e.g. #1, #1, #3 for exact primary+secondary ties).
 */
export function rankAllTimeEntries(
  entries: LeaderboardEntry[],
  currentUserId?: string
): Array<RankedEntry<LeaderboardEntry>> {
  const sorted = [...entries]
    .map((entry) => ({
      ...entry,
      isCurrentUser: Boolean(currentUserId && entry.id === currentUserId),
    }))
    .sort((a, b) => {
      if (b.xp !== a.xp) return b.xp - a.xp;
      if (b.solvedCount !== a.solvedCount) return b.solvedCount - a.solvedCount;
      if (b.streakDays !== a.streakDays) return b.streakDays - a.streakDays;
      return a.id.localeCompare(b.id);
    });

  let currentPosition = 1;
  return sorted.map((entry, idx) => {
    if (idx > 0) {
      const prev = sorted[idx - 1];
      const tied =
        prev.xp === entry.xp && prev.solvedCount === entry.solvedCount;
      if (!tied) {
        currentPosition = idx + 1;
      }
    }
    return {
      ...entry,
      position: currentPosition,
    };
  });
}

/**
 * Sorts Weekly entries deterministically (weeklyXp desc, weeklySolvedCount desc, streakDays desc, id asc)
 * and assigns standard competition positions.
 */
export function rankWeeklyEntries(
  entries: WeeklyLeaderboardEntry[],
  currentUserId?: string
): Array<RankedEntry<WeeklyLeaderboardEntry>> {
  const sorted = [...entries]
    .map((entry) => ({
      ...entry,
      isCurrentUser: Boolean(currentUserId && entry.id === currentUserId),
    }))
    .sort((a, b) => {
      if (b.weeklyXp !== a.weeklyXp) return b.weeklyXp - a.weeklyXp;
      if (b.weeklySolvedCount !== a.weeklySolvedCount) {
        return b.weeklySolvedCount - a.weeklySolvedCount;
      }
      if (b.streakDays !== a.streakDays) return b.streakDays - a.streakDays;
      return a.id.localeCompare(b.id);
    });

  let currentPosition = 1;
  return sorted.map((entry, idx) => {
    if (idx > 0) {
      const prev = sorted[idx - 1];
      const tied =
        prev.weeklyXp === entry.weeklyXp &&
        prev.weeklySolvedCount === entry.weeklySolvedCount;
      if (!tied) {
        currentPosition = idx + 1;
      }
    }
    return {
      ...entry,
      position: currentPosition,
    };
  });
}

/**
 * Sorts Daily Challenge entries deterministically and assigns standard competition positions.
 */
export function rankDailyChallengeEntries(
  entries: DailyChallengeLeaderboardEntry[],
  currentUserId?: string
): Array<RankedEntry<DailyChallengeLeaderboardEntry>> {
  const sorted = [...entries]
    .map((entry) => ({
      ...entry,
      isCurrentUser: Boolean(currentUserId && entry.id === currentUserId),
    }))
    .sort((a, b) => {
      if (b.dailyChallengeXp !== a.dailyChallengeXp) {
        return b.dailyChallengeXp - a.dailyChallengeXp;
      }
      if (b.challengesCompleted !== a.challengesCompleted) {
        return b.challengesCompleted - a.challengesCompleted;
      }
      const aTime = a.bestTimeSec > 0 ? a.bestTimeSec : Number.MAX_SAFE_INTEGER;
      const bTime = b.bestTimeSec > 0 ? b.bestTimeSec : Number.MAX_SAFE_INTEGER;
      if (aTime !== bTime) return aTime - bTime;
      return a.id.localeCompare(b.id);
    });

  let currentPosition = 1;
  return sorted.map((entry, idx) => {
    if (idx > 0) {
      const prev = sorted[idx - 1];
      const tied =
        prev.dailyChallengeXp === entry.dailyChallengeXp &&
        prev.challengesCompleted === entry.challengesCompleted &&
        prev.bestTimeSec === entry.bestTimeSec;
      if (!tied) {
        currentPosition = idx + 1;
      }
    }
    return {
      ...entry,
      position: currentPosition,
    };
  });
}
