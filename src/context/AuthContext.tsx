import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useRef,
  ReactNode,
} from 'react';
import {
  User,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  sendPasswordResetEmail,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, googleProvider } from '../lib/firebase';
import { OperationType, handleFirestoreError } from '../lib/firestoreError';
import { createDailyMissionsState, getTodayUtcDateKey } from '../data/dailyMissionsData';

interface AuthContextValue {
  user: User | null;
  authLoading: boolean;
  signUpWithEmail: (name: string, email: string, password: string) => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function ensureUserProfileDoc(user: User, fallbackName?: string) {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);

  let snap;
  try {
    snap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!snap.exists()) {
    const cleanName = (
      fallbackName ||
      user.displayName ||
      user.email?.split('@')[0] ||
      'Coder'
    )
      .trim()
      .slice(0, 40);

    const safeName = cleanName || 'Coder';

    const payload = {
      uid: user.uid,
      displayName: safeName,
      email: (user.email ?? '').slice(0, 120),
      totalXp: 0,
      streakDays: 1,
      perfectRuns: 0,
      soundEnabled: true,
      currentGameId: 'bug-hunter',
      currentLevelId: 'bh-1',
      completedLevels: {},
      unlockedAchievements: [],
      recentActivity: [],
      dailyMissions: createDailyMissionsState(getTodayUtcDateKey(), user.uid),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(ref, payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const suppressAuthChangeRef = useRef(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      if (suppressAuthChangeRef.current) return;
      setUser(nextUser);
      setAuthLoading(false);
    });
    return unsubscribe;
  }, []);

  const signUpWithEmail = useCallback(
    async (name: string, email: string, password: string) => {
      const cleanName = name.trim().slice(0, 40);
      suppressAuthChangeRef.current = true;
      try {
        const cred = await createUserWithEmailAndPassword(
          auth,
          email.trim(),
          password
        );
        await updateProfile(cred.user, { displayName: cleanName });
        await ensureUserProfileDoc(cred.user, cleanName);
      } finally {
        suppressAuthChangeRef.current = false;
        setUser(auth.currentUser);
        setAuthLoading(false);
      }
    },
    []
  );

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    suppressAuthChangeRef.current = true;
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      await ensureUserProfileDoc(cred.user);
    } finally {
      suppressAuthChangeRef.current = false;
      setUser(auth.currentUser);
      setAuthLoading(false);
    }
  }, []);

  const signInWithGoogle = useCallback(async () => {
    suppressAuthChangeRef.current = true;
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      await ensureUserProfileDoc(cred.user);
    } finally {
      suppressAuthChangeRef.current = false;
      setUser(auth.currentUser);
      setAuthLoading(false);
    }
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        authLoading,
        signUpWithEmail,
        signInWithEmail,
        signInWithGoogle,
        resetPassword,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
