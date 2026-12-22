import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  DocumentData,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  Query,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { isVerifiedAdminGoogleSession } from '../services/authService';
import {
  auth,
  db,
  ensureFirestoreNetworkOnline,
  FIREBASE_PUBLIC_CONFIG,
  handleFirestoreError,
  isFirestoreInternalAssertionError,
  isFirestoreQuotaCooldownActive,
  isQuotaExceededError,
  markFirestoreQuotaExceeded,
  OperationType,
  recoverFromFirestoreInternalAssertion,
} from '../services/firebase';
import {
  isRunningInsideNativeAndroidApk,
  requestNativeAndroidNotificationPermission,
  subscribeNativeAndroidNetworkOnline,
  syncNativeAndroidNotifConfig,
  triggerNativeAndroidNotifSyncNow,
} from '../services/nativeAndroidBridge';
import {
  BannerVerificationRecord,
  NotificationCategory,
  NotificationItem,
  NotificationType,
  PayoutRequest,
  PlatformBanner,
} from '../types';
import { BannerVerificationInput, runBannerSystemCheckup } from '../utils/bannerVerifier';
import {
  initNotificationAudioUnlock,
  NotificationSoundVariant,
  playNotificationSound,
  sanitizeNotificationArtwork,
  sanitizeNotificationRoute,
  showDeviceNotification,
} from '../utils/notificationSound';
import {
  FcmRegistrationStatus,
  isWebPushSupported,
  registerFcmPushToken,
  subscribeForegroundFcmMessages,
  syncRegisteredFcmTokenMetadata,
  unregisterFcmPushToken,
} from '../services/fcmService';
import { useAuth } from './AuthContext';
import { useLanguage } from './LanguageContext';
import { useRouter } from './RouterContext';
import { useToast } from './ToastContext';

interface CreateNotificationInput {
  userId: string; // 'all' for broadcast or specific user ID
  userEmail?: string;
  type: NotificationType;
  category?: NotificationCategory;
  title: string;
  message: string;
  artworkUrl?: string;
  actionLabel?: string;
  actionRoute?: string;
  createdBy?: string;
  payoutRequestId?: string;
  payoutStatus?: PayoutRequest['status'];
}

export interface TransientBannerInput {
  id?: string;
  type: NotificationType;
  category?: NotificationCategory;
  title: string;
  message: string;
  artworkUrl?: string;
  actionLabel?: string;
  actionRoute?: string;
  dismissible?: boolean;
  tone?: 'light' | 'dark';
  onAction?: () => void;
}

export interface ActiveTransientBanner extends PlatformBanner {
  onAction?: () => void;
}

interface NotificationContextType {
  notifications: NotificationItem[];
  allBroadcastNotifications: NotificationItem[];
  unreadCount: number;
  pinnedNotificationIds: string[];
  isNotificationPinned: (id: string) => boolean;
  togglePinNotification: (id: string) => void;
  dismissNotification: (id: string) => void;
  clearDismissedNotifications: () => void;
  isNotificationRead: (item: NotificationItem) => boolean;
  markAsRead: (notificationId: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  sendNotification: (input: CreateNotificationInput) => Promise<NotificationItem | null>;
  pushLocalNotification: (input: {
    id?: string;
    type?: NotificationType;
    title: string;
    message: string;
    artworkUrl?: string;
    actionLabel?: string;
    actionRoute?: string;
    showBanner?: boolean;
    triggerDevicePush?: boolean;
  }) => NotificationItem;
  banners: PlatformBanner[];
  bannerVerifications: BannerVerificationRecord[];
  activePlatformBanners: ActiveTransientBanner[];
  visibleBanners: ActiveTransientBanner[];
  dismissBanner: (bannerId: string) => void;
  pushTransientBanner: (input: TransientBannerInput) => string;
  clearTransientBanner: (bannerId: string) => void;
  refreshBanners: (force?: boolean) => Promise<void>;
  verifyBannerDraft: (input: BannerVerificationInput) => BannerVerificationRecord;
  savePlatformBanner: (
    banner: Omit<PlatformBanner, 'id' | 'createdAt'> & { id?: string }
  ) => Promise<{ success: boolean; error?: string; verification?: BannerVerificationRecord }>;
  togglePlatformBanner: (bannerId: string, active: boolean) => Promise<void>;
  deletePlatformBanner: (bannerId: string) => Promise<void>;
  fcmStatus: FcmRegistrationStatus;
  fcmError: string | null;
  hasVapidKey: boolean;
  enablePushNotifications: () => Promise<{ ok: boolean; status: FcmRegistrationStatus; error?: string }>;
  disablePushNotifications: () => Promise<void>;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

const NOTIF_STORAGE_KEY = 'lowervibe_notifications_v1';
const BANNERS_STORAGE_KEY = 'lowervibe_platform_banners_v1';
const LAST_SEEN_TS_PREFIX = 'lowervibe_last_notif_seen_at_';
const ALERTED_IDS_STORAGE_KEY = 'lowervibe_alerted_notif_ids_v1';
const DISMISSED_BANNERS_KEY = 'lowervibe_dismissed_banners_v1';
const PINNED_NOTIFS_PREFIX = 'lowervibe_pinned_notifs_v1_';
const DISMISSED_NOTIFS_PREFIX = 'lowervibe_dismissed_notifs_v1_';

function loadAlertedNotifIds(): Set<string> {
  try {
    const raw = localStorage.getItem(ALERTED_IDS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return new Set(parsed.filter((x): x is string => typeof x === 'string'));
      }
    }
  } catch {}
  return new Set();
}

function saveAlertedNotifIds(ids: Set<string>): void {
  try {
    localStorage.setItem(ALERTED_IDS_STORAGE_KEY, JSON.stringify(Array.from(ids).slice(-250)));
  } catch {}
}

function mapSoundVariantForType(type: NotificationType): NotificationSoundVariant {
  switch (type) {
    case 'new_release':
      return 'release';
    case 'artist_approved':
    case 'withdrawal_status':
    case 'upload_completed':
      return 'reward';
    case 'account_security':
    case 'maintenance':
    case 'upload_failed':
    case 'artist_rejected':
      return 'alert';
    case 'new_follower':
    case 'playlist_update':
      return 'artist';
    case 'platform_announcement':
    case 'new_feature':
    case 'news':
      return 'admin';
    default:
      return 'default';
  }
}

function isStandaloneWebApp(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true ||
    window.location.search.includes('pwa=main') ||
    window.location.search.includes('standalone=artist')
  );
}

