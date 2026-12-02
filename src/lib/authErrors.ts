export function validateDisplayName(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed.length < 2) {
    return 'Name must be at least 2 characters long.';
  }
  if (trimmed.length > 40) {
    return 'Name must be 40 characters or fewer.';
  }
  return null;
}

export function validateEmail(email: string): string | null {
  const trimmed = email.trim();
  if (!trimmed) {
    return 'Email address is required.';
  }
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(trimmed)) {
    return 'Please enter a valid email address.';
  }
  if (trimmed.length > 120) {
    return 'Email address is too long.';
  }
  return null;
}

export function validatePassword(password: string): string | null {
  if (!password) {
    return 'Password is required.';
  }
  if (password.length < 6) {
    return 'Password must be at least 6 characters long.';
  }
  return null;
}

export interface MappedAuthError {
  message: string;
  isDuplicateEmail?: boolean;
  isProviderDisabled?: boolean;
}

export function mapFirebaseAuthError(error: unknown): MappedAuthError {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';

  switch (code) {
    case 'auth/email-already-in-use':
      return {
        message:
          'An account with this email already exists. Please sign in or reset your password.',
        isDuplicateEmail: true,
      };
    case 'auth/account-exists-with-different-credential':
      return {
        message:
          'An account already exists with this email using a different sign-in method. Try signing in with your original provider.',
        isDuplicateEmail: true,
      };
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return {
        message: 'Invalid email or password. Please check your credentials and try again.',
      };
    case 'auth/invalid-email':
      return {
        message: 'Please enter a valid email address.',
      };
    case 'auth/weak-password':
      return {
        message: 'Password is too weak. Please choose at least 6 characters.',
      };
    case 'auth/too-many-requests':
      return {
        message: 'Too many failed attempts. Please wait a few minutes and try again.',
      };
    case 'auth/popup-closed-by-user':
      return {
        message: 'Google sign-in window was closed before completing.',
      };
    case 'auth/cancelled-popup-request':
      return {
        message: 'A previous Google sign-in pop-up was cancelled. Please try again.',
      };
    case 'auth/popup-blocked':
      return {
        message:
          'Pop-up was blocked by your browser. Please allow pop-ups for this site to use Google Sign-In.',
      };
    case 'auth/unauthorized-domain':
      return {
        message:
          'This domain is not yet authorized for OAuth sign-in in Firebase Console (Authentication → Settings → Authorized domains).',
      };
    case 'auth/web-storage-unsupported':
      return {
        message:
          'Browser storage or third-party cookies required for sign-in appear disabled in this browser context.',
      };
    case 'auth/network-request-failed':
    case 'auth/timeout':
      return {
        message: 'Network error detected. Please check your connection and try again.',
      };
    case 'auth/operation-not-allowed':
      return {
        message:
          'Email/Password sign-in is not yet enabled in Firebase Console (Authentication → Sign-in method). You can continue with Google Sign-In right now or enable Email/Password in your Firebase project.',
        isProviderDisabled: true,
      };
    case 'auth/user-disabled':
      return {
        message: 'This account has been disabled. Please contact support.',
      };
    case 'auth/internal-error':
      return {
        message: 'Authentication service encountered a temporary error. Please try again.',
      };
    default: {
      if (error instanceof Error) {
        try {
          const parsed = JSON.parse(error.message) as { error?: string };
          if (parsed && typeof parsed.error === 'string') {
            return {
              message: `Could not sync player profile (${parsed.error}). Please try again.`,
            };
          }
        } catch {
          // Regular non-JSON error message
        }
        return {
          message: error.message.replace(/^Firebase:\s*/i, ''),
        };
      }
      return {
        message: 'Authentication failed. Please try again.',
      };
    }
  }
}
