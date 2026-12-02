import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import {
  DAILY_CHALLENGE_XP_BY_DIFFICULTY,
  getDailyChallengeForDate,
} from '../data/dailyChallengesData';
import { getTodayUtcDateKey } from '../data/dailyMissionsData';
import {
  isFunctionsUnavailableError,
  submitDailyChallengeApi,
} from '../lib/rewardApi';
import {
  ActivityEntry,
  AchievementDefinition,
  CompletedLevelRecord,
  DailyChallengeCompletionRecord,
  DailyChallengeConfig,
  DailyChallengeDifficulty,
  DailyChallengeGameId,
  DailyMissionsState,
  GameId,
  LevelSubmissionProof,
} from '../types/game';
import { getTimeUntilNextUtcMidnight } from '../utils/utcCountdown';

const GUEST_DAILY_HISTORY_KEY = 'codequest_guest_daily_challenges_v1';
const DAILY_HISTORY_LIMIT = 40;

function isValidDifficulty(v: unknown): v is DailyChallengeDifficulty {
  return v === 'Easy' || v === 'Medium' || v === 'Hard';
}

function isValidDailyGameId(v: unknown): v is DailyChallengeGameId {
  return (
    v === 'bug-hunter' ||
    v === 'output-master' ||
    v === 'code-jumble' ||
    v === 'missing-code'
  );
}

function normalizeRecord(raw: unknown): DailyChallengeCompletionRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.dateKey !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(r.dateKey)) {
    return null;
  }
  if (typeof r.challengeId !== 'string' || !r.challengeId) return null;
  return {
    dateKey: r.dateKey,
    challengeId: r.challengeId,
    title: typeof r.title === 'string' && r.title ? r.title : 'Daily Challenge',
    topic: typeof r.topic === 'string' && r.topic ? r.topic : 'C Programming',
    gameId: isValidDailyGameId(r.gameId) ? r.gameId : 'bug-hunter',
    difficulty: isValidDifficulty(r.difficulty) ? r.difficulty : 'Easy',
    xpEarned:
      typeof r.xpEarned === 'number' && Number.isFinite(r.xpEarned)
        ? Math.max(0, Math.round(r.xpEarned))
        : 0,
    stars:
      typeof r.stars === 'number' && Number.isFinite(r.stars)
        ? Math.max(1, Math.min(3, Math.round(r.stars)))
        : 3,
    timeSec:
      typeof r.timeSec === 'number' && Number.isFinite(r.timeSec)
        ? Math.max(0, Math.round(r.timeSec))
        : 0,
    mistakes:
      typeof r.mistakes === 'number' && Number.isFinite(r.mistakes)
        ? Math.max(0, Math.round(r.mistakes))
        : 0,
    hintUsed: Boolean(r.hintUsed),
    completedAt:
      typeof r.completedAt === 'string' ? r.completedAt : new Date().toISOString(),
  };
}

function loadGuestDailyHistory(): DailyChallengeCompletionRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(GUEST_DAILY_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeRecord)
      .filter((r): r is DailyChallengeCompletionRecord => r !== null)
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey))
      .slice(0, DAILY_HISTORY_LIMIT);
  } catch {
    return [];
  }
}

export interface SubmitDailyChallengeOutcome {
  xpEarned: number;
  xpGainFromAchievements: number;
  totalXpGained: number;
  stars: number;
  practiceMode: boolean;
  completionRecord: DailyChallengeCompletionRecord;
  unlockedBadges: AchievementDefinition[];
}

