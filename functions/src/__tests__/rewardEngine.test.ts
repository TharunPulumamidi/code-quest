import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyAttemptHintEvent,
  applyIncorrectSubmissionEvent,
  assertValidGameLevelCatalog,
  buildAttemptSessionOnCompletion,
  buildAttemptSessionOnFailure,
  buildNextAttemptSessionOnStart,
  buildServerDailyChallengeLeaderboardDoc,
  buildServerLeaderboardDoc,
  buildServerWeeklyLeaderboardDoc,
  evaluateServerStarsAndTiming,
  generateServerAttemptId,
  getCanonicalUtcDateKey,
  HttpAppError,
  isLevelUnlockedOnServer,
  normalizeAttemptSessionDoc,
  normalizeStoredUserDoc,
  processServerDailyChallengeCompletion,
  processServerLevelCompletion,
  resolveAuthoritativeMissionDateKey,
  ServerAttemptSession,
  ServerUserProgressDoc,
  validateAttemptHintPayload,
  validateCompleteDailyChallengePayload,
  validateCompleteLevelPayload,
  validateIncorrectSubmissionPayload,
  validateStartAttemptPayload,
  verifyLevelProof,
  WRONG_SUBMISSION_TYPES,
} from '../rewardEngine';
import { evaluateSlidingWindowRateLimit } from '../rateLimiter';
import {
  DAILY_CHALLENGES,
  DAILY_CHALLENGE_XP_BY_DIFFICULTY,
  getDailyChallengeForDate,
  toPlayableLevelConfig,
} from '../shared/data/dailyChallengesData';
import { GAMES_DATA } from '../shared/data/gamesData';
import { calculateXpForStars, getCanonicalUtcWeekKey } from '../shared/utils/scoring';
import {
  Direction,
  EscapeCommandItem,
  EscapeCommandType,
  GameId,
  LevelConfig,
  LevelSubmissionProof,
} from '../shared/types/game';

function createFreshUserDoc(
  uid = 'test-user-1',
  now: Date = new Date('2026-11-20T12:00:00Z')
): ServerUserProgressDoc {
  return normalizeStoredUserDoc(
    undefined,
    { uid, displayName: 'Test Player', email: 'player@example.com' },
    getCanonicalUtcDateKey(now)
  );
}

function applyOutcomeToUserDoc(
  doc: ServerUserProgressDoc,
  outcome: ReturnType<typeof processServerLevelCompletion>
): ServerUserProgressDoc {
  return {
    ...doc,
    ...outcome.nextUserFields,
  };
}

function compressEscapePath(
  path: EscapeCommandType[],
  allowedCommands: EscapeCommandType[]
): EscapeCommandItem[] {
  const allowR3 = allowedCommands.includes('repeat_3');
  const allowR2 = allowedCommands.includes('repeat_2');
  const blocks: EscapeCommandItem[] = [];
  let i = 0;
  let blockSeq = 0;

  while (i < path.length) {
    let matched = false;

    // Prefer longest repeating pattern (1..5 inner ops) that fits repeat_3 then repeat_2
    for (const repeatCount of [3, 2] as const) {
      if (repeatCount === 3 && !allowR3) continue;
      if (repeatCount === 2 && !allowR2) continue;

      for (let patLen = 5; patLen >= 1; patLen--) {
        if (i + patLen * repeatCount > path.length) continue;
        // Try multi-step pattern or single 'move' / multi-op loop
        const pattern = path.slice(i, i + patLen);
        let allMatch = true;
        for (let r = 1; r < repeatCount; r++) {
          for (let k = 0; k < patLen; k++) {
            if (path[i + r * patLen + k] !== pattern[k]) {
              allMatch = false;
              break;
            }
          }
          if (!allMatch) break;
        }
        if (allMatch && (patLen > 1 || pattern[0] === 'move')) {
          blocks.push({
            uid: `b-${blockSeq++}`,
            type: repeatCount === 3 ? 'repeat_3' : 'repeat_2',
            body: pattern,
          });
          i += patLen * repeatCount;
          matched = true;
          break;
        }
      }
      if (matched) break;
    }

    if (!matched) {
      blocks.push({ uid: `b-${blockSeq++}`, type: path[i] });
      i += 1;
    }
  }

  return blocks;
}

function solveAlgorithmEscapeBfs(level: LevelConfig): EscapeCommandItem[] {
  const data = level.algorithmEscape;
  assert.ok(data, `Expected algorithmEscape data on ${level.id}`);

  const wallSet = new Set(data.walls.map((w) => `${w.x},${w.y}`));
  const keyList = data.keys.map((k) => `${k.x},${k.y}`);
  const dirDelta: Record<Direction, { dx: number; dy: number }> = {
    N: { dx: 0, dy: -1 },
    E: { dx: 1, dy: 0 },
    S: { dx: 0, dy: 1 },
    W: { dx: -1, dy: 0 },
  };
  const turnLeft = (d: Direction): Direction => {
    const order: Direction[] = ['N', 'W', 'S', 'E'];
    return order[(order.indexOf(d) + 1) % 4];
  };
  const turnRight = (d: Direction): Direction => {
    const order: Direction[] = ['N', 'E', 'S', 'W'];
    return order[(order.indexOf(d) + 1) % 4];
  };

  interface Node {
    x: number;
    y: number;
    dir: Direction;
    keysMask: number;
    path: EscapeCommandType[];
  }

  const startMask = 0;
  const targetMask = (1 << keyList.length) - 1;
  const encode = (x: number, y: number, d: Direction, m: number) => `${x},${y},${d},${m}`;

  const queue: Node[] = [
    {
      x: data.start.x,
      y: data.start.y,
      dir: data.start.dir,
      keysMask: startMask,
      path: [],
    },
  ];
  const visited = new Set<string>([
    encode(data.start.x, data.start.y, data.start.dir, startMask),
  ]);

  const primitiveOps: EscapeCommandType[] = (
    [
      'move',
      'turn_left',
      'turn_right',
      'if_wall_turn_left',
      'if_wall_turn_right',
    ] as EscapeCommandType[]
  ).filter((op) => data.allowedCommands.includes(op));

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.x === data.exit.x && cur.y === data.exit.y && cur.keysMask === targetMask) {
      const blocks = compressEscapePath(cur.path, data.allowedCommands);
      if (blocks.length <= data.maxInstructions) {
        return blocks;
      }
    }

    if (cur.path.length >= 65) continue;

    for (const op of primitiveOps) {
      let nx = cur.x;
      let ny = cur.y;
      let ndir = cur.dir;
      let nmask = cur.keysMask;

      if (op === 'turn_left') {
        ndir = turnLeft(cur.dir);
      } else if (op === 'turn_right') {
        ndir = turnRight(cur.dir);
      } else if (op === 'if_wall_turn_left' || op === 'if_wall_turn_right') {
        const d = dirDelta[cur.dir];
        const fx = cur.x + d.dx;
        const fy = cur.y + d.dy;
        const blocked =
          fx < 0 ||
          fy < 0 ||
          fx >= data.gridSize ||
          fy >= data.gridSize ||
          wallSet.has(`${fx},${fy}`);
        if (!blocked) continue;
        ndir = op === 'if_wall_turn_right' ? turnRight(cur.dir) : turnLeft(cur.dir);
      } else if (op === 'move') {
        const d = dirDelta[cur.dir];
        nx += d.dx;
        ny += d.dy;
        if (
          nx < 0 ||
          ny < 0 ||
          nx >= data.gridSize ||
          ny >= data.gridSize ||
          wallSet.has(`${nx},${ny}`)
        ) {
          continue;
        }
        const keyIdx = keyList.indexOf(`${nx},${ny}`);
        if (keyIdx >= 0) {
          nmask |= 1 << keyIdx;
        }
      }

      const key = encode(nx, ny, ndir, nmask);
      if (!visited.has(key)) {
        visited.add(key);
        queue.push({
          x: nx,
          y: ny,
          dir: ndir,
          keysMask: nmask,
          path: [...cur.path, op],
        });
      }
    }
  }

  throw new Error(`No BFS solution found within maxInstructions (${data.maxInstructions}) for ${level.id}`);
}

