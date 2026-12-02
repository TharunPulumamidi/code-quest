import type { Firestore } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import { HttpAppError } from './rewardEngine';

export interface SlidingWindowInput {
  timestampsMs: number[];
  nowMs: number;
  windowMs: number;
  maxRequests: number;
}

export interface SlidingWindowResult {
  allowed: boolean;
  nextTimestampsMs: number[];
  retryAfterSec: number;
  remaining: number;
}

/**
 * Pure sliding-window rate limiter evaluator (unit-tested independently of Firestore).
 */
export function evaluateSlidingWindowRateLimit(
  input: SlidingWindowInput
): SlidingWindowResult {
  const { timestampsMs, nowMs, windowMs, maxRequests } = input;
  const cutoff = nowMs - windowMs;

  const active = timestampsMs
    .filter((ts) => typeof ts === 'number' && Number.isFinite(ts) && ts > cutoff && ts <= nowMs + 5000)
    .sort((a, b) => a - b);

  if (active.length >= maxRequests) {
    const oldestActive = active[0];
    const retryAfterMs = Math.max(1000, oldestActive + windowMs - nowMs);
    return {
      allowed: false,
      nextTimestampsMs: active.slice(-maxRequests),
      retryAfterSec: Math.ceil(retryAfterMs / 1000),
      remaining: 0,
    };
  }

  const next = [...active, nowMs].slice(-maxRequests);
  return {
    allowed: true,
    nextTimestampsMs: next,
    retryAfterSec: 0,
    remaining: Math.max(0, maxRequests - next.length),
  };
}

/**
 * Enforces persistent per-UID rate limiting across Cloud Function instances
 * using a server-only Firestore collection (/rateLimits).
 */
export async function enforceFirestoreRateLimit(params: {
  db: Firestore;
  uid: string;
  bucket: string;
  windowMs: number;
  maxRequests: number;
  nowMs?: number;
}): Promise<void> {
  const nowMs = params.nowMs ?? Date.now();
  const safeBucket = params.bucket.replace(/[^a-zA-Z0-9_-]/g, '');
  const docId = `${params.uid}_${safeBucket}`;
  const ref = params.db.collection('rateLimits').doc(docId);

  await params.db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.exists ? snap.data() : undefined;
    const rawTimestamps = Array.isArray(data?.timestampsMs)
      ? (data.timestampsMs as number[])
      : [];

    const evaluated = evaluateSlidingWindowRateLimit({
      timestampsMs: rawTimestamps,
      nowMs,
      windowMs: params.windowMs,
      maxRequests: params.maxRequests,
    });

    if (!evaluated.allowed) {
      throw new HttpAppError(
        429,
        'RATE_LIMITED',
        `Too many requests for ${safeBucket}. Please wait ${evaluated.retryAfterSec}s before retrying.`
      );
    }

    tx.set(ref, {
      uid: params.uid,
      bucket: safeBucket,
      timestampsMs: evaluated.nextTimestampsMs,
      updatedAt: FieldValue.serverTimestamp(),
    });
  });
}