export function useDailyChallenge(params: {
  applyServerDailyChallengeOutcome: (args: {
    nextUserFields: {
      totalXp: number;
      streakDays: number;
      lastActiveDateKey?: string;
      perfectRuns: number;
      currentGameId: GameId;
      currentLevelId: string;
      completedLevels: Record<string, CompletedLevelRecord>;
      unlockedAchievements: string[];
      recentActivity: ActivityEntry[];
      dailyMissions: DailyMissionsState;
    };
    unlockedBadges: AchievementDefinition[];
  }) => void;
  applyGuestDailyChallengeReward: (args: {
    challenge: DailyChallengeConfig;
    xpEarned: number;
    stars: number;
    dateKey: string;
  }) => { totalXpGained: number; unlockedBadges: AchievementDefinition[] };
}) {
  const { applyServerDailyChallengeOutcome, applyGuestDailyChallengeReward } = params;
  const { user, authLoading } = useAuth();

  const [todayDateKey, setTodayDateKey] = useState<string>(() => getTodayUtcDateKey());
  const [guestHistory, setGuestHistory] = useState<DailyChallengeCompletionRecord[]>(
    loadGuestDailyHistory
  );
  const [cloudHistory, setCloudHistory] = useState<DailyChallengeCompletionRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState<boolean>(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [onlineRewardsUnavailable, setOnlineRewardsUnavailable] = useState<boolean>(false);

  // Automatically flip todayDateKey at 00:00:00 UTC if page stays open across UTC midnight
  useEffect(() => {
    const syncDateKey = () => {
      const current = getTodayUtcDateKey();
      setTodayDateKey((prev) => (prev === current ? prev : current));
    };
    syncDateKey();

    const { totalMs } = getTimeUntilNextUtcMidnight();
    const timeoutId = window.setTimeout(() => {
      syncDateKey();
    }, Math.min(totalMs + 250, 2_147_483_647));

    const intervalId = window.setInterval(syncDateKey, 30_000);
    return () => {
      window.clearTimeout(timeoutId);
      window.clearInterval(intervalId);
    };
  }, [todayDateKey]);

  useEffect(() => {
    if (!user) {
      setOnlineRewardsUnavailable(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) return;
    try {
      window.localStorage.setItem(
        GUEST_DAILY_HISTORY_KEY,
        JSON.stringify(guestHistory.slice(0, DAILY_HISTORY_LIMIT))
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [guestHistory, user]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setCloudHistory([]);
      setHistoryError(null);
      setHistoryLoading(false);
      return;
    }

    setHistoryLoading(true);
    const q = query(
      collection(db, 'users', user.uid, 'dailyChallenges'),
      orderBy('dateKey', 'desc'),
      limit(DAILY_HISTORY_LIMIT)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const records = snapshot.docs
          .map((docSnap) => normalizeRecord(docSnap.data()))
          .filter((r): r is DailyChallengeCompletionRecord => r !== null);
        setCloudHistory(records);
        setHistoryError(null);
        setHistoryLoading(false);
      },
      (err) => {
        setHistoryLoading(false);
        setHistoryError(
          err instanceof Error
            ? err.message
            : 'Unable to load your daily challenge history.'
        );
      }
    );

    return () => unsubscribe();
  }, [user, authLoading]);

  const todayChallenge = useMemo(
    () => getDailyChallengeForDate(todayDateKey),
    [todayDateKey]
  );

  const history = user ? cloudHistory : guestHistory;

  const todayCompletion = useMemo(
    () => history.find((item) => item.dateKey === todayDateKey) ?? null,
    [history, todayDateKey]
  );

  const totalDailyChallengeXp = useMemo(
    () => history.reduce((sum, item) => sum + item.xpEarned, 0),
    [history]
  );

  const submitTodayChallenge = useCallback(
    async (args: {
      challengeId: string;
      timeSec: number;
      mistakes: number;
      hintUsed: boolean;
      stars: number;
      requestId: string;
      proof: LevelSubmissionProof;
    }): Promise<SubmitDailyChallengeOutcome> => {
      if (authLoading) {
        throw new Error(
          'Authentication is still initializing. Please wait a moment and retry.'
        );
      }

      if (user) {
        try {
          const res = await submitDailyChallengeApi(user, {
            challengeId: args.challengeId,
            timeSec: args.timeSec,
            mistakes: args.mistakes,
            hintUsed: args.hintUsed,
            requestId: args.requestId,
            proof: args.proof,
          });
          setOnlineRewardsUnavailable(false);

          applyServerDailyChallengeOutcome({
            nextUserFields: res.nextUserFields,
            unlockedBadges: res.unlockedBadges,
          });

          setCloudHistory((prev) => {
            const filtered = prev.filter(
              (r) => r.dateKey !== res.completionRecord.dateKey
            );
            return [res.completionRecord, ...filtered].slice(0, DAILY_HISTORY_LIMIT);
          });

          return {
            xpEarned: res.xpEarned,
            xpGainFromAchievements: res.xpGainFromAchievements,
            totalXpGained: res.totalXpGained,
            stars: res.stars,
            practiceMode: false,
            completionRecord: res.completionRecord,
            unlockedBadges: res.unlockedBadges,
          };
        } catch (err) {
          if (isFunctionsUnavailableError(err)) {
            setOnlineRewardsUnavailable(true);
            const fallbackRecord: DailyChallengeCompletionRecord = {
              dateKey: todayDateKey,
              challengeId: todayChallenge.id,
              title: todayChallenge.title,
              topic: todayChallenge.topic,
              gameId: todayChallenge.gameId,
              difficulty: todayChallenge.difficulty,
              xpEarned: 0,
              stars: args.stars,
              timeSec: args.timeSec,
              mistakes: args.mistakes,
              hintUsed: args.hintUsed,
              completedAt: new Date().toISOString(),
            };
            return {
              xpEarned: 0,
              xpGainFromAchievements: 0,
              totalXpGained: 0,
              stars: args.stars,
              practiceMode: true,
              completionRecord: fallbackRecord,
              unlockedBadges: [],
            };
          }
          throw err;
        }
      }

      // Guest localStorage path (single completion per dateKey enforced locally too)
      const existingGuest = guestHistory.find((r) => r.dateKey === todayDateKey);
      if (existingGuest) {
        throw new Error(
          'You have already completed today’s Daily Coding Challenge in this guest session.'
        );
      }

      const xpEarned = DAILY_CHALLENGE_XP_BY_DIFFICULTY[todayChallenge.difficulty];
      const record: DailyChallengeCompletionRecord = {
        dateKey: todayDateKey,
        challengeId: todayChallenge.id,
        title: todayChallenge.title,
        topic: todayChallenge.topic,
        gameId: todayChallenge.gameId,
        difficulty: todayChallenge.difficulty,
        xpEarned,
        stars: args.stars,
        timeSec: Math.max(1, Math.round(args.timeSec)),
        mistakes: Math.max(0, Math.round(args.mistakes)),
        hintUsed: Boolean(args.hintUsed),
        completedAt: new Date().toISOString(),
      };

      const rewardRes = applyGuestDailyChallengeReward({
        challenge: todayChallenge,
        xpEarned,
        stars: args.stars,
        dateKey: todayDateKey,
      });

      setGuestHistory((prev) =>
        [record, ...prev.filter((r) => r.dateKey !== todayDateKey)].slice(
          0,
          DAILY_HISTORY_LIMIT
        )
      );

      return {
        xpEarned,
        xpGainFromAchievements: Math.max(0, rewardRes.totalXpGained - xpEarned),
        totalXpGained: rewardRes.totalXpGained,
        stars: args.stars,
        practiceMode: false,
        completionRecord: record,
        unlockedBadges: rewardRes.unlockedBadges,
      };
    },
    [
      authLoading,
      user,
      applyServerDailyChallengeOutcome,
      todayDateKey,
      todayChallenge,
      guestHistory,
      applyGuestDailyChallengeReward,
    ]
  );

  return {
    todayDateKey,
    todayChallenge,
    todayCompletion,
    history,
    historyLoading,
    historyError,
    totalDailyChallengeXp,
    onlineRewardsUnavailable,
    submitTodayChallenge,
  };
}
