/**
 * Native Android APK Bridge for LOWERVIBE V.2
 * Connects the web player to Android's native MediaPlaybackService (MediaSessionCompat + ForegroundService)
 * and MediaStore device audio scanner when running inside the compiled LOWERVIBE Android APK.
 */

export interface NativeLockLyricLine {
  t: number; // start time in milliseconds
  l: string; // lyric text
}

export interface NativeScannedAudioItem {
  id: string;
  title: string;
  artistName: string;
  durationSeconds: number;
  mimeType?: string;
  sizeBytes?: number;
  fileName?: string;
  playbackUrl: string;
}

export interface NativeUpdateProgress {
  stage:
    | 'idle'
    | 'downloading'
    | 'verifying'
    | 'permission_needed'
    | 'signature_conflict'
    | 'installing'
    | 'error';
  percent: number;
  message: string;
}

export interface LowervibeAndroidNativeInterface {
  syncTrackState?: (payloadJson: string) => void;
  updateLockScreenLyrics?: (title: string, artist: string, lyricLine: string) => void;
  keepStickyNotification?: (payloadJson: string) => void;
  setPlayingState?: (playing: boolean, positionMs: number) => void;
  playNativeTrack?: (payloadJson: string) => void;
  pauseNativeTrack?: () => void;
  resumeNativeTrack?: () => void;
  seekNativeTrack?: (positionMs: number) => void;
  requestAndScanDeviceAudio?: () => void;
  requestNotificationPermission?: () => void;
  hasNotificationPermission?: () => boolean;
  showNativeNotification?: (payloadJson: string) => void;
  syncNativeNotifConfig?: (configJson: string) => void;
  triggerNativeNotifSyncNow?: () => void;
  getAppVersion?: () => string;
  getVersionCode?: () => number;
  startInAppApkUpdate?: (manifestUrl: string, directApkUrl: string) => void;
  cancelInAppApkUpdate?: () => void;
  getInAppUpdateState?: () => string;
  cancelUpdateNotification?: () => void;
  startNativeGoogleLogin?: (originUrl: string, nonce: string, isAdminHint: boolean) => void;
  consumePendingGoogleAuthResult?: () => string;
  requestAllStartupPermissions?: () => void;
  requestLocationPermission?: () => void;
  requestMediaUploadPermissions?: (kind?: string) => void;
  getLastKnownLocation?: () => string;
  requestDeviceLocation?: () => void;
  getPermissionStatus?: () => string;
  requestLockScreenPermissions?: () => void;
  requestOverlayPermission?: () => void;
  requestFullScreenIntentPermission?: () => void;
  openPermissionsSettings?: () => void;
  openSystemAppInfo?: () => void;
  isCreatorApp?: () => boolean;
  recordPlaybackActivity?: () => void;
  scheduleOfflineReminder?: (delayHours: number) => void;
  cancelOfflineReminder?: () => void;
  getOfflineReminderConfig?: () => string;
}

declare global {
  interface Window {
    LowervibeAndroid?: LowervibeAndroidNativeInterface;
    __lvOnNativeMediaCommand?: (command: string, extra?: string) => void;
    __lvOnNativeAudioScanResult?: (itemsJson: string) => void;
    __lvOnNativeAudioScanDenied?: (reason?: string) => void;
    __lvOnNativeUpdateState?: (payloadJson: string) => void;
    __lvOnNativeGoogleAuthResult?: (payloadJson: string) => void;
    __lvOnNativeNetworkOnline?: () => void;
    __lvOnNativeLocation?: (payloadJson: string) => void;
    __lvOnNativePermissionsChanged?: (payloadJson: string) => void;
  }
}

export function isRunningInsideNativeAndroidApk(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.LowervibeAndroid);
}

export function getInstalledNativeAppVersionName(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const v = window.LowervibeAndroid?.getAppVersion?.();
    return typeof v === 'string' && v.trim() ? v.trim() : null;
  } catch {
    return null;
  }
}

