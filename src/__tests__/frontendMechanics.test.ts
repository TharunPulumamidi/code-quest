import test from 'node:test';
import assert from 'node:assert/strict';
import { getTimeUntilNextUtcMidnight } from '../utils/utcCountdown';
import { deterministicShuffle } from '../utils/shuffle';
import { GAMES_DATA } from '../data/gamesData';
import {
  calculateLevelScore,
  calculateXpForStars,
  computeNextWeeklyStats,
  getCanonicalUtcWeekKey,
  getUtcWeekEndDateKey,
} from '../utils/scoring';
import {
  clampLeaderboardInt,
  rankAllTimeEntries,
  rankWeeklyEntries,
  sanitizeLeaderboardText,
} from '../utils/leaderboardRank';
import { applySolveToDailyMissions, createDailyMissionsState } from '../data/dailyMissionsData';
import {
  DAILY_CHALLENGES,
  DAILY_CHALLENGE_XP_BY_DIFFICULTY,
  getDailyChallengeForDate,
  toPlayableLevelConfig,
} from '../data/dailyChallengesData';
import {
  buildServerDailyChallengeLeaderboardDoc,
  buildServerLeaderboardDoc,
  buildServerWeeklyLeaderboardDoc,
  getCanonicalUtcDateKey,
  HttpAppError,
  normalizeStoredUserDoc,
  processServerDailyChallengeCompletion,
  processServerLevelCompletion,
  validateCompleteDailyChallengePayload,
  verifyLevelProof,
} from '../../functions/src/rewardEngine';
import { computeTrustedLevelReward } from '../services/rewardValidator';
import { DailyChallengeConfig, LevelSubmissionProof, PlayerProgress } from '../types/game';
import {
  clearPendingAttemptStorage,
  createEmptyAttemptSnapshot,
  dropCompletedAttemptEvents,
  enqueuePendingHintEvent,
  enqueuePendingWrongEvent,
  getAttemptQueueStorageKey,
  getDisplayedServerHints,
  getDisplayedServerMistakes,
  persistPendingAttemptSnapshot,
  resolvePendingHintEvent,
  resolvePendingWrongEvent,
  restorePendingAttemptSnapshot,
  StorageLike,
} from '../utils/attemptQueue';
import {
  formatLeaderboardErrorMessage,
  isOfflineOrUnavailableError,
  isPermissionDeniedError,
} from '../lib/leaderboardErrors';
import { isFunctionsUnavailableError, RewardBackendError } from '../lib/rewardApi';
import firebaseConfig from '../../firebase-applet-config.json';

test('getTimeUntilNextUtcMidnight computes exact HH:MM:SS remaining until 00:00:00 UTC', () => {
  const oneSecBeforeMidnight = new Date('2026-11-20T23:59:59.000Z');
  const res1 = getTimeUntilNextUtcMidnight(oneSecBeforeMidnight);
  assert.equal(res1.formatted, '00:00:01');
  assert.equal(res1.hours, 0);
  assert.equal(res1.minutes, 0);
  assert.equal(res1.seconds, 1);
  assert.equal(res1.totalMs, 1000);

  const exactMidnight = new Date('2026-11-20T00:00:00.000Z');
  const res2 = getTimeUntilNextUtcMidnight(exactMidnight);
  assert.equal(res2.formatted, '24:00:00');
  assert.equal(res2.hours, 24);
  assert.equal(res2.minutes, 0);
  assert.equal(res2.seconds, 0);

  const midday = new Date('2026-11-20T12:30:15.000Z');
  const res3 = getTimeUntilNextUtcMidnight(midday);
  assert.equal(res3.formatted, '11:29:45');
  assert.equal(res3.hours, 11);
  assert.equal(res3.minutes, 29);
  assert.equal(res3.seconds, 45);
});

test('CodeJumble deterministicShuffle scrambles every level cleanly without duplicates or pre-solved states', () => {
  const codeJumble = GAMES_DATA.find((g) => g.id === 'code-jumble')!;
  for (const level of codeJumble.levels) {
    const lines = level.codeJumble!.correctLines;
    const shuffledA = deterministicShuffle(lines, level.id);
    const shuffledB = deterministicShuffle(lines, level.id);

    assert.deepEqual(shuffledA, shuffledB, `${level.id} shuffle should be deterministic`);
    assert.equal(shuffledA.length, lines.length, `${level.id} line count mismatch`);
    assert.deepEqual(
      [...shuffledA.map((l) => l.text)].sort(),
      [...lines].sort(),
      `${level.id} lines altered by shuffle`
    );
    const isAlreadySolved = shuffledA.every((item, idx) => item.text === lines[idx]);
    assert.equal(isAlreadySolved, false, `${level.id} should not start in exact solved order`);
  }
});

