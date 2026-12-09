import {
  deleteToken,
  getMessaging,
  getToken,
  isSupported,
  MessagePayload,
  Messaging,
  onMessage,
} from 'firebase/messaging';
import { deleteDoc, doc, setDoc } from 'firebase/firestore';
import { app, auth, db } from './firebase';
import { UserSettings } from '../types';

export type FcmRegistrationStatus =
  | 'idle'
  | 'registering'
  | 'registered'
  | 'missing_vapid'
  | 'denied'
  | 'unsupported'
  | 'error';

const FCM_TOKEN_ID_STORAGE_KEY = 'lowervibe_fcm_token_id_v1';
const FCM_TOKEN_VAL_STORAGE_KEY = 'lowervibe_fcm_token_val_v1';
const WEB_PUSH_ENDPOINT_KEY = 'lowervibe_web_push_endpoint_v1';

let cachedMessaging: Messaging | null = null;
let cachedServerVapidKey: string | null = null;

export function isWebPushSupported(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  return (
    typeof Notification !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window
  );
}

export function getConfiguredVapidKey(): string {
  try {
    return String(import.meta.env.VITE_FIREBASE_VAPID_KEY || '').trim();
  } catch {
    return '';
  }
}

export function hasConfiguredVapidKey(): boolean {
  return isWebPushSupported() || getConfiguredVapidKey().length >= 20;
}

function detectPushPlatform(): 'web' | 'pwa-main' | 'pwa-creator' {
  if (typeof window === 'undefined') return 'web';
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  if (!isStandalone) return 'web';
  return window.location.search.includes('standalone=artist') ? 'pwa-creator' : 'pwa-main';
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function fetchServerVapidPublicKey(): Promise<string> {
  if (cachedServerVapidKey) return cachedServerVapidKey;
  try {
    const res = await fetch('/api/push/vapid-public-key', { cache: 'no-store' });
    if (!res.ok) return '';
    const json = (await res.json()) as { ok?: boolean; publicKey?: string };
    if (json.ok && typeof json.publicKey === 'string' && json.publicKey.length >= 20) {
      cachedServerVapidKey = json.publicKey.trim();
      return cachedServerVapidKey;
    }
  } catch {}
  return '';
}

async function computeSafeTokenDocId(rawToken: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const encoded = new TextEncoder().encode(rawToken);
      const digest = await crypto.subtle.digest('SHA-256', encoded);
      const hex = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
        .slice(0, 36);
      return `fcm_${hex}`;
    }
  } catch {}
  let hash = 2166136261;
  for (let i = 0; i < rawToken.length; i++) {
    hash ^= rawToken.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const suffix = (hash >>> 0).toString(36);
  const tail = rawToken.replace(/[^a-zA-Z0-9_-]/g, '').slice(-16);
  return `fcm_${suffix}_${tail}`.slice(0, 64);
}

async function resolveMessagingInstance(): Promise<Messaging | null> {
  if (typeof window === 'undefined') return null;
  const supported = await isSupported().catch(() => false);
  if (!supported) return null;
  if (!cachedMessaging) {
    cachedMessaging = getMessaging(app);
  }
  return cachedMessaging;
}

async function getActiveServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    let reg = await navigator.serviceWorker.getRegistration('/');
    if (!reg) {
      reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    }
    const readyReg = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<ServiceWorkerRegistration | null>((resolve) =>
        setTimeout(() => resolve(reg || null), 2500)
      ),
    ]);
    return readyReg || reg || null;
  } catch {
    return null;
  }
}

async function registerPeriodicCadenceSync(swReg: ServiceWorkerRegistration): Promise<void> {
  try {
    const periodicSync = (swReg as unknown as {
      periodicSync?: { register: (tag: string, options: { minInterval: number }) => Promise<void> };
    }).periodicSync;
    if (!periodicSync) return;
    const permStatus = await navigator.permissions
      ?.query({ name: 'periodic-background-sync' as PermissionName })
      .catch(() => null);
    if (!permStatus || permStatus.state === 'granted') {
      await periodicSync.register('lowervibe-daily-cadence', {
        minInterval: 4 * 60 * 60 * 1000,
      });
    }
  } catch {}
}