export function getInstalledNativeAppVersionCode(): number | null {
  if (typeof window === 'undefined' || !window.LowervibeAndroid) return null;
  try {
    const code = window.LowervibeAndroid.getVersionCode?.();
    if (typeof code === 'number' && Number.isFinite(code) && code > 0) {
      return code;
    }
    // Earlier v2.0.0 APK builds exposed getAppVersion() without getVersionCode()
    const versionStr = window.LowervibeAndroid.getAppVersion?.();
    if (versionStr && versionStr.startsWith('2.0')) return 2;
    return 1;
  } catch {
    return 2;
  }
}

export function hasNativeInAppApkUpdater(): boolean {
  if (typeof window === 'undefined') return false;
  return typeof window.LowervibeAndroid?.startInAppApkUpdate === 'function';
}

export function startNativeInAppApkUpdate(manifestUrl: string, directApkUrl: string): boolean {
  if (typeof window === 'undefined') return false;
  const fn = window.LowervibeAndroid?.startInAppApkUpdate;
  if (typeof fn !== 'function') return false;
  try {
    fn.call(window.LowervibeAndroid, manifestUrl, directApkUrl);
    return true;
  } catch {
    return false;
  }
}

export function cancelNativeInAppApkUpdate(): void {
  if (typeof window === 'undefined') return;
  try {
    window.LowervibeAndroid?.cancelInAppApkUpdate?.();
  } catch {}
}

export function cancelNativeUpdateNotification(): void {
  if (typeof window === 'undefined') return;
  try {
    window.LowervibeAndroid?.cancelUpdateNotification?.();
  } catch {}
}

export function readNativeInAppUpdateState(): NativeUpdateProgress | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.LowervibeAndroid?.getInAppUpdateState?.();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<NativeUpdateProgress>;
    return {
      stage: parsed.stage || 'idle',
      percent: Number.isFinite(parsed.percent) ? Number(parsed.percent) : 0,
      message: String(parsed.message || ''),
    };
  } catch {
    return null;
  }
}

export function subscribeNativeUpdateState(
  handler: (state: NativeUpdateProgress) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const prev = window.__lvOnNativeUpdateState;
  window.__lvOnNativeUpdateState = (payloadJson: string) => {
    try {
      const parsed = JSON.parse(payloadJson) as Partial<NativeUpdateProgress>;
      handler({
        stage: parsed.stage || 'idle',
        percent: Number.isFinite(parsed.percent) ? Number(parsed.percent) : 0,
        message: String(parsed.message || ''),
      });
    } catch {}
    prev?.(payloadJson);
  };
  return () => {
    window.__lvOnNativeUpdateState = prev;
  };
}

export function requestNativeAndroidNotificationPermission(): void {
  if (typeof window === 'undefined') return;
  try {
    if (typeof window.LowervibeAndroid?.requestAllStartupPermissions === 'function') {
      window.LowervibeAndroid.requestAllStartupPermissions();
      return;
    }
    window.LowervibeAndroid?.requestNotificationPermission?.();
  } catch {}
}

export function hasNativeAndroidNotificationPermission(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(window.LowervibeAndroid?.hasNotificationPermission?.());
  } catch {
    return false;
  }
}

