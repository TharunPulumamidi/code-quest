import { useState, useEffect } from 'react';
import {
  Puzzle,
  Play,
  Lightbulb,
  AlertTriangle,
  RotateCcw,
  CheckCircle2,
  Bot,
} from 'lucide-react';
import { LevelConfig } from '../../types/game';
import type { TutorMode, TutorPlayerAnswerState } from '../../types/tutor';
import { LevelCompletionResult } from './GameShell';
import { soundFX } from '../../utils/sound';
import { WrongSubmissionType } from '../../lib/rewardApi';

interface MissingCodeGameProps {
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

export function MissingCodeGame({
  level,
  resetSignal,
  serverMistakes,
  onHintUsed,
  onIncorrectSubmission,
  onTutorContextChange,
  onAskAiTutor,
  onComplete,
}: MissingCodeGameProps) {
  const data = level.missingCode!;
  const [filled, setFilled] = useState<Record<string, string>>({});
  const [activeBlankId, setActiveBlankId] = useState<string>(data.blanks[0]?.id ?? '');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [wrongBlankIds, setWrongBlankIds] = useState<string[]>([]);
  const [verifiedBlankIds, setVerifiedBlankIds] = useState<string[]>([]);
  const [showHint, setShowHint] = useState(false);
  const [attempts, setAttempts] = useState(0);
  const [solved, setSolved] = useState(false);

  useEffect(() => {
    setFilled({});
    setActiveBlankId(data.blanks[0]?.id ?? '');
    setErrorMsg(null);
    setWrongBlankIds([]);
    setVerifiedBlankIds([]);
    setShowHint(false);
    setAttempts(0);
    setSolved(false);
  }, [level.id, resetSignal, data.blanks]);

  useEffect(() => {
    const wrongLabels = wrongBlankIds
      .map((id) => data.blanks.find((b) => b.id === id)?.label ?? id)
      .filter(Boolean);
    onTutorContextChange?.({
      filledBlanks: { ...filled },
      wrongBlankLabels: wrongLabels,
      lastError: errorMsg,
    });
  }, [filled, wrongBlankIds, errorMsg, data.blanks, onTutorContextChange]);

  const handleSelectToken = (token: string) => {
    if (solved) return;
    const targetId =
      activeBlankId || data.blanks.find((b) => !filled[b.id])?.id || data.blanks[0]?.id;
    if (!targetId) return;

    soundFX.playClick();
    const nextFilled = { ...filled, [targetId]: token };
    setFilled(nextFilled);
    setErrorMsg(null);
    setWrongBlankIds((prev) => prev.filter((id) => id !== targetId));
    setVerifiedBlankIds((prev) => prev.filter((id) => id !== targetId));

    // Automatically advance focus to next empty blank
    const nextEmpty = data.blanks.find((b) => b.id !== targetId && !nextFilled[b.id]);
    if (nextEmpty) {
      setActiveBlankId(nextEmpty.id);
    }
  };

  const handleBlankClick = (blankId: string) => {
    if (solved) return;
    soundFX.playClick();
    if (filled[blankId] && activeBlankId === blankId) {
      // Clicking an already active filled blank clears it
      setFilled((prev) => {
        const next = { ...prev };
        delete next[blankId];
        return next;
      });
      setVerifiedBlankIds((prev) => prev.filter((id) => id !== blankId));
    } else {
      setActiveBlankId(blankId);
    }
    setWrongBlankIds((prev) => prev.filter((id) => id !== blankId));
    setErrorMsg(null);
  };

  const handleCompileAndRun = () => {
    if (solved) return;
    const missing = data.blanks.filter((b) => !filled[b.id]);
    if (missing.length > 0) {
      soundFX.playError();
      setActiveBlankId(missing[0].id);
      setErrorMsg(`Fill all ${data.blanks.length} syntax slots before compiling.`);
      return;
    }

    const wrongIds = data.blanks
      .filter((b) => filled[b.id] !== b.correctToken)
      .map((b) => b.id);
    const correctIds = data.blanks
      .filter((b) => filled[b.id] === b.correctToken)
      .map((b) => b.id);

    if (wrongIds.length === 0) {
      setSolved(true);
      setWrongBlankIds([]);
      setVerifiedBlankIds(correctIds);
      setErrorMsg(null);
      soundFX.playSuccess();
      const penalty = attempts + (showHint ? 1 : 0);
      const stars = penalty === 0 ? 3 : penalty <= 2 ? 2 : 1;
      onComplete({
        stars,
        explanation: data.explanation,
        outputPreview: data.expectedOutput,
        mistakes: attempts,
        hintUsed: showHint,
        proof: {
          kind: 'missing-code',
          filled: { ...filled },
        },
      });
    } else {
      soundFX.playError();
      setAttempts((a) => a + 1);
      onIncorrectSubmission?.('wrong_blanks');
      setWrongBlankIds(wrongIds);
      setVerifiedBlankIds(correctIds);
      setActiveBlankId(wrongIds[0]);
      setErrorMsg(
        `${wrongIds.length} slot${wrongIds.length > 1 ? 's' : ''} failed compilation check (${correctIds.length}/${data.blanks.length} valid). Tap a red slot to replace its token.`
      );
    }
  };

  const handleUseHint = () => {
    if (showHint) return;
    setShowHint(true);
    onHintUsed();
    soundFX.playClick();
  };

  const activeSlotNumber = Math.max(
    1,
    data.blanks.findIndex((b) => b.id === activeBlankId) + 1
  );
  const conceptualHint =
    data.hint ??
    `Check the C syntax role required around ${
      data.blanks[activeSlotNumber - 1]?.label.toLowerCase() ?? 'each open slot'
    }.`;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
      {/* Left: C Source Template with Interactive Blank Slots */}
      <div className="lg:col-span-7 rounded-xl border border-slate-800/90 bg-[#0A1022] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 px-4 sm:px-5 py-3 bg-[#0D152C]">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-200">
            <Puzzle className="w-4 h-4 text-indigo-400 shrink-0" />
            <span>keystone.c</span>
          </div>
          <div className="flex items-center gap-3 sm:gap-4">
            <button
              type="button"
              disabled={solved}
              onClick={() => {
                soundFX.playClick();
                setFilled({});
                setActiveBlankId(data.blanks[0]?.id ?? '');
                setWrongBlankIds([]);
                setVerifiedBlankIds([]);
                setErrorMsg(null);
              }}
              className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white disabled:opacity-40 transition-colors py-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Clear Slots
            </button>
            <button
              type="button"
              onClick={handleUseHint}
              disabled={showHint}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300 hover:text-amber-200 disabled:opacity-50 transition-colors py-1"
            >
              <Lightbulb className="w-3.5 h-3.5" />
              {showHint ? 'Hint Shown' : 'Use Hint'}
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-6 space-y-2.5 font-mono text-xs sm:text-sm overflow-x-auto">
          <div className="min-w-max space-y-2.5">
            {data.codeLines.map((segments, lineIdx) => (
              <div key={lineIdx} className="flex items-center gap-3 sm:gap-4 leading-8">
                <span className="w-5 text-right text-slate-500 select-none tabular-nums shrink-0">
                  {lineIdx + 1}
                </span>
                <div className="flex items-center gap-1 whitespace-pre">
                  {segments.map((seg, segIdx) => {
                    if (typeof seg === 'string') {
                      return (
                        <span key={segIdx} className="text-slate-100">
                          {seg}
                        </span>
                      );
                    }
                    const val = filled[seg.blankId];
                    const isActive = activeBlankId === seg.blankId;
                    const isWrong = wrongBlankIds.includes(seg.blankId);
                    const isVerified = verifiedBlankIds.includes(seg.blankId);

                    return (
                      <button
                        key={seg.blankId}
                        type="button"
                        onClick={() => handleBlankClick(seg.blankId)}
                        className={`inline-flex items-center justify-center min-w-[60px] min-h-[34px] px-2.5 py-0.5 rounded-md border font-mono text-xs sm:text-sm transition-all ${
                          isVerified
                            ? 'border-emerald-500 bg-emerald-500/20 text-emerald-100'
                            : isWrong
                            ? 'border-rose-500 bg-rose-500/20 text-rose-200'
                            : isActive
                            ? 'border-indigo-400 bg-indigo-500/25 text-white ring-2 ring-indigo-500/30'
                            : val
                            ? 'border-blue-500/50 bg-blue-500/15 text-blue-200 hover:border-indigo-400'
                            : 'border-dashed border-slate-600 bg-[#070B16] text-slate-400 hover:border-slate-500'
                        }`}
                      >
                        {val ?? '___'}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="border-t border-slate-800/80 bg-[#0D152C] px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-400">
            <span>{data.testCaseDescription}</span>
            <span aria-hidden="true" className="mx-2">·</span>
            <span>
              Expected: <span className="font-mono text-emerald-300">{data.expectedOutput}</span>
            </span>
          </div>
          <button
            type="button"
            disabled={solved}
            onClick={handleCompileAndRun}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-indigo-600 via-violet-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 disabled:opacity-40 px-5 py-2.5 min-h-[44px] text-sm font-semibold text-white transition-all whitespace-nowrap"
          >
            <Play className="w-4 h-4" />
            Compile & Run
          </button>
        </div>
      </div>

      {/* Right: Brief & Token Bank */}
      <div className="lg:col-span-5 space-y-5">
        <div className="rounded-xl border border-slate-800/90 bg-[#0D1428] p-4 sm:p-6">
          <div className="flex items-center justify-between gap-2 mb-2">
            <h2 className="font-display text-lg font-semibold text-white">
              Missing Keystones
            </h2>
            <span className="text-xs text-slate-400 tabular-nums">
              Attempts: {serverMistakes !== undefined ? serverMistakes : attempts}
            </span>
          </div>
          <p className="text-sm text-slate-300 leading-relaxed">{data.prompt}</p>

          {showHint && (
            <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200 leading-relaxed">
              <strong className="font-semibold">Hint: </strong>
              {conceptualHint}
            </div>
          )}

          {solved && (
            <div className="mt-4 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
              <span>Compiled cleanly! Expected output verified.</span>
            </div>
          )}

          {errorMsg && (
            <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200 space-y-2">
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
                  Ask AI Tutor why these tokens fail
                </button>
              )}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-800/90 bg-[#0D1428] p-4 sm:p-6">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-display text-base font-semibold text-white">
              C Token Bank
            </h3>
            <span className="text-xs text-indigo-300 tabular-nums">
              Editing Slot {activeSlotNumber} of {data.blanks.length}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {data.tokenBank.map((token) => (
              <button
                key={token}
                type="button"
                disabled={solved}
                onClick={() => handleSelectToken(token)}
                className="rounded-lg border border-slate-800 bg-[#080E1E] hover:border-indigo-500/60 hover:bg-[#121C3A] disabled:opacity-50 px-2.5 sm:px-3 py-3 min-h-[44px] font-mono text-xs sm:text-sm font-medium text-slate-100 transition-all truncate"
              >
                {token}
              </button>
            ))}
          </div>
          <p className="mt-3 text-xs text-slate-400">
            Tip: Tap any blank slot in the editor to target it, or tap an active filled slot again to clear it.
          </p>
        </div>
      </div>
    </div>
  );
}
