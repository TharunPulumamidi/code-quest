import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { DecodedIdToken, getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { onRequest } from 'firebase-functions/v2/https';
import type { Request, Response } from 'express';
import { createDailyMissionsState } from './shared/data/dailyMissionsData';
import { GAMES_DATA } from './shared/data/gamesData';
import { GameId } from './shared/types/game';
import { getCanonicalUtcWeekKey } from './shared/utils/scoring';
import { enforceFirestoreRateLimit } from './rateLimiter';
import {
  applyAttemptHintEvent,
  applyIncorrectSubmissionEvent,
  buildAttemptSessionOnCompletion,
  buildAttemptSessionOnFailure,
  buildNextAttemptSessionOnStart,
  buildServerLeaderboardDoc,
  buildServerWeeklyLeaderboardDoc,
  getCanonicalUtcDateKey,
  HttpAppError,
  isLevelUnlockedOnServer,
  MAX_REQUEST_BODY_BYTES,
  normalizeAttemptSessionDoc,
  normalizeStoredUserDoc,
  processServerDailyChallengeCompletion,
  processServerLevelCompletion,
  resolveAuthoritativeMissionDateKey,
  validateAttemptHintPayload,
  validateCompleteDailyChallengePayload,
  validateCompleteLevelPayload,
  validateIncorrectSubmissionPayload,
  validateStartAttemptPayload,
} from './rewardEngine';

const FIRESTORE_DATABASE_ID =
  process.env.FIRESTORE_DATABASE_ID ||
  'ai-studio-codequest-c65c2bf3-2240-43fa-9e72-93e0972c64bf';

const app = getApps().length ? getApp() : initializeApp();
const db =
  FIRESTORE_DATABASE_ID && FIRESTORE_DATABASE_ID !== '(default)'
    ? getFirestore(app, FIRESTORE_DATABASE_ID)
    : getFirestore(app);
const adminAuth = getAuth(app);

async function verifyBearerToken(req: Request): Promise<DecodedIdToken> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new HttpAppError(
      401,
      'UNAUTHENTICATED',
      'Missing or invalid Authorization Bearer token.'
    );
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    throw new HttpAppError(401, 'UNAUTHENTICATED', 'Empty Firebase ID token.');
  }

  try {
    return await adminAuth.verifyIdToken(idToken);
  } catch (err) {
    logger.warn('ID token verification failed', err);
    throw new HttpAppError(
      401,
      'INVALID_TOKEN',
      'Firebase ID token is invalid or expired. Please sign in again.'
    );
  }
}

function assertBodySize(req: Request): void {
  const rawReq = req as Request & { rawBody?: Buffer };
  if (rawReq.rawBody && rawReq.rawBody.length > MAX_REQUEST_BODY_BYTES) {
    throw new HttpAppError(
      413,
      'PAYLOAD_TOO_LARGE',
      `Request body exceeds ${MAX_REQUEST_BODY_BYTES} bytes.`
    );
  }
}

function sendErrorResponse(res: Response, error: unknown): void {
  if (error instanceof HttpAppError) {
    if (error.status === 429) {
      const match = error.message.match(/wait (\d+)s/i);
      res.setHeader('Retry-After', match ? match[1] : '60');
    }
    res.status(error.status).json({
      ok: false,
      code: error.code,
      error: error.message,
    });
    return;
  }
  logger.error('Unexpected Cloud Function error', error);
  res.status(500).json({
    ok: false,
    code: 'INTERNAL_ERROR',
    error: 'Internal reward verification error.',
  });
}

function assertPostMethod(req: Request, res: Response): boolean {
  if (req.method !== 'POST') {
    res.status(405).json({
      ok: false,
      code: 'METHOD_NOT_ALLOWED',
      error: 'Only POST requests are supported.',
    });
    return false;
  }
  return true;
}

/**
 * POST /startLevelAttempt
 * Records an authoritative server-side attempt session (attemptId + startedAtMs) for a
 * player/level pair. Restarting an unfinished attempt preserves its attemptId, startedAtMs,
 * failedSubmissions, and hintsUsed; starting after completion creates a fresh retry attempt
 * without erasing historical records.
 */