test('All 100 level IDs, 20 levels per game, and Beginner tier (levels 1-5) progression match contract', () => {
  assert.equal(GAMES_DATA.length, 5);
  let total = 0;
  for (const game of GAMES_DATA) {
    assert.equal(game.levels.length, 20, `${game.id} should have 20 levels`);
    total += game.levels.length;
    const firstFive = game.levels.slice(0, 5);
    let prevXp = 0;
    for (const lvl of firstFive) {
      assert.equal(lvl.difficulty, 'Beginner', `${lvl.id} should be Beginner`);
      assert.ok(lvl.xpReward >= prevXp, `${lvl.id} XP should not decrease in Beginner tier`);
      prevXp = lvl.xpReward;
    }
  }
  assert.equal(total, 100);
});

test('Scoring and star XP multipliers scale monotonically without client bypass', () => {
  assert.equal(calculateXpForStars(100, 1), 80);
  assert.equal(calculateXpForStars(100, 2), 100);
  assert.equal(calculateXpForStars(100, 3), 125);

  const s3Fast = calculateLevelScore(3, 10);
  const s2Fast = calculateLevelScore(2, 10);
  const s1Fast = calculateLevelScore(1, 10);
  assert.ok(s3Fast > s2Fast && s2Fast > s1Fast);
});

test('Daily missions prevent duplicate level double-credit and reset cleanly on a new UTC day', () => {
  const day1 = '2026-11-20';
  const day2 = '2026-11-21';
  const initial = createDailyMissionsState(day1, 'guest');
  assert.equal(initial.items.length, 3);

  const afterFirst = applySolveToDailyMissions({
    current: initial,
    event: { gameId: 'bug-hunter', levelId: 'bh-1', stars: 3, timeSec: 12 },
    dateKey: day1,
    playerSalt: 'guest',
  });
  // Re-submitting the exact same level on day1 must NOT double-credit any mission
  const afterRepeat = applySolveToDailyMissions({
    current: afterFirst.nextState,
    event: { gameId: 'bug-hunter', levelId: 'bh-1', stars: 3, timeSec: 10 },
    dateKey: day1,
    playerSalt: 'guest',
  });
  assert.deepEqual(afterRepeat.nextState.items, afterFirst.nextState.items);
  assert.equal(afterRepeat.bonusXp, 0);

  // Advancing to day2 resets mission date and counters
  const afterUtcReset = applySolveToDailyMissions({
    current: afterFirst.nextState,
    event: { gameId: 'bug-hunter', levelId: 'bh-1', stars: 3, timeSec: 12 },
    dateKey: day2,
    playerSalt: 'guest',
  });
  assert.equal(afterUtcReset.nextState.date, day2);
});

test('attemptQueue preserves queued wrong/hint events across network failures, deduplicates by eventId, and reconciles server counts', () => {
  let snap = createEmptyAttemptSnapshot('bug-hunter:bh-1');
  snap = { ...snap, attemptId: 'att_abc12345', startedAtMs: 1_700_000_000_000 };

  snap = enqueuePendingWrongEvent(snap, {
    eventId: 'evt_wrong_1_abcdef',
    gameId: 'bug-hunter',
    levelId: 'bh-1',
    submissionType: 'wrong_line',
  });
  // Enqueuing duplicate eventId is a no-op
  snap = enqueuePendingWrongEvent(snap, {
    eventId: 'evt_wrong_1_abcdef',
    gameId: 'bug-hunter',
    levelId: 'bh-1',
    submissionType: 'wrong_line',
  });
  snap = enqueuePendingHintEvent(snap, {
    eventId: 'evt_hint_1_abcdef',
    gameId: 'bug-hunter',
    levelId: 'bh-1',
  });

  assert.equal(snap.pendingWrongEvents.length, 1);
  assert.equal(snap.pendingHintEvents.length, 1);
  assert.equal(getDisplayedServerMistakes(snap), 1);
  assert.equal(getDisplayedServerHints(snap), 1);

  // Network failure marks syncError without dropping queued eventIds
  snap = { ...snap, syncError: 'Offline: retry pending' };
  assert.equal(snap.pendingWrongEvents[0].eventId, 'evt_wrong_1_abcdef');

  // Resolving wrong event updates confirmedMistakes and keeps hint pending (so syncError remains until queue drains)
  snap = resolvePendingWrongEvent(snap, {
    eventId: 'evt_wrong_1_abcdef',
    confirmedMistakes: 1,
    attemptId: 'att_abc12345',
    startedAtMs: 1_700_000_000_000,
  });
  assert.equal(snap.confirmedMistakes, 1);
  assert.equal(snap.pendingWrongEvents.length, 0);
  assert.equal(snap.syncError, 'Offline: retry pending');

  // Resolving remaining hint drains the queue and clears syncError
  snap = resolvePendingHintEvent(snap, {
    eventId: 'evt_hint_1_abcdef',
    confirmedHintsUsed: 1,
    attemptId: 'att_abc12345',
  });
  assert.equal(snap.confirmedHintsUsed, 1);
  assert.equal(snap.pendingHintEvents.length, 0);
  assert.equal(snap.syncError, null);
  assert.equal(getDisplayedServerMistakes(snap), 1);
  assert.equal(getDisplayedServerHints(snap), 1);
});

