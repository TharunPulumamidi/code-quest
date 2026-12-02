# CODEQUEST Trusted Backend Deployment & Configuration Guide

This project includes a TypeScript Firebase Cloud Functions v2 backend (`functions/`) that verifies Firebase ID tokens, validates level completion proofs across all 5 games (100 levels), prevents duplicate XP farming, and updates both `/users/{uid}` and `/leaderboard/{uid}` atomically via Firebase Admin SDK Firestore transactions.

---

## 1. Prerequisites

1. **Firebase Project Plan (Blaze Required for Cloud Functions)**
   - Ensure your Firebase project (`peaceful-cubist-5c62s` or your own project) is upgraded from Starter/Spark to the **Blaze (Pay-as-you-go)** plan in the [Firebase Console](https://console.firebase.google.com/) or [Google Cloud Console](https://console.cloud.google.com/welcome).
   - Reference: [Starter Tier Upgrade Docs](https://docs.cloud.google.com/docs/starter-tier).
2. **Firebase CLI**
   ```bash
   npm install -g firebase-tools
   firebase login
   ```
3. **Firebase Authentication Providers**
   - In **Firebase Console → Authentication → Sign-in method**, ensure **Google** and **Email/Password** providers are enabled.
   - Under **Settings → Authorized domains**, verify your hosting domain (and `*.run.app` preview domain if applicable) is listed.

---

## 2. Target Firestore Database Configuration

This project uses the named Firestore database configured in `firebase-applet-config.json`:
- **Project ID**: `peaceful-cubist-5c62s`
- **Firestore Database ID**: `ai-studio-codequest-c65c2bf3-2240-43fa-9e72-93e0972c64bf`

In `functions/src/index.ts`, `FIRESTORE_DATABASE_ID` defaults to `ai-studio-codequest-c65c2bf3-2240-43fa-9e72-93e0972c64bf` (override via `FIRESTORE_DATABASE_ID` in `functions/.env` if deploying to a different database ID).

If you deploy to a **different** Firebase project:
1. Update `firebase-applet-config.json` with your Firebase web config and `firestoreDatabaseId`.
2. Set `FIRESTORE_DATABASE_ID=<your-database-id>` in `functions/.env` (use `(default)` if using the default database).
3. Run `firebase use <your-project-id>`.

---

## 3. Install Dependencies & Build Locally

```bash
# Install & build Cloud Functions & run automated backend unit tests
cd functions
npm install
npm test
cd ..

# Build React frontend & run TypeScript checks and unit tests
npm install
npm test
npm run lint
npm run build
```

> **Note:** Whenever you edit levels, achievements, daily missions, or scoring formulas under `src/`, run `npm run sync:functions` before deploying so `functions/src/shared/` stays synchronized with the frontend curriculum.

---

## 4. Deploy Cloud Functions & Firestore Security Rules

```bash
firebase use peaceful-cubist-5c62s
firebase deploy --only functions,firestore:rules
```

This deploys:
- `startLevelAttempt` (`https://us-central1-peaceful-cubist-5c62s.cloudfunctions.net/startLevelAttempt`) — records server-side start timestamps, active `attemptId`, and historical failure/hint counters in `/attemptSessions`
- `recordIncorrectSubmission` (`https://us-central1-peaceful-cubist-5c62s.cloudfunctions.net/recordIncorrectSubmission`) — verifies Firebase ID tokens, rate-limits per UID, validates active `attemptId`, deduplicates `eventId` in `/attemptEvents`, and atomically increments `failedSubmissions` on `/attemptSessions`
- `recordAttemptHint` (`https://us-central1-peaceful-cubist-5c62s.cloudfunctions.net/recordAttemptHint`) — verifies Firebase ID tokens, rate-limits per UID, validates active `attemptId`, deduplicates `eventId` in `/attemptEvents`, and atomically increments `hintsUsed` on `/attemptSessions`
- `completeLevel` (`https://us-central1-peaceful-cubist-5c62s.cloudfunctions.net/completeLevel`) — verifies tokens, rate-limits per UID, validates proofs, computes authoritative stars/XP/missions/UTC streaks (`lastActiveDateKey`) in UTC, enforces `requestId` idempotency, and updates `/users/{uid}`, `/attemptSessions/{uid}_{levelId}`, and `/leaderboard/{uid}` atomically
- `completeDailyChallenge` (`https://us-central1-peaceful-cubist-5c62s.cloudfunctions.net/completeDailyChallenge`) — verifies Firebase ID tokens, validates today's canonical UTC Daily Coding Challenge proof, awards difficulty-based XP (`Easy` 75 / `Medium` 125 / `Hard` 200), enforces one official completion per UTC date via `/users/{uid}/dailyChallenges/{dateKey}`, and updates `/users/{uid}`, `/leaderboard/{uid}`, and `/dailyChallengeLeaderboard/{uid}` atomically
- `resetPlayerProgress` (`https://us-central1-peaceful-cubist-5c62s.cloudfunctions.net/resetPlayerProgress`) — rate-limited reset preserving today's UTC daily mission state and daily challenge completion records
- `syncPublicDisplayName` (`https://us-central1-peaceful-cubist-5c62s.cloudfunctions.net/syncPublicDisplayName`) — rate-limited atomic display name sync to `/users/{uid}`, `/leaderboard/{uid}`, and `/dailyChallengeLeaderboard/{uid}`
- `firestore.rules` (blocks direct client tampering of `totalXp`, `completedLevels`, `unlockedAchievements`, `dailyMissions`, `recentActivity`, `perfectRuns`, `streakDays`, `lastActiveDateKey`, `/users/{uid}/dailyChallenges/*`, `/leaderboard/*`, `/dailyChallengeLeaderboard/*`, `/rateLimits/*`, `/attemptSessions/*`, `/attemptEvents/*`, and `/rewardRequests/*`)

### Daily Mission & Streak Timezone Policy
- All authenticated Daily Missions and daily streak transitions (`lastActiveDateKey`) operate on **00:00:00 UTC** calendar days (`SERVER_MISSION_TIMEZONE = 'UTC'`). The backend ignores any client-submitted `dateKey` and prevents cross-date rollback farming.

### Frontend Endpoint Configuration

By default, `src/lib/rewardApi.ts` calls:
`https://us-central1-<projectId>.cloudfunctions.net`

To override for a custom region or local Firebase Emulator, set in `.env`:
```env
VITE_FUNCTIONS_BASE_URL=http://127.0.0.1:5001/peaceful-cubist-5c62s/us-central1
```

---

## 5. Local Emulator Testing

```bash
# Terminal 1: Build functions and start Firebase Emulators
npm --prefix functions run build
firebase emulators:start --only functions,firestore,auth

# Terminal 2: Start Vite with emulator URL
VITE_FUNCTIONS_BASE_URL="http://127.0.0.1:5001/peaceful-cubist-5c62s/us-central1" npm run dev
```

---

## 6. Post-Deployment Verification Checklist

1. **Unauthenticated call rejected (`401`)**:
   ```bash
   curl -i -X POST https://us-central1-peaceful-cubist-5c62s.cloudfunctions.net/completeLevel \
     -H "Content-Type: application/json" \
     -d '{"gameId":"bug-hunter","levelId":"bh-1"}'
   ```
   Expected: `HTTP 401 UNAUTHENTICATED`.
2. **Client-side XP / leaderboard / attempt telemetry write rejected (`PERMISSION_DENIED`)**:
   Attempting `updateDoc(doc(db, 'users', uid), { totalXp: 999999 })` or writes to `/leaderboard`, `/rateLimits`, `/attemptSessions`, `/attemptEvents`, or `/rewardRequests` from browser DevTools fails with `Missing or insufficient permissions`.
3. **Locked level rejected (`403 LEVEL_LOCKED`)**, **Wrong answer rejected (`400 INVALID_SOLUTION`)**, **Duplicate `requestId` rejected (`409 DUPLICATE_REQUEST`)**, **Stale/fabricated `attemptId` rejected (`409 ATTEMPT_MISMATCH` / `ATTEMPT_NOT_ACTIVE`)**, and **Burst abuse rejected (`429 RATE_LIMITED`)** by Cloud Functions.
4. **Legitimate solve**: Updates `/users/{uid}` and `/leaderboard/{uid}` atomically, and replaying the same level with equal/lower stars returns `xpGained: 0` (star upgrades award only the delta).
5. **Guest mode**: Signing out continues to track progress cleanly in `localStorage` without backend calls.