export const startLevelAttempt = onRequest(
  { region: 'us-central1', cors: true, maxInstances: 20 },
  async (req, res) => {
    if (!assertPostMethod(req, res)) return;

    try {
      assertBodySize(req);
      const decoded = await verifyBearerToken(req);
      const uid = decoded.uid;

      await enforceFirestoreRateLimit({
        db,
        uid,
        bucket: 'start_attempt',
        windowMs: 60_000,
        maxRequests: 40,
      });

      const { gameId, levelId } = validateStartAttemptPayload(req.body);
      const game = GAMES_DATA.find((g) => g.id === gameId)!;
      const level = game.levels.find((l) => l.id === levelId)!;

      const now = new Date();
      const nowMs = now.getTime();
      const userRef = db.collection('users').doc(uid);
      const attemptRef = db.collection('attemptSessions').doc(`${uid}_${level.id}`);

      const nextSession = await db.runTransaction(async (tx) => {
        const [userSnap, attemptSnap] = await Promise.all([
          tx.get(userRef),
          tx.get(attemptRef),
        ]);

        const rawUser = userSnap.exists
          ? (userSnap.data() as Record<string, unknown>)
          : undefined;
        const authoritativeDateKey = resolveAuthoritativeMissionDateKey(
          rawUser?.dailyMissions,
          now
        );
        const currentUserDoc = normalizeStoredUserDoc(
          rawUser,
          {
            uid,
            displayName: typeof decoded.name === 'string' ? decoded.name : null,
            email: typeof decoded.email === 'string' ? decoded.email : null,
          },
          authoritativeDateKey
        );

        if (
          !isLevelUnlockedOnServer(
            game.levels,
            level.levelNumber,
            currentUserDoc.completedLevels
          )
        ) {
          throw new HttpAppError(
            403,
            'LEVEL_LOCKED',
            `Level ${level.levelNumber} is locked. Complete Level ${level.levelNumber - 1} first.`
          );
        }

        const existing = attemptSnap.exists
          ? normalizeAttemptSessionDoc(attemptSnap.data(), level.id)
          : null;
        const updated = buildNextAttemptSessionOnStart({
          existing,
          uid,
          gameId: game.id,
          levelId: level.id,
          nowMs,
        });
        tx.set(attemptRef, {
          ...updated,
          updatedAt: FieldValue.serverTimestamp(),
        });
        return updated;
      });

      res.status(200).json({
        ok: true,
        attemptId: nextSession.attemptId,
        gameId: game.id,
        levelId: level.id,
        startedAtMs: nextSession.startedAtMs,
        failedSubmissions: nextSession.failedSubmissions,
        hintsUsed: nextSession.hintsUsed ?? 0,
        lifetimeFailedSubmissions: nextSession.lifetimeFailedSubmissions ?? 0,
        status: nextSession.status ?? 'active',
        completedAttemptIds: (nextSession.attemptHistory ?? []).map((h) => h.attemptId),
      });
    } catch (error) {
      sendErrorResponse(res, error);
    }
  }
);

/**
 * POST /recordIncorrectSubmission
 * Atomically records an incorrect puzzle submission event tied to the authenticated UID,
 * gameId, levelId, and active server attemptId. Duplicate eventIds are idempotent and
 * mismatched/fabricated attemptIds or cross-level eventIds are rejected.
 */
