import { ACHIEVEMENTS } from '../data/achievementsData';
import { applySolveToDailyMissions } from '../data/dailyMissionsData';
import { GAMES_DATA } from '../data/gamesData';
import {
  ActivityEntry,
  AchievementDefinition,
  CompletedLevelRecord,
  DailyMissionDefinition,
  DailyMissionsState,
  GameId,
  PlayerProgress,
} from '../types/game';
import {
  calculateLevelScore,
  calculateXpForStars,
  computeNextDailyStreak,
} from '../utils/scoring';

/**
 * Server-portable level completion submission payload.
 * In a trusted backend (Firebase Cloud Function or Cloud Run with firebase-admin),
 * the client submits the level ID, game ID, elapsed time, and verification proof;
 * the backend independently derives XP, score, daily missions, and achievements
 * inside an atomic Firestore transaction rather than trusting client-supplied XP totals.
 */
export interface LevelCompletionSubmission {
  levelId: string;
  gameId: GameId;
  stars: number;
  timeSec: number;
}

export interface ComputedRewardOutcome {
  xpGainFromLevel: number;
  xpGainFromMissions: number;
  xpGainFromAchievements: number;
  totalXpGained: number;
  levelScore: number;
  isReplay: boolean;
  updatedRecord: CompletedLevelRecord;
  activityEntry: ActivityEntry;
  nextCompletedLevels: Record<string, CompletedLevelRecord>;
  nextActivity: ActivityEntry[];
  nextPerfectRuns: number;
  nextTotalXp: number;
  nextStreakDays: number;
  nextLastActiveDateKey: string;
  nextUnlockedAchievements: string[];
  nextDailyMissions: DailyMissionsState;
  unlockedBadges: AchievementDefinition[];
  completedMissions: DailyMissionDefinition[];
}

export const TRUSTED_BACKEND_REWARD_CONTRACT = {
  endpoints: [
    'POST /completeLevel (functions/src/index.ts)',
    'POST /resetPlayerProgress (functions/src/index.ts)',
    'POST /syncPublicDisplayName (functions/src/index.ts)',
  ],
  authVerification: 'Verify Firebase ID Token via adminAuth.verifyIdToken(bearerToken)',
  serverTruthSources: [
    'functions/src/shared/data/gamesData.ts (100 levels & solutions)',
    'functions/src/shared/data/achievementsData.ts',
    'functions/src/shared/data/dailyMissionsData.ts',
  ],
  hardenedRuleEnforcement:
    'Client updates to totalXp, streakDays, perfectRuns, completedLevels, unlockedAchievements, recentActivity, dailyMissions, and /leaderboard/* writes are denied in firestore.rules and handled exclusively inside Cloud Functions Admin SDK transactions.',
} as const;

/**
 * Pure deterministic reward calculation used for local guest mode (localStorage)
 * and mirrored in functions/src/rewardEngine.ts for trusted server transactions.
 */
