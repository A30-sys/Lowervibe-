import { AlertTriangle, CheckCircle2, Download, FileText, Lock, LogOut, Share2, ShieldCheck, Smartphone, UploadCloud } from 'lucide-react';
import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { AdminLoadingIntro } from './components/admin/AdminLoadingIntro';
import { LogoutConfirmModal } from './components/auth/LogoutConfirmModal';
import { ReauthModal } from './components/auth/ReauthModal';
import { CelebrationModal } from './components/CelebrationModal';
import { CookieBanner } from './components/common/CookieBanner';
import { ListeningBreakPrompt } from './components/common/ListeningBreakPrompt';
import { LowervibeBanner } from './components/common/LowervibeBanner';
import { OfflineBlurGate } from './components/common/OfflineBlurGate';
import { PullToRefresh } from './components/common/PullToRefresh';
import { StickyMobileCta } from './components/common/StickyMobileCta';
import { TapFeedbackLayer } from './components/common/TapFeedbackLayer';
import { CrashRecoveryHandler } from './components/CrashRecoveryHandler';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FirstTimeTourModal } from './components/FirstTimeTourModal';
import { InitialLoader, LowerVibeWaveLoader } from './components/InitialLoader';
import { OfflineBanner } from './components/OfflineBanner';
import { AppUpdateModal } from './components/AppUpdateModal';
import { PostUpdateGuideModal } from './components/PostUpdateGuideModal';
import { PwaInstallPrompt } from './components/PwaInstallPrompt';
import type { PromoSharePayload } from './components/ShareModal';
import { BottomTabBar, MainTabType } from './components/layout/BottomTabBar';
import { Footer } from './components/layout/Footer';
import { StickyHeader } from './components/layout/StickyHeader';
import { BottomPlayer } from './components/player/BottomPlayer';
import { HomeView } from './components/views/HomeView';
import { AudioProvider, useAudio } from './context/AudioContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LanguageProvider, useLanguage } from './context/LanguageContext';
import { NotificationProvider, useNotifications } from './context/NotificationContext';
import { OfflineQueueProvider } from './context/OfflineQueueContext';
import { RouterProvider, useRouter } from './context/RouterContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider, useToast } from './context/ToastContext';
import {
  getCookieConsent,
  initFirebaseAnalytics,
  trackPageView,
} from './services/analyticsService';
import {
  fetchMyAssistantAdminRecord,
  isVerifiedAdminGoogleSession,
  PRIMARY_ADMIN_EMAIL,
} from './services/authService';
import {
  isFirestoreInternalAssertionError,
  recoverFromFirestoreInternalAssertion,
} from './services/firebase';
import { sendActivityHeartbeat } from './services/emailService';
import { detectRealDeviceLocation } from './services/locationService';
import {
  isRunningInsideNativeAndroidApk,
  recordNativePlaybackActivity,
  requestAllStartupPermissions,
} from './services/nativeAndroidBridge';
import { AssistantAdminInvite, Track } from './types';
import { lazyWithRetry } from './utils/lazyWithRetry';
import { usePinnedPlayerSession } from './utils/playerSessionStore';
import { setActivePwaManifest } from './utils/pwaManifest';
import { getAppDownloadShareUrl } from './utils/shareLinks';
import {
  applyAlbumSeoMeta,
  applyArtistSeoMeta,
  applyRouteSeoMeta,
  applyTrackSeoMeta,
} from './utils/seoMeta';

const AdminPortal = lazyWithRetry(() => import('./components/AdminPortal').then((m) => ({ default: m.AdminPortal })));
const StudioView = lazyWithRetry(() => import('./components/views/StudioView').then((m) => ({ default: m.StudioView })));
const LegalPageView = lazyWithRetry(() => import('./components/views/LegalPageView').then((m) => ({ default: m.LegalPageView })));
const ArtistPublicPageView = lazyWithRetry(() =>
  import('./components/views/ArtistPublicPageView').then((m) => ({ default: m.ArtistPublicPageView }))
);
const AlbumPublicPageView = lazyWithRetry(() =>
  import('./components/views/AlbumPublicPageView').then((m) => ({ default: m.AlbumPublicPageView }))
);
const TrackPublicPageView = lazyWithRetry(() =>
  import('./components/views/TrackPublicPageView').then((m) => ({ default: m.TrackPublicPageView }))
);
const AccountView = lazyWithRetry(() => import('./components/views/AccountView').then((m) => ({ default: m.AccountView })));
const DiscoverView = lazyWithRetry(() => import('./components/views/DiscoverView').then((m) => ({ default: m.DiscoverView })));
const LibraryView = lazyWithRetry(() => import('./components/views/LibraryView').then((m) => ({ default: m.LibraryView })));
const ArtistsRosterView = lazyWithRetry(() => import('./components/views/ArtistsRosterView').then((m) => ({ default: m.ArtistsRosterView })));
const SearchResultsView = lazyWithRetry(() => import('./components/views/SearchResultsView').then((m) => ({ default: m.SearchResultsView })));
const ThankYouView = lazyWithRetry(() => import('./components/views/ThankYouView').then((m) => ({ default: m.ThankYouView })));
const FounderProfileView = lazyWithRetry(() =>
  import('./components/views/FounderProfileView').then((m) => ({ default: m.FounderProfileView }))
);
const NotFoundView = lazyWithRetry(() => import('./components/views/NotFoundView').then((m) => ({ default: m.NotFoundView })));
const ServerErrorView = lazyWithRetry(() => import('./components/views/ServerErrorView').then((m) => ({ default: m.ServerErrorView })));
const FullscreenPlayerModal = lazyWithRetry(() =>
  import('./components/FullscreenPlayerModal').then((m) => ({ default: m.FullscreenPlayerModal }))
);
const ChartsPromoView = lazyWithRetry(() =>
  import('./components/views/ChartsPromoView').then((m) => ({ default: m.ChartsPromoView }))
);
const DownloadAppView = lazyWithRetry(() =>
  import('./components/views/DownloadAppView').then((m) => ({ default: m.DownloadAppView }))
);
const AuthPortalView = lazyWithRetry(() =>
  import('./components/views/AuthPortalView').then((m) => ({ default: m.AuthPortalView }))
);
const AuthActionView = lazyWithRetry(() =>
  import('./components/auth/AuthActionView').then((m) => ({ default: m.AuthActionView }))
);
const ApkGoogleAuthBridgeView = lazyWithRetry(() =>
  import('./components/auth/ApkGoogleAuthBridgeView').then((m) => ({ default: m.ApkGoogleAuthBridgeView }))
);
const AdminLoginView = lazyWithRetry(() =>
  import('./components/admin/AdminLoginView').then((m) => ({ default: m.AdminLoginView }))
);
const AdminAccessDeniedView = lazyWithRetry(() =>
  import('./components/admin/AdminAccessDeniedView').then((m) => ({ default: m.AdminAccessDeniedView }))
);
const CreatorInstallModal = lazyWithRetry(() =>
  import('./components/creator/CreatorInstallModal').then((m) => ({ default: m.CreatorInstallModal }))
);
const ArtistProfileModal = lazyWithRetry(() =>
  import('./components/ArtistProfileModal').then((m) => ({ default: m.ArtistProfileModal }))
);
const AuthModal = lazyWithRetry(() =>
  import('./components/AuthModal').then((m) => ({ default: m.AuthModal }))
);
const GlobalSearchModal = lazyWithRetry(() =>
  import('./components/search/GlobalSearchModal').then((m) => ({ default: m.GlobalSearchModal }))
);
const TrackDetailDrawer = lazyWithRetry(() =>
  import('./components/TrackDetailDrawer').then((m) => ({ default: m.TrackDetailDrawer }))
);
const ShareModal = lazyWithRetry(() =>
  import('./components/ShareModal').then((m) => ({ default: m.ShareModal }))
);
const OnboardingModal = lazyWithRetry(() =>
  import('./components/OnboardingModal').then((m) => ({ default: m.OnboardingModal }))
);
const LegalModals = lazyWithRetry(() =>
  import('./components/LegalModals').then((m) => ({ default: m.LegalModals }))
);

