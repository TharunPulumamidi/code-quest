function extractErrorDetails(error: unknown): { code: string; message: string } {
  if (error && typeof error === 'object') {
    const record = error as { code?: unknown; message?: unknown };
    return {
      code: typeof record.code === 'string' ? record.code.toLowerCase() : '',
      message: typeof record.message === 'string' ? record.message : '',
    };
  }
  return {
    code: '',
    message: typeof error === 'string' ? error : '',
  };
}

export function isOfflineOrUnavailableError(
  error: unknown,
  isOnline: boolean = typeof navigator === 'undefined' ? true : navigator.onLine
): boolean {
  if (!isOnline) {
    return true;
  }
  const { code, message } = extractErrorDetails(error);
  const lowerMsg = message.toLowerCase();
  return (
    code === 'unavailable' ||
    code.endsWith('/unavailable') ||
    lowerMsg.includes('the client is offline') ||
    lowerMsg.includes('client is offline') ||
    lowerMsg.includes('network error')
  );
}

export function isPermissionDeniedError(error: unknown): boolean {
  const { code, message } = extractErrorDetails(error);
  const lowerMsg = message.toLowerCase();
  return (
    code === 'permission-denied' ||
    code.endsWith('/permission-denied') ||
    lowerMsg.includes('missing or insufficient permissions') ||
    lowerMsg.includes('permission_denied')
  );
}

/**
 * Formats user-friendly, actionable messages for live leaderboard failures
 * (permission-denied, offline/unavailable, missing index, and generic errors).
 */
export function formatLeaderboardErrorMessage(
  error: unknown,
  isOnline: boolean = typeof navigator === 'undefined' ? true : navigator.onLine
): string {
  if (isOfflineOrUnavailableError(error, isOnline)) {
    return 'Unable to reach the live leaderboard while offline. Reconnect to the internet to load live standings.';
  }

  if (isPermissionDeniedError(error)) {
    return 'Failed to load live leaderboard: Missing or insufficient permissions. Deploy the updated firestore.rules (allowing limit <= 50 public queries on leaderboard collections) to your Firestore database.';
  }

  const { code, message } = extractErrorDetails(error);
  if (code === 'failed-precondition' || message.toLowerCase().includes('index')) {
    return 'Failed to load live leaderboard: Firestore query index is not ready yet.';
  }

  if (message) {
    return `Failed to load live leaderboard: ${message}`;
  }

  return 'Failed to load live leaderboard. Please try again later.';
}
