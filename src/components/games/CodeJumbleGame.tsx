import { useState, useEffect } from 'react';
import {
  ArrowUp,
  ArrowDown,
  X,
  Play,
  Lightbulb,
  AlertTriangle,
  Shuffle,
  Check,
  RotateCcw,
  Bot,
} from 'lucide-react';
import { LevelConfig } from '../../types/game';
import type { TutorMode, TutorPlayerAnswerState } from '../../types/tutor';
import { LevelCompletionResult } from './GameShell';
import { soundFX } from '../../utils/sound';
import { WrongSubmissionType } from '../../lib/rewardApi';
import { deterministicShuffle, LineToken } from '../../utils/shuffle';

interface CodeJumbleGameProps {
  level: LevelConfig;
  elapsedSec: number;
  resetSignal: number;
  serverMistakes?: number;
  onHintUsed: () => void;
  onIncorrectSubmission?: (type: WrongSubmissionType) => void;
  onTutorContextChange?: (state: TutorPlayerAnswerState) => void;
  onAskAiTutor?: (mode?: Exclude<TutorMode, 'follow_up' | 'post_solve'>) => void;
  onComplete: (result: Omit<LevelCompletionResult, 'xpGained'>) => void;
}

export function CodeJumbleGame({
  level,
  resetSignal,
  serverMistakes,
  onHintUsed,
  onIncorrectSubmission,
  onTutorContextChange,
  onAskAiTutor,
  onComplete,
}: CodeJumbleGameProps) {
  const data = level.codeJumble!;
  const [bank, setBank] = useState<LineToken[]>(() =>
    deterministicShuffle(data.correctLines, level.id)
  );
  const [assembled, setAssembled] = useState<LineToken[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [wrongLineIndices, setWrongLineIndices] = useState<number[]>([]);
  const [checkedAttempt, setCheckedAttempt] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [attempts, setAttempts] = useState(0);
  const [solved, setSolved] = useState(false);

  useEffect(() => {
    setBank(deterministicShuffle(data.correctLines, level.id));
    setAssembled([]);
    setErrorMsg(null);
    setWrongLineIndices([]);
    setCheckedAttempt(false);
    setShowHint(false);
    setAttempts(0);
    setSolved(false);
  }, [level.id, resetSignal, data.correctLines]);

  useEffect(() => {
    onTutorContextChange?.({
      assembledLines: assembled.map((t) => t.text),
      wrongLinePositions: wrongLineIndices.map((idx) => idx + 1),
      lastError: errorMsg,
    });
  }, [assembled, wrongLineIndices, errorMsg, onTutorContextChange]);

  const handleAddFromBank = (token: LineToken) => {
    if (solved) return;
    soundFX.playClick();
    setBank((prev) => prev.filter((t) => t.id !== token.id));
    setAssembled((prev) => [...prev, token]);
    setErrorMsg(null);
    setWrongLineIndices([]);
    setCheckedAttempt(false);
  };

  const handleRemoveFromAssembled = (token: LineToken) => {
    if (solved) return;
    soundFX.playClick();
    setAssembled((prev) => prev.filter((t) => t.id !== token.id));
    setBank((prev) => [...prev, token]);
    setErrorMsg(null);
    setWrongLineIndices([]);
    setCheckedAttempt(false);
  };

  const handleClearAll = () => {
    if (solved || assembled.length === 0) return;
    soundFX.playClick();
    setBank(deterministicShuffle(data.correctLines, level.id));
    setAssembled([]);
    setErrorMsg(null);
    setWrongLineIndices([]);
    setCheckedAttempt(false);
  };

  const moveLine = (index: number, delta: -1 | 1) => {
    if (solved) return;
    const target = index + delta;
    if (target < 0 || target >= assembled.length) return;
    soundFX.playClick();
    setAssembled((prev) => {
      const next = [...prev];
      const temp = next[index];
      next[index] = next[target];
      next[target] = temp;
      return next;
    });
    setErrorMsg(null);
    setWrongLineIndices([]);
    setCheckedAttempt(false);
  };

  const handleVerify = () => {
    if (solved) return;
    if (assembled.length !== data.correctLines.length) {
      soundFX.playError();
      setErrorMsg('Place every line from the scrambled bank into the editor first.');
      return;
    }

    const mismatches: number[] = [];
    assembled.forEach((item, idx) => {
      if (item.text !== data.correctLines[idx]) {
        mismatches.push(idx);
      }
    });

    setCheckedAttempt(true);

    if (mismatches.length === 0) {
      setSolved(true);
      setWrongLineIndices([]);
      setErrorMsg(null);
      soundFX.playSuccess();
      const penalty = attempts + (showHint ? 1 : 0);
      const stars = penalty === 0 ? 3 : penalty <= 2 ? 2 : 1;
      onComplete({
        stars,
        explanation: data.explanation,
        outputPreview: data.simulatedOutput,
        mistakes: attempts,
        hintUsed: showHint,
        proof: {
          kind: 'code-jumble',
          lines: assembled.map((item) => item.text),
        },
      });
    } else {
      soundFX.playError();
      setAttempts((a) => a + 1);
      onIncorrectSubmission?.('wrong_order');
      setWrongLineIndices(mismatches);
      setErrorMsg(
        `${mismatches.length} line${mismatches.length > 1 ? 's are' : ' is'} out of execution order (green lines match, red lines need reordering).`
      );
    }
  };

  const handleRevealHint = () => {
    if (!showHint) {
      setShowHint(true);
      onHintUsed();
      soundFX.playClick();
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
      {/* Left: Assembled Program Sequence */}
      <div className="lg:col-span-7 rounded-xl border border-slate-800/90 bg-[#0A1022] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 px-4 sm:px-5 py-3 bg-[#0D152C]">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-200">
            <Shuffle className="w-4 h-4 text-indigo-400 shrink-0" />
            <span>Program Order ({assembled.length}/{data.correctLines.length})</span>
          </div>
          <div className="flex items-center gap-3 sm:gap-4">
            <button
              type="button"
              disabled={solved || assembled.length === 0}
              onClick={handleClearAll}
              className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white disabled:opacity-40 transition-colors py-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Clear
            </button>
            <button
              type="button"
              onClick={handleRevealHint}
              disabled={showHint}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300 hover:text-amber-200 disabled:opacity-50 transition-colors py-1"
            >
              <Lightbulb className="w-3.5 h-3.5" />
              {showHint ? 'Hint Shown' : 'Use Hint'}
            </button>
          </div>
        </div>

        <div className="p-3.5 sm:p-5 space-y-2.5 min-h-[260px]">
          {assembled.length === 0 ? (
            <div className="flex h-52 items-center justify-center rounded-lg border border-dashed border-slate-800 text-xs sm:text-sm text-slate-500 px-4 text-center">
              Tap lines from the Scrambled Lines bank to assemble the C routine in execution order.
            </div>
          ) : (
            assembled.map((item, idx) => {
              const isWrong = wrongLineIndices.includes(idx);
              const isMatched =
                checkedAttempt && !isWrong && item.text === data.correctLines[idx];

              let lineStyle = 'border-slate-800 bg-[#0F172E] text-slate-100';
              if (isMatched || solved) {
                lineStyle = 'border-emerald-500/45 bg-emerald-500/10 text-emerald-100';
              } else if (isWrong) {
                lineStyle = 'border-rose-500/50 bg-rose-500/10 text-rose-100';
              }

              return (
                <div
                  key={item.id}
                  className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 rounded-lg border px-3 py-2.5 font-mono text-xs sm:text-sm transition-colors ${lineStyle}`}
                >
                  <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 overflow-hidden">
                    <span className="w-5 text-right text-slate-500 select-none tabular-nums shrink-0">
                      {idx + 1}
                    </span>
                    <pre className="whitespace-pre overflow-x-auto min-w-0 flex-1">
                      {item.text}
                    </pre>
                  </div>

                  <div className="flex items-center gap-1 shrink-0 ml-auto">
                    {isMatched && !solved && (
                      <Check className="w-3.5 h-3.5 text-emerald-400 mr-1" />
                    )}
                    <button
                      type="button"
                      onClick={() => moveLine(idx, -1)}
                      disabled={idx === 0 || solved}
                      aria-label="Move line up"
                      className="inline-flex items-center justify-center w-9 h-9 sm:w-8 sm:h-8 rounded hover:bg-slate-800 text-slate-400 hover:text-white disabled:opacity-30 transition-colors"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveLine(idx, 1)}
                      disabled={idx === assembled.length - 1 || solved}
                      aria-label="Move line down"
                      className="inline-flex items-center justify-center w-9 h-9 sm:w-8 sm:h-8 rounded hover:bg-slate-800 text-slate-400 hover:text-white disabled:opacity-30 transition-colors"
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={solved}
                      onClick={() => handleRemoveFromAssembled(item)}
                      aria-label="Return line to bank"
                      className="inline-flex items-center justify-center w-9 h-9 sm:w-8 sm:h-8 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 disabled:opacity-30 transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}

          {errorMsg && (
            <div className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200 space-y-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{errorMsg}</span>
              </div>
              {onAskAiTutor && (
                <button
                  type="button"
                  onClick={() => {
                    soundFX.playClick();
                    onAskAiTutor('explain_mistake');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-400/40 bg-indigo-500/15 hover:bg-indigo-500/25 px-3 py-1.5 text-xs font-semibold text-indigo-200 transition-colors"
                >
                  <Bot className="w-3.5 h-3.5" />
                  Ask AI Tutor about my code order
                </button>
              )}
            </div>
          )}
        </div>

        <div className="border-t border-slate-800/80 bg-[#0D152C] px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span className="text-xs text-slate-400">
            Target Output:{' '}
            <span className="font-mono text-indigo-300">{data.simulatedOutput}</span>
          </span>
          <button
            type="button"
            onClick={handleVerify}
            disabled={assembled.length === 0 || solved}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-indigo-600 via-violet-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 disabled:opacity-40 px-5 py-2.5 min-h-[44px] text-sm font-semibold text-white transition-all whitespace-nowrap"
          >
            <Play className="w-4 h-4" />
            Verify Order
          </button>
        </div>
      </div>

      {/* Right: Brief & Scrambled Code Bank */}
      <div className="lg:col-span-5 space-y-5">
        <div className="rounded-xl border border-slate-800/90 bg-[#0D1428] p-4 sm:p-6">
          <div className="flex items-center justify-between gap-2 mb-2">
            <h2 className="font-display text-lg font-semibold text-white">
              Reconstruction Goal
            </h2>
            <span className="text-xs text-slate-400 tabular-nums">
              Attempts: {serverMistakes !== undefined ? serverMistakes : attempts}
            </span>
          </div>
          <p className="text-sm text-slate-300 leading-relaxed">{data.prompt}</p>

          {showHint && (
            <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200 leading-relaxed">
              <strong className="font-semibold">Hint: </strong>
              {data.hintFirstLine}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-800/90 bg-[#0D1428] p-4 sm:p-6">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-display text-base font-semibold text-white">
              Scrambled Lines
            </h3>
            <span className="text-xs text-slate-400 tabular-nums">
              {bank.length} remaining
            </span>
          </div>

          {bank.length === 0 ? (
            <p className="text-xs text-slate-400">
              All lines placed. Adjust order if needed and click Verify Order.
            </p>
          ) : (
            <div className="space-y-2">
              {bank.map((token) => (
                <button
                  key={token.id}
                  type="button"
                  onClick={() => handleAddFromBank(token)}
                  className="w-full text-left rounded-lg border border-slate-800 bg-[#080E1E] hover:border-indigo-500/60 hover:bg-[#111A36] px-3.5 py-3 min-h-[44px] font-mono text-xs sm:text-sm text-slate-200 transition-all"
                >
                  <pre className="whitespace-pre overflow-x-auto">{token.text}</pre>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
