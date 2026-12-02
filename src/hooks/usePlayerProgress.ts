import { useState, useEffect, useCallback, useRef } from 'react';
import {
  doc,
  onSnapshot,
  setDoc,
  updateDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { updateProfile } from 'firebase/auth';
import {
  ActivityEntry,
  AchievementDefinition,
  CompletedLevelRecord,
  DailyChallengeConfig,
  DailyMissionDefinition,
  DailyMissionsState,
  GameId,
  LevelConfig,
  LevelSubmissionProof,
  PlayerProgress,
} from '../types/game';
import { ACHIEVEMENTS } from '../data/achievementsData';
import { computeNextDailyStreak } from '../utils/scoring';
import {
  createDailyMissionsState,
  getMissionDateKeyForPlayer,
  getTodayDateKey,
  getTodayUtcDateKey,
  normalizeDailyMissionsState,
} from '../data/dailyMissionsData';
import { soundFX } from '../utils/sound';
import { db } from '../lib/firebase';
import { OperationType, handleFirestoreError } from '../lib/firestoreError';
import { computeTrustedLevelReward } from '../services/rewardValidator';
import {
  resetPlayerProgressApi,
  submitLevelCompletionApi,
  syncPublicDisplayNameApi,
} from '../lib/rewardApi';
import { useAuth } from '../context/AuthContext';

const GUEST_STORAGE_KEY = 'codequest_guest_progress_v1';

type ExtendedProgress = PlayerProgress & {
  currentGameId?: GameId;
  currentLevelId?: string;
  dailyMissions: DailyMissionsState;
};

const createEmptyProgress = (
  playerName = 'Guest Player',
  playerSalt = 'guest'
): ExtendedProgress => ({
  playerName,
  totalXp: 0,
  streakDays: 1,
  lastActiveDateKey: '',
  perfectRuns: 0,
  soundEnabled: true,
  currentGameId: 'bug-hunter',
  currentLevelId: 'bh-1',
  completedLevels: {},
  unlockedAchievements: [],
  recentActivity: [],
  dailyMissions: createDailyMissionsState(getTodayDateKey(), playerSalt),
});

function loadGuestProgress(): ExtendedProgress {
  const todayKey = getTodayDateKey();
  if (typeof window === 'undefined') return createEmptyProgress('Guest Player', 'guest');
  try {
    const raw = window.localStorage.getItem(GUEST_STORAGE_KEY);
    if (!raw) return createEmptyProgress('Guest Player', 'guest');
    const parsed = JSON.parse(raw) as Partial<ExtendedProgress>;
    const base = createEmptyProgress('Guest Player', 'guest');
    return {
      ...base,
      playerName:
        typeof parsed.playerName === 'string' && parsed.playerName.trim()
          ? parsed.playerName.trim().slice(0, 40)
          : base.playerName,
      totalXp:
        typeof parsed.totalXp === 'number' &&
        Number.isFinite(parsed.totalXp) &&
        parsed.totalXp >= 0
          ? Math.round(parsed.totalXp)
          : 0,
      streakDays:
        typeof parsed.streakDays === 'number' &&
        Number.isFinite(parsed.streakDays) &&
        parsed.streakDays >= 0
          ? Math.round(parsed.streakDays)
          : 1,
      lastActiveDateKey:
        typeof parsed.lastActiveDateKey === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(parsed.lastActiveDateKey)
          ? parsed.lastActiveDateKey
          : '',
      perfectRuns:
        typeof parsed.perfectRuns === 'number' &&
        Number.isFinite(parsed.perfectRuns) &&
        parsed.perfectRuns >= 0
          ? Math.round(parsed.perfectRuns)
          : 0,
      soundEnabled:
        typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
      currentGameId: parsed.currentGameId ?? 'bug-hunter',
      currentLevelId:
        typeof parsed.currentLevelId === 'string' ? parsed.currentLevelId : 'bh-1',
      completedLevels:
        parsed.completedLevels && typeof parsed.completedLevels === 'object'
          ? parsed.completedLevels
          : {},
      unlockedAchievements: Array.isArray(parsed.unlockedAchievements)
        ? parsed.unlockedAchievements
        : [],
      recentActivity: Array.isArray(parsed.recentActivity)
        ? parsed.recentActivity
        : [],
      dailyMissions: normalizeDailyMissionsState(
        parsed.dailyMissions,
        todayKey,
        'guest'
      ),
    };
  } catch {
    return createEmptyProgress('Guest Player', 'guest');
  }
}

export function isLevelUnlocked(
  gameLevels: LevelConfig[],
  levelNumber: number,
  completedLevels: PlayerProgress['completedLevels']
): boolean {
  if (!Number.isInteger(levelNumber) || levelNumber < 1 || levelNumber > gameLevels.length) {
    return false;
  }
  if (levelNumber === 1) return true;
  const previousLevel = gameLevels.find((l) => l.levelNumber === levelNumber - 1);
  if (!previousLevel) return false;
  return Boolean(completedLevels[previousLevel.id]);
}

export interface RecordLevelCompletionParams {
  levelId: string;
  gameId: GameId;
  levelTitle: string;
  baseXp: number;
  stars: number;
  timeSec: number;
  mistakes?: number;
  hintUsed?: boolean;
  attemptId?: string;
  requestId?: string;
  proof?: LevelSubmissionProof;
}

export interface RecordLevelCompletionOutcome {
  xpGained: number;
  xpGainFromLevel: number;
  xpGainFromMissions: number;
  xpGainFromAchievements: number;
  perfectRunVerified: boolean;
  score: number;
  stars: number;
  effectiveMistakes?: number;
  effectiveTimeSec?: number;
  hintUsed?: boolean;
  isReplay: boolean;
  unlockedBadges: AchievementDefinition[];
  completedMissions: DailyMissionDefinition[];
}

export function usePlayerProgress() {
  const { user, authLoading } = useAuth();
  const [guestProgress, setGuestProgress] = useState<ExtendedProgress>(loadGuestProgress);
  const [cloudProgress, setCloudProgress] = useState<ExtendedProgress | null>(null);
  const [progressLoading, setProgressLoading] = useState<boolean>(false);
  const [newlyUnlocked, setNewlyUnlocked] = useState<AchievementDefinition[]>([]);
  const [newlyCompletedMissions, setNewlyCompletedMissions] = useState<
    DailyMissionDefinition[]
  >([]);
  const [firestoreError, setFirestoreError] = useState<Error | null>(null);

  const cloudProgressRef = useRef<ExtendedProgress | null>(null);
  const guestProgressRef = useRef<ExtendedProgress>(guestProgress);
  const leaderboardSyncedUidRef = useRef<string | null>(null);
  const leaderboardSyncInFlightRef = useRef<boolean>(false);

  useEffect(() => {
    guestProgressRef.current = guestProgress;
  }, [guestProgress]);

  useEffect(() => {
    cloudProgressRef.current = cloudProgress;
  }, [cloudProgress]);

  if (firestoreError) {
    throw firestoreError;
  }

  const captureFirestoreError = useCallback(
    (err: unknown, op: OperationType, path: string | null) => {
      try {
        handleFirestoreError(err, op, path);
      } catch (wrapped) {
        setFirestoreError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
    []
  );

  // Persist guest progress in localStorage when signed out
  useEffect(() => {
    if (user) return;
    soundFX.setEnabled(guestProgress.soundEnabled);
    try {
      window.localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(guestProgress));
    } catch {
      // Ignore storage quota errors
    }
  }, [guestProgress, user]);

  useEffect(() => {
    setNewlyUnlocked([]);
    setNewlyCompletedMissions([]);
    leaderboardSyncedUidRef.current = null;
    leaderboardSyncInFlightRef.current = false;
  }, [user?.uid]);

  // Attach read-only Firestore listener for authenticated user's profile & progress
  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      cloudProgressRef.current = null;
      setCloudProgress(null);
      setProgressLoading(false);
      return;
    }

    setProgressLoading(true);
    const path = `users/${user.uid}`;
    const userRef = doc(db, 'users', user.uid);

    const unsubscribe = onSnapshot(
      userRef,
      async (snapshot) => {
        const utcTodayKey = getTodayUtcDateKey();

        if (!snapshot.exists()) {
          const cleanName =
            (user.displayName || user.email?.split('@')[0] || 'Coder')
              .trim()
              .slice(0, 40) || 'Coder';

          try {
            // Client creates only the zeroed user profile doc; leaderboard entries are Admin SDK only.
            await setDoc(userRef, {
              uid: user.uid,
              displayName: cleanName,
              email: (user.email ?? '').slice(0, 120),
              totalXp: 0,
              streakDays: 1,
              perfectRuns: 0,
              soundEnabled: true,
              currentGameId: 'bug-hunter',
              currentLevelId: 'bh-1',
              completedLevels: {},
              unlockedAchievements: [],
              recentActivity: [],
              dailyMissions: createDailyMissionsState(utcTodayKey, user.uid),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } catch (err) {
            setProgressLoading(false);
            captureFirestoreError(err, OperationType.CREATE, path);
          }
          return;
        }

        const data = snapshot.data();
        const normalizedMissions = normalizeDailyMissionsState(
          data.dailyMissions,
          utcTodayKey,
          user.uid
        );

        const loaded: ExtendedProgress = {
          playerName:
            typeof data.displayName === 'string' && data.displayName
              ? data.displayName
              : user.displayName || 'Coder',
          totalXp:
            typeof data.totalXp === 'number' &&
            Number.isFinite(data.totalXp) &&
            data.totalXp >= 0
              ? Math.min(1000000, Math.round(data.totalXp))
              : 0,
          streakDays:
            typeof data.streakDays === 'number' &&
            Number.isFinite(data.streakDays) &&
            data.streakDays >= 0
              ? Math.min(10000, Math.round(data.streakDays))
              : 1,
          lastActiveDateKey:
            typeof data.lastActiveDateKey === 'string' &&
            /^\d{4}-\d{2}-\d{2}$/.test(data.lastActiveDateKey)
              ? data.lastActiveDateKey
              : '',
          weeklyKey:
            typeof data.weeklyKey === 'string' &&
            /^\d{4}-\d{2}-\d{2}$/.test(data.weeklyKey)
              ? data.weeklyKey
              : '',
          weeklyXp:
            typeof data.weeklyXp === 'number' &&
            Number.isFinite(data.weeklyXp) &&
            data.weeklyXp >= 0
              ? Math.min(1000000, Math.round(data.weeklyXp))
              : 0,
          weeklySolvedCount:
            typeof data.weeklySolvedCount === 'number' &&
            Number.isFinite(data.weeklySolvedCount) &&
            data.weeklySolvedCount >= 0
              ? Math.min(1000, Math.round(data.weeklySolvedCount))
              : 0,
          perfectRuns:
            typeof data.perfectRuns === 'number' &&
            Number.isFinite(data.perfectRuns) &&
            data.perfectRuns >= 0
              ? Math.min(10000, Math.round(data.perfectRuns))
              : 0,
          soundEnabled:
            typeof data.soundEnabled === 'boolean' ? data.soundEnabled : true,
          currentGameId: (data.currentGameId as GameId) || 'bug-hunter',
          currentLevelId:
            typeof data.currentLevelId === 'string' ? data.currentLevelId : 'bh-1',
          completedLevels:
            data.completedLevels && typeof data.completedLevels === 'object'
              ? (data.completedLevels as PlayerProgress['completedLevels'])
              : {},
          unlockedAchievements: Array.isArray(data.unlockedAchievements)
            ? (data.unlockedAchievements as string[])
            : [],
          recentActivity: Array.isArray(data.recentActivity)
            ? (data.recentActivity as ActivityEntry[])
            : [],
          dailyMissions: normalizedMissions,
        };

        soundFX.setEnabled(loaded.soundEnabled);
        cloudProgressRef.current = loaded;
        setCloudProgress(loaded);
        setProgressLoading(false);

        // Server-side backfill of /leaderboard/{uid} via Cloud Function on sign-in
        if (
          leaderboardSyncedUidRef.current !== user.uid &&
          !leaderboardSyncInFlightRef.current &&
          !snapshot.metadata.hasPendingWrites
        ) {
          leaderboardSyncInFlightRef.current = true;
          syncPublicDisplayNameApi(user, undefined)
            .then(() => {
              leaderboardSyncedUidRef.current = user.uid;
            })
            .catch((err: unknown) => {
              // Avoid retry spam if Cloud Functions are not deployed yet; allow retry on transient network glitches
              const code =
                err && typeof err === 'object' && 'code' in err
                  ? String((err as { code?: unknown }).code)
                  : '';
              if (code === 'FUNCTION_NOT_DEPLOYED' || code === 'FUNCTIONS_UNAVAILABLE') {
                leaderboardSyncedUidRef.current = user.uid;
              }
            })
            .finally(() => {
              leaderboardSyncInFlightRef.current = false;
            });
        }
      },
      (error) => {
        setProgressLoading(false);
        captureFirestoreError(error, OperationType.GET, path);
      }
    );

    return () => unsubscribe();
  }, [user, authLoading, captureFirestoreError]);

  const activeDateKey = getMissionDateKeyForPlayer(Boolean(user));
  const baseProgress: ExtendedProgress = user
    ? cloudProgress ?? createEmptyProgress(user.displayName || 'Coder', user.uid)
    : guestProgress;
  const progress: ExtendedProgress = {
    ...baseProgress,
    dailyMissions: normalizeDailyMissionsState(
      baseProgress.dailyMissions,
      activeDateKey,
      user?.uid ?? 'guest'
    ),
  };

  const recordLevelCompletion = useCallback(
    async (
      params: RecordLevelCompletionParams
    ): Promise<RecordLevelCompletionOutcome> => {
      if (authLoading) {
        throw new Error(
          'Authentication is still initializing. Please wait a moment and retry.'
        );
      }

      if (user) {
        if (!params.proof) {
          throw new Error(
            'Missing level solution proof for server-side verification.'
          );
        }

        // Signed-in players always verify and compute rewards on the trusted backend (never client fallback)
        const serverOutcome = await submitLevelCompletionApi(user, {
          gameId: params.gameId,
          levelId: params.levelId,
          attemptId: params.attemptId,
          timeSec: params.timeSec,
          mistakes: params.mistakes ?? 0,
          hintUsed: Boolean(params.hintUsed),
          requestId: params.requestId,
          proof: params.proof,
        });

        const base =
          cloudProgressRef.current ??
          createEmptyProgress(user.displayName || 'Coder', user.uid);
        const nextState: ExtendedProgress = {
          ...base,
          ...serverOutcome.nextUserFields,
        };
        cloudProgressRef.current = nextState;
        setCloudProgress(nextState);

        if (serverOutcome.unlockedBadges.length > 0) {
          setNewlyUnlocked((prev) => {
            const seen = new Set(prev.map((a) => a.id));
            return [
              ...prev,
              ...serverOutcome.unlockedBadges.filter((a) => !seen.has(a.id)),
            ];
          });
        }

        if (serverOutcome.completedMissions.length > 0) {
          setNewlyCompletedMissions((prev) => {
            const seen = new Set(prev.map((m) => m.id));
            return [
              ...prev,
              ...serverOutcome.completedMissions.filter((m) => !seen.has(m.id)),
            ];
          });
        }

        return {
          xpGained: serverOutcome.xpGained,
          xpGainFromLevel: serverOutcome.xpGainFromLevel,
          xpGainFromMissions: serverOutcome.xpGainFromMissions,
          xpGainFromAchievements: serverOutcome.xpGainFromAchievements,
          perfectRunVerified: serverOutcome.perfectRunVerified,
          score: serverOutcome.score,
          stars: serverOutcome.stars,
          effectiveMistakes: serverOutcome.effectiveMistakes,
          effectiveTimeSec: serverOutcome.effectiveTimeSec,
          hintUsed: serverOutcome.hintUsed,
          isReplay: serverOutcome.isReplay,
          unlockedBadges: serverOutcome.unlockedBadges,
          completedMissions: serverOutcome.completedMissions,
        };
      }

      // Guest mode only: evaluate locally & persist in localStorage
      const guestDateKey = getTodayDateKey();
      const current = guestProgressRef.current;
      const outcome = computeTrustedLevelReward({
        current,
        submission: {
          levelId: params.levelId,
          gameId: params.gameId,
          stars: params.stars,
          timeSec: params.timeSec,
        },
        dateKey: guestDateKey,
        playerSalt: 'guest',
      });

      const nextState: ExtendedProgress = {
        ...current,
        currentGameId: params.gameId,
        currentLevelId: params.levelId,
        totalXp: outcome.nextTotalXp,
        streakDays: outcome.nextStreakDays,
        lastActiveDateKey: outcome.nextLastActiveDateKey,
        perfectRuns: outcome.nextPerfectRuns,
        completedLevels: outcome.nextCompletedLevels,
        unlockedAchievements: outcome.nextUnlockedAchievements,
        recentActivity: outcome.nextActivity,
        dailyMissions: outcome.nextDailyMissions,
      };

      guestProgressRef.current = nextState;
      setGuestProgress(nextState);

      if (outcome.unlockedBadges.length > 0) {
        setNewlyUnlocked((prev) => {
          const seen = new Set(prev.map((a) => a.id));
          return [
            ...prev,
            ...outcome.unlockedBadges.filter((a) => !seen.has(a.id)),
          ];
        });
      }

      if (outcome.completedMissions.length > 0) {
        setNewlyCompletedMissions((prev) => {
          const seen = new Set(prev.map((m) => m.id));
          return [
            ...prev,
            ...outcome.completedMissions.filter((m) => !seen.has(m.id)),
          ];
        });
      }

      return {
        xpGained: outcome.totalXpGained,
        xpGainFromLevel: outcome.xpGainFromLevel,
        xpGainFromMissions: outcome.xpGainFromMissions,
        xpGainFromAchievements: outcome.xpGainFromAchievements,
        perfectRunVerified: params.stars === 3,
        score: outcome.levelScore,
        stars: params.stars,
        isReplay: outcome.isReplay,
        unlockedBadges: outcome.unlockedBadges,
        completedMissions: outcome.completedMissions,
      };
    },
    [user, authLoading]
  );

  const dismissAchievementsToast = useCallback(() => {
    setNewlyUnlocked([]);
  }, []);

  const dismissMissionsToast = useCallback(() => {
    setNewlyCompletedMissions([]);
  }, []);

  const toggleSound = useCallback(() => {
    const currentSound = user
      ? cloudProgressRef.current?.soundEnabled ?? true
      : guestProgressRef.current.soundEnabled;
    const nextSound = !currentSound;
    soundFX.setEnabled(nextSound);

    if (user) {
      if (cloudProgressRef.current) {
        const updated = { ...cloudProgressRef.current, soundEnabled: nextSound };
        cloudProgressRef.current = updated;
        setCloudProgress(updated);
      }
      const path = `users/${user.uid}`;
      updateDoc(doc(db, 'users', user.uid), {
        soundEnabled: nextSound,
        updatedAt: serverTimestamp(),
      }).catch((error) => {
        captureFirestoreError(error, OperationType.UPDATE, path);
      });
    } else {
      const updated = { ...guestProgressRef.current, soundEnabled: nextSound };
      guestProgressRef.current = updated;
      setGuestProgress(updated);
    }
  }, [user, captureFirestoreError]);

  const setPlayerName = useCallback(
    async (name: string) => {
      const trimmed = name.trim().slice(0, 40);
      if (trimmed.length < 2) {
        throw new Error('Name must be at least 2 characters long.');
      }
      if (user) {
        await updateProfile(user, { displayName: trimmed });
        const path = `users/${user.uid}`;
        try {
          await updateDoc(doc(db, 'users', user.uid), {
            displayName: trimmed,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, path);
        }
        // Sync displayName to Admin-SDK-owned /leaderboard/{uid}
        try {
          await syncPublicDisplayNameApi(user, trimmed);
        } catch {
          // Non-blocking if Cloud Functions are not deployed yet; /users/{uid}.displayName is saved
        }
      } else {
        const updated = { ...guestProgressRef.current, playerName: trimmed };
        guestProgressRef.current = updated;
        setGuestProgress(updated);
      }
    },
    [user]
  );

  const resetProgress = useCallback(async () => {
    setNewlyUnlocked([]);
    setNewlyCompletedMissions([]);

    if (user) {
      const nextFields = await resetPlayerProgressApi(user);
      const base =
        cloudProgressRef.current ??
        createEmptyProgress(user.displayName || 'Coder', user.uid);
      const updated: ExtendedProgress = {
        ...base,
        ...nextFields,
      };
      cloudProgressRef.current = updated;
      setCloudProgress(updated);
    } else {
      const empty = createEmptyProgress('Guest Player', 'guest');
      guestProgressRef.current = empty;
      setGuestProgress(empty);
    }
  }, [user]);

  const applyServerDailyChallengeOutcome = useCallback(
    (params: {
      nextUserFields: {
        totalXp: number;
        streakDays: number;
        lastActiveDateKey?: string;
        weeklyKey?: string;
        weeklyXp?: number;
        weeklySolvedCount?: number;
        perfectRuns: number;
        currentGameId: GameId;
        currentLevelId: string;
        completedLevels: Record<string, CompletedLevelRecord>;
        unlockedAchievements: string[];
        recentActivity: ActivityEntry[];
        dailyMissions: DailyMissionsState;
      };
      unlockedBadges: AchievementDefinition[];
    }) => {
      if (!user) return;
      const base =
        cloudProgressRef.current ??
        createEmptyProgress(user.displayName || 'Coder', user.uid);
      const nextState: ExtendedProgress = {
        ...base,
        ...params.nextUserFields,
      };
      cloudProgressRef.current = nextState;
      setCloudProgress(nextState);

      if (params.unlockedBadges.length > 0) {
        setNewlyUnlocked((prev) => {
          const seen = new Set(prev.map((a) => a.id));
          return [
            ...prev,
            ...params.unlockedBadges.filter((a) => !seen.has(a.id)),
          ];
        });
      }
    },
    [user]
  );

  const applyGuestDailyChallengeReward = useCallback(
    (params: {
      challenge: DailyChallengeConfig;
      xpEarned: number;
      stars: number;
      dateKey: string;
    }): { totalXpGained: number; unlockedBadges: AchievementDefinition[] } => {
      const current = guestProgressRef.current;
      const nowIso = new Date().toISOString();
      const activityEntry: ActivityEntry = {
        id: `dc-${params.dateKey}-${Date.now()}`,
        gameId: params.challenge.gameId,
        levelTitle: `Daily: ${params.challenge.title}`.slice(0, 60),
        xpEarned: params.xpEarned,
        stars: params.stars,
        timestamp: nowIso,
      };
      const nextActivity = [activityEntry, ...current.recentActivity].slice(0, 20);
      const streakOutcome = computeNextDailyStreak({
        currentStreakDays: current.streakDays,
        lastActiveDateKey: current.lastActiveDateKey,
        activityDateKey: params.dateKey,
        isReplay: false,
      });

      const candidateState: ExtendedProgress = {
        ...current,
        totalXp: Math.min(1000000, current.totalXp + params.xpEarned),
        streakDays: streakOutcome.streakDays,
        lastActiveDateKey: streakOutcome.lastActiveDateKey,
        recentActivity: nextActivity,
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

      const nextState: ExtendedProgress = {
        ...candidateState,
        totalXp: Math.min(1000000, candidateState.totalXp + xpGainFromAchievements),
        unlockedAchievements: Array.from(nextUnlockedIds).slice(0, 30),
      };

      guestProgressRef.current = nextState;
      setGuestProgress(nextState);

      if (unlockedBadges.length > 0) {
        setNewlyUnlocked((prev) => {
          const seen = new Set(prev.map((a) => a.id));
          return [...prev, ...unlockedBadges.filter((a) => !seen.has(a.id))];
        });
      }

      return {
        totalXpGained: params.xpEarned + xpGainFromAchievements,
        unlockedBadges,
      };
    },
    []
  );

  const syncLeaderboardProfile = useCallback(async (): Promise<void> => {
    if (!user) return;
    await syncPublicDisplayNameApi(user, undefined);
    leaderboardSyncedUidRef.current = user.uid;
  }, [user]);

  return {
    progress,
    progressLoading,
    newlyUnlocked,
    newlyCompletedMissions,
    dismissAchievementsToast,
    dismissMissionsToast,
    recordLevelCompletion,
    applyServerDailyChallengeOutcome,
    applyGuestDailyChallengeReward,
    toggleSound,
    setPlayerName,
    resetProgress,
    syncLeaderboardProfile,
  };
}
