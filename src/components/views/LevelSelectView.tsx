import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowLeft, CheckCircle2, Lock, Map, Play, Star } from 'lucide-react';
import {
  Difficulty,
  GameId,
  GameMeta,
  LevelConfig,
  PlayerProgress,
} from '../../types/game';
import { GameImage } from '../ui/GameImage';
import { isLevelUnlocked } from '../../hooks/usePlayerProgress';
import { calculateLevelScore } from '../../utils/scoring';
import { soundFX } from '../../utils/sound';

interface LevelSelectViewProps {
  game: GameMeta;
  allGames: GameMeta[];
  progress: PlayerProgress;
  onBackToLibrary: () => void;
  onSwitchGame: (gameId: GameId) => void;
  onPlayLevel: (level: LevelConfig) => void;
}

const DIFFICULTIES: Array<'All' | Difficulty> = [
  'All',
  'Beginner',
  'Easy',
  'Intermediate',
  'Advanced',
];

const TIER_ORDER: Difficulty[] = [
  'Beginner',
  'Easy',
  'Intermediate',
  'Advanced',
];

const TIER_META: Record<Difficulty, { range: string; summary: string }> = {
  Beginner: {
    range: 'Levels 1–5',
    summary: 'Core C syntax, variables, conditionals, and basic execution',
  },
  Easy: {
    range: 'Levels 6–10',
    summary: 'Loops, arrays, functions, and structured control flow',
  },
  Intermediate: {
    range: 'Levels 11–15',
    summary: 'Pointers, recursion, strings, bitwise ops, and structs',
  },
  Advanced: {
    range: 'Levels 16–20',
    summary: 'Dynamic memory, function pointers, linked structures, and optimization',
  },
};

