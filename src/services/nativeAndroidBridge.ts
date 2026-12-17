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
  stage: 'idle' | 'downloading' | 'verifying' | 'permission_needed' | 'installing' | 'error';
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
  getAppVersion?: () => string;
  getVersionCode?: () => number;
  startInAppApkUpdate?: (manifestUrl: string, directApkUrl: string) => void;
  cancelInAppApkUpdate?: () => void;
  getInAppUpdateState?: () => string;
  startNativeGoogleLogin?: (originUrl: string, nonce: string, isAdminHint: boolean) => void;
  consumePendingGoogleAuthResult?: () => string;
}

declare global {
  interface Window {
    LowervibeAndroid?: LowervibeAndroidNativeInterface;
    __lvOnNativeMediaCommand?: (command: string, extra?: string) => void;
    __lvOnNativeAudioScanResult?: (itemsJson: string) => void;
    __lvOnNativeAudioScanDenied?: (reason?: string) => void;
    __lvOnNativeUpdateState?: (payloadJson: string) => void;
    __lvOnNativeGoogleAuthResult?: (payloadJson: string) => void;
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
    window.LowervibeAndroid?.requestNotificationPermission?.();
  } catch {}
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
    command: 'play' | 'pause' | 'next' | 'prev' | 'seek' | 'like' | 'repeat',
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
      command === 'repeat'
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
