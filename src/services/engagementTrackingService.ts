import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  isFirestoreInternalAssertionError,
  isFirestoreQuotaCooldownActive,
  isQuotaExceededError,
  markFirestoreQuotaExceeded,
  recoverFromFirestoreInternalAssertion,
} from './firebase';
import { isRunningInsideNativeAndroidApk } from './nativeAndroidBridge';

export type PlatformEventType = 'download' | 'share';

export type PlatformEventChannel =
  | 'apk_download'
  | 'apk_update'
  | 'creator_app'
  | 'track_offline'
  | 'batch_offline'
  | 'copy_link'
  | 'short_link'
  | 'native_share'
  | 'whatsapp'
  | 'facebook'
  | 'x'
  | 'telegram'
  | 'reddit'
  | 'copy_caption'
  | 'embed'
  | 'promo_card_square'
  | 'promo_card_story';

export type PlatformEventTargetType =
  | 'app'
  | 'platform'
  | 'track'
  | 'artist'
  | 'playlist'
  | 'album'
  | 'charts';

export interface PlatformEngagementEvent {
  id: string;
  type: PlatformEventType;
  channel: PlatformEventChannel;
  targetType: PlatformEventTargetType;
  targetId?: string | null;
  targetTitle?: string | null;
  platform?: string | null;
  url?: string | null;
  userId?: string | null;
  isNativeApk?: boolean;
  userAgent?: string | null;
  createdAt: string;
}

export interface RecordPlatformEventInput {
  type: PlatformEventType;
  channel: PlatformEventChannel;
  targetType: PlatformEventTargetType;
  targetId?: string;
  targetTitle?: string;
  platform?: string;
  url?: string;
}

const VALID_CHANNELS = new Set<string>([
  'apk_download',
  'apk_update',
  'creator_app',
  'track_offline',
  'batch_offline',
  'copy_link',
  'short_link',
  'native_share',
  'whatsapp',
  'facebook',
  'x',
  'telegram',
  'reddit',
  'copy_caption',
  'embed',
  'promo_card_square',
  'promo_card_story',
]);

const VALID_TARGETS = new Set<string>([
  'app',
  'platform',
  'track',
  'artist',
  'playlist',
  'album',
  'charts',
]);

const LOCAL_EVENT_QUEUE_KEY = 'lowervibe_platform_events_local_v1';

function buildEventId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `evt_${Date.now()}_${rand}`;
}

function sanitizeSafeUrl(raw?: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed.slice(0, 500);
  }
  if (typeof window !== 'undefined' && trimmed.startsWith('/')) {
    return `${window.location.origin}${trimmed}`.slice(0, 500);
  }
  return null;
}

function normalizeTimestampToIso(raw: unknown): string | null {
  if (!raw) return null;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const ms = Date.parse(trimmed);
    return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const ms = raw > 1e12 ? raw : raw * 1000;
    return new Date(ms).toISOString();
  }
  if (typeof raw === 'object' && raw !== null) {
    const maybeTs = raw as { toDate?: () => Date; seconds?: number };
    if (typeof maybeTs.toDate === 'function') {
      try {
        const d = maybeTs.toDate();
        if (d instanceof Date && Number.isFinite(d.getTime())) return d.toISOString();
      } catch {
        return null;
      }
    }
    if (typeof maybeTs.seconds === 'number' && Number.isFinite(maybeTs.seconds)) {
      return new Date(maybeTs.seconds * 1000).toISOString();
    }
  }
  return null;
}

