export function calculateLevelScore(stars: number, timeSec: number): number {
  const clampedStars = Math.max(1, Math.min(3, Math.round(stars)));
  const safeTime = Math.max(0, Math.round(timeSec));

  if (clampedStars === 3) {
    return 90 + Math.max(0, 10 - Math.floor(safeTime / 15));
  }
  if (clampedStars === 2) {
    return 75 + Math.max(0, 10 - Math.floor(safeTime / 20));
  }
  return 60 + Math.max(0, 10 - Math.floor(safeTime / 25));
}

export function calculateXpForStars(baseXp: number, stars: number): number {
  const clampedStars = Math.max(1, Math.min(3, Math.round(stars)));
  const multiplier = clampedStars === 3 ? 1.25 : clampedStars === 2 ? 1.0 : 0.8;
  return Math.round(baseXp * multiplier);
}

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function getPreviousDateKey(dateKey: string): string {
  if (!DATE_KEY_PATTERN.test(dateKey)) return '';
  const [y, m, d] = dateKey.split('-').map(Number);
  const prev = new Date(Date.UTC(y, m - 1, d - 1));
  return prev.toISOString().slice(0, 10);
}

/**
 * Updates daily streak on a level completion:
 * - Replays keep streakDays and lastActiveDateKey unchanged.
 * - Non-replay completions check activityDateKey (UTC YYYY-MM-DD on server):
 *   yesterday -> streakDays + 1
 *   today -> streakDays unchanged
 *   older or missing -> 1
 */
export function computeNextDailyStreak(params: {
  currentStreakDays: number;
  lastActiveDateKey?: string;
  activityDateKey: string;
  isReplay: boolean;
}): { streakDays: number; lastActiveDateKey: string } {
  const { currentStreakDays, lastActiveDateKey, activityDateKey, isReplay } = params;
  const safeCurrent =
    Number.isFinite(currentStreakDays) && currentStreakDays >= 0
      ? Math.min(10000, Math.round(currentStreakDays))
      : 1;
  const cleanPrevKey =
    typeof lastActiveDateKey === 'string' && DATE_KEY_PATTERN.test(lastActiveDateKey)
      ? lastActiveDateKey
      : '';

  if (isReplay) {
    return {
      streakDays: safeCurrent,
      lastActiveDateKey: cleanPrevKey,
    };
  }

  if (cleanPrevKey === activityDateKey) {
    return {
      streakDays: safeCurrent,
      lastActiveDateKey: activityDateKey,
    };
  }

  const yesterdayKey = getPreviousDateKey(activityDateKey);
  if (cleanPrevKey && cleanPrevKey === yesterdayKey) {
    return {
      streakDays: Math.min(10000, safeCurrent + 1),
      lastActiveDateKey: activityDateKey,
    };
  }

  return {
    streakDays: 1,
    lastActiveDateKey: activityDateKey,
  };
}

/**
 * Returns the canonical UTC week key (YYYY-MM-DD of that week's Monday at 00:00:00Z).
 * Ensures client and Cloud Functions always agree on exact weekly boundaries.
 */
export function getCanonicalUtcWeekKey(now: Date = new Date()): string {
  const utcDay = now.getUTCDay(); // 0 = Sun, 1 = Mon, ... 6 = Sat
  const daysSinceMonday = (utcDay + 6) % 7;
  const mondayUtc = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() - daysSinceMonday
    )
  );
  return mondayUtc.toISOString().slice(0, 10);
}

/**
 * Given a Monday YYYY-MM-DD week key, returns the corresponding Sunday YYYY-MM-DD key.
 */
export function getUtcWeekEndDateKey(weekKey: string): string {
  if (!DATE_KEY_PATTERN.test(weekKey)) return '';
  const [y, m, d] = weekKey.split('-').map(Number);
  const sundayUtc = new Date(Date.UTC(y, m - 1, d + 6));
  return sundayUtc.toISOString().slice(0, 10);
}

/**
 * Computes the next weekly XP and solved counts, automatically resetting to 0
 * when advancing into a new UTC week.
 */
export function computeNextWeeklyStats(params: {
  currentWeekKey?: string;
  currentWeeklyXp?: number;
  currentWeeklySolvedCount?: number;
  activeWeekKey: string;
  xpGained: number;
  solvedIncrement: number;
}): {
  weeklyKey: string;
  weeklyXp: number;
  weeklySolvedCount: number;
} {
  const sameWeek =
    typeof params.currentWeekKey === 'string' &&
    params.currentWeekKey === params.activeWeekKey;

  const baseXp =
    sameWeek &&
    typeof params.currentWeeklyXp === 'number' &&
    Number.isFinite(params.currentWeeklyXp) &&
    params.currentWeeklyXp >= 0
      ? Math.round(params.currentWeeklyXp)
      : 0;

  const baseSolved =
    sameWeek &&
    typeof params.currentWeeklySolvedCount === 'number' &&
    Number.isFinite(params.currentWeeklySolvedCount) &&
    params.currentWeeklySolvedCount >= 0
      ? Math.round(params.currentWeeklySolvedCount)
      : 0;

  const safeXpGain =
    Number.isFinite(params.xpGained) && params.xpGained > 0
      ? Math.round(params.xpGained)
      : 0;

  const safeSolvedInc =
    Number.isFinite(params.solvedIncrement) && params.solvedIncrement > 0
      ? Math.round(params.solvedIncrement)
      : 0;

  return {
    weeklyKey: params.activeWeekKey,
    weeklyXp: Math.min(1000000, baseXp + safeXpGain),
    weeklySolvedCount: Math.min(1000, baseSolved + safeSolvedInc),
  };
}
