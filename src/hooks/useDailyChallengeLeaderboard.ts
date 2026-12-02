import { useCallback, useEffect, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { formatLeaderboardErrorMessage } from '../lib/leaderboardErrors';
import {
  DailyChallengeDifficulty,
  DailyChallengeLeaderboardEntry,
} from '../types/game';
import {
  clampLeaderboardInt,
  sanitizeLeaderboardText,
} from '../utils/leaderboardRank';

export interface DailyChallengeLeaderboardState {
  entries: DailyChallengeLeaderboardEntry[];
  loading: boolean;
  error: string | null;
  retry: () => void;
}

const DAILY_LEADERBOARD_QUERY_LIMIT = 50;

function normalizeDifficulty(val: unknown): DailyChallengeDifficulty {
  if (val === 'Easy' || val === 'Medium' || val === 'Hard') return val;
  return 'Easy';
}

export function useDailyChallengeLeaderboard(): DailyChallengeLeaderboardState {
  const [entries, setEntries] = useState<DailyChallengeLeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reconnectTick, setReconnectTick] = useState(0);

  const retry = useCallback(() => {
    setError(null);
    setLoading(true);
    setReconnectTick((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => setReconnectTick((prev) => prev + 1);
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, []);

  useEffect(() => {
    setLoading(true);
    const lbQuery = query(
      collection(db, 'dailyChallengeLeaderboard'),
      orderBy('dailyChallengeXp', 'desc'),
      limit(DAILY_LEADERBOARD_QUERY_LIMIT)
    );

    const unsubscribe = onSnapshot(
      lbQuery,
      (snapshot) => {
        const nextEntries: DailyChallengeLeaderboardEntry[] = snapshot.docs.map(
          (docSnap) => {
            const data = docSnap.data();
            return {
              id: docSnap.id,
              name: sanitizeLeaderboardText(data.displayName, 'Coder'),
              dailyChallengeXp: clampLeaderboardInt(data.dailyChallengeXp, 0, 1_000_000),
              challengesCompleted: clampLeaderboardInt(data.challengesCompleted, 0, 10_000),
              dailyStreak: clampLeaderboardInt(data.dailyStreak, 0, 10_000),
              lastCompletedDateKey:
                typeof data.lastCompletedDateKey === 'string' &&
                /^\d{4}-\d{2}-\d{2}$/.test(data.lastCompletedDateKey)
                  ? data.lastCompletedDateKey
                  : '',
              lastDifficulty: normalizeDifficulty(data.lastDifficulty),
              bestTimeSec: clampLeaderboardInt(data.bestTimeSec, 0, 86_400),
            };
          }
        );

        setEntries(nextEntries);
        setError(null);
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        setError(formatLeaderboardErrorMessage(err));
      }
    );

    return () => unsubscribe();
  }, [reconnectTick]);

  return { entries, loading, error, retry };
}
