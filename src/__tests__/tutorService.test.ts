import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSystemInstruction,
  buildTaskInstruction,
  SlidingWindowRateLimiter,
  TutorServiceError,
  validateTutorRequest,
} from '../../server/tutorService.ts';

test('validateTutorRequest rejects invalid game IDs, missing levels, and empty follow-ups', () => {
  assert.throws(
    () =>
      validateTutorRequest({
        gameId: 'unknown-game',
        levelId: 'bh-1',
        mode: 'hint',
        isSolved: false,
      }),
    (err: unknown) => err instanceof TutorServiceError && err.code === 'INVALID_GAME_ID'
  );

  assert.throws(
    () =>
      validateTutorRequest({
        gameId: 'bug-hunter',
        levelId: 'nonexistent-999',
        mode: 'hint',
        isSolved: false,
      }),
    (err: unknown) => err instanceof TutorServiceError && err.code === 'LEVEL_NOT_FOUND'
  );

  assert.throws(
    () =>
      validateTutorRequest({
        gameId: 'output-master',
        levelId: 'om-1',
        mode: 'follow_up',
        isSolved: false,
        question: '   ',
      }),
    (err: unknown) => err instanceof TutorServiceError && err.code === 'MISSING_QUESTION'
  );
});

test('validateTutorRequest accepts all five games and sanitizes bounded playerAnswer and history', () => {
  const result = validateTutorRequest({
    gameId: 'missing-code',
    levelId: 'mc-1',
    mode: 'explain_mistake',
    isSolved: false,
    playerAnswer: {
      filledBlanks: { b1: 'printf' },
      wrongBlankLabels: ['Format specifier'],
      lastError: '1 slot failed compilation check',
    },
    history: [
      { role: 'user', text: 'What does %d mean?' },
      { role: 'assistant', text: '%d prints a signed decimal integer.' },
    ],
  });

  assert.equal(result.game.id, 'missing-code');
  assert.equal(result.level.id, 'mc-1');
  assert.equal(result.payload.playerAnswer?.filledBlanks?.b1, 'printf');
  assert.equal(result.payload.history?.length, 2);
});

test('buildSystemInstruction enforces no-spoiler guard while unsolved and opens solution after solve', () => {
  const { game, level } = validateTutorRequest({
    gameId: 'output-master',
    levelId: 'om-1',
    mode: 'hint',
    isSolved: false,
  });

  const unsolvedPrompt = buildSystemInstruction(game, level, false);
  assert.match(unsolvedPrompt, /CRITICAL NO-SPOILER RULE/);
  assert.doesNotMatch(unsolvedPrompt, /Verified Output \(shareable now/);

  const solvedPrompt = buildSystemInstruction(game, level, true);
  assert.match(solvedPrompt, /HAS ALREADY SOLVED this level/);
  assert.match(solvedPrompt, /Verified Output \(shareable now because solved=true\)/);
});

test('buildTaskInstruction embeds player mistake context and post-solve stats cleanly', () => {
  const validated = validateTutorRequest({
    gameId: 'bug-hunter',
    levelId: 'bh-1',
    mode: 'explain_mistake',
    isSolved: false,
    playerAnswer: {
      selectedLineNumber: 2,
      wrongLineNumbers: [2],
    },
  });

  const mistakeTask = buildTaskInstruction(validated.payload);
  assert.match(mistakeTask, /Selected Line Number: 2/);
  assert.match(mistakeTask, /Lines Already Tried \(incorrect\): 2/);

  const postSolve = validateTutorRequest({
    gameId: 'bug-hunter',
    levelId: 'bh-1',
    mode: 'post_solve',
    isSolved: true,
    stats: { stars: 3, mistakes: 0, elapsedSec: 18 },
  });
  const postTask = buildTaskInstruction(postSolve.payload);
  assert.match(postTask, /3 \/ 3 stars, 0 mistake\(s\), in 18s/);
});

test('SlidingWindowRateLimiter enforces per-key limits and recovers after window expires', () => {
  const limiter = new SlidingWindowRateLimiter(2, 10_000);
  const t0 = 1_000_000;

  assert.equal(limiter.consume('ip-1', t0).allowed, true);
  assert.equal(limiter.consume('ip-1', t0 + 100).allowed, true);
  const blocked = limiter.consume('ip-1', t0 + 200);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec >= 1);

  // Separate key remains unaffected
  assert.equal(limiter.consume('ip-2', t0 + 200).allowed, true);

  // Window expiration resets allowance
  assert.equal(limiter.consume('ip-1', t0 + 10_500).allowed, true);
});