export function normalizePlatformEventDoc(
  docId: string,
  raw: Record<string, unknown> | undefined | null
): PlatformEngagementEvent | null {
  if (!raw || typeof raw !== 'object') return null;

  const rawType = typeof raw.type === 'string' ? raw.type.trim().toLowerCase() : '';
  const type: PlatformEventType | null =
    rawType === 'download' || rawType === 'share' ? rawType : null;
  if (!type) return null;

  const rawChannel = typeof raw.channel === 'string' ? raw.channel.trim() : '';
  if (!rawChannel) return null;
  const channel = (
    VALID_CHANNELS.has(rawChannel)
      ? rawChannel
      : type === 'download'
      ? 'apk_download'
      : 'native_share'
  ) as PlatformEventChannel;

  const rawTarget = typeof raw.targetType === 'string' ? raw.targetType.trim() : '';
  const targetType = (VALID_TARGETS.has(rawTarget) ? rawTarget : 'platform') as PlatformEventTargetType;

  const createdAt = normalizeTimestampToIso(raw.createdAt);
  if (!createdAt) return null;

  return {
    id: docId || (typeof raw.id === 'string' ? raw.id : buildEventId()),
    type,
    channel,
    targetType,
    targetId: typeof raw.targetId === 'string' ? raw.targetId.slice(0, 128) : null,
    targetTitle: typeof raw.targetTitle === 'string' ? raw.targetTitle.slice(0, 160) : null,
    platform:
      typeof raw.platform === 'string' && raw.platform.trim()
        ? raw.platform.trim().slice(0, 80)
        : raw.isNativeApk
        ? 'Android APK'
        : 'Web Browser',
    url: typeof raw.url === 'string' ? raw.url.slice(0, 500) : null,
    userId: typeof raw.userId === 'string' ? raw.userId : null,
    isNativeApk: Boolean(raw.isNativeApk),
    userAgent: typeof raw.userAgent === 'string' ? raw.userAgent.slice(0, 200) : null,
    createdAt,
  };
}

function detectClientPlatform(): string {
  if (typeof navigator === 'undefined') return 'unknown';
  if (isRunningInsideNativeAndroidApk()) return 'Android APK';
  const ua = (navigator.userAgent || '').toLowerCase();
  if (/android/.test(ua)) return 'Android Browser';
  if (/iphone|ipad|ipod/.test(ua)) return 'iOS Browser';
  if (/macintosh|mac os/.test(ua)) return 'macOS Browser';
  if (/windows/.test(ua)) return 'Windows Browser';
  if (/linux/.test(ua)) return 'Linux Browser';
  return 'Web Browser';
}