function buildValidProof(level: LevelConfig): LevelSubmissionProof {
  switch (level.gameId) {
    case 'bug-hunter': {
      const data = level.bugHunter!;
      const correct = data.fixOptions.find((o) => o.isCorrect)!;
      return {
        kind: 'bug-hunter',
        bugLineIndex: data.bugLineIndex,
        selectedFixId: correct.id,
      };
    }
    case 'output-master': {
      return {
        kind: 'output-master',
        answer: level.outputMaster!.expectedOutput,
      };
    }
    case 'code-jumble': {
      return {
        kind: 'code-jumble',
        lines: [...level.codeJumble!.correctLines],
      };
    }
    case 'missing-code': {
      const filled: Record<string, string> = {};
      for (const blank of level.missingCode!.blanks) {
        filled[blank.id] = blank.correctToken;
      }
      return {
        kind: 'missing-code',
        filled,
      };
    }
    case 'algorithm-escape': {
      if (level.id === 'ae-1') {
        return {
          kind: 'algorithm-escape',
          program: [
            { uid: 'ae1-0', type: 'repeat_3', body: ['move'] },
            { uid: 'ae1-1', type: 'turn_right' },
            { uid: 'ae1-2', type: 'repeat_2', body: ['move'] },
          ],
        };
      }
      if (level.id === 'ae-19') {
        return {
          kind: 'algorithm-escape',
          program: [
            {
              uid: 'ae19-0',
              type: 'repeat_3',
              body: ['move', 'turn_right', 'move', 'turn_left'],
            },
            {
              uid: 'ae19-1',
              type: 'repeat_3',
              body: ['move', 'turn_right', 'move', 'turn_left'],
            },
          ],
        };
      }
      return {
        kind: 'algorithm-escape',
        program: solveAlgorithmEscapeBfs(level),
      };
    }
  }
}

test('All 5 game catalogs pass strict structural ordering and contain 20 levels each (100 total)', () => {
  assert.equal(GAMES_DATA.length, 5);
  let totalLevels = 0;
  for (const game of GAMES_DATA) {
    assertValidGameLevelCatalog(game.levels);
    assert.equal(game.levels.length, 20);
    totalLevels += game.levels.length;
  }
  assert.equal(totalLevels, 100);
});

test('All 5 games (all 100 levels) verify valid solutions, progress sequentially, and award server-computed XP', () => {
  const now = new Date('2026-11-20T12:00:00Z');
  let userDoc = createFreshUserDoc('u-all-games', now);

  const gameIdsToVerifyFull: GameId[] = [
    'bug-hunter',
    'output-master',
    'code-jumble',
    'missing-code',
    'algorithm-escape',
  ];

  for (const gameId of gameIdsToVerifyFull) {
    const game = GAMES_DATA.find((g) => g.id === gameId)!;
    for (const level of game.levels) {
      const attemptSession: ServerAttemptSession = {
        levelId: level.id,
        startedAtMs: now.getTime() - 12_000,
        failedSubmissions: 0,
      };
      const outcome = processServerLevelCompletion({
        currentUserDoc: userDoc,
        request: {
          gameId,
          levelId: level.id,
          timeSec: 12,
          mistakes: 0,
          hintUsed: false,
          proof: buildValidProof(level),
        },
        now,
        attemptSession,
      });

      if (gameId === 'algorithm-escape') {
        assert.ok(outcome.stars >= 2, `${level.id} should earn at least 2 stars`);
      } else {
        assert.equal(outcome.stars, 3, `${level.id} should earn 3 stars with valid session`);
        assert.equal(outcome.perfectRunVerified, true);
        assert.equal(outcome.xpGainFromLevel, calculateXpForStars(level.xpReward, 3));
      }
      assert.ok(outcome.xpGainFromLevel > 0, `${level.id} should award positive XP on first solve`);
      assert.equal(outcome.isReplay, false);
      userDoc = applyOutcomeToUserDoc(userDoc, outcome);
    }
  }

  assert.equal(Object.keys(userDoc.completedLevels).length, 100);
});

test('Invalid solutions are rejected with 400 INVALID_SOLUTION across all 5 games', () => {
  const now = new Date('2026-11-20T12:00:00Z');
  const userDoc = createFreshUserDoc('u-invalid', now);

  const invalidCases: Array<{ gameId: GameId; levelId: string; proof: LevelSubmissionProof }> = [
    {
      gameId: 'bug-hunter',
      levelId: 'bh-1',
      proof: { kind: 'bug-hunter', bugLineIndex: 99, selectedFixId: 'wrong-fix' },
    },
    {
      gameId: 'output-master',
      levelId: 'om-1',
      proof: { kind: 'output-master', answer: '__DEFINITELY_WRONG_OUTPUT__' },
    },
    {
      gameId: 'code-jumble',
      levelId: 'cj-1',
      proof: { kind: 'code-jumble', lines: ['wrong order'] },
    },
    {
      gameId: 'missing-code',
      levelId: 'mc-1',
      proof: { kind: 'missing-code', filled: { b1: '__wrong__' } },
    },
    {
      gameId: 'algorithm-escape',
      levelId: 'ae-1',
      proof: {
        kind: 'algorithm-escape',
        program: [{ uid: 'bad-0', type: 'turn_left' }],
      },
    },
  ];

  for (const tc of invalidCases) {
    assert.throws(
      () =>
        processServerLevelCompletion({
          currentUserDoc: userDoc,
          request: {
            gameId: tc.gameId,
            levelId: tc.levelId,
            timeSec: 10,
            mistakes: 0,
            hintUsed: false,
            proof: tc.proof,
          },
          now,
        }),
      (err: unknown) => err instanceof HttpAppError && err.code === 'INVALID_SOLUTION'
    );
  }
});

test('Locked levels fail closed and malformed/gapped level catalogs are rejected', () => {
  const now = new Date('2026-11-20T12:00:00Z');
  const userDoc = createFreshUserDoc('u-locked', now);
  const bhGame = GAMES_DATA.find((g) => g.id === 'bug-hunter')!;
  const level2 = bhGame.levels[1];

  // Attempting Level 2 without Level 1 must throw 403 LEVEL_LOCKED
  assert.throws(
    () =>
      processServerLevelCompletion({
        currentUserDoc: userDoc,
        request: {
          gameId: 'bug-hunter',
          levelId: level2.id,
          timeSec: 10,
          mistakes: 0,
          hintUsed: false,
          proof: buildValidProof(level2),
        },
        now,
      }),
    (err: unknown) => err instanceof HttpAppError && err.code === 'LEVEL_LOCKED'
  );

  // Missing previous level or misordered catalog must NOT auto-unlock (fail closed)
  const gappedCatalog = [bhGame.levels[0], { ...bhGame.levels[1], levelNumber: 3 }];
  assert.throws(
    () => isLevelUnlockedOnServer(gappedCatalog, 2, { [bhGame.levels[0].id]: {
      levelId: bhGame.levels[0].id,
      gameId: 'bug-hunter',
      stars: 3,
      bestTimeSec: 10,
      xpEarned: 100,
      completedAt: now.toISOString(),
    } }),
    (err: unknown) => err instanceof HttpAppError && err.code === 'INVALID_LEVEL_CATALOG'
  );
});

test('Client cannot manufacture 3-star or perfect-run bonuses without a valid server-timed session', () => {
  const now = new Date('2026-11-20T12:00:00Z');
  const userDoc = createFreshUserDoc('u-antitamper', now);
  const bh1 = GAMES_DATA.find((g) => g.id === 'bug-hunter')!.levels[0];

  // 1) No attemptSession at all, even though client claims mistakes=0, hintUsed=false, timeSec=1
  const noSessionOutcome = processServerLevelCompletion({
    currentUserDoc: userDoc,
    request: {
      gameId: 'bug-hunter',
      levelId: 'bh-1',
      timeSec: 1,
      mistakes: 0,
      hintUsed: false,
      proof: buildValidProof(bh1),
    },
    now,
    attemptSession: null,
  });

  assert.equal(noSessionOutcome.stars, 2);
  assert.equal(noSessionOutcome.perfectRunVerified, false);
  assert.equal(noSessionOutcome.nextUserFields.perfectRuns, 0);

  // 2) Instant-submit attemptSession (< 2s elapsed) also blocked from 3-star / perfectRun
  const instantSession: ServerAttemptSession = {
    levelId: 'bh-1',
    startedAtMs: now.getTime() - 500,
    failedSubmissions: 0,
  };
  const instantOutcome = processServerLevelCompletion({
    currentUserDoc: userDoc,
    request: {
      gameId: 'bug-hunter',
      levelId: 'bh-1',
      timeSec: 1,
      mistakes: 0,
      hintUsed: false,
      proof: buildValidProof(bh1),
    },
    now,
    attemptSession: instantSession,
  });

  assert.equal(instantOutcome.stars, 2);
  assert.equal(instantOutcome.perfectRunVerified, false);
  assert.equal(instantOutcome.nextUserFields.perfectRuns, 0);

  // 3) Server observed failedSubmissions=2 even though client lies with mistakes=0
  const penalizedSession: ServerAttemptSession = {
    levelId: 'bh-1',
    startedAtMs: now.getTime() - 15_000,
    failedSubmissions: 2,
  };
  const penalizedOutcome = processServerLevelCompletion({
    currentUserDoc: userDoc,
    request: {
      gameId: 'bug-hunter',
      levelId: 'bh-1',
      timeSec: 5,
      mistakes: 0,
      hintUsed: false,
      proof: buildValidProof(bh1),
    },
    now,
    attemptSession: penalizedSession,
  });

  assert.equal(penalizedOutcome.stars, 2);
  assert.equal(penalizedOutcome.perfectRunVerified, false);
  assert.equal(penalizedOutcome.nextUserFields.perfectRuns, 0);
});

