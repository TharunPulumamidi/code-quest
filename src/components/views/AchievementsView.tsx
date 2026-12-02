import { useState } from 'react';
import { motion } from 'motion/react';
import { Award, CheckCircle2, Lock } from 'lucide-react';
import { ACHIEVEMENTS } from '../../data/achievementsData';
import { PlayerProgress } from '../../types/game';
import { soundFX } from '../../utils/sound';

interface AchievementsViewProps {
  progress: PlayerProgress;
}

type AchFilter = 'all' | 'unlocked' | 'locked';

export function AchievementsView({ progress }: AchievementsViewProps) {
  const [filter, setFilter] = useState<AchFilter>('all');

  const unlockedSet = new Set(progress.unlockedAchievements);
  const unlockedCount = unlockedSet.size;
  const completionPct = Math.round((unlockedCount / ACHIEVEMENTS.length) * 100);

  const filtered = ACHIEVEMENTS.filter((ach) => {
    const isUnlocked = unlockedSet.has(ach.id);
    if (filter === 'unlocked') return isUnlocked;
    if (filter === 'locked') return !isUnlocked;
    return true;
  });

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-white">
            Achievements
          </h1>
          <p className="text-sm sm:text-base text-slate-400 mt-1.5 tabular-nums">
            {unlockedCount} of {ACHIEVEMENTS.length} milestones unlocked ({completionPct}%) · Bonus XP awarded automatically on unlock.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-xl border border-white/[0.08] bg-[#0B1224]">
          {(
            [
              { id: 'all', label: 'All Badges' },
              { id: 'unlocked', label: 'Unlocked' },
              { id: 'locked', label: 'In Progress' },
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  soundFX.playClick();
                  setFilter(tab.id);
                }}
                className={`relative px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="achievements-filter-tab"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-gradient-to-r from-indigo-600 to-blue-600 shadow-sm shadow-indigo-950/50"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] p-10 text-center text-sm text-slate-400">
          No achievements match the selected filter yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filtered.map((ach) => {
            const unlocked = unlockedSet.has(ach.id);
            const pct = Math.round(ach.progressRatio(progress) * 100);

            return (
              <motion.article
                key={ach.id}
                whileHover={{ y: -2 }}
                transition={{ duration: 0.16 }}
                className={`rounded-2xl border p-6 transition-colors ${
                  unlocked
                    ? 'border-indigo-500/40 bg-[#0D162E] hover:border-indigo-400/60 shadow-lg shadow-indigo-950/20'
                    : 'border-white/[0.08] bg-[#0B1224] hover:border-white/[0.15]'
                }`}
              >
                <div className="flex items-start justify-between gap-4 mb-3">
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                        unlocked
                          ? 'bg-gradient-to-br from-indigo-500 to-blue-600 text-white shadow-md shadow-indigo-950/50'
                          : 'bg-slate-800/80 text-slate-500'
                      }`}
                    >
                      {unlocked ? (
                        <Award className="w-5 h-5" />
                      ) : (
                        <Lock className="w-5 h-5" />
                      )}
                    </div>
                    <div>
                      <div className="text-xs text-slate-400 tabular-nums">
                        {ach.category} · +{ach.xpBonus} XP Bonus
                      </div>
                      <h2 className="font-display text-lg font-semibold text-white">
                        {ach.title}
                      </h2>
                    </div>
                  </div>

                  {unlocked ? (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 shrink-0">
                      <CheckCircle2 className="w-4 h-4" />
                      Unlocked
                    </span>
                  ) : (
                    <span className="text-xs font-mono text-slate-400 tabular-nums shrink-0">
                      {ach.progressLabel(progress)}
                    </span>
                  )}
                </div>

                <p className="text-sm text-slate-300 leading-relaxed mb-4">
                  {ach.description}
                </p>

                <div className="h-1.5 rounded-full bg-slate-800/90 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      unlocked
                        ? 'bg-emerald-400'
                        : 'bg-gradient-to-r from-indigo-500 to-blue-500'
                    }`}
                    style={{ width: `${unlocked ? 100 : pct}%` }}
                  />
                </div>
              </motion.article>
            );
          })}
        </div>
      )}
    </div>
  );
}