export const recordIncorrectSubmission = onRequest(
  { region: 'us-central1', cors: true, maxInstances: 20 },
  async (req, res) => {
    if (!assertPostMethod(req, res)) return;

    try {
      assertBodySize(req);
      const decoded = await verifyBearerToken(req);
      const uid = decoded.uid;

      await enforceFirestoreRateLimit({
        db,
        uid,
        bucket: 'record_wrong',
        windowMs: 60_000,
        maxRequests: 60,
      });

      const request = validateIncorrectSubmissionPayload(req.body);
      const game = GAMES_DATA.find((g) => g.id === request.gameId)!;
      const level = game.levels.find((l) => l.id === request.levelId)!;

      const now = new Date();
      const nowMs = now.getTime();
      const userRef = db.collection('users').doc(uid);
      const attemptRef = db.collection('attemptSessions').doc(`${uid}_${level.id}`);
      const eventRef = db.collection('attemptEvents').doc(`${uid}_${request.eventId}`);

      const outcome = await db.runTransaction(async (tx) => {
        const [userSnap, attemptSnap, eventSnap] = await Promise.all([
          tx.get(userRef),
          tx.get(attemptRef),
          tx.get(eventRef),
        ]);

        const rawUser = userSnap.exists
          ? (userSnap.data() as Record<string, unknown>)
          : undefined;
        const authoritativeDateKey = resolveAuthoritativeMissionDateKey(
          rawUser?.dailyMissions,
          now
        );
        const currentUserDoc = normalizeStoredUserDoc(
          rawUser,
          {
            uid,
            displayName: typeof decoded.name === 'string' ? decoded.name : null,
            email: typeof decoded.email === 'string' ? decoded.email : null,
          },
          authoritativeDateKey
        );

        if (
          !isLevelUnlockedOnServer(
            game.levels,
            level.levelNumber,
            currentUserDoc.completedLevels
          )
        ) {
          throw new HttpAppError(
            403,
            'LEVEL_LOCKED',
            `Level ${level.levelNumber} is locked. Complete Level ${level.levelNumber - 1} first.`
          );
        }

        const existingAttempt = attemptSnap.exists
          ? normalizeAttemptSessionDoc(attemptSnap.data(), level.id)
          : null;
        const existingEvent = eventSnap.exists
          ? (eventSnap.data() as Record<string, unknown>)
          : null;

        const applied = applyIncorrectSubmissionEvent({
          existingAttempt,
          existingEvent,
          uid,
          gameId: game.id,
          levelId: level.id,
          attemptId: request.attemptId,
          eventId: request.eventId,
          submissionType: request.submissionType,
          nowMs,
        });

        if (!applied.duplicate && applied.nextEventDoc) {
          tx.set(attemptRef, {
            ...applied.nextAttempt,
            updatedAt: FieldValue.serverTimestamp(),
          });
          tx.set(eventRef, {
            ...applied.nextEventDoc,
            createdAt: FieldValue.serverTimestamp(),
          });
        }

        return applied;
      });

      res.status(200).json({
        ok: true,
        duplicate: outcome.duplicate,
        attemptId: outcome.nextAttempt.attemptId,
        startedAtMs: outcome.nextAttempt.startedAtMs,
        failedSubmissions: outcome.nextAttempt.failedSubmissions,
        lifetimeFailedSubmissions:
          outcome.nextAttempt.lifetimeFailedSubmissions ?? outcome.nextAttempt.failedSubmissions,
      });
    } catch (error) {
      sendErrorResponse(res, error);
    }
  }
);

/**
 * POST /recordAttemptHint
 * Atomically records a server-observed hint reveal on the active attempt session.
 */
export const recordAttemptHint = onRequest(
  { region: 'us-central1', cors: true, maxInstances: 20 },
  async (req, res) => {
    if (!assertPostMethod(req, res)) return;

    try {
      assertBodySize(req);
      const decoded = await verifyBearerToken(req);
      const uid = decoded.uid;

      await enforceFirestoreRateLimit({
        db,
        uid,
        bucket: 'record_hint',
        windowMs: 60_000,
        maxRequests: 40,
      });

      const request = validateAttemptHintPayload(req.body);
      const game = GAMES_DATA.find((g) => g.id === request.gameId)!;
      const level = game.levels.find((l) => l.id === request.levelId)!;

      const now = new Date();
      const nowMs = now.getTime();
      const userRef = db.collection('users').doc(uid);
      const attemptRef = db.collection('attemptSessions').doc(`${uid}_${level.id}`);
      const eventRef = db.collection('attemptEvents').doc(`${uid}_${request.eventId}`);

      const outcome = await db.runTransaction(async (tx) => {
        const [userSnap, attemptSnap, eventSnap] = await Promise.all([
          tx.get(userRef),
          tx.get(attemptRef),
          tx.get(eventRef),
        ]);

        const rawUser = userSnap.exists
          ? (userSnap.data() as Record<string, unknown>)
          : undefined;
        const authoritativeDateKey = resolveAuthoritativeMissionDateKey(
          rawUser?.dailyMissions,
          now
        );
        const currentUserDoc = normalizeStoredUserDoc(
          rawUser,
          {
            uid,
            displayName: typeof decoded.name === 'string' ? decoded.name : null,
            email: typeof decoded.email === 'string' ? decoded.email : null,
          },
          authoritativeDateKey
        );

        if (
          !isLevelUnlockedOnServer(
            game.levels,
            level.levelNumber,
            currentUserDoc.completedLevels
          )
        ) {
          throw new HttpAppError(
            403,
            'LEVEL_LOCKED',
            `Level ${level.levelNumber} is locked. Complete Level ${level.levelNumber - 1} first.`
          );
        }

        const existingAttempt = attemptSnap.exists
          ? normalizeAttemptSessionDoc(attemptSnap.data(), level.id)
          : null;
        const existingEvent = eventSnap.exists
          ? (eventSnap.data() as Record<string, unknown>)
          : null;

        const applied = applyAttemptHintEvent({
          existingAttempt,
          existingEvent,
          uid,
          gameId: game.id,
          levelId: level.id,
          attemptId: request.attemptId,
          eventId: request.eventId,
          nowMs,
        });

        if (!applied.duplicate && applied.nextEventDoc) {
          tx.set(attemptRef, {
            ...applied.nextAttempt,
            updatedAt: FieldValue.serverTimestamp(),
          });
          tx.set(eventRef, {
            ...applied.nextEventDoc,
            createdAt: FieldValue.serverTimestamp(),
          });
        }

        return applied;
      });

      res.status(200).json({
        ok: true,
        duplicate: outcome.duplicate,
        attemptId: outcome.nextAttempt.attemptId,
        hintsUsed: outcome.nextAttempt.hintsUsed ?? 0,
      });
    } catch (error) {
      sendErrorResponse(res, error);
    }
  }
);

