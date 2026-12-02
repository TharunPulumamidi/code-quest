import { LeaderboardEntry } from '../types/game';

/**
 * Public leaderboard data now lives in the PII-free Firestore `/leaderboard/{userId}` collection.
 * Fictional sample entries are no longer mixed with real player standings.
 */
export const EMPTY_LEADERBOARD_FALLBACK: LeaderboardEntry[] = [];
