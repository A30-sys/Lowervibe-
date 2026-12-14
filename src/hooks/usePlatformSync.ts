import { useCallback, useEffect, useState } from 'react';
import { useAudio } from '../context/AudioContext';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import { useOfflineQueue } from '../context/OfflineQueueContext';
import { prefetchTrendingLyrics } from '../services/lyricsService';
import { DEFAULT_ARTWORK_SVG, normalizeAppAssetUrl } from '../utils/artworkFallback';

export type PlatformSyncStage = 'idle' | 'connecting' | 'syncing' | 'warming' | 'done';

export interface PlatformSyncResult {
  ok: boolean;
  offline: boolean;
  trackCount: number;
  artistCount: number;
  warmedAssets: number;
  syncedAt: string;
}

const LAST_SYNC_KEY = 'lowervibe_last_platform_sync_at';

let sharedIsSyncing = false;
let sharedStage: PlatformSyncStage = 'idle';
let sharedInFlight: Promise<PlatformSyncResult> | null = null;
let sharedLastSyncedAt: string | null = (() => {
  try {
    return localStorage.getItem(LAST_SYNC_KEY);
  } catch {
    return null;
  }
})();

const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((fn) => fn());
}

function setSharedSyncState(nextSyncing: boolean, nextStage: PlatformSyncStage) {
  sharedIsSyncing = nextSyncing;
  sharedStage = nextStage;
  notifyListeners();
}

function warmArtworkImages(urls: string[]): number {
  if (typeof window === 'undefined') return 0;
  const navConn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (navConn?.saveData) return 0;

  let warmed = 0;
  urls.forEach((rawSrc) => {
    const src = normalizeAppAssetUrl(rawSrc);
    if (!src || src === DEFAULT_ARTWORK_SVG || src.startsWith('data:')) return;
    warmed += 1;
    try {
      const img = new Image();
      img.decoding = 'async';
      img.src = src;
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {});
      }
    } catch {}
  });
  return warmed;
}

function warmCoreRouteModules() {
  if (typeof window === 'undefined') return;
  const navConn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } })
    .connection;
  if (navConn?.saveData || navConn?.effectiveType === '2g' || navConn?.effectiveType === 'slow-2g') {
    return;
  }
  void import('../components/views/DiscoverView').catch(() => {});
  void import('../components/views/ArtistsRosterView').catch(() => {});
  void import('../components/views/ChartsPromoView').catch(() => {});
  void import('../components/views/LibraryView').catch(() => {});
  void import('../components/views/SearchResultsView').catch(() => {});
  void import('../components/views/AccountView').catch(() => {});
  void import('../components/FullscreenPlayerModal').catch(() => {});
}

export function usePlatformSync() {
  const { tracks, artists, refreshCatalog, refreshVisitMix } = useAudio();
  const { refreshUserProfile } = useAuth();
  const { refreshBanners } = useNotifications();
  const { isOnline, replayQueuedActions } = useOfflineQueue();

  const [, setTick] = useState(0);

  useEffect(() => {
    const cb = () => setTick((n) => n + 1);
    listeners.add(cb);
    return () => {
      listeners.delete(cb);
    };
  }, []);

  const syncWholePlatform = useCallback(
    async (options?: { reason?: 'pull' | 'button' | 'boot' | 'online' }): Promise<PlatformSyncResult> => {
      if (sharedInFlight) {
        return sharedInFlight;
      }

      const offlineNow = typeof navigator !== 'undefined' ? !navigator.onLine : !isOnline;

      const run = (async (): Promise<PlatformSyncResult> => {
        setSharedSyncState(true, 'connecting');
        const startedAt = Date.now();

        try {
          if (!offlineNow) {
            await Promise.allSettled([
              fetch('/api/status', { cache: 'no-store' }),
              replayQueuedActions(),
            ]);
          }

          setSharedSyncState(true, 'syncing');

          const [catalogRes] = await Promise.allSettled([
            refreshCatalog(),
            refreshBanners(),
            refreshUserProfile(),
          ]);

          if (options?.reason === 'pull' || options?.reason === 'button' || options?.reason === 'online') {
            refreshVisitMix();
          }

          setSharedSyncState(true, 'warming');

          const topTracks = [...tracks]
            .filter((t) => !t.isDraft && !t.isDeranked)
            .sort((a, b) => (b.plays || 0) - (a.plays || 0))
            .slice(0, 8);

          const warmedArtworkCount = warmArtworkImages(topTracks.map((t) => t.coverArt));
          warmCoreRouteModules();
          if (!offlineNow && topTracks.length > 0) {
            prefetchTrendingLyrics(topTracks);
          }

          // Smooth minimum tactile cycle on manual pull/button refresh so animations feel deliberate
          const elapsed = Date.now() - startedAt;
          if (options?.reason !== 'boot' && elapsed < 520) {
            await new Promise((r) => window.setTimeout(r, 520 - elapsed));
          }

          const syncedAt = new Date().toISOString();
          sharedLastSyncedAt = syncedAt;
          try {
            localStorage.setItem(LAST_SYNC_KEY, syncedAt);
          } catch {}

          setSharedSyncState(false, 'done');

          const ok =
            catalogRes.status === 'fulfilled' ? Boolean(catalogRes.value) : !offlineNow;

          return {
            ok,
            offline: offlineNow,
            trackCount: tracks.filter((t) => !t.isDraft && !t.isDeranked).length,
            artistCount: artists.length,
            warmedAssets: warmedArtworkCount,
            syncedAt,
          };
        } catch {
          setSharedSyncState(false, 'done');
          return {
            ok: false,
            offline: offlineNow,
            trackCount: tracks.filter((t) => !t.isDraft && !t.isDeranked).length,
            artistCount: artists.length,
            warmedAssets: 0,
            syncedAt: new Date().toISOString(),
          };
        } finally {
          sharedInFlight = null;
          window.setTimeout(() => {
            if (!sharedInFlight && sharedStage === 'done') {
              setSharedSyncState(false, 'idle');
            }
          }, 900);
        }
      })();

      sharedInFlight = run;
      return run;
    },
    [artists.length, isOnline, refreshBanners, refreshCatalog, refreshUserProfile, refreshVisitMix, replayQueuedActions, tracks]
  );

  return {
    syncWholePlatform,
    isSyncing: sharedIsSyncing,
    syncStage: sharedStage,
    lastSyncedAt: sharedLastSyncedAt,
  };
}