export function showNativeAndroidSystemNotification(payload: {
  id: string;
  title: string;
  body: string;
  route?: string;
  imageUrl?: string;
  type?: string;
  actionLabel?: string;
}): boolean {
  if (typeof window === 'undefined') return false;
  const fn = window.LowervibeAndroid?.showNativeNotification;
  if (typeof fn !== 'function') return false;
  try {
    fn.call(window.LowervibeAndroid, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function syncNativeAndroidNotifConfig(config: {
  projectId: string;
  apiKey: string;
  databaseId: string;
  userId?: string;
  userEmail?: string;
  idToken?: string;
  refreshToken?: string;
  isSignedIn?: boolean;
  productNewsPush?: boolean;
  newReleasesPush?: boolean;
  payoutUpdatesPush?: boolean;
  lastSeenMs?: number;
  enabled?: boolean;
}): boolean {
  if (typeof window === 'undefined') return false;
  const fn = window.LowervibeAndroid?.syncNativeNotifConfig;
  if (typeof fn !== 'function') return false;
  try {
    fn.call(window.LowervibeAndroid, JSON.stringify(config));
    return true;
  } catch {
    return false;
  }
}

export function triggerNativeAndroidNotifSyncNow(): boolean {
  if (typeof window === 'undefined') return false;
  const fn = window.LowervibeAndroid?.triggerNativeNotifSyncNow;
  if (typeof fn !== 'function') return false;
  try {
    fn.call(window.LowervibeAndroid);
    return true;
  } catch {
    return false;
  }
}

export function subscribeNativeAndroidNetworkOnline(handler: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const prev = window.__lvOnNativeNetworkOnline;
  window.__lvOnNativeNetworkOnline = () => {
    handler();
    prev?.();
  };
  return () => {
    window.__lvOnNativeNetworkOnline = prev;
  };
}

export function syncNativeAndroidTrackState(payload: {
  trackId: string;
  title: string;
  artist: string;
  album: string;
  artworkUrl?: string;
  audioUrl?: string;
  isPlaying: boolean;
  isClosed?: boolean;
  isLiked?: boolean;
  repeatMode?: 'off' | 'all' | 'one';
  positionMs: number;
  durationMs: number;
  lyricLine?: string;
  lyricsLines?: NativeLockLyricLine[];
  queueItems?: {
    id: string;
    title: string;
    artist: string;
    artworkUrl?: string;
    audioUrl?: string;
    durationMs?: number;
  }[];
  playlistsSummary?: {
    id: string;
    name: string;
    trackCount: number;
    trackIds: string[];
  }[];
}): void {
  if (typeof window === 'undefined') return;
  try {
    window.LowervibeAndroid?.syncTrackState?.(JSON.stringify(payload));
  } catch {}
}

export function sendNativeAndroidLockScreenLyrics(
  title: string,
  artist: string,
  lyricLine: string
): void {
  if (typeof window === 'undefined') return;
  try {
    window.LowervibeAndroid?.updateLockScreenLyrics?.(title, artist, lyricLine);
  } catch {}
}

export function keepNativeAndroidStickyNotification(payload: {
  trackId: string;
  title: string;
  artist: string;
  artworkUrl?: string;
  audioUrl?: string;
  positionMs: number;
  durationMs: number;
  isPlaying: boolean;
  isLiked?: boolean;
  repeatMode?: 'off' | 'all' | 'one';
}): void {
  if (typeof window === 'undefined') return;
  try {
    window.LowervibeAndroid?.keepStickyNotification?.(JSON.stringify(payload));
  } catch {}
}

export function subscribeNativeAndroidCommands(
  handler: (
    command: 'play' | 'pause' | 'next' | 'prev' | 'seek' | 'like' | 'repeat' | 'play_track_id',
    extra?: string
  ) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const prev = window.__lvOnNativeMediaCommand;
  window.__lvOnNativeMediaCommand = (command: string, extra?: string) => {
    if (
      command === 'play' ||
      command === 'pause' ||
      command === 'next' ||
      command === 'prev' ||
      command === 'seek' ||
      command === 'like' ||
      command === 'repeat' ||
      command === 'play_track_id'
    ) {
      handler(command, extra);
    }
    prev?.(command, extra);
  };
  return () => {
    window.__lvOnNativeMediaCommand = prev;
  };
}

export function requestNativeAndroidAudioScan(): boolean {
  if (typeof window === 'undefined') return false;
  const fn = window.LowervibeAndroid?.requestAndScanDeviceAudio;
  if (typeof fn !== 'function') return false;
  try {
    fn.call(window.LowervibeAndroid);
    return true;
  } catch {
    return false;
  }
}

export function subscribeNativeAudioScan(handlers: {
  onResult: (items: NativeScannedAudioItem[]) => void;
  onDenied?: (reason?: string) => void;
}): () => void {
  if (typeof window === 'undefined') return () => {};
  const prevRes = window.__lvOnNativeAudioScanResult;
  const prevDenied = window.__lvOnNativeAudioScanDenied;

  window.__lvOnNativeAudioScanResult = (itemsJson: string) => {
    try {
      const parsed = JSON.parse(itemsJson);
      handlers.onResult(Array.isArray(parsed) ? (parsed as NativeScannedAudioItem[]) : []);
    } catch {
      handlers.onResult([]);
    }
    prevRes?.(itemsJson);
  };

  window.__lvOnNativeAudioScanDenied = (reason?: string) => {
    handlers.onDenied?.(reason);
    prevDenied?.(reason);
  };

  return () => {
    window.__lvOnNativeAudioScanResult = prevRes;
    window.__lvOnNativeAudioScanDenied = prevDenied;
  };
}

export interface NativeGoogleAuthResultPayload {
  nonce?: string;
  idToken?: string;
  accessToken?: string;
  error?: string;
}

export function hasNativeExternalGoogleLogin(): boolean {
  if (typeof window === 'undefined') return false;
  return typeof window.LowervibeAndroid?.startNativeGoogleLogin === 'function';
}

export function startNativeGoogleLogin(
  originUrl: string,
  nonce: string,
  isAdminHint: boolean = false
): boolean {
  if (typeof window === 'undefined') return false;
  const fn = window.LowervibeAndroid?.startNativeGoogleLogin;
  if (typeof fn !== 'function') return false;
  try {
    fn.call(window.LowervibeAndroid, originUrl, nonce, isAdminHint);
    return true;
  } catch {
    return false;
  }
}

export function consumeNativeGoogleAuthResult(): NativeGoogleAuthResultPayload | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.LowervibeAndroid?.consumePendingGoogleAuthResult?.();
    if (!raw || !raw.trim()) return null;
    return JSON.parse(raw) as NativeGoogleAuthResultPayload;
  } catch {
    return null;
  }
}

export function subscribeNativeGoogleAuthResult(
  handler: (payload: NativeGoogleAuthResultPayload) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const prev = window.__lvOnNativeGoogleAuthResult;
  window.__lvOnNativeGoogleAuthResult = (payloadJson: string) => {
    try {
      const parsed = JSON.parse(payloadJson) as NativeGoogleAuthResultPayload;
      handler(parsed);
    } catch {}
    prev?.(payloadJson);
  };
  return () => {
    window.__lvOnNativeGoogleAuthResult = prev;
  };
}

export function hasNativeGoogleLoginBridge(): boolean {
  return hasNativeExternalGoogleLogin();
}

export function signInGoogleViaNativeApkBridge(
  isAdminHint: boolean = false
): Promise<NativeGoogleAuthResultPayload> {
  return new Promise((resolve, reject) => {
    if (!hasNativeExternalGoogleLogin()) {
      reject(new Error('Google Sign-In bridge is unavailable in this environment.'));
      return;
    }
    const originUrl =
      typeof window !== 'undefined' && window.location?.origin?.startsWith('http')
        ? window.location.origin
        : 'https://lowervibemusic.web.app';
    const nonce = `lv_reauth_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    let settled = false;
    let pollTimer: number | null = null;
    let timeoutId: number | null = null;
    let unsub = () => {};

    const cleanup = () => {
      if (pollTimer !== null) window.clearInterval(pollTimer);
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      document.removeEventListener('visibilitychange', onVisible);
      unsub();
    };

    const finish = (payload: NativeGoogleAuthResultPayload) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (payload.error) {
        reject(new Error(payload.error));
        return;
      }
      if (!payload.idToken && !payload.accessToken) {
        reject(new Error('Google Sign-In did not return credentials. Please try again.'));
        return;
      }
      resolve(payload);
    };

    const checkConsume = () => {
      const pending = consumeNativeGoogleAuthResult();
      if (pending && (!pending.nonce || pending.nonce === nonce || pending.idToken || pending.error)) {
        finish(pending);
      }
    };

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        checkConsume();
      }
    };

    unsub = subscribeNativeGoogleAuthResult((payload) => {
      if (!payload.nonce || payload.nonce === nonce || payload.idToken || payload.error) {
        consumeNativeGoogleAuthResult();
        finish(payload);
      }
    });

    document.addEventListener('visibilitychange', onVisible);
    pollTimer = window.setInterval(checkConsume, 650);
    timeoutId = window.setTimeout(() => {
      finish({ nonce, error: 'Google Sign-In timed out. Please try again.' });
    }, 180_000);

    consumeNativeGoogleAuthResult();
    const launched = startNativeGoogleLogin(originUrl, nonce, isAdminHint);
    if (!launched) {
      finish({ nonce, error: 'Could not open Chrome Sign-In from the app.' });
    }
  });
}

export interface NativeLocationPayload {
  latitude: number;
  longitude: number;
  accuracy?: number;
  provider?: string;
  timestampMs?: number;
}

export interface NativePermissionStatus {
  notifications: boolean;
  location: boolean;
  audio: boolean;
  images: boolean;
  video: boolean;
  overlay?: boolean;
  fullScreenIntent?: boolean;
  lockScreenReady?: boolean;
  isCreatorApp?: boolean;
}

export interface NativeOfflineReminderConfig {
  enabled: boolean;
  delayHours: number;
  lastActivityMs: number;
}

export function requestAllStartupPermissions(): boolean {
  if (typeof window === 'undefined') return false;
  const fn = window.LowervibeAndroid?.requestAllStartupPermissions;
  if (typeof fn !== 'function') return false;
  try {
    fn.call(window.LowervibeAndroid);
    return true;
  } catch {
    return false;
  }
}

export function requestLocationPermission(): boolean {
  if (typeof window === 'undefined') return false;
  const fn = window.LowervibeAndroid?.requestLocationPermission;
  if (typeof fn !== 'function') return false;
  try {
    fn.call(window.LowervibeAndroid);
    return true;
  } catch {
    return false;
  }
}

export function requestMediaUploadPermissions(
  kind: 'images' | 'video' | 'audio' | 'all' = 'all'
): boolean {
  if (typeof window === 'undefined') return false;
  const fn = window.LowervibeAndroid?.requestMediaUploadPermissions;
  if (typeof fn !== 'function') return false;
  try {
    fn.call(window.LowervibeAndroid, kind);
    return true;
  } catch {
    return false;
  }
}

export function getNativePermissionStatus(): NativePermissionStatus | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.LowervibeAndroid?.getPermissionStatus?.();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<NativePermissionStatus>;
    return {
      notifications: Boolean(parsed.notifications),
      location: Boolean(parsed.location),
      audio: Boolean(parsed.audio),
      images: Boolean(parsed.images),
      video: Boolean(parsed.video),
      overlay: Boolean(parsed.overlay),
      fullScreenIntent: Boolean(parsed.fullScreenIntent),
      lockScreenReady: Boolean(parsed.lockScreenReady),
      isCreatorApp: Boolean(parsed.isCreatorApp),
    };
  } catch {
    return null;
  }
}

export function requestNativeLockScreenPermissions(): boolean {
  if (typeof window === 'undefined') return false;
  const fn = window.LowervibeAndroid?.requestLockScreenPermissions;
  if (typeof fn !== 'function') return false;
  try {
    fn.call(window.LowervibeAndroid);
    return true;
  } catch {
    return false;
  }
}

export function openNativePermissionsSettings(): boolean {
  if (typeof window === 'undefined') return false;
  const fn = window.LowervibeAndroid?.openPermissionsSettings;
  if (typeof fn === 'function') {
    try {
      fn.call(window.LowervibeAndroid);
      return true;
    } catch {}
  }
  return requestNativeLockScreenPermissions();
}

export function openNativeSystemAppInfo(): boolean {
  if (typeof window === 'undefined') return false;
  const fn = window.LowervibeAndroid?.openSystemAppInfo;
  if (typeof fn !== 'function') return false;
  try {
    fn.call(window.LowervibeAndroid);
    return true;
  } catch {
    return false;
  }
}

export function subscribeNativePermissionsChanged(
  handler: (status: NativePermissionStatus) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const prev = window.__lvOnNativePermissionsChanged;
  window.__lvOnNativePermissionsChanged = (payloadJson: string) => {
    try {
      const parsed = JSON.parse(payloadJson) as Partial<NativePermissionStatus>;
      handler({
        notifications: Boolean(parsed.notifications),
        location: Boolean(parsed.location),
        audio: Boolean(parsed.audio),
        images: Boolean(parsed.images),
        video: Boolean(parsed.video),
        overlay: Boolean(parsed.overlay),
        fullScreenIntent: Boolean(parsed.fullScreenIntent),
        lockScreenReady: Boolean(parsed.lockScreenReady),
        isCreatorApp: Boolean(parsed.isCreatorApp),
      });
    } catch {}
    prev?.(payloadJson);
  };
  return () => {
    window.__lvOnNativePermissionsChanged = prev;
  };
}

export function isRunningInsideCreatorApk(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(window.LowervibeAndroid?.isCreatorApp?.());
  } catch {
    return false;
  }
}

export function getNativeLastKnownLocation(): NativeLocationPayload | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.LowervibeAndroid?.getLastKnownLocation?.();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<NativeLocationPayload>;
    if (
      typeof parsed.latitude === 'number' &&
      typeof parsed.longitude === 'number' &&
      Number.isFinite(parsed.latitude) &&
      Number.isFinite(parsed.longitude)
    ) {
      return {
        latitude: parsed.latitude,
        longitude: parsed.longitude,
        accuracy: typeof parsed.accuracy === 'number' ? parsed.accuracy : undefined,
        provider: typeof parsed.provider === 'string' ? parsed.provider : undefined,
        timestampMs: typeof parsed.timestampMs === 'number' ? parsed.timestampMs : undefined,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function requestNativeDeviceLocation(): boolean {
  if (typeof window === 'undefined') return false;
  const fn = window.LowervibeAndroid?.requestDeviceLocation;
  if (typeof fn !== 'function') return false;
  try {
    fn.call(window.LowervibeAndroid);
    return true;
  } catch {
    return false;
  }
}

export function subscribeNativeLocation(
  handler: (payload: NativeLocationPayload | null) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const prev = window.__lvOnNativeLocation;
  window.__lvOnNativeLocation = (payloadJson: string) => {
    try {
      const parsed = JSON.parse(payloadJson) as Partial<NativeLocationPayload>;
      if (
        typeof parsed.latitude === 'number' &&
        typeof parsed.longitude === 'number' &&
        Number.isFinite(parsed.latitude) &&
        Number.isFinite(parsed.longitude)
      ) {
        handler({
          latitude: parsed.latitude,
          longitude: parsed.longitude,
          accuracy: typeof parsed.accuracy === 'number' ? parsed.accuracy : undefined,
          provider: typeof parsed.provider === 'string' ? parsed.provider : undefined,
          timestampMs: typeof parsed.timestampMs === 'number' ? parsed.timestampMs : undefined,
        });
      } else {
        handler(null);
      }
    } catch {
      handler(null);
    }
    prev?.(payloadJson);
  };
  return () => {
    window.__lvOnNativeLocation = prev;
  };
}

export function recordNativePlaybackActivity(): void {
  if (typeof window === 'undefined') return;
  try {
    window.LowervibeAndroid?.recordPlaybackActivity?.();
  } catch {}
}

export function scheduleNativeOfflineReminder(delayHours: number = 6): boolean {
  if (typeof window === 'undefined') return false;
  const fn = window.LowervibeAndroid?.scheduleOfflineReminder;
  if (typeof fn !== 'function') return false;
  try {
    fn.call(window.LowervibeAndroid, delayHours);
    return true;
  } catch {
    return false;
  }
}

export function cancelNativeOfflineReminder(): void {
  if (typeof window === 'undefined') return;
  try {
    window.LowervibeAndroid?.cancelOfflineReminder?.();
  } catch {}
}

export function getNativeOfflineReminderConfig(): NativeOfflineReminderConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.LowervibeAndroid?.getOfflineReminderConfig?.();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<NativeOfflineReminderConfig>;
    return {
      enabled: Boolean(parsed.enabled),
      delayHours:
        typeof parsed.delayHours === 'number' && Number.isFinite(parsed.delayHours)
          ? parsed.delayHours
          : 6,
      lastActivityMs:
        typeof parsed.lastActivityMs === 'number' && Number.isFinite(parsed.lastActivityMs)
          ? parsed.lastActivityMs
          : 0,
    };
  } catch {
    return null;
  }
}