/**
 * POST /completeLevel
 * Verifies the Firebase ID token, enforces rate limits & idempotency,
 * validates level unlock state & puzzle solution proof, derives XP/stars/score/
 * missions/achievements server-side using authoritative UTC date & attempt telemetry,
 * and atomically writes /users/{uid} and PII-free /leaderboard/{uid} via Admin SDK.
 */
export const completeLevel = onRequest(
  { region: 'us-central1', cors: true, maxInstances: 20 },
  async (req, res) => {
    if (!assertPostMethod(req, res)) return;

    let verifiedUid: string | null = null;
    let parsedGameId: GameId | null = null;
    let parsedLevelId: string | null = null;

    try {
      assertBodySize(req);
      const decoded = await verifyBearerToken(req);
      verifiedUid = decoded.uid;

      await enforceFirestoreRateLimit({
        db,
        uid: verifiedUid,
        bucket: 'complete_level',
        windowMs: 60_000,
        maxRequests: 20,
      });

      // Strictly validates all payload fields and ignores any client dateKey/xp/stars
      const request = validateCompleteLevelPayload(req.body);
      parsedGameId = request.gameId;
      parsedLevelId = request.levelId;

      const uid = verifiedUid;
      const userRef = db.collection('users').doc(uid);
      const leaderboardRef = db.collection('leaderboard').doc(uid);
      const attemptRef = db.collection('attemptSessions').doc(`${uid}_${request.levelId}`);
      const reqRef = request.requestId
        ? db.collection('rewardRequests').doc(`${uid}_${request.requestId}`)
        : null;

      const outcome = await db.runTransaction(async (tx) => {
        if (reqRef) {
          const reqSnap = await tx.get(reqRef);
          if (reqSnap.exists) {
            throw new HttpAppError(
              409,
              'DUPLICATE_REQUEST',
              'This level completion submission has already been processed.'
            );
          }
        }

        const [userSnap, attemptSnap] = await Promise.all([
          tx.get(userRef),
          tx.get(attemptRef),
        ]);

        const rawUser = userSnap.exists
          ? (userSnap.data() as Record<string, unknown>)
          : undefined;

        const now = new Date();
        const authoritativeDateKey = resolveAuthoritativeMissionDateKey(
          rawUser?.dailyMissions,
          now
        );

        const currentUserDoc = normalizeStoredUserDoc(
          rawUser,
          {
            uid,
            displayName: typeof decoded.name === 'string' ? decoded.name : null,
            email: typeof decoded.email === 'string' ? decoded.email : null,
          },
          authoritativeDateKey
        );

        const attemptSession = attemptSnap.exists
          ? normalizeAttemptSessionDoc(attemptSnap.data(), request.levelId)
          : null;

        if (
          request.attemptId &&
          attemptSession &&
          attemptSession.status === 'active' &&
          attemptSession.attemptId &&
          attemptSession.attemptId !== request.attemptId
        ) {
          throw new HttpAppError(
            409,
            'ATTEMPT_MISMATCH',
            'Submitted attemptId does not match the active server attempt session.'
          );
        }

        const result = processServerLevelCompletion({
          currentUserDoc,
          request,
          now,
          attemptSession,
        });

        if (userSnap.exists) {
          tx.update(userRef, {
            ...result.nextUserFields,
            updatedAt: FieldValue.serverTimestamp(),
          });
        } else {
          tx.set(userRef, {
            uid,
            displayName: currentUserDoc.displayName,
            email: currentUserDoc.email,
            soundEnabled: currentUserDoc.soundEnabled,
            ...result.nextUserFields,
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });
        }

        tx.set(leaderboardRef, {
          ...result.leaderboardDoc,
          updatedAt: FieldValue.serverTimestamp(),
        });

        if (
          result.weeklyLeaderboardDoc.weeklyXp > 0 ||
          result.weeklyLeaderboardDoc.weeklySolvedCount > 0
        ) {
          const weeklyLeaderboardRef = db
            .collection('weeklyLeaderboards')
            .doc(result.weeklyLeaderboardDoc.weekKey)
            .collection('entries')
            .doc(uid);
          tx.set(weeklyLeaderboardRef, {
            ...result.weeklyLeaderboardDoc,
            updatedAt: FieldValue.serverTimestamp(),
          });
        }

        const completedAttempt = buildAttemptSessionOnCompletion({
          existing: attemptSession,
          uid,
          gameId: request.gameId,
          levelId: request.levelId,
          nowMs: now.getTime(),
        });
        tx.set(attemptRef, {
          ...completedAttempt,
          updatedAt: FieldValue.serverTimestamp(),
        });

        if (reqRef && request.requestId) {
          tx.set(reqRef, {
            uid,
            gameId: request.gameId,
            levelId: request.levelId,
            requestId: request.requestId,
            createdAt: FieldValue.serverTimestamp(),
          });
        }

        return result;
      });

      res.status(200).json({
        ok: true,
        outcome: {
          xpGainFromLevel: outcome.xpGainFromLevel,
          xpGainFromMissions: outcome.xpGainFromMissions,
          xpGainFromAchievements: outcome.xpGainFromAchievements,
          totalXpGained: outcome.totalXpGained,
          levelScore: outcome.levelScore,
          stars: outcome.stars,
          effectiveMistakes: outcome.effectiveMistakes,
          effectiveTimeSec: outcome.effectiveTimeSec,
          hintUsed: outcome.hintUsed,
          perfectRunVerified: outcome.perfectRunVerified,
          isReplay: outcome.isReplay,
          missionDateKey: outcome.missionDateKey,
          unlockedBadges: outcome.unlockedBadges,
          completedMissions: outcome.completedMissions,
          progress: outcome.nextUserFields,
        },
      });
    } catch (error) {
      if (
        error instanceof HttpAppError &&
        error.code === 'INVALID_SOLUTION' &&
        verifiedUid &&
        parsedLevelId &&
        parsedGameId
      ) {
        try {
          const failAttemptRef = db
            .collection('attemptSessions')
            .doc(`${verifiedUid}_${parsedLevelId}`);
          const failureNowMs = Date.now();
          await db.runTransaction(async (tx) => {
            const snap = await tx.get(failAttemptRef);
            const existing = snap.exists
              ? normalizeAttemptSessionDoc(snap.data(), parsedLevelId!)
              : null;
            const nextFailureSession = buildAttemptSessionOnFailure({
              existing,
              uid: verifiedUid!,
              gameId: parsedGameId!,
              levelId: parsedLevelId!,
              nowMs: failureNowMs,
            });
            tx.set(failAttemptRef, {
              ...nextFailureSession,
              updatedAt: FieldValue.serverTimestamp(),
            });
          });
        } catch (trackErr) {
          logger.warn('Failed to record server attempt failure count', trackErr);
        }
      }
      sendErrorResponse(res, error);
    }
  }
);