test('formatLeaderboardErrorMessage classifies permission-denied, offline, and missing index states accurately', () => {
  const permErr = Object.assign(
    new Error('Missing or insufficient permissions.'),
    { code: 'permission-denied' }
  );
  assert.equal(isPermissionDeniedError(permErr), true);
  assert.match(
    formatLeaderboardErrorMessage(permErr, true),
    /Missing or insufficient permissions.*firestore\.rules/i
  );

  const offlineErr = new Error('Failed to get document because the client is offline.');
  assert.equal(isOfflineOrUnavailableError(offlineErr, true), true);
  assert.match(formatLeaderboardErrorMessage(offlineErr, true), /offline/i);
  assert.match(formatLeaderboardErrorMessage(new Error('any'), false), /offline/i);

  const unavailableErr = Object.assign(new Error('Service unavailable'), {
    code: 'unavailable',
  });
  assert.equal(isOfflineOrUnavailableError(unavailableErr, true), true);

  assert.equal(firebaseConfig.projectId, 'peaceful-cubist-5c62s');
  assert.equal(
    firebaseConfig.firestoreDatabaseId,
    'ai-studio-codequest-c65c2bf3-2240-43fa-9e72-93e0972c64bf'
  );
});

test('Guest computeTrustedLevelReward mirrors UTC daily streak rules and ignores replays', () => {
  const baseProgress: PlayerProgress & { dailyMissions: ReturnType<typeof createDailyMissionsState> } = {
    playerName: 'Guest',
    soundEnabled: true,
    totalXp: 0,
    streakDays: 0,
    lastActiveDateKey: '',
    perfectRuns: 0,
    completedLevels: {},
    unlockedAchievements: [],
    recentActivity: [],
    dailyMissions: createDailyMissionsState('2026-11-20', 'guest'),
  };

  // 1) Missing lastActiveDateKey -> streakDays = 1
  const day1Out = computeTrustedLevelReward({
    current: baseProgress,
    submission: { gameId: 'bug-hunter', levelId: 'bh-1', stars: 2, timeSec: 12 },
    dateKey: '2026-11-20',
    playerSalt: 'guest',
  });
  assert.equal(day1Out.nextStreakDays, 1);
  assert.equal(day1Out.nextLastActiveDateKey, '2026-11-20');

  const afterDay1 = {
    ...baseProgress,
    totalXp: day1Out.nextTotalXp,
    streakDays: day1Out.nextStreakDays,
    lastActiveDateKey: day1Out.nextLastActiveDateKey,
    perfectRuns: day1Out.nextPerfectRuns,
    completedLevels: day1Out.nextCompletedLevels,
    unlockedAchievements: day1Out.nextUnlockedAchievements,
    recentActivity: day1Out.nextActivity,
    dailyMissions: day1Out.nextDailyMissions,
  };

  // 2) Same UTC day non-replay -> streakDays stays 1
  const sameDayOut = computeTrustedLevelReward({
    current: afterDay1,
    submission: { gameId: 'bug-hunter', levelId: 'bh-2', stars: 3, timeSec: 10 },
    dateKey: '2026-11-20',
    playerSalt: 'guest',
  });
  assert.equal(sameDayOut.nextStreakDays, 1);
  assert.equal(sameDayOut.nextLastActiveDateKey, '2026-11-20');

  // 3) Next UTC day (yesterday -> streakDays + 1)
  const afterSameDay = {
    ...afterDay1,
    completedLevels: sameDayOut.nextCompletedLevels,
    dailyMissions: sameDayOut.nextDailyMissions,
  };
  const nextDayOut = computeTrustedLevelReward({
    current: afterSameDay,
    submission: { gameId: 'bug-hunter', levelId: 'bh-3', stars: 3, timeSec: 11 },
    dateKey: '2026-11-21',
    playerSalt: 'guest',
  });
  assert.equal(nextDayOut.nextStreakDays, 2);
  assert.equal(nextDayOut.nextLastActiveDateKey, '2026-11-21');

  // 4) Replay on a later day does NOT advance streakDays or lastActiveDateKey
  const afterNextDay = {
    ...afterSameDay,
    streakDays: nextDayOut.nextStreakDays,
    lastActiveDateKey: nextDayOut.nextLastActiveDateKey,
    completedLevels: nextDayOut.nextCompletedLevels,
    dailyMissions: nextDayOut.nextDailyMissions,
  };
  const replayNextDayOut = computeTrustedLevelReward({
    current: afterNextDay,
    submission: { gameId: 'bug-hunter', levelId: 'bh-1', stars: 3, timeSec: 9 },
    dateKey: '2026-11-22',
    playerSalt: 'guest',
  });
  assert.equal(replayNextDayOut.isReplay, true);
  assert.equal(replayNextDayOut.nextStreakDays, 2);
  assert.equal(replayNextDayOut.nextLastActiveDateKey, '2026-11-21');

  // 5) Gap > 1 day resets streakDays back to 1
  const gapOut = computeTrustedLevelReward({
    current: afterNextDay,
    submission: { gameId: 'bug-hunter', levelId: 'bh-4', stars: 2, timeSec: 14 },
    dateKey: '2026-11-25',
    playerSalt: 'guest',
  });
  assert.equal(gapOut.nextStreakDays, 1);
  assert.equal(gapOut.nextLastActiveDateKey, '2026-11-25');
});

