import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  Clock,
  Flame,
  History,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Star,
  Trophy,
  Zap,
} from 'lucide-react';
import {
  DAILY_CHALLENGE_XP_BY_DIFFICULTY,
  toPlayableLevelConfig,
} from '../../data/dailyChallengesData';
import { GAMES_DATA } from '../../data/gamesData';
import {
  DailyChallengeCompletionRecord,
  DailyChallengeConfig,
  DailyChallengeDifficulty,
  DailyChallengeLeaderboardEntry,
} from '../../types/game';
import { SubmitDailyChallengeOutcome } from '../../hooks/useDailyChallenge';
import { LevelCompletionResult } from '../games/GameShell';
import { BugHunterGame } from '../games/BugHunterGame';
import { OutputMasterGame } from '../games/OutputMasterGame';
import { CodeJumbleGame } from '../games/CodeJumbleGame';
import { MissingCodeGame } from '../games/MissingCodeGame';
import { rankDailyChallengeEntries } from '../../utils/leaderboardRank';
import { useUtcResetCountdown } from '../../utils/utcCountdown';
import { soundFX } from '../../utils/sound';

type DailyTab = 'challenge' | 'history' | 'leaderboard';

interface DailyChallengeViewProps {
  todayDateKey: string;
  todayChallenge: DailyChallengeConfig;
  todayCompletion: DailyChallengeCompletionRecord | null;
  history: DailyChallengeCompletionRecord[];
  historyLoading: boolean;
  historyError: string | null;
  leaderboardEntries: DailyChallengeLeaderboardEntry[];
  leaderboardLoading: boolean;
  leaderboardError: string | null;
  onRetryLeaderboard?: () => void;
  isAuthenticated: boolean;
  userId?: string;
  playerName: string;
  onlineRewardsUnavailable: boolean;
  initialTab?: DailyTab;
  onSubmitChallenge: (args: {
    challengeId: string;
    timeSec: number;
    mistakes: number;
    hintUsed: boolean;
    stars: number;
    requestId: string;
    proof: NonNullable<LevelCompletionResult['proof']>;
  }) => Promise<SubmitDailyChallengeOutcome>;
  onOpenAuth: () => void;
  onBackHome: () => void;
}

const DIFFICULTY_STYLES: Record<
  DailyChallengeDifficulty,
  { badge: string; accent: string }
> = {
  Easy: {
    badge: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
    accent: 'from-emerald-500 to-teal-400',
  },
  Medium: {
    badge: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
    accent: 'from-amber-500 to-orange-400',
  },
  Hard: {
    badge: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
    accent: 'from-rose-500 to-purple-500',
  },
};

function createRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `dc_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function formatDuration(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function DailyChallengeView({
  todayDateKey,
  todayChallenge,
  todayCompletion,
  history,
  historyLoading,
  historyError,
  leaderboardEntries,
  leaderboardLoading,
  leaderboardError,
  onRetryLeaderboard,
  isAuthenticated,
  userId,
  playerName,
  onlineRewardsUnavailable,
  initialTab = 'challenge',
  onSubmitChallenge,
  onOpenAuth,
  onBackHome,
}: DailyChallengeViewProps) {
  const utcCountdown = useUtcResetCountdown();
  const [activeTab, setActiveTab] = useState<DailyTab>(initialTab);
  const [practiceReplayMode, setPracticeReplayMode] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [latestOutcome, setLatestOutcome] =
    useState<SubmitDailyChallengeOutcome | null>(null);
  const [practiceCompletion, setPracticeCompletion] = useState<{
    explanation: string;
    outputPreview?: string;
    stars: number;
    timeSec: number;
  } | null>(null);
  const [pendingSolve, setPendingSolve] = useState<{
    payload: Omit<LevelCompletionResult, 'xpGained'>;
    timeSec: number;
    requestId: string;
  } | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Reset workspace cleanly if UTC date rolls over while viewing
  useEffect(() => {
    setPracticeReplayMode(false);
    setLatestOutcome(null);
    setPracticeCompletion(null);
    setSubmitError(null);
    setPendingSolve(null);
    setElapsedSec(0);
    setResetSignal((n) => n + 1);
  }, [todayDateKey, todayChallenge.id]);

  const isPlayableActive = !todayCompletion || practiceReplayMode;

  useEffect(() => {
    if (
      activeTab !== 'challenge' ||
      !isPlayableActive ||
      isSubmitting ||
      Boolean(latestOutcome) ||
      Boolean(practiceCompletion) ||
      Boolean(submitError)
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [
    activeTab,
    isPlayableActive,
    isSubmitting,
    latestOutcome,
    practiceCompletion,
    submitError,
  ]);

  const playableLevel = useMemo(
    () => toPlayableLevelConfig(todayChallenge),
    [todayChallenge]
  );

  const gameTitle = useMemo(
    () =>
      GAMES_DATA.find((g) => g.id === todayChallenge.gameId)?.title ??
      todayChallenge.gameId,
    [todayChallenge.gameId]
  );

  const totalDailyXpEarned = useMemo(
    () => history.reduce((sum, entry) => sum + entry.xpEarned, 0),
    [history]
  );

  const currentBestTime = useMemo(() => {
    const times = history.map((h) => h.timeSec).filter((t) => t > 0);
    return times.length > 0 ? Math.min(...times) : 0;
  }, [history]);

  const leaderboardRows = useMemo(
    () => rankDailyChallengeEntries(leaderboardEntries, userId),
    [leaderboardEntries, userId]
  );

  const executeOfficialSubmit = async (
    payload: Omit<LevelCompletionResult, 'xpGained'>,
    timeSec: number,
    requestId: string
  ) => {
    if (!payload.proof) {
      setSubmitError('Missing puzzle solution proof for verification.');
      return;
    }

    setPendingSolve({ payload, timeSec, requestId });
    setSubmitError(null);
    setIsSubmitting(true);

    try {
      const outcome = await onSubmitChallenge({
        challengeId: todayChallenge.id,
        timeSec: Math.max(1, timeSec),
        mistakes: payload.mistakes ?? 0,
        hintUsed: Boolean(payload.hintUsed),
        stars: payload.stars,
        requestId,
        proof: payload.proof,
      });
      setLatestOutcome(outcome);
      setPendingSolve(null);
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Could not verify daily challenge completion on server.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePuzzleComplete = (
    payload: Omit<LevelCompletionResult, 'xpGained'>
  ) => {
    if (practiceReplayMode || todayCompletion) {
      setPracticeCompletion({
        explanation: payload.explanation,
        outputPreview: payload.outputPreview,
        stars: payload.stars,
        timeSec: elapsedSec,
      });
      return;
    }

    const requestId = createRequestId();
    void executeOfficialSubmit(payload, elapsedSec, requestId);
  };

  const handleStartPracticeReplay = () => {
    soundFX.playClick();
    setPracticeReplayMode(true);
    setPracticeCompletion(null);
    setLatestOutcome(null);
    setSubmitError(null);
    setElapsedSec(0);
    setResetSignal((n) => n + 1);
  };

  const diffStyle = DIFFICULTY_STYLES[todayChallenge.difficulty];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-8">
      {/* Header Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-white/[0.09] bg-gradient-to-br from-[#0D1635] via-[#091024] to-[#17123A] p-6 sm:p-8 shadow-2xl shadow-indigo-950/35">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 cq-grid-pattern opacity-45"
        />

        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  soundFX.playClick();
                  onBackHome();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#0B1224] px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white hover:border-indigo-400/50 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Home
              </button>
              <span className="inline-flex items-center gap-1.5 text-blue-300 font-medium tabular-nums">
                <CalendarDays className="w-3.5 h-3.5" />
                {todayDateKey} UTC
              </span>
              <span
                className={`rounded-md border px-2.5 py-0.5 font-mono text-[11px] font-semibold ${diffStyle.badge}`}
              >
                {todayChallenge.difficulty}
              </span>
              <span className="rounded-md border border-indigo-400/35 bg-indigo-500/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-indigo-200 tabular-nums">
                +{DAILY_CHALLENGE_XP_BY_DIFFICULTY[todayChallenge.difficulty]} XP
              </span>
            </div>

            <h1 className="font-display text-2xl sm:text-4xl font-bold text-white tracking-tight">
              Daily Coding Challenge: {todayChallenge.title}
            </h1>

            <p className="text-sm sm:text-base text-slate-300">
              Mode: <strong className="text-white">{gameTitle}</strong> · Topic:{' '}
              <span className="text-indigo-200">{todayChallenge.topic}</span> · One
              official completion per UTC day.
            </p>
          </div>

          {/* Live Countdown Box */}
          <div className="rounded-2xl border border-white/[0.1] bg-[#070B16]/90 px-5 py-4 min-w-[230px] shrink-0 space-y-1.5">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Clock className="w-3.5 h-3.5 text-blue-400 shrink-0" />
              <span>Next Challenge Available In</span>
            </div>
            <div className="font-mono text-2xl sm:text-3xl font-bold text-white tabular-nums tracking-tight">
              {utcCountdown.formatted}
            </div>
            <div className="text-[11px] text-slate-400">
              Resets daily at 00:00:00 UTC
            </div>
          </div>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="relative mt-6 pt-5 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
          <div
            role="tablist"
            aria-label="Daily Coding Challenge sections"
            className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl border border-white/[0.08] bg-[#070B16]"
          >
            {(
              [
                { id: 'challenge', label: "Today's Challenge", icon: Zap },
                { id: 'history', label: `My History (${history.length})`, icon: History },
                { id: 'leaderboard', label: 'Daily Leaderboard', icon: Trophy },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    soundFX.playClick();
                    setActiveTab(tab.id);
                  }}
                  className={`relative inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                    active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="daily-challenge-tab-bg"
                      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                      className="absolute inset-0 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600"
                    />
                  )}
                  <Icon className="relative z-10 w-3.5 h-3.5" />
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-400">
            {isAuthenticated ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-300">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                Firebase Verified · {playerName}
              </span>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="text-blue-300 hover:text-white font-medium transition-colors"
              >
                Sign in to save to Firebase &amp; Daily Leaderboard →
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Practice Mode Banner when Cloud Functions are unavailable */}
      {isAuthenticated && onlineRewardsUnavailable && (
        <div
          role="status"
          className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 flex items-center gap-2.5 text-xs sm:text-sm text-amber-100"
        >
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          <span className="font-medium">
            Online rewards unavailable - practice mode, XP will not be saved
          </span>
        </div>
      )}

      {/* TAB 1: Today's Challenge Workspace */}
      {activeTab === 'challenge' && (
        <div className="space-y-6">
          {/* Difficulty XP Tier Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            {(['Easy', 'Medium', 'Hard'] as DailyChallengeDifficulty[]).map(
              (tier) => {
                const isToday = todayChallenge.difficulty === tier;
                return (
                  <div
                    key={tier}
                    className={`rounded-xl border px-4 py-3 flex items-center justify-between ${
                      isToday
                        ? 'border-indigo-400/50 bg-indigo-500/10 text-white'
                        : 'border-white/[0.07] bg-[#0B1224] text-slate-400'
                    }`}
                  >
                    <span className="font-medium">
                      {tier} Challenge {isToday ? '(Today)' : ''}
                    </span>
                    <span className="font-mono font-semibold text-indigo-300 tabular-nums">
                      +{DAILY_CHALLENGE_XP_BY_DIFFICULTY[tier]} XP
                    </span>
                  </div>
                );
              }
            )}
          </div>

          {/* Already Completed Official View (unless practice replay is active) */}
          {(todayCompletion && !practiceReplayMode) || latestOutcome ? (
            <div className="rounded-2xl border border-emerald-500/35 bg-gradient-to-br from-[#0C1D2E] via-[#0B1224] to-[#0E1630] p-6 sm:p-8 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-emerald-300 shrink-0">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-emerald-300">
                      {latestOutcome?.practiceMode
                        ? 'Practice Solve Finished'
                        : 'Official Daily Completion Recorded'}
                    </div>
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
                      {todayChallenge.title}
                    </h2>
                  </div>
                </div>

                <div className="text-left sm:text-right tabular-nums">
                  <div className="font-mono text-2xl font-bold text-emerald-300">
                    +{(latestOutcome?.completionRecord.xpEarned ?? todayCompletion?.xpEarned ?? 0)} XP
                  </div>
                  <div className="text-xs text-slate-400">
                    {todayChallenge.difficulty} Difficulty Reward
                  </div>
                </div>
              </div>

              {(() => {
                const rec = latestOutcome?.completionRecord ?? todayCompletion;
                if (!rec) return null;
                return (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl border border-white/[0.08] bg-[#070B16]/80 p-4 text-xs">
                    <div>
                      <div className="text-slate-400 mb-1">Difficulty</div>
                      <div className="font-semibold text-white">{rec.difficulty}</div>
                    </div>
                    <div>
                      <div className="text-slate-400 mb-1">Solve Time</div>
                      <div className="font-mono font-semibold text-indigo-300 tabular-nums">
                        {formatDuration(rec.timeSec)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400 mb-1">Accuracy</div>
                      <div className="font-mono font-semibold text-white tabular-nums">
                        {rec.mistakes} mistakes · {rec.stars}/3★
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400 mb-1">Next Challenge</div>
                      <div className="font-mono font-semibold text-blue-300 tabular-nums">
                        {utcCountdown.formatted}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {latestOutcome?.unlockedBadges &&
                latestOutcome.unlockedBadges.length > 0 && (
                  <div className="rounded-xl border border-indigo-500/35 bg-indigo-500/10 p-4 text-xs">
                    <div className="font-semibold text-indigo-300 mb-1">
                      Achievement Unlocked!
                    </div>
                    {latestOutcome.unlockedBadges.map((b) => (
                      <div key={b.id} className="text-slate-200">
                        {b.title} (+{b.xpBonus} Bonus XP)
                      </div>
                    ))}
                  </div>
                )}

              <div className="rounded-xl border border-white/[0.08] bg-[#070B16]/80 p-4 space-y-2">
                <div className="text-xs font-semibold text-slate-300">
                  Solution Explanation
                </div>
                <p className="text-sm text-slate-300 leading-relaxed">
                  {todayChallenge.bugHunter?.explanation ??
                    todayChallenge.outputMaster?.explanation ??
                    todayChallenge.codeJumble?.explanation ??
                    todayChallenge.missingCode?.explanation}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      soundFX.playClick();
                      setActiveTab('leaderboard');
                    }}
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white transition-all"
                  >
                    <Trophy className="w-4 h-4" />
                    View Daily Leaderboard
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundFX.playClick();
                      setActiveTab('history');
                    }}
                    className="inline-flex items-center gap-2 rounded-xl border border-white/[0.12] bg-[#0B1224] hover:border-indigo-400/50 px-4 py-2.5 text-xs sm:text-sm font-medium text-slate-200 hover:text-white transition-colors"
                  >
                    <History className="w-4 h-4" />
                    View My History
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleStartPracticeReplay}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Practice Replay (0 XP)
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Arena Status Bar */}
              <div className="rounded-xl border border-slate-800/80 bg-[#0D1428] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-3 text-slate-300 tabular-nums">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-indigo-400" />
                    Timer: {formatDuration(elapsedSec)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="text-indigo-300 font-medium">
                    {practiceReplayMode
                      ? 'Practice Replay (0 XP — already completed today)'
                      : `Official Run · Reward: +${DAILY_CHALLENGE_XP_BY_DIFFICULTY[todayChallenge.difficulty]} XP`}
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  {practiceReplayMode && (
                    <button
                      type="button"
                      onClick={() => {
                        setPracticeReplayMode(false);
                        setPracticeCompletion(null);
                      }}
                      className="text-xs font-medium text-blue-300 hover:text-white"
                    >
                      Back to Official Summary
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      soundFX.playClick();
                      setPracticeCompletion(null);
                      setElapsedSec(0);
                      setResetSignal((n) => n + 1);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-[#121B36] px-3 py-1.5 text-xs text-slate-200 hover:text-white"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset Board
                  </button>
                </div>
              </div>

              {isSubmitting && (
                <div className="rounded-xl border border-indigo-500/40 bg-indigo-500/10 p-4 flex items-center gap-3 text-sm text-indigo-200">
                  <Loader2 className="w-4 h-4 animate-spin text-indigo-400 shrink-0" />
                  <span>
                    Verifying today&apos;s Daily Coding Challenge on Firebase Cloud Functions...
                  </span>
                </div>
              )}

              {submitError && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-rose-200">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <span>{submitError}</span>
                  </div>
                  {pendingSolve && (
                    <button
                      type="button"
                      onClick={() =>
                        void executeOfficialSubmit(
                          pendingSolve.payload,
                          pendingSolve.timeSec,
                          pendingSolve.requestId
                        )
                      }
                      className="rounded-lg bg-rose-600 hover:bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Retry Verification
                    </button>
                  )}
                </div>
              )}

              {practiceCompletion && (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-2 text-xs sm:text-sm text-emerald-100">
                  <div className="flex items-center gap-2 font-semibold text-emerald-300">
                    <Sparkles className="w-4 h-4" />
                    Practice Replay Complete ({practiceCompletion.stars}/3★ in{' '}
                    {formatDuration(practiceCompletion.timeSec)})
                  </div>
                  <p className="text-slate-300">{practiceCompletion.explanation}</p>
                </div>
              )}

              {todayChallenge.gameId === 'bug-hunter' && (
                <BugHunterGame
                  level={playableLevel}
                  elapsedSec={elapsedSec}
                  resetSignal={resetSignal}
                  onHintUsed={() => {}}
                  onComplete={handlePuzzleComplete}
                />
              )}
              {todayChallenge.gameId === 'output-master' && (
                <OutputMasterGame
                  level={playableLevel}
                  elapsedSec={elapsedSec}
                  resetSignal={resetSignal}
                  onHintUsed={() => {}}
                  onComplete={handlePuzzleComplete}
                />
              )}
              {todayChallenge.gameId === 'code-jumble' && (
                <CodeJumbleGame
                  level={playableLevel}
                  elapsedSec={elapsedSec}
                  resetSignal={resetSignal}
                  onHintUsed={() => {}}
                  onComplete={handlePuzzleComplete}
                />
              )}
              {todayChallenge.gameId === 'missing-code' && (
                <MissingCodeGame
                  level={playableLevel}
                  elapsedSec={elapsedSec}
                  resetSignal={resetSignal}
                  onHintUsed={() => {}}
                  onComplete={handlePuzzleComplete}
                />
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Player Daily Challenge History */}
      {activeTab === 'history' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] p-5">
              <div className="text-xs text-slate-400 mb-1">
                Daily Challenges Completed
              </div>
              <div className="font-display text-2xl font-bold text-white tabular-nums">
                {history.length}
              </div>
            </div>
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] p-5">
              <div className="text-xs text-slate-400 mb-1">
                Total Daily Challenge XP
              </div>
              <div className="font-display text-2xl font-bold text-indigo-300 tabular-nums">
                {totalDailyXpEarned.toLocaleString()} XP
              </div>
            </div>
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] p-5">
              <div className="text-xs text-slate-400 mb-1">Fastest Daily Solve</div>
              <div className="font-display text-2xl font-bold text-emerald-300 tabular-nums">
                {currentBestTime > 0 ? formatDuration(currentBestTime) : '—'}
              </div>
            </div>
          </div>

          {historyError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{historyError}</span>
            </div>
          )}

          {historyLoading ? (
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] p-10 flex items-center justify-center gap-3 text-sm text-slate-300">
              <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
              <span>Loading your Daily Coding Challenge history...</span>
            </div>
          ) : history.length === 0 ? (
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] p-10 text-center space-y-3">
              <History className="w-8 h-8 text-indigo-400 mx-auto" />
              <h2 className="font-display text-lg font-semibold text-white">
                No Daily Challenge History Yet
              </h2>
              <p className="text-sm text-slate-400 max-w-md mx-auto">
                Solve today&apos;s Daily Coding Challenge to record your first official
                completion and start building your daily streak.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('challenge')}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-2.5 text-sm font-semibold text-white"
              >
                <Play className="w-4 h-4" />
                Solve Today&apos;s Challenge
              </button>
            </div>
          ) : (
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs text-slate-400">
                    <th className="py-3.5 px-5 font-medium">UTC Date</th>
                    <th className="py-3.5 px-5 font-medium">Challenge</th>
                    <th className="py-3.5 px-5 font-medium">Difficulty</th>
                    <th className="py-3.5 px-5 font-medium text-right">Time</th>
                    <th className="py-3.5 px-5 font-medium text-right">Stars</th>
                    <th className="py-3.5 px-5 font-medium text-right">XP Earned</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-sm">
                  {history.map((item) => {
                    const style = DIFFICULTY_STYLES[item.difficulty];
                    return (
                      <tr
                        key={`${item.dateKey}-${item.challengeId}`}
                        className="hover:bg-white/[0.02] text-slate-200"
                      >
                        <td className="py-3.5 px-5 font-mono text-xs text-slate-400 tabular-nums whitespace-nowrap">
                          {item.dateKey}
                        </td>
                        <td className="py-3.5 px-5">
                          <div className="font-medium text-white">{item.title}</div>
                          <div className="text-xs text-slate-400">{item.topic}</div>
                        </td>
                        <td className="py-3.5 px-5">
                          <span
                            className={`inline-block rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold ${style.badge}`}
                          >
                            {item.difficulty}
                          </span>
                        </td>
                        <td className="py-3.5 px-5 text-right font-mono text-xs text-slate-300 tabular-nums">
                          {formatDuration(item.timeSec)}
                        </td>
                        <td className="py-3.5 px-5 text-right font-mono text-xs text-amber-300 tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                            {item.stars}/3
                          </span>
                        </td>
                        <td className="py-3.5 px-5 text-right font-mono font-semibold text-emerald-300 tabular-nums">
                          +{item.xpEarned} XP
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Separate Daily Challenge Leaderboard */}
      {activeTab === 'leaderboard' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-bold text-white">
                Daily Challenge Leaderboard
              </h2>
              <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                Dedicated rankings tracking Daily Coding Challenge XP, completed days,
                and consecutive UTC daily streaks.
              </p>
            </div>
          </div>

          {leaderboardError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{leaderboardError}</span>
              </div>
              {onRetryLeaderboard && (
                <button
                  type="button"
                  onClick={onRetryLeaderboard}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Retry
                </button>
              )}
            </div>
          )}

          {leaderboardLoading && leaderboardEntries.length === 0 ? (
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] p-10 flex items-center justify-center gap-3 text-sm text-slate-300">
              <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
              <span>Loading Daily Challenge Leaderboard...</span>
            </div>
          ) : leaderboardRows.length === 0 ? (
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] p-10 text-center space-y-2">
              <Trophy className="w-8 h-8 text-amber-400 mx-auto" />
              <h3 className="font-display text-lg font-semibold text-white">
                No Daily Challenge Entries Yet
              </h3>
              <p className="text-sm text-slate-400 max-w-md mx-auto">
                Sign in and complete today&apos;s Daily Coding Challenge to claim the #1
                spot on the Daily Challenge Leaderboard!
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs text-slate-400">
                    <th className="py-3.5 px-5 font-medium">Pos</th>
                    <th className="py-3.5 px-5 font-medium">Player</th>
                    <th className="py-3.5 px-5 font-medium text-right">
                      Challenges Solved
                    </th>
                    <th className="py-3.5 px-5 font-medium text-right hidden sm:table-cell">
                      Daily Streak
                    </th>
                    <th className="py-3.5 px-5 font-medium text-right hidden md:table-cell">
                      Best Time
                    </th>
                    <th className="py-3.5 px-5 font-medium text-right">Daily XP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-sm">
                  {leaderboardRows.map((row) => (
                    <tr
                      key={row.id}
                      className={
                        row.isCurrentUser
                          ? 'bg-indigo-500/15 text-white'
                          : 'hover:bg-slate-800/30 text-slate-200'
                      }
                    >
                      <td className="py-3.5 px-5 font-mono text-xs font-semibold text-indigo-300 tabular-nums">
                        #{row.position}
                      </td>
                      <td className="py-3.5 px-5 font-medium text-white">
                        {row.name}
                        {row.isCurrentUser ? ' (You)' : ''}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono tabular-nums">
                        {row.challengesCompleted}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono text-amber-300 tabular-nums hidden sm:table-cell">
                        <span className="inline-flex items-center gap-1">
                          <Flame className="w-3.5 h-3.5 text-amber-400" />
                          {row.dailyStreak}d
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono text-slate-300 tabular-nums hidden md:table-cell">
                        {row.bestTimeSec > 0 ? formatDuration(row.bestTimeSec) : '—'}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono font-semibold text-emerald-300 tabular-nums">
                        {row.dailyChallengeXp.toLocaleString()} XP
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
