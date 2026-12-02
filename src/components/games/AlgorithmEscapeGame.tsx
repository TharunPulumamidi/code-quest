import { useState, useEffect, useRef } from 'react';
import {
  Play,
  Square,
  Trash2,
  KeyRound,
  Lightbulb,
  AlertTriangle,
  Compass,
  Plus,
  CheckCircle2,
  Bot,
} from 'lucide-react';
import {
  Direction,
  EscapeCommandItem,
  EscapeCommandType,
  LevelConfig,
} from '../../types/game';
import type { TutorMode, TutorPlayerAnswerState } from '../../types/tutor';
import { LevelCompletionResult } from './GameShell';
import { soundFX } from '../../utils/sound';
import { WrongSubmissionType } from '../../lib/rewardApi';

interface AlgorithmEscapeGameProps {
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

const COMMAND_LABELS: Record<EscapeCommandType, string> = {
  move: 'move();',
  turn_left: 'turn_left();',
  turn_right: 'turn_right();',
  repeat_2: 'for (i=0; i<2; i++)',
  repeat_3: 'for (i=0; i<3; i++)',
  if_wall_turn_right: 'if (wall_ahead) turn_right();',
  if_wall_turn_left: 'if (wall_ahead) turn_left();',
};

const DIR_DELTA: Record<Direction, { dx: number; dy: number }> = {
  N: { dx: 0, dy: -1 },
  E: { dx: 1, dy: 0 },
  S: { dx: 0, dy: 1 },
  W: { dx: -1, dy: 0 },
};

const DIR_ROTATION: Record<Direction, number> = {
  N: 0,
  E: 90,
  S: 180,
  W: 270,
};

function turnLeft(dir: Direction): Direction {
  const order: Direction[] = ['N', 'W', 'S', 'E'];
  return order[(order.indexOf(dir) + 1) % 4];
}

function turnRight(dir: Direction): Direction {
  const order: Direction[] = ['N', 'E', 'S', 'W'];
  return order[(order.indexOf(dir) + 1) % 4];
}

interface SimStep {
  x: number;
  y: number;
  dir: Direction;
  collectedKeys: string[];
  activeUid: string;
  collisionCoord?: string;
  error?: string;
  won?: boolean;
}

export function AlgorithmEscapeGame({
  level,
  resetSignal,
  serverMistakes,
  onHintUsed,
  onIncorrectSubmission,
  onTutorContextChange,
  onAskAiTutor,
  onComplete,
}: AlgorithmEscapeGameProps) {
  const data = level.algorithmEscape!;
  const [program, setProgram] = useState<EscapeCommandItem[]>([]);
  const [selectedRepeatUid, setSelectedRepeatUid] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [simState, setSimState] = useState<{
    x: number;
    y: number;
    dir: Direction;
    collectedKeys: string[];
    activeUid: string | null;
    collisionCoord: string | null;
  }>({
    x: data.start.x,
    y: data.start.y,
    dir: data.start.dir,
    collectedKeys: [],
    activeUid: null,
    collisionCoord: null,
  });
  const [statusError, setStatusError] = useState<string | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [attempts, setAttempts] = useState(0);
  const [solved, setSolved] = useState(false);
  const timerRef = useRef<number | null>(null);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => {
    clearTimer();
    setProgram([]);
    setSelectedRepeatUid(null);
    setIsRunning(false);
    setSolved(false);
    setSimState({
      x: data.start.x,
      y: data.start.y,
      dir: data.start.dir,
      collectedKeys: [],
      activeUid: null,
      collisionCoord: null,
    });
    setStatusError(null);
    setShowHint(false);
    setAttempts(0);
    return clearTimer;
  }, [level.id, resetSignal, data.start.x, data.start.y, data.start.dir]);

