import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  GoogleAuthProvider,
  getAuth,
  indexedDBLocalPersistence,
  setPersistence,
} from 'firebase/auth';
import {
  disableNetwork,
  doc,
  enableNetwork,
  Firestore,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

export const app = initializeApp(firebaseConfig);
export const FIREBASE_PUBLIC_CONFIG = {
  projectId: firebaseConfig.projectId,
  apiKey: firebaseConfig.apiKey,
  databaseId: firebaseConfig.firestoreDatabaseId || '(default)',
} as const;

function createFirestoreInstance(): Firestore {
  const databaseId = firebaseConfig.firestoreDatabaseId;
  try {
    return initializeFirestore(
      app,
      {
        experimentalAutoDetectLongPolling: true,
        experimentalLongPollingOptions: { timeoutSeconds: 30 },
        ignoreUndefinedProperties: true,
        localCache: memoryLocalCache(),
      },
      databaseId
    );
  } catch {
    return getFirestore(app, databaseId);
  }
}

/**
 * CRITICAL: The database will fail if firestoreDatabaseId is omitted.
 */
export const db = createFirestoreInstance();
export const auth = getAuth(app);
if (typeof window !== 'undefined') {
  setPersistence(auth, indexedDBLocalPersistence).catch(() => {
    setPersistence(auth, browserLocalPersistence).catch(() => {});
  });
}
export const storage = getStorage(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({
  prompt: 'select_account',
});
export const adminGoogleAuthProvider = new GoogleAuthProvider();
adminGoogleAuthProvider.setCustomParameters({
  prompt: 'select_account',
  login_hint: 'odulamw@gmail.com',
});

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function formatFirebaseError(error: unknown, actionLabel?: string): string {
  const code = (error as { code?: string })?.code || '';
  const rawMessage = error instanceof Error ? error.message : String(error || '');
  const prefix = actionLabel ? `${actionLabel}: ` : '';

  // Extract inner error if wrapped by handleFirestoreError JSON string
  let cleanMessage = rawMessage;
  if (rawMessage.startsWith('{') && rawMessage.includes('"error"')) {
    try {
      const parsed = JSON.parse(rawMessage) as { error?: string };
      if (parsed?.error) cleanMessage = parsed.error;
    } catch {}
  }

  switch (code) {
    case 'permission-denied':
      return `${prefix}Permission denied (permission-denied). Only the verified owner can modify this data.`;
    case 'unauthenticated':
      return `${prefix}Authentication required (unauthenticated). Please sign in again.`;
    case 'not-found':
      return `${prefix}The requested record was not found (not-found).`;
    case 'already-exists':
      return `${prefix}A record with this identifier already exists (already-exists).`;
    case 'failed-precondition':
      return `${prefix}Operation rejected by database precondition (failed-precondition): ${cleanMessage}`;
    case 'unavailable':
      return `${prefix}Database temporarily unavailable (unavailable). Check your internet connection and try again.`;
    case 'deadline-exceeded':
      return `${prefix}Request timed out (deadline-exceeded). Please try again.`;
    case 'resource-exhausted':
      return `${prefix}Firebase quota exceeded (resource-exhausted): ${cleanMessage}`;
    case 'invalid-argument':
      return `${prefix}Invalid data submitted (invalid-argument): ${cleanMessage}`;
    default:
      if (cleanMessage) {
        return code ? `${prefix}${cleanMessage} (${code})` : `${prefix}${cleanMessage}`;
      }
      return `${prefix}Unexpected database error occurred.`;
  }
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isFirestoreInternalAssertionError(error: unknown): boolean {
  const message = (error instanceof Error ? error.message : String(error || '')).toLowerCase();
  return (
    message.includes('internal assertion failed') &&
    (message.includes('firestore') || message.includes('b815') || message.includes('ca9'))
  );
}

const FS_ASSERTION_RELOAD_KEY = 'lv_fs_assertion_reload_ts_v1';
let fsAssertionReloadScheduled = false;

export function recoverFromFirestoreInternalAssertion(): boolean {
  if (typeof window === 'undefined' || fsAssertionReloadScheduled) return false;
  try {
    const lastTs = Number(window.sessionStorage.getItem(FS_ASSERTION_RELOAD_KEY) || '0');
    const now = Date.now();
    // Allow at most one automatic recovery reload per 60 seconds so it can never loop
    if (!Number.isFinite(lastTs) || now - lastTs > 60_000) {
      fsAssertionReloadScheduled = true;
      window.sessionStorage.setItem(FS_ASSERTION_RELOAD_KEY, String(now));
      window.setTimeout(() => {
        window.location.reload();
      }, 150);
      return true;
    }
  } catch {}
  return false;
}

export function isQuotaExceededError(error: unknown): boolean {
  const code = String((error as { code?: string })?.code || '').toLowerCase();
  const message = (error instanceof Error ? error.message : String(error || '')).toLowerCase();
  return (
    code === 'resource-exhausted' ||
    code.includes('resource-exhausted') ||
    message.includes('resource-exhausted') ||
    message.includes('quota exceeded') ||
    message.includes('quota limit exceeded')
  );
}

const QUOTA_COOLDOWN_KEY = 'lv_fs_quota_cooldown_until_v1';
const QUOTA_COOLDOWN_MS = 10 * 60 * 1000;
let memoryQuotaCooldownUntil = 0;
let quotaNoticeLogged = false;

export function isFirestoreQuotaCooldownActive(): boolean {
  const now = Date.now();
  if (memoryQuotaCooldownUntil > now) return true;
  if (typeof window !== 'undefined') {
    try {
      const raw = window.sessionStorage.getItem(QUOTA_COOLDOWN_KEY);
      if (raw) {
        const until = Number(raw);
        if (Number.isFinite(until) && until > now) {
          memoryQuotaCooldownUntil = until;
          return true;
        }
      }
    } catch {}
  }
  return false;
}

export function markFirestoreQuotaExceeded(source?: string): void {
  const until = Date.now() + QUOTA_COOLDOWN_MS;
  memoryQuotaCooldownUntil = until;
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(QUOTA_COOLDOWN_KEY, String(until));
    } catch {}
  }
  if (!quotaNoticeLogged) {
    quotaNoticeLogged = true;
    console.warn(
      `Firestore daily free-tier read quota reached${source ? ` (${source})` : ''}. Falling back to cached local data cleanly.`
    );
  }
}

export function resetFirestoreQuotaCooldown(): void {
  memoryQuotaCooldownUntil = 0;
  quotaNoticeLogged = false;
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.removeItem(QUOTA_COOLDOWN_KEY);
    } catch {}
  }
}

