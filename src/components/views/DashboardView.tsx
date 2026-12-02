import { useState } from 'react';
import { motion } from 'motion/react';
import { User, sendEmailVerification } from 'firebase/auth';
import {
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Edit3,
  Flame,
  Loader2,
  LogOut,
  Mail,
  Play,
  RotateCcw,
  Star,
  Target,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  Difficulty,
  GameId,
  GameMeta,
  LevelConfig,
  PlayerProgress,
} from '../../types/game';
import { ACHIEVEMENTS, getPlayerRank } from '../../data/achievementsData';
import { getAllLevelsCount } from '../../data/gamesData';
import {
  getMissionDefinition,
  getTodayUtcDateKey,
  normalizeDailyMissionsState,
} from '../../data/dailyMissionsData';
import { isLevelUnlocked } from '../../hooks/usePlayerProgress';
import { soundFX } from '../../utils/sound';
import { useUtcResetCountdown } from '../../utils/utcCountdown';

interface DashboardViewProps {
  user: User;
  games: GameMeta[];
  progress: PlayerProgress;
  progressLoading: boolean;
  soundEnabled?: boolean;
  onToggleSound?: () => void;
  onUpdateName: (name: string) => Promise<void>;
  onResetProgress: () => Promise<void>;
  onLogout: () => Promise<void>;
  onSelectGame: (gameId: GameMeta['id']) => void;
  onPlayLevel: (gameId: GameMeta['id'], level: LevelConfig) => void;
  onPlayMission: (recommendedGameId?: GameId) => void;
  onOpenAchievements?: () => void;
}

type DashboardTab = 'all' | 'modes' | 'missions' | 'activity';

const TIERS: Difficulty[] = ['Beginner', 'Easy', 'Intermediate', 'Advanced'];

