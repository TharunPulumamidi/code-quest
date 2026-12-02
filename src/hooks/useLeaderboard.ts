import { useCallback, useEffect, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  Timestamp,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { formatLeaderboardErrorMessage } from '../lib/leaderboardErrors';
import { LeaderboardEntry } from '../types/game';
import {
  clampLeaderboardInt,
  sanitizeLeaderboardText,
} from '../utils/leaderboardRank';

export interface LeaderboardFeedState {
  entries: LeaderboardEntry[];
  loading: boolean;
  error: string | null;
  lastUpdatedAtMs: number | null;
  retry: () => void;
}

const LEADERBOARD_QUERY_LIMIT = 50;

function extractTimestampMs(val: unknown): number | undefined {
  if (val instanceof Timestamp) {
    return val.toMillis();
  }
  if (
    val &&
    typeof val === 'object' &&
    'toMillis' in val &&
    typeof (val as { toMillis?: unknown }).toMillis === 'function'
  ) {
    return (val as { toMillis: () => number }).toMillis();
  }
  return undefined;
}

export function useLeaderboard(): LeaderboardFeedState {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedAtMs, setLastUpdatedAtMs] = useState<number | null>(null);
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
    const leaderboardQuery = query(
      collection(db, 'leaderboard'),
      orderBy('totalXp', 'desc'),
      limit(LEADERBOARD_QUERY_LIMIT)
    );

    const unsubscribe = onSnapshot(
      leaderboardQuery,
      (snapshot) => {
        const nextEntries: LeaderboardEntry[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          return {
            id: docSnap.id,
            name: sanitizeLeaderboardText(data.displayName, 'Coder'),
            rankTitle: sanitizeLeaderboardText(data.rankTitle, 'Novice Compiler'),
            xp: clampLeaderboardInt(data.totalXp, 0, 1_000_000),
            solvedCount: clampLeaderboardInt(data.solvedCount, 0, 100),
            streakDays: clampLeaderboardInt(data.streakDays, 0, 10_000),
            specialty: sanitizeLeaderboardText(data.specialty, 'Bug Hunter'),
            updatedAtMs: extractTimestampMs(data.updatedAt),
          };
        });

        setEntries(nextEntries);
        setError(null);
        setLastUpdatedAtMs(Date.now());
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        setError(formatLeaderboardErrorMessage(err));
      }
    );

    return () => unsubscribe();
  }, [reconnectTick]);

  return { entries, loading, error, lastUpdatedAtMs, retry };
}
