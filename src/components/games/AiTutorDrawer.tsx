import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  BookOpen,
  Bot,
  HelpCircle,
  Lightbulb,
  Loader2,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { GameMeta, LevelConfig } from '../../types/game';
import type { TutorChatMessage, TutorMode } from '../../types/tutor';
import { TutorMessageContent } from './TutorMessageContent';
import { soundFX } from '../../utils/sound';

interface AiTutorDrawerProps {
  isOpen: boolean;
  game: GameMeta;
  level: LevelConfig;
  isSolved: boolean;
  hasMistakeOrAttempt: boolean;
  messages: TutorChatMessage[];
  isLoading: boolean;
  error: string | null;
  onClose: () => void;
  onRequestMode: (mode: Exclude<TutorMode, 'follow_up' | 'post_solve'>) => void;
  onSendFollowUp: (question: string) => void;
  onRetry: () => void;
  onClearChat: () => void;
}

export function AiTutorDrawer({
  isOpen,
  game,
  level,
  isSolved,
  hasMistakeOrAttempt,
  messages,
  isLoading,
  error,
  onClose,
  onRequestMode,
  onSendFollowUp,
  onRetry,
  onClearChat,
}: AiTutorDrawerProps) {
  const [input, setInput] = useState('');
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const container = scrollRef.current;
    if (container) {
      container.scrollTop = container.scrollHeight;
    }
  }, [isOpen, messages, isLoading, error]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isLoading) return;
    soundFX.playClick();
    onSendFollowUp(trimmed);
    setInput('');
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[60] flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ai-tutor-title"
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
          />

          {/* Slide-over Panel */}
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 34 }}
            className="relative z-10 flex h-full w-full sm:w-[450px] md:w-[490px] flex-col border-l border-white/[0.1] bg-[#070D1D] shadow-2xl shadow-black/70"
          >
            {/* Header */}
            <div className="border-b border-white/[0.08] bg-[#0B1224] px-4 sm:px-5 py-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-violet-600 to-blue-600 text-white shadow-md shadow-indigo-950/60 shrink-0">
                    <Bot className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h2
                      id="ai-tutor-title"
                      className="font-display text-base sm:text-lg font-bold text-white flex items-center gap-2"
                    >
                      <span>AI Coding Tutor</span>
                    </h2>
                    <p className="text-xs text-slate-400 truncate">
                      {game.title} · Level {level.levelNumber}: {level.title}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {messages.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        soundFX.playClick();
                        onClearChat();
                      }}
                      disabled={isLoading}
                      title="Clear conversation"
                      aria-label="Clear tutor conversation"
                      className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-white/[0.08] bg-[#0D162E] text-slate-400 hover:text-white disabled:opacity-40 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close AI Tutor"
                    className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-white/[0.08] bg-[#0D162E] text-slate-400 hover:text-white transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Context & Spoiler-Guard Status */}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                <span>Topic: {level.topic} · {level.difficulty}</span>
                <span
                  className={`inline-flex items-center gap-1 font-medium ${
                    isSolved ? 'text-emerald-400' : 'text-indigo-300'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {isSolved ? 'Level Solved · Full Walkthrough' : 'Spoiler-Free Hint Mode'}
                </span>
              </div>

              {/* Quick Guided Actions */}
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => {
                    soundFX.playClick();
                    onRequestMode('hint');
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 disabled:opacity-45 px-3 py-2 text-xs font-semibold text-amber-200 transition-colors"
                >
                  <Lightbulb className="w-3.5 h-3.5 shrink-0" />
                  <span>Get Hint</span>
                </button>

                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => {
                    soundFX.playClick();
                    onRequestMode('explain_mistake');
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors disabled:opacity-45 ${
                    hasMistakeOrAttempt
                      ? 'border-rose-400/50 bg-rose-500/15 hover:bg-rose-500/25 text-rose-100'
                      : 'border-white/[0.1] bg-[#0F1832] hover:border-indigo-400/40 text-slate-200'
                  }`}
                >
                  <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>Explain Mistake</span>
                </button>

                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => {
                    soundFX.playClick();
                    onRequestMode('explain_concept');
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-indigo-400/30 bg-indigo-500/10 hover:bg-indigo-500/20 disabled:opacity-45 px-3 py-2 text-xs font-semibold text-indigo-200 transition-colors"
                >
                  <BookOpen className="w-3.5 h-3.5 shrink-0" />
                  <span>Concept + Example</span>
                </button>
              </div>
            </div>

            {/* Conversation Stream */}
            <div
              ref={scrollRef}
              className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4"
            >
              {messages.length === 0 && !isLoading && !error && (
                <div className="rounded-2xl border border-white/[0.08] bg-[#0B1224] p-5 space-y-3">
                  <div className="flex items-center gap-2 text-sm font-semibold text-white">
                    <Sparkles className="w-4 h-4 text-indigo-400 shrink-0" />
                    <span>Ready to help with {level.title}</span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                    I can read the active C code, your current selections or mistakes, and guide you step by step in beginner-friendly language without spoiling the answer.
                  </p>
                  <div className="space-y-1.5 text-xs text-slate-400 pt-1">
                    <p>• Tap <strong className="text-amber-200">Get Hint</strong> for a targeted nudge.</p>
                    <p>• Tap <strong className="text-rose-200">Explain Mistake</strong> after a wrong attempt to see why C behaves differently.</p>
                    <p>• Tap <strong className="text-indigo-200">Concept + Example</strong> or ask any follow-up question below.</p>
                  </div>
                </div>
              )}

              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[92%] rounded-2xl px-4 py-3 ${
                      msg.role === 'user'
                        ? 'bg-gradient-to-r from-indigo-600 to-blue-600 text-white text-xs sm:text-sm shadow-md shadow-indigo-950/50'
                        : 'border border-white/[0.08] bg-[#0B1224] text-slate-100 w-full'
                    }`}
                  >
                    {msg.role === 'assistant' ? (
                      <TutorMessageContent text={msg.text} />
                    ) : (
                      <p className="leading-relaxed whitespace-pre-wrap break-words">
                        {msg.text}
                      </p>
                    )}
                  </div>
                </div>
              ))}

              {isLoading && (
                <div className="rounded-2xl border border-indigo-500/25 bg-[#0B1224] px-4 py-3.5 flex items-center gap-3 text-xs sm:text-sm text-indigo-200">
                  <Loader2 className="w-4 h-4 animate-spin text-indigo-400 shrink-0" />
                  <span>Analyzing your C code and attempt...</span>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs sm:text-sm text-rose-200 space-y-2.5"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <span className="leading-relaxed">{error}</span>
                  </div>
                  <button
                    type="button"
                    onClick={onRetry}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-500/20 hover:bg-rose-500/30 px-3 py-1.5 text-xs font-semibold text-white transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Retry Request
                  </button>
                </div>
              )}
            </div>

            {/* Follow-up Question Input */}
            <form
              onSubmit={handleSubmit}
              className="border-t border-white/[0.08] bg-[#0B1224] p-3.5 sm:p-4 space-y-2"
            >
              <div className="flex items-end gap-2">
                <textarea
                  ref={inputRef}
                  rows={2}
                  maxLength={600}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSubmit(e);
                    }
                  }}
                  placeholder="Ask a follow-up question (e.g., 'Why does *p change x?' or 'Show me a loop example')..."
                  className="flex-1 resize-none rounded-xl border border-white/[0.1] bg-[#060A15] px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                />
                <button
                  type="submit"
                  disabled={!input.trim() || isLoading}
                  aria-label="Send question to AI Tutor"
                  className="inline-flex items-center justify-center h-11 w-11 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 disabled:opacity-40 text-white transition-all shrink-0"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span>AI Tutor does not affect XP or stars</span>
                <span className="tabular-nums">{input.length}/600</span>
              </div>
            </form>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