async function getOptionalAuthHeaders(): Promise<Record<string, string>> {
  try {
    const token = await auth.currentUser?.getIdToken();
    if (token) return { Authorization: `Bearer ${token}` };
  } catch {}
  return {};
}

export interface RegisterFcmInput {
  userId?: string;
  followingArtistIds: string[];
  notifications: UserSettings['notifications'];
  language?: 'en' | 'ny';
  requestPermission?: boolean;
}

export interface RegisterFcmResult {
  ok: boolean;
  status: FcmRegistrationStatus;
  tokenId?: string;
  error?: string;
}

export async function registerFcmPushToken(input: RegisterFcmInput): Promise<RegisterFcmResult> {
  if (!isWebPushSupported()) {
    return { ok: false, status: 'unsupported', error: 'Background push notifications are not supported in this browser.' };
  }

  if (Notification.permission === 'denied') {
    return { ok: false, status: 'denied', error: 'Notifications are blocked in browser settings.' };
  }

  if (Notification.permission === 'default') {
    if (!input.requestPermission) {
      return { ok: false, status: 'idle' };
    }
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        return {
          ok: false,
          status: perm === 'denied' ? 'denied' : 'idle',
          error: perm === 'denied' ? 'Notifications were blocked by the browser.' : undefined,
        };
      }
    } catch {
      return { ok: false, status: 'error', error: 'Could not request notification permission.' };
    }
  }

  const swReg = await getActiveServiceWorkerRegistration();
  if (!swReg) {
    return { ok: false, status: 'error', error: 'Service worker is not ready for background notifications.' };
  }

  void registerPeriodicCadenceSync(swReg);

  const cleanFollowing = Array.from(
    new Set((input.followingArtistIds || []).filter((id) => typeof id === 'string' && id.trim()))
  ).slice(0, 500);
  const resolvedUserId = input.userId || auth.currentUser?.uid || 'guest';
  let webPushRegistered = false;
  let webPushSubId: string | undefined;

  // 1. Standard Server Web Push Registration (works even when app & Chrome are completely closed)
  try {
    const serverPublicKey = await fetchServerVapidPublicKey();
    if (serverPublicKey && swReg.pushManager) {
      let subscription = await swReg.pushManager.getSubscription();
      if (!subscription) {
        subscription = await swReg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(serverPublicKey) as BufferSource,
        });
      }

      if (subscription) {
        const subJson = subscription.toJSON();
        const authHeaders = await getOptionalAuthHeaders();
        const res = await fetch('/api/push/subscribe', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...authHeaders,
          },
          body: JSON.stringify({
            subscription: subJson,
            userId: resolvedUserId,
            language: input.language === 'ny' ? 'ny' : 'en',
            timezoneOffsetMinutes: new Date().getTimezoneOffset(),
            platform: detectPushPlatform(),
            followingArtistIds: cleanFollowing,
            notifications: input.notifications,
          }),
        });
        const json = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          subscriptionId?: string;
        };
        if (res.ok && json.ok) {
          webPushRegistered = true;
          webPushSubId = json.subscriptionId;
          try {
            localStorage.setItem(WEB_PUSH_ENDPOINT_KEY, subscription.endpoint);
          } catch {}
        }
      }
    }
  } catch (err) {
    console.warn('[LOWERVIBE] Web Push registration note:', err);
  }

  // 2. Optional Firebase Cloud Messaging token registration (when VITE_FIREBASE_VAPID_KEY is set)
  const firebaseVapidKey = getConfiguredVapidKey();
  if (firebaseVapidKey && input.userId && auth.currentUser?.uid === input.userId) {
    try {
      const messaging = await resolveMessagingInstance();
      if (messaging) {
        const token = await getToken(messaging, {
          vapidKey: firebaseVapidKey,
          serviceWorkerRegistration: swReg,
        });
        if (token) {
          const tokenId = await computeSafeTokenDocId(token);
          await setDoc(
            doc(db, 'fcmTokens', tokenId),
            {
              id: tokenId,
              userId: input.userId,
              token,
              platform: detectPushPlatform(),
              enabled: true,
              followingArtistIds: cleanFollowing,
              newReleasesPush: input.notifications.newReleasesPush !== false,
              payoutUpdatesPush: input.notifications.payoutUpdatesPush !== false,
              productNewsPush: input.notifications.productNewsPush !== false,
              likesFollowsPush: Boolean(input.notifications.likesFollowsPush),
              playlistUpdatesPush: input.notifications.playlistUpdatesPush !== false,
              userAgent: typeof navigator !== 'undefined' ? String(navigator.userAgent || '').slice(0, 190) : '',
              updatedAt: new Date().toISOString(),
            },
            { merge: true }
          );
          try {
            localStorage.setItem(FCM_TOKEN_ID_STORAGE_KEY, tokenId);
            localStorage.setItem(FCM_TOKEN_VAL_STORAGE_KEY, token);
          } catch {}
          return { ok: true, status: 'registered', tokenId };
        }
      }
    } catch {}
  }

  if (webPushRegistered) {
    return { ok: true, status: 'registered', tokenId: webPushSubId };
  }

  return {
    ok: false,
    status: 'error',
    error: 'Could not activate background push reminders on this browser.',
  };
}

