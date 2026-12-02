import { serverTimestamp } from 'firebase/firestore';
import { getPlayerRank } from '../data/achievementsData';
import { GameMeta, PlayerProgress } from '../types/game';

export interface PublicLeaderboardDoc {
  uid: string;
  displayName: string;
  totalXp: number;
  solvedCount: number;
  rankTitle: string;
  streakDays: number;
  specialty: string;
  updatedAt: ReturnType<typeof serverTimestamp>;
}

export function getTopGameSpecialty(
  completedLevels: PlayerProgress['completedLevels'],
  games: GameMeta[]
): string {
  let topGameTitle = games[0]?.title ?? 'Bug Hunter';
  let topCount = 0;

  for (const game of games) {
    const count = game.levels.filter((lvl) =>
      Boolean(completedLevels[lvl.id])
    ).length;
    if (count > topCount) {
      topCount = count;
      topGameTitle = game.title;
    }
  }

  return topGameTitle.slice(0, 40);
}

/**
 * Builds a strictly PII-free public leaderboard payload.
 * Never includes email, completedLevels map, recentActivity, or dailyMissions.
 * Note: Firestore rules deny direct client writes to /leaderboard/*; production writes
 * happen exclusively in functions/src/index.ts via Admin SDK transactions.
 */
export function buildPublicLeaderboardPayload(params: {
  uid: string;
  displayName: string;
  totalXp: number;
  solvedCount: number;
  streakDays: number;
  completedLevels: PlayerProgress['completedLevels'];
  games: GameMeta[];
}): PublicLeaderboardDoc {
  const safeXp = Math.max(0, Math.min(1000000, Math.round(params.totalXp)));
  const safeSolved = Math.max(0, Math.min(100, Math.round(params.solvedCount)));
  const safeStreak = Math.max(0, Math.min(10000, Math.round(params.streakDays)));
  const safeName = (params.displayName || 'Coder').trim().slice(0, 40) || 'Coder';
  const rank = getPlayerRank(safeXp);
  const specialty = getTopGameSpecialty(params.completedLevels, params.games);

  return {
    uid: params.uid,
    displayName: safeName,
    totalXp: safeXp,
    solvedCount: safeSolved,
    rankTitle: rank.title.slice(0, 40),
    streakDays: safeStreak,
    specialty,
    updatedAt: serverTimestamp(),
  };
}