export function clearLegacyLocalFallbackEvents(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(LOCAL_EVENT_QUEUE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function readLocalFallbackEvents(): PlatformEngagementEvent[] {
  return [];
}

export async function recordPlatformEvent(input: RecordPlatformEventInput): Promise<void> {
  if (isFirestoreQuotaCooldownActive()) return;

  const id = buildEventId();
  const isApk = isRunningInsideNativeAndroidApk();
  const uid = auth.currentUser?.uid || null;
  const safeUrl = sanitizeSafeUrl(input.url);
  const safeUa =
    typeof navigator !== 'undefined' && navigator.userAgent
      ? navigator.userAgent.slice(0, 200)
      : null;

  const basePayload: PlatformEngagementEvent = {
    id,
    type: input.type,
    channel: input.channel,
    targetType: input.targetType,
    ...(input.targetId ? { targetId: input.targetId.slice(0, 128) } : {}),
    ...(input.targetTitle ? { targetTitle: input.targetTitle.slice(0, 160) } : {}),
    platform: (input.platform || detectClientPlatform()).slice(0, 80),
    ...(safeUrl ? { url: safeUrl } : {}),
    userId: uid,
    isNativeApk: isApk,
    ...(safeUa ? { userAgent: safeUa } : {}),
    createdAt: new Date().toISOString(),
  };

  try {
    await setDoc(doc(db, 'platformEvents', id), basePayload);
  } catch (err) {
    const code = String((err as { code?: string })?.code || '').toLowerCase();
    // If a signed-in user's token is stale/unauthenticated during a write, retry once anonymously
    if (uid && (code === 'permission-denied' || code === 'unauthenticated')) {
      try {
        const retryId = buildEventId();
        await setDoc(doc(db, 'platformEvents', retryId), {
          ...basePayload,
          id: retryId,
          userId: null,
        });
        return;
      } catch (retryErr) {
        if (isQuotaExceededError(retryErr)) {
          markFirestoreQuotaExceeded('platformEvents');
        } else {
          console.warn('Platform event record note:', retryErr);
        }
        return;
      }
    }
    if (isQuotaExceededError(err)) {
      markFirestoreQuotaExceeded('platformEvents');
    } else {
      console.warn('Platform event record note:', err);
    }
  }
}

export function subscribePlatformEngagementEvents(
  maxEvents: number,
  onUpdate: (events: PlatformEngagementEvent[]) => void,
  onError?: (err: unknown) => void
): () => void {
  if (isFirestoreQuotaCooldownActive()) {
    onError?.(new Error('Firestore daily quota cooldown is active. Please retry shortly.'));
    return () => {};
  }

  const clampedLimit = Math.max(10, Math.min(500, maxEvents));
  const primaryQuery = query(
    collection(db, 'platformEvents'),
    orderBy('createdAt', 'desc'),
    limit(clampedLimit)
  );
  const fallbackQuery = query(collection(db, 'platformEvents'), limit(clampedLimit));

  let cancelled = false;
  let fellBack = false;
  let activeUnsub: () => void = () => {};
  let fallbackTimer: number | null = null;

  const attach = (q: typeof primaryQuery, isFallback: boolean) => {
    if (cancelled) return;
    activeUnsub = onSnapshot(
      q,
      (snap) => {
        if (cancelled) return;
        const rows: PlatformEngagementEvent[] = [];
        for (const d of snap.docs) {
          const normalized = normalizePlatformEventDoc(d.id, d.data() as Record<string, unknown>);
          if (normalized) rows.push(normalized);
        }
        rows.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
        onUpdate(rows);
      },
      (err) => {
        if (cancelled) return;
        if (isFirestoreInternalAssertionError(err)) {
          recoverFromFirestoreInternalAssertion();
          return;
        }
        const code = String((err as { code?: string })?.code || '').toLowerCase();
        if (!isFallback && !fellBack && code === 'failed-precondition') {
          fellBack = true;
          const prevUnsub = activeUnsub;
          activeUnsub = () => {};
          fallbackTimer = window.setTimeout(() => {
            fallbackTimer = null;
            try {
              prevUnsub();
            } catch {}
            if (!cancelled) {
              attach(fallbackQuery, true);
            }
          }, 0);
          return;
        }
        if (isQuotaExceededError(err)) {
          markFirestoreQuotaExceeded('admin_platformEvents');
        }
        onError?.(err);
      }
    );
  };

  attach(primaryQuery, false);

  return () => {
    cancelled = true;
    if (fallbackTimer !== null) {
      window.clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    try {
      activeUnsub();
    } catch {}
  };
}

export async function fetchPlatformEngagementEvents(
  maxEvents: number = 300
): Promise<PlatformEngagementEvent[]> {
  if (isFirestoreQuotaCooldownActive()) {
    throw new Error('Firestore daily quota cooldown is active. Please retry later.');
  }
  const clampedLimit = Math.max(10, Math.min(500, maxEvents));
  let snap;
  try {
    snap = await getDocs(
      query(
        collection(db, 'platformEvents'),
        orderBy('createdAt', 'desc'),
        limit(clampedLimit)
      )
    );
  } catch (err) {
    const code = String((err as { code?: string })?.code || '').toLowerCase();
    if (code === 'failed-precondition') {
      snap = await getDocs(query(collection(db, 'platformEvents'), limit(clampedLimit)));
    } else {
      throw err;
    }
  }
  const rows: PlatformEngagementEvent[] = [];
  for (const d of snap.docs) {
    const normalized = normalizePlatformEventDoc(d.id, d.data() as Record<string, unknown>);
    if (normalized) rows.push(normalized);
  }
  rows.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return rows;
}

export function formatPlatformEventChannelLabel(channel: PlatformEventChannel | string): string {
  switch (channel) {
    case 'apk_download':
      return 'APK Download';
    case 'apk_update':
      return 'APK Update';
    case 'creator_app':
      return 'Creator App Install';
    case 'track_offline':
      return 'Offline Song Save';
    case 'batch_offline':
      return 'Offline Batch Save';
    case 'copy_link':
      return 'Copy Official Link';
    case 'short_link':
      return 'Copy Short Link';
    case 'native_share':
      return 'Device Share Sheet';
    case 'whatsapp':
      return 'WhatsApp';
    case 'facebook':
      return 'Facebook';
    case 'x':
      return 'X (Twitter)';
    case 'telegram':
      return 'Telegram';
    case 'reddit':
      return 'Reddit';
    case 'copy_caption':
      return 'Promo Caption';
    case 'embed':
      return 'HTML Embed';
    case 'promo_card_square':
      return 'Promo Card (1:1)';
    case 'promo_card_story':
      return 'Story Card (9:16)';
    default:
      return String(channel || 'Other');
  }
}

export function formatPlatformEventTargetLabel(targetType: PlatformEventTargetType | string): string {
  switch (targetType) {
    case 'app':
      return 'Android App (APK)';
    case 'platform':
      return 'LOWERVIBE Platform';
    case 'track':
      return 'Song';
    case 'artist':
      return 'Artist Profile';
    case 'playlist':
      return 'Playlist';
    case 'album':
      return 'Album / EP';
    case 'charts':
      return 'Charts & Promo';
    default:
      return String(targetType || 'Platform');
  }
}
