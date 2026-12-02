export type GameId =
  | 'bug-hunter'
  | 'output-master'
  | 'code-jumble'
  | 'missing-code'
  | 'algorithm-escape';

export type Difficulty = 'Beginner' | 'Easy' | 'Intermediate' | 'Advanced';

export type AppView =
  | 'home'
  | 'library'
  | 'levels'
  | 'play'
  | 'daily'
  | 'dashboard'
  | 'achievements'
  | 'leaderboard'
  | 'auth';

export type GameCategory = 'Debugging' | 'Tracing' | 'Syntax & Logic' | 'Algorithms';

export interface BugHunterFixOption {
  id: string;
  code: string;
  isCorrect: boolean;
  feedback: string;
}

export interface BugHunterLevelData {
  prompt: string;
  lines: string[];
  bugLineIndex: number; // 0-indexed
  bugLineHint: string;
  fixOptions: BugHunterFixOption[];
  expectedOutput: string;
  brokenOutput: string;
  explanation: string;
}

export interface OutputMasterLevelData {
  prompt: string;
  code: string;
  expectedOutput: string;
  acceptedAliases?: string[];
  quickChoices: string[];
  traceSteps: string[];
  explanation: string;
}

export interface CodeJumbleLevelData {
  prompt: string;
  correctLines: string[];
  hintFirstLine: string;
  simulatedOutput: string;
  explanation: string;
}

export interface MissingCodeBlank {
  id: string;
  correctToken: string;
  label: string;
}

export interface MissingCodeLevelData {
  prompt: string;
  // Each segment is either a string or { blankId: string }
  codeLines: Array<Array<string | { blankId: string }>>;
  blanks: MissingCodeBlank[];
  tokenBank: string[];
  hint?: string;
  testCaseDescription: string;
  expectedOutput: string;
  explanation: string;
}

export type Direction = 'N' | 'E' | 'S' | 'W';

export type EscapeCommandType =
  | 'move'
  | 'turn_left'
  | 'turn_right'
  | 'repeat_2'
  | 'repeat_3'
  | 'if_wall_turn_right'
  | 'if_wall_turn_left';

export interface EscapeCommandItem {
  uid: string;
  type: EscapeCommandType;
  body?: EscapeCommandType[]; // used inside repeat blocks
}

export interface AlgorithmEscapeLevelData {
  prompt: string;
  gridSize: number;
  start: { x: number; y: number; dir: Direction };
  exit: { x: number; y: number };
  walls: Array<{ x: number; y: number }>;
  keys: Array<{ x: number; y: number }>;
  parInstructions: number;
  maxInstructions: number;
  allowedCommands: EscapeCommandType[];
  hint: string;
  explanation: string;
}

export interface LevelConfig {
  id: string;
  gameId: GameId;
  levelNumber: number;
  title: string;
  topic: string;
  difficulty: Difficulty;
  xpReward: number;
  bugHunter?: BugHunterLevelData;
  outputMaster?: OutputMasterLevelData;
  codeJumble?: CodeJumbleLevelData;
  missingCode?: MissingCodeLevelData;
  algorithmEscape?: AlgorithmEscapeLevelData;
}

export interface GameMeta {
  id: GameId;
  title: string;
  subtitle: string;
  category: GameCategory;
  description: string;
  howToPlay: string;
  imagePath: string;
  accentGradient: string;
  levels: LevelConfig[];
}

export interface CompletedLevelRecord {
  levelId: string;
  gameId: GameId;
  stars: number; // 1 to 3
  bestTimeSec: number;
  bestScore?: number; // 0 to 100
  xpEarned: number;
  completedAt: string;
}

export interface ActivityEntry {
  id: string;
  gameId: GameId;
  levelTitle: string;
  xpEarned: number;
  stars: number;
  timestamp: string;
}

export type DailyMissionCategory = 'Speed' | 'Precision' | 'Mode' | 'Consistency';