test('sessionStorage pending attempt events persist per uid+levelId and drop completed attempts on restore', () => {
  const store = new Map<string, string>();
  const mockStorage: StorageLike = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => {
      store.set(k, v);
    },
    removeItem: (k) => {
      store.delete(k);
    },
  };

  let snap = createEmptyAttemptSnapshot('user-1:bh-1');
  snap = { ...snap, attemptId: 'att_old_11111111', startedAtMs: 1_700_000_000_000 };
  snap = enqueuePendingWrongEvent(snap, {
    eventId: 'evt_wrong_old_1234',
    gameId: 'bug-hunter',
    levelId: 'bh-1',
    submissionType: 'wrong_line',
  });
  snap = enqueuePendingHintEvent(snap, {
    eventId: 'evt_hint_old_1234',
    gameId: 'bug-hunter',
    levelId: 'bh-1',
  });

  persistPendingAttemptSnapshot('user-1', 'bh-1', snap, mockStorage);
  assert.ok(store.has(getAttemptQueueStorageKey('user-1', 'bh-1')));
  assert.equal(store.has(getAttemptQueueStorageKey('user-2', 'bh-1')), false);

  const restored = restorePendingAttemptSnapshot('user-1', 'bh-1', mockStorage);
  assert.equal(restored.pendingWrongEvents.length, 1);
  assert.equal(restored.pendingHintEvents.length, 1);
  assert.equal(restored.attemptId, 'att_old_11111111');

  // If the server says att_old_11111111 is completed (and issued att_new_22222222), drop stale events
  const cleaned = dropCompletedAttemptEvents(restored, {
    activeAttemptId: 'att_new_22222222',
    completedAttemptIds: ['att_old_11111111'],
  });
  assert.equal(cleaned.pendingWrongEvents.length, 0);
  assert.equal(cleaned.pendingHintEvents.length, 0);
  assert.equal(cleaned.attemptId, 'att_new_22222222');

  clearPendingAttemptStorage('user-1', 'bh-1', mockStorage);
  assert.equal(store.has(getAttemptQueueStorageKey('user-1', 'bh-1')), false);
});

test('isFunctionsUnavailableError matches FUNCTIONS_UNAVAILABLE and FUNCTION_NOT_DEPLOYED only', () => {
  assert.equal(
    isFunctionsUnavailableError(
      new RewardBackendError('FUNCTIONS_UNAVAILABLE', 'Network error')
    ),
    true
  );
  assert.equal(
    isFunctionsUnavailableError(
      new RewardBackendError('FUNCTION_NOT_DEPLOYED', 'Not deployed', 404)
    ),
    true
  );
  assert.equal(
    isFunctionsUnavailableError(
      new RewardBackendError('INVALID_SOLUTION', 'Wrong answer', 400)
    ),
    false
  );
});

