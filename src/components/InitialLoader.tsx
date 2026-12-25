import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Flame, Play } from 'lucide-react';
import { useAudio } from '../context/AudioContext';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { usePlatformSync } from '../hooks/usePlatformSync';
import { prefetchTrendingLyrics } from '../services/lyricsService';
import { Track } from '../types';
import { DEFAULT_ARTWORK_SVG, normalizeAppAssetUrl } from '../utils/artworkFallback';
import { useBatterySaver } from '../utils/batterySaver';
import { formatNumber, getTrackLikeCount } from '../utils/formatters';
import { pickFreshIntroTrendingTracks, recordIntroTrackId } from '../utils/mixEngine';
import { BRAND_LOGO_SRC, LowerVibeLogo } from './brand/LowerVibeLogo';
import { SafeImage } from './SafeImage';

const OPENING_STAGE_DURATION_MS = 4800;
const OPENING_STAGE_FAST_DURATION_MS = 3200;
const SCENE_INDEX_STORAGE_KEY = 'lowervibe_opening_scene_idx_v2';

interface OpeningScenePreset {
  id: string;
  titleKey: string;
  titleFallback: string;
  subKey: string;
  subFallback: string;
  ambientClass: string;
}

const OPENING_SCENE_PRESETS: OpeningScenePreset[] = [
  {
    id: 'afro-soul-sunrise',
    titleKey: 'intro_vibe_1_title',
    titleFallback: 'Afro-Soul Sunrise',
    subKey: 'intro_vibe_1_sub',
    subFallback: 'Warm acoustic melodies & fresh Malawi voices',
    ambientClass:
      'bg-[radial-gradient(circle_at_50%_38%,rgba(198,255,61,0.16)_0%,rgba(124,92,255,0.14)_36%,transparent_68%)]',
  },
  {
    id: 'blantyre-bassline',
    titleKey: 'intro_vibe_2_title',
    titleFallback: 'Blantyre Bassline',
    subKey: 'intro_vibe_2_sub',
    subFallback: 'Trap, Dancehall & street-level energy',
    ambientClass:
      'bg-[radial-gradient(circle_at_50%_38%,rgba(124,92,255,0.22)_0%,rgba(198,255,61,0.10)_38%,transparent_68%)]',
  },
  {
    id: 'lake-malawi-sunset',
    titleKey: 'intro_vibe_3_title',
    titleFallback: 'Lake Malawi Sunset',
    subKey: 'intro_vibe_3_sub',
    subFallback: 'Amapiano log drums & sunlit grooves',
    ambientClass:
      'bg-[radial-gradient(circle_at_50%_38%,rgba(198,255,61,0.18)_0%,rgba(165,190,120,0.12)_32%,transparent_66%)]',
  },
  {
    id: 'lilongwe-studio',
    titleKey: 'intro_vibe_4_title',
    titleFallback: 'Lilongwe Studio',
    subKey: 'intro_vibe_4_sub',
    subFallback: 'Independent creators, direct to every listener',
    ambientClass:
      'bg-[radial-gradient(circle_at_50%_38%,rgba(124,92,255,0.18)_0%,rgba(198,255,61,0.12)_35%,transparent_66%)]',
  },
  {
    id: 'pan-african-pulse',
    titleKey: 'intro_vibe_5_title',
    titleFallback: 'Pan-African Pulse',
    subKey: 'intro_vibe_5_sub',
    subFallback: 'Sound moving from Malawi across the continent',
    ambientClass:
      'bg-[radial-gradient(circle_at_50%_38%,rgba(198,255,61,0.18)_0%,rgba(124,92,255,0.15)_36%,transparent_68%)]',
  },
  {
    id: 'after-hours-echo',
    titleKey: 'intro_vibe_6_title',
    titleFallback: 'After-Hours Echo',
    subKey: 'intro_vibe_6_sub',
    subFallback: 'R&B, chill sessions & late-night replay',
    ambientClass:
      'bg-[radial-gradient(circle_at_50%_38%,rgba(124,92,255,0.20)_0%,rgba(165,190,120,0.10)_35%,transparent_66%)]',
  },
];

function getNextVisitScene(): OpeningScenePreset {
  try {
    const raw = localStorage.getItem(SCENE_INDEX_STORAGE_KEY);
    const prevIdx = raw !== null ? Number.parseInt(raw, 10) : -1;
    const nextIdx =
      Number.isFinite(prevIdx) && prevIdx >= 0
        ? (prevIdx + 1) % OPENING_SCENE_PRESETS.length
        : 0;
    localStorage.setItem(SCENE_INDEX_STORAGE_KEY, String(nextIdx));
    return OPENING_SCENE_PRESETS[nextIdx];
  } catch {
    return OPENING_SCENE_PRESETS[0];
  }
}

