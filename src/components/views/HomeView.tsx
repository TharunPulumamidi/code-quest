import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  CalendarDays,
  AlertTriangle,
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  Flame,
  History,
  Loader2,
  Play,
  RefreshCw,
  Sparkles,
  Star,
  Target,
  Trophy,
  Zap,
} from 'lucide-react';
import {
  DailyChallengeCompletionRecord,
  DailyChallengeConfig,
  DailyChallengeDifficulty,
  GameId,
  GameMeta,
  LeaderboardEntry,
  PlayerProgress,
  WeeklyLeaderboardEntry,
} from '../../types/game';
import { GameImage } from '../ui/GameImage';
import { getAllLevelsCount } from '../../data/gamesData';
import { ACHIEVEMENTS, getPlayerRank } from '../../data/achievementsData';
import { DAILY_CHALLENGE_XP_BY_DIFFICULTY } from '../../data/dailyChallengesData';
import {
  getMissionDateKeyForPlayer,
  getMissionDefinition,
  normalizeDailyMissionsState,
} from '../../data/dailyMissionsData';
import { isLevelUnlocked } from '../../hooks/usePlayerProgress';
import { rankAllTimeEntries, rankWeeklyEntries } from '../../utils/leaderboardRank';
import { soundFX } from '../../utils/sound';
import { useUtcResetCountdown } from '../../utils/utcCountdown';

interface HomeViewProps {
  games: GameMeta[];
  progress: PlayerProgress;
  isAuthenticated: boolean;
  userId?: string;
  leaderboardEntries: LeaderboardEntry[];
  leaderboardLoading: boolean;
  leaderboardError: string | null;
  onRetryLeaderboard: () => void;
  weeklyWeekKey: string;
  weeklyEntries: WeeklyLeaderboardEntry[];
  weeklyLoading: boolean;
  weeklyError: string | null;
  onRetryWeeklyLeaderboard: () => void;
  dailyChallengeTodayDateKey: string;
  dailyChallenge: DailyChallengeConfig;
  dailyChallengeCompletion: DailyChallengeCompletionRecord | null;
  onStartPlaying: () => void;
  onExploreLibrary: () => void;
  onSelectGame: (gameId: GameId) => void;
  onStartDailyCodingChallenge: () => void;
  onOpenDailyHistory: () => void;
  onPlayDailyChallenge: (recommendedGameId?: GameId) => void;
  onOpenDashboard: () => void;
  onOpenLeaderboard: () => void;
  onOpenAuth: () => void;
}

const DAILY_DIFFICULTY_STYLES: Record<DailyChallengeDifficulty, string> = {
  Easy: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  Medium: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  Hard: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
};