test('Replay prevents duplicate XP farming and star upgrades award ONLY the XP delta', () => {
  const now = new Date('2026-11-20T12:00:00Z');
  let userDoc = createFreshUserDoc('u-replay', now);
  const bh1 = GAMES_DATA.find((g) => g.id === 'bug-hunter')!.levels[0];

  // First solve: 2 stars (hintUsed: true)
  const validSession: ServerAttemptSession = {
    levelId: 'bh-1',
    startedAtMs: now.getTime() - 10_000,
    failedSubmissions: 0,
  };
  const firstOutcome = processServerLevelCompletion({
    currentUserDoc: userDoc,
    request: {
      gameId: 'bug-hunter',
      levelId: 'bh-1',
      timeSec: 10,
      mistakes: 0,
      hintUsed: true,
      proof: buildValidProof(bh1),
    },
    now,
    attemptSession: validSession,
  });

  const twoStarXp = calculateXpForStars(bh1.xpReward, 2);
  assert.equal(firstOutcome.stars, 2);
  assert.equal(firstOutcome.xpGainFromLevel, twoStarXp);
  assert.equal(firstOutcome.isReplay, false);
  userDoc = applyOutcomeToUserDoc(userDoc, firstOutcome);

  // Replay with equal stars (2★) -> 0 level XP
  const equalReplay = processServerLevelCompletion({
    currentUserDoc: userDoc,
    request: {
      gameId: 'bug-hunter',
      levelId: 'bh-1',
      timeSec: 8,
      mistakes: 0,
      hintUsed: true,
      proof: buildValidProof(bh1),
    },
    now,
    attemptSession: validSession,
  });
  assert.equal(equalReplay.isReplay, true);
  assert.equal(equalReplay.xpGainFromLevel, 0);
  userDoc = applyOutcomeToUserDoc(userDoc, equalReplay);

  // Replay upgrading 2★ -> 3★ with valid server session -> awards ONLY delta XP and +1 perfectRun
  const upgradeReplay = processServerLevelCompletion({
    currentUserDoc: userDoc,
    request: {
      gameId: 'bug-hunter',
      levelId: 'bh-1',
      timeSec: 10,
      mistakes: 0,
      hintUsed: false,
      proof: buildValidProof(bh1),
    },
    now,
    attemptSession: validSession,
  });

  const threeStarXp = calculateXpForStars(bh1.xpReward, 3);
  assert.equal(upgradeReplay.isReplay, true);
  assert.equal(upgradeReplay.stars, 3);
  assert.equal(upgradeReplay.xpGainFromLevel, threeStarXp - twoStarXp);
  assert.equal(upgradeReplay.nextUserFields.perfectRuns, 1);
  userDoc = applyOutcomeToUserDoc(userDoc, upgradeReplay);

  // Replaying 3★ again -> 0 XP and perfectRuns does NOT double-increment
  const secondThreeStarReplay = processServerLevelCompletion({
    currentUserDoc: userDoc,
    request: {
      gameId: 'bug-hunter',
      levelId: 'bh-1',
      timeSec: 7,
      mistakes: 0,
      hintUsed: false,
      proof: buildValidProof(bh1),
    },
    now,
    attemptSession: validSession,
  });
  assert.equal(secondThreeStarReplay.xpGainFromLevel, 0);
  assert.equal(secondThreeStarReplay.nextUserFields.perfectRuns, 1);
});

test('Authoritative UTC daily missions reset at 00:00Z, ignore client dates, and prevent cross-date rollback farming', () => {
  const beforeMidnightUtc = new Date('2026-11-20T23:59:59Z');
  const afterMidnightUtc = new Date('2026-11-21T00:00:01Z');
  const rollbackDate = new Date('2026-11-19T12:00:00Z');

  let userDoc = createFreshUserDoc('u-missions', beforeMidnightUtc);
  assert.equal(userDoc.dailyMissions.date, '2026-11-20');

  const bh1 = GAMES_DATA.find((g) => g.id === 'bug-hunter')!.levels[0];
  const bh2 = GAMES_DATA.find((g) => g.id === 'bug-hunter')!.levels[1];

  const solve1 = processServerLevelCompletion({
    currentUserDoc: userDoc,
    request: {
      gameId: 'bug-hunter',
      levelId: 'bh-1',
      timeSec: 15,
      mistakes: 0,
      hintUsed: false,
      proof: buildValidProof(bh1),
    },
    now: beforeMidnightUtc,
    attemptSession: {
      levelId: 'bh-1',
      startedAtMs: beforeMidnightUtc.getTime() - 15_000,
      failedSubmissions: 0,
    },
  });
  assert.equal(solve1.missionDateKey, '2026-11-20');
  userDoc = applyOutcomeToUserDoc(userDoc, solve1);

  // Attempting to roll back to an earlier UTC date keeps stored 2026-11-20 date (no rollback reset!)
  assert.equal(
    resolveAuthoritativeMissionDateKey(userDoc.dailyMissions, rollbackDate),
    '2026-11-20'
  );

  // Advancing past UTC midnight rolls missions cleanly onto 2026-11-21
  const solveAfterMidnight = processServerLevelCompletion({
    currentUserDoc: userDoc,
    request: {
      gameId: 'bug-hunter',
      levelId: 'bh-2',
      timeSec: 15,
      mistakes: 0,
      hintUsed: false,
      proof: buildValidProof(bh2),
    },
    now: afterMidnightUtc,
    attemptSession: {
      levelId: 'bh-2',
      startedAtMs: afterMidnightUtc.getTime() - 15_000,
      failedSubmissions: 0,
    },
  });
  assert.equal(solveAfterMidnight.missionDateKey, '2026-11-21');
  assert.equal(solveAfterMidnight.nextUserFields.dailyMissions.date, '2026-11-21');
});

test('validateCompleteLevelPayload enforces strict field bounds, allowed gameIds, and proof sizes', () => {
  // Invalid gameId
  assert.throws(
    () =>
      validateCompleteLevelPayload({
        gameId: 'hacked-game',
        levelId: 'bh-1',
        timeSec: 10,
        mistakes: 0,
        hintUsed: false,
        proof: { kind: 'bug-hunter', bugLineIndex: 0, selectedFixId: 'a' },
      }),
    (e: unknown) => e instanceof HttpAppError && e.code === 'INVALID_GAME'
  );

  // Out-of-bounds timeSec
  assert.throws(
    () =>
      validateCompleteLevelPayload({
        gameId: 'bug-hunter',
        levelId: 'bh-1',
        timeSec: -5,
        mistakes: 0,
        hintUsed: false,
        proof: { kind: 'bug-hunter', bugLineIndex: 0, selectedFixId: 'a' },
      }),
    (e: unknown) => e instanceof HttpAppError && e.code === 'INVALID_TIME_SEC'
  );

  // Non-integer / excessive mistakes
  assert.throws(
    () =>
      validateCompleteLevelPayload({
        gameId: 'bug-hunter',
        levelId: 'bh-1',
        timeSec: 10,
        mistakes: 999,
        hintUsed: false,
        proof: { kind: 'bug-hunter', bugLineIndex: 0, selectedFixId: 'a' },
      }),
    (e: unknown) => e instanceof HttpAppError && e.code === 'INVALID_MISTAKES'
  );

  // Non-boolean hintUsed
  assert.throws(
    () =>
      validateCompleteLevelPayload({
        gameId: 'bug-hunter',
        levelId: 'bh-1',
        timeSec: 10,
        mistakes: 0,
        hintUsed: 'false',
        proof: { kind: 'bug-hunter', bugLineIndex: 0, selectedFixId: 'a' },
      }),
    (e: unknown) => e instanceof HttpAppError && e.code === 'INVALID_HINT_FLAG'
  );

  // Oversized request body (> 16KB)
  assert.throws(
    () =>
      validateCompleteLevelPayload({
        gameId: 'output-master',
        levelId: 'om-1',
        timeSec: 10,
        mistakes: 0,
        hintUsed: false,
        proof: { kind: 'output-master', answer: 'x'.repeat(20_000) },
      }),
    (e: unknown) => e instanceof HttpAppError && e.code === 'PAYLOAD_TOO_LARGE'
  );

  // Valid payload succeeds and strips unexpected client-supplied fields like dateKey/xp
  const valid = validateCompleteLevelPayload({
    gameId: 'output-master',
    levelId: 'om-1',
    timeSec: 14.4,
    mistakes: 1,
    hintUsed: false,
    requestId: 'req_1234567890',
    dateKey: '1999-01-01',
    proof: { kind: 'output-master', answer: '42' },
  });
  assert.equal(valid.timeSec, 14);
  assert.equal(valid.requestId, 'req_1234567890');
  assert.equal('dateKey' in valid, false);
});