export const LowerVibeWaveLoader: React.FC<{ label?: string }> = ({ label }) => (
  <div
    className="flex flex-col items-center justify-center gap-3.5 py-8 text-center"
    role="status"
    aria-live="polite"
  >
    <div className="relative flex items-center justify-center">
      <LowerVibeLogo size="md" isGlitching />
    </div>
    {label && <p className="text-xs font-medium text-[var(--text-muted)]">{label}</p>}
  </div>
);

/**
 * Coordinates the instant pre-React #lv-boot-splash in index.html and orchestrates
 * an 8-second LOWERVIBE opening experience showcasing the official logo and live trending songs
 * across the background stage while silently warming up views, artwork, and lyrics.
 */
export const InitialLoader: React.FC = () => {
  const { language, t } = useLanguage();
  const { authReady } = useAuth();
  const { tracks, offlineTrackIds, playTrack } = useAudio();
  const { syncWholePlatform } = usePlatformSync();
  const batterySaver = useBatterySaver();
  const bootSyncTriggeredRef = useRef(false);

  const isAdminRoute =
    typeof window !== 'undefined' &&
    /^\/(?:administrationside|administration|admin)(?:\/|$)/i.test(window.location.pathname);

  const isCreatorStandaloneRoute =
    typeof window !== 'undefined' &&
    (new URLSearchParams(window.location.search).get('standalone') === 'artist' ||
      (() => {
        try {
          return sessionStorage.getItem('lowervibe_creator_shell_v1') === '1';
        } catch {
          return false;
        }
      })());

  const isDirectShareDeepLink =
    typeof window !== 'undefined' &&
    (/^\/(?:tracks?|s|song|artists?|a|albums?)\/[^/]+/i.test(window.location.pathname) ||
      (window.location.pathname === '/' &&
        /(?:^|[?&])(?:track|song|s|artist|album)=[^&]+/i.test(window.location.search)));

  const [prefersReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  const isConstrainedMotion = prefersReducedMotion || batterySaver.active;
  const targetDurationMs = isConstrainedMotion
    ? OPENING_STAGE_FAST_DURATION_MS
    : OPENING_STAGE_DURATION_MS;

  const sceneRef = useRef<OpeningScenePreset | null>(null);
  if (!sceneRef.current) {
    sceneRef.current = getNextVisitScene();
  }
  const activeScene = sceneRef.current;

  const startTimeRef = useRef<number>(Date.now());
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const [enterRequested, setEnterRequested] = useState<boolean>(false);
  const [isExiting, setIsExiting] = useState<boolean>(false);
  const [isDone, setIsDone] = useState<boolean>(
    isAdminRoute || isCreatorStandaloneRoute || isDirectShareDeepLink
  );
  const [isOffline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  useLayoutEffect(() => {
    const splash = document.getElementById('lv-boot-splash');
    if (splash) {
      splash.remove();
    }
  }, []);

  useEffect(() => {
    if (isDone || isExiting) return;

    const timer = window.setInterval(() => {
      setElapsedMs(Date.now() - startTimeRef.current);
    }, 180);

    return () => window.clearInterval(timer);
  }, [isDone, isExiting]);

  useEffect(() => {
    if (isDone || isExiting) return;
    const readyToExit = authReady && (enterRequested || elapsedMs >= targetDurationMs);
    if (!readyToExit) return;

    setIsExiting(true);
    const finishTimer = window.setTimeout(() => {
      setIsDone(true);
    }, 460);

    return () => window.clearTimeout(finishTimer);
  }, [authReady, enterRequested, elapsedMs, targetDurationMs, isDone, isExiting]);

  const introSeedRef = useRef<number>(
    ((Date.now() & 0x7fffffff) ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0
  );
  const openingLeadIdRef = useRef<string | null>(null);

  // Live trending catalog ranked by real plays + engagement likes, rotated so every app open starts on a different song
  const trendingTracks = useMemo(() => {
    const available = tracks.filter(
      (item) =>
        item &&
        item.title &&
        !item.isDraft &&
        !item.isDeranked &&
        (!item.moderationStatus ||
          item.moderationStatus === 'approved' ||
          item.moderationStatus === 'published') &&
        (!isOffline || offlineTrackIds.includes(item.id))
    );
    const pool = available.length > 0 ? available : tracks.filter((item) => item && item.title);
    const ranked = [...pool]
      .sort(
        (a, b) =>
          (b.plays || 0) +
          getTrackLikeCount(b) * 3 -
          ((a.plays || 0) + getTrackLikeCount(a) * 3)
      )
      .slice(0, 12);

    const rotated = pickFreshIntroTrendingTracks(
      ranked,
      introSeedRef.current,
      openingLeadIdRef.current
    );
    if (!openingLeadIdRef.current && rotated[0]?.id) {
      openingLeadIdRef.current = rotated[0].id;
    }
    return rotated;
  }, [tracks, offlineTrackIds, isOffline]);

  useEffect(() => {
    const leadId = trendingTracks[0]?.id;
    if (leadId) {
      recordIntroTrackId(leadId);
    }
  }, [trendingTracks]);

  const mosaicSlots = useMemo(() => {
    if (trendingTracks.length === 0) return [];
    const list: Track[] = [];
    for (let i = 0; i < 12; i++) {
      list.push(trendingTracks[i % trendingTracks.length]);
    }
    return list;
  }, [trendingTracks]);

  const spotlightIdx = useMemo(() => {
    if (trendingTracks.length <= 1) return 0;
    const cycle = Math.floor(elapsedMs / 2200);
    return cycle % Math.min(trendingTracks.length, 4);
  }, [elapsedMs, trendingTracks.length]);

  const activeTrendingTrack = trendingTracks[spotlightIdx] || null;
  const featuredThree = trendingTracks.slice(0, 3);
  const warmedCatalogRef = useRef(false);

  // Silent background warmup of route modules & full platform state during the 8-second opening stage
  useEffect(() => {
    if (isAdminRoute) return;
    if (!bootSyncTriggeredRef.current && !isOffline) {
      bootSyncTriggeredRef.current = true;
      void syncWholePlatform({ reason: 'boot' });
    }

    let cancelled = false;
    const warmViews = () => {
      if (cancelled) return;
      void import('./views/DiscoverView').catch(() => {});
      void import('./views/LibraryView').catch(() => {});
      void import('./views/SearchResultsView').catch(() => {});
      void import('./views/AccountView').catch(() => {});
      void import('./FullscreenPlayerModal').catch(() => {});
    };

    const idleWindow = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    if (typeof idleWindow.requestIdleCallback === 'function') {
      const idleId = idleWindow.requestIdleCallback(warmViews, { timeout: 1400 });
      return () => {
        cancelled = true;
        idleWindow.cancelIdleCallback?.(idleId);
      };
    }

    const timer = window.setTimeout(warmViews, 700);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isAdminRoute, isOffline, syncWholePlatform]);

  // Preload & decode trending artwork and prefetch top trending lyrics cleanly
  useEffect(() => {
    if (isAdminRoute || warmedCatalogRef.current || trendingTracks.length === 0) return;
    warmedCatalogRef.current = true;

    trendingTracks.slice(0, 8).forEach((track) => {
      const src = normalizeAppAssetUrl(track.coverArt);
      if (!src || src === DEFAULT_ARTWORK_SVG || src.startsWith('data:')) return;
      const img = new Image();
      img.decoding = 'async';
      img.src = src;
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {});
      }
    });

    prefetchTrendingLyrics(trendingTracks);
  }, [isAdminRoute, trendingTracks]);

  const handleEnterWithTrack = (track?: Track) => {
    if (track) {
      playTrack(track);
    }
    setEnterRequested(true);
  };

  if (isDone) {
    return null;
  }

  // Smooth 3-phase visual progression across 8 seconds (no numeric timers or labels)
  const phase: 1 | 2 | 3 =
    elapsedMs >= 5400 ? 3 : elapsedMs >= 2400 ? 2 : 1;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-hidden={isExiting || undefined}
      data-lv-initial-loader={isExiting ? 'exiting' : 'active'}
      aria-label={t('intro_tagline', 'Independent African Music')}
      className={`fixed inset-0 z-[9999] flex flex-col items-center justify-between px-5 sm:px-6 py-7 sm:py-10 bg-[var(--bg)] text-[var(--text)] select-none overflow-hidden transition-all duration-[460ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
        isExiting ? 'opacity-0 scale-[1.025] pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      {/* Animated Trending Songs Artwork Backdrop Mosaic */}
      {mosaicSlots.length > 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden opacity-35 dark:opacity-30"
        >
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-3 sm:gap-4 -m-8 sm:-m-10 rotate-[-4deg] scale-[1.06]">
            {mosaicSlots.map((track, idx) => {
              const colEven = idx % 2 === 0;
              return (
                <div
                  key={`${track.id}-bg-${idx}`}
                  className={`relative aspect-square rounded-2xl overflow-hidden border border-white/10 shadow-xl bg-[var(--surface)] ${
                    isConstrainedMotion
                      ? ''
                      : colEven
                      ? 'animate-lv-trend-up'
                      : 'animate-lv-trend-down'
                  }`}
                  style={
                    isConstrainedMotion
                      ? undefined
                      : { animationDelay: `${(idx % 4) * 380}ms` }
                  }
                >
                  <SafeImage
                    src={track.coverArt || DEFAULT_ARTWORK_SVG}
                    alt=""
                    fallbackSrc={DEFAULT_ARTWORK_SVG}
                    loading="eager"
                    containerClassName="w-full h-full"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-black/85 via-black/40 to-transparent">
                    <p className="text-[10px] font-bold text-white truncate">{track.title}</p>
                    <p className="text-[9px] text-white/70 truncate">{track.artistName}</p>
                  </div>
                </div>
              );
            })}
          </div>
          {/* Soft Center Spotlight Scrim so Logo & Text remain Razor-Sharp */}
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 50% 46%, rgba(10, 11, 10, 0.72) 0%, rgba(10, 11, 10, 0.88) 46%, rgba(10, 11, 10, 0.96) 82%)',
            }}
          />
        </div>
      )}

      {/* Dynamic Ambient Sound Field */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 ${activeScene.ambientClass}`}
      />

      {/* Top Subtle Brand Line */}
      <div className="relative z-10 w-full max-w-lg flex items-center justify-between text-[11px] font-semibold tracking-[0.16em] uppercase text-[var(--text-muted)] pt-safe">
        <span>LOWERVIBE</span>
        <span>Malawi · Africa</span>
      </div>

      {/* Centerpiece Brand Logo & Trending Songs Stage */}
      <div className="relative z-10 w-full max-w-lg flex flex-col items-center text-center my-auto">
        <div className="relative w-64 h-36 sm:w-72 sm:h-40 flex items-center justify-center mb-4">
          {!isConstrainedMotion && (
            <>
              <span
                aria-hidden="true"
                className="absolute inset-x-3 inset-y-5 rounded-[34px] border border-[#C6FF3D]/40 animate-lv-ripple-1 pointer-events-none"
              />
              <span
                aria-hidden="true"
                className="absolute inset-x-3 inset-y-5 rounded-[34px] border border-[#8B6EFF]/45 animate-lv-ripple-2 pointer-events-none"
              />
            </>
          )}

          {/* Smooth Orbital Rings Around Official Logo */}
          <div
            aria-hidden="true"
            className={`absolute w-36 h-36 sm:w-40 sm:h-40 rounded-full border border-dashed border-[#8B6EFF]/40 pointer-events-none ${
              isConstrainedMotion ? '' : 'animate-lv-orbit'
            }`}
          />
          <div
            aria-hidden="true"
            className={`absolute w-28 h-28 sm:w-32 sm:h-32 rounded-full border border-[#C6FF3D]/30 pointer-events-none ${
              isConstrainedMotion ? '' : 'animate-lv-orbit-reverse'
            }`}
          />

          {/* Official LOWERVIBE Brand Logo — full unclipped wordmark with smooth warmup reveal */}
          <div
            className={`relative z-10 w-[min(286px,82vw)] h-[84px] sm:w-[320px] sm:h-[92px] rounded-2xl bg-white border border-white/30 shadow-[0_24px_64px_rgba(0,0,0,0.62)] flex items-center justify-center overflow-hidden px-5 py-2.5 animate-lv-beat-in ${
              !isConstrainedMotion ? 'lv-logo-glitch-wrap' : ''
            }`}
          >
            <img
              src={BRAND_LOGO_SRC}
              alt="LOWERVIBE"
              draggable={false}
              className={`w-full h-full object-contain object-center pointer-events-none select-none ${
                !isConstrainedMotion ? 'lv-logo-glitch-base' : ''
              }`}
            />
            {!isConstrainedMotion && (
              <>
                <img
                  src={BRAND_LOGO_SRC}
                  alt=""
                  aria-hidden="true"
                  draggable={false}
                  className="lv-logo-glitch-a object-contain object-center px-5 py-2.5"
                />
                <img
                  src={BRAND_LOGO_SRC}
                  alt=""
                  aria-hidden="true"
                  draggable={false}
                  className="lv-logo-glitch-b object-contain object-center px-5 py-2.5"
                />
              </>
            )}
          </div>
        </div>

        <p className="text-xs sm:text-sm font-semibold tracking-[0.06em] text-[var(--text-dim)]">
          {t('intro_tagline', 'Independent African Music')}
        </p>

        {/* Live Interactive Trending Songs Spotlight */}
        <div className="mt-5 w-full max-w-md space-y-3">
          {trendingTracks.length > 0 ? (
            <>
              {activeTrendingTrack && (
                <button
                  type="button"
                  key={activeTrendingTrack.id}
                  data-lv-splash-track="true"
                  disabled={isExiting}
                  tabIndex={isExiting ? -1 : 0}
                  onClick={() => handleEnterWithTrack(activeTrendingTrack)}
                  className="animate-lv-beat-in w-full flex items-center gap-3.5 p-3 rounded-2xl bg-[var(--surface)]/92 backdrop-blur-md border border-[var(--border-strong)] hover:border-[var(--accent)] shadow-2xl text-left transition cursor-pointer group disabled:pointer-events-none"
                >
                  <div className="relative w-14 h-14 rounded-xl overflow-hidden shrink-0 border border-[var(--border)] bg-[var(--surface-2)]">
                    <SafeImage
                      src={activeTrendingTrack.coverArt || DEFAULT_ARTWORK_SVG}
                      alt={activeTrendingTrack.title}
                      fallbackSrc={DEFAULT_ARTWORK_SVG}
                      containerClassName="w-full h-full"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-[var(--accent-text)]">
                      <Flame className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {isOffline
                          ? t('intro_offline_ready', 'Offline library ready')
                          : t('intro_now_streaming', 'Trending right now')}
                      </span>
                    </div>
                    <p className="text-sm sm:text-base font-extrabold text-[var(--text)] truncate mt-0.5">
                      {activeTrendingTrack.title}
                    </p>
                    <p className="text-xs text-[var(--text-muted)] truncate">
                      {activeTrendingTrack.artistName}
                      {(activeTrendingTrack.plays || 0) > 0 && (
                        <span className="font-mono tabular-nums">
                          {' · '}
                          {formatNumber(activeTrendingTrack.plays || 0)} {'plays'}
                        </span>
                      )}
                    </p>
                  </div>
                  <span className="w-10 h-10 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] flex items-center justify-center shrink-0 shadow-md group-hover:scale-105 transition-transform">
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  </span>
                </button>
              )}

              {featuredThree.length > 1 && (
                <div className="grid grid-cols-3 gap-2">
                  {featuredThree.map((item) => (
                    <button
                      key={`spotlight-${item.id}`}
                      type="button"
                      data-lv-splash-track="true"
                      disabled={isExiting}
                      tabIndex={isExiting ? -1 : 0}
                      onClick={() => handleEnterWithTrack(item)}
                      className="p-2 rounded-xl bg-[var(--surface)]/80 backdrop-blur-sm border border-[var(--border)] hover:border-[var(--accent)] text-left flex items-center gap-2 transition cursor-pointer min-h-[44px] disabled:pointer-events-none"
                    >
                      <SafeImage
                        src={item.coverArt || DEFAULT_ARTWORK_SVG}
                        alt={item.title}
                        fallbackSrc={DEFAULT_ARTWORK_SVG}
                        containerClassName="w-8 h-8 rounded-lg shrink-0 border border-[var(--border)]"
                        className="w-full h-full object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-bold text-[var(--text)] truncate">
                          {item.title}
                        </p>
                        <p className="text-[10px] text-[var(--text-muted)] truncate">
                          {item.artistName}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div key={`phase-${phase}`} className="animate-lv-beat-in min-h-[76px] flex flex-col items-center justify-center">
              <p className="text-base sm:text-lg font-bold tracking-tight text-[var(--text)]">
                {phase === 3
                  ? t('intro_ready_to_listen', 'Your sound is ready')
                  : t(activeScene.titleKey, activeScene.titleFallback)}
              </p>
              <p className="text-xs sm:text-sm text-[var(--text-dim)] mt-1 max-w-xs">
                {t(activeScene.subKey, activeScene.subFallback)}
              </p>
            </div>
          )}
        </div>

        {/* Sleek Smooth Preparing Rail (Zero Countdown Seconds) */}
        <div className="mt-5 w-56 sm:w-64">
          <div className="w-full h-[3px] rounded-full bg-[var(--border-strong)]/45 overflow-hidden">
            <div
              className={`w-full h-full rounded-full bg-gradient-to-r from-[#8B6EFF] via-[#C6FF3D] to-[#C6FF3D] ${
                isConstrainedMotion ? 'lv-intro-progress-fill-fast' : 'lv-intro-progress-fill'
              }`}
            />
          </div>
        </div>
      </div>

      {/* Balanced Safe-Area Bottom Spacing (No bottom "Start listening" label) */}
      <div className="relative z-10 pb-safe min-h-[16px]" aria-hidden="true" />
    </div>
  );
};