function buildDailyProof(challenge: DailyChallengeConfig): LevelSubmissionProof {
  switch (challenge.gameId) {
    case 'bug-hunter': {
      const correct = challenge.bugHunter!.fixOptions.find((o) => o.isCorrect)!;
      return {
        kind: 'bug-hunter',
        bugLineIndex: challenge.bugHunter!.bugLineIndex,
        selectedFixId: correct.id,
      };
    }
    case 'output-master':
      return {
        kind: 'output-master',
        answer: challenge.outputMaster!.expectedOutput,
      };
    case 'code-jumble':
      return {
        kind: 'code-jumble',
        lines: [...challenge.codeJumble!.correctLines],
      };
    case 'missing-code': {
      const filled: Record<string, string> = {};
      for (const b of challenge.missingCode!.blanks) {
        filled[b.id] = b.correctToken;
      }
      return {
        kind: 'missing-code',
        filled,
      };
    }
  }
}

test('Daily Coding Challenge catalog rotates deterministically across Easy/Medium/Hard with valid proofs', () => {
  assert.equal(DAILY_CHALLENGES.length, 18);
  assert.equal(DAILY_CHALLENGE_XP_BY_DIFFICULTY.Easy, 75);
  assert.equal(DAILY_CHALLENGE_XP_BY_DIFFICULTY.Medium, 125);
  assert.equal(DAILY_CHALLENGE_XP_BY_DIFFICULTY.Hard, 200);

  const seenIds = new Set<string>();
  const difficulties = new Set<string>();

  for (const ch of DAILY_CHALLENGES) {
    assert.ok(!seenIds.has(ch.id), `Duplicate daily challenge id ${ch.id}`);
    seenIds.add(ch.id);
    difficulties.add(ch.difficulty);
    assert.equal(ch.xpReward, DAILY_CHALLENGE_XP_BY_DIFFICULTY[ch.difficulty]);

    const playable = toPlayableLevelConfig(ch);
    const validProof = buildDailyProof(ch);
    assert.equal(
      verifyLevelProof(playable, validProof),
      true,
      `Expected valid proof to verify for ${ch.id}`
    );

    if (ch.gameId === 'code-jumble') {
      const shuffled = deterministicShuffle(ch.codeJumble!.correctLines, ch.id);
      assert.equal(shuffled.length, ch.codeJumble!.correctLines.length);
      const alreadySolved = shuffled.every(
        (line, idx) => line.text === ch.codeJumble!.correctLines[idx]
      );
      assert.equal(alreadySolved, false, `${ch.id} should not start already solved`);
    }

    if (ch.gameId === 'bug-hunter') {
      const d = ch.bugHunter!;
      assert.equal(d.fixOptions.filter((o) => o.isCorrect).length, 1);
      assert.ok(d.fixOptions.length >= 3);
      assert.ok(d.bugLineIndex >= 0 && d.bugLineIndex < d.lines.length);
    }
  }

  assert.deepEqual([...difficulties].sort(), ['Easy', 'Hard', 'Medium']);

  // Consecutive UTC dates rotate through different challenges deterministically
  const cDay1 = getDailyChallengeForDate('2026-11-20');
  const cDay1Repeat = getDailyChallengeForDate('2026-11-20');
  const cDay2 = getDailyChallengeForDate('2026-11-21');
  const cDay3 = getDailyChallengeForDate('2026-11-22');
  assert.equal(cDay1.id, cDay1Repeat.id);
  assert.notEqual(cDay1.id, cDay2.id);
  assert.notEqual(cDay2.id, cDay3.id);
});