export function DashboardView({
  user,
  games,
  progress,
  progressLoading,
  soundEnabled,
  onToggleSound,
  onUpdateName,
  onResetProgress,
  onLogout,
  onSelectGame,
  onPlayLevel,
  onPlayMission,
  onOpenAchievements,
}: DashboardViewProps) {
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(progress.playerName);
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);
  const [verificationError, setVerificationError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<DashboardTab>('all');
  const [expandedGameId, setExpandedGameId] = useState<GameId | null>(null);
  const [activityFilter, setActivityFilter] = useState<'all' | GameId>('all');
  const utcCountdown = useUtcResetCountdown();

  if (progressLoading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 flex flex-col items-center justify-center text-center">
        <Loader2 className="w-8 h-8 text-indigo-400 animate-spin mb-3" />
        <p className="text-sm text-slate-300">Loading your saved player profile...</p>
      </div>
    );
  }

  const rank = getPlayerRank(progress.totalXp);
  const rankSpan = Math.max(1, rank.nextXp - rank.minXp);
  const rankPct = Math.min(
    100,
    Math.round(((progress.totalXp - rank.minXp) / rankSpan) * 100)
  );

  const totalLevels = getAllLevelsCount();
  const solvedCount = Object.keys(progress.completedLevels).length;
  const totalStars = Object.values(progress.completedLevels).reduce(
    (s, r) => s + r.stars,
    0
  );
  const maxStars = totalLevels * 3;
  const effectiveSound = soundEnabled ?? progress.soundEnabled;

  const nextUnsolved = (() => {
    for (const g of games) {
      for (const l of g.levels) {
        const unlocked = isLevelUnlocked(
          g.levels,
          l.levelNumber,
          progress.completedLevels
        );
        if (unlocked && !progress.completedLevels[l.id]) {
          return { game: g, level: l };
        }
      }
    }
    return { game: games[0], level: games[0].levels[0] };
  })();

  const dailyMissions = normalizeDailyMissionsState(
    progress.dailyMissions,
    getTodayUtcDateKey(),
    user.uid
  );
  const resolvedMissions = dailyMissions.items
    .map((item) => {
      const def = getMissionDefinition(item.id);
      return def ? { item, def } : null;
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  const completedMissionsCount = resolvedMissions.filter(
    (m) => m.item.completed
  ).length;
  const earnedDailyXp = resolvedMissions.reduce(
    (sum, m) => sum + (m.item.completed ? m.def.xpBonus : 0),
    0
  );
  const totalDailyXpAvailable = resolvedMissions.reduce(
    (sum, m) => sum + m.def.xpBonus,
    0
  );

  const filteredActivity =
    activityFilter === 'all'
      ? progress.recentActivity
      : progress.recentActivity.filter((a) => a.gameId === activityFilter);

  const unlockedSet = new Set(progress.unlockedAchievements);
  const nextMilestones = ACHIEVEMENTS.filter((a) => !unlockedSet.has(a.id))
    .sort((a, b) => b.progressRatio(progress) - a.progressRatio(progress))
    .slice(0, 2);

  const handleSaveName = async () => {
    const trimmed = draftName.trim();
    if (trimmed.length < 2) {
      setNameError('Name must be at least 2 characters long.');
      return;
    }
    setNameError(null);
    setSavingName(true);
    try {
      await onUpdateName(trimmed);
      soundFX.playClick();
      setEditingName(false);
    } catch (err) {
      let friendly = 'Could not update name. Please try again.';
      if (err instanceof Error) {
        try {
          const parsed = JSON.parse(err.message) as { error?: string };
          friendly = parsed?.error
            ? `Could not save display name (${parsed.error}).`
            : err.message;
        } catch {
          friendly = err.message;
        }
      }
      setNameError(friendly);
    } finally {
      setSavingName(false);
    }
  };

  const handleLogoutClick = async () => {
    setLoggingOut(true);
    try {
      soundFX.playClick();
      await onLogout();
    } finally {
      setLoggingOut(false);
    }
  };

  const handleSendVerification = async () => {
    setVerificationError(null);
    try {
      await sendEmailVerification(user);
      setVerificationSent(true);
      soundFX.playSuccess();
    } catch {
      setVerificationError(
        'Could not send verification email right now. Please wait a moment and try again.'
      );
    }
  };

  const showMissions = activeTab === 'all' || activeTab === 'missions';
  const showModes = activeTab === 'all' || activeTab === 'modes';
  const showActivity = activeTab === 'all' || activeTab === 'activity';

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-8">
      {/* Player Profile & Rank Card */}
      <section className="relative overflow-hidden rounded-3xl border border-white/[0.09] bg-gradient-to-br from-[#0C142E] via-[#091022] to-[#131234] p-6 sm:p-8 shadow-xl shadow-indigo-950/25">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 cq-grid-pattern opacity-45"
        />

        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-indigo-300 font-medium">
              <span>
                Rank Level {rank.level} · {rank.title}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-amber-300 tabular-nums">
                <Flame className="w-3.5 h-3.5 text-amber-400" />
                {progress.streakDays}d Streak
              </span>
            </div>

            {editingName ? (
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={draftName}
                    maxLength={40}
                    onChange={(e) => {
                      setDraftName(e.target.value);
                      setNameError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSaveName();
                      if (e.key === 'Escape') {
                        setNameError(null);
                        setDraftName(progress.playerName);
                        setEditingName(false);
                      }
                    }}
                    aria-label="Player name"
                    className="rounded-xl border border-indigo-500 bg-[#070B16] px-3.5 py-1.5 font-display text-xl font-bold text-white focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={savingName}
                    onClick={handleSaveName}
                    className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                  >
                    <Check className="w-4 h-4" />
                    {savingName ? 'Saving...' : 'Save'}
                  </button>
                  <button
                    type="button"
                    disabled={savingName}
                    onClick={() => {
                      setNameError(null);
                      setDraftName(progress.playerName);
                      setEditingName(false);
                    }}
                    className="rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-300 hover:text-white"
                  >
                    Cancel
                  </button>
                </div>
                {nameError && <p className="text-xs text-rose-400">{nameError}</p>}
              </div>
            ) : (
              <div className="flex items-center gap-3">
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
                  {progress.playerName}
                </h1>
                <button
                  type="button"
                  onClick={() => {
                    setNameError(null);
                    setDraftName(progress.playerName);
                    setEditingName(true);
                  }}
                  aria-label="Edit player name"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors"
                >
                  <Edit3 className="w-4 h-4" />
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span>{user.email}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {rank.nextXp - progress.totalXp > 0
                  ? `${(rank.nextXp - progress.totalXp).toLocaleString()} XP until next rank tier`
                  : 'Maximum rank tier reached'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                onPlayLevel(nextUnsolved.game.id, nextUnsolved.level);
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-950/50 transition-all duration-150 hover:-translate-y-0.5 whitespace-nowrap"
            >
              Continue: {nextUnsolved.level.title}
              <ArrowRight className="w-4 h-4" />
            </button>

            {onToggleSound && (
              <button
                type="button"
                onClick={() => {
                  onToggleSound();
                }}
                aria-label={effectiveSound ? 'Mute sound effects' : 'Enable sound effects'}
                className="inline-flex items-center gap-2 rounded-xl border border-white/[0.1] bg-[#0B1224] hover:border-indigo-400/50 hover:text-white px-3.5 py-3 text-xs sm:text-sm font-medium text-slate-300 transition-colors whitespace-nowrap"
              >
                {effectiveSound ? (
                  <>
                    <Volume2 className="w-4 h-4 text-indigo-400" />
                    Sound On
                  </>
                ) : (
                  <>
                    <VolumeX className="w-4 h-4 text-slate-500" />
                    Sound Muted
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              disabled={loggingOut}
              onClick={handleLogoutClick}
              className="inline-flex items-center gap-2 rounded-xl border border-white/[0.1] bg-[#0B1224] hover:border-slate-500 hover:text-white px-4 py-3 text-sm font-medium text-slate-300 transition-colors whitespace-nowrap"
            >
              <LogOut className="w-4 h-4" />
              {loggingOut ? 'Signing Out...' : 'Log Out'}
            </button>
          </div>
        </div>

        {/* XP Bar */}
        <div className="relative mt-6">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-2 tabular-nums">
            <span>{progress.totalXp.toLocaleString()} Total XP</span>
            <span>
              Tier Goal: {rank.nextXp.toLocaleString()} XP ({rankPct}%)
            </span>
          </div>
          <div className="h-2.5 rounded-full bg-slate-800/90 overflow-hidden">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${rankPct}%` }}
              transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
              className="h-full rounded-full bg-gradient-to-r from-blue-500 via-indigo-500 to-purple-500"
            />
          </div>
        </div>

        {/* Cloud Sync & Optional Verification Notice */}
        <div className="relative mt-5 pt-5 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
          <span>Synced to your private Firestore profile across all devices.</span>

          {!user.emailVerified && (
            <div className="text-right">
              {verificationSent ? (
                <span className="text-emerald-400">
                  Verification link sent to {user.email}.
                </span>
              ) : (
                <button
                  type="button"
                  onClick={handleSendVerification}
                  className="inline-flex items-center gap-1.5 text-indigo-300 hover:text-white transition-colors"
                >
                  <Mail className="w-3.5 h-3.5" />
                  Verify email address
                </button>
              )}
              {verificationError && (
                <p className="text-rose-400 mt-1">{verificationError}</p>
              )}
            </div>
          )}
        </div>
      </section>

      {/* 4-Column KPI Row */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] p-5 hover:border-blue-500/40 transition-colors">
          <div className="text-xs text-slate-400 mb-1">Challenges Cleared</div>
          <div className="font-display text-2xl font-bold text-white tabular-nums">
            {solvedCount} / {totalLevels}
          </div>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] p-5 hover:border-amber-500/40 transition-colors">
          <div className="text-xs text-slate-400 mb-1">Stars Earned</div>
          <div className="font-display text-2xl font-bold text-white tabular-nums flex items-center gap-2">
            {totalStars} / {maxStars}
            <Star className="w-5 h-5 fill-amber-400 text-amber-400" />
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            soundFX.playClick();
            onOpenAchievements?.();
          }}
          className="text-left rounded-2xl border border-white/[0.08] bg-[#0B1224] p-5 hover:border-indigo-400/50 transition-colors"
        >
          <div className="text-xs text-slate-400 mb-1">Badges Unlocked</div>
          <div className="font-display text-2xl font-bold text-white tabular-nums flex items-center justify-between gap-2">
            <span>
              {progress.unlockedAchievements.length} / {ACHIEVEMENTS.length}
            </span>
            <Award className="w-5 h-5 text-indigo-400" />
          </div>
        </button>
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] p-5 hover:border-emerald-500/40 transition-colors">
          <div className="text-xs text-slate-400 mb-1">3-Star Perfect Runs</div>
          <div className="font-display text-2xl font-bold text-white tabular-nums">
            {progress.perfectRuns}
          </div>
        </div>
      </section>

      {/* Interactive Workspace Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div
          role="tablist"
          aria-label="Dashboard focus view"
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl border border-white/[0.08] bg-[#0B1224]"
        >
          {(
            [
              { id: 'all', label: 'All Overview' },
              { id: 'missions', label: 'Daily Missions' },
              { id: 'modes', label: 'Game Modes' },
              { id: 'activity', label: 'Activity & Badges' },
            ] as const
          ).map((tab) => {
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
                className={`relative px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="dashboard-section-tab"
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute inset-0 rounded-lg bg-gradient-to-r from-indigo-600 to-blue-600"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>

        <span className="text-xs text-slate-400 tabular-nums">
          {completedMissionsCount}/3 Daily Missions done · UTC Reset {utcCountdown.formatted}
        </span>
      </div>

      {/* Daily Missions Section */}
      {showMissions && (
        <section aria-labelledby="daily-missions-heading" className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <div className="flex items-center gap-2">
              <Target className="w-5 h-5 text-indigo-400" />
              <h2
                id="daily-missions-heading"
                className="font-display text-xl font-semibold text-white"
              >
                Daily Missions
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400 tabular-nums">
              <span>
                {completedMissionsCount}/{resolvedMissions.length} Completed
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-indigo-300">
                +{earnedDailyXp}/{totalDailyXpAvailable} Bonus XP
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-mono text-slate-300">
                <Clock className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                Resets in {utcCountdown.formatted} UTC
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {resolvedMissions.map(({ item, def }) => {
              const pct = Math.min(
                100,
                Math.round((item.progress / Math.max(1, item.target)) * 100)
              );
              const targetGameTitle = def.recommendedGameId
                ? games.find((g) => g.id === def.recommendedGameId)?.title
                : undefined;

              return (
                <motion.div
                  key={item.id}
                  whileHover={{ y: -2 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 transition-colors ${
                    item.completed
                      ? 'border-emerald-500/40 bg-[#0D182D]'
                      : 'border-white/[0.08] bg-[#0B1224] hover:border-indigo-400/45'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-indigo-300 font-mono tabular-nums">
                        {def.category} · +{def.xpBonus} XP
                      </span>
                      {item.completed ? (
                        <span className="inline-flex items-center gap-1 font-medium text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Completed
                        </span>
                      ) : (
                        <span className="font-mono text-slate-400 tabular-nums">
                          {item.progress} / {item.target}
                        </span>
                      )}
                    </div>

                    <h3 className="font-display text-base font-semibold text-white">
                      {def.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                      {def.description}
                    </p>
                  </div>

                  <div className="space-y-3">
                    <div className="h-1.5 rounded-full bg-slate-800/90 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          item.completed
                            ? 'bg-emerald-500'
                            : 'bg-gradient-to-r from-indigo-500 to-blue-500'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>

                    {item.completed ? (
                      <div className="text-xs font-medium text-emerald-300 tabular-nums">
                        +{def.xpBonus} Bonus XP earned
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          soundFX.playClick();
                          onPlayMission(def.recommendedGameId);
                        }}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
                      >
                        {targetGameTitle
                          ? `Play ${targetGameTitle}`
                          : 'Start Challenge'}
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </motion.div>
              );
            })}
          </div>
        </section>
      )}

      {/* Main Split: Interactive Game Mastery Explorer + Recent Solves & Next Badges */}
      {(showModes || showActivity) && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {showModes && (
            <section
              className={`${
                showActivity ? 'lg:col-span-7' : 'lg:col-span-12'
              } rounded-2xl border border-white/[0.08] bg-[#0B1224] p-6`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
                <div>
                  <h2 className="font-display text-xl font-semibold text-white">
                    Mastery by Game Mode
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Select any mode to inspect difficulty tiers and jump directly into your next level.
                  </p>
                </div>
              </div>

              <div className="space-y-4">
                {games.map((game) => {
                  const solved = game.levels.filter((l) =>
                    Boolean(progress.completedLevels[l.id])
                  ).length;
                  const pct = Math.round((solved / game.levels.length) * 100);
                  const stars = game.levels.reduce(
                    (s, l) => s + (progress.completedLevels[l.id]?.stars ?? 0),
                    0
                  );
                  const isExpanded = expandedGameId === game.id;
                  const nextGameLevel =
                    game.levels.find(
                      (l) =>
                        isLevelUnlocked(
                          game.levels,
                          l.levelNumber,
                          progress.completedLevels
                        ) && !progress.completedLevels[l.id]
                    ) ?? game.levels[0];

                  return (
                    <div
                      key={game.id}
                      className="pb-4 border-b border-white/[0.06] last:border-b-0 last:pb-0"
                    >
                      <div className="flex items-center justify-between gap-4 mb-2">
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => {
                              soundFX.playClick();
                              setExpandedGameId(isExpanded ? null : game.id);
                            }}
                            aria-expanded={isExpanded}
                            className="inline-flex items-center gap-2 font-display text-base font-semibold text-white hover:text-indigo-300 transition-colors text-left"
                          >
                            <span>{game.title}</span>
                            <ChevronDown
                              className={`w-4 h-4 text-slate-400 transition-transform duration-150 ${
                                isExpanded ? 'rotate-180 text-indigo-300' : ''
                              }`}
                            />
                          </button>
                          <div className="text-xs text-slate-400 tabular-nums">
                            {game.category} · {stars}/{game.levels.length * 3} Stars
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <span className="font-mono text-xs text-slate-300 tabular-nums">
                            {solved}/{game.levels.length} ({pct}%)
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              soundFX.playClick();
                              onPlayLevel(game.id, nextGameLevel);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] bg-[#101933] hover:border-indigo-400/50 hover:text-white px-2.5 py-1.5 text-xs font-medium text-indigo-200 transition-colors whitespace-nowrap"
                          >
                            <Play className="w-3 h-3" />
                            L{nextGameLevel.levelNumber}
                          </button>
                        </div>
                      </div>

                      <div className="h-2 rounded-full bg-slate-800/90 overflow-hidden">
                        <div
                          className={`h-full rounded-full bg-gradient-to-r ${game.accentGradient} transition-all duration-300`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>

                      {isExpanded && (
                        <div className="mt-3 pt-3 border-t border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-400 tabular-nums">
                            {TIERS.map((tier) => {
                              const tierLevels = game.levels.filter(
                                (l) => l.difficulty === tier
                              );
                              const tierSolved = tierLevels.filter((l) =>
                                Boolean(progress.completedLevels[l.id])
                              ).length;
                              return (
                                <span key={tier}>
                                  {tier}:{' '}
                                  <strong className="text-slate-200 font-mono">
                                    {tierSolved}/{tierLevels.length}
                                  </strong>
                                </span>
                              );
                            })}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              soundFX.playClick();
                              onSelectGame(game.id);
                            }}
                            className="text-xs font-semibold text-blue-300 hover:text-white transition-colors whitespace-nowrap self-start sm:self-auto"
                          >
                            Open All 20 Levels →
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {showActivity && (
            <section
              className={`${
                showModes ? 'lg:col-span-5' : 'lg:col-span-12'
              } rounded-2xl border border-white/[0.08] bg-[#0B1224] p-6 flex flex-col justify-between space-y-6`}
            >
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-xl font-semibold text-white">
                    Recent Solves
                  </h2>
                  <select
                    aria-label="Filter recent solves by game mode"
                    value={activityFilter}
                    onChange={(e) =>
                      setActivityFilter(e.target.value as 'all' | GameId)
                    }
                    className="rounded-lg border border-white/[0.1] bg-[#070B16] px-2.5 py-1.5 text-xs text-slate-200 focus:border-indigo-400 focus:outline-none"
                  >
                    <option value="all">All Modes</option>
                    {games.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.title}
                      </option>
                    ))}
                  </select>
                </div>

                {filteredActivity.length === 0 ? (
                  <p className="text-sm text-slate-400">
                    {progress.recentActivity.length === 0
                      ? 'No completed challenges recorded yet. Launch a level to start building your history.'
                      : 'No recent solves logged for this game mode yet.'}
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {filteredActivity.slice(0, 6).map((act) => {
                      const gameMeta = games.find((g) => g.id === act.gameId);
                      const gameTitle = gameMeta?.title ?? act.gameId;
                      return (
                        <li
                          key={act.id}
                          className="flex items-center justify-between gap-3 pb-3 border-b border-white/[0.06] last:border-b-0 last:pb-0"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-white truncate">
                              {act.levelTitle}
                            </div>
                            <div className="text-xs text-slate-400 tabular-nums">
                              {gameTitle} · {act.stars}/3 Stars
                            </div>
                          </div>
                          <span className="font-mono text-xs font-semibold text-indigo-300 tabular-nums shrink-0">
                            +{act.xpEarned} XP
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}

                {/* Closest Milestone Badges */}
                {nextMilestones.length > 0 && (
                  <div className="pt-4 border-t border-white/[0.07] space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-300">
                        Next Achievement Milestones
                      </span>
                      {onOpenAchievements && (
                        <button
                          type="button"
                          onClick={() => {
                            soundFX.playClick();
                            onOpenAchievements();
                          }}
                          className="text-xs font-medium text-blue-300 hover:text-white transition-colors"
                        >
                          View All →
                        </button>
                      )}
                    </div>
                    <div className="space-y-3">
                      {nextMilestones.map((ach) => {
                        const ratioPct = Math.round(
                          ach.progressRatio(progress) * 100
                        );
                        return (
                          <div key={ach.id} className="space-y-1">
                            <div className="flex items-center justify-between text-xs gap-2">
                              <span className="text-slate-200 font-medium truncate">
                                {ach.title}
                              </span>
                              <span className="font-mono text-slate-400 tabular-nums shrink-0">
                                {ach.progressLabel(progress)}
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-slate-800/90 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-blue-400 transition-all duration-300"
                                style={{ width: `${ratioPct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-5 border-t border-white/[0.08] space-y-2">
                {confirmReset ? (
                  <div className="flex flex-wrap items-center justify-between w-full gap-2">
                    <span className="text-xs text-rose-300">
                      Reset all cloud XP & stars?
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={resetting}
                        onClick={() => {
                          setResetError(null);
                          setConfirmReset(false);
                        }}
                        className="px-3 py-1.5 text-xs text-slate-300 hover:text-white rounded-lg border border-slate-700 disabled:opacity-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={resetting}
                        onClick={async () => {
                          setResetError(null);
                          setResetting(true);
                          try {
                            await onResetProgress();
                            setConfirmReset(false);
                            soundFX.playClick();
                          } catch (err) {
                            setResetError(
                              err instanceof Error
                                ? err.message
                                : 'Could not reset progress. Please try again.'
                            );
                          } finally {
                            setResetting(false);
                          }
                        }}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg disabled:opacity-50"
                      >
                        {resetting ? 'Resetting...' : 'Confirm Reset'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setResetError(null);
                      setConfirmReset(true);
                    }}
                    className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-rose-300 transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset Progress
                  </button>
                )}
                {resetError && (
                  <p className="text-xs text-rose-400">{resetError}</p>
                )}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
