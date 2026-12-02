import {
  DailyMissionDefinition,
  DailyMissionItemState,
  DailyMissionSolveEvent,
  DailyMissionsState,
  GameId,
} from '../types/game';

export const DAILY_MISSIONS_COUNT = 3;

export const DAILY_MISSION_POOL: DailyMissionDefinition[] = [
  {
    id: 'speed-two',
    title: 'Speed Solver',
    description: 'Solve 2 levels in under 60 seconds each.',
    category: 'Speed',
    target: 2,
    xpBonus: 110,
    evaluateSolve: (current, event) => (event.timeSec < 60 ? current + 1 : current),
  },
  {
    id: 'lightning-one',
    title: 'Lightning Patch',
    description: 'Complete any coding challenge in under 30 seconds.',
    category: 'Speed',
    target: 1,
    xpBonus: 80,
    evaluateSolve: (current, event) => (event.timeSec < 30 ? current + 1 : current),
  },
  {
    id: 'perfect-one',
    title: 'Zero-Mistake Clear',
    description: 'Earn a 3-star rating on any challenge without hints.',
    category: 'Precision',
    target: 1,
    xpBonus: 85,
    evaluateSolve: (current, event) => (event.stars === 3 ? current + 1 : current),
  },
  {
    id: 'perfect-two',
    title: 'Precision Streak',
    description: 'Earn 3 stars on 2 different challenges today.',
    category: 'Precision',
    target: 2,
    xpBonus: 140,
    evaluateSolve: (current, event) => (event.stars === 3 ? current + 1 : current),
  },
  {
    id: 'daily-triple',
    title: 'Daily Triple',
    description: 'Solve 3 different challenges across any game mode.',
    category: 'Consistency',
    target: 3,
    xpBonus: 120,
    evaluateSolve: (current) => current + 1,
  },
  {
    id: 'mode-hopper',
    title: 'Cross-Training',
    description: 'Complete challenges in 2 different game modes today.',
    category: 'Consistency',
    target: 2,
    xpBonus: 100,
    evaluateSolve: (_current, _event, nextModesToday) => nextModesToday.length,
  },
  {
    id: 'mode-bug-hunter',
    title: 'Bug Squasher',
    description: 'Solve 1 Bug Hunter debugging challenge.',
    category: 'Mode',
    target: 1,
    xpBonus: 75,
    recommendedGameId: 'bug-hunter',
    evaluateSolve: (current, event) =>
      event.gameId === 'bug-hunter' ? current + 1 : current,
  },
  {
    id: 'mode-output-master',
    title: 'Execution Oracle',
    description: 'Solve 1 Output Master tracing challenge.',
    category: 'Mode',
    target: 1,
    xpBonus: 75,
    recommendedGameId: 'output-master',
    evaluateSolve: (current, event) =>
      event.gameId === 'output-master' ? current + 1 : current,
  },
  {
    id: 'mode-code-jumble',
    title: 'Flow Assembler',
    description: 'Solve 1 Code Jumble logic reordering challenge.',
    category: 'Mode',
    target: 1,
    xpBonus: 75,
    recommendedGameId: 'code-jumble',
    evaluateSolve: (current, event) =>
      event.gameId === 'code-jumble' ? current + 1 : current,
  },
  {
    id: 'mode-missing-code',
    title: 'Keystone Coder',
    description: 'Solve 1 Missing Code completion challenge.',
    category: 'Mode',
    target: 1,
    xpBonus: 75,
    recommendedGameId: 'missing-code',
    evaluateSolve: (current, event) =>
      event.gameId === 'missing-code' ? current + 1 : current,
  },
  {
    id: 'mode-algorithm-escape',
    title: 'Maze Pathfinder',
    description: 'Solve 1 Algorithm Escape maze challenge.',
    category: 'Mode',
    target: 1,
    xpBonus: 90,
    recommendedGameId: 'algorithm-escape',
    evaluateSolve: (current, event) =>
      event.gameId === 'algorithm-escape' ? current + 1 : current,
  },
];

const MISSION_MAP = new Map<string, DailyMissionDefinition>(
  DAILY_MISSION_POOL.map((m) => [m.id, m])
);

const VALID_GAME_IDS = new Set<GameId>([
  'bug-hunter',
  'output-master',
  'code-jumble',
  'missing-code',
  'algorithm-escape',
]);

export function getMissionDefinition(id: string): DailyMissionDefinition | undefined {
  return MISSION_MAP.get(id);
}

export function getTodayDateKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Authoritative UTC date key matching the Cloud Functions server reset policy (00:00:00Z).
 */
export function getTodayUtcDateKey(now: Date = new Date()): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getMissionDateKeyForPlayer(
  isAuthenticated: boolean,
  now: Date = new Date()
): string {
  return isAuthenticated ? getTodayUtcDateKey(now) : getTodayDateKey(now);
}