export function computeTrustedLevelReward(params: {
  current: PlayerProgress & { dailyMissions: DailyMissionsState };
  submission: LevelCompletionSubmission;
  dateKey: string;
  playerSalt: string;
}): ComputedRewardOutcome {
  const { current, submission, dateKey, playerSalt } = params;
  const game = GAMES_DATA.find((g) => g.id === submission.gameId);
  const canonicalLevel = game?.levels.find((l) => l.id === submission.levelId);
  if (!canonicalLevel) {
    throw new Error(`Unknown level submission: ${submission.gameId}/${submission.levelId}`);
  }

  const existing = current.completedLevels[canonicalLevel.id];
  const clampedStars = Math.max(1, Math.min(3, Math.round(submission.stars)));
  const targetXpForLevel = calculateXpForStars(canonicalLevel.xpReward, clampedStars);

  let xpGainFromLevel = 0;
  if (!existing) {
    xpGainFromLevel = targetXpForLevel;
  } else if (targetXpForLevel > existing.xpEarned) {
    xpGainFromLevel = targetXpForLevel - existing.xpEarned;
  }

  const safeTimeSec = Math.max(0, Math.round(submission.timeSec));
  const levelScore = calculateLevelScore(clampedStars, safeTimeSec);
  const existingBestScore = existing
    ? existing.bestScore ?? calculateLevelScore(existing.stars, existing.bestTimeSec)
    : 0;

  const missionOutcome = applySolveToDailyMissions({
    current: current.dailyMissions,
    event: {
      gameId: canonicalLevel.gameId,
      levelId: canonicalLevel.id,
      stars: clampedStars,
      timeSec: safeTimeSec,
    },
    dateKey,
    playerSalt,
  });

  const updatedRecord: CompletedLevelRecord = {
    levelId: canonicalLevel.id,
    gameId: canonicalLevel.gameId,
    stars: existing ? Math.max(existing.stars, clampedStars) : clampedStars,
    bestTimeSec: existing
      ? Math.min(existing.bestTimeSec, safeTimeSec)
      : safeTimeSec,
    bestScore: Math.max(existingBestScore, levelScore),
    xpEarned: existing
      ? Math.max(existing.xpEarned, targetXpForLevel)
      : targetXpForLevel,
    completedAt: new Date().toISOString(),
  };

  const activityEntry: ActivityEntry = {
    id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    gameId: canonicalLevel.gameId,
    levelTitle: canonicalLevel.title.slice(0, 60),
    xpEarned: xpGainFromLevel + missionOutcome.bonusXp,
    stars: clampedStars,
    timestamp: new Date().toISOString(),
  };

  const nextCompletedLevels = {
    ...current.completedLevels,
    [canonicalLevel.id]: updatedRecord,
  };
  const nextActivity = [activityEntry, ...current.recentActivity].slice(0, 20);
  const nextPerfectRuns = Math.min(
    10000,
    current.perfectRuns +
      (clampedStars === 3 && (!existing || existing.stars < 3) ? 1 : 0)
  );

  const isReplay = Boolean(existing);
  const streakOutcome = computeNextDailyStreak({
    currentStreakDays: current.streakDays,
    lastActiveDateKey: current.lastActiveDateKey,
    activityDateKey: dateKey,
    isReplay,
  });

  const candidateState: PlayerProgress = {
    ...current,
    totalXp: Math.min(
      1000000,
      current.totalXp + xpGainFromLevel + missionOutcome.bonusXp
    ),
    streakDays: streakOutcome.streakDays,
    lastActiveDateKey: streakOutcome.lastActiveDateKey,
    perfectRuns: nextPerfectRuns,
    completedLevels: nextCompletedLevels,
    recentActivity: nextActivity,
    dailyMissions: missionOutcome.nextState,
  };

  let xpGainFromAchievements = 0;
  const unlockedBadges: AchievementDefinition[] = [];
  const nextUnlockedIds = new Set(current.unlockedAchievements);

  for (const ach of ACHIEVEMENTS) {
    if (!nextUnlockedIds.has(ach.id) && ach.checkUnlocked(candidateState)) {
      nextUnlockedIds.add(ach.id);
      unlockedBadges.push(ach);
      xpGainFromAchievements += ach.xpBonus;
    }
  }

  const nextTotalXp = Math.min(
    1000000,
    candidateState.totalXp + xpGainFromAchievements
  );
  const nextUnlockedAchievements = Array.from(nextUnlockedIds).slice(0, 30);

  return {
    xpGainFromLevel,
    xpGainFromMissions: missionOutcome.bonusXp,
    xpGainFromAchievements,
    totalXpGained: xpGainFromLevel + missionOutcome.bonusXp + xpGainFromAchievements,
    levelScore,
    isReplay,
    updatedRecord,
    activityEntry,
    nextCompletedLevels,
    nextActivity,
    nextPerfectRuns,
    nextTotalXp,
    nextStreakDays: streakOutcome.streakDays,
    nextLastActiveDateKey: streakOutcome.lastActiveDateKey,
    nextUnlockedAchievements,
    nextDailyMissions: missionOutcome.nextState,
    unlockedBadges,
    completedMissions: missionOutcome.completedNow,
  };
}
