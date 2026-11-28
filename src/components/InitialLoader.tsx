import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { useAudio } from '../context/AudioContext';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useBatterySaver } from '../utils/batterySaver';
import { SafeImage } from './SafeImage';
import { BRAND_LOGO_SRC, LowerVibeLogo } from './brand/LowerVibeLogo';

const INTRO_DURATION_MS = 6000;
const INTRO_FAST_DURATION_MS = 1600;
const VIBE_INDEX_STORAGE_KEY = 'lowervibe_intro_vibe_idx_v1';

interface IntroVibePreset {
  id: string;
  titleKey: string;
  titleFallback: string;
  subKey: string;
  subFallback: string;
  ambientClass: string;
}

const INTRO_VIBE_PRESETS: IntroVibePreset[] = [
  {
    id: 'afro-soul-sunrise',
    titleKey: 'intro_vibe_1_title',
    titleFallback: 'Afro-Soul Sunrise',
    subKey: 'intro_vibe_1_sub',
    subFallback: 'Warm acoustic melodies & fresh Malawi voices',
    ambientClass:
      'bg-[radial-gradient(circle_at_50%_38%,rgba(198,255,61,0.14)_0%,rgba(124,92,255,0.12)_34%,transparent_66%)]',
  },
  {
    id: 'blantyre-bassline',
    titleKey: 'intro_vibe_2_title',
    titleFallback: 'Blantyre Bassline',
    subKey: 'intro_vibe_2_sub',
    subFallback: 'Trap, Dancehall & street-level energy',
    ambientClass:
      'bg-[radial-gradient(circle_at_50%_38%,rgba(124,92,255,0.22)_0%,rgba(198,255,61,0.08)_38%,transparent_68%)]',
  },
  {
    id: 'lake-malawi-sunset',
    titleKey: 'intro_vibe_3_title',
    titleFallback: 'Lake Malawi Sunset',
    subKey: 'intro_vibe_3_sub',
    subFallback: 'Amapiano log drums & sunlit grooves',
    ambientClass:
      'bg-[radial-gradient(circle_at_50%_38%,rgba(198,255,61,0.16)_0%,rgba(165,190,120,0.12)_32%,transparent_65%)]',
  },
  {
    id: 'lilongwe-studio',
    titleKey: 'intro_vibe_4_title',
    titleFallback: 'Lilongwe Studio',
    subKey: 'intro_vibe_4_sub',
    subFallback: 'Independent creators, direct to every listener',
    ambientClass:
      'bg-[radial-gradient(circle_at_50%_38%,rgba(124,92,255,0.16)_0%,rgba(198,255,61,0.12)_35%,transparent_66%)]',
  },
  {
    id: 'pan-african-pulse',
    titleKey: 'intro_vibe_5_title',
    titleFallback: 'Pan-African Pulse',
    subKey: 'intro_vibe_5_sub',
    subFallback: 'Sound moving from Malawi across the continent',
    ambientClass:
      'bg-[radial-gradient(circle_at_50%_38%,rgba(198,255,61,0.18)_0%,rgba(124,92,255,0.14)_36%,transparent_68%)]',
  },
  {
    id: 'after-hours-echo',
    titleKey: 'intro_vibe_6_title',
    titleFallback: 'After-Hours Echo',
    subKey: 'intro_vibe_6_sub',
    subFallback: 'R&B, chill sessions & late-night replay',
    ambientClass:
      'bg-[radial-gradient(circle_at_50%_38%,rgba(124,92,255,0.20)_0%,rgba(165,190,120,0.09)_35%,transparent_66%)]',
  },
];

function getNextVisitVibe(): IntroVibePreset {
  try {
    const raw = localStorage.getItem(VIBE_INDEX_STORAGE_KEY);
    const prevIdx = raw !== null ? Number.parseInt(raw, 10) : -1;
    const nextIdx =
      Number.isFinite(prevIdx) && prevIdx >= 0
        ? (prevIdx + 1) % INTRO_VIBE_PRESETS.length
        : 0;
    localStorage.setItem(VIBE_INDEX_STORAGE_KEY, String(nextIdx));
    return INTRO_VIBE_PRESETS[nextIdx];
  } catch {
    return INTRO_VIBE_PRESETS[0];
  }
}

export const LowerVibeWaveLoader: React.FC<{ label?: string }> = ({ label }) => (
  <div
    className="flex flex-col items-center justify-center gap-3.5 py-8 text-center"
    role="status"
    aria-live="polite"
  >
    <div className="relative flex items-center justify-center">
      <LowerVibeLogo size="md" />
    </div>
    {label && <p className="text-xs font-medium text-[var(--text-muted)]">{label}</p>}
  </div>
);

/**
 * Coordinates the instant pre-React #lv-boot-splash in index.html and orchestrates
 * a 6-second LOWERVIBE opening animation centered on the official brand logo without equalizer bars or numeric timers.
 */