export function isEssentialNotificationType(type: NotificationType): boolean {
  return (
    type === 'account_security' ||
    type === 'maintenance' ||
    type === 'artist_approved' ||
    type === 'artist_pending' ||
    type === 'artist_rejected' ||
    type === 'upload_completed' ||
    type === 'upload_failed' ||
    type === 'withdrawal_status' ||
    type === 'system'
  );
}

function getDefaultRouteForNotification(type: NotificationType): string {
  const fallbackRouteByType: Record<NotificationType, string> = {
    new_release: '/discover',
    artist_approved: '/artistcreator',
    artist_pending: '/artistcreator',
    artist_rejected: '/artistcreator',
    upload_completed: '/artistcreator',
    upload_failed: '/artistcreator',
    withdrawal_status: '/artistcreator',
    new_follower: '/artists',
    playlist_update: '/library',
    account_security: '/account',
    maintenance: '/',
    new_feature: '/discover',
    platform_announcement: '/',
    news: '/discover',
    system: '/',
  };
  return fallbackRouteByType[type] || '/';
}

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser, userSettings, isArtist, isAdmin, authReady } = useAuth();
  const { language } = useLanguage();
  const { navigate } = useRouter();
  const { showToast } = useToast();

  const [firebaseAuthUid, setFirebaseAuthUid] = useState<string | null>(
    () => auth.currentUser?.uid || null
  );
  const hasVapidKey = isWebPushSupported();
  const [fcmStatus, setFcmStatus] = useState<FcmRegistrationStatus>(() => {
    if (!hasVapidKey) return 'unsupported';
    if (typeof Notification !== 'undefined' && Notification.permission === 'denied') return 'denied';
    return 'idle';
  });
  const [fcmError, setFcmError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseAuthUid(fbUser?.uid || null);
    });
    return () => unsub();
  }, []);

  const [allNotifications, setAllNotifications] = useState<NotificationItem[]>(() => {
    try {
      const saved = localStorage.getItem(NOTIF_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });
  const allNotificationsRef = useRef<NotificationItem[]>(allNotifications);

  const [platformBanners, setPlatformBanners] = useState<PlatformBanner[]>(() => {
    try {
      const saved = localStorage.getItem(BANNERS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const now = Date.now();
          return parsed.filter(
            (b: PlatformBanner) => !b.expiresAt || new Date(b.expiresAt).getTime() > now
          );
        }
      }
    } catch {}
    return [];
  });

  const [bannerVerifications, setBannerVerifications] = useState<BannerVerificationRecord[]>([]);
  const [transientBanners, setTransientBanners] = useState<ActiveTransientBanner[]>([]);
  const [dismissedBannerIds, setDismissedBannerIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(DISMISSED_BANNERS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  const userScopeId = currentUser?.id || 'guest';
  const [pinnedNotificationIds, setPinnedNotificationIds] = useState<string[]>([]);
  const [dismissedNotificationIds, setDismissedNotificationIds] = useState<string[]>([]);

  useEffect(() => {
    try {
      const rawPinned = localStorage.getItem(`${PINNED_NOTIFS_PREFIX}${userScopeId}`);
      setPinnedNotificationIds(rawPinned && Array.isArray(JSON.parse(rawPinned)) ? JSON.parse(rawPinned) : []);
    } catch {
      setPinnedNotificationIds([]);
    }
    try {
      const rawDismissed = localStorage.getItem(`${DISMISSED_NOTIFS_PREFIX}${userScopeId}`);
      setDismissedNotificationIds(
        rawDismissed && Array.isArray(JSON.parse(rawDismissed)) ? JSON.parse(rawDismissed) : []
      );
    } catch {
      setDismissedNotificationIds([]);
    }
  }, [userScopeId]);

  const isNotificationPinned = useCallback(
    (id: string) => pinnedNotificationIds.includes(id),
    [pinnedNotificationIds]
  );

  const togglePinNotification = useCallback(
    (id: string) => {
      setPinnedNotificationIds((prev) => {
        const exists = prev.includes(id);
        const next = exists ? prev.filter((item) => item !== id) : [id, ...prev].slice(0, 60);
        try {
          localStorage.setItem(`${PINNED_NOTIFS_PREFIX}${userScopeId}`, JSON.stringify(next));
        } catch {}
        return next;
      });
    },
    [userScopeId]
  );

  const dismissNotification = useCallback(
    (id: string) => {
      setPinnedNotificationIds((prev) => {
        const next = prev.filter((item) => item !== id);
        try {
          localStorage.setItem(`${PINNED_NOTIFS_PREFIX}${userScopeId}`, JSON.stringify(next));
        } catch {}
        return next;
      });
      setDismissedNotificationIds((prev) => {
        if (prev.includes(id)) return prev;
        const next = [id, ...prev].slice(0, 200);
        try {
          localStorage.setItem(`${DISMISSED_NOTIFS_PREFIX}${userScopeId}`, JSON.stringify(next));
        } catch {}
        return next;
      });
    },
    [userScopeId]
  );

  const clearDismissedNotifications = useCallback(() => {
    setDismissedNotificationIds([]);
    try {
      localStorage.removeItem(`${DISMISSED_NOTIFS_PREFIX}${userScopeId}`);
    } catch {}
  }, [userScopeId]);

  const knownIdsRef = useRef<Set<string>>(new Set());
  const knownBannerIdsRef = useRef<Set<string>>(new Set());
  const bannersInitialSyncedRef = useRef<boolean>(false);
  const initialLoadRef = useRef<boolean>(true);
  const soundEnabledRef = useRef<boolean>(userSettings.notifications.soundEnabled !== false);
  const pushPrefsRef = useRef(userSettings.notifications);
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;

  useEffect(() => {
    soundEnabledRef.current = userSettings.notifications.soundEnabled !== false;
    pushPrefsRef.current = userSettings.notifications;
  }, [userSettings.notifications]);

  useEffect(() => {
    return initNotificationAudioUnlock();
  }, []);

  const enablePushNotifications = useCallback(async () => {
    setFcmStatus('registering');
    setFcmError(null);
    const res = await registerFcmPushToken({
      userId: currentUser?.id,
      followingArtistIds: currentUser?.followingArtistIds || [],
      notifications: userSettings.notifications,
      language: 'en',
      requestPermission: true,
    });
    setFcmStatus(res.status);
    setFcmError(res.error || null);
    return { ok: res.ok, status: res.status, error: res.error };
  }, [currentUser?.id, currentUser?.followingArtistIds, userSettings.notifications, language]);

  const disablePushNotifications = useCallback(async () => {
    await unregisterFcmPushToken(currentUser?.id);
    setFcmStatus(hasVapidKey ? 'idle' : 'unsupported');
    setFcmError(null);
  }, [currentUser?.id, hasVapidKey]);

  // Silently register background Web Push whenever OS permission is granted (works for both signed-in listeners and guests)
  useEffect(() => {
    if (!hasVapidKey || typeof Notification === 'undefined') {
      setFcmStatus('unsupported');
      return;
    }
    if (Notification.permission === 'denied') {
      setFcmStatus('denied');
      return;
    }
    const anyPushEnabled =
      userSettings.notifications.newReleasesPush !== false ||
      userSettings.notifications.payoutUpdatesPush !== false ||
      userSettings.notifications.productNewsPush !== false ||
      Boolean(userSettings.notifications.likesFollowsPush) ||
      userSettings.notifications.playlistUpdatesPush !== false;

    if (Notification.permission === 'granted' && anyPushEnabled) {
      let cancelled = false;
      void registerFcmPushToken({
        userId: currentUser?.id,
        followingArtistIds: currentUser?.followingArtistIds || [],
        notifications: userSettings.notifications,
        language: 'en',
        requestPermission: false,
      }).then((res) => {
        if (!cancelled) {
          setFcmStatus(res.status);
          setFcmError(res.error || null);
        }
      });
      return () => {
        cancelled = true;
      };
    }
  }, [authReady, firebaseAuthUid, currentUser?.id, hasVapidKey]);

  // Keep followed artists, language, and push notification preferences synchronized on the active subscription
  useEffect(() => {
    if (fcmStatus !== 'registered') return;
    void syncRegisteredFcmTokenMetadata({
      userId: currentUser?.id,
      followingArtistIds: currentUser?.followingArtistIds || [],
      notifications: userSettings.notifications,
      language: 'en',
    });
  }, [fcmStatus, currentUser?.id, currentUser?.followingArtistIds, userSettings.notifications, language]);

  // Listen for foreground FCM Web Push messages when app is open
  useEffect(() => {
    let cleanup: (() => void) | null = null;
    let cancelled = false;
    void subscribeForegroundFcmMessages((payload) => {
      const title =
        payload.notification?.title || String(payload.data?.title || 'LOWERVIBE');
      const body =
        payload.notification?.body || String(payload.data?.body || 'New update on LOWERVIBE');
      const artworkUrl =
        payload.notification?.image ||
        (typeof payload.data?.artworkUrl === 'string' ? payload.data.artworkUrl : undefined);
      const clickUrl = typeof payload.data?.url === 'string' ? payload.data.url : undefined;

      showToast(body, 'info', {
        title,
        artworkUrl,
        duration: 5400,
        action: clickUrl
          ? {
              label: 'Open',
              onClick: () => navigateRef.current(clickUrl),
            }
          : undefined,
      });
      if (soundEnabledRef.current) {
        void playNotificationSound(payload.data?.type === 'new_release' ? 'artist' : 'admin');
      }
    }).then((unsub) => {
      if (cancelled) {
        unsub();
      } else {
        cleanup = unsub;
      }
    });
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [showToast]);

  useEffect(() => {
    allNotificationsRef.current = allNotifications;
    try {
      localStorage.setItem(NOTIF_STORAGE_KEY, JSON.stringify(allNotifications.slice(0, 100)));
    } catch {}
  }, [allNotifications]);

  useEffect(() => {
    try {
      localStorage.setItem(BANNERS_STORAGE_KEY, JSON.stringify(platformBanners.slice(0, 30)));
    } catch {}
  }, [platformBanners]);

  const dismissBanner = useCallback((bannerId: string) => {
    setTransientBanners((prev) => prev.filter((b) => b.id !== bannerId));
    setDismissedBannerIds((prev) => {
      if (prev.includes(bannerId)) return prev;
      const next = [bannerId, ...prev].slice(0, 60);
      try {
        localStorage.setItem(DISMISSED_BANNERS_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  const clearTransientBanner = useCallback((bannerId: string) => {
    setTransientBanners((prev) => prev.filter((b) => b.id !== bannerId));
  }, []);

  const pushTransientBanner = useCallback((input: TransientBannerInput): string => {
    const id = input.id || `transient-${Date.now()}`;
    const banner: ActiveTransientBanner = {
      id,
      type: input.type,
      category:
        input.category || (isEssentialNotificationType(input.type) ? 'essential' : 'promotional'),
      title: input.title,
      message: input.message,
      artworkUrl: input.artworkUrl,
      actionLabel: input.actionLabel,
      actionRoute: input.actionRoute,
      dismissible: input.dismissible ?? true,
      active: true,
      priority: 100,
      audience: 'all',
      tone: input.tone,
      createdAt: new Date().toISOString(),
      onAction: input.onAction,
    };
    setDismissedBannerIds((prev) => prev.filter((d) => d !== id));
    setTransientBanners((prev) => [banner, ...prev.filter((b) => b.id !== id)].slice(0, 3));
    return id;
  }, []);

  const applyLoadedBanners = useCallback(
    (loaded: PlatformBanner[]) => {
      setPlatformBanners(loaded);

      if (!bannersInitialSyncedRef.current) {
        bannersInitialSyncedRef.current = true;
        knownBannerIdsRef.current = new Set(loaded.map((b) => b.id));
        return;
      }

      const newlyPublished = loaded.filter(
        (b) => b.active && !knownBannerIdsRef.current.has(b.id)
      );
      knownBannerIdsRef.current = new Set(loaded.map((b) => b.id));

      const firstNew = newlyPublished[0];
      if (firstNew) {
        const isEssential =
          firstNew.category === 'essential' || isEssentialNotificationType(firstNew.type);
        const resolvedRoute =
          sanitizeNotificationRoute(firstNew.actionRoute) ||
          getDefaultRouteForNotification(firstNew.type);
        const safeArtwork = sanitizeNotificationArtwork(firstNew.artworkUrl);

        showToast(firstNew.message, isEssential ? 'info' : 'success', {
          title: firstNew.title,
          artworkUrl: safeArtwork,
          duration: 5200,
          action: firstNew.actionRoute
            ? {
                label: firstNew.actionLabel || 'Open',
                onClick: () => navigateRef.current(resolvedRoute),
              }
            : undefined,
        });
        if (soundEnabledRef.current) {
          void playNotificationSound(firstNew.type === 'new_release' ? 'artist' : 'admin');
        }

        // For guest / signed-out APK users (or instant banner-only broadcasts), also raise OS notification
        const alertedSet = loadAlertedNotifIds();
        const bannerAlertKey = `banner:${firstNew.id}`;
        if (!alertedSet.has(bannerAlertKey) && !auth.currentUser) {
          alertedSet.add(bannerAlertKey);
          saveAlertedNotifIds(alertedSet);
          const prefs = pushPrefsRef.current;
          const allowPush = isEssential
            ? prefs.payoutUpdatesPush !== false
            : prefs.productNewsPush !== false;
          if (allowPush) {
            void showDeviceNotification({
              title: firstNew.title,
              body: firstNew.message,
              url: resolvedRoute,
              image: safeArtwork,
              tag: `lv-banner-${firstNew.id}`,
              actionLabel: firstNew.actionLabel || 'Open',
            });
          }
        }
      }
    },
    [showToast]
  );

  const lastBannerFetchAtRef = useRef<number>(0);
  const bannerFetchInFlightRef = useRef<Promise<void> | null>(null);
  const BANNER_REFRESH_COOLDOWN_MS = 2 * 60 * 1000;

  const refreshBanners = useCallback(
    async (force = false) => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      if (!force && isFirestoreQuotaCooldownActive()) return;
      if (!force && Date.now() - lastBannerFetchAtRef.current < BANNER_REFRESH_COOLDOWN_MS) {
        return;
      }
      if (bannerFetchInFlightRef.current) {
        return bannerFetchInFlightRef.current;
      }

      const run = (async () => {
        try {
          lastBannerFetchAtRef.current = Date.now();
          const snap = await getDocs(query(collection(db, 'banners'), limit(25)));
          const now = Date.now();
          const loaded = snap.docs
            .map((d) => ({ ...d.data(), id: d.id } as PlatformBanner))
            .filter((b) => !b.expiresAt || new Date(b.expiresAt).getTime() > now)
            .sort(
              (a, b) =>
                (b.priority || 0) - (a.priority || 0) ||
                new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
            );
          applyLoadedBanners(loaded);
        } catch (err) {
          if (isQuotaExceededError(err)) {
            markFirestoreQuotaExceeded('banners');
          }
        } finally {
          bannerFetchInFlightRef.current = null;
        }
      })();

      bannerFetchInFlightRef.current = run;
      return run;
    },
    [applyLoadedBanners]
  );

  // Live banner listener + online/resume sync for instant Admin announcements (including offline -> online recovery)
  useEffect(() => {
    let unsubBanners = () => {};
    if (!isFirestoreQuotaCooldownActive()) {
      unsubBanners = onSnapshot(
        query(collection(db, 'banners'), limit(25)),
        (snap) => {
          const now = Date.now();
          const loaded = snap.docs
            .map((d) => ({ ...d.data(), id: d.id } as PlatformBanner))
            .filter((b) => !b.expiresAt || new Date(b.expiresAt).getTime() > now)
            .sort(
              (a, b) =>
                (b.priority || 0) - (a.priority || 0) ||
                new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
            );
          applyLoadedBanners(loaded);
        },
        (err) => {
          if (isFirestoreInternalAssertionError(err)) {
            recoverFromFirestoreInternalAssertion();
            return;
          }
          if (isQuotaExceededError(err)) {
            markFirestoreQuotaExceeded('banners');
          }
        }
      );
    } else {
      void refreshBanners(false);
    }

    const handleResume = () => {
      if (document.visibilityState === 'visible') {
        ensureFirestoreNetworkOnline();
        void refreshBanners(false);
      }
    };
    const handleOnline = () => {
      ensureFirestoreNetworkOnline();
      void refreshBanners(true);
    };

    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('online', handleOnline);
    const unsubNativeOnline = subscribeNativeAndroidNetworkOnline(handleOnline);

    return () => {
      unsubBanners();
      unsubNativeOnline();
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('online', handleOnline);
    };
  }, [refreshBanners, applyLoadedBanners]);

  // Sync Firebase credentials & preferences to Android background JobService so offline -> online APK alerts work even when closed
  useEffect(() => {
    if (!isRunningInsideNativeAndroidApk()) return;

    const pushNativeSync = async () => {
      const fbUser = auth.currentUser;
      let idToken = '';
      if (fbUser) {
        try {
          idToken = await fbUser.getIdToken(false);
        } catch {}
      }
      const userId = currentUser?.id || fbUser?.uid || '';
      const lastSeenKey = userId ? `${LAST_SEEN_TS_PREFIX}${userId}` : `${LAST_SEEN_TS_PREFIX}guest`;
      let lastSeenMs = 0;
      try {
        lastSeenMs = Number(localStorage.getItem(lastSeenKey) || '0') || 0;
      } catch {}

      syncNativeAndroidNotifConfig({
        projectId: FIREBASE_PUBLIC_CONFIG.projectId,
        apiKey: FIREBASE_PUBLIC_CONFIG.apiKey,
        databaseId: FIREBASE_PUBLIC_CONFIG.databaseId,
        userId,
        userEmail: currentUser?.email || fbUser?.email || '',
        idToken,
        refreshToken: fbUser?.refreshToken || '',
        isSignedIn: Boolean(fbUser),
        productNewsPush: userSettings.notifications.productNewsPush !== false,
        newReleasesPush: userSettings.notifications.newReleasesPush !== false,
        payoutUpdatesPush: userSettings.notifications.payoutUpdatesPush !== false,
        lastSeenMs,
        enabled: true,
      });
    };

    void pushNativeSync();
    const timer = window.setInterval(() => {
      void pushNativeSync();
    }, 10 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [authReady, firebaseAuthUid, currentUser?.id, currentUser?.email, userSettings.notifications]);

  // Prompt Android 13+ notification permission automatically inside the APK once ready
  const nativePermPromptedRef = useRef(false);
  useEffect(() => {
    if (!isRunningInsideNativeAndroidApk() || nativePermPromptedRef.current) return;
    nativePermPromptedRef.current = true;
    const t = window.setTimeout(() => {
      requestNativeAndroidNotificationPermission();
      triggerNativeAndroidNotifSyncNow();
    }, 1600);
    return () => window.clearTimeout(t);
  }, []);

  // One-time Banner Verification Audit History fetch (verified admin session)
  useEffect(() => {
    const fbUser = auth.currentUser;
    if (!authReady || !fbUser || !isVerifiedAdminGoogleSession(fbUser)) {
      setBannerVerifications([]);
      return;
    }
    if (isFirestoreQuotaCooldownActive()) return;

    let cancelled = false;
    getDocs(query(collection(db, 'bannerVerifications'), limit(40)))
      .then((snap) => {
        if (cancelled) return;
        const records = snap.docs
          .map((d) => ({ ...d.data(), id: d.id } as BannerVerificationRecord))
          .sort((a, b) => new Date(b.checkedAt || 0).getTime() - new Date(a.checkedAt || 0).getTime())
          .slice(0, 40);
        setBannerVerifications(records);
      })
      .catch((err) => {
        if (isQuotaExceededError(err)) {
          markFirestoreQuotaExceeded('bannerVerifications');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, firebaseAuthUid, currentUser?.email]);

  useEffect(() => {
    const fbUser = auth.currentUser;
    if (!authReady || !currentUser || !fbUser || fbUser.uid !== currentUser.id) {
      initialLoadRef.current = true;
      knownIdsRef.current = new Set();
      return;
    }

    const lastSeenKey = `${LAST_SEEN_TS_PREFIX}${currentUser.id}`;
    let lastSeenMs = 0;
    try {
      const rawTs = localStorage.getItem(lastSeenKey);
      if (rawTs) lastSeenMs = Number(rawTs) || 0;
      else localStorage.setItem(lastSeenKey, String(Date.now()));
    } catch {}

    const triggerAlertForItem = (item: NotificationItem) => {
      const isArtistUpdate = item.type === 'new_release';
      const prefs = pushPrefsRef.current;
      const isEssential = item.category === 'essential' || isEssentialNotificationType(item.type);

      if (!isEssential) {
        if (item.type === 'new_release' && prefs.newReleasesInApp === false) return;
        if (item.type === 'new_follower' && prefs.likesFollowsInApp === false) return;
        if (item.type === 'playlist_update' && prefs.playlistUpdatesInApp === false) return;
        if (
          (item.type === 'news' ||
            item.type === 'platform_announcement' ||
            item.type === 'new_feature') &&
          prefs.productNewsInApp === false
        ) {
          return;
        }
      }

      const resolvedRoute =
        sanitizeNotificationRoute(item.actionRoute) ||
        getDefaultRouteForNotification(item.type);
      const safeArtwork = sanitizeNotificationArtwork(item.artworkUrl);

      showToast(item.message, isEssential ? 'info' : 'success', {
        title: item.title,
        artworkUrl: safeArtwork,
        duration: 5400,
        action: {
          label: item.actionLabel || 'Open',
          onClick: () => navigateRef.current(resolvedRoute),
        },
      });

      if (
        isEssential ||
        item.type === 'platform_announcement' ||
        item.type === 'new_release' ||
        item.type === 'new_feature' ||
        isStandaloneWebApp()
      ) {
        pushTransientBanner({
          id: `notif-banner-${item.id}`,
          type: item.type,
          category: isEssential ? 'essential' : 'promotional',
          title: item.title,
          message: item.message,
          artworkUrl: safeArtwork,
          actionLabel: item.actionLabel || 'Open',
          actionRoute: resolvedRoute,
          dismissible: true,
        });
      }

      if (soundEnabledRef.current) {
        void playNotificationSound(mapSoundVariantForType(item.type));
      }

      const pushAllowed = isEssential
        ? prefs.payoutUpdatesPush !== false
        : isArtistUpdate
        ? prefs.newReleasesPush !== false
        : prefs.productNewsPush !== false;

      if (pushAllowed) {
        void showDeviceNotification({
          title: item.title,
          body: item.message,
          url: resolvedRoute,
          image: safeArtwork,
          tag: `lv-${item.id}`,
        });
      }
    };

    const userEmail = currentUser.email?.toLowerCase();
    const isItemForCurrentUser = (item: NotificationItem): boolean =>
      item.userId === 'all' ||
      item.userId === currentUser.id ||
      Boolean(item.userEmail && userEmail && item.userEmail.toLowerCase() === userEmail);

    const checkAndAlertLatest = (items: NotificationItem[], isFirstLoad: boolean) => {
      const alertedIds = loadAlertedNotifIds();
      const pendingAlerts = items
        .filter((item) => {
          if (!isItemForCurrentUser(item)) return false;
          if (alertedIds.has(item.id)) return false;
          const isUnread = !(item.readBy || []).includes(currentUser.id);
          if (!isUnread) return false;
          if (!isFirstLoad) return !knownIdsRef.current.has(item.id);
          if (lastSeenMs > 0) {
            const createdMs = new Date(item.createdAt).getTime();
            return createdMs > lastSeenMs && !knownIdsRef.current.has(item.id);
          }
          return false;
        })
        // Deliver chronological oldest -> newest (up to 5 unseen items) after reconnecting from offline
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
        .slice(-5);

      if (pendingAlerts.length > 0) {
        let newestMs = lastSeenMs;
        for (const alertItem of pendingAlerts) {
          alertedIds.add(alertItem.id);
          triggerAlertForItem(alertItem);
          const itemMs = new Date(alertItem.createdAt).getTime();
          if (Number.isFinite(itemMs) && itemMs > newestMs) {
            newestMs = itemMs;
          }
        }
        saveAlertedNotifIds(alertedIds);
        try {
          const nextSeen = Math.max(Date.now(), newestMs);
          localStorage.setItem(lastSeenKey, String(nextSeen));
          lastSeenMs = nextSeen;
        } catch {}
      }
    };

    const buckets = {
      broadcast: [] as NotificationItem[],
      personal: [] as NotificationItem[],
      byEmail: [] as NotificationItem[],
      adminAll: [] as NotificationItem[],
      local: [] as NotificationItem[],
    };

    let cancelled = false;
    const unsubs: Array<() => void> = [];

    const buildMergedNotifications = (localSource: NotificationItem[]): NotificationItem[] => {
      const map = new Map<string, NotificationItem>();
      localSource.forEach((n) => {
        if (n?.id && n.id.startsWith('local-')) {
          map.set(n.id, n);
        }
      });
      [...buckets.broadcast, ...buckets.personal, ...buckets.byEmail, ...buckets.adminAll].forEach(
        (n) => {
          if (n?.id) map.set(n.id, n);
        }
      );
      return Array.from(map.values()).sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    };

    const mergeAndPublish = () => {
      if (cancelled) return;
      const merged = buildMergedNotifications(allNotificationsRef.current);
      const isFirst = initialLoadRef.current;

      setAllNotifications((prev) => buildMergedNotifications(prev));
      checkAndAlertLatest(merged, isFirst);
      knownIdsRef.current = new Set(merged.map((i) => i.id));
      initialLoadRef.current = false;
    };

    const fetchSupplementalBuckets = () => {
      if (cancelled || isFirestoreQuotaCooldownActive()) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

      if (isVerifiedAdminGoogleSession(fbUser)) {
        getDocs(query(collection(db, 'notifications'), limit(100)))
          .then((snap) => {
            if (cancelled) return;
            buckets.adminAll = snap.docs.map((d) => ({ ...d.data(), id: d.id } as NotificationItem));
            mergeAndPublish();
          })
          .catch((err) => {
            if (isQuotaExceededError(err)) markFirestoreQuotaExceeded('notifications');
          });
      } else if (userEmail) {
        getDocs(query(collection(db, 'notifications'), where('userEmail', '==', userEmail), limit(30)))
          .then((snap) => {
            if (cancelled) return;
            buckets.byEmail = snap.docs.map((d) => ({ ...d.data(), id: d.id } as NotificationItem));
            mergeAndPublish();
          })
          .catch((err) => {
            if (isQuotaExceededError(err)) markFirestoreQuotaExceeded('notifications');
          });
      }
    };

    const subscribeIndexedWithFallback = (
      primaryQuery: Query<DocumentData>,
      fallbackQuery: Query<DocumentData>,
      assignBucket: (items: NotificationItem[]) => void
    ) => {
      let activeUnsub: () => void = () => {};
      let fellBack = false;
      let fallbackTimer: number | null = null;

      const attach = (q: Query<DocumentData>, isFallback: boolean) => {
        if (cancelled) return;
        activeUnsub = onSnapshot(
          q,
          (snap) => {
            if (cancelled) return;
            assignBucket(
              snap.docs.map((d) => ({ ...(d.data() as Record<string, unknown>), id: d.id } as NotificationItem))
            );
            mergeAndPublish();
          },
          (err) => {
            if (cancelled) return;
            if (isFirestoreInternalAssertionError(err)) {
              recoverFromFirestoreInternalAssertion();
              return;
            }
            const code = String((err as { code?: string })?.code || '').toLowerCase();
            if (!isFallback && !fellBack && code === 'failed-precondition') {
              fellBack = true;
              const prevUnsub = activeUnsub;
              activeUnsub = () => {};
              // Defer unsubscribe + re-subscribe outside Firestore's active watch callback
              fallbackTimer = window.setTimeout(() => {
                fallbackTimer = null;
                try {
                  prevUnsub();
                } catch {}
                if (!cancelled) {
                  attach(fallbackQuery, true);
                }
              }, 0);
              return;
            }
            if (isQuotaExceededError(err)) {
              markFirestoreQuotaExceeded('notifications');
            }
          }
        );
      };

      attach(primaryQuery, false);
      unsubs.push(() => {
        if (fallbackTimer !== null) {
          window.clearTimeout(fallbackTimer);
          fallbackTimer = null;
        }
        try {
          activeUnsub();
        } catch {}
      });
    };

    if (!isFirestoreQuotaCooldownActive()) {
      if (isVerifiedAdminGoogleSession(fbUser)) {
        subscribeIndexedWithFallback(
          query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(80)),
          query(collection(db, 'notifications'), limit(120)),
          (items) => {
            buckets.adminAll = items;
          }
        );
      } else {
        // Real-time live listener for all-user Admin broadcasts (instant delivery online + automatic catch-up on reconnect)
        subscribeIndexedWithFallback(
          query(
            collection(db, 'notifications'),
            where('userId', '==', 'all'),
            orderBy('createdAt', 'desc'),
            limit(30)
          ),
          query(collection(db, 'notifications'), where('userId', '==', 'all'), limit(150)),
          (items) => {
            buckets.broadcast = items;
          }
        );

        // Real-time live listener for personal targeted alerts
        subscribeIndexedWithFallback(
          query(
            collection(db, 'notifications'),
            where('userId', '==', currentUser.id),
            orderBy('createdAt', 'desc'),
            limit(30)
          ),
          query(collection(db, 'notifications'), where('userId', '==', currentUser.id), limit(100)),
          (items) => {
            buckets.personal = items;
          }
        );

        fetchSupplementalBuckets();
      }
    }

    const handleNetworkRecover = () => {
      ensureFirestoreNetworkOnline();
      fetchSupplementalBuckets();
    };
    const handleVisibilityRecover = () => {
      if (document.visibilityState === 'visible') {
        ensureFirestoreNetworkOnline();
        fetchSupplementalBuckets();
      }
    };

    window.addEventListener('online', handleNetworkRecover);
    document.addEventListener('visibilitychange', handleVisibilityRecover);
    const unsubNativeOnline = subscribeNativeAndroidNetworkOnline(handleNetworkRecover);

    return () => {
      cancelled = true;
      window.removeEventListener('online', handleNetworkRecover);
      document.removeEventListener('visibilitychange', handleVisibilityRecover);
      unsubNativeOnline();
      unsubs.forEach((u) => u());
    };
  }, [authReady, firebaseAuthUid, currentUser?.id, currentUser?.email, showToast, pushTransientBanner]);

  const notifications = useMemo(() => {
    if (!currentUser) return [];
    const userEmail = currentUser.email?.toLowerCase();
    const prefs = userSettings.notifications;
    const dismissedSet = new Set(dismissedNotificationIds);
    const pinnedSet = new Set(pinnedNotificationIds);

    return allNotifications
      .filter((item) => {
        if (dismissedSet.has(item.id) && !pinnedSet.has(item.id)) return false;
        const targeted =
          item.userId === 'all' ||
          item.userId === currentUser.id ||
          Boolean(item.userEmail && userEmail && item.userEmail.toLowerCase() === userEmail);
        if (!targeted) return false;

        const isEssential = item.category === 'essential' || isEssentialNotificationType(item.type);
        if (isEssential) return true;

        if (item.type === 'new_release' && prefs.newReleasesInApp === false) return false;
        if (item.type === 'new_follower' && prefs.likesFollowsInApp === false) return false;
        if (item.type === 'playlist_update' && prefs.playlistUpdatesInApp === false) return false;
        if (
          (item.type === 'news' ||
            item.type === 'platform_announcement' ||
            item.type === 'new_feature') &&
          prefs.productNewsInApp === false
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aPinned = pinnedSet.has(a.id) ? 1 : 0;
        const bPinned = pinnedSet.has(b.id) ? 1 : 0;
        if (aPinned !== bPinned) return bPinned - aPinned;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  }, [allNotifications, currentUser, userSettings.notifications, dismissedNotificationIds, pinnedNotificationIds]);

  const allBroadcastNotifications = useMemo(
    () =>
      allNotifications
        .filter((item) => item.userId === 'all')
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [allNotifications]
  );

  const isNotificationRead = (item: NotificationItem): boolean => {
    if (!currentUser) return true;
    return Array.isArray(item.readBy) && item.readBy.includes(currentUser.id);
  };

  const unreadCount = useMemo(() => {
    if (!currentUser) return 0;
    return notifications.filter((item) => !isNotificationRead(item)).length;
  }, [notifications, currentUser]);

  const markAsRead = async (notificationId: string) => {
    if (!currentUser) return;
    setAllNotifications((prev) =>
      prev.map((item) =>
        item.id === notificationId
          ? {
              ...item,
              readBy: item.readBy?.includes(currentUser.id)
                ? item.readBy
                : [...(item.readBy || []), currentUser.id],
            }
          : item
      )
    );
    if (notificationId.startsWith('local-')) return;
    try {
      await updateDoc(doc(db, 'notifications', notificationId), {
        readBy: arrayUnion(currentUser.id),
      });
    } catch (err) {
      if (!isQuotaExceededError(err)) {
        console.warn('Mark notification read note:', err);
      }
    }
  };

  const markAllAsRead = async () => {
    if (!currentUser) return;
    const unreadItems = notifications.filter((n) => !isNotificationRead(n));
    if (unreadItems.length === 0) return;

    const unreadSet = new Set(unreadItems.map((n) => n.id));
    setAllNotifications((prev) =>
      prev.map((item) =>
        unreadSet.has(item.id)
          ? {
              ...item,
              readBy: item.readBy?.includes(currentUser.id)
                ? item.readBy
                : [...(item.readBy || []), currentUser.id],
            }
          : item
      )
    );

    const remoteUnread = unreadItems.filter((item) => !item.id.startsWith('local-'));
    if (remoteUnread.length === 0) return;
    try {
      const batch = writeBatch(db);
      remoteUnread.forEach((item) => {
        batch.update(doc(db, 'notifications', item.id), {
          readBy: arrayUnion(currentUser.id),
        });
      });
      await batch.commit();
    } catch (err) {
      if (!isQuotaExceededError(err)) {
        console.warn('Mark all notifications read note:', err);
      }
    }
  };

  const sendNotification = async (
    input: CreateNotificationInput
  ): Promise<NotificationItem | null> => {
    const notifId = `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const category: NotificationCategory =
      input.category || (isEssentialNotificationType(input.type) ? 'essential' : 'promotional');
    const safeArtwork = sanitizeNotificationArtwork(input.artworkUrl);
    const safeActionRoute = sanitizeNotificationRoute(input.actionRoute);

    const newItem: NotificationItem = {
      id: notifId,
      userId: input.userId,
      ...(input.userEmail ? { userEmail: input.userEmail.toLowerCase() } : {}),
      type: input.type,
      category,
      title: input.title.trim().slice(0, 140),
      message: input.message.trim().slice(0, 600),
      ...(safeArtwork ? { artworkUrl: safeArtwork } : {}),
      ...(input.actionLabel?.trim() ? { actionLabel: input.actionLabel.trim().slice(0, 40) } : {}),
      readBy: [],
      createdAt: new Date().toISOString(),
      createdBy: input.createdBy || currentUser?.email || 'system',
      ...(safeActionRoute ? { actionRoute: safeActionRoute } : {}),
      ...(input.payoutRequestId ? { payoutRequestId: input.payoutRequestId } : {}),
      ...(input.payoutStatus ? { payoutStatus: input.payoutStatus } : {}),
    };

    knownIdsRef.current.add(notifId);
    setAllNotifications((prev) => [newItem, ...prev]);

    try {
      await setDoc(doc(db, 'notifications', notifId), newItem);
      return newItem;
    } catch (err) {
      console.warn('Send notification write note:', err);
      return newItem;
    }
  };

  const pushLocalNotification = useCallback(
    (input: {
      id?: string;
      type?: NotificationType;
      title: string;
      message: string;
      artworkUrl?: string;
      actionLabel?: string;
      actionRoute?: string;
      showBanner?: boolean;
      triggerDevicePush?: boolean;
    }): NotificationItem => {
      const notifId = input.id
        ? input.id.startsWith('local-')
          ? input.id
          : `local-${input.id}`
        : `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const safeArtwork = sanitizeNotificationArtwork(input.artworkUrl);
      const resolvedRoute = sanitizeNotificationRoute(input.actionRoute) || '/';
      const notifType: NotificationType = input.type || 'platform_announcement';

      const item: NotificationItem = {
        id: notifId,
        userId: currentUser?.id || 'all',
        type: notifType,
        category: 'promotional',
        title: input.title.trim().slice(0, 140),
        message: input.message.trim().slice(0, 600),
        ...(safeArtwork ? { artworkUrl: safeArtwork } : {}),
        ...(input.actionLabel ? { actionLabel: input.actionLabel.slice(0, 40) } : {}),
        readBy: [],
        createdAt: new Date().toISOString(),
        createdBy: 'lowervibe-cadence',
        actionRoute: resolvedRoute,
      };

      knownIdsRef.current.add(notifId);
      setAllNotifications((prev) => [item, ...prev.filter((n) => n.id !== notifId)].slice(0, 100));

      showToast(item.message, 'info', {
        title: item.title,
        artworkUrl: safeArtwork,
        duration: 5600,
        action: {
          label: item.actionLabel || 'Listen',
          onClick: () => navigateRef.current(resolvedRoute),
        },
      });

      if (input.showBanner !== false) {
        pushTransientBanner({
          id: `notif-banner-${notifId}`,
          type: notifType,
          category: 'promotional',
          title: item.title,
          message: item.message,
          artworkUrl: safeArtwork,
          actionLabel: item.actionLabel || 'Explore',
          actionRoute: resolvedRoute,
          dismissible: true,
        });
      }

      if (soundEnabledRef.current) {
        void playNotificationSound('admin');
      }

      if (input.triggerDevicePush !== false) {
        void showDeviceNotification({
          title: item.title,
          body: item.message,
          url: resolvedRoute,
          image: safeArtwork,
          tag: `lv-${notifId}`,
          actionLabel: item.actionLabel || 'Listen',
          renotify: true,
        });
      }

      return item;
    },
    [currentUser?.id, pushTransientBanner, showToast]
  );

  const activePlatformBanners = useMemo<ActiveTransientBanner[]>(() => {
    const allowPromo = userSettings.notifications.promotionalBanners !== false;
    const isCreatorAppMode =
      typeof window !== 'undefined' && window.location.search.includes('standalone=artist');
    const roleAudience = isArtist || isAdmin || isCreatorAppMode ? 'artists' : 'listeners';

    const activeRemote = platformBanners.filter((b) => {
      if (!b.active) return false;
      if (!isAdmin && b.audience && b.audience !== 'all' && b.audience !== roleAudience) {
        return false;
      }
      const isEssential = b.category === 'essential' || isEssentialNotificationType(b.type);
      if (!isEssential && !allowPromo) return false;
      return true;
    });

    const combined: ActiveTransientBanner[] = [...transientBanners, ...activeRemote];
    return combined.sort((a, b) => {
      const aEss = a.category === 'essential' || isEssentialNotificationType(a.type) ? 1 : 0;
      const bEss = b.category === 'essential' || isEssentialNotificationType(b.type) ? 1 : 0;
      if (aEss !== bEss) return bEss - aEss;
      return (b.priority || 0) - (a.priority || 0);
    });
  }, [
    platformBanners,
    transientBanners,
    userSettings.notifications.promotionalBanners,
    isArtist,
    isAdmin,
  ]);

  const visibleBanners = useMemo<ActiveTransientBanner[]>(() => {
    return activePlatformBanners
      .filter((b) => !b.dismissible || !dismissedBannerIds.includes(b.id))
      .slice(0, 2);
  }, [activePlatformBanners, dismissedBannerIds]);

  const verifyBannerDraft = useCallback(
    (input: BannerVerificationInput): BannerVerificationRecord => {
      return runBannerSystemCheckup(input, platformBanners, currentUser?.email || 'admin');
    },
    [platformBanners, currentUser?.email]
  );

  const savePlatformBanner = async (
    banner: Omit<PlatformBanner, 'id' | 'createdAt'> & { id?: string }
  ): Promise<{ success: boolean; error?: string; verification?: BannerVerificationRecord }> => {
    const id = banner.id || `banner-${Date.now()}`;
    const resolvedCategory =
      banner.category || (isEssentialNotificationType(banner.type) ? 'essential' : 'promotional');

    const verification = runBannerSystemCheckup(
      {
        bannerId: id,
        type: banner.type,
        category: resolvedCategory,
        title: banner.title,
        message: banner.message,
        audience: banner.audience,
        actionLabel: banner.actionLabel,
        actionRoute: banner.actionRoute,
        artworkUrl: banner.artworkUrl,
        dismissible: banner.dismissible,
        tone: banner.tone,
        active: banner.active,
      },
      platformBanners,
      currentUser?.email || 'admin'
    );

    // Record verification run in immutable history ledger
    setBannerVerifications((prev) => [verification, ...prev].slice(0, 60));
    try {
      await setDoc(doc(db, 'bannerVerifications', verification.id), verification);
    } catch (auditErr) {
      handleFirestoreError(auditErr, OperationType.CREATE, `bannerVerifications/${verification.id}`);
    }

    if (!verification.passed) {
      return {
        success: false,
        error: verification.summary,
        verification,
      };
    }

    const nowIso = new Date().toISOString();
    const docData: PlatformBanner = {
      ...banner,
      id,
      category: resolvedCategory,
      active: banner.active !== false,
      createdAt: nowIso,
      createdBy: currentUser?.email || 'admin',
      lastVerificationId: verification.id,
      verificationScore: verification.score,
      verificationTotal: verification.totalChecks,
      verificationPassed: true,
      verificationSummary: verification.summary,
      autoPublishedAt: nowIso,
    };
    try {
      await setDoc(doc(db, 'banners', id), docData, { merge: true });
      return { success: true, verification };
    } catch (err: unknown) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Could not save banner.',
        verification,
      };
    }
  };

  const togglePlatformBanner = async (bannerId: string, active: boolean) => {
    try {
      await updateDoc(doc(db, 'banners', bannerId), { active });
    } catch {}
  };

  const deletePlatformBanner = async (bannerId: string) => {
    try {
      await deleteDoc(doc(db, 'banners', bannerId));
    } catch {}
  };

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        allBroadcastNotifications,
        unreadCount,
        pinnedNotificationIds,
        isNotificationPinned,
        togglePinNotification,
        dismissNotification,
        clearDismissedNotifications,
        isNotificationRead,
        markAsRead,
        markAllAsRead,
        sendNotification,
        pushLocalNotification,
        banners: platformBanners,
        bannerVerifications,
        activePlatformBanners,
        visibleBanners,
        dismissBanner,
        pushTransientBanner,
        clearTransientBanner,
        refreshBanners,
        verifyBannerDraft,
        savePlatformBanner,
        togglePlatformBanner,
        deletePlatformBanner,
        fcmStatus,
        fcmError,
        hasVapidKey,
        enablePushNotifications,
        disablePushNotifications,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
};

export const useNotifications = () => {
  const context = useContext(NotificationContext);
  if (!context) throw new Error('useNotifications must be used within a NotificationProvider');
  return context;
};