test('Server Daily Coding Challenge awards difficulty XP, blocks duplicate daily completions, and updates daily leaderboard streak', () => {
  // Find three consecutive UTC dates covering Easy, Medium, and Hard challenges
  const dEasy = new Date('2026-11-20T14:00:00Z');
  const dMed = new Date('2026-11-21T14:00:00Z');
  const dHard = new Date('2026-11-22T14:00:00Z');

  const keyEasy = getCanonicalUtcDateKey(dEasy);
  const keyMed = getCanonicalUtcDateKey(dMed);
  const keyHard = getCanonicalUtcDateKey(dHard);

  const chEasy = getDailyChallengeForDate(keyEasy);
  const chMed = getDailyChallengeForDate(keyMed);
  const chHard = getDailyChallengeForDate(keyHard);

  assert.equal(
    new Set([chEasy.difficulty, chMed.difficulty, chHard.difficulty]).size,
    3,
    'Any 3 consecutive UTC days should cover Easy, Medium, and Hard'
  );

  // Payload validator strips spoofed client fields and accepts valid structure
  const validated = validateCompleteDailyChallengePayload({
    challengeId: chEasy.id,
    timeSec: 18,
    mistakes: 0,
    hintUsed: false,
    requestId: 'dc_req_12345678',
    dateKey: '1999-01-01',
    xpEarned: 999999,
    proof: buildDailyProof(chEasy),
  });
  assert.equal('dateKey' in validated, false);
  assert.equal('xpEarned' in validated, false);

  let userDoc = normalizeStoredUserDoc(
    undefined,
    { uid: 'u-daily-test', displayName: 'Ada Tester', email: 'ada@example.com' },
    keyEasy
  );

  // 1) Official solve on Day 1 succeeds and awards exact difficulty XP
  const res1 = processServerDailyChallengeCompletion({
    currentUserDoc: userDoc,
    request: validated,
    alreadyCompletedToday: false,
    existingDailyLeaderboard: null,
    now: dEasy,
  });
  assert.equal(res1.xpEarned, DAILY_CHALLENGE_XP_BY_DIFFICULTY[chEasy.difficulty]);
  assert.equal(res1.stars, 3);
  assert.equal(res1.completionRecord.dateKey, keyEasy);
  assert.equal(res1.dailyLeaderboardDoc.challengesCompleted, 1);
  assert.equal(res1.dailyLeaderboardDoc.dailyStreak, 1);
  assert.equal(res1.dailyLeaderboardDoc.dailyChallengeXp, res1.xpEarned);

  userDoc = { ...userDoc, ...res1.nextUserFields };

  // 2) Second submission on SAME UTC day is rejected with 409 ALREADY_COMPLETED_TODAY
  assert.throws(
    () =>
      processServerDailyChallengeCompletion({
        currentUserDoc: userDoc,
        request: validated,
        alreadyCompletedToday: true,
        existingDailyLeaderboard: res1.dailyLeaderboardDoc as unknown as Record<string, unknown>,
        now: dEasy,
      }),
    (err: unknown) => err instanceof HttpAppError && err.code === 'ALREADY_COMPLETED_TODAY'
  );

  // 3) Submitting yesterday's challengeId after UTC midnight is rejected with 409 STALE_DAILY_CHALLENGE
  assert.throws(
    () =>
      processServerDailyChallengeCompletion({
        currentUserDoc: userDoc,
        request: validated,
        alreadyCompletedToday: false,
        existingDailyLeaderboard: res1.dailyLeaderboardDoc as unknown as Record<string, unknown>,
        now: dMed,
      }),
    (err: unknown) => err instanceof HttpAppError && err.code === 'STALE_DAILY_CHALLENGE'
  );

  // 4) Wrong answer is rejected with 400 INVALID_SOLUTION
  assert.throws(
    () =>
      processServerDailyChallengeCompletion({
        currentUserDoc: userDoc,
        request: {
          challengeId: chMed.id,
          timeSec: 12,
          mistakes: 0,
          hintUsed: false,
          proof:
            chMed.gameId === 'bug-hunter'
              ? { kind: 'bug-hunter', bugLineIndex: 0, selectedFixId: 'wrong' }
              : chMed.gameId === 'output-master'
              ? { kind: 'output-master', answer: '__WRONG__' }
              : chMed.gameId === 'code-jumble'
              ? { kind: 'code-jumble', lines: ['wrong'] }
              : { kind: 'missing-code', filled: { b1: '__wrong__' } },
        },
        alreadyCompletedToday: false,
        existingDailyLeaderboard: res1.dailyLeaderboardDoc as unknown as Record<string, unknown>,
        now: dMed,
      }),
    (err: unknown) => err instanceof HttpAppError && err.code === 'INVALID_SOLUTION'
  );

  // 5) Consecutive Day 2 completion increments dailyStreak -> 2 and keeps bestTimeSec minimum
  const res2 = processServerDailyChallengeCompletion({
    currentUserDoc: userDoc,
    request: {
      challengeId: chMed.id,
      timeSec: 11,
      mistakes: 1,
      hintUsed: false,
      proof: buildDailyProof(chMed),
    },
    alreadyCompletedToday: false,
    existingDailyLeaderboard: res1.dailyLeaderboardDoc as unknown as Record<string, unknown>,
    now: dMed,
  });
  assert.equal(res2.stars, 2);
  assert.equal(res2.dailyLeaderboardDoc.challengesCompleted, 2);
  assert.equal(res2.dailyLeaderboardDoc.dailyStreak, 2);
  assert.equal(res2.dailyLeaderboardDoc.bestTimeSec, 11);
  assert.equal(
    res2.dailyLeaderboardDoc.dailyChallengeXp,
    res1.xpEarned + DAILY_CHALLENGE_XP_BY_DIFFICULTY[chMed.difficulty]
  );

  // 6) Skipped UTC day resets dailyStreak back to 1
  const lbAfterGap = buildServerDailyChallengeLeaderboardDoc({
    existing: res2.dailyLeaderboardDoc as unknown as Record<string, unknown>,
    uid: 'u-daily-test',
    displayName: 'Ada Tester',
    dateKey: '2026-11-25',
    difficulty: 'Hard',
    xpEarned: 200,
    timeSec: 25,
  });
  assert.equal(lbAfterGap.dailyStreak, 1);
  assert.equal(lbAfterGap.challengesCompleted, 3);
  assert.equal(lbAfterGap.bestTimeSec, 11);
});

