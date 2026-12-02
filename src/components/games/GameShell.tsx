import { useEffect, useState, ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  Clock,
  Lightbulb,
  RotateCcw,
  Star,
  Volume2,
  VolumeX,
  ArrowRight,
  Loader2,
  AlertTriangle,
  Trophy,
  Award,
  Target,
  Sparkles,
  ShieldCheck,
  HardDrive,
  Bot,
  MessageSquare,
} from 'lucide-react';
import {
  AchievementDefinition,
  CompletedLevelRecord,
  DailyMissionDefinition,
  GameMeta,
  LevelConfig,
  LevelSubmissionProof,
} from '../../types/game';
import type { PostSolveTutorState } from '../../hooks/useAiTutor';
import { TutorMessageContent } from './TutorMessageContent';
import { soundFX } from '../../utils/sound';

export interface LevelCompletionResult {
  stars: number;
  xpGained: number;
  xpGainFromLevel?: number;
  xpGainFromMissions?: number;
  xpGainFromAchievements?: number;
  perfectRunVerified?: boolean;
  score?: number;
  isReplay?: boolean;
  practiceMode?: boolean;
  elapsedSec?: number;
  explanation: string;
  outputPreview?: string;
  unlockedBadges?: AchievementDefinition[];
  completedMissions?: DailyMissionDefinition[];
  proof?: LevelSubmissionProof;
  mistakes?: number;
  hintUsed?: boolean;
}

interface GameShellProps {
  game: GameMeta;
  level: LevelConfig;
  existingCompletion?: CompletedLevelRecord;
  hasNextLevel: boolean;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onBackToLevels: () => void;
  onBackToGames: () => void;
  onNextLevel: () => void;
  onResetSignal: number;
  onTriggerReset: () => void;
  hintsUsed: number;
  isAuthenticated?: boolean;
  serverMistakes?: number;
  serverHintsUsed?: number;
  serverStartedAtMs?: number | null;
  attemptSyncError?: string | null;
  onlineRewardsUnavailable?: boolean;
  pendingSyncCount?: number;
  onRetryAttemptSync?: () => void;
  completionResult: LevelCompletionResult | null;
  isSubmittingReward?: boolean;
  rewardError?: string | null;
  onRetryRewardSave?: () => void;
  onOpenTutor?: () => void;
  hasTutorMistake?: boolean;
  postSolveTutor?: PostSolveTutorState;
  onRetryPostSolveTutor?: () => void;
  children: (elapsedSec: number) => ReactNode;
}

