import { useState, useEffect, useMemo, useRef } from 'react';
import { Bug, Check, AlertTriangle, Lightbulb, Play, Bot } from 'lucide-react';
import { BugHunterFixOption, LevelConfig } from '../../types/game';
import type { TutorMode, TutorPlayerAnswerState } from '../../types/tutor';
import { LevelCompletionResult } from './GameShell';
import { soundFX } from '../../utils/sound';
import { WrongSubmissionType } from '../../lib/rewardApi';

function shuffleOptionsForLevel(
  options: BugHunterFixOption[],
  seedKey: string
): BugHunterFixOption[] {
  const arr = [...options];
  let hash = 0;
  for (let i = 0; i < seedKey.length; i++) {
    hash = (hash * 31 + seedKey.charCodeAt(i)) >>> 0;
  }
  for (let i = arr.length - 1; i > 0; i--) {
    hash = (hash * 1664525 + 1013904223) >>> 0;
    const j = hash % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

interface BugHunterGameProps {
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

export function BugHunterGame({
  level,
  resetSignal,
  serverMistakes,
  onHintUsed,
  onIncorrectSubmission,
  onTutorContextChange,
  onAskAiTutor,
  onComplete,
}: BugHunterGameProps) {
  const data = level.bugHunter!;
  const shuffledOptions = useMemo(
    () => shuffleOptionsForLevel(data.fixOptions, level.id),
    [data.fixOptions, level.id]
  );
  const [selectedLine, setSelectedLine] = useState<number | null>(null);
  const [lineStatus, setLineStatus] = useState<'idle' | 'wrong' | 'found'>('idle');
  const [wrongLinesTried, setWrongLinesTried] = useState<number[]>([]);
  const [selectedFixId, setSelectedFixId] = useState<string | null>(null);
  const [wrongFixIds, setWrongFixIds] = useState<string[]>([]);
  const [fixFeedback, setFixFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [mistakes, setMistakes] = useState(0);
  const [solved, setSolved] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setSelectedLine(null);
    setLineStatus('idle');
    setWrongLinesTried([]);
    setSelectedFixId(null);
    setWrongFixIds([]);
    setFixFeedback(null);
    setShowHint(false);
    setMistakes(0);
    setSolved(false);
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [level.id, resetSignal]);

  useEffect(() => {
    const selectedFix = shuffledOptions.find((o) => o.id === selectedFixId);
    const wrongFixCodes = wrongFixIds
      .map((id) => shuffledOptions.find((o) => o.id === id)?.code.trim())
      .filter((c): c is string => Boolean(c));
    onTutorContextChange?.({
      selectedLineNumber: selectedLine !== null ? selectedLine + 1 : null,
      wrongLineNumbers: wrongLinesTried.map((idx) => idx + 1),
      selectedFixCode: selectedFix ? selectedFix.code.trim() : null,
      wrongFixCodes,
      lastFixFeedback: fixFeedback?.text ?? null,
    });
  }, [
    selectedLine,
    wrongLinesTried,
    selectedFixId,
    wrongFixIds,
    fixFeedback,
    shuffledOptions,
    onTutorContextChange,
  ]);

  const handleLineClick = (index: number) => {
    if (lineStatus === 'found' || solved) return;
    setSelectedLine(index);
    if (index === data.bugLineIndex) {
      soundFX.playStep();
      setLineStatus('found');
    } else {
      soundFX.playError();
      setLineStatus('wrong');
      setWrongLinesTried((prev) => (prev.includes(index) ? prev : [...prev, index]));
      setMistakes((m) => m + 1);
      onIncorrectSubmission?.('wrong_line');
    }
  };

  const handleDeployPatch = () => {
    if (!selectedFixId || solved) return;
    const option = shuffledOptions.find((o) => o.id === selectedFixId);
    if (!option) return;

    if (option.isCorrect) {
      setSolved(true);
      soundFX.playSuccess();
      setFixFeedback({ ok: true, text: option.feedback });
      const totalPenalty = mistakes + (showHint ? 1 : 0);
      const stars = totalPenalty === 0 ? 3 : totalPenalty <= 2 ? 2 : 1;
      timerRef.current = window.setTimeout(() => {
        onComplete({
          stars,
          explanation: data.explanation,
          outputPreview: data.expectedOutput,
          mistakes,
          hintUsed: showHint,
          proof: {
            kind: 'bug-hunter',
            bugLineIndex: selectedLine ?? data.bugLineIndex,
            selectedFixId: option.id,
          },
        });
      }, 450);
    } else {
      soundFX.playError();
      setMistakes((m) => m + 1);
      onIncorrectSubmission?.('wrong_fix');
      setWrongFixIds((prev) => (prev.includes(option.id) ? prev : [...prev, option.id]));
      setFixFeedback({ ok: false, text: option.feedback });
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
      {/* Left: Interactive C Source Code Inspector */}
      <div className="lg:col-span-7 rounded-xl border border-slate-800/90 bg-[#0A1022] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 px-4 sm:px-5 py-3 bg-[#0D152C]">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-200">
            <Bug className="w-4 h-4 text-indigo-400 shrink-0" />
            <span>main.c</span>
            <span className="text-xs text-slate-400 hidden sm:inline">· Tap the buggy line</span>
          </div>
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

        <div className="p-3 sm:p-5 space-y-1 font-mono text-xs sm:text-sm overflow-x-auto">
          {data.lines.map((line, idx) => {
            const isSelected = selectedLine === idx;
            const isBugFound = lineStatus === 'found' && idx === data.bugLineIndex;
            const isWrongClick =
              (isSelected && lineStatus === 'wrong') || wrongLinesTried.includes(idx);

            let rowClass =
              'hover:bg-slate-800/50 text-slate-200 border border-transparent';
            if (isBugFound) {
              rowClass =
                'bg-emerald-500/15 border border-emerald-500/40 text-emerald-200';
            } else if (isWrongClick) {
              rowClass =
                'bg-rose-500/15 border border-rose-500/40 text-rose-200';
            }

            const displayCode =
              isBugFound && fixFeedback?.ok
                ? data.fixOptions.find((o) => o.isCorrect)?.code ?? line
                : line;

            return (
              <button
                key={idx}
                type="button"
                onClick={() => handleLineClick(idx)}
                className={`w-full flex items-center gap-2.5 sm:gap-4 px-2.5 sm:px-3 py-2 min-h-[40px] rounded-lg text-left transition-colors duration-150 ${rowClass}`}
              >
                <span className="w-5 sm:w-6 text-right text-slate-500 select-none tabular-nums shrink-0">
                  {idx + 1}
                </span>
                <pre className="whitespace-pre font-mono flex-1 min-w-0 overflow-x-auto">
                  {displayCode || ' '}
                </pre>
                {isBugFound && (
                  <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-sans font-medium text-emerald-400 shrink-0">
                    <Check className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Bug Located</span>
                    <span className="sm:hidden">Bug</span>
                  </span>
                )}
                {!isBugFound && isWrongClick && (
                  <span className="text-[11px] sm:text-xs font-sans font-medium text-rose-400 shrink-0">
                    Clean
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: Diagnostics & Patch Selector */}
      <div className="lg:col-span-5 space-y-5">
        <div className="rounded-xl border border-slate-800/90 bg-[#0D1428] p-4 sm:p-6">
          <h2 className="font-display text-lg font-semibold text-white mb-2">
            Mission Brief
          </h2>
          <p className="text-sm text-slate-300 leading-relaxed mb-4">
            {data.prompt}
          </p>

          <div className="rounded-lg border border-slate-800 bg-[#070B16] p-3.5 space-y-2 text-xs">
            <div className="break-words">
              <span className="text-slate-400">Observed Behavior: </span>
              <span className="font-mono text-rose-300 whitespace-pre-wrap">{data.brokenOutput}</span>
            </div>
            <div className="break-words">
              <span className="text-slate-400">Target Output: </span>
              <span className="font-mono text-emerald-300 whitespace-pre-wrap">
                {data.expectedOutput || '(no output)'}
              </span>
            </div>
          </div>

          {showHint && (
            <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200 leading-relaxed">
              <strong className="font-semibold">Hint: </strong>
              {data.bugLineHint}
            </div>
          )}
        </div>

        {/* Step 2: Patch Selection */}
        <div className="rounded-xl border border-slate-800/90 bg-[#0D1428] p-4 sm:p-6">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-display text-base font-semibold text-white">
              {lineStatus === 'found'
                ? `Step 2: Patch Line ${data.bugLineIndex + 1}`
                : 'Step 1: Inspect Code Lines'}
            </h3>
            <span className="text-xs text-slate-400 tabular-nums">
              Mistakes: {serverMistakes !== undefined ? serverMistakes : mistakes}
            </span>
          </div>

          {lineStatus !== 'found' ? (
            <div className="text-xs sm:text-sm text-slate-400 leading-relaxed">
              {lineStatus === 'wrong' ? (
                <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-rose-200 space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                    <span>
                      Line {(selectedLine ?? 0) + 1} is valid C code. Inspect the remaining lines and tap the defective line.
                    </span>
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
                      Ask AI Tutor why Line {(selectedLine ?? 0) + 1} is clean
                    </button>
                  )}
                </div>
              ) : (
                'Tap the defective line in the editor to unlock candidate C patches.'
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {!fixFeedback && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200 flex items-center gap-2">
                  <Check className="w-4 h-4 shrink-0 text-emerald-400" />
                  <span>Defective line isolated! Select the valid fix below.</span>
                </div>
              )}

              {shuffledOptions.map((opt) => {
                const chosen = selectedFixId === opt.id;
                const triedWrong = wrongFixIds.includes(opt.id);
                const passedPatch = solved && chosen && opt.isCorrect;

                let btnClass =
                  'border-slate-800 bg-[#080E1E] text-slate-300 hover:border-slate-700';
                if (passedPatch) {
                  btnClass = 'border-emerald-500 bg-emerald-500/15 text-emerald-100';
                } else if (triedWrong && !chosen) {
                  btnClass = 'border-rose-500/40 bg-rose-500/10 text-rose-200';
                } else if (chosen) {
                  btnClass = 'border-indigo-500 bg-indigo-500/15 text-white';
                }

                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={solved}
                    onClick={() => {
                      soundFX.playClick();
                      setSelectedFixId(opt.id);
                      setFixFeedback(null);
                    }}
                    className={`w-full text-left rounded-lg border px-3.5 py-3 min-h-[44px] font-mono text-xs sm:text-sm transition-all disabled:opacity-80 flex items-center justify-between gap-2 ${btnClass}`}
                  >
                    <span className="overflow-x-auto whitespace-pre">{opt.code.trim()}</span>
                    {passedPatch && <Check className="w-4 h-4 text-emerald-400 shrink-0" />}
                    {triedWrong && !chosen && (
                      <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                    )}
                  </button>
                );
              })}

              {fixFeedback && (
                <div
                  className={`rounded-lg border p-3 text-xs leading-relaxed space-y-2 ${
                    fixFeedback.ok
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                      : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    {fixFeedback.ok ? (
                      <Check className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                    )}
                    <span>{fixFeedback.text}</span>
                  </div>
                  {!fixFeedback.ok && onAskAiTutor && (
                    <button
                      type="button"
                      onClick={() => {
                        soundFX.playClick();
                        onAskAiTutor('explain_mistake');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-400/40 bg-indigo-500/15 hover:bg-indigo-500/25 px-3 py-1.5 text-xs font-semibold text-indigo-200 transition-colors"
                    >
                      <Bot className="w-3.5 h-3.5" />
                      Ask AI Tutor why this fix fails
                    </button>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={handleDeployPatch}
                disabled={!selectedFixId || solved}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-indigo-600 via-violet-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 disabled:opacity-40 px-4 py-3 min-h-[44px] text-sm font-semibold text-white transition-all"
              >
                <Play className="w-4 h-4" />
                Deploy Patch & Test
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