test('getCanonicalUtcWeekKey and computeNextWeeklyStats roll over cleanly on Monday 00:00:00Z', () => {
  // Sunday 2026-11-22T23:59:59Z still belongs to Monday 2026-11-16 week
  const sundayEnd = new Date('2026-11-22T23:59:59Z');
  assert.equal(getCanonicalUtcWeekKey(sundayEnd), '2026-11-16');
  assert.equal(getUtcWeekEndDateKey('2026-11-16'), '2026-11-22');

  // One second later (Monday 2026-11-23T00:00:00Z) rolls over to 2026-11-23
  const mondayStart = new Date('2026-11-23T00:00:00Z');
  assert.equal(getCanonicalUtcWeekKey(mondayStart), '2026-11-23');
  assert.equal(getUtcWeekEndDateKey('2026-11-23'), '2026-11-29');

  const sameWeek = computeNextWeeklyStats({
    currentWeekKey: '2026-11-16',
    currentWeeklyXp: 150,
    currentWeeklySolvedCount: 2,
    activeWeekKey: '2026-11-16',
    xpGained: 125,
    solvedIncrement: 1,
  });
  assert.deepEqual(sameWeek, {
    weeklyKey: '2026-11-16',
    weeklyXp: 275,
    weeklySolvedCount: 3,
  });

  const nextWeek = computeNextWeeklyStats({
    currentWeekKey: '2026-11-16',
    currentWeeklyXp: 275,
    currentWeeklySolvedCount: 3,
    activeWeekKey: '2026-11-23',
    xpGained: 100,
    solvedIncrement: 1,
  });
  assert.deepEqual(nextWeek, {
    weeklyKey: '2026-11-23',
    weeklyXp: 100,
    weeklySolvedCount: 1,
  });
});

test('rankAllTimeEntries and rankWeeklyEntries handle ties, deterministic sorting, and sanitization safely', () => {
  assert.equal(sanitizeLeaderboardText('   ', 'Coder'), 'Coder');
  assert.equal(sanitizeLeaderboardText('  Alice  ', 'Coder'), 'Alice');
  assert.equal(clampLeaderboardInt(-50, 0, 1000), 0);
  assert.equal(clampLeaderboardInt(Number.NaN, 0, 1000), 0);
  assert.equal(clampLeaderboardInt(2500, 0, 1000), 1000);

  const ranked = rankAllTimeEntries(
    [
      {
        id: 'u-b',
        name: 'Beta',
        rankTitle: 'Apprentice',
        xp: 500,
        solvedCount: 5,
        streakDays: 2,
        specialty: 'Bug Hunter',
      },
      {
        id: 'u-a',
        name: 'Alpha',
        rankTitle: 'Apprentice',
        xp: 500,
        solvedCount: 5,
        streakDays: 4,
        specialty: 'Bug Hunter',
      },
      {
        id: 'u-c',
        name: 'Gamma',
        rankTitle: 'Novice',
        xp: 300,
        solvedCount: 3,
        streakDays: 1,
        specialty: 'Code Jumble',
      },
    ],
    'u-b'
  );

  // Exact XP+solvedCount tie gives #1, #1, then #3 for Gamma
  assert.equal(ranked[0].id, 'u-a');
  assert.equal(ranked[0].position, 1);
  assert.equal(ranked[1].id, 'u-b');
  assert.equal(ranked[1].position, 1);
  assert.equal(ranked[1].isCurrentUser, true);
  assert.equal(ranked[2].id, 'u-c');
  assert.equal(ranked[2].position, 3);

  const weeklyRanked = rankWeeklyEntries(
    [
      {
        id: 'w-1',
        name: 'Player One',
        rankTitle: 'Coder',
        weekKey: '2026-11-23',
        weeklyXp: 200,
        weeklySolvedCount: 2,
        streakDays: 3,
        specialty: 'Output Master',
      },
      {
        id: 'w-2',
        name: 'Player Two',
        rankTitle: 'Coder',
        weekKey: '2026-11-23',
        weeklyXp: 450,
        weeklySolvedCount: 4,
        streakDays: 5,
        specialty: 'Bug Hunter',
      },
    ],
    'w-1'
  );
  assert.equal(weeklyRanked[0].id, 'w-2');
  assert.equal(weeklyRanked[0].position, 1);
  assert.equal(weeklyRanked[1].id, 'w-1');
  assert.equal(weeklyRanked[1].position, 2);
  assert.equal(weeklyRanked[1].isCurrentUser, true);
});