export function LevelSelectView({
  game,
  allGames,
  progress,
  onBackToLibrary,
  onSwitchGame,
  onPlayLevel,
}: LevelSelectViewProps) {
  const [diffFilter, setDiffFilter] = useState<'All' | Difficulty>('All');

  useEffect(() => {
    setDiffFilter('All');
  }, [game.id]);

  const solvedCount = game.levels.filter((l) =>
    Boolean(progress.completedLevels[l.id])
  ).length;
  const totalStars = game.levels.reduce(
    (acc, l) => acc + (progress.completedLevels[l.id]?.stars ?? 0),
    0
  );
  const maxStars = game.levels.length * 3;
  const pct = Math.round((solvedCount / game.levels.length) * 100);

  const visibleTiers = diffFilter === 'All' ? TIER_ORDER : [diffFilter];

  const nextUnlockedLevel =
    game.levels.find(
      (l) =>
        isLevelUnlocked(game.levels, l.levelNumber, progress.completedLevels) &&
        !progress.completedLevels[l.id]
    ) ?? game.levels[0];

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 space-y-8">
      {/* Top Navigation & Dedicated Game Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => {
            soundFX.playClick();
            onBackToLibrary();
          }}
          className="inline-flex items-center gap-2 rounded-xl border border-white/[0.08] bg-[#0B1224] hover:border-blue-500/50 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-200 hover:text-white transition-all whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Games
        </button>

        <div
          role="tablist"
          aria-label="Switch dedicated game page"
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl border border-white/[0.08] bg-[#0B1224]"
        >
          {allGames.map((g) => {
            const active = g.id === game.id;
            return (
              <button
                key={g.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  if (g.id === game.id) return;
                  soundFX.playClick();
                  onSwitchGame(g.id);
                }}
                className={`relative px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="level-game-switcher-tab"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 shadow-sm shadow-indigo-950/50"
                  />
                )}
                <span className="relative z-10">{g.title}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Dedicated Game Banner Header */}
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="relative grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch rounded-3xl border border-white/[0.08] bg-gradient-to-br from-[#0B1328] via-[#091022] to-[#0D112B] overflow-hidden shadow-2xl shadow-black/30"
      >
        <div
          aria-hidden="true"
          className="cq-grid-pattern pointer-events-none absolute inset-0 opacity-25"
        />
        <div className="relative lg:col-span-8 p-6 sm:p-8 flex flex-col justify-center">
          <div className="flex flex-wrap items-center gap-2 text-xs text-blue-300 mb-2 tabular-nums">
            <span>{game.category}</span>
            <span aria-hidden="true">·</span>
            <span>
              {solvedCount}/{game.levels.length} Solved ({pct}%)
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 text-amber-300">
              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
              {totalStars}/{maxStars} Stars
            </span>
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-white mb-2">
            {game.title}
          </h1>
          <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-2xl mb-3">
            {game.description}
          </p>
          <p className="text-xs sm:text-sm text-slate-400 mb-5">
            How to Play: {game.howToPlay}
          </p>

          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                onPlayLevel(nextUnlockedLevel);
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 hover:-translate-y-0.5 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-950/50 transition-all whitespace-nowrap shrink-0"
            >
              <Play className="w-4 h-4" />
              {progress.completedLevels[nextUnlockedLevel.id]
                ? `Replay Level ${nextUnlockedLevel.levelNumber}`
                : `Play Level ${nextUnlockedLevel.levelNumber}: ${nextUnlockedLevel.title}`}
            </button>

            <div className="flex-1 min-w-[180px] max-w-xs">
              <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5 tabular-nums">
                <span>Game Mastery</span>
                <span>{pct}%</span>
              </div>
              <div className="h-2 rounded-full bg-slate-800/90 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-blue-500 via-indigo-500 to-purple-500 transition-all duration-300"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-4 relative min-h-[190px] bg-[#080D1B] overflow-hidden">
          <GameImage
            src={game.imagePath}
            alt={game.title}
            fallbackTitle={game.title}
            className="w-full h-full object-cover"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#091022]/80 via-transparent to-transparent lg:bg-gradient-to-r lg:from-[#091022]/70 lg:via-transparent"
          />
        </div>
      </motion.section>

      {/* Visual Progression Level Map */}
      <section
        aria-labelledby="level-map-heading"
        className="rounded-2xl border border-white/[0.08] bg-[#0B1224] p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div className="flex items-center gap-2">
            <Map className="w-4 h-4 text-blue-400" />
            <h2
              id="level-map-heading"
              className="font-display text-lg font-semibold text-white"
            >
              Visual Level Map (20 Levels)
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              Completed
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Play className="w-3.5 h-3.5 text-blue-400" />
              Unlocked
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-slate-500" />
              Locked
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {TIER_ORDER.map((tier) => {
            const tierLevels = game.levels.filter((l) => l.difficulty === tier);
            const tierSolved = tierLevels.filter((l) =>
              Boolean(progress.completedLevels[l.id])
            ).length;

            return (
              <div
                key={tier}
                className="rounded-xl border border-white/[0.07] bg-[#0E1730] p-4"
              >
                <div className="flex items-center justify-between text-xs mb-3">
                  <button
                    type="button"
                    onClick={() => {
                      soundFX.playClick();
                      setDiffFilter(tier);
                    }}
                    className="font-display font-semibold text-white hover:text-blue-300 transition-colors"
                  >
                    {tier} · {TIER_META[tier].range}
                  </button>
                  <span className="font-mono text-slate-400 tabular-nums">
                    {tierSolved}/{tierLevels.length}
                  </span>
                </div>

                {/* Connected Nodes */}
                <div className="flex items-center justify-between gap-1.5">
                  {tierLevels.map((lvl, idx) => {
                    const record = progress.completedLevels[lvl.id];
                    const unlocked = isLevelUnlocked(
                      game.levels,
                      lvl.levelNumber,
                      progress.completedLevels
                    );
                    const completed = Boolean(record);

                    return (
                      <div key={lvl.id} className="flex items-center flex-1 last:flex-none">
                        <button
                          type="button"
                          disabled={!unlocked}
                          title={
                            unlocked
                              ? `Level ${lvl.levelNumber}: ${lvl.title}`
                              : `Locked — Complete Level ${lvl.levelNumber - 1} first`
                          }
                          onClick={() => {
                            if (!unlocked) return;
                            soundFX.playClick();
                            onPlayLevel(lvl);
                          }}
                          className={`w-10 h-10 rounded-lg border font-mono text-xs font-semibold flex flex-col items-center justify-center transition-all shrink-0 tabular-nums ${
                            completed
                              ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200 hover:border-emerald-400 hover:-translate-y-0.5'
                              : unlocked
                              ? 'border-blue-500 bg-blue-500/20 text-white ring-2 ring-indigo-500/30 hover:bg-blue-500/30 hover:-translate-y-0.5'
                              : 'border-slate-800 bg-[#070B16] text-slate-600 cursor-not-allowed'
                          }`}
                        >
                          {unlocked ? (
                            <>
                              <span>{lvl.levelNumber}</span>
                              {completed && (
                                <span className="text-[9px] text-amber-300 leading-none">
                                  {'★'.repeat(record.stars)}
                                </span>
                              )}
                            </>
                          ) : (
                            <Lock className="w-3.5 h-3.5" />
                          )}
                        </button>
                        {idx < tierLevels.length - 1 && (
                          <div
                            aria-hidden="true"
                            className={`h-0.5 flex-1 mx-1 rounded ${
                              completed ? 'bg-emerald-500/50' : 'bg-slate-800'
                            }`}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Difficulty Filter Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="font-display text-xl font-semibold text-white">
          Challenges by Difficulty ({diffFilter === 'All' ? 20 : 5})
        </h2>
        <div
          role="tablist"
          aria-label="Filter levels by difficulty"
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl border border-white/[0.08] bg-[#0B1224]"
        >
          {DIFFICULTIES.map((diff) => {
            const active = diffFilter === diff;
            return (
              <button
                key={diff}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  soundFX.playClick();
                  setDiffFilter(diff);
                }}
                className={`relative px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="level-difficulty-filter-tab"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 shadow-sm shadow-indigo-950/50"
                  />
                )}
                <span className="relative z-10">{diff}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Four Difficulty Groups */}
      <div className="space-y-8">
        {visibleTiers.map((tier, tierIdx) => {
          const tierLevels = game.levels.filter((l) => l.difficulty === tier);
          const tierSolved = tierLevels.filter((l) =>
            Boolean(progress.completedLevels[l.id])
          ).length;

          return (
            <section key={tier} className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-800/80 pb-2.5">
                <div>
                  <h3 className="font-display text-lg font-semibold text-white">
                    0{diffFilter === 'All' ? tierIdx + 1 : TIER_ORDER.indexOf(tier) + 1}. {tier} · {TIER_META[tier].range}
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {TIER_META[tier].summary}
                  </p>
                </div>
                <span className="font-mono text-xs text-indigo-300 tabular-nums">
                  {tierSolved}/{tierLevels.length} Cleared
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {tierLevels.map((level) => {
                  const record = progress.completedLevels[level.id];
                  const isCompleted = Boolean(record);
                  const unlocked = isLevelUnlocked(
                    game.levels,
                    level.levelNumber,
                    progress.completedLevels
                  );
                  const bestScore = record
                    ? record.bestScore ??
                      calculateLevelScore(record.stars, record.bestTimeSec)
                    : null;

                  return (
                    <div
                      key={level.id}
                      className={`flex flex-col justify-between rounded-2xl border p-5 transition-all duration-200 ${
                        isCompleted
                          ? 'border-emerald-500/35 bg-[#0D162E] hover:border-emerald-400/50 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-emerald-950/30'
                          : unlocked
                          ? 'border-white/[0.1] bg-[#0B1224] hover:border-blue-500/60 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-indigo-950/30'
                          : 'border-white/[0.05] bg-[#080E1D] opacity-75'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 text-xs mb-2.5">
                          <span className="font-mono text-slate-400 tabular-nums">
                            Level {String(level.levelNumber).padStart(2, '0')} · {level.difficulty}
                          </span>
                          {isCompleted && record ? (
                            <span className="inline-flex items-center gap-1 text-emerald-400 font-medium tabular-nums">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Score {bestScore}/100
                            </span>
                          ) : unlocked ? (
                            <span className="text-blue-300 font-mono tabular-nums">
                              +{level.xpReward} XP
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-slate-500 font-medium">
                              <Lock className="w-3.5 h-3.5" />
                              Locked
                            </span>
                          )}
                        </div>

                        <h4 className="font-display text-lg font-semibold text-white mb-1">
                          {level.title}
                        </h4>
                        <p className="text-xs text-slate-400 mb-4">{level.topic}</p>
                      </div>

                      <div className="pt-3.5 border-t border-slate-800/80 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-1" aria-label="Stars earned">
                          {[1, 2, 3].map((idx) => (
                            <Star
                              key={idx}
                              className={`w-4 h-4 ${
                                record && idx <= record.stars
                                  ? 'fill-amber-400 text-amber-400'
                                  : 'text-slate-700'
                              }`}
                            />
                          ))}
                          {record && (
                            <span className="ml-1.5 text-xs font-mono text-slate-400 tabular-nums">
                              {record.bestTimeSec}s · +{record.xpEarned} XP
                            </span>
                          )}
                        </div>

                        {unlocked ? (
                          <button
                            type="button"
                            onClick={() => {
                              soundFX.playClick();
                              onPlayLevel(level);
                            }}
                            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold text-white transition-all whitespace-nowrap shrink-0 ${
                              isCompleted
                                ? 'bg-[#162244] hover:bg-indigo-600'
                                : 'bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500'
                            }`}
                          >
                            <Play className="w-3.5 h-3.5" />
                            {isCompleted ? 'Replay' : 'Play'}
                          </button>
                        ) : (
                          <span className="text-xs text-slate-500">
                            Solve Level {level.levelNumber - 1}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
