import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Award, Loader2, Target, X } from 'lucide-react';
import { User } from 'firebase/auth';
import { GAMES_DATA } from './data/gamesData';
import { isLevelUnlocked, usePlayerProgress } from './hooks/usePlayerProgress';
import { useLeaderboard } from './hooks/useLeaderboard';
import { useWeeklyLeaderboard } from './hooks/useWeeklyLeaderboard';
import { useDailyChallenge } from './hooks/useDailyChallenge';
import { useDailyChallengeLeaderboard } from './hooks/useDailyChallengeLeaderboard';
import { useAuth } from './context/AuthContext';
import { AppView, GameId, LevelConfig } from './types/game';
import { TopNav } from './components/layout/TopNav';
import { SiteFooter } from './components/layout/SiteFooter';
import { HomeView } from './components/views/HomeView';
import { DailyChallengeView } from './components/views/DailyChallengeView';
import { GameLibraryView } from './components/views/GameLibraryView';
import { LevelSelectView } from './components/views/LevelSelectView';
import { DashboardView } from './components/views/DashboardView';
import { AchievementsView } from './components/views/AchievementsView';
import { LeaderboardView } from './components/views/LeaderboardView';
import { AuthView } from './components/auth/AuthView';
import { GameShell, LevelCompletionResult } from './components/games/GameShell';
import { AiTutorDrawer } from './components/games/AiTutorDrawer';
import { BugHunterGame } from './components/games/BugHunterGame';
import { OutputMasterGame } from './components/games/OutputMasterGame';
import { CodeJumbleGame } from './components/games/CodeJumbleGame';
import { MissingCodeGame } from './components/games/MissingCodeGame';
import { AlgorithmEscapeGame } from './components/games/AlgorithmEscapeGame';
import { useAiTutor } from './hooks/useAiTutor';
import type { TutorPlayerAnswerState } from './types/tutor';
import { soundFX } from './utils/sound';
import {
  isFunctionsUnavailableError,
  recordAttemptHintApi,
  recordIncorrectSubmissionApi,
  RewardBackendError,
  startLevelAttemptApi,
  WrongSubmissionType,
} from './lib/rewardApi';
import { calculateLevelScore } from './utils/scoring';
import {
  AttemptTrackingSnapshot,
  clearPendingAttemptStorage,
  createEmptyAttemptSnapshot,
  dropCompletedAttemptEvents,
  enqueuePendingHintEvent,
  enqueuePendingWrongEvent,
  getDisplayedServerHints,
  getDisplayedServerMistakes,
  persistPendingAttemptSnapshot,
  resolvePendingHintEvent,
  resolvePendingWrongEvent,
  restorePendingAttemptSnapshot,
} from './utils/attemptQueue';

function createAttemptRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export default function App() {
  const { user, authLoading, logout } = useAuth();
  const {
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
  } = usePlayerProgress();
  const {
    entries: leaderboardEntries,
    loading: leaderboardLoading,
    error: leaderboardError,
    lastUpdatedAtMs: leaderboardLastUpdatedAtMs,
    retry: retryLeaderboard,
  } = useLeaderboard();
  const {
    weekKey: weeklyWeekKey,
    entries: weeklyLeaderboardEntries,
    loading: weeklyLeaderboardLoading,
    error: weeklyLeaderboardError,
    lastUpdatedAtMs: weeklyLastUpdatedAtMs,
    retry: retryWeeklyLeaderboard,
  } = useWeeklyLeaderboard();
  const dailyChallenge = useDailyChallenge({
    applyServerDailyChallengeOutcome,
    applyGuestDailyChallengeReward,
  });
  const {
    entries: dailyLeaderboardEntries,
    loading: dailyLeaderboardLoading,
    error: dailyLeaderboardError,
    retry: retryDailyLeaderboard,
  } = useDailyChallengeLeaderboard();

  const [activeView, setActiveView] = useState<AppView>('home');
  const [dailyInitialTab, setDailyInitialTab] = useState<
    'challenge' | 'history' | 'leaderboard'
  >('challenge');
  const [selectedGameId, setSelectedGameId] = useState<GameId>('bug-hunter');
  const [selectedLevelId, setSelectedLevelId] = useState<string>('bh-1');
  const [resetSignal, setResetSignal] = useState(0);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [completionResult, setCompletionResult] =
    useState<LevelCompletionResult | null>(null);
  const [isSubmittingReward, setIsSubmittingReward] = useState(false);
  const [rewardError, setRewardError] = useState<string | null>(null);
  const [pendingSolve, setPendingSolve] = useState<{
    payload: Omit<LevelCompletionResult, 'xpGained'>;
    elapsedSec: number;
    requestId: string;
  } | null>(null);
  const [onlineRewardsUnavailable, setOnlineRewardsUnavailable] = useState(false);
  const [tutorPlayerAnswer, setTutorPlayerAnswer] = useState<TutorPlayerAnswerState>({});
  const [attemptSnapshot, setAttemptSnapshot] = useState<AttemptTrackingSnapshot>(
    () => createEmptyAttemptSnapshot()
  );

  const attemptSnapshotRef = useRef<AttemptTrackingSnapshot>(attemptSnapshot);
  const startPromiseRef = useRef<{ levelKey: string; promise: Promise<AttemptTrackingSnapshot> } | null>(
    null
  );
  const flushQueuePromiseRef = useRef<Promise<void>>(Promise.resolve());

  const updateAttemptSnapshot = useCallback(
    (updater: (prev: AttemptTrackingSnapshot) => AttemptTrackingSnapshot) => {
      const next = updater(attemptSnapshotRef.current);
      attemptSnapshotRef.current = next;
      setAttemptSnapshot(next);

      if (user && next.levelKey.startsWith(`${user.uid}:`)) {
        const levelIdPart = next.levelKey.slice(user.uid.length + 1);
        persistPendingAttemptSnapshot(user.uid, levelIdPart, next);
      }
      return next;
    },
    [user]
  );

  useEffect(() => {
    if (!user) {
      setOnlineRewardsUnavailable(false);
    }
  }, [user]);

  const activeGame =
    GAMES_DATA.find((g) => g.id === selectedGameId) ?? GAMES_DATA[0];
  const activeLevelIndex = Math.max(
    0,
    activeGame.levels.findIndex((l) => l.id === selectedLevelId)
  );
  const activeLevel = activeGame.levels[activeLevelIndex] ?? activeGame.levels[0];
  const hasNextLevel = activeLevelIndex < activeGame.levels.length - 1;

  const isSyncingProfile = authLoading || (Boolean(user) && progressLoading);

  const aiTutor = useAiTutor({
    game: activeGame,
    level: activeLevel,
    resetSignal,
    playerAnswer: tutorPlayerAnswer,
    completionResult,
    elapsedSec: completionResult?.elapsedSec ?? 0,
  });

  const hasTutorMistake = Boolean(
    tutorPlayerAnswer.lastError ||
      (tutorPlayerAnswer.wrongLineNumbers?.length ?? 0) > 0 ||
      (tutorPlayerAnswer.wrongFixCodes?.length ?? 0) > 0 ||
      (tutorPlayerAnswer.wrongOutputs?.length ?? 0) > 0 ||
      (tutorPlayerAnswer.wrongLinePositions?.length ?? 0) > 0 ||
      (tutorPlayerAnswer.wrongBlankLabels?.length ?? 0) > 0
  );

  const ensureServerAttempt = useCallback(
    async (
      authUser: User,
      gameId: GameId,
      levelId: string,
      forceRefresh = false
    ): Promise<AttemptTrackingSnapshot> => {
      const targetKey = `${authUser.uid}:${levelId}`;
      const current = attemptSnapshotRef.current;

      if (!forceRefresh && current.levelKey === targetKey && current.attemptId) {
        return current;
      }

      if (
        !forceRefresh &&
        startPromiseRef.current &&
        startPromiseRef.current.levelKey === targetKey
      ) {
        return startPromiseRef.current.promise;
      }

      const promise = (async () => {
        try {
          const res = await startLevelAttemptApi(authUser, gameId, levelId);
          setOnlineRewardsUnavailable(false);
          return updateAttemptSnapshot((prev) => {
            const base =
              prev.levelKey === targetKey
                ? prev
                : restorePendingAttemptSnapshot(authUser.uid, levelId);
            const cleaned = dropCompletedAttemptEvents(base, {
              activeAttemptId: res.attemptId,
              completedAttemptIds: res.completedAttemptIds,
            });
            const isSameAttempt = base.attemptId === res.attemptId;
            return {
              ...cleaned,
              levelKey: targetKey,
              attemptId: res.attemptId,
              startedAtMs: res.startedAtMs,
              confirmedMistakes: isSameAttempt
                ? Math.max(base.confirmedMistakes, res.failedSubmissions)
                : res.failedSubmissions,
              confirmedHintsUsed: isSameAttempt
                ? Math.max(base.confirmedHintsUsed, res.hintsUsed)
                : res.hintsUsed,
              syncError: null,
            };
          });
        } catch (err) {
          if (isFunctionsUnavailableError(err)) {
            setOnlineRewardsUnavailable(true);
            updateAttemptSnapshot((prev) => {
              const base =
                prev.levelKey === targetKey
                  ? prev
                  : restorePendingAttemptSnapshot(authUser.uid, levelId);
              return {
                ...base,
                syncError: null,
              };
            });
            throw err;
          }
          const message =
            err instanceof Error
              ? err.message
              : 'Could not initialize server-tracked level attempt.';
          updateAttemptSnapshot((prev) => {
            const base =
              prev.levelKey === targetKey
                ? prev
                : restorePendingAttemptSnapshot(authUser.uid, levelId);
            return {
              ...base,
              syncError: message,
            };
          });
          throw err;
        } finally {
          if (startPromiseRef.current?.levelKey === targetKey) {
            startPromiseRef.current = null;
          }
        }
      })();

      startPromiseRef.current = { levelKey: targetKey, promise };
      return promise;
    },
    [updateAttemptSnapshot]
  );

  const flushPendingAttemptEvents = useCallback(
    async (
      authUser: User,
      gameId: GameId,
      levelId: string,
      options?: { throwOnError?: boolean }
    ): Promise<AttemptTrackingSnapshot> => {
      const targetKey = `${authUser.uid}:${levelId}`;

      const runFlush = async (): Promise<AttemptTrackingSnapshot> => {
        let snapshot = await ensureServerAttempt(authUser, gameId, levelId);
        if (!snapshot.attemptId) {
          throw new Error('Server attempt session is not active.');
        }

        // Flush pending wrong-submission events sequentially with stable eventIds
        while (true) {
          const cur = attemptSnapshotRef.current;
          if (cur.levelKey !== targetKey || cur.pendingWrongEvents.length === 0) break;
          const nextEvent = cur.pendingWrongEvents[0];
          const attemptId = cur.attemptId;
          if (!attemptId) break;

          try {
            const res = await recordIncorrectSubmissionApi(authUser, {
              gameId: nextEvent.gameId,
              levelId: nextEvent.levelId,
              attemptId,
              eventId: nextEvent.eventId,
              submissionType: nextEvent.submissionType,
            });
            snapshot = updateAttemptSnapshot((prev) =>
              resolvePendingWrongEvent(prev, {
                eventId: nextEvent.eventId,
                confirmedMistakes: res.failedSubmissions,
                startedAtMs: res.startedAtMs,
                attemptId: res.attemptId,
              })
            );
          } catch (err) {
            if (
              err instanceof RewardBackendError &&
              (err.code === 'ATTEMPT_MISMATCH' || err.code === 'ATTEMPT_NOT_ACTIVE')
            ) {
              // Refresh active attemptId; completed-attempt events are dropped automatically by ensureServerAttempt
              const refreshed = await ensureServerAttempt(authUser, gameId, levelId, true);
              const stillQueued = refreshed.pendingWrongEvents.some(
                (e) => e.eventId === nextEvent.eventId
              );
              if (!stillQueued) {
                continue;
              }
              if (refreshed.attemptId) {
                const retryRes = await recordIncorrectSubmissionApi(authUser, {
                  gameId: nextEvent.gameId,
                  levelId: nextEvent.levelId,
                  attemptId: refreshed.attemptId,
                  eventId: nextEvent.eventId,
                  submissionType: nextEvent.submissionType,
                });
                snapshot = updateAttemptSnapshot((prev) =>
                  resolvePendingWrongEvent(prev, {
                    eventId: nextEvent.eventId,
                    confirmedMistakes: retryRes.failedSubmissions,
                    startedAtMs: retryRes.startedAtMs,
                    attemptId: retryRes.attemptId,
                  })
                );
                continue;
              }
            }
            if (isFunctionsUnavailableError(err)) {
              setOnlineRewardsUnavailable(true);
              updateAttemptSnapshot((prev) => ({
                ...prev,
                syncError: null,
              }));
              throw err;
            }
            const message =
              err instanceof Error
                ? err.message
                : 'Failed to sync wrong submission to server.';
            updateAttemptSnapshot((prev) => ({
              ...prev,
              syncError: message,
            }));
            throw err;
          }
        }

        // Flush pending hint events sequentially with stable eventIds
        while (true) {
          const cur = attemptSnapshotRef.current;
          if (cur.levelKey !== targetKey || cur.pendingHintEvents.length === 0) break;
          const nextHint = cur.pendingHintEvents[0];
          const attemptId = cur.attemptId;
          if (!attemptId) break;

          try {
            const res = await recordAttemptHintApi(authUser, {
              gameId: nextHint.gameId,
              levelId: nextHint.levelId,
              attemptId,
              eventId: nextHint.eventId,
            });
            snapshot = updateAttemptSnapshot((prev) =>
              resolvePendingHintEvent(prev, {
                eventId: nextHint.eventId,
                confirmedHintsUsed: res.hintsUsed,
                attemptId: res.attemptId,
              })
            );
          } catch (err) {
            if (
              err instanceof RewardBackendError &&
              (err.code === 'ATTEMPT_MISMATCH' || err.code === 'ATTEMPT_NOT_ACTIVE')
            ) {
              const refreshed = await ensureServerAttempt(authUser, gameId, levelId, true);
              const stillQueued = refreshed.pendingHintEvents.some(
                (e) => e.eventId === nextHint.eventId
              );
              if (!stillQueued) {
                continue;
              }
              if (refreshed.attemptId) {
                const retryRes = await recordAttemptHintApi(authUser, {
                  gameId: nextHint.gameId,
                  levelId: nextHint.levelId,
                  attemptId: refreshed.attemptId,
                  eventId: nextHint.eventId,
                });
                snapshot = updateAttemptSnapshot((prev) =>
                  resolvePendingHintEvent(prev, {
                    eventId: nextHint.eventId,
                    confirmedHintsUsed: retryRes.hintsUsed,
                    attemptId: retryRes.attemptId,
                  })
                );
                continue;
              }
            }
            if (isFunctionsUnavailableError(err)) {
              setOnlineRewardsUnavailable(true);
              updateAttemptSnapshot((prev) => ({
                ...prev,
                syncError: null,
              }));
              throw err;
            }
            const message =
              err instanceof Error ? err.message : 'Failed to sync hint usage to server.';
            updateAttemptSnapshot((prev) => ({
              ...prev,
              syncError: message,
            }));
            throw err;
          }
        }

        return attemptSnapshotRef.current;
      };

      const chained = flushQueuePromiseRef.current.then(runFlush, runFlush);
      flushQueuePromiseRef.current = chained.then(
        () => undefined,
        () => undefined
      );

      if (options?.throwOnError) {
        return chained;
      }
      try {
        return await chained;
      } catch {
        return attemptSnapshotRef.current;
      }
    },
    [ensureServerAttempt, updateAttemptSnapshot]
  );

  useEffect(() => {
    if (activeView === 'play' && !isSyncingProfile) {
      const unlocked = isLevelUnlocked(
        activeGame.levels,
        activeLevel.levelNumber,
        progress.completedLevels
      );
      if (!unlocked) {
        setCompletionResult(null);
        setActiveView('levels');
        return;
      }

      if (user) {
        const expectedKey = `${user.uid}:${activeLevel.id}`;
        if (attemptSnapshotRef.current.levelKey !== expectedKey) {
          const restored = restorePendingAttemptSnapshot(user.uid, activeLevel.id);
          updateAttemptSnapshot(() => restored);
        }
        if (
          attemptSnapshotRef.current.levelKey !== expectedKey ||
          !attemptSnapshotRef.current.attemptId
        ) {
          void flushPendingAttemptEvents(user, activeGame.id, activeLevel.id).catch(() => {
            // Non-destructive error or practice-mode banner handled by state
          });
        }
      }
    }
  }, [
    activeView,
    isSyncingProfile,
    activeGame.id,
    activeGame.levels,
    activeLevel.id,
    activeLevel.levelNumber,
    progress.completedLevels,
    user,
    updateAttemptSnapshot,
    flushPendingAttemptEvents,
  ]);

  const navigateTo = (view: AppView) => {
    setCompletionResult(null);
    if (view === 'daily') {
      setDailyInitialTab('challenge');
    }
    setActiveView(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openDailyChallenge = (tab: 'challenge' | 'history' | 'leaderboard' = 'challenge') => {
    setCompletionResult(null);
    setDailyInitialTab(tab);
    setActiveView('daily');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openGameLevels = (gameId: GameId) => {
    setSelectedGameId(gameId);
    setCompletionResult(null);
    setActiveView('levels');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const launchLevel = (gameId: GameId, level: LevelConfig) => {
    const targetGame = GAMES_DATA.find((g) => g.id === gameId);
    if (!targetGame) return;

    if (
      !isLevelUnlocked(
        targetGame.levels,
        level.levelNumber,
        progress.completedLevels
      )
    ) {
      openGameLevels(gameId);
      return;
    }

    setSelectedGameId(gameId);
    setSelectedLevelId(level.id);
    setHintsUsed(0);
    setCompletionResult(null);
    setIsSubmittingReward(false);
    setRewardError(null);
    setPendingSolve(null);
    setTutorPlayerAnswer({});
    setResetSignal((n) => n + 1);
    setActiveView('play');
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (user) {
      const restored = restorePendingAttemptSnapshot(user.uid, level.id);
      updateAttemptSnapshot(() => restored);
      void flushPendingAttemptEvents(user, gameId, level.id).catch(() => {
        // Error captured on AttemptTrackingSnapshot.syncError or onlineRewardsUnavailable banner
      });
    } else {
      updateAttemptSnapshot(() => createEmptyAttemptSnapshot(''));
    }
  };

  const handleQuickPlay = () => {
    if (isSyncingProfile) return;
    soundFX.playClick();
    for (const g of GAMES_DATA) {
      for (const l of g.levels) {
        const unlocked = isLevelUnlocked(
          g.levels,
          l.levelNumber,
          progress.completedLevels
        );
        if (unlocked && !progress.completedLevels[l.id]) {
          launchLevel(g.id, l);
          return;
        }
      }
    }
    launchLevel(GAMES_DATA[0].id, GAMES_DATA[0].levels[0]);
  };

  const handleStartDailyMission = (recommendedGameId?: GameId) => {
    if (isSyncingProfile) return;
    soundFX.playClick();
    if (recommendedGameId) {
      const targetGame = GAMES_DATA.find((g) => g.id === recommendedGameId);
      if (targetGame) {
        for (const l of targetGame.levels) {
          const unlocked = isLevelUnlocked(
            targetGame.levels,
            l.levelNumber,
            progress.completedLevels
          );
          if (unlocked && !progress.completedLevels[l.id]) {
            launchLevel(targetGame.id, l);
            return;
          }
        }
        launchLevel(targetGame.id, targetGame.levels[0]);
        return;
      }
    }
    handleQuickPlay();
  };

  const handleTriggerReset = () => {
    setHintsUsed(0);
    setCompletionResult(null);
    setIsSubmittingReward(false);
    setRewardError(null);
    setPendingSolve(null);
    setTutorPlayerAnswer({});
    setResetSignal((n) => n + 1);
    if (user) {
      void flushPendingAttemptEvents(user, activeGame.id, activeLevel.id)
        .then(() => ensureServerAttempt(user, activeGame.id, activeLevel.id, true))
        .catch(() => {});
    }
  };

  const handleIncorrectSubmission = useCallback(
    (submissionType: WrongSubmissionType) => {
      if (!user) return;
      const targetKey = `${user.uid}:${activeLevel.id}`;
      const eventId = createAttemptRequestId();
      updateAttemptSnapshot((prev) => {
        const base =
          prev.levelKey === targetKey ? prev : createEmptyAttemptSnapshot(targetKey);
        return enqueuePendingWrongEvent(base, {
          eventId,
          gameId: activeGame.id,
          levelId: activeLevel.id,
          submissionType,
        });
      });
      void flushPendingAttemptEvents(user, activeGame.id, activeLevel.id);
    },
    [user, activeGame.id, activeLevel.id, updateAttemptSnapshot, flushPendingAttemptEvents]
  );

  const handleHintUsed = useCallback(() => {
    setHintsUsed((h) => h + 1);
    if (!user) return;
    const targetKey = `${user.uid}:${activeLevel.id}`;
    const eventId = createAttemptRequestId();
    updateAttemptSnapshot((prev) => {
      const base =
        prev.levelKey === targetKey ? prev : createEmptyAttemptSnapshot(targetKey);
      return enqueuePendingHintEvent(base, {
        eventId,
        gameId: activeGame.id,
        levelId: activeLevel.id,
      });
    });
    void flushPendingAttemptEvents(user, activeGame.id, activeLevel.id);
  }, [user, activeGame.id, activeLevel.id, updateAttemptSnapshot, flushPendingAttemptEvents]);

  const handleRetryAttemptSync = useCallback(() => {
    if (!user) return;
    void flushPendingAttemptEvents(user, activeGame.id, activeLevel.id);
  }, [user, activeGame.id, activeLevel.id, flushPendingAttemptEvents]);

  const handleNextLevel = () => {
    if (!hasNextLevel) return;
    const nextLvl = activeGame.levels[activeLevelIndex + 1];
    launchLevel(activeGame.id, nextLvl);
  };

  const submitSolvedLevel = async (
    payload: Omit<LevelCompletionResult, 'xpGained'>,
    elapsedSec: number,
    requestId: string
  ) => {
    setPendingSolve({ payload, elapsedSec, requestId });
    setRewardError(null);
    setIsSubmittingReward(true);
    try {
      let attemptIdForSubmit: string | undefined;
      if (user) {
        const syncedAttempt = await flushPendingAttemptEvents(
          user,
          activeGame.id,
          activeLevel.id,
          { throwOnError: true }
        );
        attemptIdForSubmit = syncedAttempt.attemptId ?? undefined;
      }

      const outcome = await recordLevelCompletion({
        levelId: activeLevel.id,
        gameId: activeGame.id,
        levelTitle: activeLevel.title,
        baseXp: activeLevel.xpReward,
        stars: payload.stars,
        timeSec: elapsedSec,
        mistakes: payload.mistakes,
        hintUsed: payload.hintUsed,
        attemptId: attemptIdForSubmit,
        requestId,
        proof: payload.proof,
      });

      if (user) {
        setOnlineRewardsUnavailable(false);
        clearPendingAttemptStorage(user.uid, activeLevel.id);
        updateAttemptSnapshot(() =>
          createEmptyAttemptSnapshot(`${user.uid}:${activeLevel.id}`)
        );
      }

      setCompletionResult({
        ...payload,
        stars: outcome.stars,
        xpGained: outcome.xpGained,
        xpGainFromLevel: outcome.xpGainFromLevel,
        xpGainFromMissions: outcome.xpGainFromMissions,
        xpGainFromAchievements: outcome.xpGainFromAchievements,
        perfectRunVerified: outcome.perfectRunVerified,
        score: outcome.score,
        isReplay: outcome.isReplay,
        unlockedBadges: outcome.unlockedBadges,
        completedMissions: outcome.completedMissions,
        mistakes: outcome.effectiveMistakes ?? payload.mistakes,
        hintUsed: outcome.hintUsed ?? payload.hintUsed,
        elapsedSec: outcome.effectiveTimeSec ?? elapsedSec,
      });
      setPendingSolve(null);
    } catch (error) {
      if (isFunctionsUnavailableError(error)) {
        setOnlineRewardsUnavailable(true);
        setRewardError(null);
        setPendingSolve(null);
        setCompletionResult({
          ...payload,
          stars: payload.stars,
          xpGained: 0,
          xpGainFromLevel: 0,
          xpGainFromMissions: 0,
          xpGainFromAchievements: 0,
          perfectRunVerified: false,
          practiceMode: true,
          score: calculateLevelScore(payload.stars, elapsedSec),
          isReplay: Boolean(progress.completedLevels[activeLevel.id]),
          mistakes: payload.mistakes,
          hintUsed: payload.hintUsed,
          elapsedSec,
        });
        return;
      }
      const message =
        error instanceof Error
          ? error.message
          : 'Failed to verify level completion on the server.';
      setRewardError(message);
    } finally {
      setIsSubmittingReward(false);
    }
  };

  const handleLevelSolved = (
    payload: Omit<LevelCompletionResult, 'xpGained'>,
    elapsedSec: number
  ) => {
    const requestId = createAttemptRequestId();
    void submitSolvedLevel(payload, elapsedSec, requestId);
  };

  const handleRetryRewardSave = () => {
    if (pendingSolve) {
      void submitSolvedLevel(
        pendingSolve.payload,
        pendingSolve.elapsedSec,
        pendingSolve.requestId
      );
    }
  };

  const handleLogout = async () => {
    await logout();
    navigateTo('home');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#050914] text-slate-100">
      {/* Subtle Ambient Background Gradient */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
      >
        <div className="absolute -top-44 left-1/4 h-[460px] w-[620px] rounded-full bg-indigo-600/14 blur-[130px]" />
        <div className="absolute top-1/3 right-1/6 h-[380px] w-[480px] rounded-full bg-blue-600/10 blur-[130px]" />
      </div>

      <TopNav
        activeView={activeView}
        isAuthenticated={Boolean(user)}
        playerName={user ? progress.playerName : undefined}
        onNavigate={navigateTo}
        onOpenAuth={() => navigateTo('auth')}
      />

      <main className="flex-1">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeView === 'play' ? `play-${activeLevel.id}` : activeView}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          >
            {activeView === 'home' && (
              <HomeView
                games={GAMES_DATA}
                progress={progress}
                isAuthenticated={Boolean(user)}
                userId={user?.uid}
                leaderboardEntries={leaderboardEntries}
                leaderboardLoading={leaderboardLoading}
                leaderboardError={leaderboardError}
                onRetryLeaderboard={retryLeaderboard}
                weeklyWeekKey={weeklyWeekKey}
                weeklyEntries={weeklyLeaderboardEntries}
                weeklyLoading={weeklyLeaderboardLoading}
                weeklyError={weeklyLeaderboardError}
                onRetryWeeklyLeaderboard={retryWeeklyLeaderboard}
                dailyChallengeTodayDateKey={dailyChallenge.todayDateKey}
                dailyChallenge={dailyChallenge.todayChallenge}
                dailyChallengeCompletion={dailyChallenge.todayCompletion}
                onStartPlaying={handleQuickPlay}
                onExploreLibrary={() => navigateTo('library')}
                onSelectGame={openGameLevels}
                onStartDailyCodingChallenge={() => openDailyChallenge('challenge')}
                onOpenDailyHistory={() => openDailyChallenge('history')}
                onPlayDailyChallenge={handleStartDailyMission}
                onOpenDashboard={() => navigateTo('dashboard')}
                onOpenLeaderboard={() => navigateTo('leaderboard')}
                onOpenAuth={() => navigateTo('auth')}
              />
            )}

            {activeView === 'daily' && (
              <DailyChallengeView
                todayDateKey={dailyChallenge.todayDateKey}
                todayChallenge={dailyChallenge.todayChallenge}
                todayCompletion={dailyChallenge.todayCompletion}
                history={dailyChallenge.history}
                historyLoading={dailyChallenge.historyLoading}
                historyError={dailyChallenge.historyError}
                leaderboardEntries={dailyLeaderboardEntries}
                leaderboardLoading={dailyLeaderboardLoading}
                leaderboardError={dailyLeaderboardError}
                onRetryLeaderboard={retryDailyLeaderboard}
                isAuthenticated={Boolean(user)}
                userId={user?.uid}
                playerName={progress.playerName}
                onlineRewardsUnavailable={dailyChallenge.onlineRewardsUnavailable}
                initialTab={dailyInitialTab}
                onSubmitChallenge={dailyChallenge.submitTodayChallenge}
                onOpenAuth={() => navigateTo('auth')}
                onBackHome={() => navigateTo('home')}
              />
            )}

            {activeView === 'library' && (
              <GameLibraryView
                games={GAMES_DATA}
                progress={progress}
                onSelectGame={openGameLevels}
                onBackHome={() => navigateTo('home')}
              />
            )}

            {activeView === 'levels' &&
              (isSyncingProfile ? (
                <div className="mx-auto max-w-7xl px-4 py-16 flex flex-col items-center justify-center text-center">
                  <Loader2 className="w-8 h-8 text-indigo-400 animate-spin mb-3" />
                  <p className="text-sm text-slate-300">Loading your level progression...</p>
                </div>
              ) : (
                <LevelSelectView
                  game={activeGame}
                  allGames={GAMES_DATA}
                  progress={progress}
                  onBackToLibrary={() => navigateTo('library')}
                  onSwitchGame={openGameLevels}
                  onPlayLevel={(lvl) => launchLevel(activeGame.id, lvl)}
                />
              ))}

            {activeView === 'play' &&
              (isSyncingProfile ? (
                <div className="mx-auto max-w-7xl px-4 py-16 flex flex-col items-center justify-center text-center">
                  <Loader2 className="w-8 h-8 text-indigo-400 animate-spin mb-3" />
                  <p className="text-sm text-slate-300">Syncing level progress...</p>
                </div>
              ) : (
                <GameShell
                  game={activeGame}
                  level={activeLevel}
                  existingCompletion={progress.completedLevels[activeLevel.id]}
                  hasNextLevel={hasNextLevel}
                  soundEnabled={progress.soundEnabled}
                  onToggleSound={toggleSound}
                  onBackToLevels={() => openGameLevels(activeGame.id)}
                  onBackToGames={() => navigateTo('library')}
                  onNextLevel={handleNextLevel}
                  onResetSignal={resetSignal}
                  onTriggerReset={handleTriggerReset}
                  hintsUsed={hintsUsed}
                  isAuthenticated={Boolean(user)}
                  serverMistakes={
                    user && attemptSnapshot.levelKey === `${user.uid}:${activeLevel.id}`
                      ? getDisplayedServerMistakes(attemptSnapshot)
                      : undefined
                  }
                  serverHintsUsed={
                    user && attemptSnapshot.levelKey === `${user.uid}:${activeLevel.id}`
                      ? getDisplayedServerHints(attemptSnapshot)
                      : undefined
                  }
                  serverStartedAtMs={
                    user && attemptSnapshot.levelKey === `${user.uid}:${activeLevel.id}`
                      ? attemptSnapshot.startedAtMs
                      : null
                  }
                  attemptSyncError={
                    user && attemptSnapshot.levelKey === `${user.uid}:${activeLevel.id}`
                      ? attemptSnapshot.syncError
                      : null
                  }
                  onlineRewardsUnavailable={Boolean(user) && onlineRewardsUnavailable}
                  pendingSyncCount={
                    user && attemptSnapshot.levelKey === `${user.uid}:${activeLevel.id}`
                      ? attemptSnapshot.pendingWrongEvents.length +
                        attemptSnapshot.pendingHintEvents.length
                      : 0
                  }
                  onRetryAttemptSync={handleRetryAttemptSync}
                  completionResult={completionResult}
                  isSubmittingReward={isSubmittingReward}
                  rewardError={rewardError}
                  onRetryRewardSave={handleRetryRewardSave}
                  onOpenTutor={() => aiTutor.openTutor()}
                  hasTutorMistake={hasTutorMistake}
                  postSolveTutor={aiTutor.postSolve}
                  onRetryPostSolveTutor={aiTutor.retryPostSolve}
                >
                {(elapsedSec) => {
                  const displayedMistakes =
                    user && attemptSnapshot.levelKey === `${user.uid}:${activeLevel.id}`
                      ? getDisplayedServerMistakes(attemptSnapshot)
                      : undefined;
                  return (
                    <>
                      {activeGame.id === 'bug-hunter' && (
                        <BugHunterGame
                          level={activeLevel}
                          elapsedSec={elapsedSec}
                          resetSignal={resetSignal}
                          serverMistakes={displayedMistakes}
                          onHintUsed={handleHintUsed}
                          onIncorrectSubmission={handleIncorrectSubmission}
                          onTutorContextChange={setTutorPlayerAnswer}
                          onAskAiTutor={(mode) => aiTutor.openTutor(mode)}
                          onComplete={(res) => handleLevelSolved(res, elapsedSec)}
                        />
                      )}
                      {activeGame.id === 'output-master' && (
                        <OutputMasterGame
                          level={activeLevel}
                          elapsedSec={elapsedSec}
                          resetSignal={resetSignal}
                          serverMistakes={displayedMistakes}
                          onHintUsed={handleHintUsed}
                          onIncorrectSubmission={handleIncorrectSubmission}
                          onTutorContextChange={setTutorPlayerAnswer}
                          onAskAiTutor={(mode) => aiTutor.openTutor(mode)}
                          onComplete={(res) => handleLevelSolved(res, elapsedSec)}
                        />
                      )}
                      {activeGame.id === 'code-jumble' && (
                        <CodeJumbleGame
                          level={activeLevel}
                          elapsedSec={elapsedSec}
                          resetSignal={resetSignal}
                          serverMistakes={displayedMistakes}
                          onHintUsed={handleHintUsed}
                          onIncorrectSubmission={handleIncorrectSubmission}
                          onTutorContextChange={setTutorPlayerAnswer}
                          onAskAiTutor={(mode) => aiTutor.openTutor(mode)}
                          onComplete={(res) => handleLevelSolved(res, elapsedSec)}
                        />
                      )}
                      {activeGame.id === 'missing-code' && (
                        <MissingCodeGame
                          level={activeLevel}
                          elapsedSec={elapsedSec}
                          resetSignal={resetSignal}
                          serverMistakes={displayedMistakes}
                          onHintUsed={handleHintUsed}
                          onIncorrectSubmission={handleIncorrectSubmission}
                          onTutorContextChange={setTutorPlayerAnswer}
                          onAskAiTutor={(mode) => aiTutor.openTutor(mode)}
                          onComplete={(res) => handleLevelSolved(res, elapsedSec)}
                        />
                      )}
                      {activeGame.id === 'algorithm-escape' && (
                        <AlgorithmEscapeGame
                          level={activeLevel}
                          elapsedSec={elapsedSec}
                          resetSignal={resetSignal}
                          serverMistakes={displayedMistakes}
                          onHintUsed={handleHintUsed}
                          onIncorrectSubmission={handleIncorrectSubmission}
                          onTutorContextChange={setTutorPlayerAnswer}
                          onAskAiTutor={(mode) => aiTutor.openTutor(mode)}
                          onComplete={(res) => handleLevelSolved(res, elapsedSec)}
                        />
                      )}
                    </>
                  );
                }}
              </GameShell>
              ))}

            {/* Protected Player Dashboard Route */}
            {activeView === 'dashboard' && (
              <>
                {authLoading ? (
                  <div className="mx-auto max-w-7xl px-4 py-16 flex flex-col items-center justify-center text-center">
                    <Loader2 className="w-8 h-8 text-indigo-400 animate-spin mb-3" />
                    <p className="text-sm text-slate-300">Checking authentication status...</p>
                  </div>
                ) : user ? (
                  <DashboardView
                    user={user}
                    games={GAMES_DATA}
                    progress={progress}
                    progressLoading={progressLoading}
                    soundEnabled={progress.soundEnabled}
                    onToggleSound={toggleSound}
                    onUpdateName={setPlayerName}
                    onResetProgress={resetProgress}
                    onLogout={handleLogout}
                    onSelectGame={openGameLevels}
                    onPlayLevel={launchLevel}
                    onPlayMission={handleStartDailyMission}
                    onOpenAchievements={() => navigateTo('achievements')}
                  />
                ) : (
                  <AuthView
                    redirectNotice="Sign in or create a CODEQUEST account to view your protected Player Dashboard and sync progress across devices."
                    onSuccess={() => navigateTo('dashboard')}
                    onBackHome={() => navigateTo('home')}
                  />
                )}
              </>
            )}

            {activeView === 'auth' &&
              (user ? (
                <DashboardView
                  user={user}
                  games={GAMES_DATA}
                  progress={progress}
                  progressLoading={progressLoading}
                  soundEnabled={progress.soundEnabled}
                  onToggleSound={toggleSound}
                  onUpdateName={setPlayerName}
                  onResetProgress={resetProgress}
                  onLogout={handleLogout}
                  onSelectGame={openGameLevels}
                  onPlayLevel={launchLevel}
                  onPlayMission={handleStartDailyMission}
                  onOpenAchievements={() => navigateTo('achievements')}
                />
              ) : (
                <AuthView
                  onSuccess={() => navigateTo('dashboard')}
                  onBackHome={() => navigateTo('home')}
                />
              ))}

            {activeView === 'achievements' && (
              <AchievementsView progress={progress} />
            )}

            {activeView === 'leaderboard' && (
              <LeaderboardView
                progress={progress}
                entries={leaderboardEntries}
                loading={leaderboardLoading}
                error={leaderboardError}
                lastUpdatedAtMs={leaderboardLastUpdatedAtMs}
                onRetryOverall={retryLeaderboard}
                weeklyWeekKey={weeklyWeekKey}
                weeklyEntries={weeklyLeaderboardEntries}
                weeklyLoading={weeklyLeaderboardLoading}
                weeklyError={weeklyLeaderboardError}
                weeklyLastUpdatedAtMs={weeklyLastUpdatedAtMs}
                onRetryWeekly={retryWeeklyLeaderboard}
                dailyEntries={dailyLeaderboardEntries}
                dailyLoading={dailyLeaderboardLoading}
                dailyError={dailyLeaderboardError}
                onRetryDaily={retryDailyLeaderboard}
                isAuthenticated={Boolean(user)}
                userId={user?.uid}
                onSyncMyProfile={user ? syncLeaderboardProfile : undefined}
                onOpenAuth={() => navigateTo('auth')}
                onOpenDailyChallenge={() => openDailyChallenge('challenge')}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Stacked Reward Notification Banners */}
      {(newlyUnlocked.length > 0 || newlyCompletedMissions.length > 0) && (
        <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-3 w-80 max-w-[calc(100vw-2.5rem)]">
          {newlyCompletedMissions.length > 0 && (
            <div className="rounded-xl border border-emerald-500/50 bg-[#0D182D] p-4 shadow-2xl shadow-emerald-950/60">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white shrink-0">
                    <Target className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-xs font-medium text-emerald-300">
                      Daily Mission Complete
                    </div>
                    <div className="font-display text-sm font-semibold text-white">
                      {newlyCompletedMissions[0].title}
                    </div>
                    <div className="text-xs text-slate-400 tabular-nums">
                      +{newlyCompletedMissions[0].xpBonus} Bonus XP
                      {newlyCompletedMissions.length > 1
                        ? ` (+${newlyCompletedMissions.length - 1} more)`
                        : ''}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={dismissMissionsToast}
                  aria-label="Dismiss daily mission notification"
                  className="text-slate-400 hover:text-white p-1"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {newlyUnlocked.length > 0 && (
            <div className="rounded-xl border border-indigo-500/50 bg-[#0D152C] p-4 shadow-2xl shadow-indigo-950/60">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-indigo-500 to-blue-600 flex items-center justify-center text-white shrink-0">
                    <Award className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-xs font-medium text-indigo-300">
                      Achievement Unlocked
                    </div>
                    <div className="font-display text-sm font-semibold text-white">
                      {newlyUnlocked[0].title}
                    </div>
                    <div className="text-xs text-slate-400 tabular-nums">
                      +{newlyUnlocked[0].xpBonus} Bonus XP
                      {newlyUnlocked.length > 1
                        ? ` (+${newlyUnlocked.length - 1} more)`
                        : ''}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={dismissAchievementsToast}
                  aria-label="Dismiss achievement notification"
                  className="text-slate-400 hover:text-white p-1"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {activeView === 'play' && (
        <AiTutorDrawer
          isOpen={aiTutor.isOpen}
          game={activeGame}
          level={activeLevel}
          isSolved={Boolean(completionResult)}
          hasMistakeOrAttempt={hasTutorMistake}
          messages={aiTutor.messages}
          isLoading={aiTutor.isLoading}
          error={aiTutor.error}
          onClose={aiTutor.closeTutor}
          onRequestMode={aiTutor.requestMode}
          onSendFollowUp={aiTutor.sendFollowUp}
          onRetry={aiTutor.retryLastChat}
          onClearChat={aiTutor.clearChat}
        />
      )}

      <SiteFooter onNavigate={navigateTo} onSelectGame={openGameLevels} />
    </div>
  );
}
