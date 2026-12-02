import { useState } from 'react';
import { motion } from 'motion/react';
import { ArrowLeft, ArrowRight, Star } from 'lucide-react';
import { Difficulty, GameCategory, GameMeta, PlayerProgress } from '../../types/game';
import { GameImage } from '../ui/GameImage';
import { isLevelUnlocked } from '../../hooks/usePlayerProgress';
import { soundFX } from '../../utils/sound';

interface GameLibraryViewProps {
  games: GameMeta[];
  progress: PlayerProgress;
  onSelectGame: (gameId: GameMeta['id']) => void;
  onBackHome?: () => void;
}

const CATEGORIES: Array<'All' | GameCategory> = [
  'All',
  'Debugging',
  'Tracing',
  'Syntax & Logic',
  'Algorithms',
];

const TIERS: Difficulty[] = ['Beginner', 'Easy', 'Intermediate', 'Advanced'];

export function GameLibraryView({
  games,
  progress,
  onSelectGame,
  onBackHome,
}: GameLibraryViewProps) {
  const [filter, setFilter] = useState<'All' | GameCategory>('All');

  const visibleGames =
    filter === 'All' ? games : games.filter((g) => g.category === filter);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      {onBackHome && (
        <button
          type="button"
          onClick={() => {
            soundFX.playClick();
            onBackHome();
          }}
          className="inline-flex items-center gap-2 rounded-xl border border-white/[0.09] bg-[#0B1224] hover:border-blue-400/50 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-200 hover:text-white transition-colors mb-6 whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Home
        </button>
      )}

      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-white">
            Game Library
          </h1>
          <p className="text-sm sm:text-base text-slate-400 mt-1.5">
            Choose from 5 dedicated C coding games — 20 levels each (100 total levels across 4 difficulty tiers).
          </p>
        </div>

        {/* Interactive Category Segmented Filter */}
        <div
          role="tablist"
          aria-label="Filter games by category"
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl border border-white/[0.08] bg-[#0B1224]"
        >
          {CATEGORIES.map((cat) => {
            const active = filter === cat;
            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  soundFX.playClick();
                  setFilter(cat);
                }}
                className={`relative px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="library-category-tab"
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute inset-0 rounded-lg bg-gradient-to-r from-indigo-600 to-blue-600"
                  />
                )}
                <span className="relative z-10">{cat}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-6">
        {visibleGames.map((game) => {
          const solved = game.levels.filter((l) =>
            Boolean(progress.completedLevels[l.id])
          ).length;
          const pct = Math.round((solved / game.levels.length) * 100);
          const earnedStars = game.levels.reduce(
            (sum, l) => sum + (progress.completedLevels[l.id]?.stars ?? 0),
            0
          );
          const totalXpAvailable = game.levels.reduce(
            (sum, l) => sum + l.xpReward,
            0
          );
          const nextLevel =
            game.levels.find(
              (l) =>
                isLevelUnlocked(
                  game.levels,
                  l.levelNumber,
                  progress.completedLevels
                ) && !progress.completedLevels[l.id]
            ) ?? null;

          return (
            <motion.article
              key={game.id}
              whileHover={{ y: -2 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="group grid grid-cols-1 md:grid-cols-12 rounded-2xl border border-white/[0.08] bg-[#0B1224] overflow-hidden hover:border-indigo-400/45 hover:shadow-xl hover:shadow-indigo-950/30 transition-all duration-200"
            >
              <div className="md:col-span-4 relative aspect-[4/3] md:aspect-auto overflow-hidden bg-[#070B16]">
                <GameImage
                  src={game.imagePath}
                  alt={game.title}
                  fallbackTitle={game.title}
                  className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-300"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-[#0B1224]/80 via-transparent to-transparent md:bg-gradient-to-r md:from-transparent md:to-[#0B1224]/30"
                />
              </div>

              <div className="md:col-span-8 p-6 sm:p-8 flex flex-col justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mb-2">
                    <span className="text-blue-300 font-medium">{game.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{game.levels.length} Levels</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{totalXpAvailable} Base XP</span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 text-amber-300 tabular-nums font-medium">
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                      {earnedStars}/{game.levels.length * 3} Stars
                    </span>
                  </div>

                  <h2 className="font-display text-2xl font-bold text-white mb-1 group-hover:text-blue-200 transition-colors">
                    {game.title}
                  </h2>
                  <p className="text-sm font-medium text-indigo-300 mb-3">
                    {game.subtitle}
                  </p>
                  <p className="text-sm text-slate-300 leading-relaxed mb-4">
                    {game.description}
                  </p>
                  <p className="text-xs text-slate-400 leading-relaxed mb-4">
                    How to Play: {game.howToPlay}
                  </p>

                  {/* Real Difficulty Tier Progress Strip */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400 tabular-nums">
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
                          <span
                            className={
                              tierSolved === tierLevels.length
                                ? 'text-emerald-300 font-medium'
                                : 'text-slate-300 font-mono'
                            }
                          >
                            {tierSolved}/{tierLevels.length}
                          </span>
                        </span>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-6 pt-5 border-t border-white/[0.07] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex-1 max-w-sm">
                    <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5 tabular-nums">
                      <span>
                        {nextLevel
                          ? `Next: Level ${nextLevel.levelNumber} (${nextLevel.title})`
                          : 'All Levels Completed'}
                      </span>
                      <span className="font-mono text-slate-300">
                        {solved}/{game.levels.length} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-800/90 overflow-hidden">
                      <div
                        className={`h-full rounded-full bg-gradient-to-r ${game.accentGradient} transition-all duration-300`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      soundFX.playClick();
                      onSelectGame(game.id);
                    }}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 px-5 py-2.5 text-sm font-semibold text-white transition-all duration-150 shadow-md shadow-indigo-950/50 whitespace-nowrap shrink-0"
                  >
                    Open 20 Levels
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </motion.article>
          );
        })}
      </div>
    </div>
  );
}
