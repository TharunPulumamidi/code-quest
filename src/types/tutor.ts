import type { GameId } from './game';

export type TutorMode =
  | 'hint'
  | 'explain_mistake'
  | 'explain_concept'
  | 'post_solve'
  | 'follow_up';

export interface TutorPlayerAnswerState {
  // Bug Hunter
  selectedLineNumber?: number | null;
  wrongLineNumbers?: number[];
  selectedFixCode?: string | null;
  wrongFixCodes?: string[];
  lastFixFeedback?: string | null;
  // Output Master
  predictedOutput?: string;
  wrongOutputs?: string[];
  revealedTraceSteps?: number;
  // Code Jumble
  assembledLines?: string[];
  wrongLinePositions?: number[];
  // Missing Code
  filledBlanks?: Record<string, string>;
  wrongBlankLabels?: string[];
  // Algorithm Escape
  programSummary?: string[];
  crashCoord?: string | null;
  lastError?: string | null;
}

export interface TutorChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  mode?: TutorMode;
  createdAt: number;
}

export interface TutorSolveStats {
  mistakes?: number;
  elapsedSec?: number;
  stars?: number;
}

export interface TutorRequestPayload {
  gameId: GameId;
  levelId: string;
  mode: TutorMode;
  isSolved: boolean;
  playerAnswer?: TutorPlayerAnswerState;
  question?: string;
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
  stats?: TutorSolveStats;
}

export interface TutorResponsePayload {
  ok: true;
  reply: string;
  mode: TutorMode;
  model: string;
}
