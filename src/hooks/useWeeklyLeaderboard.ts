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
import { WeeklyLeaderboardEntry } from '../types/game';
import {
  clampLeaderboardInt,
  sanitizeLeaderboardText,
} from '../utils/leaderboardRank';
import { getCanonicalUtcWeekKey } from '../utils/scoring';

export interface WeeklyLeaderboardFeedState {
  weekKey: string;
  entries: WeeklyLeaderboardEntry[];
  loading: boolean;
  error: string | null;
  lastUpdatedAtMs: number | null;
  retry: () => void;
}

const WEEKLY_LEADERBOARD_QUERY_LIMIT = 50;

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

export function useWeeklyLeaderboard(): WeeklyLeaderboardFeedState {
  const [weekKey, setWeekKey] = useState<string>(() => getCanonicalUtcWeekKey());
  const [entries, setEntries] = useState<WeeklyLeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedAtMs, setLastUpdatedAtMs] = useState<number | null>(null);
  const [reconnectTick, setReconnectTick] = useState(0);

  const retry = useCallback(() => {
    setError(null);
    setLoading(true);
    setWeekKey(getCanonicalUtcWeekKey());
    setReconnectTick((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => setReconnectTick((prev) => prev + 1);
    window.addEventListener('online', handleOnline);

    const rolloverCheck = window.setInterval(() => {
      const currentWeek = getCanonicalUtcWeekKey();
      setWeekKey((prev) => (prev === currentWeek ? prev : currentWeek));
    }, 30_000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.clearInterval(rolloverCheck);
    };
  }, []);

  useEffect(() => {
    setLoading(true);
    const weeklyQuery = query(
      collection(db, 'weeklyLeaderboards', weekKey, 'entries'),
      orderBy('weeklyXp', 'desc'),
      limit(WEEKLY_LEADERBOARD_QUERY_LIMIT)
    );

    const unsubscribe = onSnapshot(
      weeklyQuery,
      (snapshot) => {
        const nextEntries: WeeklyLeaderboardEntry[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          return {
            id: docSnap.id,
            name: sanitizeLeaderboardText(data.displayName, 'Coder'),
            rankTitle: sanitizeLeaderboardText(data.rankTitle, 'Novice Compiler'),
            weekKey: sanitizeLeaderboardText(data.weekKey, weekKey, 10),
            weeklyXp: clampLeaderboardInt(data.weeklyXp, 0, 1_000_000),
            weeklySolvedCount: clampLeaderboardInt(data.weeklySolvedCount, 0, 1000),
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
  }, [weekKey, reconnectTick]);

  return { weekKey, entries, loading, error, lastUpdatedAtMs, retry };
}
