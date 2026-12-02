import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

import { isOfflineOrUnavailableError } from './leaderboardErrors';

/**
 * Checks whether a Firestore error indicates offline/connectivity configuration issues
 * without issuing unnecessary probes to rule-denied paths on startup.
 */
export function isFirestoreOfflineError(error: unknown): boolean {
  return isOfflineOrUnavailableError(error);
}