const PageLoader: React.FC = () => (
  <div className="py-6 space-y-5 lv-page-enter" aria-busy="true" aria-label="Loading page">
    <div className="flex items-center justify-between gap-3">
      <div className="h-7 w-44 rounded-xl shimmer-placeholder" />
      <LowerVibeWaveLoader />
    </div>
    <div className="h-44 sm:h-52 rounded-[24px] shimmer-placeholder border border-[var(--border)]" />
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      <div className="h-36 rounded-2xl shimmer-placeholder border border-[var(--border)]" />
      <div className="h-36 rounded-2xl shimmer-placeholder border border-[var(--border)]" />
      <div className="h-36 rounded-2xl shimmer-placeholder border border-[var(--border)] hidden sm:block" />
      <div className="h-36 rounded-2xl shimmer-placeholder border border-[var(--border)] hidden sm:block" />
    </div>
  </div>
);

function AppContent() {
  const { currentRoute, navigate, searchParams, navigationDirection, navigationKey } = useRouter();
  const { language, t, languageSwitchTick } = useLanguage();
  const { visibleBanners, dismissBanner } = useNotifications();
  const { showToast } = useToast();
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isPageTransitioning, setIsPageTransitioning] = useState(false);
  const [isLanguageTransitioning, setIsLanguageTransitioning] = useState(false);

  const pageTransitionClass =
    navigationDirection === 'forward'
      ? 'lv-page-forward'
      : navigationDirection === 'back'
      ? 'lv-page-back'
      : 'lv-page-tab';

  useEffect(() => {
    if (languageSwitchTick === 0) return;
    setIsLanguageTransitioning(true);
    const timer = window.setTimeout(() => setIsLanguageTransitioning(false), 300);
    return () => window.clearTimeout(timer);
  }, [languageSwitchTick]);

  // Smooth top progress indicator across every page navigation
  const firstRouteRenderRef = useRef(true);
  useEffect(() => {
    if (firstRouteRenderRef.current) {
      firstRouteRenderRef.current = false;
      return;
    }
    setIsPageTransitioning(true);
    const timer = window.setTimeout(() => setIsPageTransitioning(false), 240);
    return () => window.clearTimeout(timer);
  }, [navigationKey]);

  // Idle preload only top two public browse tabs (skipped on Data Saver / slower cellular connections)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const navConn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (
      navConn?.saveData ||
      navConn?.effectiveType === '2g' ||
      navConn?.effectiveType === 'slow-2g' ||
      navConn?.effectiveType === '3g'
    ) {
      return;
    }
    const prefetchCore = () => {
      void import('./components/views/DiscoverView');
      void import('./components/views/ChartsPromoView');
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(prefetchCore, { timeout: 3500 });
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(prefetchCore, 2800);
    return () => window.clearTimeout(timer);
  }, []);
  const [tourDismissedInSession, setTourDismissedInSession] = useState(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);
  const [standaloneGateBypassed, setStandaloneGateBypassed] = useState(false);
  const [creatorAuthRequested, setCreatorAuthRequested] = useState(false);
  const [isScrolledPastBannerSlot, setIsScrolledPastBannerSlot] = useState(false);
  const [activeSharePromo, setActiveSharePromo] = useState<PromoSharePayload | null>(null);
  const standaloneInitialRoutedRef = useRef(false);

  // Continuous listening break timer (soft prompt after 2 hours = 7200s of active playback)
  const CONTINUOUS_BREAK_INTERVAL_SECONDS = 7200;
  const PAUSE_RESET_THRESHOLD_MS = 10 * 60 * 1000;
  const [breakPromptElapsedSeconds, setBreakPromptElapsedSeconds] = useState(0);
  const [isBreakPromptOpen, setIsBreakPromptOpen] = useState(false);
  const continuousPlaySecondsRef = useRef(0);
  const nextBreakPromptAtRef = useRef(CONTINUOUS_BREAK_INTERVAL_SECONDS);
  const playStreakStartedAtRef = useRef<number | null>(null);
  const lastPausedAtRef = useRef<number | null>(null);

  const {
    tracks,
    albums,
    artists,
    currentTrack,
    isPlaying,
    playbackState,
    isMiniPlayerVisible,
    activeShareTrack,
    setActiveShareTrack,
    activeShareArtist,
    setActiveShareArtist,
    activeDetailTrack,
    setActiveDetailTrack,
    selectedArtistModal,
    setSelectedArtistModal,
    isAuthModalOpen,
    closeAuthModal,
    authModalTab,
    openLegalModal,
    activeDownload,
    activeBatchDownload,
    dismissAllModals,
    setIsFullscreenPlayerOpen,
    clearActiveTrack,
    togglePlayPause,
    setSelectedCountry,
  } = useAudio();

  const pinnedSession = usePinnedPlayerSession();
  const activeSessionTrack = currentTrack || (pinnedSession.pinned ? pinnedSession.track : null);
  const isBottomPlayerActive = Boolean(
    activeSessionTrack &&
      (isPlaying || isMiniPlayerVisible || pinnedSession.pinned || playbackState !== 'idle')
  );

  const [isPlayerMounted, setIsPlayerMounted] = useState(isBottomPlayerActive);
  const [isPlayerExiting, setIsPlayerExiting] = useState(false);
  const [assistantAdminRecord, setAssistantAdminRecord] = useState<AssistantAdminInvite | null>(null);
  const [isCheckingAssistantAdmin, setIsCheckingAssistantAdmin] = useState(false);
  const lastPlayerTrackRef = useRef<Track | null>(activeSessionTrack);
  const playerExitTimerRef = useRef<number | null>(null);
  const artistsRef = useRef(artists);
  const tracksRef = useRef(tracks);
  const currentTrackRef = useRef(activeSessionTrack);

  artistsRef.current = artists;
  tracksRef.current = tracks;
  currentTrackRef.current = activeSessionTrack;

  useEffect(() => {
    if (activeSessionTrack) {
      lastPlayerTrackRef.current = activeSessionTrack;
    }
  }, [activeSessionTrack]);

  useEffect(() => {
    if (isBottomPlayerActive) {
      void import('./components/FullscreenPlayerModal');
      if (playerExitTimerRef.current) {
        window.clearTimeout(playerExitTimerRef.current);
        playerExitTimerRef.current = null;
      }
      setIsPlayerExiting(false);
      setIsPlayerMounted(true);
    } else if (isPlayerMounted && !isPlayerExiting) {
      setIsPlayerExiting(true);
      playerExitTimerRef.current = window.setTimeout(() => {
        setIsPlayerMounted(false);
        setIsPlayerExiting(false);
        playerExitTimerRef.current = null;
      }, 240);
    }
  }, [isBottomPlayerActive, isPlayerMounted, isPlayerExiting]);

  useEffect(() => {
    return () => {
      if (playerExitTimerRef.current) {
        window.clearTimeout(playerExitTimerRef.current);
      }
    };
  }, []);

  const handleCloseBottomPlayer = useCallback(() => {
    if (playerExitTimerRef.current) {
      window.clearTimeout(playerExitTimerRef.current);
    }
    setIsPlayerExiting(true);
    clearActiveTrack();
    playerExitTimerRef.current = window.setTimeout(() => {
      setIsPlayerMounted(false);
      setIsPlayerExiting(false);
      playerExitTimerRef.current = null;
    }, 240);
  }, [clearActiveTrack]);

  const handleOpenFullscreenPlayer = useCallback(() => {
    setIsFullscreenPlayerOpen(true);
  }, [setIsFullscreenPlayerOpen]);

  // Track continuous listening duration via refs so <App> never re-renders every second during playback
  useEffect(() => {
    const flushElapsed = () => {
      if (playStreakStartedAtRef.current !== null) {
        const deltaSec = Math.max(0, Math.floor((Date.now() - playStreakStartedAtRef.current) / 1000));
        continuousPlaySecondsRef.current += deltaSec;
        playStreakStartedAtRef.current = Date.now();
      }
    };

    if (!isPlaying) {
      flushElapsed();
      playStreakStartedAtRef.current = null;
      if (lastPausedAtRef.current === null && continuousPlaySecondsRef.current > 0) {
        lastPausedAtRef.current = Date.now();
      }
      return;
    }

    // If the listener rested (paused for >= 10 minutes), start a fresh continuous streak
    if (
      lastPausedAtRef.current !== null &&
      Date.now() - lastPausedAtRef.current >= PAUSE_RESET_THRESHOLD_MS
    ) {
      continuousPlaySecondsRef.current = 0;
      nextBreakPromptAtRef.current = CONTINUOUS_BREAK_INTERVAL_SECONDS;
      setBreakPromptElapsedSeconds(0);
    }
    lastPausedAtRef.current = null;
    playStreakStartedAtRef.current = Date.now();

    const checkThreshold = () => {
      flushElapsed();
      if (continuousPlaySecondsRef.current >= nextBreakPromptAtRef.current) {
        setBreakPromptElapsedSeconds(continuousPlaySecondsRef.current);
        setIsBreakPromptOpen(true);
      }
    };

    const intervalId = window.setInterval(checkThreshold, 30_000);

    return () => {
      window.clearInterval(intervalId);
      flushElapsed();
    };
  }, [isPlaying, PAUSE_RESET_THRESHOLD_MS, CONTINUOUS_BREAK_INTERVAL_SECONDS]);

  // Reset native APK offline reminder whenever the user plays audio
  useEffect(() => {
    if (isPlaying && isRunningInsideNativeAndroidApk()) {
      recordNativePlaybackActivity();
    }
  }, [isPlaying, currentTrack?.id]);

  // Request APK device permissions gracefully after warmup & detect real user location
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let cancelled = false;
    const permTimer = isRunningInsideNativeAndroidApk()
      ? window.setTimeout(() => {
          if (!cancelled) requestAllStartupPermissions();
        }, 1600)
      : null;
    const locTimer = window.setTimeout(() => {
      void detectRealDeviceLocation({ timeoutMs: 8000 }).then((detected) => {
        if (!cancelled && detected?.country && detected.country !== 'Global') {
          setSelectedCountry(detected.country);
        }
      });
    }, 2400);
    return () => {
      cancelled = true;
      if (permTimer !== null) window.clearTimeout(permTimer);
      window.clearTimeout(locTimer);
    };
  }, [setSelectedCountry]);

  const handleTakeListeningBreak = useCallback(() => {
    setIsBreakPromptOpen(false);
    continuousPlaySecondsRef.current = 0;
    nextBreakPromptAtRef.current = CONTINUOUS_BREAK_INTERVAL_SECONDS;
    playStreakStartedAtRef.current = null;
    setBreakPromptElapsedSeconds(0);
    lastPausedAtRef.current = null;
    if (isPlaying) {
      togglePlayPause();
    }
    showToast(t('break_taken_toast', 'Playback paused — enjoy a short break.'), 'info');
  }, [isPlaying, togglePlayPause, showToast, t, CONTINUOUS_BREAK_INTERVAL_SECONDS]);

  const handleContinueListening = useCallback(() => {
    setIsBreakPromptOpen(false);
    nextBreakPromptAtRef.current =
      continuousPlaySecondsRef.current + CONTINUOUS_BREAK_INTERVAL_SECONDS;
  }, [CONTINUOUS_BREAK_INTERVAL_SECONDS]);

  // Track scroll position so newly arrived or essential banners remain reachable in both Browser and installed WebApp
  useEffect(() => {
    const handleScroll = () => {
      setIsScrolledPastBannerSlot(window.scrollY > 140);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const {
    currentUser,
    userSettings,
    isArtist,
    isAdmin,
    isGuestMode,
    needTermsUpdateAck,
    acceptLatestTerms,
    authReady,
    authModalOpen,
    authPromptReason,
    closeAuthGateModal,
  } = useAuth();

  const isApprovedArtistAccount = Boolean(
    currentUser &&
      (isArtist ||
        isAdmin ||
        currentUser.role === 'artist' ||
        currentUser.applicationStatus === 'approved')
  );

  const creatorArtistProfile = currentUser
    ? artists.find(
        (a) =>
          (currentUser.artistId && a.id === currentUser.artistId) ||
          a.ownerId === currentUser.id ||
          a.ownerUserId === currentUser.id ||
          a.claimedByUserId === currentUser.id
      ) || null
    : null;

  const isVerifiedArtistForCreator = Boolean(
    currentUser && (isAdmin || creatorArtistProfile?.verified || creatorArtistProfile?.isVerified)
  );

  const urlRequestsCreatorShell = searchParams.get('standalone') === 'artist';
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (urlRequestsCreatorShell && !standaloneGateBypassed) {
      try {
        sessionStorage.setItem('lowervibe_creator_shell_v1', '1');
      } catch {}
    }
  }, [urlRequestsCreatorShell, standaloneGateBypassed]);

  const storedCreatorShell = (() => {
    if (typeof window === 'undefined') return false;
    try {
      return sessionStorage.getItem('lowervibe_creator_shell_v1') === '1';
    } catch {
      return false;
    }
  })();

  const isStandaloneArtistApp = Boolean(
    !standaloneGateBypassed && (urlRequestsCreatorShell || storedCreatorShell)
  );

  const exitCreatorShell = useCallback(() => {
    try {
      sessionStorage.removeItem('lowervibe_creator_shell_v1');
    } catch {}
    setStandaloneGateBypassed(true);
    setCreatorAuthRequested(false);
    navigate('/');
  }, [navigate]);

  // Dynamically bind the installable PWA manifest: LOWERVIBE Main App for listeners, LOWERVIBE Creator for verified artists
  useEffect(() => {
    setActivePwaManifest(
      (isStandaloneArtistApp || currentRoute.route === 'studio') && isVerifiedArtistForCreator
        ? 'creator'
        : 'main'
    );
  }, [isStandaloneArtistApp, currentRoute.route, isVerifiedArtistForCreator]);

  // Prompt incomplete Google / email / legacy accounts to pick gender, age, genres & artists before entering
  useEffect(() => {
    if (!authReady || !currentUser || isAdmin) {
      setIsOnboardingOpen(false);
      return;
    }
    let locallyDone = false;
    try {
      locallyDone = localStorage.getItem(`lowervibe_onboarded_${currentUser.id}`) === 'true';
    } catch {}
    const needsSetup =
      !currentUser.onboarded &&
      !locallyDone &&
      (!currentUser.gender || !currentUser.age || !(currentUser.preferredGenres?.length));
    if (needsSetup) {
      setIsOnboardingOpen(true);
    } else {
      setIsOnboardingOpen(false);
    }
  }, [
    authReady,
    currentUser?.id,
    currentUser?.onboarded,
    currentUser?.gender,
    currentUser?.age,
    currentUser?.preferredGenres?.length,
    isAdmin,
  ]);

  // Keep URLs canonical: /studio -> /artistcreator, short links / ?track= / ?artist= -> /tracks/:id or /artists/:slug, and /admin -> /administrationside
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const rawPath = window.location.pathname.replace(/\/+$/, '') || '/';
    const searchStr = window.location.search || '';
    const params = new URLSearchParams(searchStr);
    const legacyTrack = params.get('track')?.trim();
    if (legacyTrack && (rawPath === '/' || rawPath === '/home')) {
      navigate(`/tracks/${encodeURIComponent(legacyTrack)}`, { replace: true });
      return;
    }
    const legacyArtist = params.get('artist')?.trim();
    if (legacyArtist && (rawPath === '/' || rawPath === '/home')) {
      navigate(`/artists/${encodeURIComponent(legacyArtist)}`, { replace: true });
      return;
    }
    const shortTrackMatch = rawPath.match(/^\/(?:s|song)\/([^/]+)$/);
    if (shortTrackMatch) {
      navigate(`/tracks/${encodeURIComponent(decodeURIComponent(shortTrackMatch[1]))}${searchStr}`, {
        replace: true,
      });
      return;
    }
    const shortArtistMatch = rawPath.match(/^\/(?:a|artist)\/([^/]+)$/);
    if (shortArtistMatch) {
      navigate(`/artists/${encodeURIComponent(decodeURIComponent(shortArtistMatch[1]))}${searchStr}`, {
        replace: true,
      });
      return;
    }
    if (rawPath === '/studio') {
      navigate(`/artistcreator${searchStr}`, { replace: true });
      return;
    }
    if (
      rawPath === '/administration' ||
      rawPath === '/administration/dashboard' ||
      rawPath === '/admin' ||
      rawPath === '/admin/dashboard'
    ) {
      navigate(`/administrationside${searchStr}`, { replace: true });
      return;
    }
    if (rawPath === '/administration/login' || rawPath === '/admin/login') {
      navigate(`/administrationside/login${searchStr}`, { replace: true });
      return;
    }
    if (rawPath === '/administration/access-denied' || rawPath === '/admin/access-denied') {
      navigate(`/administrationside/access-denied${searchStr}`, { replace: true });
    }
  }, [currentRoute.pathname, navigate]);

  // Handle service worker notificationclick navigation messages seamlessly in-app
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; url?: string } | undefined;
      if (data?.type === 'LOWERVIBE_NAVIGATE' && typeof data.url === 'string' && data.url) {
        dismissAllModals();
        navigate(data.url);
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', handleSwMessage);
  }, [navigate, dismissAllModals]);

  // Keep verified artists inside the isolated Creator app shell (never show listener discovery/home routes)
  useEffect(() => {
    if (!authReady || !currentUser || !isVerifiedArtistForCreator || !isStandaloneArtistApp) return;
    const listenerOnlyRoutes = new Set([
      'home',
      'discover',
      'search',
      'library',
      'charts',
      'artists',
      'download',
      'founder',
    ]);
    if (listenerOnlyRoutes.has(currentRoute.route)) {
      standaloneInitialRoutedRef.current = true;
      navigate('/artistcreator?standalone=artist', { replace: true });
    }
  }, [authReady, currentUser, isVerifiedArtistForCreator, isStandaloneArtistApp, currentRoute.route, navigate]);

  // Deny browser / webapp pinch, wheel, and keyboard zoom everywhere
  useEffect(() => {
    const preventWheelZoom = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
      }
    };

    const preventKeyboardZoom = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && ['+', '=', '-', '_', '0'].includes(e.key)) {
        e.preventDefault();
      }
    };

    const preventGesture = (e: Event) => {
      e.preventDefault();
    };

    const preventMultiTouchZoom = (e: TouchEvent) => {
      if (e.touches.length > 1) {
        e.preventDefault();
      }
    };

    window.addEventListener('wheel', preventWheelZoom, { passive: false });
    window.addEventListener('keydown', preventKeyboardZoom, { passive: false });
    window.addEventListener('gesturestart', preventGesture, { passive: false });
    window.addEventListener('gesturechange', preventGesture, { passive: false });
    window.addEventListener('gestureend', preventGesture, { passive: false });
    document.addEventListener('touchmove', preventMultiTouchZoom, { passive: false });

    return () => {
      window.removeEventListener('wheel', preventWheelZoom);
      window.removeEventListener('keydown', preventKeyboardZoom);
      window.removeEventListener('gesturestart', preventGesture);
      window.removeEventListener('gesturechange', preventGesture);
      window.removeEventListener('gestureend', preventGesture);
      document.removeEventListener('touchmove', preventMultiTouchZoom);
    };
  }, []);

  // Keyboard shortcut: Cmd+K, Ctrl+K, or / opens quick search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setIsSearchOpen((prev) => !prev);
      } else if (
        e.key === '/' &&
        !['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)
      ) {
        e.preventDefault();
        setIsSearchOpen(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Capture runtime errors into a bounded local buffer for Admin System Health inspection
  useEffect(() => {
    const isBenignNoise = (msg: string, src?: string) => {
      const normalized = msg.toLowerCase();
      if (
        normalized.includes('resizeobserver loop') ||
        normalized.includes('aborterror') ||
        normalized.includes('the play() request was interrupted') ||
        normalized.includes('the operation was aborted') ||
        normalized === 'script error.'
      ) {
        return true;
      }
      if (src && (src.startsWith('chrome-extension://') || src.startsWith('moz-extension://'))) {
        return true;
      }
      return false;
    };

    const pushRuntimeError = (message: string, source: string) => {
      const cleanMessage = (message || '').trim();
      if (!cleanMessage || isBenignNoise(cleanMessage, source)) return;
      try {
        const key = 'lowervibe_runtime_errors_v1';
        const raw = localStorage.getItem(key);
        const existing = raw ? JSON.parse(raw) : [];
        const isoNow = new Date().toISOString();
        const entry = {
          id: `err-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          message: cleanMessage.slice(0, 240),
          source,
          time: isoNow,
          at: isoNow,
        };
        const next = [entry, ...(Array.isArray(existing) ? existing : [])].slice(0, 20);
        localStorage.setItem(key, JSON.stringify(next));
        window.dispatchEvent(new CustomEvent('lowervibe:runtime-error', { detail: entry }));
      } catch {}
    };

    const onError = (event: ErrorEvent) => {
      const candidate = event?.error ?? event?.message;
      if (isFirestoreInternalAssertionError(candidate)) {
        event.preventDefault();
        recoverFromFirestoreInternalAssertion();
        return;
      }
      if (event?.message) pushRuntimeError(event.message, event.filename || 'window.error');
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      if (event?.reason instanceof Error && event.reason.name === 'AbortError') return;
      if (isFirestoreInternalAssertionError(event?.reason)) {
        event.preventDefault();
        recoverFromFirestoreInternalAssertion();
        return;
      }
      const reason =
        event?.reason instanceof Error
          ? event.reason.message
          : typeof event?.reason === 'string'
          ? event.reason
          : 'Unhandled promise rejection';
      pushRuntimeError(reason, 'unhandledrejection');
    };

    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);

  // Record authenticated listener activity heartbeats for automatic comeback reminder digests
  useEffect(() => {
    if (!authReady || !currentUser?.id || !currentUser?.email) return;
    const optedIn =
      userSettings?.notifications?.productNewsPush !== false ||
      userSettings?.notifications?.newReleasesPush !== false;

    const ping = () => {
      void sendActivityHeartbeat({
        displayName: currentUser.name,
        language,
        followingArtistIds: currentUser.followingArtistIds || [],
        optedInEmailReminders: optedIn,
      });
    };
    ping();
    const timer = window.setInterval(ping, 30 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [
    authReady,
    currentUser?.id,
    currentUser?.email,
    currentUser?.name,
    language,
    userSettings?.notifications?.productNewsPush,
    userSettings?.notifications?.newReleasesPush,
  ]);

  // Initialize analytics when cookie consent permits
  useEffect(() => {
    if (getCookieConsent() !== 'essential') {
      void initFirebaseAnalytics();
    }
  }, []);

  // Sync per-route <title>, <meta description>, canonical, OG tags, JSON-LD, and analytics page_view
  useEffect(() => {
    if (currentRoute.route === 'artist_detail') {
      const slugParam = (currentRoute.params.slug || '').toLowerCase();
      const matchedArtist = artists.find(
        (a) =>
          (a.slug && a.slug.toLowerCase() === slugParam) ||
          a.id.toLowerCase() === slugParam ||
          (a.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-') === slugParam
      );
      if (matchedArtist) {
        const artistNameLower = (matchedArtist.name || '').toLowerCase();
        const artistTracksCount = tracks.filter(
          (t) =>
            !t.isDraft &&
            !t.isDeranked &&
            (t.artistId === matchedArtist.id ||
              (t.artistName || '').toLowerCase() === artistNameLower)
        ).length;
        applyArtistSeoMeta(matchedArtist, artistTracksCount);
        trackPageView(
          currentRoute.pathname,
          typeof document !== 'undefined' ? document.title : 'LOWERVIBE'
        );
      }
      return;
    }

    if (currentRoute.route === 'album_detail') {
      const albumIdParam = currentRoute.params.id || '';
      const matchedAlbum = albums.find((a) => a.id === albumIdParam && !a.isDraft);
      if (matchedAlbum) {
        const matchedArtist = artists.find((a) => a.id === matchedAlbum.artistId);
        const matchedTracks = tracks.filter(
          (t) =>
            !t.isDraft &&
            !t.isDeranked &&
            (t.albumId === matchedAlbum.id || (matchedAlbum.trackIds || []).includes(t.id))
        );
        applyAlbumSeoMeta(matchedAlbum, matchedTracks, matchedArtist);
        trackPageView(
          currentRoute.pathname,
          typeof document !== 'undefined' ? document.title : 'LOWERVIBE'
        );
      }
      return;
    }

    if (currentRoute.route === 'track_detail') {
      const trackIdParam = currentRoute.params.id || '';
      const matchedTrack = tracks.find(
        (t) => t.id === trackIdParam && !t.isDraft && !t.isDeranked
      );
      if (matchedTrack) {
        const matchedArtist = artists.find((a) => a.id === matchedTrack.artistId);
        applyTrackSeoMeta(matchedTrack, matchedArtist);
        trackPageView(
          currentRoute.pathname,
          typeof document !== 'undefined' ? document.title : 'LOWERVIBE'
        );
      }
      return;
    }

    applyRouteSeoMeta(currentRoute.route, currentRoute.searchQuery);
    trackPageView(currentRoute.pathname, typeof document !== 'undefined' ? document.title : 'LOWERVIBE');
  }, [
    currentRoute.route,
    currentRoute.pathname,
    currentRoute.searchQuery,
    currentRoute.params.slug,
    currentRoute.params.id,
    artists,
    albums,
    tracks,
  ]);

  const handleSelectArtist = useCallback(
    (artistId: string) => {
      if (!artistId || artistId === 'local-device-artist') return;
      const artist = artistsRef.current.find((a) => a.id === artistId);
      if (artist) {
        navigate(`/artists/${artist.slug || artist.id}`);
      } else {
        navigate(`/artists/${artistId}`);
      }
    },
    [navigate]
  );

  const handleOpenTrackDetails = useCallback(
    (track?: Track) => {
      if (track) {
        navigate(`/tracks/${track.id}`);
      } else if (currentTrackRef.current) {
        navigate(`/tracks/${currentTrackRef.current.id}`);
      } else if (tracksRef.current.length > 0) {
        navigate(`/tracks/${tracksRef.current[0].id}`);
      }
    },
    [navigate]
  );

  const handleOpenCurrentTrackDetails = useCallback(() => {
    handleOpenTrackDetails();
  }, [handleOpenTrackDetails]);

  useEffect(() => {
    if (authReady && currentRoute.route === 'download') {
      const timer = window.setTimeout(() => {
        window.dispatchEvent(new CustomEvent('lowervibe:open-install-prompt'));
      }, 60);
      return () => window.clearTimeout(timer);
    }
  }, [authReady, currentRoute.route]);

  useEffect(() => {
    const onAdminRoute = currentRoute.route === 'admin' || currentRoute.route === 'admin_dashboard';
    if (!onAdminRoute || !authReady || !currentUser) {
      setAssistantAdminRecord(null);
      setIsCheckingAssistantAdmin(false);
      return;
    }
    if (
      currentUser.email?.toLowerCase() === PRIMARY_ADMIN_EMAIL &&
      isVerifiedAdminGoogleSession()
    ) {
      setAssistantAdminRecord(null);
      setIsCheckingAssistantAdmin(false);
      return;
    }
    let active = true;
    setIsCheckingAssistantAdmin(true);
    fetchMyAssistantAdminRecord()
      .then((rec) => {
        if (active) setAssistantAdminRecord(rec);
      })
      .finally(() => {
        if (active) setIsCheckingAssistantAdmin(false);
      });
    return () => {
      active = false;
    };
  }, [currentRoute.route, authReady, currentUser?.id, currentUser?.email]);

  if (!authReady) {
    return null;
  }

  const isLegalDocRoute =
    currentRoute.route === 'terms' ||
    currentRoute.route === 'privacy' ||
    currentRoute.route === 'copyright' ||
    currentRoute.route === 'about';
  const isSignedOutThankYouRoute =
    currentRoute.route === 'thank_you' && !currentUser && !isGuestMode;
  const isMinimalPublicRoute = isLegalDocRoute || isSignedOutThankYouRoute;

  // Dedicated Standalone Administration Side (/administrationside, /administrationside/login, /administrationside/access-denied)
  if (currentRoute.route === 'admin_login') {
    return (
      <Suspense fallback={<AdminLoadingIntro message="Loading sign-in..." />}>
        <AdminLoginView />
      </Suspense>
    );
  }
  if (currentRoute.route === 'admin_access_denied') {
    return (
      <Suspense fallback={<AdminLoadingIntro message="Loading..." />}>
        <AdminAccessDeniedView />
      </Suspense>
    );
  }
  if (currentRoute.route === 'admin' || currentRoute.route === 'admin_dashboard') {
    const isHeadAdminUser =
      currentUser?.email?.toLowerCase() === PRIMARY_ADMIN_EMAIL &&
      isVerifiedAdminGoogleSession();
    if (isHeadAdminUser || (assistantAdminRecord && assistantAdminRecord.active)) {
      return (
        <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] p-4 sm:p-8 max-w-6xl mx-auto">
          <Suspense fallback={<AdminLoadingIntro message="Loading administration console..." />}>
            <AdminPortal
              onBackToExplore={() => navigate('/')}
              assistantRecord={isHeadAdminUser ? null : assistantAdminRecord}
            />
          </Suspense>
        </div>
      );
    }
    if (!currentUser) {
      return (
        <Suspense fallback={<AdminLoadingIntro message="Loading sign-in..." />}>
          <AdminLoginView />
        </Suspense>
      );
    }
    if (isCheckingAssistantAdmin) {
      return <AdminLoadingIntro message="Checking administrator credentials..." />;
    }
    return (
      <Suspense fallback={<AdminLoadingIntro message="Loading..." />}>
        <AdminAccessDeniedView />
      </Suspense>
    );
  }

  if (currentRoute.route === 'apk_google_auth') {
    return (
      <Suspense fallback={<PageLoader />}>
        <ApkGoogleAuthBridgeView />
      </Suspense>
    );
  }

  if (currentRoute.route === 'auth_action') {
    return (
      <Suspense fallback={<PageLoader />}>
        <AuthActionView />
      </Suspense>
    );
  }

  // Public exploration, listening, and offline Library device playback work immediately without forcing login;
  // private creator studio/account pages & explicit auth routes render AuthPortalView when signed out.
  const requiresSignedInView =
    currentRoute.route === 'studio' ||
    currentRoute.route === 'account';

  if (
    (!currentUser && !isGuestMode && requiresSignedInView) ||
    currentRoute.route === 'login' ||
    currentRoute.route === 'register' ||
    currentRoute.route === 'forgot_password'
  ) {
    const initialMode =
      currentRoute.route === 'register'
        ? 'register'
        : currentRoute.route === 'forgot_password'
        ? 'forgot_password'
        : 'login';

    return (
      <Suspense fallback={<PageLoader />}>
        <AuthPortalView
          initialMode={initialMode}
          onSuccess={() => {
            if (
              currentRoute.route === 'login' ||
              currentRoute.route === 'register' ||
              currentRoute.route === 'forgot_password'
            ) {
              navigate('/');
            }
          }}
        />
      </Suspense>
    );
  }

  // Dedicated signed-out entry for the isolated LOWERVIBE Creator app shell
  if (isStandaloneArtistApp && !currentUser && !creatorAuthRequested) {
    return (
      <div className="min-h-screen bg-[#0A0B0A] text-[#F4F5F2] flex items-center justify-center p-5">
        <div className="max-w-md w-full rounded-[28px] bg-[#141614] border border-white/10 p-7 text-center space-y-6 shadow-2xl">
          <div className="w-20 h-20 rounded-[22px] overflow-hidden mx-auto border border-white/15 bg-[#0A0B0A] shadow-xl">
            <img
              src="/icons/creator-icon.jpg"
              alt="LOWERVIBE Creator"
              draggable={false}
              className="w-full h-full object-cover"
            />
          </div>
          <div className="space-y-2">
            <p className="text-[11px] font-mono font-bold uppercase tracking-[0.18em] text-[#C6FF3D]">
              {'Verified Artists Only'}
            </p>
            <h1 className="text-2xl font-extrabold font-heading text-white tracking-tight">
              {'LOWERVIBE Creator'}
            </h1>
            <p className="text-xs sm:text-sm text-white/65 leading-relaxed">
              {'Sign in with your verified artist account to manage your music, analytics, profile, and payouts — isolated from the listener platform.'}
            </p>
          </div>
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => setCreatorAuthRequested(true)}
              className="w-full min-h-[48px] py-3 px-4 rounded-2xl bg-[#C6FF3D] text-[#0A0B0A] font-extrabold text-xs cursor-pointer hover:brightness-95 transition"
            >
              {'Sign in to Creator Studio'}
            </button>
            <button
              type="button"
              onClick={exitCreatorShell}
              className="w-full min-h-[44px] py-2.5 px-4 rounded-2xl bg-white/5 border border-white/10 text-white/75 font-semibold text-xs cursor-pointer hover:text-white transition"
            >
              {'Open Main LOWERVIBE Site'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Standalone LOWERVIBE Creator app gate: ONLY VERIFIED artists can access the Creator app shell
  if (isStandaloneArtistApp && currentUser && !isVerifiedArtistForCreator) {
    return (
      <div className="min-h-screen bg-[#0A0B0A] text-[#F4F5F2] flex items-center justify-center p-5">
        <div className="max-w-md w-full rounded-[28px] bg-[#141614] border border-white/10 p-7 text-center space-y-5 shadow-2xl">
          <div className="relative w-20 h-20 mx-auto">
            <div className="w-20 h-20 rounded-[22px] overflow-hidden border border-white/15 bg-[#0A0B0A] shadow-xl">
              <img
                src="/icons/creator-icon.jpg"
                alt="LOWERVIBE Creator"
                draggable={false}
                className="w-full h-full object-cover opacity-80"
              />
            </div>
            <span className="absolute -bottom-1.5 -right-1.5 w-8 h-8 rounded-full bg-[#141614] border border-[#C6FF3D]/50 text-[#C6FF3D] flex items-center justify-center shadow-lg">
              <Lock className="w-4 h-4" />
            </span>
          </div>
          <div className="space-y-1.5">
            <p className="text-[11px] font-mono font-bold uppercase tracking-[0.18em] text-[#C6FF3D]">
              {'LOWERVIBE Creator'}
            </p>
            <h1 className="text-xl font-extrabold font-heading text-white">
              {'Verified Artists Only'}
            </h1>
            <p className="text-xs sm:text-sm text-white/65 leading-relaxed">
              {isApprovedArtistAccount
                ? 'Your artist profile is approved, but LOWERVIBE Creator unlocks exclusively once your official Verified Artist badge is active. Complete your verification milestones in Artist Studio.'
                : 'The LOWERVIBE Creator app is restricted exclusively to verified artists. Apply for an artist profile and reach verified status to unlock access.'}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={() => {
                try {
                  sessionStorage.removeItem('lowervibe_creator_shell_v1');
                } catch {}
                setStandaloneGateBypassed(true);
                navigate('/artistcreator');
              }}
              className="flex-1 min-h-[44px] py-3 px-4 rounded-2xl bg-[#C6FF3D] text-[#0A0B0A] font-extrabold text-xs cursor-pointer"
            >
              {isApprovedArtistAccount
                ? 'View Verification Status'
                : currentUser.applicationStatus === 'pending'
                ? 'View Approval Status'
                : 'Apply as Artist'}
            </button>
            <button
              type="button"
              onClick={exitCreatorShell}
              className="flex-1 min-h-[44px] py-3 px-4 rounded-2xl bg-white/5 border border-white/10 text-white/80 font-semibold text-xs cursor-pointer"
            >
              {'Exit to Main Site'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const activeTab: MainTabType = (() => {
    switch (currentRoute.route) {
      case 'home':
      case 'charts':
        return 'home';
      case 'search':
      case 'discover':
      case 'artists':
      case 'artist_detail':
        return 'search';
      case 'library':
        return 'library';
      case 'studio':
        return 'upload';
      case 'account':
        return 'profile';
      default:
        return 'home';
    }
  })();

  const handleSelectTab = (tab: MainTabType) => {
    if (tab === 'admin') {
      if (
        currentUser?.email?.toLowerCase() !== PRIMARY_ADMIN_EMAIL ||
        !isVerifiedAdminGoogleSession()
      ) {
        navigate('/administrationside/access-denied');
        return;
      }
      navigate('/administrationside');
      return;
    }

    dismissAllModals();
    setIsPageTransitioning(true);

    if (tab === 'home') navigate('/');
    else if (tab === 'search' || tab === 'discover') navigate('/search');
    else if (tab === 'library') navigate('/library');
    else if (tab === 'upload' || tab === 'studio') navigate('/artistcreator');
    else if (tab === 'profile' || tab === 'account') navigate('/account');

    setTimeout(() => setIsPageTransitioning(false), 160);
  };

  const handleSelectCategory = (category: string) => {
    navigate(`/discover?genre=${encodeURIComponent(category)}`);
  };

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] flex flex-col font-sans transition-colors duration-200 selection:bg-[var(--accent)]/30 overflow-x-hidden">
      {isMinimalPublicRoute ? (
        <main
          key={currentRoute.pathname}
          className={`flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 pt-6 ${pageTransitionClass} ${
            isLanguageTransitioning ? 'lv-lang-refresh' : ''
          } ${
            isPlayerMounted && !isPlayerExiting ? 'pb-36' : 'pb-16'
          }`}
        >
          {isLegalDocRoute ? (
            <Suspense fallback={<PageLoader />}>
              <LegalPageView docType={currentRoute.route as 'terms' | 'privacy' | 'copyright' | 'about'} />
            </Suspense>
          ) : (
            <Suspense fallback={<PageLoader />}>
              <ThankYouView />
            </Suspense>
          )}
        </main>
      ) : (
        <>
          {/* Subtle route progress bar */}
          <div
            className={`fixed top-0 left-0 right-0 h-0.5 z-50 pointer-events-none transition-all duration-200 ease-out transform-gpu ${
              isPageTransitioning
                ? 'opacity-100 bg-gradient-to-r from-[var(--violet)] via-[var(--accent)] to-[var(--violet)] scale-x-100 origin-left'
                : 'opacity-0 scale-x-0 origin-left'
            }`}
          />

          {!(isStandaloneArtistApp && isVerifiedArtistForCreator) && (
            <StickyHeader
              onOpenSearch={() => setIsSearchOpen(true)}
              onOpenAccount={() => handleSelectTab('profile')}
              onLogoClick={() => navigate('/')}
            />
          )}

          <OfflineBanner />

          {/* Floating alert banner dock when user is scrolled past top banner slot (hidden in isolated Creator shell) */}
          {!(isStandaloneArtistApp && isVerifiedArtistForCreator) &&
            isScrolledPastBannerSlot &&
            visibleBanners.length > 0 && (
              <div className="sticky top-[calc(4rem+env(safe-area-inset-top,0px))] z-30 px-3 sm:px-6 pt-2 pointer-events-none">
                <div className="max-w-5xl mx-auto pointer-events-auto">
                  <LowervibeBanner
                    key={`floating-${visibleBanners[0].id}`}
                    id={visibleBanners[0].id}
                    type={visibleBanners[0].type}
                    title={visibleBanners[0].title}
                    message={visibleBanners[0].message}
                    artworkUrl={visibleBanners[0].artworkUrl}
                    actionLabel={visibleBanners[0].actionLabel}
                    actionRoute={visibleBanners[0].actionRoute}
                    dismissible={visibleBanners[0].dismissible}
                    tone={visibleBanners[0].tone}
                    category={visibleBanners[0].category}
                    compact
                    onAction={visibleBanners[0].onAction}
                    onDismiss={() => dismissBanner(visibleBanners[0].id)}
                    onNavigate={navigate}
                  />
                </div>
              </div>
            )}

          {/* Isolated LOWERVIBE Creator App Header (3-zone workspace header — zero main listener platform chrome) */}
          {isStandaloneArtistApp && isVerifiedArtistForCreator && (
            <header className="sticky top-0 z-40 bg-[#0A0B0A]/95 backdrop-blur-md border-b border-white/10 pt-[env(safe-area-inset-top,0px)]">
              <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => navigate('/artistcreator?standalone=artist')}
                  className="flex items-center gap-2.5 min-w-0 cursor-pointer shrink-0"
                >
                  <img
                    src="/icons/creator-icon.jpg"
                    alt="LOWERVIBE Creator"
                    draggable={false}
                    className="w-9 h-9 rounded-[11px] object-cover border border-white/15 shrink-0"
                  />
                  <div className="text-left leading-tight hidden sm:block">
                    <div className="text-sm font-extrabold text-white tracking-tight">
                      LOWERVIBE Creator
                    </div>
                    <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#C6FF3D]">
                      Verified Studio
                    </div>
                  </div>
                </button>

                <nav
                  aria-label="Creator navigation"
                  className="flex items-center gap-1 overflow-x-auto scrollbar-none"
                >
                  {[
                    {
                      label: 'Studio',
                      active:
                        currentRoute.route === 'studio' &&
                        searchParams.get('tab') !== 'withdrawals' &&
                        searchParams.get('tab') !== 'upload',
                      onClick: () => navigate('/artistcreator?standalone=artist'),
                    },
                    {
                      label: 'My Page',
                      active: currentRoute.route === 'artist_detail',
                      onClick: () => {
                        const targetId = creatorArtistProfile?.slug || creatorArtistProfile?.id || currentUser?.artistId;
                        if (targetId) navigate(`/artists/${targetId}?standalone=artist`);
                        else navigate('/artistcreator?standalone=artist');
                      },
                    },
                    {
                      label: 'Withdrawals',
                      active:
                        currentRoute.route === 'studio' &&
                        searchParams.get('tab') === 'withdrawals',
                      onClick: () => navigate('/artistcreator?standalone=artist&tab=withdrawals'),
                    },
                  ].map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={item.onClick}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer transition ${
                        item.active
                          ? 'bg-[#C6FF3D] text-[#0A0B0A] font-bold'
                          : 'text-white/70 hover:text-white hover:bg-white/10'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </nav>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => navigate('/artistcreator?standalone=artist&tab=upload')}
                    className="px-3.5 py-2 rounded-full bg-[#C6FF3D] text-[#0A0B0A] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer hover:brightness-95 transition whitespace-nowrap"
                  >
                    <UploadCloud className="w-3.5 h-3.5" />
                    <span className="hidden xs:inline">{'Upload'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={exitCreatorShell}
                    title="Exit to main LOWERVIBE site"
                    aria-label="Exit Creator mode"
                    className="w-9 h-9 rounded-full bg-white/5 border border-white/10 text-white/65 hover:text-white hover:bg-white/10 flex items-center justify-center cursor-pointer transition"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </header>
          )}

          {/* Terms update acknowledgment banner */}
          {currentUser && needTermsUpdateAck && (
            <div className="bg-[var(--surface)] border-b border-[var(--border)] px-4 py-2.5">
              <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 text-[var(--text)]">
                  <FileText className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                  <span>
                    {'We updated our '}
                    <button
                      type="button"
                      onClick={() => navigate('/terms')}
                      className="underline font-semibold hover:text-[var(--accent-text)] cursor-pointer"
                    >
                      {t('footer_terms', 'Terms of Service')}
                    </button>{' '}
                    {'and '}
                    <button
                      type="button"
                      onClick={() => navigate('/privacy')}
                      className="underline font-semibold hover:text-[var(--accent-text)] cursor-pointer"
                    >
                      {t('footer_privacy', 'Privacy Policy')}
                    </button>
                    .
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => acceptLatestTerms()}
                  className="px-3.5 py-1.5 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] font-bold text-xs cursor-pointer"
                >
                  {'Accept'}
                </button>
              </div>
            </div>
          )}

          {/* Main Content Container with interactive Pull-to-Refresh + dynamic Mini-Player clearance */}
          <PullToRefresh
            disabled={
              isOnboardingOpen ||
              isSearchOpen ||
              isAuthModalOpen ||
              authModalOpen ||
              Boolean(
                activeDetailTrack ||
                  activeShareTrack ||
                  activeShareArtist ||
                  activeSharePromo ||
                  selectedArtistModal
              )
            }
          >
            <main
              className={`flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-5 mb-0 transition-[padding] duration-200 ${
                isPlayerMounted && !isPlayerExiting ? 'pb-40 md:pb-28' : 'pb-20 md:pb-0'
              }`}
            >
              {!(isStandaloneArtistApp && isVerifiedArtistForCreator) && visibleBanners.length > 0 && (
                <div className="space-y-3 mb-5">
                  {visibleBanners.map((banner) => (
                    <LowervibeBanner
                      key={banner.id}
                      id={banner.id}
                      type={banner.type}
                      title={banner.title}
                      message={banner.message}
                      artworkUrl={banner.artworkUrl}
                      actionLabel={banner.actionLabel}
                      actionRoute={banner.actionRoute}
                      dismissible={banner.dismissible}
                      tone={banner.tone}
                      category={banner.category}
                      onAction={banner.onAction}
                      onDismiss={() => dismissBanner(banner.id)}
                      onNavigate={navigate}
                    />
                  ))}
                </div>
              )}

              <div
                key={currentRoute.pathname}
                className={`${pageTransitionClass} ${isLanguageTransitioning ? 'lv-lang-refresh' : ''}`}
              >
                <Suspense fallback={<PageLoader />}>
                  {currentRoute.route === 'home' && (
                    <OfflineBlurGate mode="browse">
                      <HomeView
                        onSelectArtist={handleSelectArtist}
                        onOpenTrackDetails={handleOpenTrackDetails}
                        onOpenLegal={openLegalModal}
                        onOpenStudio={() => handleSelectTab('upload')}
                        onSelectCategory={handleSelectCategory}
                      />
                    </OfflineBlurGate>
                  )}

                  {currentRoute.route === 'discover' && (
                    <OfflineBlurGate mode="browse">
                      <DiscoverView
                        onSelectArtist={handleSelectArtist}
                        onOpenTrackDetails={handleOpenTrackDetails}
                      />
                    </OfflineBlurGate>
                  )}

                  {currentRoute.route === 'artists' && (
                    <OfflineBlurGate mode="browse">
                      <ArtistsRosterView />
                    </OfflineBlurGate>
                  )}

                  {currentRoute.route === 'artist_detail' && (
                    <OfflineBlurGate mode="browse">
                      <ArtistPublicPageView />
                    </OfflineBlurGate>
                  )}

                  {currentRoute.route === 'album_detail' && (
                    <OfflineBlurGate mode="browse">
                      <AlbumPublicPageView />
                    </OfflineBlurGate>
                  )}

                  {currentRoute.route === 'track_detail' && (
                    <OfflineBlurGate mode="browse">
                      <TrackPublicPageView />
                    </OfflineBlurGate>
                  )}

                  {currentRoute.route === 'library' && (
                    <LibraryView onOpenTrackDetails={handleOpenTrackDetails} />
                  )}

                  {currentRoute.route === 'studio' && (
                    <OfflineBlurGate mode="studio">
                      <StudioView onOpenTrackDetails={handleOpenTrackDetails} />
                    </OfflineBlurGate>
                  )}

                  {currentRoute.route === 'account' && <AccountView />}

                  {currentRoute.route === 'search' && (
                    <SearchResultsView onOpenTrackDetails={handleOpenTrackDetails} />
                  )}

                  {currentRoute.route === 'charts' && (
                    <OfflineBlurGate mode="browse">
                      <ChartsPromoView
                        onOpenTrackDetails={handleOpenTrackDetails}
                        onSharePromo={setActiveSharePromo}
                      />
                    </OfflineBlurGate>
                  )}

                  {currentRoute.route === 'founder' && (
                    <OfflineBlurGate mode="browse">
                      <FounderProfileView />
                    </OfflineBlurGate>
                  )}

                  {currentRoute.route === 'thank_you' && <ThankYouView />}

                  {currentRoute.route === 'download' && (
                    <OfflineBlurGate mode="browse">
                      <DownloadAppView />
                    </OfflineBlurGate>
                  )}

                  {currentRoute.route === 'not_found' && <NotFoundView />}

                  {currentRoute.route === 'server_error' && <ServerErrorView />}
                </Suspense>
              </div>

              {!(isStandaloneArtistApp && isVerifiedArtistForCreator) && (
                <Footer onOpenLegal={openLegalModal} onNavigate={navigate} />
              )}
            </main>
          </PullToRefresh>

          {!(isStandaloneArtistApp && isVerifiedArtistForCreator) && (
            <>
              <BottomTabBar activeTab={activeTab} onSelectTab={handleSelectTab} />
              <StickyMobileCta isPlayerVisible={isPlayerMounted && !isPlayerExiting} />
            </>
          )}
        </>
      )}

      {isPlayerMounted && (
        <BottomPlayer
          key="pinned-bottom-player"
          onOpenDetails={handleOpenCurrentTrackDetails}
          onOpenArtist={handleSelectArtist}
          onOpenFullscreen={handleOpenFullscreenPlayer}
          onClosePlayer={handleCloseBottomPlayer}
          isExiting={isPlayerExiting}
          fallbackTrack={lastPlayerTrackRef.current}
        />
      )}

      <CookieBanner hasPlayerOffset={isPlayerMounted && !isPlayerExiting} />

      <ListeningBreakPrompt
        isOpen={isBreakPromptOpen}
        elapsedSeconds={breakPromptElapsedSeconds}
        hasPlayerOffset={isPlayerMounted && !isPlayerExiting}
        onTakeBreak={handleTakeListeningBreak}
        onContinueListening={handleContinueListening}
      />

      {/* Active Offline Save Progress Toast (Single or Batch Playlist/Catalog Sync) */}
      {(activeBatchDownload || activeDownload) && (
        <div
          className={`fixed right-4 sm:right-6 z-50 flex flex-col gap-2 transition-all duration-200 ${
            isPlayerMounted && !isPlayerExiting
              ? 'bottom-[calc(154px+env(safe-area-inset-bottom,0px))] md:bottom-24'
              : 'bottom-[calc(76px+env(safe-area-inset-bottom,0px))] md:bottom-6'
          }`}
        >
          {activeBatchDownload && (
            <div className="flex items-center gap-3 px-4 py-3 rounded-2xl bg-[var(--surface)] border border-[var(--border-strong)] text-[var(--text)] shadow-2xl animate-slideUp max-w-[300px]">
              <div className="w-9 h-9 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] flex items-center justify-center shrink-0">
                {activeBatchDownload.isComplete ? (
                  <CheckCircle2 className="w-5 h-5 stroke-[2.5]" />
                ) : (
                  <Download className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[var(--text)] truncate">
                    {activeBatchDownload.label}
                  </span>
                  <span className="text-[11px] font-mono font-bold text-[var(--accent-text)] tabular-nums shrink-0">
                    {activeBatchDownload.completed}/{activeBatchDownload.total}
                  </span>
                </div>
                <div className="text-[11px] text-[var(--text-muted)] truncate">
                  {activeBatchDownload.isComplete
                    ? activeBatchDownload.failed > 0
                      ? `${activeBatchDownload.completed - activeBatchDownload.failed} saved · ${activeBatchDownload.failed} failed`
                      : t('playlist_saved_offline', 'Saved offline')
                    : activeBatchDownload.currentTrackTitle}
                </div>
                <div className="w-full bg-[var(--surface-2)] rounded-full h-1 mt-1.5 overflow-hidden">
                  <div
                    className="bg-[var(--accent)] h-1 rounded-full transition-all duration-200"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round(
                          (activeBatchDownload.completed /
                            Math.max(1, activeBatchDownload.total)) *
                            100
                        )
                      )}%`,
                    }}
                  />
                </div>
              </div>
            </div>
          )}

          {activeDownload && (
            <div className="flex items-center gap-3 px-4 py-3 rounded-2xl bg-[var(--surface)] border border-[var(--border-strong)] text-[var(--text)] shadow-2xl animate-slideUp">
              <div className="w-9 h-9 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] flex items-center justify-center shrink-0">
                {activeDownload.isComplete ? (
                  <CheckCircle2 className="w-5 h-5 stroke-[2.5]" />
                ) : (
                  <Download className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0 pr-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-[var(--text)] truncate max-w-[160px]">
                    {activeDownload.trackTitle}
                  </span>
                  <span className="text-[11px] font-mono font-bold text-[var(--accent-text)] tabular-nums">
                    {activeDownload.isComplete ? t('saved', 'Saved') : `${activeDownload.progress}%`}
                  </span>
                </div>
                <div className="text-[11px] text-[var(--text-muted)] truncate max-w-[180px]">
                  {activeDownload.isComplete
                    ? 'Ready for offline listening'
                    : 'Saving track for offline play...'}
                </div>
                <div className="w-full bg-[var(--surface-2)] rounded-full h-1 mt-1.5 overflow-hidden">
                  <div
                    className="bg-[var(--accent)] h-1 rounded-full transition-all duration-200"
                    style={{ width: `${activeDownload.progress}%` }}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <Suspense fallback={null}>
        <GlobalSearchModal
          isOpen={isSearchOpen}
          onClose={() => setIsSearchOpen(false)}
          onSelectArtistProfile={handleSelectArtist}
        />

        <ArtistProfileModal
          artist={selectedArtistModal}
          onClose={() => setSelectedArtistModal(null)}
        />

        <TrackDetailDrawer
          track={activeDetailTrack}
          onClose={() => setActiveDetailTrack(null)}
        />

        <ShareModal
          track={activeShareTrack}
          artist={activeShareArtist}
          promoShare={activeSharePromo}
          onClose={() => {
            setActiveShareTrack(null);
            setActiveShareArtist(null);
            setActiveSharePromo(null);
          }}
        />

        <AuthModal
          isOpen={isAuthModalOpen || authModalOpen}
          initialTab={authModalTab}
          promptReason={authPromptReason}
          onClose={() => {
            closeAuthModal();
            closeAuthGateModal();
          }}
        />
      </Suspense>

      <ReauthModal />

      <CelebrationModal onGoToStudio={() => navigate('/artistcreator')} />

      <Suspense fallback={null}>
        <FullscreenPlayerModal />
      </Suspense>

      <FirstTimeTourModal
        isOpen={Boolean(
          !(isStandaloneArtistApp && isVerifiedArtistForCreator) &&
            currentUser &&
            !isOnboardingOpen &&
            !currentUser.hasCompletedTour &&
            !tourDismissedInSession &&
            (() => {
              try {
                const onboardedDone =
                  Boolean(currentUser.onboarded) ||
                  localStorage.getItem(`lowervibe_onboarded_${currentUser.id}`) === 'true';
                return (
                  onboardedDone &&
                  localStorage.getItem(`lowervibe_tour_completed_${currentUser.id}`) !== 'true'
                );
              } catch {
                return true;
              }
            })()
        )}
        onComplete={() => setTourDismissedInSession(true)}
      />

      <Suspense fallback={null}>
        <OnboardingModal
          isOpen={isOnboardingOpen}
          onComplete={() => setIsOnboardingOpen(false)}
        />

        <LegalModals />
      </Suspense>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <RouterProvider>
        <LanguageProvider>
          <ThemeProvider>
            <ToastProvider>
              <AuthProvider>
                <NotificationProvider>
                  <AudioProvider>
                    <OfflineQueueProvider>
                      <CrashRecoveryHandler />
                      <TapFeedbackLayer />
                      <InitialLoader />
                      <AppUpdateModal />
                      <PostUpdateGuideModal />
                      <PwaInstallPrompt />
                      <Suspense fallback={null}>
                        <CreatorInstallModal />
                      </Suspense>
                      <LogoutConfirmModal />
                      <AppContent />
                    </OfflineQueueProvider>
                  </AudioProvider>
                </NotificationProvider>
              </AuthProvider>
            </ToastProvider>
          </ThemeProvider>
        </LanguageProvider>
      </RouterProvider>
    </ErrorBoundary>
  );
}
