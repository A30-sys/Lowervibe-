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
}

declare global {
  interface Window {
    LowervibeAndroid?: LowervibeAndroidNativeInterface;
    __lvOnNativeMediaCommand?: (command: string, extra?: string) => void;
    __lvOnNativeAudioScanResult?: (itemsJson: string) => void;
    __lvOnNativeAudioScanDenied?: (reason?: string) => void;
  }
}

export function isRunningInsideNativeAndroidApk(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.LowervibeAndroid);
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