test('Sliding-window rate limiter enforces quota, reports retryAfterSec, and resets after window expires', () => {
  let timestamps: number[] = [];
  const t0 = 1_700_000_000_000;

  // Allow up to 3 requests in a 60s window
  for (let i = 0; i < 3; i++) {
    const res = evaluateSlidingWindowRateLimit({
      timestampsMs: timestamps,
      nowMs: t0 + i * 1000,
      windowMs: 60_000,
      maxRequests: 3,
    });
    assert.equal(res.allowed, true);
    timestamps = res.nextTimestampsMs;
  }

  // 4th request inside the window is rejected
  const blocked = evaluateSlidingWindowRateLimit({
    timestampsMs: timestamps,
    nowMs: t0 + 5_000,
    windowMs: 60_000,
    maxRequests: 3,
  });
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec >= 55);

  // Request after window expires is allowed again
  const recovered = evaluateSlidingWindowRateLimit({
    timestampsMs: timestamps,
    nowMs: t0 + 61_000,
    windowMs: 60_000,
    maxRequests: 3,
  });
  assert.equal(recovered.allowed, true);
});

test('Curriculum integrity: progressive difficulty, corrected C levels, unique prompts, and non-spoiling hints across all 100 levels', () => {
  const expectedTier = (num: number) => {
    if (num <= 5) return 'Beginner';
    if (num <= 10) return 'Easy';
    if (num <= 15) return 'Intermediate';
    return 'Advanced';
  };

  for (const game of GAMES_DATA) {
    const seenTitles = new Set<string>();
    for (const lvl of game.levels) {
      assert.equal(
        lvl.difficulty,
        expectedTier(lvl.levelNumber),
        `${lvl.id} has unexpected difficulty ${lvl.difficulty}`
      );
      assert.ok(!seenTitles.has(lvl.title), `Duplicate title in ${game.id}: ${lvl.title}`);
      seenTitles.add(lvl.title);
    }
  }

  // Bug Hunter structural checks & bh-18 fix verification
  const bh = GAMES_DATA.find((g) => g.id === 'bug-hunter')!;
  for (const lvl of bh.levels) {
    const d = lvl.bugHunter!;
    assert.ok(d.lines.length >= 4, `${lvl.id} lines too short`);
    assert.ok(d.bugLineIndex >= 0 && d.bugLineIndex < d.lines.length, `${lvl.id} bugLineIndex OOB`);
    const correctCount = d.fixOptions.filter((o) => o.isCorrect).length;
    assert.equal(correctCount, 1, `${lvl.id} must have exactly 1 correct fix option`);
    assert.ok(d.fixOptions.length >= 3, `${lvl.id} needs >= 3 options`);
    assert.ok(d.bugLineHint.trim().length > 10, `${lvl.id} missing bugLineHint`);
    assert.ok(d.explanation.trim().length > 10, `${lvl.id} missing explanation`);
  }
  const bh18 = bh.levels.find((l) => l.id === 'bh-18')!;
  assert.equal(
    bh18.bugHunter!.fixOptions.find((o) => o.isCorrect)!.code,
    '    int len = sizeof(items) / sizeof(items[0]);'
  );

  // Output Master uniqueness, updated om-4 / om-11, and non-spoiling traceSteps
  const om = GAMES_DATA.find((g) => g.id === 'output-master')!;
  const omOutputs = new Set<string>();
  for (const lvl of om.levels) {
    const d = lvl.outputMaster!;
    assert.ok(d.traceSteps.length >= 1, `${lvl.id} missing traceSteps`);
    assert.ok(d.explanation.trim().length > 10, `${lvl.id} missing explanation`);
    assert.ok(
      !omOutputs.has(`${d.code}::${d.expectedOutput}`),
      `Duplicate code/output pair on ${lvl.id}`
    );
    omOutputs.add(`${d.code}::${d.expectedOutput}`);
  }
  const om4 = om.levels.find((l) => l.id === 'om-4')!;
  assert.equal(om4.title, 'Counting Loop Format');
  assert.equal(om4.outputMaster!.expectedOutput, '1234');
  const om11 = om.levels.find((l) => l.id === 'om-11')!;
  assert.equal(om11.outputMaster!.expectedOutput, '19');

  // Exact level IDs for all 5 games (bh-1..20, om-1..20, cj-1..20, mc-1..20, ae-1..20)
  const expectedPrefixes: Record<GameId, string> = {
    'bug-hunter': 'bh',
    'output-master': 'om',
    'code-jumble': 'cj',
    'missing-code': 'mc',
    'algorithm-escape': 'ae',
  };
  for (const game of GAMES_DATA) {
    const prefix = expectedPrefixes[game.id];
    for (let idx = 0; idx < 20; idx++) {
      assert.equal(game.levels[idx].id, `${prefix}-${idx + 1}`);
      assert.equal(game.levels[idx].levelNumber, idx + 1);
    }
  }

  // Code Jumble beginner swap and line integrity
  const cj = GAMES_DATA.find((g) => g.id === 'code-jumble')!;
  assert.equal(cj.levels[0].title, 'Rectangle Metrics');
  assert.equal(cj.levels[1].title, 'Clean Variable Swap');
  for (const lvl of cj.levels) {
    const d = lvl.codeJumble!;
    assert.ok(d.correctLines.length >= 4, `${lvl.id} should have >= 4 lines`);
    assert.ok(d.hintFirstLine.trim().length > 10, `${lvl.id} missing hint`);
    assert.notEqual(
      d.hintFirstLine.trim(),
      d.correctLines[0].trim(),
      `${lvl.id} hint should guide rather than repeat line 1 verbatim`
    );
  }

  // Missing Code conceptual hints and tokenBank completeness
  const mc = GAMES_DATA.find((g) => g.id === 'missing-code')!;
  for (const lvl of mc.levels) {
    const d = lvl.missingCode!;
    assert.ok(d.hint && d.hint.trim().length > 10, `${lvl.id} missing conceptual hint`);
    const blankRefs = new Set<string>();
    for (const seg of d.codeLines.flat()) {
      if (typeof seg !== 'string' && seg.blankId) {
        blankRefs.add(seg.blankId);
      }
    }
    for (const blank of d.blanks) {
      assert.ok(
        blankRefs.has(blank.id),
        `${lvl.id} codeLines missing blank placeholder "${blank.id}"`
      );
      assert.ok(
        d.tokenBank.includes(blank.correctToken),
        `${lvl.id} tokenBank missing correct token "${blank.correctToken}"`
      );
    }
  }

  // Algorithm Escape geometry sanity
  const ae = GAMES_DATA.find((g) => g.id === 'algorithm-escape')!;
  for (const lvl of ae.levels) {
    const d = lvl.algorithmEscape!;
    const walls = new Set(d.walls.map((w) => `${w.x},${w.y}`));
    assert.ok(!walls.has(`${d.start.x},${d.start.y}`), `${lvl.id} start inside wall`);
    assert.ok(!walls.has(`${d.exit.x},${d.exit.y}`), `${lvl.id} exit inside wall`);
    for (const k of d.keys) {
      assert.ok(!walls.has(`${k.x},${k.y}`), `${lvl.id} key inside wall`);
    }
    assert.ok(d.hint.trim().length > 10, `${lvl.id} missing hint`);
  }
});