export async function syncRegisteredFcmTokenMetadata(input: {
  userId?: string;
  followingArtistIds: string[];
  notifications: UserSettings['notifications'];
  language?: 'en' | 'ny';
}): Promise<void> {
  const cleanFollowing = Array.from(
    new Set((input.followingArtistIds || []).filter((id) => typeof id === 'string' && id.trim()))
  ).slice(0, 500);

  try {
    const savedEndpoint = localStorage.getItem(WEB_PUSH_ENDPOINT_KEY);
    if (savedEndpoint) {
      const authHeaders = await getOptionalAuthHeaders();
      void fetch('/api/push/sync-preferences', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          endpoint: savedEndpoint,
          language: input.language === 'ny' ? 'ny' : 'en',
          timezoneOffsetMinutes: new Date().getTimezoneOffset(),
          followingArtistIds: cleanFollowing,
          notifications: input.notifications,
        }),
      }).catch(() => {});
    }
  } catch {}

  try {
    const tokenId = localStorage.getItem(FCM_TOKEN_ID_STORAGE_KEY);
    const token = localStorage.getItem(FCM_TOKEN_VAL_STORAGE_KEY);
    if (!tokenId || !token || !input.userId) return;

    await setDoc(
      doc(db, 'fcmTokens', tokenId),
      {
        id: tokenId,
        userId: input.userId,
        token,
        platform: detectPushPlatform(),
        enabled: true,
        followingArtistIds: cleanFollowing,
        newReleasesPush: input.notifications.newReleasesPush !== false,
        payoutUpdatesPush: input.notifications.payoutUpdatesPush !== false,
        productNewsPush: input.notifications.productNewsPush !== false,
        likesFollowsPush: Boolean(input.notifications.likesFollowsPush),
        playlistUpdatesPush: input.notifications.playlistUpdatesPush !== false,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  } catch {}
}

export async function unregisterFcmPushToken(userId?: string): Promise<void> {
  try {
    const savedEndpoint = localStorage.getItem(WEB_PUSH_ENDPOINT_KEY);
    if (savedEndpoint) {
      await fetch('/api/push/unsubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: savedEndpoint }),
      }).catch(() => {});
      localStorage.removeItem(WEB_PUSH_ENDPOINT_KEY);
    }

    const swReg = await getActiveServiceWorkerRegistration();
    const existingSub = await swReg?.pushManager?.getSubscription().catch(() => null);
    if (existingSub) {
      await existingSub.unsubscribe().catch(() => {});
    }

    const tokenId = localStorage.getItem(FCM_TOKEN_ID_STORAGE_KEY);
    if (tokenId && userId) {
      await deleteDoc(doc(db, 'fcmTokens', tokenId)).catch(() => {});
    }
    const messaging = await resolveMessagingInstance();
    if (messaging) {
      await deleteToken(messaging).catch(() => {});
    }
    localStorage.removeItem(FCM_TOKEN_ID_STORAGE_KEY);
    localStorage.removeItem(FCM_TOKEN_VAL_STORAGE_KEY);
  } catch {}
}

export async function subscribeForegroundFcmMessages(
  callback: (payload: MessagePayload) => void
): Promise<() => void> {
  const messaging = await resolveMessagingInstance();
  if (!messaging) return () => {};
  return onMessage(messaging, callback);
}
