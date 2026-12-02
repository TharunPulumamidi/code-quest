import { useState, useEffect, useMemo } from 'react';
import { Terminal, Play, Lightbulb, AlertTriangle, Eye, CheckCircle2, Bot } from 'lucide-react';
import { LevelConfig } from '../../types/game';
import type { TutorMode, TutorPlayerAnswerState } from '../../types/tutor';
import { LevelCompletionResult } from './GameShell';
import { soundFX } from '../../utils/sound';
import { WrongSubmissionType } from '../../lib/rewardApi';

function shuffleChoicesForLevel(choices: string[], seedKey: string): string[] {
  const arr = [...choices];
  let hash = 0;
  for (let i = 0; i < seedKey.length; i++) {
    hash = (hash * 33 + seedKey.charCodeAt(i)) >>> 0;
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

interface OutputMasterGameProps {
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

export function OutputMasterGame({
  level,
  resetSignal,
  serverMistakes,
  onHintUsed,
  onIncorrectSubmission,
  onTutorContextChange,
  onAskAiTutor,
  onComplete,
}: OutputMasterGameProps) {
  const data = level.outputMaster!;
  const shuffledChoices = useMemo(
    () => shuffleChoicesForLevel(data.quickChoices, level.id),
    [data.quickChoices, level.id]
  );
  const [answer, setAnswer] = useState('');
  const [revealedSteps, setRevealedSteps] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [wrongChoices, setWrongChoices] = useState<string[]>([]);
  const [attempts, setAttempts] = useState(0);
  const [solved, setSolved] = useState(false);

  useEffect(() => {
    setAnswer('');
    setRevealedSteps(0);
    setErrorMsg(null);
    setWrongChoices([]);
    setAttempts(0);
    setSolved(false);
  }, [level.id, resetSignal]);

  useEffect(() => {
    onTutorContextChange?.({
      predictedOutput: answer.trim() || undefined,
      wrongOutputs: wrongChoices,
      revealedTraceSteps: revealedSteps,
      lastError: errorMsg,
    });
  }, [answer, wrongChoices, revealedSteps, errorMsg, onTutorContextChange]);

  const handleRevealStep = () => {
    if (revealedSteps < data.traceSteps.length) {
      if (revealedSteps === 0) onHintUsed();
      setRevealedSteps((s) => s + 1);
      soundFX.playClick();
    }
  };

  const handleSubmit = (submittedValue?: string) => {
    if (solved) return;
    const val = (submittedValue ?? answer).trim();
    if (!val) return;

    const normalizedInput = val.replace(/\s+/g, ' ');
    const normalizedExpected = data.expectedOutput.trim().replace(/\s+/g, ' ');
    const aliases = (data.acceptedAliases ?? []).map((a) =>
      a.trim().replace(/\s+/g, ' ')
    );

    if (normalizedInput === normalizedExpected || aliases.includes(normalizedInput)) {
      setSolved(true);
      soundFX.playSuccess();
      setErrorMsg(null);
      const penalty = attempts + (revealedSteps > 0 ? 1 : 0);
      const stars = penalty === 0 ? 3 : penalty <= 2 ? 2 : 1;
      onComplete({
        stars,
        explanation: data.explanation,
        outputPreview: data.expectedOutput,
        mistakes: attempts,
        hintUsed: revealedSteps > 0,
        proof: {
          kind: 'output-master',
          answer: val,
        },
      });
    } else {
      soundFX.playError();
      setAttempts((a) => a + 1);
      onIncorrectSubmission?.('wrong_output');
      setWrongChoices((prev) => (prev.includes(val) ? prev : [...prev, val]));
      setErrorMsg(
        `Predicted "${val}" does not match stdout. Check operator precedence, formatting, or reveal a trace guide.`
      );
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
      {/* Code Viewer */}
      <div className="lg:col-span-7 rounded-xl border border-slate-800/90 bg-[#0A1022] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 px-4 sm:px-5 py-3 bg-[#0D152C]">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-200">
            <Terminal className="w-4 h-4 text-indigo-400 shrink-0" />
            <span>trace.c</span>
          </div>
          <span className="text-xs text-slate-400">{level.topic}</span>
        </div>

        <div className="p-4 sm:p-5 overflow-x-auto">
          <pre className="font-mono text-xs sm:text-sm leading-6 sm:leading-7 text-slate-100">
            {data.code}
          </pre>
        </div>

        {/* Step-by-Step Trace Reveal Panel */}
        <div className="border-t border-slate-800/80 bg-[#080D1B] px-4 sm:px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <Eye className="w-3.5 h-3.5 text-indigo-400" />
              Execution Trace Guide ({revealedSteps}/{data.traceSteps.length})
            </span>
            <button
              type="button"
              onClick={handleRevealStep}
              disabled={revealedSteps >= data.traceSteps.length}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300 hover:text-amber-200 disabled:opacity-40 transition-colors py-1"
            >
              <Lightbulb className="w-3.5 h-3.5" />
              {revealedSteps === 0 ? 'Reveal Trace Step' : 'Next Step'}
            </button>
          </div>

          {revealedSteps > 0 ? (
            <ol className="space-y-1.5 text-xs text-slate-300 font-mono list-decimal list-inside leading-relaxed">
              {data.traceSteps.slice(0, revealedSteps).map((step, i) => (
                <li key={i} className="text-indigo-200">
                  {step}
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-xs text-slate-400">
              Trace variables mentally for a 3-star solve, or reveal guided trace hints if needed.
            </p>
          )}
        </div>
      </div>

      {/* Stdout Prediction Console */}
      <div className="lg:col-span-5 space-y-5">
        <div className="rounded-xl border border-slate-800/90 bg-[#0D1428] p-4 sm:p-6">
          <div className="flex items-center justify-between gap-2 mb-2">
            <h2 className="font-display text-lg font-semibold text-white">
              Predict Standard Output
            </h2>
            <span className="text-xs text-slate-400 tabular-nums">
              Attempts: {serverMistakes !== undefined ? serverMistakes : attempts}
            </span>
          </div>
          <p className="text-sm text-slate-300 leading-relaxed mb-5">
            {data.prompt}
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSubmit();
            }}
            className="space-y-4"
          >
            <div>
              <label
                htmlFor="stdout-input"
                className="block text-xs font-medium text-slate-400 mb-2"
              >
                Terminal Output (stdout)
              </label>
              <input
                id="stdout-input"
                type="text"
                value={answer}
                onChange={(e) => {
                  setAnswer(e.target.value);
                  setErrorMsg(null);
                }}
                placeholder="Type exact output..."
                className="w-full rounded-lg border border-slate-700 bg-[#070B16] px-4 py-3 min-h-[44px] font-mono text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>

            <div>
              <div className="text-xs text-slate-400 mb-2">
                Or quick-select a candidate output:
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {shuffledChoices.map((choice) => {
                  const isSelected = answer === choice;
                  const isWrong = wrongChoices.includes(choice);
                  const isVerifiedCorrect = solved && isSelected;

                  let btnStyle =
                    'border-slate-800 bg-[#080E1E] text-slate-300 hover:border-slate-700';
                  if (isVerifiedCorrect) {
                    btnStyle = 'border-emerald-500 bg-emerald-500/20 text-emerald-100';
                  } else if (isWrong && !isSelected) {
                    btnStyle = 'border-rose-500/40 bg-rose-500/10 text-rose-200';
                  } else if (isSelected) {
                    btnStyle = 'border-indigo-500 bg-indigo-500/20 text-white';
                  }

                  return (
                    <button
                      key={choice}
                      type="button"
                      disabled={solved}
                      onClick={() => {
                        soundFX.playClick();
                        setAnswer(choice);
                        setErrorMsg(null);
                      }}
                      className={`rounded-lg border px-3 py-2.5 min-h-[44px] font-mono text-sm transition-colors ${btnStyle}`}
                    >
                      {choice}
                    </button>
                  );
                })}
              </div>
            </div>

            {solved && (
              <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
                <span>Exact stdout match verified!</span>
              </div>
            )}

            {errorMsg && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200 space-y-2">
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
                    Ask AI Tutor why this output differs
                  </button>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={!answer.trim() || solved}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-indigo-600 via-violet-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 disabled:opacity-40 px-4 py-3 min-h-[44px] text-sm font-semibold text-white transition-all"
            >
              <Play className="w-4 h-4" />
              Verify Output
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