/**
 * POST /resetPlayerProgress
 * Atomically resets an authenticated player's progression and public leaderboard standing.
 * Preserves today's UTC daily missions so players cannot farm daily bonuses via repeated resets.
 */
export const resetPlayerProgress = onRequest(
  { region: 'us-central1', cors: true, maxInstances: 20 },
  async (req, res) => {
    if (!assertPostMethod(req, res)) return;

    try {
      assertBodySize(req);
      const decoded = await verifyBearerToken(req);
      const uid = decoded.uid;

      await enforceFirestoreRateLimit({
        db,
        uid,
        bucket: 'reset_progress',
        windowMs: 600_000,
        maxRequests: 5,
      });

      const userRef = db.collection('users').doc(uid);
      const leaderboardRef = db.collection('leaderboard').doc(uid);
      const dailyLeaderboardRef = db.collection('dailyChallengeLeaderboard').doc(uid);
      const serverWeekKey = getCanonicalUtcWeekKey();
      const weeklyLeaderboardRef = db
        .collection('weeklyLeaderboards')
        .doc(serverWeekKey)
        .collection('entries')
        .doc(uid);

      const resetState = await db.runTransaction(async (tx) => {
        const [userSnap, dailyLbSnap, weeklyLbSnap] = await Promise.all([
          tx.get(userRef),
          tx.get(dailyLeaderboardRef),
          tx.get(weeklyLeaderboardRef),
        ]);
        const rawUser = userSnap.exists
          ? (userSnap.data() as Record<string, unknown>)
          : undefined;
        const authoritativeDateKey = resolveAuthoritativeMissionDateKey(
          rawUser?.dailyMissions,
          new Date()
        );
        const normalized = normalizeStoredUserDoc(
          rawUser,
          {
            uid,
            displayName: typeof decoded.name === 'string' ? decoded.name : null,
            email: typeof decoded.email === 'string' ? decoded.email : null,
          },
          authoritativeDateKey
        );

        // Preserve today's UTC dailyMissions state if it matches today to stop reset-farming daily XP
        const preservedMissions =
          normalized.dailyMissions.date === authoritativeDateKey
            ? normalized.dailyMissions
            : createDailyMissionsState(authoritativeDateKey, uid);

        const resetFields = {
          totalXp: 0,
          streakDays: 1,
          lastActiveDateKey: '',
          weeklyKey: serverWeekKey,
          weeklyXp: 0,
          weeklySolvedCount: 0,
          perfectRuns: 0,
          currentGameId: 'bug-hunter' as GameId,
          currentLevelId: 'bh-1',
          completedLevels: {},
          unlockedAchievements: [],
          recentActivity: [],
          dailyMissions: preservedMissions,
        };

        if (userSnap.exists) {
          tx.update(userRef, {
            ...resetFields,
            updatedAt: FieldValue.serverTimestamp(),
          });
        } else {
          tx.set(userRef, {
            uid,
            displayName: normalized.displayName,
            email: normalized.email,
            soundEnabled: true,
            ...resetFields,
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });
        }

        const leaderboardDoc = buildServerLeaderboardDoc({
          uid,
          displayName: normalized.displayName,
          totalXp: 0,
          streakDays: 1,
          completedLevels: {},
        });

        tx.set(leaderboardRef, {
          ...leaderboardDoc,
          updatedAt: FieldValue.serverTimestamp(),
        });

        if (dailyLbSnap.exists) {
          tx.set(dailyLeaderboardRef, {
            uid,
            displayName: normalized.displayName,
            dailyChallengeXp: 0,
            challengesCompleted: 0,
            dailyStreak: 0,
            lastCompletedDateKey: '',
            lastDifficulty: 'Easy',
            bestTimeSec: 0,
            updatedAt: FieldValue.serverTimestamp(),
          });
        }

        if (weeklyLbSnap.exists) {
          tx.delete(weeklyLeaderboardRef);
        }

        return resetFields;
      });

      res.status(200).json({ ok: true, progress: resetState });
    } catch (error) {
      sendErrorResponse(res, error);
    }
  }
);