  useEffect(() => {
    const programSummary = program.map((block, idx) => {
      const label = COMMAND_LABELS[block.type];
      if (block.type === 'repeat_2' || block.type === 'repeat_3') {
        const inner = (block.body ?? []).map((sub) => COMMAND_LABELS[sub]).join(' ');
        return `${idx + 1}. ${label} { ${inner} }`;
      }
      return `${idx + 1}. ${label}`;
    });
    onTutorContextChange?.({
      programSummary,
      crashCoord: simState.collisionCoord,
      lastError: statusError,
    });
  }, [program, simState.collisionCoord, statusError, onTutorContextChange]);

  const stopSimulation = () => {
    clearTimer();
    setIsRunning(false);
    setSimState({
      x: data.start.x,
      y: data.start.y,
      dir: data.start.dir,
      collectedKeys: [],
      activeUid: null,
      collisionCoord: null,
    });
  };

  const addCommand = (type: EscapeCommandType) => {
    if (isRunning || solved) return;
    setStatusError(null);
    setSimState((s) => ({ ...s, collisionCoord: null }));

    const isRepeat = type === 'repeat_2' || type === 'repeat_3';

    if (selectedRepeatUid && !isRepeat) {
      soundFX.playClick();
      setProgram((prev) =>
        prev.map((item) => {
          if (item.uid === selectedRepeatUid) {
            const body = item.body ?? [];
            if (body.length >= 6) return item;
            return { ...item, body: [...body, type] };
          }
          return item;
        })
      );
      return;
    }

    if (program.length >= data.maxInstructions) {
      soundFX.playError();
      setStatusError(`Memory limit reached (${data.maxInstructions} blocks max).`);
      return;
    }

    soundFX.playClick();
    const uid = `cmd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newItem: EscapeCommandItem = isRepeat
      ? { uid, type, body: ['move'] }
      : { uid, type };
    setProgram((prev) => [...prev, newItem]);
    if (isRepeat) {
      setSelectedRepeatUid(uid);
    }
  };

  const removeBlock = (uid: string) => {
    if (isRunning || solved) return;
    soundFX.playClick();
    setProgram((prev) => prev.filter((p) => p.uid !== uid));
    if (selectedRepeatUid === uid) setSelectedRepeatUid(null);
    setStatusError(null);
  };

  const removeInnerCommand = (uid: string, innerIndex: number) => {
    if (isRunning || solved) return;
    soundFX.playClick();
    setProgram((prev) =>
      prev.map((item) => {
        if (item.uid !== uid || !item.body) return item;
        return {
          ...item,
          body: item.body.filter((_, i) => i !== innerIndex),
        };
      })
    );
  };

  const buildTrace = (): SimStep[] => {
    const wallSet = new Set(data.walls.map((w) => `${w.x},${w.y}`));
    const keySet = new Set(data.keys.map((k) => `${k.x},${k.y}`));

    let x = data.start.x;
    let y = data.start.y;
    let dir: Direction = data.start.dir;
    const collected = new Set<string>();
    const steps: SimStep[] = [];

    const flatOps: Array<{ op: EscapeCommandType; uid: string }> = [];
    for (const block of program) {
      if (block.type === 'repeat_2' || block.type === 'repeat_3') {
        const count = block.type === 'repeat_2' ? 2 : 3;
        const inner = block.body ?? [];
        for (let r = 0; r < count; r++) {
          for (const sub of inner) {
            flatOps.push({ op: sub, uid: block.uid });
          }
        }
      } else {
        flatOps.push({ op: block.type, uid: block.uid });
      }
    }

    for (const { op, uid } of flatOps) {
      if (op === 'turn_left') {
        dir = turnLeft(dir);
      } else if (op === 'turn_right') {
        dir = turnRight(dir);
      } else if (op === 'if_wall_turn_right' || op === 'if_wall_turn_left') {
        const d = DIR_DELTA[dir];
        const nx = x + d.dx;
        const ny = y + d.dy;
        const blocked =
          nx < 0 ||
          ny < 0 ||
          nx >= data.gridSize ||
          ny >= data.gridSize ||
          wallSet.has(`${nx},${ny}`);
        if (blocked) {
          dir = op === 'if_wall_turn_right' ? turnRight(dir) : turnLeft(dir);
        }
      } else if (op === 'move') {
        const d = DIR_DELTA[dir];
        const nx = x + d.dx;
        const ny = y + d.dy;
        if (
          nx < 0 ||
          ny < 0 ||
          nx >= data.gridSize ||
          ny >= data.gridSize ||
          wallSet.has(`${nx},${ny}`)
        ) {
          steps.push({
            x,
            y,
            dir,
            collectedKeys: Array.from(collected),
            activeUid: uid,
            collisionCoord: `${nx},${ny}`,
            error: `Collision detected at (${nx}, ${ny})! Adjust turns before moving.`,
          });
          return steps;
        }
        x = nx;
        y = ny;
        const keyCoord = `${x},${y}`;
        if (keySet.has(keyCoord)) {
          collected.add(keyCoord);
        }
      }

      const atExit = x === data.exit.x && y === data.exit.y;
      const allKeysCollected = collected.size === data.keys.length;

      if (atExit && allKeysCollected) {
        steps.push({
          x,
          y,
          dir,
          collectedKeys: Array.from(collected),
          activeUid: uid,
          won: true,
        });
        return steps;
      }

      steps.push({
        x,
        y,
        dir,
        collectedKeys: Array.from(collected),
        activeUid: uid,
      });
    }

    const atExit = x === data.exit.x && y === data.exit.y;
    const allKeysCollected = collected.size === data.keys.length;
    if (atExit && !allKeysCollected) {
      steps.push({
        x,
        y,
        dir,
        collectedKeys: Array.from(collected),
        activeUid: '',
        error: 'Reached the Exit Portal, but a Data Key has not been collected yet!',
      });
    } else {
      steps.push({
        x,
        y,
        dir,
        collectedKeys: Array.from(collected),
        activeUid: '',
        error: 'Program halted before reaching the Exit Portal. Add or adjust steps.',
      });
    }
    return steps;
  };

  const handleRun = () => {
    if (isRunning || solved) return;
    if (program.length === 0) {
      soundFX.playError();
      setStatusError('Add at least one instruction before running the beacon.');
      return;
    }
    const emptyLoopIdx = program.findIndex(
      (b) => (b.type === 'repeat_2' || b.type === 'repeat_3') && (!b.body || b.body.length === 0)
    );
    if (emptyLoopIdx >= 0) {
      soundFX.playError();
      setStatusError(
        `Loop block #${emptyLoopIdx + 1} has an empty body. Add at least one command inside it or remove the block.`
      );
      return;
    }
    clearTimer();
    setStatusError(null);
    setSimState({
      x: data.start.x,
      y: data.start.y,
      dir: data.start.dir,
      collectedKeys: [],
      activeUid: null,
      collisionCoord: null,
    });
    setIsRunning(true);

    const trace = buildTrace();
    let idx = 0;

    const advance = () => {
      if (idx >= trace.length) {
        setIsRunning(false);
        return;
      }
      const step = trace[idx];
      setSimState({
        x: step.x,
        y: step.y,
        dir: step.dir,
        collectedKeys: step.collectedKeys,
        activeUid: step.activeUid || null,
        collisionCoord: step.collisionCoord ?? null,
      });

      if (step.error) {
        soundFX.playError();
        setStatusError(step.error);
        setAttempts((a) => a + 1);
        onIncorrectSubmission?.('escape_failed');
        setIsRunning(false);
        return;
      }

      if (step.won) {
        setSolved(true);
        soundFX.playSuccess();
        const underPar = program.length <= data.parInstructions + 1;
        const penalty = attempts + (showHint ? 1 : 0) + (underPar ? 0 : 1);
        const stars = penalty === 0 ? 3 : penalty <= 2 ? 2 : 1;
        timerRef.current = window.setTimeout(() => {
          setIsRunning(false);
          onComplete({
            stars,
            explanation: data.explanation,
            outputPreview: `Escaped in ${program.length} blocks · Keys ${step.collectedKeys.length}/${data.keys.length}`,
            mistakes: attempts,
            hintUsed: showHint,
            proof: {
              kind: 'algorithm-escape',
              program: program.map((block) => ({ ...block })),
            },
          });
        }, 380);
        return;
      }

      soundFX.playStep();
      idx += 1;
      timerRef.current = window.setTimeout(advance, 220);
    };

    timerRef.current = window.setTimeout(advance, 150);
  };

  const wallSet = new Set(data.walls.map((w) => `${w.x},${w.y}`));
  const keySet = new Set(data.keys.map((k) => `${k.x},${k.y}`));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
      {/* Left: Interactive 2D Escape Grid */}
      <div className="lg:col-span-6 rounded-xl border border-slate-800/90 bg-[#0A1022] p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 text-sm font-medium text-white">
            <Compass className="w-4 h-4 text-indigo-400 shrink-0" />
            <span>Grid ({data.gridSize}x{data.gridSize})</span>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 tabular-nums">
            <span className="font-mono text-blue-300">
              ({simState.x},{simState.y}) · {simState.dir}
            </span>
            <span>
              Keys: {simState.collectedKeys.length}/{data.keys.length}
            </span>
            <span>
              Blocks: {program.length}/{data.maxInstructions} (Par {data.parInstructions})
            </span>
          </div>
        </div>

        <div
          className="mx-auto grid gap-1 sm:gap-1.5 rounded-xl border border-slate-800 bg-[#060A16] p-2.5 sm:p-3"
          style={{
            gridTemplateColumns: `repeat(${data.gridSize}, minmax(0, 1fr))`,
            maxWidth: '420px',
          }}
        >
          {Array.from({ length: data.gridSize * data.gridSize }).map((_, idx) => {
            const gx = idx % data.gridSize;
            const gy = Math.floor(idx / data.gridSize);
            const coord = `${gx},${gy}`;
            const isWall = wallSet.has(coord);
            const isExit = data.exit.x === gx && data.exit.y === gy;
            const hasKey = keySet.has(coord) && !simState.collectedKeys.includes(coord);
            const isPlayer = simState.x === gx && simState.y === gy;
            const isCrashTarget = simState.collisionCoord === coord;

            let cellClass = 'bg-[#0F172E] border-slate-800/80';
            if (isCrashTarget) {
              cellClass = 'bg-rose-500/30 border-rose-500 ring-2 ring-rose-500/40';
            } else if (isWall) {
              cellClass = 'bg-slate-800/90 border-slate-700/60';
            } else if (isExit) {
              cellClass =
                'bg-gradient-to-br from-indigo-600/35 to-purple-600/35 border-indigo-400/70';
            }

            return (
              <div
                key={coord}
                className={`relative aspect-square rounded-lg border flex items-center justify-center transition-colors ${cellClass}`}
              >
                {isWall && (
                  <div
                    className={`w-3/5 h-3/5 rounded border ${
                      isCrashTarget
                        ? 'bg-rose-500/60 border-rose-300'
                        : 'bg-slate-700/70 border-slate-600/50'
                    }`}
                  />
                )}

                {isExit && !isPlayer && (
                  <span className="text-[9px] sm:text-xs font-mono font-semibold text-indigo-200">
                    EXIT
                  </span>
                )}

                {hasKey && !isPlayer && (
                  <KeyRound className="w-4 h-4 sm:w-5 sm:h-5 text-amber-400" />
                )}

                {isPlayer && (
                  <div
                    className={`w-6 h-6 sm:w-8 sm:h-8 rounded-full shadow-md flex items-center justify-center transition-transform duration-200 ${
                      simState.collisionCoord
                        ? 'bg-gradient-to-br from-rose-400 to-rose-600 shadow-rose-500/40'
                        : solved
                        ? 'bg-gradient-to-br from-emerald-400 to-teal-600 shadow-emerald-500/40'
                        : 'bg-gradient-to-br from-blue-400 to-indigo-600 shadow-indigo-500/40'
                    }`}
                    style={{
                      transform: `rotate(${DIR_ROTATION[simState.dir]}deg)`,
                    }}
                    aria-label={`Beacon at (${simState.x}, ${simState.y}) facing ${simState.dir}`}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-white fill-current"
                      aria-hidden="true"
                    >
                      <path d="M12 3l7 16-7-4-7 4 7-16z" />
                    </svg>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Grid Legend */}
        <div className="mt-4 flex flex-wrap items-center justify-center gap-4 sm:gap-5 text-xs text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full bg-indigo-500 inline-block" />
            Beacon
          </span>
          <span className="inline-flex items-center gap-1.5">
            <KeyRound className="w-3.5 h-3.5 text-amber-400" />
            Data Key
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-slate-700 inline-block" />
            Barrier
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded border border-indigo-400 bg-indigo-500/30 inline-block" />
            Exit Portal
          </span>
        </div>
      </div>

      {/* Right: C-Control Sequencer */}
      <div className="lg:col-span-6 space-y-5">
        <div className="rounded-xl border border-slate-800/90 bg-[#0D1428] p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3 mb-2">
            <h2 className="font-display text-lg font-semibold text-white">
              Algorithm Controls
            </h2>
            <button
              type="button"
              onClick={() => {
                if (!showHint) {
                  setShowHint(true);
                  onHintUsed();
                  soundFX.playClick();
                }
              }}
              disabled={showHint}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300 hover:text-amber-200 disabled:opacity-50 py-1 shrink-0"
            >
              <Lightbulb className="w-3.5 h-3.5" />
              {showHint ? 'Hint Shown' : 'Use Hint'}
            </button>
          </div>
          <p className="text-sm text-slate-300 leading-relaxed mb-4">
            {data.prompt}
          </p>

          {showHint && (
            <div className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200 leading-relaxed">
              <strong className="font-semibold">Hint: </strong>
              {data.hint}
            </div>
          )}

          {/* Instruction Palette */}
          <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
            <span>
              {selectedRepeatUid
                ? 'Appending inside active for-loop (tap loop header to exit)'
                : 'Tap instructions to append to main()'}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {data.allowedCommands.map((cmd) => (
              <button
                key={cmd}
                type="button"
                disabled={isRunning || solved}
                onClick={() => addCommand(cmd)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-[#080E1E] hover:border-indigo-500 hover:bg-[#121D3D] disabled:opacity-40 px-3 py-2 min-h-[40px] font-mono text-xs text-slate-100 transition-colors max-w-full overflow-x-auto whitespace-nowrap"
              >
                <Plus className="w-3 h-3 text-indigo-400 shrink-0" />
                {COMMAND_LABELS[cmd]}
              </button>
            ))}
          </div>
        </div>

        {/* Program Queue */}
        <div className="rounded-xl border border-slate-800/90 bg-[#0A1022] overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-800/80 px-4 sm:px-5 py-3 bg-[#0D152C]">
            <span className="font-mono text-xs text-slate-300">escape_route.c</span>
            <button
              type="button"
              disabled={isRunning || solved || program.length === 0}
              onClick={() => {
                soundFX.playClick();
                setProgram([]);
                setSelectedRepeatUid(null);
                stopSimulation();
              }}
              className="text-xs text-slate-400 hover:text-white disabled:opacity-40 transition-colors py-1"
            >
              Clear All
            </button>
          </div>

          <div className="p-3.5 sm:p-4 space-y-2 min-h-[180px] max-h-[300px] overflow-y-auto font-mono text-xs">
            {program.length === 0 ? (
              <div className="py-10 text-center text-slate-500 font-sans text-sm">
                Your program is empty. Add instructions above to navigate to the Exit Portal.
              </div>
            ) : (
              program.map((block, idx) => {
                const isRepeat =
                  block.type === 'repeat_2' || block.type === 'repeat_3';
                const isActiveStep = simState.activeUid === block.uid;
                const isFocusedRepeat = selectedRepeatUid === block.uid;

                return (
                  <div
                    key={block.uid}
                    className={`rounded-lg border p-2.5 transition-colors ${
                      isActiveStep
                        ? 'border-indigo-400 bg-indigo-500/20'
                        : isFocusedRepeat
                        ? 'border-blue-500/60 bg-blue-500/10'
                        : 'border-slate-800 bg-[#0E162E]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (isRepeat && !isRunning && !solved) {
                            setSelectedRepeatUid(
                              isFocusedRepeat ? null : block.uid
                            );
                          }
                        }}
                        className="flex items-center gap-2 text-left text-slate-100 min-w-0 flex-1 overflow-x-auto whitespace-nowrap"
                      >
                        <span className="text-slate-500 tabular-nums shrink-0">{idx + 1}.</span>
                        <span>
                          {COMMAND_LABELS[block.type]}
                          {isRepeat ? ' {' : ''}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={isRunning || solved}
                        onClick={() => removeBlock(block.uid)}
                        aria-label="Delete instruction block"
                        className="inline-flex items-center justify-center w-8 h-8 rounded text-slate-400 hover:text-rose-400 disabled:opacity-40 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {isRepeat && (
                      <div className="mt-2 pl-4 sm:pl-5 space-y-1">
                        {(block.body ?? []).length === 0 ? (
                          <div className="rounded bg-[#080D1B] px-2.5 py-1.5 text-slate-500 italic">
                            (empty loop body)
                          </div>
                        ) : (
                          (block.body ?? []).map((sub, subIdx) => (
                            <div
                              key={`${block.uid}-${subIdx}`}
                              className="flex items-center justify-between gap-2 rounded bg-[#080D1B] px-2.5 py-1.5 text-indigo-200"
                            >
                              <span className="overflow-x-auto whitespace-nowrap">{COMMAND_LABELS[sub]}</span>
                              <button
                                type="button"
                                disabled={isRunning || solved}
                                onClick={() => removeInnerCommand(block.uid, subIdx)}
                                aria-label="Remove loop step"
                                className="inline-flex items-center justify-center w-6 h-6 text-slate-500 hover:text-rose-300 shrink-0"
                              >
                                ×
                              </button>
                            </div>
                          ))
                        )}
                        <div className="text-slate-400">{'}'}</div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {solved && (
            <div className="mx-4 mb-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
              <span>Exit Portal reached! Preparing reward summary...</span>
            </div>
          )}

          {statusError && (
            <div className="mx-4 mb-3 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200 space-y-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{statusError}</span>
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
                  Ask AI Tutor why my route failed
                </button>
              )}
            </div>
          )}

          <div className="border-t border-slate-800/80 bg-[#0D152C] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span className="text-xs text-slate-400 tabular-nums">
              Attempts: {serverMistakes !== undefined ? serverMistakes : attempts}
            </span>
            {isRunning ? (
              <button
                type="button"
                onClick={stopSimulation}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg border border-rose-500/50 bg-rose-500/15 px-4 py-2.5 min-h-[44px] text-sm font-semibold text-rose-200 hover:bg-rose-500/25 transition-colors"
              >
                <Square className="w-4 h-4" />
                Stop & Reset
              </button>
            ) : (
              <button
                type="button"
                disabled={solved}
                onClick={handleRun}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-indigo-600 via-violet-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 disabled:opacity-40 px-5 py-2.5 min-h-[44px] text-sm font-semibold text-white transition-all"
              >
                <Play className="w-4 h-4" />
                Run Program
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