test('Attempt tracking preserves failedSubmissions and startedAtMs across restarts, and tracks history across retries and completions', () => {
  const uid = 'u-attempt-history';
  const t0 = 1_700_000_000_000;
  const bh1 = GAMES_DATA.find((g) => g.id === 'bug-hunter')!.levels[0];

  // 1) Initial start creates active session with 0 failures
  const s1 = buildNextAttemptSessionOnStart({
    existing: null,
    uid,
    gameId: 'bug-hunter',
    levelId: 'bh-1',
    nowMs: t0,
  });
  assert.equal(s1.status, 'active');
  assert.equal(s1.failedSubmissions, 0);
  assert.equal(s1.lifetimeFailedSubmissions, 0);
  assert.equal(s1.startedAtMs, t0);

  // 2) Two failed submissions increment both failedSubmissions and lifetimeFailedSubmissions
  const f1 = buildAttemptSessionOnFailure({
    existing: s1,
    uid,
    gameId: 'bug-hunter',
    levelId: 'bh-1',
    nowMs: t0 + 5_000,
  });
  const f2 = buildAttemptSessionOnFailure({
    existing: f1,
    uid,
    gameId: 'bug-hunter',
    levelId: 'bh-1',
    nowMs: t0 + 10_000,
  });
  assert.equal(f2.failedSubmissions, 2);
  assert.equal(f2.lifetimeFailedSubmissions, 2);
  assert.equal(f2.startedAtMs, t0);

  // 3) Restarting the level mid-attempt (startLevelAttempt again) MUST NOT reset failedSubmissions or rewind startedAtMs
  const restarted = buildNextAttemptSessionOnStart({
    existing: f2,
    uid,
    gameId: 'bug-hunter',
    levelId: 'bh-1',
    nowMs: t0 + 120_000,
  });
  assert.equal(restarted.status, 'active');
  assert.equal(restarted.failedSubmissions, 2);
  assert.equal(restarted.lifetimeFailedSubmissions, 2);
  assert.equal(restarted.startedAtMs, t0);
  assert.equal(restarted.restartCount, 1);

  // 4) Submitting valid proof after restart still enforces server failures (caps at 2 stars, no perfect run)
  const freshUser = createFreshUserDoc(uid, new Date(t0));
  const outcomeWithRestarts = processServerLevelCompletion({
    currentUserDoc: freshUser,
    request: {
      gameId: 'bug-hunter',
      levelId: 'bh-1',
      timeSec: 4,
      mistakes: 0,
      hintUsed: false,
      proof: buildValidProof(bh1),
    },
    now: new Date(t0 + 125_000),
    attemptSession: restarted,
  });
  assert.equal(outcomeWithRestarts.stars, 2);
  assert.equal(outcomeWithRestarts.perfectRunVerified, false);

  // 5) Completing records status='completed', completedCount=1, and preserves lifetimeFailedSubmissions=2
  const completedSession = buildAttemptSessionOnCompletion({
    existing: restarted,
    uid,
    gameId: 'bug-hunter',
    levelId: 'bh-1',
    nowMs: t0 + 125_000,
  });
  assert.equal(completedSession.status, 'completed');
  assert.equal(completedSession.failedSubmissions, 0);
  assert.equal(completedSession.lifetimeFailedSubmissions, 2);
  assert.equal(completedSession.completedCount, 1);

  // 6) Stale 'completed' session without a new startLevelAttempt call cannot be reused to spoof 3-star timing
  const staleEval = evaluateServerStarsAndTiming({
    level: bh1,
    clientMistakes: 0,
    clientHintUsed: false,
    clientTimeSec: 5,
    proof: buildValidProof(bh1),
    attemptSession: completedSession,
    nowMs: t0 + 200_000,
  });
  assert.equal(staleEval.stars, 2);
  assert.equal(staleEval.perfectRunVerified, false);

  // 7) Post-completion retry starts fresh active attempt while preserving lifetimeFailedSubmissions and completedCount
  const postCompletionRetry = buildNextAttemptSessionOnStart({
    existing: completedSession,
    uid,
    gameId: 'bug-hunter',
    levelId: 'bh-1',
    nowMs: t0 + 210_000,
  });
  assert.equal(postCompletionRetry.status, 'active');
  assert.equal(postCompletionRetry.failedSubmissions, 0);
  assert.equal(postCompletionRetry.lifetimeFailedSubmissions, 2);
  assert.equal(postCompletionRetry.completedCount, 1);
  assert.equal(postCompletionRetry.startedAtMs, t0 + 210_000);

  // 8) Failure recorded BEFORE startLevelAttempt is still preserved when startLevelAttempt later initializes startedAtMs
  const failBeforeStart = buildAttemptSessionOnFailure({
    existing: null,
    uid,
    gameId: 'bug-hunter',
    levelId: 'bh-2',
    nowMs: t0 + 1_000,
  });
  assert.equal(failBeforeStart.startedAtMs, 0);
  assert.equal(failBeforeStart.failedSubmissions, 1);
  const startedAfterFail = buildNextAttemptSessionOnStart({
    existing: normalizeAttemptSessionDoc(failBeforeStart, 'bh-2'),
    uid,
    gameId: 'bug-hunter',
    levelId: 'bh-2',
    nowMs: t0 + 2_000,
  });
  assert.equal(startedAfterFail.startedAtMs, t0 + 2_000);
  assert.equal(startedAfterFail.failedSubmissions, 1);
  assert.equal(startedAfterFail.lifetimeFailedSubmissions, 1);
});

test('Unlock progression enforces sequential unlock across all 5 games and Algorithm Escape par penalty caps over-par runs at 2 stars', () => {
  const now = new Date('2026-11-20T12:00:00Z');
  const completed: ServerUserProgressDoc['completedLevels'] = {};

  for (const game of GAMES_DATA) {
    assert.equal(isLevelUnlockedOnServer(game.levels, 1, completed), true);
    assert.equal(isLevelUnlockedOnServer(game.levels, 2, completed), false);
    assert.equal(isLevelUnlockedOnServer(game.levels, 20, completed), false);
  }

  // Algorithm Escape over-par program (> parInstructions + 1) triggers parPenalty -> 2 stars max
  const ae1 = GAMES_DATA.find((g) => g.id === 'algorithm-escape')!.levels[0];
  const aeEval = evaluateServerStarsAndTiming({
    level: ae1,
    clientMistakes: 0,
    clientHintUsed: false,
    clientTimeSec: 10,
    proof: {
      kind: 'algorithm-escape',
      // Valid 6-block solution (parInstructions is 4, so > parInstructions + 1)
      program: [
        { uid: '1', type: 'move' },
        { uid: '2', type: 'move' },
        { uid: '3', type: 'move' },
        { uid: '4', type: 'turn_right' },
        { uid: '5', type: 'move' },
        { uid: '6', type: 'move' },
      ],
    },
    attemptSession: {
      levelId: 'ae-1',
      startedAtMs: now.getTime() - 10_000,
      failedSubmissions: 0,
      status: 'active',
    },
    nowMs: now.getTime(),
  });
  assert.equal(aeEval.stars, 2);
  assert.equal(aeEval.perfectRunVerified, false);
});

test('Server-authoritative wrong submissions cover all 5 games, deduplicate replays, and block fabricated/stale IDs', () => {
  const uid = 'u-wrong-tracking';
  const t0 = 1_700_000_000_000;
  const attemptId = generateServerAttemptId();

  let session = buildNextAttemptSessionOnStart({
    existing: null,
    uid,
    gameId: 'bug-hunter',
    levelId: 'bh-1',
    nowMs: t0,
    newAttemptId: attemptId,
  });

  // Record every wrong submission type and verify atomic increments
  let expectedCount = 0;
  for (const subType of WRONG_SUBMISSION_TYPES) {
    expectedCount += 1;
    const eventId = `evt_${subType}_${expectedCount}_abcdef`;
    const res = applyIncorrectSubmissionEvent({
      existingAttempt: session,
      existingEvent: null,
      uid,
      gameId: 'bug-hunter',
      levelId: 'bh-1',
      attemptId,
      eventId,
      submissionType: subType,
      nowMs: t0 + expectedCount * 1000,
    });
    assert.equal(res.duplicate, false);
    assert.ok(res.nextEventDoc);
    assert.equal(res.nextEventDoc!.submissionType, subType);
    assert.equal(res.nextAttempt.failedSubmissions, expectedCount);
    assert.equal(res.nextAttempt.lifetimeFailedSubmissions, expectedCount);
    assert.equal(res.nextAttempt.startedAtMs, t0);
    session = res.nextAttempt;

    // Duplicate replay of exact same eventId does NOT increment again
    const dupRes = applyIncorrectSubmissionEvent({
      existingAttempt: session,
      existingEvent: res.nextEventDoc as unknown as Record<string, unknown>,
      uid,
      gameId: 'bug-hunter',
      levelId: 'bh-1',
      attemptId,
      eventId,
      submissionType: subType,
      nowMs: t0 + expectedCount * 1000 + 200,
    });
    assert.equal(dupRes.duplicate, true);
    assert.equal(dupRes.nextEventDoc, null);
    assert.equal(dupRes.nextAttempt.failedSubmissions, expectedCount);
  }

  // Reusing an existing eventId across another level/attempt/kind throws 409 EVENT_ID_CONFLICT
  assert.throws(
    () =>
      applyIncorrectSubmissionEvent({
        existingAttempt: session,
        existingEvent: {
          eventId: 'evt_wrong_line_1_abcdef',
          uid,
          gameId: 'bug-hunter',
          levelId: 'bh-1',
          attemptId,
          kind: 'incorrect_submission',
        },
        uid,
        gameId: 'bug-hunter',
        levelId: 'bh-2',
        attemptId,
        eventId: 'evt_wrong_line_1_abcdef',
        submissionType: 'wrong_line',
        nowMs: t0 + 20_000,
      }),
    (e: unknown) => e instanceof HttpAppError && e.code === 'EVENT_ID_CONFLICT'
  );

  // Fabricated attemptId is rejected with 409 ATTEMPT_MISMATCH
  assert.throws(
    () =>
      applyIncorrectSubmissionEvent({
        existingAttempt: session,
        existingEvent: null,
        uid,
        gameId: 'bug-hunter',
        levelId: 'bh-1',
        attemptId: 'att_fabricated_99999999',
        eventId: 'evt_fabricated_attempt_1234',
        submissionType: 'wrong_fix',
        nowMs: t0 + 21_000,
      }),
    (e: unknown) => e instanceof HttpAppError && e.code === 'ATTEMPT_MISMATCH'
  );

  // Missing or completed attempt is rejected with 409 ATTEMPT_NOT_ACTIVE
  assert.throws(
    () =>
      applyIncorrectSubmissionEvent({
        existingAttempt: null,
        existingEvent: null,
        uid,
        gameId: 'bug-hunter',
        levelId: 'bh-2',
        attemptId: 'att_missing_12345678',
        eventId: 'evt_missing_attempt_1234',
        submissionType: 'wrong_output',
        nowMs: t0 + 22_000,
      }),
    (e: unknown) => e instanceof HttpAppError && e.code === 'ATTEMPT_NOT_ACTIVE'
  );
});