test('Server rewardEngine syncs All-Time and Weekly leaderboard docs without PII and rolls over across UTC weeks', () => {
  const week1Fri = new Date('2026-11-20T14:00:00Z'); // Week 2026-11-16
  const week2Mon = new Date('2026-11-23T00:05:00Z'); // Week 2026-11-23
  const bhLevels = GAMES_DATA.find((g) => g.id === 'bug-hunter')!.levels;
  const bh1 = bhLevels[0];
  const bh2 = bhLevels[1];

  const proofFor = (lvl: (typeof bhLevels)[number]): LevelSubmissionProof => ({
    kind: 'bug-hunter',
    bugLineIndex: lvl.bugHunter!.bugLineIndex,
    selectedFixId: lvl.bugHunter!.fixOptions.find((o) => o.isCorrect)!.id,
  });

  let userDoc = normalizeStoredUserDoc(
    undefined,
    { uid: 'u-srv-wk', displayName: 'Ada Weekly', email: 'private@example.com' },
    getCanonicalUtcDateKey(week1Fri)
  );

  // First solve in week 2026-11-16
  const out1 = processServerLevelCompletion({
    currentUserDoc: userDoc,
    request: {
      gameId: 'bug-hunter',
      levelId: bh1.id,
      timeSec: 12,
      mistakes: 0,
      hintUsed: false,
      proof: proofFor(bh1),
    },
    now: week1Fri,
    attemptSession: {
      levelId: bh1.id,
      startedAtMs: week1Fri.getTime() - 12_000,
      failedSubmissions: 0,
      status: 'active',
    },
  });

  assert.equal(out1.weeklyLeaderboardDoc.weekKey, '2026-11-16');
  assert.equal(out1.weeklyLeaderboardDoc.weeklySolvedCount, 1);
  assert.equal(out1.weeklyLeaderboardDoc.weeklyXp, out1.totalXpGained);
  assert.equal('email' in (out1.weeklyLeaderboardDoc as unknown as Record<string, unknown>), false);
  assert.equal('email' in (out1.leaderboardDoc as unknown as Record<string, unknown>), false);

  userDoc = { ...userDoc, ...out1.nextUserFields };

  // Week rollover resets weekly stats cleanly while preserving cumulative all-time XP
  const out2 = processServerLevelCompletion({
    currentUserDoc: userDoc,
    request: {
      gameId: 'bug-hunter',
      levelId: bh2.id,
      timeSec: 14,
      mistakes: 0,
      hintUsed: false,
      proof: proofFor(bh2),
    },
    now: week2Mon,
    attemptSession: {
      levelId: bh2.id,
      startedAtMs: week2Mon.getTime() - 14_000,
      failedSubmissions: 0,
      status: 'active',
    },
  });

  assert.equal(out2.weeklyLeaderboardDoc.weekKey, '2026-11-23');
  assert.equal(out2.weeklyLeaderboardDoc.weeklySolvedCount, 1);
  assert.equal(out2.weeklyLeaderboardDoc.weeklyXp, out2.totalXpGained);
  assert.equal(
    out2.leaderboardDoc.totalXp,
    out1.totalXpGained + out2.totalXpGained
  );

  const directAllTime = buildServerLeaderboardDoc({
    uid: 'u-srv-wk',
    displayName: '   ',
    totalXp: 100,
    streakDays: 2,
    completedLevels: {},
  });
  const directWeekly = buildServerWeeklyLeaderboardDoc({
    uid: 'u-srv-wk',
    displayName: '   ',
    weekKey: '2026-11-23',
    weeklyXp: 100,
    weeklySolvedCount: 1,
    totalXp: 100,
    streakDays: 2,
    completedLevels: {},
  });
  assert.equal(directAllTime.displayName, 'Coder');
  assert.equal(directWeekly.displayName, 'Coder');
});