export function HomeView({
  games,
  progress,
  isAuthenticated,
  userId,
  leaderboardEntries,
  leaderboardLoading,
  leaderboardError,
  onRetryLeaderboard,
  weeklyWeekKey,
  weeklyEntries,
  weeklyLoading,
  weeklyError,
  onRetryWeeklyLeaderboard,
  dailyChallengeTodayDateKey,
  dailyChallenge,
  dailyChallengeCompletion,
  onStartPlaying,
  onExploreLibrary,
  onSelectGame,
  onStartDailyCodingChallenge,
  onOpenDailyHistory,
  onPlayDailyChallenge,
  onOpenDashboard,
  onOpenLeaderboard,
  onOpenAuth,
}: HomeViewProps) {
  const utcCountdown = useUtcResetCountdown();
  const [previewBoard, setPreviewBoard] = useState<'overall' | 'weekly'>('overall');

  const totalLevels = getAllLevelsCount();
  const maxStars = totalLevels * 3;
  const solvedCount = Object.keys(progress.completedLevels).length;
  const solvedPct = Math.round((solvedCount / Math.max(1, totalLevels)) * 100);
  const rank = getPlayerRank(progress.totalXp);
  const rankSpan = Math.max(1, rank.nextXp - rank.minXp);
  const rankPct = Math.min(
    100,
    Math.round(((progress.totalXp - rank.minXp) / rankSpan) * 100)
  );

  const todayKey = getMissionDateKeyForPlayer(isAuthenticated);
  const dailyMissions = normalizeDailyMissionsState(
    progress.dailyMissions,
    todayKey,
    userId ?? 'guest'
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
  const spotlightMission =
    resolvedMissions.find((m) => !m.item.completed) ?? resolvedMissions[0];
  const totalDailyBonusPool = resolvedMissions.reduce(
    (sum, m) => sum + m.def.xpBonus,
    0
  );

  // Pick a deterministic featured C level for today's hero spotlight card
  const featuredChallenge = useMemo(() => {
    const daySeed = Number(todayKey.replace(/-/g, '')) || 1;
    const game = games[daySeed % games.length] ?? games[0];
    const level =
      game.levels[daySeed % Math.min(8, game.levels.length)] ?? game.levels[0];
    return { game, level };
  }, [games, todayKey]);

  const topAllTimeStandings = useMemo(
    () => rankAllTimeEntries(leaderboardEntries, userId).slice(0, 5),
    [leaderboardEntries, userId]
  );

  const topWeeklyStandings = useMemo(
    () => rankWeeklyEntries(weeklyEntries, userId).slice(0, 5),
    [weeklyEntries, userId]
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 space-y-12 sm:space-y-14">
      {/* 1. Hero Section */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="relative overflow-hidden rounded-3xl border border-white/[0.09] bg-gradient-to-br from-[#0B142E] via-[#080E20] to-[#121133] p-6 sm:p-9 lg:p-11 shadow-2xl shadow-indigo-950/30"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 cq-grid-pattern opacity-60"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-20 h-72 w-72 rounded-full bg-indigo-600/20 blur-3xl"
        />

        <div className="relative grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          <div className="lg:col-span-7 flex flex-col justify-center">
            <p className="text-xs sm:text-sm font-medium text-blue-300/95 mb-3">
              Interactive C Coding Arena · {games.length} Modes · {totalLevels} Levels
            </p>

            <h1 className="font-display text-3xl sm:text-5xl lg:text-[3.35rem] font-bold tracking-tight text-white leading-[1.07] text-balance mb-4">
              Your Coding Adventure{' '}
              <span className="bg-gradient-to-r from-blue-300 via-indigo-200 to-purple-300 bg-clip-text text-transparent">
                Starts Here
              </span>
            </h1>

            <p className="text-sm sm:text-lg text-slate-300 leading-relaxed max-w-2xl mb-7">
              Debug broken C source files, trace pointer execution, assemble control flow, and conquer algorithmic grids while earning XP and badges.
            </p>

            <div className="flex flex-wrap items-center gap-3.5 mb-8">
              <button
                type="button"
                onClick={() => {
                  soundFX.playClick();
                  onStartPlaying();
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 px-6 py-3.5 text-sm sm:text-base font-semibold text-white shadow-lg shadow-indigo-950/60 transition-all duration-150 hover:-translate-y-0.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
              >
                {solvedCount > 0 ? 'Continue Playing' : 'Start Playing'}
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  soundFX.playClick();
                  onExploreLibrary();
                }}
                className="px-5 py-3.5 text-sm sm:text-base font-medium text-slate-200 hover:text-white rounded-xl border border-white/[0.12] bg-[#0B1224]/80 hover:border-blue-400/50 hover:bg-[#111B36] transition-all duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
              >
                Explore Games
              </button>
            </div>

            {/* Real Curriculum Capacity Row */}
            <div className="pt-6 border-t border-white/[0.08] grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs sm:text-sm tabular-nums">
              <div>
                <div className="font-display text-lg sm:text-xl font-bold text-white">
                  {games.length}
                </div>
                <div className="text-slate-400 text-xs">Game Modes</div>
              </div>
              <div>
                <div className="font-display text-lg sm:text-xl font-bold text-white">
                  {totalLevels}
                </div>
                <div className="text-slate-400 text-xs">C Challenges</div>
              </div>
              <div>
                <div className="font-display text-lg sm:text-xl font-bold text-white">
                  {maxStars}
                </div>
                <div className="text-slate-400 text-xs">Earnable Stars</div>
              </div>
              <div>
                <div className="font-display text-lg sm:text-xl font-bold text-white">
                  {ACHIEVEMENTS.length}
                </div>
                <div className="text-slate-400 text-xs">Skill Badges</div>
              </div>
            </div>
          </div>

          {/* Interactive Spotlight Card */}
          <div className="lg:col-span-5">
            <div className="group relative rounded-2xl overflow-hidden border border-blue-400/25 bg-[#070B16]/95 shadow-2xl shadow-indigo-950/50 hover:border-blue-400/45 transition-colors duration-200">
              <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#060A15]">
                <GameImage
                  src="/src/assets/images/hero_coding_console_1795166217439.jpg"
                  alt="CODEQUEST C programming terminal and algorithm flowchart workstation"
                  fallbackTitle="CODEQUEST Terminal"
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-[#070B16] via-[#070B16]/25 to-transparent"
                />
              </div>

              <div className="p-5 space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                  <span>
                    Today&apos;s Spotlight · {featuredChallenge.game.title}
                  </span>
                  <span className="font-mono font-semibold text-indigo-300 tabular-nums shrink-0">
                    +{featuredChallenge.level.xpReward} Base XP
                  </span>
                </div>

                <div>
                  <h2 className="font-display text-lg font-semibold text-white truncate">
                    {featuredChallenge.level.title}
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5 truncate">
                    {featuredChallenge.level.difficulty} · {featuredChallenge.level.topic}
                  </p>
                </div>

                <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-3">
                  <span className="font-mono text-xs text-slate-400 tabular-nums">
                    Level {featuredChallenge.level.levelNumber} of {featuredChallenge.game.levels.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      soundFX.playClick();
                      onSelectGame(featuredChallenge.game.id);
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
                  >
                    Open {featuredChallenge.game.title}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </motion.section>

      {/* 2. Five Playable Game Cards */}
      <section aria-labelledby="home-games-heading">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
          <div>
            <h2
              id="home-games-heading"
              className="font-display text-2xl sm:text-3xl font-bold text-white"
            >
              Choose Your Coding Mode
            </h2>
            <p className="text-sm text-slate-400 mt-1">
              Five interactive C programming arenas scaling from Beginner to Advanced.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              soundFX.playClick();
              onExploreLibrary();
            }}
            className="text-sm font-medium text-blue-400 hover:text-blue-300 transition-colors whitespace-nowrap shrink-0"
          >
            Explore All Games →
          </button>
        </div>

        {/* Balanced 2 + 3 Bento Grid on Desktop */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-5">
          {games.map((game, index) => {
            const gameSolved = game.levels.filter((l) =>
              Boolean(progress.completedLevels[l.id])
            ).length;
            const gamePct = Math.round(
              (gameSolved / Math.max(1, game.levels.length)) * 100
            );
            const totalStars = game.levels.reduce(
              (acc, l) => acc + (progress.completedLevels[l.id]?.stars ?? 0),
              0
            );
            const gameMaxStars = game.levels.length * 3;
            const nextLevel =
              game.levels.find(
                (l) =>
                  isLevelUnlocked(
                    game.levels,
                    l.levelNumber,
                    progress.completedLevels
                  ) && !progress.completedLevels[l.id]
              ) ?? null;
            const colSpanClass = index < 2 ? 'lg:col-span-3' : 'lg:col-span-2';

            return (
              <motion.article
                key={game.id}
                whileHover={{ y: -3 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className={`${colSpanClass} group flex flex-col rounded-2xl border border-white/[0.08] bg-[#0B1224] overflow-hidden hover:border-indigo-400/50 hover:shadow-xl hover:shadow-indigo-950/35 transition-all duration-200`}
              >
                <div className="relative h-44 sm:h-48 overflow-hidden bg-[#070B16]">
                  <GameImage
                    src={game.imagePath}
                    alt={`${game.title} coding puzzle illustration`}
                    fallbackTitle={game.title}
                    className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-300"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-[#0B1224] via-[#0B1224]/30 to-transparent"
                  />
                  <div className="absolute bottom-3 left-5 right-5 flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-blue-200/95">
                      {game.category}
                    </span>
                    <span className="font-mono text-slate-200/90 tabular-nums">
                      {nextLevel
                        ? `Next: Level ${nextLevel.levelNumber}`
                        : 'All 20 Cleared'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-1 flex-col p-5 sm:p-6">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-400 mb-2">
                    <span>Beginner – Advanced</span>
                    <span className="inline-flex items-center gap-1 tabular-nums text-amber-300 font-medium">
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                      {totalStars}/{gameMaxStars} Stars
                    </span>
                  </div>

                  <h3 className="font-display text-xl font-semibold text-white mb-1.5 group-hover:text-blue-200 transition-colors">
                    {game.title}
                  </h3>
                  <p className="text-sm text-slate-300 leading-relaxed flex-1 mb-5">
                    {game.description}
                  </p>

                  {/* Real Mastery Progress Bar */}
                  <div className="mb-4 space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-slate-400 tabular-nums">
                      <span>Mode Mastery</span>
                      <span className="font-mono text-slate-300">
                        {gameSolved}/{game.levels.length} ({gamePct}%)
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-800/90 overflow-hidden">
                      <div
                        className={`h-full rounded-full bg-gradient-to-r ${game.accentGradient} transition-all duration-300`}
                        style={{ width: `${gamePct}%` }}
                      />
                    </div>
                  </div>

                  <div className="pt-3.5 border-t border-white/[0.06] flex items-center justify-between gap-3">
                    <span className="text-xs text-slate-400 truncate">
                      {game.subtitle}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        soundFX.playClick();
                        onSelectGame(game.id);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 px-4 py-2 text-xs font-semibold text-white transition-all duration-150 whitespace-nowrap shrink-0 shadow-sm shadow-indigo-950/60"
                    >
                      <Play className="w-3.5 h-3.5" />
                      {gameSolved === game.levels.length
                        ? 'Replay'
                        : gameSolved > 0
                        ? 'Continue'
                        : 'Play Now'}
                    </button>
                  </div>
                </div>
              </motion.article>
            );
          })}
        </div>
      </section>

      {/* 3. Daily Coding Challenge & Daily Missions */}
      <section aria-labelledby="home-daily-coding-heading" className="space-y-5">
        {(() => {
          const dailyGameMeta = games.find((g) => g.id === dailyChallenge.gameId);
          const dailyXp = DAILY_CHALLENGE_XP_BY_DIFFICULTY[dailyChallenge.difficulty];
          return (
            <div className="relative overflow-hidden rounded-2xl border border-indigo-400/35 bg-gradient-to-br from-[#0F1B3D] via-[#0B132B] to-[#1A123E] p-6 sm:p-8 shadow-xl shadow-indigo-950/30">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-20 -right-16 h-60 w-60 rounded-full bg-indigo-500/15 blur-3xl"
              />
              <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="space-y-3 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2.5 text-xs font-medium tabular-nums">
                    <span className="inline-flex items-center gap-1.5 text-blue-300 font-semibold">
                      <CalendarDays className="w-4 h-4 text-indigo-300 shrink-0" />
                      Daily Coding Challenge
                    </span>
                    <span aria-hidden="true" className="text-slate-500">·</span>
                    <span className="font-mono text-slate-300">{dailyChallengeTodayDateKey}</span>
                    <span
                      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${DAILY_DIFFICULTY_STYLES[dailyChallenge.difficulty]}`}
                    >
                      {dailyChallenge.difficulty}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono font-semibold text-emerald-300">
                      <Zap className="w-3.5 h-3.5 shrink-0" />
                      +{dailyXp} XP
                    </span>
                    <span aria-hidden="true" className="text-slate-500">·</span>
                    <span className="inline-flex items-center gap-1 font-mono text-slate-300">
                      <Clock className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                      Next in {utcCountdown.formatted} UTC
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <h2
                      id="home-daily-coding-heading"
                      className="font-display text-2xl sm:text-3xl font-bold text-white"
                    >
                      {dailyChallenge.title}
                    </h2>
                    {dailyChallengeCompletion && (
                      <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-300 tabular-nums">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        Solved (+{dailyChallengeCompletion.xpEarned} XP)
                      </span>
                    )}
                  </div>

                  <p className="text-sm text-slate-300 leading-relaxed">
                    {dailyGameMeta?.title ?? dailyChallenge.gameId} · {dailyChallenge.topic}. One official UTC challenge per day—solve it accurately to claim your difficulty XP and climb the Daily Leaderboard.
                  </p>

                  <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-400 tabular-nums">
                    <span className="inline-flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                      Easy +{DAILY_CHALLENGE_XP_BY_DIFFICULTY.Easy} XP
                    </span>
                    <span>Medium +{DAILY_CHALLENGE_XP_BY_DIFFICULTY.Medium} XP</span>
                    <span>Hard +{DAILY_CHALLENGE_XP_BY_DIFFICULTY.Hard} XP</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      soundFX.playClick();
                      onStartDailyCodingChallenge();
                    }}
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-indigo-950/60 transition-all duration-150 hover:-translate-y-0.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                  >
                    <Play className="w-4 h-4" />
                    {dailyChallengeCompletion ? 'View Challenge' : 'Start Challenge'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundFX.playClick();
                      onOpenDailyHistory();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.12] bg-[#0B1224] hover:border-blue-400/50 px-4 py-3.5 text-sm font-medium text-slate-200 hover:text-white transition-colors whitespace-nowrap shrink-0"
                  >
                    <History className="w-4 h-4 text-indigo-300" />
                    History & Rankings
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

        {spotlightMission && (
          <div
            aria-labelledby="home-daily-heading"
            className="relative overflow-hidden rounded-2xl border border-white/[0.09] bg-gradient-to-r from-[#0B132B] via-[#091023] to-[#111230] p-5 sm:p-7"
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="space-y-3 max-w-2xl">
                <div className="flex flex-wrap items-center gap-2 text-xs text-blue-300 font-medium tabular-nums">
                  <Target className="w-4 h-4 text-purple-300 shrink-0" />
                  <span>Daily Missions</span>
                  <span aria-hidden="true">·</span>
                  <span>{todayKey}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-emerald-300">
                    +{spotlightMission.def.xpBonus} Bonus XP
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-mono text-slate-300">
                    <Clock className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                    Resets in {utcCountdown.formatted} UTC
                  </span>
                </div>

                <h2
                  id="home-daily-heading"
                  className="font-display text-xl sm:text-2xl font-bold text-white"
                >
                  {spotlightMission.def.title}
                </h2>
                <p className="text-sm text-slate-300 leading-relaxed">
                  {spotlightMission.def.description}{' '}
                  <span className="text-slate-400 tabular-nums">
                    ({completedMissionsCount}/3 Daily Missions cleared today for up to +{totalDailyBonusPool} total bonus XP.)
                  </span>
                </p>

                <div className="pt-1 max-w-md">
                  <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5 tabular-nums">
                    <span>
                      Progress: {spotlightMission.item.progress} /{' '}
                      {spotlightMission.item.target}
                    </span>
                    {spotlightMission.item.completed && (
                      <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Completed
                      </span>
                    )}
                  </div>
                  <div className="h-2 rounded-full bg-slate-800/90 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        spotlightMission.item.completed
                          ? 'bg-emerald-500'
                          : 'bg-gradient-to-r from-blue-500 via-indigo-500 to-purple-500'
                      }`}
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round(
                            (spotlightMission.item.progress /
                              Math.max(1, spotlightMission.item.target)) *
                              100
                          )
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    soundFX.playClick();
                    onPlayDailyChallenge(spotlightMission.def.recommendedGameId);
                  }}
                  className="inline-flex items-center gap-2 rounded-xl border border-indigo-400/40 bg-indigo-600/20 hover:bg-indigo-600/35 px-5 py-3 text-sm font-semibold text-white transition-all duration-150 whitespace-nowrap shrink-0"
                >
                  <Zap className="w-4 h-4 text-indigo-300" />
                  {spotlightMission.item.completed
                    ? 'Keep Playing'
                    : 'Play Daily Mission'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundFX.playClick();
                    if (isAuthenticated) {
                      onOpenDashboard();
                    } else {
                      onOpenAuth();
                    }
                  }}
                  className="rounded-xl border border-white/[0.12] bg-[#0B1224] hover:border-blue-400/50 px-4 py-3 text-sm font-medium text-slate-200 hover:text-white transition-colors whitespace-nowrap shrink-0"
                >
                  {isAuthenticated ? 'View All 3 Missions' : 'Sign In to Sync'}
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 4. Real Player Statistics */}
      <section aria-labelledby="home-stats-heading" className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <h2
              id="home-stats-heading"
              className="font-display text-2xl font-bold text-white"
            >
              {isAuthenticated
                ? 'Your Account Statistics'
                : 'Your Guest Session Statistics'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
              {isAuthenticated
                ? `Real synced progression for ${progress.playerName}.`
                : 'Real local guest session — sign in anytime to sync progress across devices.'}
            </p>
          </div>

          <div>
            {isAuthenticated ? (
              <button
                type="button"
                onClick={() => {
                  soundFX.playClick();
                  onOpenDashboard();
                }}
                className="text-sm font-medium text-blue-400 hover:text-blue-300 transition-colors whitespace-nowrap shrink-0"
              >
                Open Full Profile →
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  soundFX.playClick();
                  onOpenAuth();
                }}
                className="text-sm font-medium text-blue-400 hover:text-blue-300 transition-colors whitespace-nowrap shrink-0"
              >
                Sign In to Save Progress →
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] p-5 hover:border-blue-500/40 transition-colors">
            <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
              <span>Experience (XP)</span>
              <Zap className="w-4 h-4 text-blue-400" />
            </div>
            <div className="font-display text-2xl sm:text-3xl font-bold text-white tabular-nums">
              {progress.totalXp.toLocaleString()} XP
            </div>
            <div className="mt-3 h-1.5 rounded-full bg-slate-800/90 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-blue-500 to-indigo-500 transition-all duration-300"
                style={{ width: `${rankPct}%` }}
              />
            </div>
            <div className="text-xs text-slate-400 mt-1.5 tabular-nums">
              {isAuthenticated ? 'Synced Account XP' : 'Local Guest XP'} · {rankPct}% to next tier
            </div>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] p-5 hover:border-purple-500/40 transition-colors">
            <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
              <span>Current Rank</span>
              <Award className="w-4 h-4 text-purple-400" />
            </div>
            <div className="font-display text-2xl sm:text-3xl font-bold text-white tabular-nums">
              Level {rank.level}
            </div>
            <div className="text-xs text-indigo-300 mt-1.5 truncate font-medium">
              {rank.title}
            </div>
            <div className="text-xs text-slate-500 mt-1 tabular-nums">
              {Math.max(0, rank.nextXp - progress.totalXp).toLocaleString()} XP to Tier {rank.level + 1}
            </div>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] p-5 hover:border-emerald-500/40 transition-colors">
            <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
              <span>Puzzles Completed</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="font-display text-2xl sm:text-3xl font-bold text-white tabular-nums">
              {solvedCount} / {totalLevels}
            </div>
            <div className="mt-3 h-1.5 rounded-full bg-slate-800/90 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-300"
                style={{ width: `${solvedPct}%` }}
              />
            </div>
            <div className="text-xs text-slate-400 mt-1.5 tabular-nums">
              {solvedPct}% curriculum cleared
            </div>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] p-5 hover:border-amber-500/40 transition-colors">
            <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
              <span>Daily Streak</span>
              <Flame className="w-4 h-4 text-amber-400" />
            </div>
            <div className="font-display text-2xl sm:text-3xl font-bold text-white tabular-nums">
              {progress.streakDays} {progress.streakDays === 1 ? 'Day' : 'Days'}
            </div>
            <div className="text-xs text-slate-400 mt-1.5 tabular-nums">
              {progress.perfectRuns} perfect 3-star {progress.perfectRuns === 1 ? 'run' : 'runs'}
            </div>
            <div className="text-xs text-slate-500 mt-1">
              Solve daily to build your UTC streak
            </div>
          </div>
        </div>
      </section>

      {/* 5. Leaderboard Preview */}
      <section aria-labelledby="home-leaderboard-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2.5">
              <Trophy className="w-5 h-5 text-amber-400" />
              <h2
                id="home-leaderboard-heading"
                className="font-display text-2xl font-bold text-white"
              >
                Top Players Leaderboard
              </h2>
            </div>

            <div className="inline-flex items-center rounded-xl border border-white/[0.08] bg-[#0B1224] p-1 text-xs">
              <button
                type="button"
                onClick={() => setPreviewBoard('overall')}
                className={`rounded-lg px-3 py-1 font-medium transition-colors ${
                  previewBoard === 'overall'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                All-Time
              </button>
              <button
                type="button"
                onClick={() => setPreviewBoard('weekly')}
                className={`rounded-lg px-3 py-1 font-medium transition-colors ${
                  previewBoard === 'weekly'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Weekly
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              soundFX.playClick();
              onOpenLeaderboard();
            }}
            className="text-sm font-medium text-blue-400 hover:text-blue-300 transition-colors whitespace-nowrap shrink-0"
          >
            View Full Leaderboard →
          </button>
        </div>

        {previewBoard === 'overall' ? (
          leaderboardError ? (
            <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs sm:text-sm text-rose-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{leaderboardError}</span>
              </div>
              <button
                type="button"
                onClick={onRetryLeaderboard}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry
              </button>
            </div>
          ) : leaderboardLoading && leaderboardEntries.length === 0 ? (
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] p-8 flex items-center justify-center gap-3 text-sm text-slate-300">
              <Loader2 className="w-4 h-4 text-indigo-400 animate-spin" />
              <span>Loading live leaderboard...</span>
            </div>
          ) : topAllTimeStandings.length === 0 ? (
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] p-6 text-center text-sm text-slate-400">
              The public leaderboard is currently empty. Sign in and solve a challenge to set the first rank!
            </div>
          ) : (
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.07] text-xs text-slate-400">
                    <th className="py-3.5 px-5 font-medium">Rank</th>
                    <th className="py-3.5 px-5 font-medium">Player</th>
                    <th className="py-3.5 px-5 font-medium hidden sm:table-cell">Specialty</th>
                    <th className="py-3.5 px-5 font-medium text-right">Solved</th>
                    <th className="py-3.5 px-5 font-medium text-right">XP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-sm">
                  {topAllTimeStandings.map((row) => (
                    <tr
                      key={row.id}
                      className={`transition-colors ${
                        row.isCurrentUser
                          ? 'bg-indigo-500/15 text-white'
                          : 'hover:bg-white/[0.03] text-slate-200'
                      }`}
                    >
                      <td
                        className={`py-3.5 px-5 font-mono text-xs font-semibold tabular-nums ${
                          row.position === 1
                            ? 'text-amber-300'
                            : row.position === 2
                            ? 'text-slate-200'
                            : row.position === 3
                            ? 'text-amber-600'
                            : 'text-indigo-300'
                        }`}
                      >
                        #{row.position}
                      </td>
                      <td className="py-3.5 px-5 font-medium text-white">
                        <span>
                          {row.name}
                          {row.isCurrentUser ? ' (You)' : ''}
                        </span>
                        <span className="ml-2 text-xs text-slate-400 font-normal hidden md:inline">
                          · {row.rankTitle}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-slate-400 hidden sm:table-cell">
                        {row.specialty}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono tabular-nums">
                        {row.solvedCount}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono font-semibold text-blue-300 tabular-nums">
                        {row.xp.toLocaleString()} XP
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : weeklyError ? (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs sm:text-sm text-rose-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{weeklyError}</span>
            </div>
            <button
              type="button"
              onClick={onRetryWeeklyLeaderboard}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry
            </button>
          </div>
        ) : weeklyLoading && weeklyEntries.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] p-8 flex items-center justify-center gap-3 text-sm text-slate-300">
            <Loader2 className="w-4 h-4 text-emerald-400 animate-spin" />
            <span>Loading weekly leaderboard ({weeklyWeekKey})...</span>
          </div>
        ) : topWeeklyStandings.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] p-6 text-center text-sm text-slate-400">
            No weekly scores recorded yet for UTC week {weeklyWeekKey}. Solve any puzzle or Daily Challenge to take #1!
          </div>
        ) : (
          <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.07] text-xs text-slate-400">
                  <th className="py-3.5 px-5 font-medium">Rank</th>
                  <th className="py-3.5 px-5 font-medium">Player</th>
                  <th className="py-3.5 px-5 font-medium hidden sm:table-cell">Specialty</th>
                  <th className="py-3.5 px-5 font-medium text-right">Weekly Solved</th>
                  <th className="py-3.5 px-5 font-medium text-right">Weekly XP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-sm">
                {topWeeklyStandings.map((row) => (
                  <tr
                    key={row.id}
                    className={`transition-colors ${
                      row.isCurrentUser
                        ? 'bg-emerald-500/15 text-white'
                        : 'hover:bg-white/[0.03] text-slate-200'
                    }`}
                  >
                    <td
                      className={`py-3.5 px-5 font-mono text-xs font-semibold tabular-nums ${
                        row.position === 1
                          ? 'text-amber-300'
                          : row.position === 2
                          ? 'text-slate-200'
                          : row.position === 3
                          ? 'text-amber-600'
                          : 'text-emerald-300'
                      }`}
                    >
                      #{row.position}
                    </td>
                    <td className="py-3.5 px-5 font-medium text-white">
                      <span>
                        {row.name}
                        {row.isCurrentUser ? ' (You)' : ''}
                      </span>
                      <span className="ml-2 text-xs text-slate-400 font-normal hidden md:inline">
                        · {row.rankTitle}
                      </span>
                    </td>
                    <td className="py-3.5 px-5 text-slate-400 hidden sm:table-cell">
                      {row.specialty}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono tabular-nums">
                      {row.weeklySolvedCount}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono font-semibold text-emerald-300 tabular-nums">
                      +{row.weeklyXp.toLocaleString()} XP
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