test('Concurrent incorrect-submission transactions serialize cleanly with zero double-counting or lost updates', async () => {
  const uid = 'u-concurrent';
  const t0 = 1_700_000_000_000;
  const attemptId = generateServerAttemptId();
  let storedAttempt: ServerAttemptSession | null = buildNextAttemptSessionOnStart({
    existing: null,
    uid,
    gameId: 'missing-code',
    levelId: 'mc-1',
    nowMs: t0,
    newAttemptId: attemptId,
  });
  const storedEvents = new Map<string, Record<string, unknown>>();

  // Simulate Firestore transaction serialization queue
  let txChain = Promise.resolve();
  const runSerializedWrongSubmission = (eventId: string, idx: number) => {
    const task = txChain.then(async () => {
      await new Promise((r) => setTimeout(r, 1));
      const existingEvent = storedEvents.get(`${uid}_${eventId}`) ?? null;
      const res = applyIncorrectSubmissionEvent({
        existingAttempt: storedAttempt,
        existingEvent,
        uid,
        gameId: 'missing-code',
        levelId: 'mc-1',
        attemptId,
        eventId,
        submissionType: 'wrong_blanks',
        nowMs: t0 + idx * 100,
      });
      if (!res.duplicate && res.nextEventDoc) {
        storedAttempt = res.nextAttempt;
        storedEvents.set(`${uid}_${eventId}`, res.nextEventDoc as unknown as Record<string, unknown>);
      }
      return res;
    });
    txChain = task.then(
      () => undefined,
      () => undefined
    );
    return task;
  };

  // 1) 5 concurrent requests with the SAME eventId must result in only 1 increment
  const sameIdResults = await Promise.all(
    Array.from({ length: 5 }, (_, i) => runSerializedWrongSubmission('evt_same_concurrent_01', i))
  );
  assert.equal(sameIdResults.filter((r) => !r.duplicate).length, 1);
  assert.equal(sameIdResults.filter((r) => r.duplicate).length, 4);
  assert.equal(storedAttempt!.failedSubmissions, 1);
  assert.equal(storedAttempt!.lifetimeFailedSubmissions, 1);

  // 2) 4 concurrent requests with DISTINCT eventIds must all serialize cleanly (total 5)
  const distinctResults = await Promise.all(
    [1, 2, 3, 4].map((n) => runSerializedWrongSubmission(`evt_distinct_concurrent_0${n}`, n))
  );
  assert.equal(distinctResults.filter((r) => !r.duplicate).length, 4);
  assert.equal(storedAttempt!.failedSubmissions, 5);
  assert.equal(storedAttempt!.lifetimeFailedSubmissions, 5);
});

test('Server hint tracking + authoritative completion ignore spoofed client mistakes, hintUsed, timeSec, and stars', () => {
  const uid = 'u-server-auth-eval';
  const t0 = 1_700_000_000_000;
  const attemptId = generateServerAttemptId();
  const om1 = GAMES_DATA.find((g) => g.id === 'output-master')!.levels[0];
  let userDoc = createFreshUserDoc(uid, new Date(t0));

  let session = buildNextAttemptSessionOnStart({
    existing: null,
    uid,
    gameId: 'output-master',
    levelId: 'om-1',
    nowMs: t0,
    newAttemptId: attemptId,
  });

  // Record 1 server hint and 1 server wrong output
  const hintRes = applyAttemptHintEvent({
    existingAttempt: session,
    existingEvent: null,
    uid,
    gameId: 'output-master',
    levelId: 'om-1',
    attemptId,
    eventId: 'evt_hint_om1_0001',
    nowMs: t0 + 4_000,
  });
  session = hintRes.nextAttempt;
  assert.equal(session.hintsUsed, 1);
  assert.equal(session.lifetimeHintsUsed, 1);

  const wrongRes = applyIncorrectSubmissionEvent({
    existingAttempt: session,
    existingEvent: null,
    uid,
    gameId: 'output-master',
    levelId: 'om-1',
    attemptId,
    eventId: 'evt_wrong_om1_0001',
    submissionType: 'wrong_output',
    nowMs: t0 + 9_000,
  });
  session = wrongRes.nextAttempt;

  // Unfinished restart preserves attemptId, startedAtMs, failedSubmissions=1, and hintsUsed=1
  const restarted = buildNextAttemptSessionOnStart({
    existing: session,
    uid,
    gameId: 'output-master',
    levelId: 'om-1',
    nowMs: t0 + 30_000,
  });
  assert.equal(restarted.attemptId, attemptId);
  assert.equal(restarted.startedAtMs, t0);
  assert.equal(restarted.failedSubmissions, 1);
  assert.equal(restarted.hintsUsed, 1);
  assert.equal(restarted.restartCount, 1);

  // Client claims perfect run (mistakes: 0, hintUsed: false, timeSec: 3) 45s later -> server overrides all three!
  const outcome = processServerLevelCompletion({
    currentUserDoc: userDoc,
    request: {
      gameId: 'output-master',
      levelId: 'om-1',
      attemptId,
      timeSec: 3,
      mistakes: 0,
      hintUsed: false,
      proof: buildValidProof(om1),
    },
    now: new Date(t0 + 45_000),
    attemptSession: restarted,
  });

  assert.equal(outcome.effectiveTimeSec, 45);
  assert.equal(outcome.effectiveMistakes, 1);
  assert.equal(outcome.hintUsed, true);
  assert.equal(outcome.stars, 2);
  assert.equal(outcome.perfectRunVerified, false);
  assert.equal(outcome.xpGainFromLevel, calculateXpForStars(om1.xpReward, 2));
  userDoc = applyOutcomeToUserDoc(userDoc, outcome);

  // Completing archives attemptHistory without losing lifetime counters
  const completedSession = buildAttemptSessionOnCompletion({
    existing: restarted,
    uid,
    gameId: 'output-master',
    levelId: 'om-1',
    nowMs: t0 + 45_000,
  });
  assert.equal(completedSession.status, 'completed');
  assert.equal(completedSession.completedCount, 1);
  assert.equal(completedSession.lifetimeFailedSubmissions, 1);
  assert.equal(completedSession.lifetimeHintsUsed, 1);
  assert.equal(completedSession.attemptHistory?.length, 1);
  assert.deepEqual(completedSession.attemptHistory?.[0], {
    attemptId,
    startedAtMs: t0,
    completedAtMs: t0 + 45_000,
    failedSubmissions: 1,
    hintsUsed: 1,
  });

  // Fresh post-completion retry gets a new attemptId & clean active counters while preserving attemptHistory
  const retryAttemptId = generateServerAttemptId();
  const retrySession = buildNextAttemptSessionOnStart({
    existing: completedSession,
    uid,
    gameId: 'output-master',
    levelId: 'om-1',
    nowMs: t0 + 60_000,
    newAttemptId: retryAttemptId,
  });
  assert.equal(retrySession.status, 'active');
  assert.equal(retrySession.attemptId, retryAttemptId);
  assert.notEqual(retrySession.attemptId, attemptId);
  assert.equal(retrySession.failedSubmissions, 0);
  assert.equal(retrySession.hintsUsed, 0);
  assert.equal(retrySession.lifetimeFailedSubmissions, 1);
  assert.equal(retrySession.lifetimeHintsUsed, 1);
  assert.equal(retrySession.completedCount, 1);
  assert.equal(retrySession.attemptHistory?.length, 1);
});