/**
 * POST /syncPublicDisplayName
 * Atomically syncs the authenticated user's displayName to /users/{uid} and /leaderboard/{uid}
 * without giving the client direct write access to /leaderboard.
 */
export const syncPublicDisplayName = onRequest(
  { region: 'us-central1', cors: true, maxInstances: 20 },
  async (req, res) => {
    if (!assertPostMethod(req, res)) return;

    try {
      assertBodySize(req);
      const decoded = await verifyBearerToken(req);
      const uid = decoded.uid;

      await enforceFirestoreRateLimit({
        db,
        uid,
        bucket: 'sync_name',
        windowMs: 60_000,
        maxRequests: 10,
      });

      const body = (req.body ?? {}) as Record<string, unknown>;
      const rawName = typeof body.displayName === 'string' ? body.displayName.trim() : '';

      if (rawName && (rawName.length < 2 || rawName.length > 40)) {
        throw new HttpAppError(
          400,
          'INVALID_DISPLAY_NAME',
          'Display name must be between 2 and 40 characters.'
        );
      }

      const userRef = db.collection('users').doc(uid);
      const leaderboardRef = db.collection('leaderboard').doc(uid);
      const dailyLeaderboardRef = db.collection('dailyChallengeLeaderboard').doc(uid);
      const serverUtcDateKey = getCanonicalUtcDateKey();
      const serverWeekKey = getCanonicalUtcWeekKey();
      const weeklyLeaderboardRef = db
        .collection('weeklyLeaderboards')
        .doc(serverWeekKey)
        .collection('entries')
        .doc(uid);

      const leaderboardDoc = await db.runTransaction(async (tx) => {
        const [userSnap, dailyLbSnap, weeklyLbSnap] = await Promise.all([
          tx.get(userRef),
          tx.get(dailyLeaderboardRef),
          tx.get(weeklyLeaderboardRef),
        ]);
        const rawUser = userSnap.exists
          ? (userSnap.data() as Record<string, unknown>)
          : undefined;
        const authoritativeDateKey = resolveAuthoritativeMissionDateKey(
          rawUser?.dailyMissions,
          new Date(`${serverUtcDateKey}T00:00:00Z`)
        );
        const currentUserDoc = normalizeStoredUserDoc(
          rawUser,
          {
            uid,
            displayName: typeof decoded.name === 'string' ? decoded.name : null,
            email: typeof decoded.email === 'string' ? decoded.email : null,
          },
          authoritativeDateKey
        );

        const nextName = (rawName || currentUserDoc.displayName).slice(0, 40);

        if (userSnap.exists) {
          if (rawName && rawName !== currentUserDoc.displayName) {
            tx.update(userRef, {
              displayName: nextName,
              updatedAt: FieldValue.serverTimestamp(),
            });
          }
        } else {
          tx.set(userRef, {
            uid,
            displayName: nextName,
            email: currentUserDoc.email,
            totalXp: 0,
            streakDays: 1,
            lastActiveDateKey: '',
            weeklyKey: '',
            weeklyXp: 0,
            weeklySolvedCount: 0,
            perfectRuns: 0,
            soundEnabled: true,
            currentGameId: 'bug-hunter',
            currentLevelId: 'bh-1',
            completedLevels: {},
            unlockedAchievements: [],
            recentActivity: [],
            dailyMissions: currentUserDoc.dailyMissions,
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });
        }

        const lbDoc = buildServerLeaderboardDoc({
          uid,
          displayName: nextName,
          totalXp: currentUserDoc.totalXp,
          streakDays: currentUserDoc.streakDays,
          completedLevels: currentUserDoc.completedLevels,
        });

        tx.set(leaderboardRef, {
          ...lbDoc,
          updatedAt: FieldValue.serverTimestamp(),
        });

        if (dailyLbSnap.exists) {
          tx.update(dailyLeaderboardRef, {
            displayName: nextName,
            updatedAt: FieldValue.serverTimestamp(),
          });
        }

        const hasActiveWeeklyStats =
          currentUserDoc.weeklyKey === serverWeekKey &&
          ((currentUserDoc.weeklyXp ?? 0) > 0 ||
            (currentUserDoc.weeklySolvedCount ?? 0) > 0);
        if (weeklyLbSnap.exists || hasActiveWeeklyStats) {
          const weeklyLbDoc = buildServerWeeklyLeaderboardDoc({
            uid,
            displayName: nextName,
            weekKey: serverWeekKey,
            weeklyXp: hasActiveWeeklyStats ? (currentUserDoc.weeklyXp ?? 0) : 0,
            weeklySolvedCount: hasActiveWeeklyStats
              ? (currentUserDoc.weeklySolvedCount ?? 0)
              : 0,
            totalXp: currentUserDoc.totalXp,
            streakDays: currentUserDoc.streakDays,
            completedLevels: currentUserDoc.completedLevels,
          });
          tx.set(weeklyLeaderboardRef, {
            ...weeklyLbDoc,
            updatedAt: FieldValue.serverTimestamp(),
          });
        }

        return lbDoc;
      });

      res.status(200).json({ ok: true, leaderboard: leaderboardDoc });
    } catch (error) {
      sendErrorResponse(res, error);
    }
  }
);

