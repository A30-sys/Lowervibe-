/**
 * Native Android APK Bridge for LOWERVIBE V.2
 * Connects the web player to Android's native MediaPlaybackService (MediaSessionCompat + ForegroundService)
 * when running inside the compiled LOWERVIBE Android APK, while degrading cleanly to browser PWA APIs.
 */

export interface LowervibeAndroidNativeInterface {
  syncTrackState?: (payloadJson: string) => void;
  updateLockScreenLyrics?: (title: string, artist: string, lyricLine: string) => void;
  keepStickyNotification?: (payloadJson: string) => void;
  setPlayingState?: (playing: boolean, positionMs: number) => void;
  playNativeTrack?: (payloadJson: string) => void;
  pauseNativeTrack?: () => void;
  resumeNativeTrack?: () => void;
  seekNativeTrack?: (positionMs: number) => void;
  getAppVersion?: () => string;
}

declare global {
  interface Window {
    LowervibeAndroid?: LowervibeAndroidNativeInterface;
    __lvOnNativeMediaCommand?: (command: string, extra?: string) => void;
  }
}

export function isRunningInsideNativeAndroidApk(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.LowervibeAndroid);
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
  positionMs: number;
  durationMs: number;
  lyricLine?: string;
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
}): void {
  if (typeof window === 'undefined') return;
  try {
    window.LowervibeAndroid?.keepStickyNotification?.(JSON.stringify(payload));
  } catch {}
}

export function subscribeNativeAndroidCommands(
  handler: (command: 'play' | 'pause' | 'next' | 'prev' | 'seek', extra?: string) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const prev = window.__lvOnNativeMediaCommand;
  window.__lvOnNativeMediaCommand = (command: string, extra?: string) => {
    if (
      command === 'play' ||
      command === 'pause' ||
      command === 'next' ||
      command === 'prev' ||
      command === 'seek'
    ) {
      handler(command, extra);
    }
    prev?.(command, extra);
  };
  return () => {
    window.__lvOnNativeMediaCommand = prev;
  };
}