test('Payload validators reject malformed eventId, attemptId, and submissionType values', () => {
  assert.throws(
    () => validateStartAttemptPayload({ gameId: 'invalid', levelId: 'bh-1' }),
    (e: unknown) => e instanceof HttpAppError && e.code === 'INVALID_GAME'
  );
  assert.throws(
    () =>
      validateIncorrectSubmissionPayload({
        gameId: 'bug-hunter',
        levelId: 'bh-1',
        attemptId: 'short',
        eventId: 'evt_12345678',
        submissionType: 'wrong_line',
      }),
    (e: unknown) => e instanceof HttpAppError && e.code === 'INVALID_ATTEMPT_ID'
  );
  assert.throws(
    () =>
      validateIncorrectSubmissionPayload({
        gameId: 'bug-hunter',
        levelId: 'bh-1',
        attemptId: 'att_12345678',
        eventId: 'bad id!',
        submissionType: 'wrong_line',
      }),
    (e: unknown) => e instanceof HttpAppError && e.code === 'INVALID_EVENT_ID'
  );
  assert.throws(
    () =>
      validateIncorrectSubmissionPayload({
        gameId: 'bug-hunter',
        levelId: 'bh-1',
        attemptId: 'att_12345678',
        eventId: 'evt_12345678',
        submissionType: 'cheat_override',
      }),
    (e: unknown) => e instanceof HttpAppError && e.code === 'INVALID_SUBMISSION_TYPE'
  );
  assert.throws(
    () =>
      validateAttemptHintPayload({
        gameId: 'code-jumble',
        levelId: 'cj-1',
        attemptId: 'att_12345678',
        eventId: 'bad',
      }),
    (e: unknown) => e instanceof HttpAppError && e.code === 'INVALID_EVENT_ID'
  );
});

test('Public leaderboard payload exposes only PII-free fields required by schema', () => {
  const doc = buildServerLeaderboardDoc({
    uid: 'u-leaderboard-check',
    displayName: '  Ada Lovelace  ',
    totalXp: 1500,
    streakDays: 4,
    completedLevels: {
      'bh-1': {
        levelId: 'bh-1',
        gameId: 'bug-hunter',
        stars: 3,
        bestTimeSec: 12,
        xpEarned: 125,
        completedAt: '2026-11-20T12:00:00Z',
      },
    },
  });

  assert.deepEqual(Object.keys(doc).sort(), [
    'displayName',
    'rankTitle',
    'solvedCount',
    'specialty',
    'streakDays',
    'totalXp',
    'uid',
  ]);
  assert.equal(doc.uid, 'u-leaderboard-check');
  assert.equal(doc.displayName, 'Ada Lovelace');
  assert.equal(doc.totalXp, 1500);
  assert.equal(doc.solvedCount, 1);
  assert.equal(doc.streakDays, 4);
  assert.equal(typeof doc.rankTitle, 'string');
  assert.equal(doc.specialty, 'Bug Hunter');
  assert.equal('email' in doc, false);
  assert.equal('completedLevels' in doc, false);
});

test('Server UTC daily streak increments on consecutive days, holds same day, resets after gaps, and ignores replays', () => {
  const day1 = new Date('2026-02-27T22:00:00Z');
  const sameDayLater = new Date('2026-02-27T23:55:00Z');
  const day2 = new Date('2026-02-28T01:00:00Z');
  const day3LeapBoundary = new Date('2026-03-01T12:00:00Z');
  const day3ReplayLater = new Date('2026-03-02T12:00:00Z');
  const gapDay = new Date('2026-03-05T12:00:00Z');

  const bhLevels = GAMES_DATA.find((g) => g.id === 'bug-hunter')!.levels;
  let userDoc = createFreshUserDoc('u-streak', day1);
  // Simulate legacy user doc missing lastActiveDateKey
  userDoc = { ...userDoc, streakDays: 0, lastActiveDateKey: '' };

  const makeSession = (levelId: string, now: Date): ServerAttemptSession => ({
    levelId,
    startedAtMs: now.getTime() - 10_000,
    failedSubmissions: 0,
    hintsUsed: 0,
    status: 'active',
  });

  // 1) First ever completion -> streakDays becomes 1, lastActiveDateKey = 2026-02-27
  const o1 = processServerLevelCompletion({
    currentUserDoc: userDoc,
    request: {
      gameId: 'bug-hunter',
      levelId: 'bh-1',
      timeSec: 10,
      mistakes: 0,
      hintUsed: false,
      proof: buildValidProof(bhLevels[0]),
    },
    now: day1,
    attemptSession: makeSession('bh-1', day1),
  });
  assert.equal(o1.isReplay, false);
  assert.equal(o1.nextUserFields.streakDays, 1);
  assert.equal(o1.nextUserFields.lastActiveDateKey, '2026-02-27');
  assert.equal(o1.leaderboardDoc.streakDays, 1);
  userDoc = applyOutcomeToUserDoc(userDoc, o1);

  // 2) Another non-replay solve on the same UTC day -> streakDays stays 1
  const o2 = processServerLevelCompletion({
    currentUserDoc: userDoc,
    request: {
      gameId: 'bug-hunter',
      levelId: 'bh-2',
      timeSec: 10,
      mistakes: 0,
      hintUsed: false,
      proof: buildValidProof(bhLevels[1]),
    },
    now: sameDayLater,
    attemptSession: makeSession('bh-2', sameDayLater),
  });
  assert.equal(o2.nextUserFields.streakDays, 1);
  assert.equal(o2.nextUserFields.lastActiveDateKey, '2026-02-27');
  userDoc = applyOutcomeToUserDoc(userDoc, o2);

  // 3) Next UTC day -> streakDays becomes 2
  const o3 = processServerLevelCompletion({
    currentUserDoc: userDoc,
    request: {
      gameId: 'bug-hunter',
      levelId: 'bh-3',
      timeSec: 10,
      mistakes: 0,
      hintUsed: false,
      proof: buildValidProof(bhLevels[2]),
    },
    now: day2,
    attemptSession: makeSession('bh-3', day2),
  });
  assert.equal(o3.nextUserFields.streakDays, 2);
  assert.equal(o3.nextUserFields.lastActiveDateKey, '2026-02-28');
  assert.equal(o3.leaderboardDoc.streakDays, 2);
  userDoc = applyOutcomeToUserDoc(userDoc, o3);

  // 4) Non-leap-year boundary (2026-02-28 -> 2026-03-01) -> streakDays becomes 3
  const o4 = processServerLevelCompletion({
    currentUserDoc: userDoc,
    request: {
      gameId: 'bug-hunter',
      levelId: 'bh-4',
      timeSec: 10,
      mistakes: 0,
      hintUsed: false,
      proof: buildValidProof(bhLevels[3]),
    },
    now: day3LeapBoundary,
    attemptSession: makeSession('bh-4', day3LeapBoundary),
  });
  assert.equal(o4.nextUserFields.streakDays, 3);
  assert.equal(o4.nextUserFields.lastActiveDateKey, '2026-03-01');
  userDoc = applyOutcomeToUserDoc(userDoc, o4);

  // 5) Replay on 2026-03-02 does NOT advance streakDays or lastActiveDateKey
  const replay = processServerLevelCompletion({
    currentUserDoc: userDoc,
    request: {
      gameId: 'bug-hunter',
      levelId: 'bh-1',
      timeSec: 10,
      mistakes: 0,
      hintUsed: false,
      proof: buildValidProof(bhLevels[0]),
    },
    now: day3ReplayLater,
    attemptSession: makeSession('bh-1', day3ReplayLater),
  });
  assert.equal(replay.isReplay, true);
  assert.equal(replay.nextUserFields.streakDays, 3);
  assert.equal(replay.nextUserFields.lastActiveDateKey, '2026-03-01');
  userDoc = applyOutcomeToUserDoc(userDoc, replay);

  // 6) Skipped days (2026-03-01 -> 2026-03-05) -> resets streakDays to 1
  const oGap = processServerLevelCompletion({
    currentUserDoc: userDoc,
    request: {
      gameId: 'bug-hunter',
      levelId: 'bh-5',
      timeSec: 10,
      mistakes: 0,
      hintUsed: false,
      proof: buildValidProof(bhLevels[4]),
    },
    now: gapDay,
    attemptSession: makeSession('bh-5', gapDay),
  });
  assert.equal(oGap.nextUserFields.streakDays, 1);
  assert.equal(oGap.nextUserFields.lastActiveDateKey, '2026-03-05');
  assert.equal(oGap.leaderboardDoc.streakDays, 1);
});

