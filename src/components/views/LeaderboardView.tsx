import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  CalendarDays,
  Clock,
  Flame,
  Loader2,
  Radio,
  RefreshCw,
  Search,
  ShieldCheck,
  Trophy,
  X,
} from 'lucide-react';
import {
  DailyChallengeLeaderboardEntry,
  LeaderboardEntry,
  PlayerProgress,
  WeeklyLeaderboardEntry,
} from '../../types/game';
import {
  rankAllTimeEntries,
  rankDailyChallengeEntries,
  rankWeeklyEntries,
} from '../../utils/leaderboardRank';
import { getUtcWeekEndDateKey } from '../../utils/scoring';
import { getTimeUntilNextUtcWeekReset } from '../../utils/utcCountdown';

type LeaderboardTab = 'overall' | 'weekly' | 'daily';

interface LeaderboardViewProps {
  progress: PlayerProgress;
  entries: LeaderboardEntry[];
  loading: boolean;
  error: string | null;
  lastUpdatedAtMs: number | null;
  onRetryOverall: () => void;
  weeklyWeekKey: string;
  weeklyEntries: WeeklyLeaderboardEntry[];
  weeklyLoading: boolean;
  weeklyError: string | null;
  weeklyLastUpdatedAtMs: number | null;
  onRetryWeekly: () => void;
  dailyEntries: DailyChallengeLeaderboardEntry[];
  dailyLoading: boolean;
  dailyError: string | null;
  onRetryDaily: () => void;
  isAuthenticated: boolean;
  userId?: string;
  onSyncMyProfile?: () => Promise<void>;
  onOpenAuth?: () => void;
  onOpenDailyChallenge?: () => void;
}