let networkManuallyDisabled = false;
let enableNetworkInFlight: Promise<void> | null = null;

/**
 * Syncs Firestore network transport with browser connectivity without poking
 * an already-online Watch stream (which can trigger ca9/b815 target races).
 */
export function ensureFirestoreNetworkOnline(): void {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  if (!networkManuallyDisabled || enableNetworkInFlight) return;
  enableNetworkInFlight = enableNetwork(db)
    .then(() => {
      networkManuallyDisabled = false;
    })
    .catch(() => {})
    .finally(() => {
      enableNetworkInFlight = null;
    });
}

export async function waitForFirestoreNetworkOnline(timeoutMs = 2500): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  if (!networkManuallyDisabled && !enableNetworkInFlight) return true;
  try {
    ensureFirestoreNetworkOnline();
    if (!enableNetworkInFlight) return true;
    await Promise.race([
      enableNetworkInFlight,
      new Promise<void>((resolve) => window.setTimeout(resolve, timeoutMs)),
    ]);
    return !networkManuallyDisabled;
  } catch {
    return false;
  }
}

let offlineDisableTimer: number | null = null;

if (typeof window !== 'undefined') {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    networkManuallyDisabled = true;
    disableNetwork(db).catch(() => {});
  }
  window.addEventListener('offline', () => {
    if (offlineDisableTimer !== null) {
      window.clearTimeout(offlineDisableTimer);
    }
    // Debounce brief connectivity flickers so Firestore Watch streams aren't torn down prematurely
    offlineDisableTimer = window.setTimeout(() => {
      offlineDisableTimer = null;
      if (typeof navigator !== 'undefined' && navigator.onLine === false && !networkManuallyDisabled) {
        networkManuallyDisabled = true;
        disableNetwork(db).catch(() => {});
      }
    }, 3000);
  });
  window.addEventListener('online', () => {
    if (offlineDisableTimer !== null) {
      window.clearTimeout(offlineDisableTimer);
      offlineDisableTimer = null;
    }
    ensureFirestoreNetworkOnline();
  });
}

let connectionCheckInFlight: Promise<boolean> | null = null;

/**
 * Validates connection to the provisioned Firestore database on boot
 */
export async function testFirestoreConnection(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  if (isFirestoreQuotaCooldownActive()) {
    return true;
  }
  if (connectionCheckInFlight) {
    return connectionCheckInFlight;
  }

  connectionCheckInFlight = (async () => {
    let timeoutId: number | undefined;
    try {
      const networkReady = await waitForFirestoreNetworkOnline(2500);
      if (!networkReady) return false;

      const probePromise = getDocFromServer(doc(db, 'test', 'connection')).then(
        () => true,
        (error) => {
          const msg = error instanceof Error ? error.message.toLowerCase() : '';
          const code = ((error as { code?: string })?.code || '').toLowerCase();
          if (
            msg.includes('the client is offline') ||
            msg.includes('could not reach cloud firestore backend') ||
            msg.includes("backend didn't respond") ||
            code === 'unavailable'
          ) {
            return false;
          }
          // Expected permission denial on /test/connection still proves the server is reachable
          return true;
        }
      );

      const timeoutPromise = new Promise<boolean>((resolve) => {
        timeoutId = window.setTimeout(() => resolve(false), 8000);
      });

      return await Promise.race([probePromise, timeoutPromise]);
    } finally {
      if (timeoutId !== undefined) {
        window.clearTimeout(timeoutId);
      }
      connectionCheckInFlight = null;
    }
  })();

  return connectionCheckInFlight;
}