export interface DailyMissionSolveEvent {
  gameId: GameId;
  levelId: string;
  stars: number;
  timeSec: number;
}

export interface DailyMissionDefinition {
  id: string;
  title: string;
  description: string;
  category: DailyMissionCategory;
  target: number;
  xpBonus: number;
  recommendedGameId?: GameId;
  evaluateSolve: (
    currentProgress: number,
    event: DailyMissionSolveEvent,
    nextModesToday: GameId[]
  ) => number;
}

export interface DailyMissionItemState {
  id: string;
  progress: number;
  target: number;
  completed: boolean;
}

export interface DailyMissionsState {
  date: string;
  items: DailyMissionItemState[];
  solvedToday: string[];
  modesToday: GameId[];
}

export interface PlayerProgress {
  playerName: string;
  totalXp: number;
  streakDays: number;
  lastActiveDateKey?: string;
  weeklyKey?: string;
  weeklyXp?: number;
  weeklySolvedCount?: number;
  perfectRuns: number;
  soundEnabled: boolean;
  completedLevels: Record<string, CompletedLevelRecord>;
  unlockedAchievements: string[];
  recentActivity: ActivityEntry[];
  dailyMissions?: DailyMissionsState;
}

export interface AchievementDefinition {
  id: string;
  title: string;
  description: string;
  category: 'Progression' | 'Mastery' | 'Mode Specialist';
  xpBonus: number;
  checkUnlocked: (progress: PlayerProgress) => boolean;
  progressLabel: (progress: PlayerProgress) => string;
  progressRatio: (progress: PlayerProgress) => number;
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  rankTitle: string;
  xp: number;
  solvedCount: number;
  streakDays: number;
  specialty: string;
  updatedAtMs?: number;
  isCurrentUser?: boolean;
}

export interface WeeklyLeaderboardEntry {
  id: string;
  name: string;
  rankTitle: string;
  weekKey: string;
  weeklyXp: number;
  weeklySolvedCount: number;
  streakDays: number;
  specialty: string;
  updatedAtMs?: number;
  isCurrentUser?: boolean;
}

export type LevelSubmissionProof =
  | {
      kind: 'bug-hunter';
      bugLineIndex: number;
      selectedFixId: string;
    }
  | {
      kind: 'output-master';
      answer: string;
    }
  | {
      kind: 'code-jumble';
      lines: string[];
    }
  | {
      kind: 'missing-code';
      filled: Record<string, string>;
    }
  | {
      kind: 'algorithm-escape';
      program: EscapeCommandItem[];
    };

export type DailyChallengeDifficulty = 'Easy' | 'Medium' | 'Hard';

export type DailyChallengeGameId =
  | 'bug-hunter'
  | 'output-master'
  | 'code-jumble'
  | 'missing-code';

export interface DailyChallengeConfig {
  id: string;
  challengeNumber: number;
  title: string;
  topic: string;
  difficulty: DailyChallengeDifficulty;
  xpReward: number;
  gameId: DailyChallengeGameId;
  bugHunter?: BugHunterLevelData;
  outputMaster?: OutputMasterLevelData;
  codeJumble?: CodeJumbleLevelData;
  missingCode?: MissingCodeLevelData;
}

export interface DailyChallengeCompletionRecord {
  dateKey: string;
  challengeId: string;
  title: string;
  topic: string;
  gameId: DailyChallengeGameId;
  difficulty: DailyChallengeDifficulty;
  xpEarned: number;
  stars: number;
  timeSec: number;
  mistakes: number;
  hintUsed: boolean;
  completedAt: string;
}

export interface DailyChallengeLeaderboardEntry {
  id: string;
  name: string;
  dailyChallengeXp: number;
  challengesCompleted: number;
  dailyStreak: number;
  lastCompletedDateKey: string;
  lastDifficulty: DailyChallengeDifficulty;
  bestTimeSec: number;
  isCurrentUser?: boolean;
}