function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createSeededRng(seedStr: string): () => number {
  let a = hashSeed(seedStr) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleWithRng<T>(items: T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Randomly selects 3 distinct Daily Missions for the given calendar day and player seed.
 * Ensures variety by allowing at most 1 single-mode task and at least 2 general skill/speed/precision tasks.
 */
export function selectDailyMissions(
  dateKey: string,
  playerSalt = 'guest'
): DailyMissionDefinition[] {
  const rng = createSeededRng(`${dateKey}:${playerSalt}`);
  const shuffled = shuffleWithRng(DAILY_MISSION_POOL, rng);

  const selected: DailyMissionDefinition[] = [];
  let modeCount = 0;

  for (const mission of shuffled) {
    if (selected.length >= DAILY_MISSIONS_COUNT) break;
    if (mission.category === 'Mode') {
      if (modeCount >= 1) continue;
      modeCount += 1;
    }
    selected.push(mission);
  }

  return selected;
}

export function createDailyMissionsState(
  dateKey: string,
  playerSalt = 'guest'
): DailyMissionsState {
  const chosen = selectDailyMissions(dateKey, playerSalt);
  return {
    date: dateKey,
    items: chosen.map((m) => ({
      id: m.id,
      progress: 0,
      target: m.target,
      completed: false,
    })),
    solvedToday: [],
    modesToday: [],
  };
}

export function normalizeDailyMissionsState(
  raw: unknown,
  dateKey: string,
  playerSalt = 'guest'
): DailyMissionsState {
  if (!raw || typeof raw !== 'object') {
    return createDailyMissionsState(dateKey, playerSalt);
  }

  const candidate = raw as Partial<DailyMissionsState>;
  if (
    candidate.date !== dateKey ||
    !Array.isArray(candidate.items) ||
    candidate.items.length !== DAILY_MISSIONS_COUNT
  ) {
    return createDailyMissionsState(dateKey, playerSalt);
  }

  const seenIds = new Set<string>();
  const normalizedItems: DailyMissionItemState[] = [];

  for (const item of candidate.items) {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string') {
      return createDailyMissionsState(dateKey, playerSalt);
    }
    const def = MISSION_MAP.get(item.id);
    if (!def || seenIds.has(def.id)) {
      return createDailyMissionsState(dateKey, playerSalt);
    }
    seenIds.add(def.id);

    const rawProgress =
      typeof item.progress === 'number' && Number.isFinite(item.progress)
        ? Math.max(0, Math.min(def.target, Math.floor(item.progress)))
        : 0;
    const completed = Boolean(item.completed) || rawProgress >= def.target;

    normalizedItems.push({
      id: def.id,
      progress: completed ? def.target : rawProgress,
      target: def.target,
      completed,
    });
  }

  const solvedToday = Array.isArray(candidate.solvedToday)
    ? candidate.solvedToday
        .filter((s): s is string => typeof s === 'string' && s.length <= 64)
        .slice(0, 30)
    : [];

  const modesToday = Array.isArray(candidate.modesToday)
    ? Array.from(
        new Set(
          candidate.modesToday.filter(
            (g): g is GameId => typeof g === 'string' && VALID_GAME_IDS.has(g as GameId)
          )
        )
      ).slice(0, 5)
    : [];

  return {
    date: dateKey,
    items: normalizedItems,
    solvedToday,
    modesToday,
  };
}

export function applySolveToDailyMissions(params: {
  current: unknown;
  event: DailyMissionSolveEvent;
  dateKey: string;
  playerSalt?: string;
}): {
  nextState: DailyMissionsState;
  completedNow: DailyMissionDefinition[];
  bonusXp: number;
} {
  const base = normalizeDailyMissionsState(
    params.current,
    params.dateKey,
    params.playerSalt ?? 'guest'
  );

  const nextModesToday = base.modesToday.includes(params.event.gameId)
    ? base.modesToday
    : [...base.modesToday, params.event.gameId].slice(0, 5);

  const nextSolvedToday = [...base.solvedToday];
  const completedNow: DailyMissionDefinition[] = [];
  let bonusXp = 0;

  const nextItems = base.items.map((item) => {
    const def = MISSION_MAP.get(item.id);
    if (!def || item.completed) return item;

    const trackingKey = `${def.id}:${params.event.levelId}`;
    // Prevent repeating the exact same level to double-credit a multi-level mission
    if (nextSolvedToday.includes(trackingKey)) {
      return item;
    }

    const evaluated = def.evaluateSolve(item.progress, params.event, nextModesToday);
    const clampedProgress = Math.max(item.progress, Math.min(def.target, evaluated));

    if (clampedProgress === item.progress) {
      return item;
    }

    if (nextSolvedToday.length < 30) {
      nextSolvedToday.push(trackingKey);
    }

    const nowCompleted = clampedProgress >= def.target;
    if (nowCompleted) {
      completedNow.push(def);
      bonusXp += def.xpBonus;
    }

    return {
      id: item.id,
      progress: clampedProgress,
      target: def.target,
      completed: nowCompleted,
    };
  });

  return {
    nextState: {
      date: params.dateKey,
      items: nextItems,
      solvedToday: nextSolvedToday,
      modesToday: nextModesToday,
    },
    completedNow,
    bonusXp,
  };
}
