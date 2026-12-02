import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameMeta, LevelConfig } from '../types/game';
import type {
  TutorChatMessage,
  TutorMode,
  TutorPlayerAnswerState,
  TutorRequestPayload,
} from '../types/tutor';
import type { LevelCompletionResult } from '../components/games/GameShell';
import { askAiTutorApi } from '../lib/tutorApi';

function makeMsgId(): string {
  return `tutor_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

const MODE_USER_LABELS: Record<Exclude<TutorMode, 'follow_up' | 'post_solve'>, string> = {
  hint: 'Give me a spoiler-free hint for this level.',
  explain_mistake: 'Explain why my current attempt or answer is wrong.',
  explain_concept: 'Explain the C programming concept here in simple terms with an example.',
};

export interface PostSolveTutorState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  text?: string;
  error?: string;
}

export function useAiTutor({
  game,
  level,
  resetSignal,
  playerAnswer,
  completionResult,
  elapsedSec,
}: {
  game: GameMeta;
  level: LevelConfig;
  resetSignal: number;
  playerAnswer: TutorPlayerAnswerState;
  completionResult: LevelCompletionResult | null;
  elapsedSec: number;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<TutorChatMessage[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [postSolve, setPostSolve] = useState<PostSolveTutorState>({ status: 'idle' });

  const abortRef = useRef<AbortController | null>(null);
  const postSolveAbortRef = useRef<AbortController | null>(null);
  const lastPayloadRef = useRef<{
    payload: TutorRequestPayload;
    userMessageId?: string;
  } | null>(null);
  const lastCompletedRef = useRef<LevelCompletionResult | null>(null);

  const cancelInFlight = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  // Reset conversation when switching level or triggering manual level retry/reset
  useEffect(() => {
    cancelInFlight();
    postSolveAbortRef.current?.abort();
    postSolveAbortRef.current = null;
    setMessages([]);
    setIsLoading(false);
    setError(null);
    setPostSolve({ status: 'idle' });
    lastPayloadRef.current = null;
    lastCompletedRef.current = null;
  }, [game.id, level.id, resetSignal, cancelInFlight]);

  const executeChatRequest = useCallback(
    async (payload: TutorRequestPayload, existingMessages: TutorChatMessage[]) => {
      cancelInFlight();
      const controller = new AbortController();
      abortRef.current = controller;
      setIsLoading(true);
      setError(null);
      lastPayloadRef.current = { payload };

      try {
        const res = await askAiTutorApi(payload, controller.signal);
        if (controller.signal.aborted) return;
        const assistantMsg: TutorChatMessage = {
          id: makeMsgId(),
          role: 'assistant',
          text: res.reply,
          mode: res.mode,
          createdAt: Date.now(),
        };
        setMessages([...existingMessages, assistantMsg]);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        const message =
          err instanceof Error
            ? err.message
            : 'Failed to contact the AI Coding Tutor.';
        setError(message);
      } finally {
        if (abortRef.current === controller) {
          setIsLoading(false);
        }
      }
    },
    [cancelInFlight]
  );

  const requestMode = useCallback(
    (mode: Exclude<TutorMode, 'follow_up' | 'post_solve'>) => {
      const userText = MODE_USER_LABELS[mode];
      const userMsg: TutorChatMessage = {
        id: makeMsgId(),
        role: 'user',
        text: userText,
        mode,
        createdAt: Date.now(),
      };
      const nextMessages = [...messages, userMsg];
      setMessages(nextMessages);

      const history = messages.slice(-10).map((m) => ({ role: m.role, text: m.text }));
      void executeChatRequest(
        {
          gameId: game.id,
          levelId: level.id,
          mode,
          isSolved: Boolean(completionResult),
          playerAnswer,
          history,
        },
        nextMessages
      );
    },
    [messages, game.id, level.id, completionResult, playerAnswer, executeChatRequest]
  );

  const sendFollowUp = useCallback(
    (question: string) => {
      const trimmed = question.trim();
      if (!trimmed) return;
      const userMsg: TutorChatMessage = {
        id: makeMsgId(),
        role: 'user',
        text: trimmed,
        mode: 'follow_up',
        createdAt: Date.now(),
      };
      const nextMessages = [...messages, userMsg];
      setMessages(nextMessages);

      const history = messages.slice(-10).map((m) => ({ role: m.role, text: m.text }));
      void executeChatRequest(
        {
          gameId: game.id,
          levelId: level.id,
          mode: 'follow_up',
          isSolved: Boolean(completionResult),
          playerAnswer,
          question: trimmed,
          history,
        },
        nextMessages
      );
    },
    [messages, game.id, level.id, completionResult, playerAnswer, executeChatRequest]
  );

  const retryLastChat = useCallback(() => {
    const last = lastPayloadRef.current;
    if (!last) return;
    void executeChatRequest(last.payload, messages);
  }, [executeChatRequest, messages]);

  const openTutor = useCallback(
    (autoMode?: Exclude<TutorMode, 'follow_up' | 'post_solve'>) => {
      setIsOpen(true);
      if (autoMode) {
        requestMode(autoMode);
      } else if (
        completionResult &&
        messages.length === 0 &&
        postSolve.status === 'ready' &&
        postSolve.text
      ) {
        setMessages([
          {
            id: makeMsgId(),
            role: 'assistant',
            text: postSolve.text,
            mode: 'post_solve',
            createdAt: Date.now(),
          },
        ]);
      }
    },
    [requestMode, completionResult, messages.length, postSolve]
  );

  const closeTutor = useCallback(() => {
    setIsOpen(false);
  }, []);

  const clearChat = useCallback(() => {
    cancelInFlight();
    setMessages([]);
    setError(null);
    setIsLoading(false);
    lastPayloadRef.current = null;
  }, [cancelInFlight]);

  const fetchPostSolveSummary = useCallback(
    async (result: LevelCompletionResult) => {
      postSolveAbortRef.current?.abort();
      const controller = new AbortController();
      postSolveAbortRef.current = controller;
      setPostSolve({ status: 'loading' });

      try {
        const res = await askAiTutorApi(
          {
            gameId: game.id,
            levelId: level.id,
            mode: 'post_solve',
            isSolved: true,
            playerAnswer,
            stats: {
              stars: result.stars,
              mistakes: result.mistakes,
              elapsedSec: result.elapsedSec ?? elapsedSec,
            },
          },
          controller.signal
        );
        if (controller.signal.aborted) return;
        setPostSolve({ status: 'ready', text: res.reply });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        const message =
          err instanceof Error ? err.message : 'Unable to load AI takeaway.';
        setPostSolve({ status: 'error', error: message });
      }
    },
    [game.id, level.id, playerAnswer, elapsedSec]
  );

  // Automatically fetch a concise post-solve explanation once per completionResult
  useEffect(() => {
    if (!completionResult) {
      lastCompletedRef.current = null;
      return;
    }
    if (lastCompletedRef.current === completionResult) return;
    lastCompletedRef.current = completionResult;
    void fetchPostSolveSummary(completionResult);
  }, [completionResult, fetchPostSolveSummary]);

  const retryPostSolve = useCallback(() => {
    if (completionResult) {
      void fetchPostSolveSummary(completionResult);
    }
  }, [completionResult, fetchPostSolveSummary]);

  return {
    isOpen,
    openTutor,
    closeTutor,
    messages,
    isLoading,
    error,
    requestMode,
    sendFollowUp,
    retryLastChat,
    clearChat,
    postSolve,
    retryPostSolve,
  };
}