/**
 * POST /completeDailyChallenge
 * Verifies the Firebase ID token, enforces rate limits & single official completion per UTC day,
 * validates today's Daily Coding Challenge proof, computes difficulty-based XP server-side,
 * and atomically writes /users/{uid}, /users/{uid}/dailyChallenges/{dateKey}, /leaderboard/{uid},
 * and /dailyChallengeLeaderboard/{uid}.
 */
export const completeDailyChallenge = onRequest(
  { region: 'us-central1', cors: true, maxInstances: 20 },
  async (req, res) => {
    if (!assertPostMethod(req, res)) return;

    try {
      assertBodySize(req);
      const decoded = await verifyBearerToken(req);
      const uid = decoded.uid;

      await enforceFirestoreRateLimit({
        db,
        uid,
        bucket: 'complete_daily',
        windowMs: 60_000,
        maxRequests: 15,
      });

      const request = validateCompleteDailyChallengePayload(req.body);
      const now = new Date();
      const serverDateKey = getCanonicalUtcDateKey(now);

      const userRef = db.collection('users').doc(uid);
      const leaderboardRef = db.collection('leaderboard').doc(uid);
      const dailyCompletionRef = userRef.collection('dailyChallenges').doc(serverDateKey);
      const dailyLeaderboardRef = db.collection('dailyChallengeLeaderboard').doc(uid);
      const reqRef = request.requestId
        ? db.collection('rewardRequests').doc(`${uid}_dc_${request.requestId}`)
        : null;

      const outcome = await db.runTransaction(async (tx) => {
        if (reqRef) {
          const reqSnap = await tx.get(reqRef);
          if (reqSnap.exists) {
            throw new HttpAppError(
              409,
              'DUPLICATE_REQUEST',
              'This daily challenge submission has already been processed.'
            );
          }
        }

        const [userSnap, dailyCompletionSnap, dailyLbSnap] = await Promise.all([
          tx.get(userRef),
          tx.get(dailyCompletionRef),
          tx.get(dailyLeaderboardRef),
        ]);

        const rawUser = userSnap.exists
          ? (userSnap.data() as Record<string, unknown>)
          : undefined;

        const authoritativeDateKey = resolveAuthoritativeMissionDateKey(
          rawUser?.dailyMissions,
          now
        );

        const currentUserDoc = normalizeStoredUserDoc(
          rawUser,
          {
            uid,
            displayName: typeof decoded.name === 'string' ? decoded.name : null,
            email: typeof decoded.email === 'string' ? decoded.email : null,
          },
          authoritativeDateKey
        );

        const result = processServerDailyChallengeCompletion({
          currentUserDoc,
          request,
          alreadyCompletedToday: dailyCompletionSnap.exists,
          existingDailyLeaderboard: dailyLbSnap.exists
            ? (dailyLbSnap.data() as Record<string, unknown>)
            : null,
          now,
        });

        if (userSnap.exists) {
          tx.update(userRef, {
            ...result.nextUserFields,
            updatedAt: FieldValue.serverTimestamp(),
          });
        } else {
          tx.set(userRef, {
            uid,
            displayName: currentUserDoc.displayName,
            email: currentUserDoc.email,
            soundEnabled: currentUserDoc.soundEnabled,
            ...result.nextUserFields,
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });
        }

        tx.set(leaderboardRef, {
          ...result.leaderboardDoc,
          updatedAt: FieldValue.serverTimestamp(),
        });

        const weeklyLeaderboardRef = db
          .collection('weeklyLeaderboards')
          .doc(result.weeklyLeaderboardDoc.weekKey)
          .collection('entries')
          .doc(uid);
        tx.set(weeklyLeaderboardRef, {
          ...result.weeklyLeaderboardDoc,
          updatedAt: FieldValue.serverTimestamp(),
        });

        tx.set(dailyCompletionRef, {
          ...result.completionRecord,
          createdAt: FieldValue.serverTimestamp(),
        });

        tx.set(dailyLeaderboardRef, {
          ...result.dailyLeaderboardDoc,
          updatedAt: FieldValue.serverTimestamp(),
        });

        if (reqRef && request.requestId) {
          tx.set(reqRef, {
            uid,
            dateKey: serverDateKey,
            challengeId: request.challengeId,
            requestId: request.requestId,
            createdAt: FieldValue.serverTimestamp(),
          });
        }

        return result;
      });

      res.status(200).json({
        ok: true,
        outcome: {
          dateKey: outcome.dateKey,
          xpEarned: outcome.xpEarned,
          xpGainFromAchievements: outcome.xpGainFromAchievements,
          totalXpGained: outcome.totalXpGained,
          stars: outcome.stars,
          completionRecord: outcome.completionRecord,
          unlockedBadges: outcome.unlockedBadges,
          dailyLeaderboardDoc: outcome.dailyLeaderboardDoc,
          progress: outcome.nextUserFields,
        },
      });
    } catch (error) {
      sendErrorResponse(res, error);
    }
  }
);
