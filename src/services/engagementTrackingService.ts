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
  isFirestoreQuotaCooldownActive,
  isQuotaExceededError,
  markFirestoreQuotaExceeded,
} from './firebase';
import { isRunningInsideNativeAndroidApk } from './nativeAndroidBridge';

export type PlatformEventType = 'download' | 'share';

export type PlatformEventChannel =
  | 'apk_download'
  | 'apk_update'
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

function pushLocalFallbackEvent(evt: PlatformEngagementEvent): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(LOCAL_EVENT_QUEUE_KEY);
    const parsed = raw ? (JSON.parse(raw) as PlatformEngagementEvent[]) : [];
    const next = [evt, ...(Array.isArray(parsed) ? parsed : [])].slice(0, 120);
    localStorage.setItem(LOCAL_EVENT_QUEUE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

export function readLocalFallbackEvents(): PlatformEngagementEvent[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LOCAL_EVENT_QUEUE_KEY);
    const parsed = raw ? (JSON.parse(raw) as PlatformEngagementEvent[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function recordPlatformEvent(input: RecordPlatformEventInput): Promise<void> {
  const id = buildEventId();
  const isApk = isRunningInsideNativeAndroidApk();
  const uid = auth.currentUser?.uid || null;
  const safeUrl = sanitizeSafeUrl(input.url);
  const safeUa =
    typeof navigator !== 'undefined' && navigator.userAgent
      ? navigator.userAgent.slice(0, 200)
      : null;

  const payload: PlatformEngagementEvent = {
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

  pushLocalFallbackEvent(payload);

  if (isFirestoreQuotaCooldownActive()) return;

  try {
    await setDoc(doc(db, 'platformEvents', id), payload);
  } catch (err) {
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
    onUpdate(readLocalFallbackEvents());
    return () => {};
  }

  const q = query(
    collection(db, 'platformEvents'),
    orderBy('createdAt', 'desc'),
    limit(Math.max(10, Math.min(500, maxEvents)))
  );

  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs.map(
        (d) => ({ ...(d.data() as Omit<PlatformEngagementEvent, 'id'>), id: d.id }) as PlatformEngagementEvent
      );
      onUpdate(rows);
    },
    (err) => {
      if (isQuotaExceededError(err)) {
        markFirestoreQuotaExceeded('admin_platformEvents');
      }
      onError?.(err);
    }
  );
}

export async function fetchPlatformEngagementEvents(
  maxEvents: number = 300
): Promise<PlatformEngagementEvent[]> {
  if (isFirestoreQuotaCooldownActive()) {
    return readLocalFallbackEvents();
  }
  const snap = await getDocs(
    query(
      collection(db, 'platformEvents'),
      orderBy('createdAt', 'desc'),
      limit(Math.max(10, Math.min(500, maxEvents)))
    )
  );
  return snap.docs.map(
    (d) => ({ ...(d.data() as Omit<PlatformEngagementEvent, 'id'>), id: d.id }) as PlatformEngagementEvent
  );
}

export function formatPlatformEventChannelLabel(channel: PlatformEventChannel | string): string {
  switch (channel) {
    case 'apk_download':
      return 'APK Download';
    case 'apk_update':
      return 'APK Update';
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
      return String(channel);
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
      return String(targetType);
  }
}