function formatDuration(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function LeaderboardView({
  progress,
  entries,
  loading,
  error,
  lastUpdatedAtMs,
  onRetryOverall,
  weeklyWeekKey,
  weeklyEntries,
  weeklyLoading,
  weeklyError,
  weeklyLastUpdatedAtMs,
  onRetryWeekly,
  dailyEntries,
  dailyLoading,
  dailyError,
  onRetryDaily,
  isAuthenticated,
  userId,
  onSyncMyProfile,
  onOpenAuth,
  onOpenDailyChallenge,
}: LeaderboardViewProps) {
  const [activeBoard, setActiveBoard] = useState<LeaderboardTab>('overall');
  const [query, setQuery] = useState('');
  const [isSyncingSelf, setIsSyncingSelf] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [weekCountdown, setWeekCountdown] = useState(() =>
    getTimeUntilNextUtcWeekReset()
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      setWeekCountdown(getTimeUntilNextUtcWeekReset());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const solvedCount = Object.keys(progress.completedLevels).length;
  const weekEndDateKey = useMemo(
    () => getUtcWeekEndDateKey(weeklyWeekKey),
    [weeklyWeekKey]
  );

  // Authentic Firestore standings with deterministic tie-breaking & competition positions
  const allTimeStandings = useMemo(
    () => rankAllTimeEntries(entries, userId),
    [entries, userId]
  );

  const weeklyStandings = useMemo(
    () => rankWeeklyEntries(weeklyEntries, userId),
    [weeklyEntries, userId]
  );

  const dailyStandings = useMemo(
    () => rankDailyChallengeEntries(dailyEntries, userId),
    [dailyEntries, userId]
  );

  const normalizedQuery = query.trim().toLowerCase();

  const filteredAllTime = useMemo(() => {
    if (!normalizedQuery) return allTimeStandings;
    return allTimeStandings.filter(
      (entry) =>
        entry.name.toLowerCase().includes(normalizedQuery) ||
        entry.rankTitle.toLowerCase().includes(normalizedQuery) ||
        entry.specialty.toLowerCase().includes(normalizedQuery)
    );
  }, [allTimeStandings, normalizedQuery]);

  const filteredWeekly = useMemo(() => {
    if (!normalizedQuery) return weeklyStandings;
    return weeklyStandings.filter(
      (entry) =>
        entry.name.toLowerCase().includes(normalizedQuery) ||
        entry.rankTitle.toLowerCase().includes(normalizedQuery) ||
        entry.specialty.toLowerCase().includes(normalizedQuery)
    );
  }, [weeklyStandings, normalizedQuery]);

  const filteredDaily = useMemo(() => {
    if (!normalizedQuery) return dailyStandings;
    return dailyStandings.filter(
      (entry) =>
        entry.name.toLowerCase().includes(normalizedQuery) ||
        entry.lastDifficulty.toLowerCase().includes(normalizedQuery)
    );
  }, [dailyStandings, normalizedQuery]);

  const userAllTimeStanding = allTimeStandings.find((s) => s.isCurrentUser);
  const userWeeklyStanding = weeklyStandings.find((s) => s.isCurrentUser);
  const userDailyStanding = dailyStandings.find((s) => s.isCurrentUser);

  const activeError =
    activeBoard === 'overall'
      ? error
      : activeBoard === 'weekly'
      ? weeklyError
      : dailyError;

  const activeRetry =
    activeBoard === 'overall'
      ? onRetryOverall
      : activeBoard === 'weekly'
      ? onRetryWeekly
      : onRetryDaily;

  const activeLastSyncMs =
    activeBoard === 'overall'
      ? lastUpdatedAtMs
      : activeBoard === 'weekly'
      ? weeklyLastUpdatedAtMs
      : null;

  const handleSyncSelf = async () => {
    if (!onSyncMyProfile || isSyncingSelf) return;
    setIsSyncingSelf(true);
    setSyncNotice(null);
    try {
      await onSyncMyProfile();
      onRetryOverall();
      onRetryWeekly();
    } catch (err) {
      setSyncNotice(
        err instanceof Error
          ? err.message
          : 'Could not sync your public leaderboard profile yet.'
      );
    } finally {
      setIsSyncingSelf(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-8">
      {/* Header & Search */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3 mb-1.5">
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-white">
              Leaderboard
            </h1>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300">
              <Radio className="w-3.5 h-3.5 text-emerald-400 animate-pulse" />
              Live Firestore Sync
              {activeLastSyncMs && (
                <span className="text-slate-500 font-mono hidden sm:inline">
                  · {new Date(activeLastSyncMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              )}
            </span>
          </div>
          <p className="text-sm sm:text-base text-slate-400 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              {activeBoard === 'overall'
                ? 'Live All-Time standings from verified public player profiles (display name, XP, solved count, and rank only).'
                : activeBoard === 'weekly'
                ? `Live Weekly standings for UTC week ${weeklyWeekKey} – ${weekEndDateKey} (resets Monday 00:00 UTC in ${weekCountdown.formatted}).`
                : 'Dedicated standings for official UTC Daily Coding Challenge completions and streaks.'}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {onOpenDailyChallenge && activeBoard === 'daily' && (
            <button
              type="button"
              onClick={onOpenDailyChallenge}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 px-4 py-2.5 text-xs font-semibold text-white whitespace-nowrap shrink-0"
            >
              <CalendarDays className="w-4 h-4" />
              Today&apos;s Daily Challenge
            </button>
          )}
          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                activeBoard === 'daily'
                  ? 'Search coder or difficulty...'
                  : 'Search coder, rank, or specialty...'
              }
              aria-label="Search leaderboard"
              className="w-full rounded-xl border border-white/[0.08] bg-[#0B1224] pl-10 pr-9 py-2.5 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none transition-colors"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Board Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
        <div
          role="tablist"
          aria-label="Leaderboard rankings mode"
          className="flex flex-wrap items-center gap-2"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeBoard === 'overall'}
            onClick={() => setActiveBoard('overall')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeBoard === 'overall'
                ? 'bg-indigo-600/25 border border-indigo-400/50 text-white'
                : 'border border-white/[0.08] bg-[#0B1224] text-slate-400 hover:text-white'
            }`}
          >
            <Trophy className="w-4 h-4 text-amber-400" />
            All-Time Rankings
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeBoard === 'weekly'}
            onClick={() => setActiveBoard('weekly')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeBoard === 'weekly'
                ? 'bg-indigo-600/25 border border-indigo-400/50 text-white'
                : 'border border-white/[0.08] bg-[#0B1224] text-slate-400 hover:text-white'
            }`}
          >
            <Flame className="w-4 h-4 text-emerald-400" />
            Weekly Rankings
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeBoard === 'daily'}
            onClick={() => setActiveBoard('daily')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeBoard === 'daily'
                ? 'bg-indigo-600/25 border border-indigo-400/50 text-white'
                : 'border border-white/[0.08] bg-[#0B1224] text-slate-400 hover:text-white'
            }`}
          >
            <CalendarDays className="w-4 h-4 text-blue-400" />
            Daily Challenge
          </button>
        </div>

        {activeBoard === 'weekly' && (
          <div className="inline-flex items-center gap-2 text-xs text-slate-400 font-mono tabular-nums">
            <Clock className="w-3.5 h-3.5 text-emerald-400" />
            <span>
              Week {weeklyWeekKey} · Resets in {weekCountdown.formatted}
            </span>
          </div>
        )}
      </div>

      {/* Error Banner with Retry */}
      {activeError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
            <span>{activeError}</span>
          </div>
          <button
            type="button"
            onClick={activeRetry}
            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      )}

      {syncNotice && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs sm:text-sm text-amber-200 flex items-center justify-between gap-3">
          <span>{syncNotice}</span>
          <button
            type="button"
            onClick={() => setSyncNotice(null)}
            className="text-amber-300 hover:text-white p-1"
            aria-label="Dismiss sync notice"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Guest Info Banner */}
      {!isAuthenticated && (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] px-5 py-4 flex flex-wrap items-center justify-between gap-4 text-sm">
          <div className="text-slate-300">
            <span className="font-semibold text-white">Guest Session: </span>
            Your local progress ({progress.totalXp.toLocaleString()} XP · {solvedCount} solved) is stored only in this browser and is not published to the public leaderboard.
          </div>
          {onOpenAuth && (
            <button
              type="button"
              onClick={onOpenAuth}
              className="rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 hover:-translate-y-0.5 px-4 py-2 text-xs font-semibold text-white transition-all whitespace-nowrap shrink-0"
            >
              Sign In to Compete
            </button>
          )}
        </div>
      )}

      {/* TAB 1: ALL-TIME RANKINGS */}
      {activeBoard === 'overall' &&
        (loading && entries.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] p-12 flex flex-col items-center justify-center text-center">
            <Loader2 className="w-7 h-7 text-indigo-400 animate-spin mb-3" />
            <p className="text-sm text-slate-300">
              Loading live all-time leaderboard standings...
            </p>
          </div>
        ) : error && allTimeStandings.length === 0 ? (
          <div className="rounded-2xl border border-rose-500/30 bg-[#0B1224] p-10 text-center space-y-3">
            <AlertTriangle className="w-8 h-8 text-rose-400 mx-auto" />
            <h2 className="font-display text-lg font-semibold text-white">
              Unable to Load All-Time Leaderboard
            </h2>
            <p className="text-sm text-slate-400 max-w-md mx-auto">
              Check your connection or Firestore security rules, then retry loading live standings.
            </p>
            <button
              type="button"
              onClick={onRetryOverall}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-xs font-semibold text-white transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry Connection
            </button>
          </div>
        ) : allTimeStandings.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] p-10 text-center space-y-3">
            <Trophy className="w-8 h-8 text-amber-400 mx-auto" />
            <h2 className="font-display text-lg font-semibold text-white">
              No Public Entries Yet
            </h2>
            <p className="text-sm text-slate-400 max-w-md mx-auto">
              The live leaderboard is currently empty. Sign in and complete a CODEQUEST level to publish your verified public rank and claim #1.
            </p>
            {isAuthenticated && onSyncMyProfile && (
              <button
                type="button"
                onClick={handleSyncSelf}
                disabled={isSyncingSelf}
                className="inline-flex items-center gap-2 rounded-xl border border-indigo-400/40 bg-indigo-600/20 hover:bg-indigo-600/35 px-4 py-2 text-xs font-semibold text-white transition-colors disabled:opacity-60"
              >
                {isSyncingSelf ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                Sync My Public Profile
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Top 3 Podium Cards */}
            <section aria-label="Top three all-time players" className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {allTimeStandings.slice(0, 3).map((leader) => (
                <motion.div
                  key={leader.id}
                  whileHover={{ y: -2 }}
                  transition={{ duration: 0.16 }}
                  className={`rounded-2xl border p-6 transition-colors ${
                    leader.position === 1
                      ? 'border-indigo-500/45 bg-gradient-to-br from-[#121D3D] to-[#0B1224] shadow-lg shadow-indigo-950/25'
                      : 'border-white/[0.08] bg-[#0B1224] hover:border-white/[0.14]'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs mb-3">
                    <span className="font-mono font-semibold text-indigo-300 tabular-nums">
                      Rank #{leader.position}
                    </span>
                    <Trophy
                      className={`w-4 h-4 ${
                        leader.position === 1
                          ? 'text-amber-400'
                          : leader.position === 2
                          ? 'text-slate-300'
                          : 'text-amber-700'
                      }`}
                    />
                  </div>
                  <h2 className="font-display text-xl font-bold text-white truncate">
                    {leader.name}
                    {leader.isCurrentUser ? ' (You)' : ''}
                  </h2>
                  <p className="text-xs text-slate-400 mb-4 truncate">
                    {leader.rankTitle} · {leader.specialty}
                  </p>
                  <div className="pt-3 border-t border-white/[0.07] flex items-center justify-between text-xs tabular-nums">
                    <span className="font-mono font-semibold text-white text-sm">
                      {leader.xp.toLocaleString()} XP
                    </span>
                    <span className="text-slate-400">
                      {leader.solvedCount} Solved · {leader.streakDays}d Streak
                    </span>
                  </div>
                </motion.div>
              ))}
            </section>

            {/* Current User Standing Banner */}
            {isAuthenticated && (
              userAllTimeStanding ? (
                <div className="rounded-2xl border border-indigo-500/40 bg-indigo-500/10 px-5 py-4 flex flex-wrap items-center justify-between gap-4 text-sm">
                  <div>
                    <span className="text-slate-300">Your All-Time Standing: </span>
                    <strong className="font-display text-white tabular-nums">
                      #{userAllTimeStanding.position} of {allTimeStandings.length}
                    </strong>
                  </div>
                  <div className="font-mono text-indigo-200 tabular-nums">
                    {userAllTimeStanding.xp.toLocaleString()} XP · {userAllTimeStanding.solvedCount} Challenges Solved
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] px-5 py-4 flex flex-wrap items-center justify-between gap-4 text-sm">
                  <span className="text-slate-300">
                    Your account ({progress.totalXp.toLocaleString()} XP) is not in the top {allTimeStandings.length} or has not synced yet.
                  </span>
                  {onSyncMyProfile && (
                    <button
                      type="button"
                      onClick={handleSyncSelf}
                      disabled={isSyncingSelf}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-400/40 bg-indigo-600/20 hover:bg-indigo-600/35 px-3.5 py-2 text-xs font-semibold text-white transition-colors disabled:opacity-60"
                    >
                      {isSyncingSelf ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      Sync My Rank
                    </button>
                  )}
                </div>
              )
            )}

            {/* Search Summary if filtering */}
            {normalizedQuery && (
              <div className="text-xs text-slate-400 flex items-center justify-between">
                <span>
                  Showing {filteredAllTime.length} of {allTimeStandings.length} ranked players matching &ldquo;{query.trim()}&rdquo;
                </span>
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="text-blue-400 hover:text-blue-300 font-medium"
                >
                  Clear Search
                </button>
              </div>
            )}

            {/* All-Time Standings Table */}
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs text-slate-400">
                    <th className="py-3.5 px-5 font-medium">Pos</th>
                    <th className="py-3.5 px-5 font-medium">Player</th>
                    <th className="py-3.5 px-5 font-medium">Rank Title</th>
                    <th className="py-3.5 px-5 font-medium hidden sm:table-cell">Specialty</th>
                    <th className="py-3.5 px-5 font-medium text-right">Streak</th>
                    <th className="py-3.5 px-5 font-medium text-right">Solved</th>
                    <th className="py-3.5 px-5 font-medium text-right">XP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-sm">
                  {filteredAllTime.map((row) => (
                    <tr
                      key={row.id}
                      className={
                        row.isCurrentUser
                          ? 'bg-indigo-500/15 text-white'
                          : 'hover:bg-slate-800/30 text-slate-200'
                      }
                    >
                      <td className="py-3.5 px-5 font-mono text-xs text-slate-400 tabular-nums">
                        #{row.position}
                      </td>
                      <td className="py-3.5 px-5 font-medium text-white">
                        {row.name}
                        {row.isCurrentUser ? ' (You)' : ''}
                      </td>
                      <td className="py-3.5 px-5 text-slate-300">{row.rankTitle}</td>
                      <td className="py-3.5 px-5 text-slate-400 hidden sm:table-cell">
                        {row.specialty}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono tabular-nums text-amber-300">
                        {row.streakDays}d
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono tabular-nums">
                        {row.solvedCount}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono font-semibold text-indigo-300 tabular-nums">
                        {row.xp.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                  {filteredAllTime.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-sm text-slate-400">
                        No players found matching &ldquo;{query.trim()}&rdquo;.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        ))}

      {/* TAB 2: WEEKLY RANKINGS */}
      {activeBoard === 'weekly' &&
        (weeklyLoading && weeklyEntries.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] p-12 flex flex-col items-center justify-center text-center">
            <Loader2 className="w-7 h-7 text-indigo-400 animate-spin mb-3" />
            <p className="text-sm text-slate-300">
              Loading live weekly standings for {weeklyWeekKey}...
            </p>
          </div>
        ) : weeklyError && weeklyStandings.length === 0 ? (
          <div className="rounded-2xl border border-rose-500/30 bg-[#0B1224] p-10 text-center space-y-3">
            <AlertTriangle className="w-8 h-8 text-rose-400 mx-auto" />
            <h2 className="font-display text-lg font-semibold text-white">
              Unable to Load Weekly Leaderboard
            </h2>
            <p className="text-sm text-slate-400 max-w-md mx-auto">
              Check your connection or deployed Firestore security rules, then retry loading this week&apos;s standings.
            </p>
            <button
              type="button"
              onClick={onRetryWeekly}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-xs font-semibold text-white transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry Connection
            </button>
          </div>
        ) : weeklyStandings.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] p-10 text-center space-y-2">
            <Flame className="w-8 h-8 text-emerald-400 mx-auto" />
            <h2 className="font-display text-lg font-semibold text-white">
              New UTC Week Started ({weeklyWeekKey})
            </h2>
            <p className="text-sm text-slate-400 max-w-md mx-auto">
              No XP has been recorded yet for this week ({weeklyWeekKey} – {weekEndDateKey}). Solve any level or today&apos;s Daily Coding Challenge to take #1 on the Weekly Leaderboard!
            </p>
          </div>
        ) : (
          <>
            {/* Top 3 Weekly Podium Cards */}
            <section aria-label="Top three weekly players" className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {weeklyStandings.slice(0, 3).map((leader) => (
                <motion.div
                  key={leader.id}
                  whileHover={{ y: -2 }}
                  transition={{ duration: 0.16 }}
                  className={`rounded-2xl border p-6 transition-colors ${
                    leader.position === 1
                      ? 'border-emerald-500/45 bg-gradient-to-br from-[#0F282C] to-[#0B1224] shadow-lg shadow-emerald-950/20'
                      : 'border-white/[0.08] bg-[#0B1224] hover:border-white/[0.14]'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs mb-3">
                    <span className="font-mono font-semibold text-emerald-300 tabular-nums">
                      Weekly #{leader.position}
                    </span>
                    <Trophy
                      className={`w-4 h-4 ${
                        leader.position === 1
                          ? 'text-amber-400'
                          : leader.position === 2
                          ? 'text-slate-300'
                          : 'text-amber-700'
                      }`}
                    />
                  </div>
                  <h2 className="font-display text-xl font-bold text-white truncate">
                    {leader.name}
                    {leader.isCurrentUser ? ' (You)' : ''}
                  </h2>
                  <p className="text-xs text-slate-400 mb-4 truncate">
                    {leader.rankTitle} · {leader.specialty}
                  </p>
                  <div className="pt-3 border-t border-white/[0.07] flex items-center justify-between text-xs tabular-nums">
                    <span className="font-mono font-semibold text-emerald-300 text-sm">
                      +{leader.weeklyXp.toLocaleString()} XP
                    </span>
                    <span className="text-slate-400">
                      {leader.weeklySolvedCount} Solved This Week
                    </span>
                  </div>
                </motion.div>
              ))}
            </section>

            {/* Current User Weekly Standing */}
            {isAuthenticated && (
              userWeeklyStanding ? (
                <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-5 py-4 flex flex-wrap items-center justify-between gap-4 text-sm">
                  <div>
                    <span className="text-slate-300">Your Weekly Standing ({weeklyWeekKey}): </span>
                    <strong className="font-display text-white tabular-nums">
                      #{userWeeklyStanding.position} of {weeklyStandings.length}
                    </strong>
                  </div>
                  <div className="font-mono text-emerald-200 tabular-nums">
                    +{userWeeklyStanding.weeklyXp.toLocaleString()} Weekly XP ·{' '}
                    {userWeeklyStanding.weeklySolvedCount} Solved
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] px-5 py-4 text-sm text-slate-300">
                  Complete any puzzle or Daily Challenge during UTC week {weeklyWeekKey} to enter this week&apos;s live rankings.
                </div>
              )
            )}

            {normalizedQuery && (
              <div className="text-xs text-slate-400 flex items-center justify-between">
                <span>
                  Showing {filteredWeekly.length} of {weeklyStandings.length} weekly players matching &ldquo;{query.trim()}&rdquo;
                </span>
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="text-blue-400 hover:text-blue-300 font-medium"
                >
                  Clear Search
                </button>
              </div>
            )}

            {/* Weekly Standings Table */}
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs text-slate-400">
                    <th className="py-3.5 px-5 font-medium">Pos</th>
                    <th className="py-3.5 px-5 font-medium">Player</th>
                    <th className="py-3.5 px-5 font-medium">Rank Title</th>
                    <th className="py-3.5 px-5 font-medium hidden sm:table-cell">Specialty</th>
                    <th className="py-3.5 px-5 font-medium text-right">Weekly Solved</th>
                    <th className="py-3.5 px-5 font-medium text-right">Weekly XP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-sm">
                  {filteredWeekly.map((row) => (
                    <tr
                      key={row.id}
                      className={
                        row.isCurrentUser
                          ? 'bg-emerald-500/15 text-white'
                          : 'hover:bg-slate-800/30 text-slate-200'
                      }
                    >
                      <td className="py-3.5 px-5 font-mono text-xs text-slate-400 tabular-nums">
                        #{row.position}
                      </td>
                      <td className="py-3.5 px-5 font-medium text-white">
                        {row.name}
                        {row.isCurrentUser ? ' (You)' : ''}
                      </td>
                      <td className="py-3.5 px-5 text-slate-300">{row.rankTitle}</td>
                      <td className="py-3.5 px-5 text-slate-400 hidden sm:table-cell">
                        {row.specialty}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono tabular-nums">
                        {row.weeklySolvedCount}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono font-semibold text-emerald-300 tabular-nums">
                        +{row.weeklyXp.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                  {filteredWeekly.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-sm text-slate-400">
                        No weekly players found matching &ldquo;{query.trim()}&rdquo;.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        ))}

      {/* TAB 3: DAILY CHALLENGE LEADERBOARD */}
      {activeBoard === 'daily' &&
        (dailyLoading && dailyEntries.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] p-12 flex flex-col items-center justify-center text-center">
            <Loader2 className="w-7 h-7 text-indigo-400 animate-spin mb-3" />
            <p className="text-sm text-slate-300">
              Loading daily challenge standings...
            </p>
          </div>
        ) : dailyError && dailyStandings.length === 0 ? (
          <div className="rounded-2xl border border-rose-500/30 bg-[#0B1224] p-10 text-center space-y-3">
            <AlertTriangle className="w-8 h-8 text-rose-400 mx-auto" />
            <h2 className="font-display text-lg font-semibold text-white">
              Unable to Load Daily Challenge Leaderboard
            </h2>
            <p className="text-sm text-slate-400 max-w-md mx-auto">
              Check your connection or Firestore rules, then retry loading daily challenge standings.
            </p>
            <button
              type="button"
              onClick={onRetryDaily}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-xs font-semibold text-white transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry Connection
            </button>
          </div>
        ) : dailyStandings.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] p-10 text-center space-y-3">
            <CalendarDays className="w-8 h-8 text-indigo-400 mx-auto" />
            <h2 className="font-display text-lg font-semibold text-white">
              No Daily Challenge Entries Yet
            </h2>
            <p className="text-sm text-slate-400 max-w-md mx-auto">
              Be the first signed-in coder to solve today&apos;s Daily Coding Challenge and claim #1 on the Daily Leaderboard.
            </p>
          </div>
        ) : (
          <>
            <section aria-label="Top three daily challenge players" className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {dailyStandings.slice(0, 3).map((leader) => (
                <motion.div
                  key={leader.id}
                  whileHover={{ y: -2 }}
                  transition={{ duration: 0.16 }}
                  className={`rounded-2xl border p-6 transition-colors ${
                    leader.position === 1
                      ? 'border-indigo-500/45 bg-gradient-to-br from-[#121D3D] to-[#0B1224] shadow-lg shadow-indigo-950/25'
                      : 'border-white/[0.08] bg-[#0B1224] hover:border-white/[0.14]'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs mb-3">
                    <span className="font-mono font-semibold text-indigo-300 tabular-nums">
                      Rank #{leader.position}
                    </span>
                    <Trophy
                      className={`w-4 h-4 ${
                        leader.position === 1
                          ? 'text-amber-400'
                          : leader.position === 2
                          ? 'text-slate-300'
                          : 'text-amber-700'
                      }`}
                    />
                  </div>
                  <h2 className="font-display text-xl font-bold text-white truncate">
                    {leader.name}
                    {leader.isCurrentUser ? ' (You)' : ''}
                  </h2>
                  <p className="text-xs text-slate-400 mb-4 tabular-nums">
                    {leader.challengesCompleted}{' '}
                    {leader.challengesCompleted === 1 ? 'Challenge' : 'Challenges'} · Last:{' '}
                    {leader.lastDifficulty}
                  </p>
                  <div className="pt-3 border-t border-white/[0.07] flex items-center justify-between text-xs tabular-nums">
                    <span className="font-mono font-semibold text-white text-sm">
                      {leader.dailyChallengeXp.toLocaleString()} XP
                    </span>
                    <span className="inline-flex items-center gap-1 text-amber-300">
                      <Flame className="w-3.5 h-3.5" />
                      {leader.dailyStreak}d Streak
                    </span>
                  </div>
                </motion.div>
              ))}
            </section>

            {userDailyStanding && (
              <div className="rounded-2xl border border-indigo-500/40 bg-indigo-500/10 px-5 py-4 flex flex-wrap items-center justify-between gap-4 text-sm">
                <div>
                  <span className="text-slate-300">Your Daily Challenge Standing: </span>
                  <strong className="font-display text-white tabular-nums">
                    #{userDailyStanding.position} of {dailyStandings.length}
                  </strong>
                </div>
                <div className="font-mono text-indigo-200 tabular-nums">
                  {userDailyStanding.dailyChallengeXp.toLocaleString()} Daily XP ·{' '}
                  {userDailyStanding.challengesCompleted} Completed ·{' '}
                  {userDailyStanding.dailyStreak}d Streak
                </div>
              </div>
            )}

            {normalizedQuery && (
              <div className="text-xs text-slate-400 flex items-center justify-between">
                <span>
                  Showing {filteredDaily.length} of {dailyStandings.length} daily players matching &ldquo;{query.trim()}&rdquo;
                </span>
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="text-blue-400 hover:text-blue-300 font-medium"
                >
                  Clear Search
                </button>
              </div>
            )}

            <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs text-slate-400">
                    <th className="py-3.5 px-5 font-medium">Pos</th>
                    <th className="py-3.5 px-5 font-medium">Player</th>
                    <th className="py-3.5 px-5 font-medium hidden sm:table-cell">Last Tier</th>
                    <th className="py-3.5 px-5 font-medium text-right">Streak</th>
                    <th className="py-3.5 px-5 font-medium text-right">Solved</th>
                    <th className="py-3.5 px-5 font-medium text-right hidden md:table-cell">Best Time</th>
                    <th className="py-3.5 px-5 font-medium text-right">Daily XP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-sm">
                  {filteredDaily.map((row) => (
                    <tr
                      key={row.id}
                      className={
                        row.isCurrentUser
                          ? 'bg-indigo-500/15 text-white'
                          : 'hover:bg-slate-800/30 text-slate-200'
                      }
                    >
                      <td className="py-3.5 px-5 font-mono text-xs text-slate-400 tabular-nums">
                        #{row.position}
                      </td>
                      <td className="py-3.5 px-5 font-medium text-white">
                        {row.name}
                        {row.isCurrentUser ? ' (You)' : ''}
                      </td>
                      <td className="py-3.5 px-5 text-slate-300 hidden sm:table-cell">
                        {row.lastDifficulty}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono tabular-nums text-amber-300">
                        {row.dailyStreak}d
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono tabular-nums">
                        {row.challengesCompleted}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono tabular-nums text-slate-300 hidden md:table-cell">
                        <span className="inline-flex items-center gap-1 justify-end">
                          <Clock className="w-3.5 h-3.5 text-slate-500" />
                          {row.bestTimeSec > 0 ? formatDuration(row.bestTimeSec) : '—'}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono font-semibold text-indigo-300 tabular-nums">
                        {row.dailyChallengeXp.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                  {filteredDaily.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-sm text-slate-400">
                        No daily challenge players found matching &ldquo;{query.trim()}&rdquo;.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        ))}
    </div>
  );
}