export function GameShell({
  game,
  level,
  existingCompletion,
  hasNextLevel,
  soundEnabled,
  onToggleSound,
  onBackToLevels,
  onBackToGames,
  onNextLevel,
  onResetSignal,
  onTriggerReset,
  hintsUsed,
  isAuthenticated = false,
  serverMistakes,
  serverHintsUsed,
  serverStartedAtMs,
  attemptSyncError = null,
  onlineRewardsUnavailable = false,
  pendingSyncCount = 0,
  onRetryAttemptSync,
  completionResult,
  isSubmittingReward = false,
  rewardError = null,
  onRetryRewardSave,
  onOpenTutor,
  hasTutorMistake = false,
  postSolveTutor,
  onRetryPostSolveTutor,
  children,
}: GameShellProps) {
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (isAuthenticated && serverStartedAtMs && serverStartedAtMs > 0) {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - serverStartedAtMs) / 1000)));
    } else {
      setElapsedSec(0);
    }
  }, [level.id, onResetSignal, isAuthenticated, serverStartedAtMs]);

  useEffect(() => {
    if (completionResult || isSubmittingReward || rewardError) return;
    const timer = window.setInterval(() => {
      if (isAuthenticated && serverStartedAtMs && serverStartedAtMs > 0) {
        setElapsedSec(Math.max(0, Math.floor((Date.now() - serverStartedAtMs) / 1000)));
      } else {
        setElapsedSec((s) => s + 1);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [
    completionResult,
    isSubmittingReward,
    rewardError,
    level.id,
    onResetSignal,
    isAuthenticated,
    serverStartedAtMs,
  ]);

  const effectiveHintsShown = isAuthenticated
    ? Math.max(hintsUsed, serverHintsUsed ?? 0)
    : hintsUsed;

  const formatTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const levelXpDelta = completionResult?.xpGainFromLevel ?? 0;
  const missionBonusXp = completionResult?.xpGainFromMissions ?? 0;
  const badgeBonusXp = completionResult?.xpGainFromAchievements ?? 0;

  return (
    <section className="mx-auto max-w-6xl px-3 sm:px-6 lg:px-8 py-4 sm:py-6">
      {/* Tidy Responsive Top HUD Bar */}
      <div className="mb-5 sm:mb-6 rounded-xl border border-slate-800/80 bg-[#0D1428] px-3.5 py-3 sm:px-6 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                onBackToLevels();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-[#121B36] px-3 py-2 text-xs font-medium text-slate-200 hover:border-indigo-500/60 hover:text-white transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Levels
            </button>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] sm:text-xs text-slate-400">
                <span>{game.title}</span>
                <span aria-hidden="true">·</span>
                <span>Level {level.levelNumber}</span>
                <span aria-hidden="true">·</span>
                <span>{level.difficulty}</span>
              </div>
              <h1 className="font-display text-base sm:text-lg font-semibold text-white truncate">
                {level.title}
              </h1>
            </div>
          </div>

          {/* Live Metrics & Action Controls */}
          <div className="flex items-center justify-between sm:justify-end gap-3 sm:gap-5 w-full sm:w-auto">
            <div className="flex items-center gap-3 sm:gap-4 text-xs sm:text-sm text-slate-300 tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-indigo-400" />
                {formatTime(elapsedSec)}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Lightbulb className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-400" />
                <span className="hidden sm:inline">Hints:</span> {effectiveHintsShown}
              </span>
              {isAuthenticated && serverMistakes !== undefined && (
                <span className="hidden md:inline-flex items-center gap-1 text-slate-300">
                  Mistakes: <strong className="text-white">{serverMistakes}</strong>
                </span>
              )}
              <span className="font-mono font-semibold text-indigo-300">
                {existingCompletion ? 'Replay' : `+${level.xpReward} XP`}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {onOpenTutor && (
                <button
                  type="button"
                  onClick={() => {
                    soundFX.playClick();
                    onOpenTutor();
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 h-9 text-xs font-semibold transition-all whitespace-nowrap ${
                    hasTutorMistake
                      ? 'border-indigo-400/60 bg-gradient-to-r from-indigo-600/30 to-violet-600/30 text-white hover:from-indigo-600/45 hover:to-violet-600/45'
                      : 'border-indigo-500/40 bg-[#121B36] text-indigo-200 hover:border-indigo-400 hover:text-white'
                  }`}
                >
                  <Bot className="w-4 h-4 text-indigo-300 shrink-0" />
                  <span>AI Tutor</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  soundFX.playClick();
                  onTriggerReset();
                }}
                aria-label="Retry level"
                title="Retry / Reset Level"
                className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-700/80 bg-[#121B36] text-slate-300 hover:text-white hover:border-slate-600 transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onToggleSound}
                aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
                title={soundEnabled ? 'Sound On' : 'Sound Muted'}
                className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-700/80 bg-[#121B36] text-slate-300 hover:text-white hover:border-slate-600 transition-colors"
              >
                {soundEnabled ? (
                  <Volume2 className="w-4 h-4 text-indigo-400" />
                ) : (
                  <VolumeX className="w-4 h-4 text-slate-500" />
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Mode & Replay Status Notice */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/70 pt-2 text-[11px] sm:text-xs text-slate-400">
          {isAuthenticated ? (
            <span className="inline-flex items-center gap-1.5 text-emerald-300/90">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              Server-Verified Session
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-amber-300/90">
              <HardDrive className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              Guest Mode · Local Browser Storage Only
            </span>
          )}

          {existingCompletion ? (
            <span className="inline-flex items-center gap-1.5 text-blue-300">
              <Sparkles className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
              Replay · Best: {existingCompletion.stars}/3★ in {formatTime(existingCompletion.bestTimeSec)}
              {existingCompletion.stars < 3 ? ' (beat stars for XP delta)' : ' (practice run)'}
            </span>
          ) : !isAuthenticated ? (
            <span>Sign in to record server-verified XP &amp; leaderboard rank</span>
          ) : null}
        </div>
      </div>

      {/* Practice Mode Banner when Cloud Functions are unavailable or not deployed */}
      {isAuthenticated && onlineRewardsUnavailable && (
        <div
          role="status"
          className="mb-5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 flex items-center gap-2.5 text-xs sm:text-sm text-amber-100"
        >
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          <span className="font-medium">
            Online rewards unavailable - practice mode, XP will not be saved
          </span>
        </div>
      )}

      {/* Non-destructive Attempt Sync Alert Banner */}
      {isAuthenticated && !onlineRewardsUnavailable && attemptSyncError && !completionResult && (
        <div
          role="alert"
          className="mb-5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-100"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">Server Sync Pending</span>
              {pendingSyncCount > 0 ? ` (${pendingSyncCount} event${pendingSyncCount > 1 ? 's' : ''} queued)` : ''}:{' '}
              <span className="text-amber-200/90">
                {attemptSyncError} Your puzzle state is preserved and will sync before verification.
              </span>
            </div>
          </div>
          {onRetryAttemptSync && (
            <button
              type="button"
              onClick={onRetryAttemptSync}
              className="px-3 py-1.5 rounded-lg border border-amber-400/50 bg-amber-500/20 hover:bg-amber-500/30 font-semibold text-amber-100 transition-colors shrink-0 self-start sm:self-center"
            >
              Retry Sync
            </button>
          )}
        </div>
      )}

      {/* Playable Game Area */}
      <div className="relative">{children(elapsedSec)}</div>

      {/* Server Verification Loading Modal */}
      {isSubmittingReward && !completionResult && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Verifying solution on server"
        >
          <div className="w-full max-w-md rounded-2xl border border-indigo-500/30 bg-[#0D1428] p-6 sm:p-8 text-center shadow-2xl shadow-indigo-950/50">
            <Loader2 className="w-10 h-10 text-indigo-400 animate-spin mx-auto mb-4" />
            <h2 className="font-display text-xl font-bold text-white mb-2">
              Verifying Solution on Server
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Validating your submission, computing XP &amp; achievements, and updating your account via Cloud Functions...
            </p>
          </div>
        </div>
      )}

      {/* Server Verification Error Modal (with Retry) */}
      {rewardError && !isSubmittingReward && !completionResult && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reward-error-title"
        >
          <div className="w-full max-w-lg rounded-2xl border border-rose-500/40 bg-[#0D1428] p-6 sm:p-8 shadow-2xl shadow-rose-950/50">
            <div className="flex items-center gap-2.5 text-rose-400 text-sm font-semibold mb-3">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <span>Server Reward Verification Failed</span>
            </div>
            <h2
              id="reward-error-title"
              className="font-display text-xl font-bold text-white mb-2"
            >
              Could Not Record Authenticated Progress
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed mb-6">
              {rewardError}
            </p>
            <div className="flex flex-wrap items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  soundFX.playClick();
                  onBackToLevels();
                }}
                className="px-4 py-2.5 text-sm font-medium text-slate-300 hover:text-white rounded-lg border border-slate-700/80 hover:border-slate-600 transition-colors"
              >
                Back to Levels
              </button>
              {onRetryRewardSave && (
                <button
                  type="button"
                  onClick={() => {
                    soundFX.playClick();
                    onRetryRewardSave();
                  }}
                  className="px-5 py-2.5 text-sm font-semibold text-white rounded-lg bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 transition-all"
                >
                  Retry Verification
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Animated Victory & Reward Breakdown Modal */}
      <AnimatePresence>
        {completionResult && (
          <motion.div
            key={`victory-${level.id}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto"
            role="dialog"
            aria-modal="true"
            aria-labelledby="victory-title"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 18 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              transition={{ type: 'spring', stiffness: 320, damping: 26 }}
              className="relative w-full max-w-lg rounded-2xl border border-indigo-500/40 bg-[#0D1428] p-5 sm:p-7 shadow-2xl shadow-indigo-950/60 my-auto"
            >
              {/* Animated Celebration Header */}
              <div className="flex items-start justify-between gap-3 mb-4">
                <div className="flex items-center gap-3 min-w-0">
                  <motion.div
                    initial={{ scale: 0, rotate: -20 }}
                    animate={{ scale: 1, rotate: 0 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 18, delay: 0.08 }}
                    className="w-11 h-11 rounded-xl bg-gradient-to-br from-emerald-500 via-blue-500 to-indigo-600 flex items-center justify-center text-white shadow-lg shadow-indigo-950/60 shrink-0"
                  >
                    <Trophy className="w-5 h-5" />
                  </motion.div>
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-emerald-400">
                      {completionResult.practiceMode
                        ? 'Practice Mode'
                        : completionResult.isReplay
                        ? 'Replay Verified'
                        : completionResult.perfectRunVerified
                        ? 'Perfect Clear'
                        : 'Challenge Solved'}
                    </div>
                    <h2
                      id="victory-title"
                      className="font-display text-lg sm:text-xl font-bold text-white truncate"
                    >
                      {level.title} Complete
                    </h2>
                  </div>
                </div>

                <motion.span
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.18 }}
                  className="font-mono text-xs sm:text-sm font-semibold text-blue-300 tabular-nums shrink-0 pt-0.5"
                >
                  {completionResult.xpGained > 0
                    ? `+${completionResult.xpGained} XP`
                    : completionResult.practiceMode
                    ? '0 XP (Practice)'
                    : '0 XP (Replay)'}
                </motion.span>
              </div>

              {/* Staggered Star Rating + KPI Strip */}
              <div className="grid grid-cols-3 gap-2.5 sm:gap-3 rounded-xl border border-slate-800/90 bg-[#080E1E] p-3.5 mb-4">
                <div>
                  <div className="text-[11px] text-slate-400 mb-1">Score</div>
                  <div className="font-mono text-base sm:text-lg font-bold text-white tabular-nums">
                    {completionResult.score ?? 100}/100
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400 mb-1">Stars</div>
                  <div
                    className="flex items-center gap-1 pt-0.5"
                    aria-label={`${completionResult.stars} of 3 stars`}
                  >
                    {[1, 2, 3].map((idx) => {
                      const earned = idx <= completionResult.stars;
                      return (
                        <motion.span
                          key={idx}
                          initial={{ scale: 0.3, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          transition={{
                            type: 'spring',
                            stiffness: 480,
                            damping: 16,
                            delay: 0.14 + idx * 0.1,
                          }}
                        >
                          <Star
                            className={`w-5 h-5 ${
                              earned
                                ? 'fill-amber-400 text-amber-400 drop-shadow-[0_0_6px_rgba(251,191,36,0.45)]'
                                : 'text-slate-700'
                            }`}
                          />
                        </motion.span>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400 mb-1">Time</div>
                  <div className="font-mono text-base sm:text-lg font-bold text-indigo-300 tabular-nums">
                    {formatTime(completionResult.elapsedSec ?? elapsedSec)}
                  </div>
                </div>
              </div>

              {/* Detailed Reward Summary */}
              <div className="mb-4 rounded-xl border border-slate-800/90 bg-[#080D1B] p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between text-slate-300">
                  <span className="text-slate-400">
                    {completionResult.isReplay
                      ? levelXpDelta > 0
                        ? 'Star Upgrade Bonus XP'
                        : 'Level Reward (Already Cleared)'
                      : 'Level Completion XP'}
                  </span>
                  <span className="font-mono font-semibold text-white tabular-nums">
                    +{levelXpDelta} XP
                  </span>
                </div>

                {missionBonusXp > 0 && (
                  <div className="flex items-center justify-between text-emerald-300">
                    <span className="inline-flex items-center gap-1.5">
                      <Target className="w-3.5 h-3.5" />
                      Daily Mission Bonus
                    </span>
                    <span className="font-mono font-semibold tabular-nums">
                      +{missionBonusXp} XP
                    </span>
                  </div>
                )}

                {badgeBonusXp > 0 && (
                  <div className="flex items-center justify-between text-indigo-300">
                    <span className="inline-flex items-center gap-1.5">
                      <Award className="w-3.5 h-3.5" />
                      Achievement Badge Bonus
                    </span>
                    <span className="font-mono font-semibold tabular-nums">
                      +{badgeBonusXp} XP
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between border-t border-slate-800/80 pt-2 text-slate-400 tabular-nums">
                  <span>
                    Mistakes: <strong className="text-slate-200">{completionResult.mistakes ?? 0}</strong>
                    {' · '}
                    Hints: <strong className="text-slate-200">{completionResult.hintUsed ? 'Yes' : 'None'}</strong>
                  </span>
                  <span className="font-mono font-semibold text-blue-300">
                    Total: +{completionResult.xpGained} XP
                  </span>
                </div>
              </div>

              {completionResult.practiceMode && (
                <p className="text-xs text-amber-200/90 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2 mb-3.5">
                  Online rewards unavailable - practice mode, XP will not be saved.
                </p>
              )}

              {!completionResult.practiceMode && completionResult.isReplay && completionResult.xpGained === 0 && (
                <p className="text-xs text-slate-400 mb-3.5">
                  Practice replay complete — duplicate XP is prevented on previously cleared levels.
                </p>
              )}

              {!isAuthenticated && (
                <p className="text-xs text-amber-200/90 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2 mb-3.5">
                  Local Guest Session: Rewards are stored in this browser only. Sign in to earn server-verified XP and leaderboard standing.
                </p>
              )}

              {completionResult.outputPreview && (
                <div className="mb-3.5 rounded-xl border border-slate-800 bg-[#070B16] p-3">
                  <div className="text-[11px] text-slate-400 mb-1">Verified Output</div>
                  <pre className="font-mono text-xs sm:text-sm text-emerald-400 whitespace-pre-wrap break-words">
                    {completionResult.outputPreview}
                  </pre>
                </div>
              )}

              {completionResult.completedMissions &&
                completionResult.completedMissions.length > 0 && (
                  <div className="mb-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">
                    <div className="text-xs font-medium text-emerald-300 mb-1">
                      Daily Mission Completed
                    </div>
                    <ul className="space-y-1">
                      {completionResult.completedMissions.map((mission) => (
                        <li
                          key={mission.id}
                          className="flex items-center justify-between gap-3 text-xs text-slate-200"
                        >
                          <span className="truncate">{mission.title}</span>
                          <span className="font-mono font-semibold text-emerald-300 tabular-nums shrink-0">
                            +{mission.xpBonus} XP
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

              {completionResult.unlockedBadges &&
                completionResult.unlockedBadges.length > 0 && (
                  <div className="mb-3.5 rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-3">
                    <div className="text-xs font-medium text-indigo-300 mb-1">
                      Badge Unlocked
                    </div>
                    <ul className="space-y-1">
                      {completionResult.unlockedBadges.map((badge) => (
                        <li
                          key={badge.id}
                          className="flex items-center justify-between gap-3 text-xs text-slate-200"
                        >
                          <span className="truncate">{badge.title}</span>
                          <span className="font-mono font-semibold text-indigo-300 tabular-nums shrink-0">
                            +{badge.xpBonus} XP
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

              <p className="text-xs sm:text-sm leading-relaxed text-slate-300 mb-4">
                {completionResult.explanation}
              </p>

              {/* Post-Solve AI Coding Tutor Takeaway */}
              {postSolveTutor && postSolveTutor.status !== 'idle' && (
                <div className="mb-5 rounded-xl border border-indigo-500/35 bg-[#080E1E] p-3.5 sm:p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-300">
                      <Bot className="w-4 h-4 text-indigo-400 shrink-0" />
                      AI Tutor Takeaway
                    </span>
                    {onOpenTutor && (
                      <button
                        type="button"
                        onClick={() => {
                          soundFX.playClick();
                          onOpenTutor();
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-300 hover:text-white transition-colors"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        Ask Follow-up
                      </button>
                    )}
                  </div>

                  {postSolveTutor.status === 'loading' && (
                    <div className="flex items-center gap-2 text-xs text-slate-400">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400 shrink-0" />
                      <span>Preparing a short beginner-friendly recap...</span>
                    </div>
                  )}

                  {postSolveTutor.status === 'ready' && postSolveTutor.text && (
                    <div className="text-slate-200">
                      <TutorMessageContent text={postSolveTutor.text} />
                    </div>
                  )}

                  {postSolveTutor.status === 'error' && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-rose-200/90">
                      <span>{postSolveTutor.error}</span>
                      {onRetryPostSolveTutor && (
                        <button
                          type="button"
                          onClick={onRetryPostSolveTutor}
                          className="inline-flex items-center gap-1 rounded-md border border-rose-400/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-500/25"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Retry
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    soundFX.playClick();
                    onBackToGames();
                  }}
                  className="text-xs font-medium text-slate-400 hover:text-white transition-colors whitespace-nowrap py-2 sm:py-0 text-center sm:text-left"
                >
                  ← Back to Games
                </button>

                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      soundFX.playClick();
                      onBackToLevels();
                    }}
                    className="px-4 py-2.5 min-h-[44px] text-sm font-medium text-slate-300 hover:text-white rounded-lg border border-slate-700/80 hover:border-slate-600 transition-colors whitespace-nowrap"
                  >
                    All Levels
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundFX.playClick();
                      onTriggerReset();
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] text-sm font-medium text-slate-200 bg-[#151F3B] hover:bg-[#1C284B] rounded-lg transition-colors whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Retry Level
                  </button>
                  {hasNextLevel && (
                    <button
                      type="button"
                      onClick={() => {
                        soundFX.playClick();
                        onNextLevel();
                      }}
                      className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] text-sm font-semibold text-white rounded-lg bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 transition-all whitespace-nowrap"
                    >
                      Next Level
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
