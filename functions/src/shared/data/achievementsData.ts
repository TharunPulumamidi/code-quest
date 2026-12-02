import { AchievementDefinition, PlayerProgress } from '../types/game';

const countByGame = (progress: PlayerProgress, gameId: string) =>
  Object.values(progress.completedLevels).filter((r) => r.gameId === gameId).length;

export const ACHIEVEMENTS: AchievementDefinition[] = [
  {
    id: 'first-compile',
    title: 'First Compile',
    description: 'Complete your very first C challenge in any game mode.',
    category: 'Progression',
    xpBonus: 50,
    checkUnlocked: (p) => Object.keys(p.completedLevels).length >= 1,
    progressLabel: (p) => `${Math.min(1, Object.keys(p.completedLevels).length)} / 1`,
    progressRatio: (p) => Math.min(1, Object.keys(p.completedLevels).length),
  },
  {
    id: 'five-solved',
    title: 'Syntax Explorer',
    description: 'Solve 5 total levels across the CODEQUEST library.',
    category: 'Progression',
    xpBonus: 100,
    checkUnlocked: (p) => Object.keys(p.completedLevels).length >= 5,
    progressLabel: (p) => `${Math.min(5, Object.keys(p.completedLevels).length)} / 5`,
    progressRatio: (p) => Math.min(1, Object.keys(p.completedLevels).length / 5),
  },
  {
    id: 'fifteen-solved',
    title: 'Memory Tactician',
    description: 'Solve 15 total C challenges across any combination of modes.',
    category: 'Progression',
    xpBonus: 200,
    checkUnlocked: (p) => Object.keys(p.completedLevels).length >= 15,
    progressLabel: (p) => `${Math.min(15, Object.keys(p.completedLevels).length)} / 15`,
    progressRatio: (p) => Math.min(1, Object.keys(p.completedLevels).length / 15),
  },
  {
    id: 'perfectionist',
    title: 'Zero-Warning Build',
    description: 'Earn 3 stars on 5 different levels without relying on hints.',
    category: 'Mastery',
    xpBonus: 150,
    checkUnlocked: (p) =>
      Object.values(p.completedLevels).filter((r) => r.stars === 3).length >= 5,
    progressLabel: (p) =>
      `${Math.min(5, Object.values(p.completedLevels).filter((r) => r.stars === 3).length)} / 5`,
    progressRatio: (p) =>
      Math.min(1, Object.values(p.completedLevels).filter((r) => r.stars === 3).length / 5),
  },
  {
    id: 'xp-500',
    title: 'Rising Compiler',
    description: 'Accumulate 500 total XP from solved puzzles and bonuses.',
    category: 'Mastery',
    xpBonus: 75,
    checkUnlocked: (p) => p.totalXp >= 500,
    progressLabel: (p) => `${Math.min(500, p.totalXp)} / 500 XP`,
    progressRatio: (p) => Math.min(1, p.totalXp / 500),
  },
  {
    id: 'bug-exterminator',
    title: 'Bug Exterminator',
    description: 'Clear 3 levels in Bug Hunter.',
    category: 'Mode Specialist',
    xpBonus: 120,
    checkUnlocked: (p) => countByGame(p, 'bug-hunter') >= 3,
    progressLabel: (p) => `${Math.min(3, countByGame(p, 'bug-hunter'))} / 3`,
    progressRatio: (p) => Math.min(1, countByGame(p, 'bug-hunter') / 3),
  },
  {
    id: 'output-oracle',
    title: 'Execution Oracle',
    description: 'Clear 3 levels in Output Master.',
    category: 'Mode Specialist',
    xpBonus: 120,
    checkUnlocked: (p) => countByGame(p, 'output-master') >= 3,
    progressLabel: (p) => `${Math.min(3, countByGame(p, 'output-master'))} / 3`,
    progressRatio: (p) => Math.min(1, countByGame(p, 'output-master') / 3),
  },
  {
    id: 'jumble-architect',
    title: 'Flow Architect',
    description: 'Clear 3 levels in Code Jumble.',
    category: 'Mode Specialist',
    xpBonus: 120,
    checkUnlocked: (p) => countByGame(p, 'code-jumble') >= 3,
    progressLabel: (p) => `${Math.min(3, countByGame(p, 'code-jumble'))} / 3`,
    progressRatio: (p) => Math.min(1, countByGame(p, 'code-jumble') / 3),
  },
  {
    id: 'keystone-coder',
    title: 'Keystone Coder',
    description: 'Clear 3 levels in Missing Code.',
    category: 'Mode Specialist',
    xpBonus: 120,
    checkUnlocked: (p) => countByGame(p, 'missing-code') >= 3,
    progressLabel: (p) => `${Math.min(3, countByGame(p, 'missing-code'))} / 3`,
    progressRatio: (p) => Math.min(1, countByGame(p, 'missing-code') / 3),
  },
  {
    id: 'escape-strategist',
    title: 'Maze Navigator',
    description: 'Clear 3 levels in Algorithm Escape.',
    category: 'Mode Specialist',
    xpBonus: 120,
    checkUnlocked: (p) => countByGame(p, 'algorithm-escape') >= 3,
    progressLabel: (p) => `${Math.min(3, countByGame(p, 'algorithm-escape'))} / 3`,
    progressRatio: (p) => Math.min(1, countByGame(p, 'algorithm-escape') / 3),
  },
  {
    id: 'halfway-hero',
    title: 'Halfway Compiler',
    description: 'Solve 50 total C challenges across the 100-level CODEQUEST library.',
    category: 'Progression',
    xpBonus: 350,
    checkUnlocked: (p) => Object.keys(p.completedLevels).length >= 50,
    progressLabel: (p) => `${Math.min(50, Object.keys(p.completedLevels).length)} / 50`,
    progressRatio: (p) => Math.min(1, Object.keys(p.completedLevels).length / 50),
  },
  {
    id: 'centurion-master',
    title: 'Centurion Architect',
    description: 'Complete all 100 C challenges across all five CODEQUEST games.',
    category: 'Mastery',
    xpBonus: 750,
    checkUnlocked: (p) => Object.keys(p.completedLevels).length >= 100,
    progressLabel: (p) => `${Math.min(100, Object.keys(p.completedLevels).length)} / 100`,
    progressRatio: (p) => Math.min(1, Object.keys(p.completedLevels).length / 100),
  },
];

export interface RankTier {
  level: number;
  title: string;
  minXp: number;
  nextXp: number;
}

export const RANK_TIERS: RankTier[] = [
  { level: 1, title: 'Novice Compiler', minXp: 0, nextXp: 300 },
  { level: 2, title: 'Syntax Scout', minXp: 300, nextXp: 700 },
  { level: 3, title: 'Pointer Ranger', minXp: 700, nextXp: 1300 },
  { level: 4, title: 'Memory Strategist', minXp: 1300, nextXp: 2100 },
  { level: 5, title: 'Kernel Architect', minXp: 2100, nextXp: 3200 },
  { level: 6, title: 'Grandmaster Coder', minXp: 3200, nextXp: 5000 },
];

export function getPlayerRank(xp: number): RankTier {
  for (let i = RANK_TIERS.length - 1; i >= 0; i--) {
    if (xp >= RANK_TIERS[i].minXp) {
      return RANK_TIERS[i];
    }
  }
  return RANK_TIERS[0];
}