test('Daily Coding Challenge server validation awards difficulty XP and blocks duplicate completions per UTC day', () => {
  assert.equal(DAILY_CHALLENGES.length, 18);
  for (const ch of DAILY_CHALLENGES) {
    assert.equal(ch.xpReward, DAILY_CHALLENGE_XP_BY_DIFFICULTY[ch.difficulty]);
    const playable = toPlayableLevelConfig(ch);
    const proof = buildValidProof(playable);
    assert.equal(verifyLevelProof(playable, proof), true);
  }

  const day1 = new Date('2026-11-20T10:00:00Z');
  const day2 = new Date('2026-11-21T10:00:00Z');
  const date1 = getCanonicalUtcDateKey(day1);
  const date2 = getCanonicalUtcDateKey(day2);
  const ch1 = getDailyChallengeForDate(date1);
  const ch2 = getDailyChallengeForDate(date2);
  const playable1 = toPlayableLevelConfig(ch1);
  const playable2 = toPlayableLevelConfig(ch2);

  const req1 = validateCompleteDailyChallengePayload({
    challengeId: ch1.id,
    timeSec: 15,
    mistakes: 0,
    hintUsed: false,
    requestId: 'dc_fn_req_11111',
    proof: buildValidProof(playable1),
  });

  let userDoc = createFreshUserDoc('u-fn-daily', day1);
  const outcome1 = processServerDailyChallengeCompletion({
    currentUserDoc: userDoc,
    request: req1,
    alreadyCompletedToday: false,
    existingDailyLeaderboard: null,
    now: day1,
  });
  assert.equal(outcome1.xpEarned, DAILY_CHALLENGE_XP_BY_DIFFICULTY[ch1.difficulty]);
  assert.equal(outcome1.dailyLeaderboardDoc.dailyStreak, 1);

  assert.throws(
    () =>
      processServerDailyChallengeCompletion({
        currentUserDoc: { ...userDoc, ...outcome1.nextUserFields },
        request: req1,
        alreadyCompletedToday: true,
        existingDailyLeaderboard: outcome1.dailyLeaderboardDoc as unknown as Record<string, unknown>,
        now: day1,
      }),
    (e: unknown) => e instanceof HttpAppError && e.code === 'ALREADY_COMPLETED_TODAY'
  );

  userDoc = { ...userDoc, ...outcome1.nextUserFields };
  const outcome2 = processServerDailyChallengeCompletion({
    currentUserDoc: userDoc,
    request: {
      challengeId: ch2.id,
      timeSec: 12,
      mistakes: 0,
      hintUsed: false,
      proof: buildValidProof(playable2),
    },
    alreadyCompletedToday: false,
    existingDailyLeaderboard: outcome1.dailyLeaderboardDoc as unknown as Record<string, unknown>,
    now: day2,
  });
  assert.equal(outcome2.dailyLeaderboardDoc.challengesCompleted, 2);
  assert.equal(outcome2.dailyLeaderboardDoc.dailyStreak, 2);
  assert.equal(outcome2.dailyLeaderboardDoc.bestTimeSec, 12);

  const afterGap = buildServerDailyChallengeLeaderboardDoc({
    existing: outcome2.dailyLeaderboardDoc as unknown as Record<string, unknown>,
    uid: 'u-fn-daily',
    displayName: 'Test Player',
    dateKey: '2026-11-24',
    difficulty: 'Hard',
    xpEarned: 200,
    timeSec: 30,
  });
  assert.equal(afterGap.dailyStreak, 1);
  assert.equal(afterGap.challengesCompleted, 3);
});

test('Server weekly leaderboard tracks weekly XP/solved count, handles replays/rollovers, and exposes zero PII', () => {
  const fridayWeek1 = new Date('2026-11-20T14:00:00Z'); // Week 2026-11-16
  const mondayWeek2 = new Date('2026-11-23T00:05:00Z'); // Week 2026-11-23

  let userDoc = createFreshUserDoc('u-weekly-server', fridayWeek1);
  const bhLevels = GAMES_DATA.find((g) => g.id === 'bug-hunter')!.levels;

  // 1) First solve in Week 1 sets weeklyKey=2026-11-16 and increments weeklySolvedCount=1
  const out1 = processServerLevelCompletion({
    currentUserDoc: userDoc,
    request: {
      gameId: 'bug-hunter',
      levelId: 'bh-1',
      timeSec: 12,
      mistakes: 0,
      hintUsed: false,
      proof: buildValidProof(bhLevels[0]),
    },
    now: fridayWeek1,
    attemptSession: {
      levelId: 'bh-1',
      startedAtMs: fridayWeek1.getTime() - 12_000,
      failedSubmissions: 0,
      status: 'active',
    },
  });

  assert.equal(out1.nextUserFields.weeklyKey, getCanonicalUtcWeekKey(fridayWeek1));
  assert.equal(out1.weeklyLeaderboardDoc.weekKey, '2026-11-16');
  assert.equal(out1.weeklyLeaderboardDoc.weeklySolvedCount, 1);
  assert.equal(out1.weeklyLeaderboardDoc.weeklyXp, out1.totalXpGained);
  assert.equal('email' in (out1.weeklyLeaderboardDoc as unknown as Record<string, unknown>), false);
  assert.equal('email' in (out1.leaderboardDoc as unknown as Record<string, unknown>), false);

  userDoc = applyOutcomeToUserDoc(userDoc, out1);

  // 2) Replay of same level with 0 XP gain does NOT inflate weeklySolvedCount
  const replayOut = processServerLevelCompletion({
    currentUserDoc: userDoc,
    request: {
      gameId: 'bug-hunter',
      levelId: 'bh-1',
      timeSec: 9,
      mistakes: 0,
      hintUsed: false,
      proof: buildValidProof(bhLevels[0]),
    },
    now: fridayWeek1,
    attemptSession: {
      levelId: 'bh-1',
      startedAtMs: fridayWeek1.getTime() - 9_000,
      failedSubmissions: 0,
      status: 'active',
    },
  });
  assert.equal(replayOut.isReplay, true);
  assert.equal(replayOut.totalXpGained, 0);
  assert.equal(replayOut.weeklyLeaderboardDoc.weeklySolvedCount, 1);
  assert.equal(replayOut.weeklyLeaderboardDoc.weeklyXp, out1.totalXpGained);

  // 3) Advancing to Week 2 (2026-11-23) resets weekly stats cleanly while keeping cumulative all-time totalXp
  const outWeek2 = processServerLevelCompletion({
    currentUserDoc: userDoc,
    request: {
      gameId: 'bug-hunter',
      levelId: 'bh-2',
      timeSec: 14,
      mistakes: 0,
      hintUsed: false,
      proof: buildValidProof(bhLevels[1]),
    },
    now: mondayWeek2,
    attemptSession: {
      levelId: 'bh-2',
      startedAtMs: mondayWeek2.getTime() - 14_000,
      failedSubmissions: 0,
      status: 'active',
    },
  });
  assert.equal(outWeek2.weeklyLeaderboardDoc.weekKey, '2026-11-23');
  assert.equal(outWeek2.weeklyLeaderboardDoc.weeklySolvedCount, 1);
  assert.equal(outWeek2.weeklyLeaderboardDoc.weeklyXp, outWeek2.totalXpGained);
  assert.equal(
    outWeek2.leaderboardDoc.totalXp,
    out1.totalXpGained + outWeek2.totalXpGained
  );

  // 4) Daily Coding Challenge completion in Week 2 increments weekly stats too
  const week2DateKey = getCanonicalUtcDateKey(mondayWeek2);
  const dailyCh = getDailyChallengeForDate(week2DateKey);
  const dailyOut = processServerDailyChallengeCompletion({
    currentUserDoc: applyOutcomeToUserDoc(userDoc, outWeek2),
    request: {
      challengeId: dailyCh.id,
      timeSec: 15,
      mistakes: 0,
      hintUsed: false,
      proof: buildValidProof(toPlayableLevelConfig(dailyCh)),
    },
    alreadyCompletedToday: false,
    existingDailyLeaderboard: null,
    now: mondayWeek2,
  });
  assert.equal(dailyOut.weeklyLeaderboardDoc.weekKey, '2026-11-23');
  assert.equal(dailyOut.weeklyLeaderboardDoc.weeklySolvedCount, 2);
  assert.equal(
    dailyOut.weeklyLeaderboardDoc.weeklyXp,
    outWeek2.totalXpGained + dailyOut.totalXpGained
  );

  // Direct weekly builder sanitizes whitespace and never leaks PII
  const directWeekly = buildServerWeeklyLeaderboardDoc({
    uid: 'u-san',
    displayName: '   ',
    weekKey: '2026-11-23',
    weeklyXp: 90,
    weeklySolvedCount: 1,
    totalXp: 500,
    streakDays: 3,
    completedLevels: {},
  });
  assert.equal(directWeekly.displayName, 'Coder');
  assert.equal('email' in (directWeekly as unknown as Record<string, unknown>), false);
});