export const InitialLoader: React.FC = () => {
  const { t } = useLanguage();
  const { authReady } = useAuth();
  const { tracks, offlineTrackIds } = useAudio();
  const batterySaver = useBatterySaver();

  const isAdminRoute =
    typeof window !== 'undefined' && /^\/administrationside/i.test(window.location.pathname);

  const [prefersReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  const isConstrainedMotion = prefersReducedMotion || batterySaver.active;
  const targetDurationMs = isConstrainedMotion ? INTRO_FAST_DURATION_MS : INTRO_DURATION_MS;

  const vibeRef = useRef<IntroVibePreset | null>(null);
  if (!vibeRef.current) {
    vibeRef.current = getNextVisitVibe();
  }
  const activeVibe = vibeRef.current;

  const startTimeRef = useRef<number>(Date.now());
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const [skipRequested, setSkipRequested] = useState<boolean>(false);
  const [isExiting, setIsExiting] = useState<boolean>(false);
  const [isDone, setIsDone] = useState<boolean>(isAdminRoute);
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
      const next = Date.now() - startTimeRef.current;
      setElapsedMs(next);
    }, 150);

    return () => window.clearInterval(timer);
  }, [isDone, isExiting]);

  useEffect(() => {
    if (isDone || isExiting) return;
    const readyToExit = authReady && (skipRequested || elapsedMs >= targetDurationMs);
    if (!readyToExit) return;

    setIsExiting(true);
    const finishTimer = window.setTimeout(() => {
      setIsDone(true);
    }, 460);

    return () => window.clearTimeout(finishTimer);
  }, [authReady, skipRequested, elapsedMs, targetDurationMs, isDone, isExiting]);

  const spotlightTracks = useMemo(() => {
    const available = tracks.filter(
      (item) =>
        item &&
        item.title &&
        !item.isDraft &&
        (!item.moderationStatus ||
          item.moderationStatus === 'approved' ||
          item.moderationStatus === 'published') &&
        (!isOffline || offlineTrackIds.includes(item.id))
    );
    const pool = available.length > 0 ? available : tracks.filter((item) => item && item.title);
    const withCovers = pool.filter((item) => Boolean(item.coverArt));
    const ordered = withCovers.length >= 3 ? withCovers : pool;
    const vibeIndex = INTRO_VIBE_PRESETS.findIndex((v) => v.id === activeVibe.id);
    if (ordered.length <= 3 || vibeIndex <= 0) {
      return ordered.slice(0, 3);
    }
    const offset = vibeIndex % ordered.length;
    return [...ordered.slice(offset), ...ordered.slice(0, offset)].slice(0, 3);
  }, [tracks, offlineTrackIds, isOffline, activeVibe.id]);

  if (isDone) {
    return null;
  }

  // 3-Act Choreography across the 6 seconds
  const act: 1 | 2 | 3 =
    isConstrainedMotion
      ? elapsedMs >= 900
        ? 3
        : 1
      : elapsedMs >= 4300
      ? 3
      : elapsedMs >= 1800
      ? 2
      : 1;

  const canShowSkip = elapsedMs >= 750 && !isExiting;
  const leadTrack = spotlightTracks[0];

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={t('intro_tagline', 'Independent African Music')}
      className={`fixed inset-0 z-[9999] flex flex-col items-center justify-between px-6 py-8 sm:py-12 bg-[var(--bg)] text-[var(--text)] select-none overflow-hidden transition-all duration-[460ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
        isExiting ? 'opacity-0 scale-[1.025] pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      {/* Dynamic Ambient Sound Field */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 ${activeVibe.ambientClass}`}
      />

      {/* Top Subtle Cultural Bar */}
      <div className="relative z-10 w-full max-w-md flex items-center justify-between text-[11px] font-semibold tracking-[0.14em] uppercase text-[var(--text-muted)] pt-safe">
        <span>LOWERVIBE</span>
        <span>Malawi · Africa</span>
      </div>

      {/* Centerpiece Brand Logo Stage */}
      <div className="relative z-10 w-full max-w-md flex flex-col items-center text-center my-auto">
        <div className="relative w-64 h-40 sm:w-72 sm:h-44 flex items-center justify-center mb-5">
          {!isConstrainedMotion && (
            <>
              <span
                aria-hidden="true"
                className="absolute inset-x-3 inset-y-6 rounded-[34px] border border-[#C6FF3D]/35 animate-lv-ripple-1 pointer-events-none"
              />
              <span
                aria-hidden="true"
                className="absolute inset-x-3 inset-y-6 rounded-[34px] border border-[#7C5CFF]/40 animate-lv-ripple-2 pointer-events-none"
              />
            </>
          )}

          {/* Subtle Harmonic Glow Orbit Behind Official Logo */}
          <div
            aria-hidden="true"
            className={`absolute w-40 h-40 rounded-full border border-dashed border-[#7C5CFF]/35 pointer-events-none ${
              isConstrainedMotion ? '' : 'animate-lv-orbit'
            }`}
          />
          <div
            aria-hidden="true"
            className={`absolute w-32 h-32 rounded-full border border-[#C6FF3D]/25 pointer-events-none ${
              isConstrainedMotion ? '' : 'animate-lv-orbit-reverse'
            }`}
          />

          {/* Official LOWERVIBE Brand Logo */}
          <div className="relative z-10 w-52 h-16 sm:w-60 sm:h-[72px] rounded-2xl bg-white border border-[var(--border-strong)] shadow-[0_20px_52px_rgba(0,0,0,0.45)] flex items-center justify-center overflow-hidden px-3 animate-lv-beat-in">
            <img
              src={BRAND_LOGO_SRC}
              alt="LOWERVIBE"
              draggable={false}
              className="w-full h-full object-cover object-[50%_52.5%] scale-[1.3] pointer-events-none select-none"
            />
          </div>
        </div>

        <p className="text-xs sm:text-sm font-semibold tracking-[0.06em] uppercase text-[var(--text-muted)]">
          {t('intro_tagline', 'Independent African Music')}
        </p>

        {/* 3-Act Crossfading Story Container */}
        <div className="mt-6 min-h-[88px] w-full flex flex-col items-center justify-center">
          {act === 1 && (
            <div key="act-1" className="animate-lv-beat-in flex flex-col items-center">
              <p className="text-base sm:text-lg font-bold tracking-tight text-[var(--text)]">
                {t(activeVibe.titleKey, activeVibe.titleFallback)}
              </p>
              <p className="text-xs sm:text-sm text-[var(--text-dim)] mt-1 max-w-xs">
                {t(activeVibe.subKey, activeVibe.subFallback)}
              </p>
            </div>
          )}

          {act === 2 && (
            <div key="act-2" className="animate-lv-beat-in flex flex-col items-center gap-2.5">
              {spotlightTracks.length > 0 ? (
                <>
                  <div className="flex items-center justify-center -space-x-2.5">
                    {spotlightTracks.map((track, idx) => (
                      <div
                        key={track.id}
                        className={`w-11 h-11 rounded-xl overflow-hidden border-2 border-[var(--bg)] shadow-md bg-[var(--surface)] ${
                          idx === 1 ? 'scale-105 z-10' : 'opacity-95'
                        }`}
                      >
                        <SafeImage
                          src={track.coverArt}
                          alt={track.title}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    ))}
                  </div>
                  {leadTrack && (
                    <div className="max-w-xs">
                      <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--accent-text)]">
                        {isOffline
                          ? t('intro_offline_ready', 'Offline library ready')
                          : t('intro_now_streaming', 'Now streaming')}
                      </p>
                      <p className="text-xs sm:text-sm font-semibold text-[var(--text)] truncate mt-0.5">
                        {leadTrack.title} ·{' '}
                        <span className="text-[var(--text-muted)] font-medium">
                          {leadTrack.artistName}
                        </span>
                      </p>
                    </div>
                  )}
                </>
              ) : (
                <p className="text-xs sm:text-sm font-medium text-[var(--text-dim)] max-w-xs">
                  {t('intro_direct_artists', 'Direct to artists · Built for offline listening')}
                </p>
              )}
            </div>
          )}

          {act === 3 && (
            <div key="act-3" className="animate-lv-beat-in flex flex-col items-center">
              <p className="text-base sm:text-lg font-bold tracking-tight text-[var(--text)]">
                {t('intro_ready_to_listen', 'Your sound is ready')}
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-1">
                {t(activeVibe.titleKey, activeVibe.titleFallback)}
              </p>
            </div>
          )}
        </div>

        {/* Clean Sleek Progress Rail (No numeric countdown) */}
        <div className="mt-5 w-52 sm:w-60">
          <div className="w-full h-[3px] rounded-full bg-[var(--border-strong)]/45 overflow-hidden">
            <div
              className={`w-full h-full rounded-full bg-gradient-to-r from-[#7C5CFF] to-[#C6FF3D] ${
                isConstrainedMotion ? 'lv-intro-progress-fill-fast' : 'lv-intro-progress-fill'
              }`}
            />
          </div>
        </div>
      </div>

      {/* Thumb-Zone Skip Affordance (44px+ touch target) */}
      <div className="relative z-10 pb-safe flex items-center justify-center min-h-[48px]">
        <button
          type="button"
          onClick={() => setSkipRequested(true)}
          disabled={!canShowSkip}
          className={`min-h-[44px] min-w-[116px] px-5 rounded-xl inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-[var(--text-dim)] hover:text-[var(--text)] hover:bg-[var(--surface-2)]/80 border border-[var(--border)]/70 transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] active:scale-[0.98] ${
            canShowSkip ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2 pointer-events-none'
          }`}
        >
          <span>{t('intro_skip', 'Skip intro')}</span>
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};
