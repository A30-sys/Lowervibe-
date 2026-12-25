import { HardDrive, RefreshCw, WifiOff } from 'lucide-react';
import React, { useState } from 'react';
import { useAudio } from '../../context/AudioContext';
import { useOfflineQueue } from '../../context/OfflineQueueContext';
import { useRouter } from '../../context/RouterContext';
import { useToast } from '../../context/ToastContext';
import { usePlatformSync } from '../../hooks/usePlatformSync';

interface OfflineBlurGateProps {
  mode?: 'browse' | 'search' | 'studio';
  children: React.ReactNode;
  className?: string;
}

export const OfflineBlurGate: React.FC<OfflineBlurGateProps> = ({
  mode = 'browse',
  children,
  className = '',
}) => {
  const { isOnline } = useOfflineQueue();
  const { offlineTrackIds, offlineDeviceTracks } = useAudio();
  const { navigate } = useRouter();
  const { showToast } = useToast();
  const { syncWholePlatform, isSyncing } = usePlatformSync();
  const [isChecking, setIsChecking] = useState(false);

  if (isOnline) {
    return <>{children}</>;
  }

  const offlineCount = offlineTrackIds.length + offlineDeviceTracks.length;

  const title =
    mode === 'search'
      ? 'Search is unavailable offline'
      : mode === 'studio'
      ? 'You’re offline'
      : 'You’re offline';

  const description =
    mode === 'search'
      ? 'Turn on your internet connection to search online songs, artists, and playlists. Your downloaded music is ready in Offline Library.'
      : mode === 'studio'
      ? 'Turn on your internet connection to upload tracks, view live earnings, or manage your artist studio.'
      : 'Turn on your internet connection to browse online music and enjoy smooth, uninterrupted streaming.';

  const handleRetryConnection = async () => {
    if (isChecking || isSyncing) return;
    setIsChecking(true);
    try {
      const result = await syncWholePlatform({ reason: 'online' });
      if (result.ok && !result.offline) {
        showToast(
          `Back online — ${result.trackCount} songs ready to stream.`,
          'success'
        );
      } else {
        showToast(
          'Still offline. Please turn on mobile data or Wi-Fi and try again.',
          'info'
        );
      }
    } finally {
      setIsChecking(false);
    }
  };

  return (
    <div className={`relative min-h-[58vh] rounded-[28px] overflow-hidden ${className}`}>
      {/* Blurred online content underneath so user clearly sees this section requires internet */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none blur-md opacity-35 saturate-50 scale-[0.995] transition-all duration-300"
      >
        {children}
      </div>

      {/* Frosted scrim + crisp offline message card */}
      <div className="absolute inset-0 z-20 flex items-start sm:items-center justify-center p-4 sm:p-6 pt-12 sm:pt-6 bg-[var(--bg)]/55 backdrop-blur-md">
        <div
          role="alert"
          aria-live="assertive"
          className="w-full max-w-md rounded-[28px] bg-[var(--surface)]/95 border border-[var(--border-strong)] p-6 sm:p-7 text-center space-y-5 shadow-2xl"
        >
          <div className="w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-500/35 text-amber-500 flex items-center justify-center mx-auto shadow-sm">
            <WifiOff className="w-7 h-7" />
          </div>

          <div className="space-y-2">
            <p className="text-[11px] font-mono font-bold uppercase tracking-[0.16em] text-amber-500">
              {'No Internet Connection'}
            </p>
            <h2 className="text-xl sm:text-2xl font-extrabold font-heading text-[var(--text)] tracking-tight">
              {title}
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed">
              {description}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => void handleRetryConnection()}
              disabled={isChecking || isSyncing}
              className="flex-1 min-h-[46px] px-4 py-2.5 rounded-2xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer hover:brightness-95 active:scale-[0.98] transition disabled:opacity-65"
            >
              <RefreshCw
                className={`w-4 h-4 shrink-0 ${isChecking || isSyncing ? 'animate-spin' : ''}`}
              />
              <span>{isChecking || isSyncing ? 'Checking...' : 'Retry Connection'}</span>
            </button>

            <button
              type="button"
              onClick={() => navigate('/library?tab=downloads')}
              className="flex-1 min-h-[46px] px-4 py-2.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border-strong)] hover:border-[var(--accent)] text-[var(--text)] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] transition"
            >
              <HardDrive className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
              <span>
                {offlineCount > 0 ? `Offline Library (${offlineCount})` : 'Offline Library'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
