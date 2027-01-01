import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  browserLocalPersistence,
  getRedirectResult,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  onAuthStateChanged,
  setPersistence,
  signInWithCredential,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { LEGAL_CONFIG } from '../config/legalConfig';
import {
  adminGoogleAuthProvider,
  auth,
  db,
  formatFirebaseError,
  googleAuthProvider,
  isFirestoreInternalAssertionError,
  isFirestoreQuotaCooldownActive,
  isQuotaExceededError,
  markFirestoreQuotaExceeded,
  recoverFromFirestoreInternalAssertion,
} from '../services/firebase';
import { durableSetDoc, durableUpdateDoc, flushPendingSyncOperations } from '../services/reliableSync';
import {
  changeUserPassword,
  checkEmailVerifiedNow,
  checkHandleAvailability,
  claimHandleRecord,
  deleteCurrentUserAccount,
  detectCurrentSessionRecord,
  extractAuthErrorCode,
  isVerifiedAdminGoogleSession,
  linkGoogleAccount,
  loginUserAccount,
  mapFirebaseAuthError,
  PRIMARY_ADMIN_EMAIL,
  reauthenticateUser,
  registerUserAccount,
  resendVerificationEmail,
  sendPasswordReset,
  syncUserRecord,
  unlinkSignInProvider,
  updateUserProfileFields,
} from '../services/authService';
import { triggerLoginDetector } from '../services/emailService';
import {
  consumeNativeGoogleAuthResult,
  hasNativeExternalGoogleLogin,
  NativeGoogleAuthResultPayload,
  startNativeGoogleLogin,
  subscribeNativeGoogleAuthResult,
} from '../services/nativeAndroidBridge';
import {
  ArtistApplication,
  DEFAULT_USER_SETTINGS,
  PayoutRecord,
  Playlist,
  User,
  UserRole,
  UserSettings,
} from '../types';
import { DEFAULT_AVATAR_SVG, DEFAULT_ARTWORK_SVG, DEFAULT_BANNER_SVG } from '../utils/artworkFallback';
import {
  ARTIST_AUTO_APPROVAL_DELAY_MS,
  evaluateArtistApplicationCompleteness,
  resolveDemoUrlFromApplication,
  resolveSubmittedAtMillis,
} from '../utils/artistApplicationUtils';
import { setBatterySaverMode } from '../utils/batterySaver';
import { LANG_STORAGE_KEY, useLanguage } from './LanguageContext';
import { THEME_MODE_KEY, useTheme } from './ThemeContext';
import { useToast } from './ToastContext';

interface AuthContextType {
  currentUser: User | null;
  firebaseProviders: string[];
  emailVerified: boolean;
  isGuestMode: boolean;
  isAuthenticated: boolean;
  isArtist: boolean;
  isAdmin: boolean;
  authReady: boolean;

  // Settings (persisted to users/{uid}/settings/preferences)
  userSettings: UserSettings;
  updateUserSettings: (partial: Partial<{
    playback: Partial<UserSettings['playback']>;
    dataSaver: Partial<UserSettings['dataSaver']>;
    notifications: Partial<UserSettings['notifications']>;
    privacy: Partial<UserSettings['privacy']>;
    appearance: Partial<UserSettings['appearance']>;
  }>) => Promise<void>;

  // Guest browsing toggle
  enterGuestMode: () => void;
  exitGuestMode: () => void;

  // Real Email / Password / Google Auth
  loginWithEmail: (
    email: string,
    password: string,
    rememberMe?: boolean
  ) => Promise<{ success: boolean; error?: string; errorCode?: string; needsVerification?: boolean }>;
  registerWithEmail: (
    name: string,
    email: string,
    password: string,
    role?: UserRole,
    extra?: {
      bio?: string;
      handle?: string;
      country?: string;
      gender?: 'male' | 'female' | 'non-binary' | 'prefer_not_to_say';
      age?: number;
      preferredGenres?: string[];
      favoriteArtistIds?: string[];
      onboarded?: boolean;
      termsAccepted?: boolean;
      artistId?: string;
      avatar?: string;
      application?: Omit<ArtistApplication, 'id' | 'status' | 'submittedAt'>;
    }
  ) => Promise<{ success: boolean; error?: string; errorCode?: string; user?: User; needsVerification?: boolean }>;
  signInWithGoogle: (termsAccepted?: boolean) => Promise<{ success: boolean; error?: string; errorCode?: string }>;
  resetPassword: (email: string, language?: 'en') => Promise<{ success: boolean; message: string }>;
  resendVerification: () => Promise<{ success: boolean; error?: string; customSmtpHandled?: boolean }>;
  refreshEmailVerification: () => Promise<{ verified: boolean; error?: string }>;
  refreshUserProfile: () => Promise<boolean>;
  acceptLatestTerms: () => Promise<void>;
  needTermsUpdateAck: boolean;

  // Account & Security Actions
  updateHandleWithCooldown: (newHandle: string) => Promise<{ success: boolean; error?: string }>;
  changePassword: (newPassword: string) => Promise<{ success: boolean; error?: string }>;
  linkGoogle: () => Promise<{ success: boolean; error?: string }>;
  unlinkProvider: (providerId: string) => Promise<{ success: boolean; error?: string }>;
  signOutOtherSessions: () => Promise<void>;
  deleteAccount: () => Promise<{ success: boolean; error?: string }>;
  upgradeListenerToArtist: (stageName?: string, country?: string) => Promise<{ success: boolean; artistId?: string; error?: string }>;

  // Reauthentication Modal Hook
  reauthPromptOpen: boolean;
  reauthPromptReason: string | null;
  requireReauth: (reason: string) => Promise<boolean>;
  submitReauth: (opts: { password?: string; useGoogle?: boolean }) => Promise<{ success: boolean; error?: string }>;
  cancelReauth: () => void;

  // Dedicated Admin Auth (Google Login Auth strictly for odulamw@gmail.com)
  signInAdminWithGoogle: () => Promise<{ success: boolean; error?: string; errorCode?: string }>;
  adminLogin: (password: string) => Promise<{ success: boolean; error?: string; errorCode?: string }>;
  adminInitialize: (password: string) => Promise<{ success: boolean; error?: string; errorCode?: string }>;

  logout: () => Promise<void>;
  isLogoutConfirmOpen: boolean;
  requestLogout: (onAfterConfirm?: () => void) => void;
  confirmLogout: () => Promise<void>;
  cancelLogout: () => void;
  toggleLikeTrack: (trackId: string) => void;
  toggleLikeArtist: (artistId: string) => void;
  toggleFollowArtist: (artistId: string) => void;
  createPlaylist: (
    name: string,
    description?: string,
    coverArt?: string,
    meta?: {
      country?: string;
      region?: string;
      genre?: string;
      isPublic?: boolean;
      initialTrackIds?: string[];
    }
  ) => Playlist;
  addTrackToPlaylist: (playlistId: string, trackId: string, fallbackPlaylist?: Playlist) => void;
  updateCurrentUser: (updates: Partial<User>) => Promise<{ success: boolean; error?: string }>;

  // Auth Gate
  requireAuth: (action: () => void, reason?: string) => boolean;
  authModalOpen: boolean;
  authPromptReason: string | null;
  openAuthGateModal: (reason?: string) => void;
  closeAuthGateModal: () => void;
  executePendingAction: () => void;

  // Artist Applications (retained cleanly for Admin review & 5-hour auto-approval)
  applications: ArtistApplication[];
  submitArtistApplication: (data: Omit<ArtistApplication, 'id' | 'status' | 'submittedAt'>) => ArtistApplication;
  approveArtistApplication: (appId: string, options?: { autoApproved?: boolean }) => Promise<void>;
  rejectArtistApplication: (appId: string, feedback: string) => void;
  checkAutoApprovalNow: () => Promise<boolean>;
  celebrationModal: { isOpen: boolean; artistName: string } | null;
  dismissCelebrationModal: () => void;

  payoutRecords: PayoutRecord[];
  processPayout: (recordId: string) => void;
  processAllDuePayouts: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const SETTINGS_STORAGE_KEY = 'lowervibe_user_settings_v1';
const GUEST_MODE_KEY = 'lowervibe_guest_mode_v1';
const CACHED_USER_STORAGE_KEY = 'lowervibe_cached_user_v1';

function readCachedUser(): User | null {
  try {
    const raw = localStorage.getItem(CACHED_USER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as User;
    if (parsed && typeof parsed.id === 'string' && parsed.id.length > 0) {
      return parsed;
    }
  } catch {}
  return null;
}

function writeCachedUser(user: User | null): void {
  try {
    if (!user) {
      localStorage.removeItem(CACHED_USER_STORAGE_KEY);
      return;
    }
    const safeUser: User = {
      ...user,
      avatar:
        user.avatar && user.avatar.startsWith('data:') && user.avatar.length > 4096
          ? DEFAULT_AVATAR_SVG
          : user.avatar,
      banner:
        user.banner && user.banner.startsWith('data:') && user.banner.length > 4096
          ? ''
          : user.banner,
    };
    localStorage.setItem(CACHED_USER_STORAGE_KEY, JSON.stringify(safeUser));
  } catch {}
}

function mergeSettings(base: UserSettings, incoming?: Partial<UserSettings>): UserSettings {
  return {
    playback: { ...base.playback, ...(incoming?.playback || {}) },
    dataSaver: { ...base.dataSaver, ...(incoming?.dataSaver || {}) },
    notifications: { ...base.notifications, ...(incoming?.notifications || {}) },
    privacy: { ...base.privacy, ...(incoming?.privacy || {}) },
    appearance: { ...base.appearance, ...(incoming?.appearance || {}) },
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { themeMode, setThemeMode } = useTheme();
  const { language, setLanguage } = useLanguage();

  const [currentUser, setCurrentUser] = useState<User | null>(() => readCachedUser());
  const [firebaseProviders, setFirebaseProviders] = useState<string[]>([]);
  const [emailVerified, setEmailVerified] = useState<boolean>(() => Boolean(readCachedUser()?.emailVerified));
  const [authReady, setAuthReady] = useState(false);

  const [isGuestMode, setIsGuestMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(GUEST_MODE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const [userSettings, setUserSettings] = useState<UserSettings>(() => {
    try {
      const saved = localStorage.getItem(SETTINGS_STORAGE_KEY);
      const merged = saved ? mergeSettings(DEFAULT_USER_SETTINGS, JSON.parse(saved)) : DEFAULT_USER_SETTINGS;
      const savedTheme = localStorage.getItem(THEME_MODE_KEY);
      if (savedTheme === 'light' || savedTheme === 'dark' || savedTheme === 'system') {
        merged.appearance = { ...merged.appearance, theme: savedTheme };
      }
      const savedLang = localStorage.getItem(LANG_STORAGE_KEY);
      if (savedLang && savedLang !== 'en') {
        try { localStorage.setItem(LANG_STORAGE_KEY, 'en'); } catch {}
      }
      merged.appearance = { ...merged.appearance, language: 'en' };
      return merged;
    } catch {}
    return DEFAULT_USER_SETTINGS;
  });

  const [applications, setApplications] = useState<ArtistApplication[]>([]);
  const [payoutRecords, setPayoutRecords] = useState<PayoutRecord[]>([]);

  const pendingActionRef = useRef<(() => void) | null>(null);
  const registrationInFlightRef = useRef(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authPromptReason, setAuthPromptReason] = useState<string | null>(null);
  const [celebrationModal, setCelebrationModal] = useState<{ isOpen: boolean; artistName: string } | null>(null);

  // Reauth Modal Resolver
  const reauthResolverRef = useRef<((ok: boolean) => void) | null>(null);
  const [reauthPromptOpen, setReauthPromptOpen] = useState(false);
  const [reauthPromptReason, setReauthPromptReason] = useState<string | null>(null);

  const enterGuestMode = () => {
    setIsGuestMode(true);
    try {
      localStorage.setItem(GUEST_MODE_KEY, 'true');
    } catch {}
  };

  const exitGuestMode = () => {
    setIsGuestMode(false);
    try {
      localStorage.removeItem(GUEST_MODE_KEY);
    } catch {}
  };

  // Sync settings, reduced-motion class, battery saver & persistent device login cache
  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(userSettings));
    } catch {}
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle(
        'reduced-motion',
        Boolean(userSettings.appearance?.reducedMotion)
      );
    }
    if (userSettings.appearance?.batterySaverMode) {
      setBatterySaverMode(userSettings.appearance.batterySaverMode);
    }
  }, [userSettings]);

  useEffect(() => {
    if (currentUser) {
      writeCachedUser(currentUser);
    }
  }, [currentUser]);

  // Live Firestore Applications listener (syncs artist requests in real time without manual refresh)
  useEffect(() => {
    const fbUser = auth.currentUser;
    if (!authReady || !currentUser || !fbUser || fbUser.uid !== currentUser.id) {
      setApplications([]);
      return;
    }
    if (isFirestoreQuotaCooldownActive()) return;
    const isVerifiedAdmin = isVerifiedAdminGoogleSession(fbUser);
    const appsTarget = isVerifiedAdmin
      ? query(collection(db, 'applications'), limit(150))
      : query(collection(db, 'applications'), where('userId', '==', fbUser.uid), limit(25));
    const unsubApps = onSnapshot(
      appsTarget,
      (snapshot) => {
        const firestoreApps = snapshot.docs
          .map(
            (docSnap) =>
              ({
                ...docSnap.data(),
                id: docSnap.id,
              }) as ArtistApplication
          )
          .sort((a, b) => String(b.submittedAt || '').localeCompare(String(a.submittedAt || '')));
        setApplications(firestoreApps);
      },
      (err) => {
        if (isFirestoreInternalAssertionError(err)) {
          recoverFromFirestoreInternalAssertion();
          return;
        }
        if (isQuotaExceededError(err)) {
          markFirestoreQuotaExceeded('applications');
        } else {
          console.warn(formatFirebaseError(err, 'Applications listener'));
        }
      }
    );
    return () => {
      unsubApps();
    };
  }, [authReady, currentUser?.id, currentUser?.role, emailVerified]);

  const GOOGLE_REDIRECT_STATE_KEY = 'lowervibe_google_redirect_state_v1';

  const syncSignedInGoogleUserProfile = async (
    fbUser: FirebaseUser,
    options?: { termsAccepted?: boolean; requireAdmin?: boolean }
  ): Promise<{ success: boolean; error?: string; user?: User }> => {
    const isPlatformAdmin = isVerifiedAdminGoogleSession(fbUser);
    if (options?.requireAdmin && !isPlatformAdmin) {
      const attemptedEmail = fbUser.email || 'another account';
      await signOut(auth).catch(() => {});
      writeCachedUser(null);
      setCurrentUser(null);
      return {
        success: false,
        error: `Access Denied: Signed in as ${attemptedEmail}, but Administration requires Google Sign-In with ${PRIMARY_ADMIN_EMAIL}.`,
      };
    }

    const cleanEmail = (fbUser.email || '').toLowerCase();
    const userRef = doc(db, 'users', fbUser.uid);
    const snap = await getDoc(userRef);
    const session = detectCurrentSessionRecord();

    let userToSet: User;
    if (snap.exists()) {
      const data = snap.data() as User;
      const otherSessions = (data.sessions || []).filter((s) => s.id !== session.id).slice(0, 6);
      userToSet = {
        ...data,
        id: fbUser.uid,
        email: cleanEmail || data.email || '',
        emailVerified: options?.requireAdmin ? true : Boolean(fbUser.emailVerified || data.emailVerified),
        isAdmin: isPlatformAdmin,
        role: isPlatformAdmin ? 'admin' : data.role || 'listener',
        sessions: [session, ...otherSessions],
        ...(options?.termsAccepted && !data.termsVersion
          ? { termsAcceptedAt: new Date().toISOString(), termsVersion: LEGAL_CONFIG.currentTermsVersion }
          : {}),
      };
      const patch: Partial<User> = {
        emailVerified: userToSet.emailVerified,
        sessions: userToSet.sessions,
        ...(userToSet.termsVersion
          ? { termsAcceptedAt: userToSet.termsAcceptedAt, termsVersion: userToSet.termsVersion }
          : {}),
      };
      await updateUserProfileFields(fbUser.uid, patch);
    } else {
      const rawName = fbUser.displayName || cleanEmail.split('@')[0] || (isPlatformAdmin ? 'Platform Administrator' : 'Listener');
      const name = rawName.trim().slice(0, 100) || 'Listener';
      const nowIso = new Date().toISOString();
      userToSet = {
        id: fbUser.uid,
        name,
        username: isPlatformAdmin
          ? 'odula_admin'
          : `${name.toLowerCase().replace(/[^a-z0-9_]/g, '') || 'user'}_${fbUser.uid.slice(0, 4).toLowerCase()}`,
        email: cleanEmail,
        emailVerified: options?.requireAdmin ? true : Boolean(fbUser.emailVerified),
        role: isPlatformAdmin ? 'admin' : 'listener',
        isAdmin: isPlatformAdmin,
        avatar: fbUser.photoURL || DEFAULT_AVATAR_SVG,
        bio: isPlatformAdmin ? 'Platform owner & administrator.' : '',
        country: 'Global',
        likedTrackIds: [],
        likedArtistIds: [],
        followingArtistIds: [],
        playlists: [],
        applicationStatus: 'none',
        termsAcceptedAt: nowIso,
        termsVersion: LEGAL_CONFIG.currentTermsVersion,
        sessions: [session],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const syncRes = await syncUserRecord(userToSet);
      if (!syncRes.success) {
        return { success: false, error: syncRes.error || 'Could not save user profile.' };
      }
    }

    setEmailVerified(Boolean(userToSet.emailVerified));
    setCurrentUser(userToSet);
    exitGuestMode();
    executePendingAction();
    void triggerLoginDetector({
      recipientName: userToSet.name,
      loginMethod: 'Google Sign-In',
      language,
    });
    return { success: true, user: userToSet };
  };

  const waitForNativeGoogleAuthPayload = (
    originUrl: string,
    nonce: string,
    isAdminHint: boolean
  ): Promise<NativeGoogleAuthResultPayload> => {
    return new Promise((resolve) => {
      let settled = false;
      let unsub = () => {};
      let pollTimer = 0;
      let timeoutId = 0;

      const finish = (payload: NativeGoogleAuthResultPayload) => {
        if (settled) return;
        settled = true;
        window.clearInterval(pollTimer);
        window.clearTimeout(timeoutId);
        document.removeEventListener('visibilitychange', onVisible);
        unsub();
        resolve(payload);
      };

      const checkConsume = () => {
        const consumed = consumeNativeGoogleAuthResult();
        if (!consumed) return;
        if (!consumed.nonce || consumed.nonce === nonce || consumed.idToken || consumed.error) {
          finish(consumed);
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

      // Clear any stale callback before starting fresh login
      consumeNativeGoogleAuthResult();
      const launched = startNativeGoogleLogin(originUrl, nonce, isAdminHint);
      if (!launched) {
        finish({ nonce, error: 'Could not open Chrome Sign-In from the app.' });
      }
    });
  };

  // Complete Chrome getRedirectResult or cold-boot APK Custom Tabs callback automatically
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.location.pathname === '/auth/apk-google') return;

    const coldApkPayload = hasNativeExternalGoogleLogin() ? consumeNativeGoogleAuthResult() : null;
    if (coldApkPayload?.error) {
      console.warn('APK Google callback returned error:', coldApkPayload.error);
    } else if (coldApkPayload && (coldApkPayload.idToken || coldApkPayload.accessToken)) {
      const cred = GoogleAuthProvider.credential(
        coldApkPayload.idToken || null,
        coldApkPayload.accessToken || null
      );
      void signInWithCredential(auth, cred)
        .then((userCred) => syncSignedInGoogleUserProfile(userCred.user, { termsAccepted: true }))
        .catch((err) => {
          console.warn('APK Google credential sign-in failed:', err);
        });
    }

    let pendingMeta: { isAdmin?: boolean; termsAccepted?: boolean } = {};
    try {
      const raw = sessionStorage.getItem(GOOGLE_REDIRECT_STATE_KEY);
      if (raw) {
        pendingMeta = JSON.parse(raw) as { isAdmin?: boolean; termsAccepted?: boolean };
        sessionStorage.removeItem(GOOGLE_REDIRECT_STATE_KEY);
      }
    } catch {}

    void getRedirectResult(auth)
      .then((cred) => {
        if (cred?.user) {
          return syncSignedInGoogleUserProfile(cred.user, {
            termsAccepted: Boolean(pendingMeta.termsAccepted),
            requireAdmin: Boolean(pendingMeta.isAdmin),
          });
        }
      })
      .catch((err) => {
        console.warn('Google redirect sign-in failed:', err);
      });
  }, []);

  // Real Firebase Auth Listener + User Doc + Settings Subcollection Listener
  useEffect(() => {
    let userDocUnsub: (() => void) | null = null;
    let settingsDocUnsub: (() => void) | null = null;
    let didResolve = false;
    let isMounted = true;

    const timer = window.setTimeout(() => {
      if (!didResolve && isMounted) setAuthReady(true);
    }, 6000);

    if (typeof (auth as unknown as { authStateReady?: () => Promise<void> }).authStateReady === 'function') {
      (auth as unknown as { authStateReady: () => Promise<void> })
        .authStateReady()
        .then(() => {
          if (isMounted && !didResolve) {
            didResolve = true;
            setAuthReady(true);
          }
        })
        .catch(() => {});
    }

    let activeListenerUid: string | null = null;
    const unsubscribeAuth = onAuthStateChanged(auth, async (fbUser) => {
      const nextUid = fbUser?.uid || null;
      const shouldReattachListeners = nextUid !== activeListenerUid;
      if (shouldReattachListeners) {
        if (userDocUnsub) {
          userDocUnsub();
          userDocUnsub = null;
        }
        if (settingsDocUnsub) {
          settingsDocUnsub();
          settingsDocUnsub = null;
        }
        activeListenerUid = nextUid;
      }

      if (fbUser) {
        setFirebaseProviders(fbUser.providerData.map((p) => p.providerId));
        setEmailVerified(Boolean(fbUser.emailVerified || fbUser.providerData.some((p) => p.providerId === 'phone')));

        const cleanEmail = (fbUser.email || '').toLowerCase();
        const isPlatformAdmin = isVerifiedAdminGoogleSession(fbUser);
        if (!shouldReattachListeners) {
          return;
        }
        const userRef = doc(db, 'users', fbUser.uid);
        const settingsRef = doc(db, 'users', fbUser.uid, 'settings', 'preferences');

        const claimedHandleRef = { current: '' };
        userDocUnsub = onSnapshot(
          userRef,
          (snap) => {
            if (snap.exists()) {
              const data = snap.data() as User;
              if (data.username && claimedHandleRef.current !== data.username) {
                claimedHandleRef.current = data.username;
                claimHandleRecord(data.username, fbUser.uid).catch(() => {});
              }
              const mergedEmailVerified = Boolean(fbUser.emailVerified || data.emailVerified);
              const mergedPhoneVerified = Boolean(fbUser.phoneNumber || data.phoneVerified);
              setEmailVerified(
                Boolean(
                  mergedEmailVerified ||
                    mergedPhoneVerified ||
                    fbUser.providerData.some((p) => p.providerId === 'phone')
                )
              );
              const mergedUser: User = {
                ...data,
                id: fbUser.uid,
                name: data.name || fbUser.displayName || (cleanEmail ? cleanEmail.split('@')[0] : 'Listener'),
                username: data.username || `user_${fbUser.uid.slice(0, 6).toLowerCase()}`,
                email: cleanEmail || data.email || '',
                phoneNumber: fbUser.phoneNumber || data.phoneNumber,
                emailVerified: mergedEmailVerified,
                phoneVerified: mergedPhoneVerified,
                isAdmin: isPlatformAdmin,
                role: isPlatformAdmin ? 'admin' : data.role || 'listener',
                likedTrackIds: Array.isArray(data.likedTrackIds) ? data.likedTrackIds : [],
                likedArtistIds: Array.isArray(data.likedArtistIds) ? data.likedArtistIds : [],
                followingArtistIds: Array.isArray(data.followingArtistIds) ? data.followingArtistIds : [],
                playlists: Array.isArray(data.playlists) ? data.playlists : [],
              };
              setCurrentUser(mergedUser);

              if (
                (mergedUser.role === 'artist' || mergedUser.applicationStatus === 'approved') &&
                !isPlatformAdmin
              ) {
                try {
                  const celebKey = `lowervibe_artist_celebrated_${fbUser.uid}`;
                  if (!localStorage.getItem(celebKey)) {
                    localStorage.setItem(celebKey, 'true');
                    setCelebrationModal({
                      isOpen: true,
                      artistName: mergedUser.artistApplication?.stageName || mergedUser.name || 'Artist',
                    });
                  }
                } catch {}
              }
            }
          },
          (err) => {
            if (isFirestoreInternalAssertionError(err)) {
              recoverFromFirestoreInternalAssertion();
              return;
            }
            if (isQuotaExceededError(err)) {
              markFirestoreQuotaExceeded('userDoc');
            } else {
              console.warn('User profile snapshot note:', err);
            }
          }
        );

        settingsDocUnsub = onSnapshot(
          settingsRef,
          (snap) => {
            if (snap.exists()) {
              const incoming = snap.data() as Partial<UserSettings>;
              const merged = mergeSettings(DEFAULT_USER_SETTINGS, incoming);
              let localTheme: string | null = null;
              let localLang: string | null = null;
              try {
                localTheme = localStorage.getItem(THEME_MODE_KEY);
                localLang = localStorage.getItem(LANG_STORAGE_KEY);
              } catch {}
              if (localTheme === 'light' || localTheme === 'dark' || localTheme === 'system') {
                merged.appearance.theme = localTheme;
              } else if (incoming?.appearance?.theme) {
                setThemeMode(incoming.appearance.theme);
              }
              if (localLang && localLang !== 'en') {
                try { localStorage.setItem(LANG_STORAGE_KEY, 'en'); } catch {}
              }
              merged.appearance.language = 'en';
              setLanguage('en');
              setUserSettings(merged);
            }
          },
          (err) => {
            if (isFirestoreInternalAssertionError(err)) {
              recoverFromFirestoreInternalAssertion();
            }
          }
        );

        // Bootstrap user doc if first login (e.g. Google or Phone auth); skip while multi-step registration writes full doc
        try {
          if (registrationInFlightRef.current) {
            await new Promise((resolve) => window.setTimeout(resolve, 1400));
          }
          if (!registrationInFlightRef.current && auth.currentUser?.uid === fbUser.uid) {
            const snap = await getDoc(userRef);
            if (!snap.exists()) {
              const rawName =
                fbUser.displayName ||
                (cleanEmail ? cleanEmail.split('@')[0] : '') ||
                (fbUser.phoneNumber ? `Listener ${fbUser.phoneNumber.slice(-4)}` : 'Listener');
              const name = rawName.trim().slice(0, 100) || 'Listener';
              const nowIso = new Date().toISOString();
              const newUser: User = {
                id: fbUser.uid,
                name,
                username: `${name.toLowerCase().replace(/[^a-z0-9_]/g, '') || 'user'}_${fbUser.uid.slice(0, 4).toLowerCase()}`,
                email: cleanEmail,
                phoneNumber: fbUser.phoneNumber || undefined,
                phoneVerified: Boolean(fbUser.phoneNumber),
                emailVerified: Boolean(fbUser.emailVerified),
                role: isPlatformAdmin ? 'admin' : 'listener',
                isAdmin: isPlatformAdmin,
                avatar: fbUser.photoURL || DEFAULT_AVATAR_SVG,
                bio: '',
                country: 'Global',
                likedTrackIds: [],
                likedArtistIds: [],
                followingArtistIds: [],
                playlists: [],
                applicationStatus: 'none',
                sessions: [detectCurrentSessionRecord()],
                createdAt: nowIso,
                updatedAt: nowIso,
              };
              const syncRes = await syncUserRecord(newUser);
              if (syncRes.success) {
                setCurrentUser(newUser);
              } else {
                console.warn('Bootstrap user profile save warning:', syncRes.error);
              }
            }
          }
        } catch (err) {
          console.warn('Bootstrap user profile note:', err);
        }
      } else {
        try {
          if (typeof (auth as unknown as { authStateReady?: () => Promise<void> }).authStateReady === 'function') {
            await (auth as unknown as { authStateReady: () => Promise<void> }).authStateReady();
          }
        } catch {}
        if (!auth.currentUser && isMounted) {
          setFirebaseProviders([]);
          setEmailVerified(false);
          setCurrentUser(null);
          writeCachedUser(null);
        }
      }

      didResolve = true;
      if (isMounted) setAuthReady(true);
    });

    return () => {
      isMounted = false;
      window.clearTimeout(timer);
      unsubscribeAuth();
      if (userDocUnsub) userDocUnsub();
      if (settingsDocUnsub) settingsDocUnsub();
    };
  }, []);

  const updateUserSettings = async (
    partial: Partial<{
      playback: Partial<UserSettings['playback']>;
      dataSaver: Partial<UserSettings['dataSaver']>;
      notifications: Partial<UserSettings['notifications']>;
      privacy: Partial<UserSettings['privacy']>;
      appearance: Partial<UserSettings['appearance']>;
    }>
  ) => {
    const next = mergeSettings(userSettings, {
      playback: partial.playback ? { ...userSettings.playback, ...partial.playback } : userSettings.playback,
      dataSaver: partial.dataSaver ? { ...userSettings.dataSaver, ...partial.dataSaver } : userSettings.dataSaver,
      notifications: partial.notifications
        ? { ...userSettings.notifications, ...partial.notifications }
        : userSettings.notifications,
      privacy: partial.privacy ? { ...userSettings.privacy, ...partial.privacy } : userSettings.privacy,
      appearance: partial.appearance ? { ...userSettings.appearance, ...partial.appearance } : userSettings.appearance,
    });

    if (partial.appearance?.theme) {
      setThemeMode(partial.appearance.theme);
    }
    if (partial.appearance?.language) {
      setLanguage(partial.appearance.language);
    }

    setUserSettings(next);

    if (currentUser) {
      try {
        await setDoc(doc(db, 'users', currentUser.id, 'settings', 'preferences'), next, { merge: true });
      } catch (err) {
        console.warn('Settings save note:', err);
      }
    }
  };

  const signInWithGoogle = async (
    termsAccepted?: boolean
  ): Promise<{ success: boolean; error?: string; errorCode?: string }> => {
    try {
      if (hasNativeExternalGoogleLogin()) {
        const originUrl =
          typeof window !== 'undefined' && window.location?.origin?.startsWith('http')
            ? window.location.origin
            : 'https://lowervibemusic.web.app';
        const nonce = `lv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const nativeRes = await waitForNativeGoogleAuthPayload(originUrl, nonce, false);
        if (nativeRes.error) {
          return { success: false, error: nativeRes.error };
        }
        if (!nativeRes.idToken && !nativeRes.accessToken) {
          return { success: false, error: 'Google Sign-In did not return credentials. Please try again.' };
        }
        const credential = GoogleAuthProvider.credential(
          nativeRes.idToken || null,
          nativeRes.accessToken || null
        );
        const cred = await signInWithCredential(auth, credential);
        if (!cred.user) return { success: false, error: 'Google sign-in returned no user.' };
        const synced = await syncSignedInGoogleUserProfile(cred.user, { termsAccepted });
        return synced.success ? { success: true } : { success: false, error: synced.error };
      }

      // Preserve synchronous user activation in Chrome by not awaiting setPersistence before signInWithPopup
      void setPersistence(auth, indexedDBLocalPersistence)
        .catch(() => setPersistence(auth, browserLocalPersistence))
        .catch(() => {});

      const cred = await signInWithPopup(auth, googleAuthProvider);
      const fbUser = cred.user;
      if (!fbUser) return { success: false, error: 'Google sign-in returned no user.' };
      const synced = await syncSignedInGoogleUserProfile(fbUser, { termsAccepted });
      return synced.success ? { success: true } : { success: false, error: synced.error };
    } catch (err: any) {
      const code = extractAuthErrorCode(err);
      if (
        (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') &&
        !hasNativeExternalGoogleLogin()
      ) {
        try {
          sessionStorage.setItem(
            GOOGLE_REDIRECT_STATE_KEY,
            JSON.stringify({ isAdmin: false, termsAccepted: Boolean(termsAccepted) })
          );
          await signInWithRedirect(auth, googleAuthProvider);
          return { success: false, error: 'Redirecting to Google Sign-In...', errorCode: code };
        } catch (redirErr) {
          return {
            success: false,
            error: mapFirebaseAuthError(redirErr),
            errorCode: extractAuthErrorCode(redirErr),
          };
        }
      }
      return {
        success: false,
        error: mapFirebaseAuthError(err),
        errorCode: code,
      };
    }
  };

  const loginWithEmail = async (
    email: string,
    password: string,
    rememberMe: boolean = true
  ): Promise<{ success: boolean; error?: string; errorCode?: string; needsVerification?: boolean }> => {
    const res = await loginUserAccount(email, password, rememberMe);
    if (res.success && res.user) {
      setCurrentUser(res.user);
      exitGuestMode();
      executePendingAction();
      void triggerLoginDetector({
        recipientName: res.user.name,
        loginMethod: 'Email & Password',
        language,
      });
      return { success: true, needsVerification: res.needsVerification };
    }
    return {
      success: false,
      error: res.error || 'Could not sign in.',
      errorCode: res.errorCode,
    };
  };

  const registerWithEmail = async (
    name: string,
    email: string,
    password: string,
    role: UserRole = 'listener',
    extra?: {
      bio?: string;
      handle?: string;
      country?: string;
      gender?: 'male' | 'female' | 'non-binary' | 'prefer_not_to_say';
      age?: number;
      preferredGenres?: string[];
      favoriteArtistIds?: string[];
      onboarded?: boolean;
      termsAccepted?: boolean;
      artistId?: string;
      avatar?: string;
      application?: Omit<ArtistApplication, 'id' | 'status' | 'submittedAt'>;
    }
  ): Promise<{ success: boolean; error?: string; errorCode?: string; user?: User; needsVerification?: boolean }> => {
    registrationInFlightRef.current = true;
    try {
      const res = await registerUserAccount(name, email, password, role, extra);
      if (res.success && res.user) {
        setEmailVerified(Boolean(res.user.emailVerified));
        setCurrentUser(res.user);
        exitGuestMode();
        if (res.user.artistApplication) {
          setApplications((prev) => [res.user!.artistApplication!, ...prev]);
        }
        return { success: true, user: res.user, needsVerification: res.needsVerification };
      }
      return {
        success: false,
        error: res.error || 'Could not create account.',
        errorCode: res.errorCode,
      };
    } finally {
      registrationInFlightRef.current = false;
    }
  };

  const resetPassword = async (email: string, language: 'en' = 'en') =>
    sendPasswordReset(email, language);
  const resendVerification = async () => resendVerificationEmail();
  const refreshEmailVerification = async () => {
    const res = await checkEmailVerifiedNow();
    if (res.verified) {
      setEmailVerified(true);
      setCurrentUser((prev) => (prev ? { ...prev, emailVerified: true } : null));
    }
    return res;
  };

  const refreshUserProfile = async (): Promise<boolean> => {
    const fbUser = auth.currentUser;
    if (!fbUser) return false;
    try {
      const [userSnap, settingsSnap] = await Promise.all([
        getDoc(doc(db, 'users', fbUser.uid)),
        getDoc(doc(db, 'users', fbUser.uid, 'settings', 'preferences')),
      ]);
      if (userSnap.exists()) {
        const freshData = userSnap.data() as Partial<User>;
        const cleanEmail = (fbUser.email || freshData.email || '').toLowerCase();
        const isPlatformAdmin = isVerifiedAdminGoogleSession(fbUser) && cleanEmail === PRIMARY_ADMIN_EMAIL;
        const verifiedNow = Boolean(fbUser.emailVerified || freshData.emailVerified);
        setEmailVerified(Boolean(verifiedNow || fbUser.phoneNumber || freshData.phoneVerified));
        setCurrentUser((prev) => {
          const merged: User = {
            ...(prev || {}),
            ...freshData,
            id: fbUser.uid,
            email: cleanEmail,
            emailVerified: verifiedNow,
            name: freshData.name || prev?.name || fbUser.displayName || 'Listener',
            username: freshData.username || prev?.username || 'listener',
            role: isPlatformAdmin ? 'admin' : freshData.role || prev?.role || 'listener',
            avatar: freshData.avatar || prev?.avatar || fbUser.photoURL || DEFAULT_AVATAR_SVG,
            likedTrackIds: Array.isArray(freshData.likedTrackIds) ? freshData.likedTrackIds : prev?.likedTrackIds || [],
            likedArtistIds: Array.isArray(freshData.likedArtistIds) ? freshData.likedArtistIds : prev?.likedArtistIds || [],
            followingArtistIds: Array.isArray(freshData.followingArtistIds)
              ? freshData.followingArtistIds
              : prev?.followingArtistIds || [],
            playlists: Array.isArray(freshData.playlists) ? freshData.playlists : prev?.playlists || [],
          };
          writeCachedUser(merged);
          return merged;
        });
      }
      if (settingsSnap.exists()) {
        const incoming = settingsSnap.data() as Partial<UserSettings>;
        const mergedSettings = mergeSettings(DEFAULT_USER_SETTINGS, incoming);
        setUserSettings(mergedSettings);
      }
      return true;
    } catch {
      return false;
    }
  };

  const acceptLatestTerms = async () => {
    if (!currentUser) return;
    const termsIso = new Date().toISOString();
    const updated: User = {
      ...currentUser,
      termsAcceptedAt: termsIso,
      termsVersion: LEGAL_CONFIG.currentTermsVersion,
    };
    setCurrentUser(updated);
    await updateUserProfileFields(currentUser.id, {
      termsAcceptedAt: termsIso,
      termsVersion: LEGAL_CONFIG.currentTermsVersion,
    });
  };

  const needTermsUpdateAck = Boolean(
    currentUser && currentUser.termsVersion !== LEGAL_CONFIG.currentTermsVersion
  );

  // Handle update with strict 30-day cooldown + uniqueness check
  const updateHandleWithCooldown = async (newHandle: string): Promise<{ success: boolean; error?: string }> => {
    if (!currentUser) return { success: false, error: 'Please sign in first.' };

    if (currentUser.handleUpdatedAt) {
      const daysSince = (Date.now() - new Date(currentUser.handleUpdatedAt).getTime()) / (1000 * 60 * 60 * 24);
      if (daysSince < 30) {
        const remaining = Math.ceil(30 - daysSince);
        return {
          success: false,
          error: `You can change your @username once every 30 days. Try again in ${remaining} day${remaining === 1 ? '' : 's'}.`,
        };
      }
    }

    const check = await checkHandleAvailability(newHandle, currentUser.id);
    if (!check.available) {
      return { success: false, error: check.error || 'Username not available.' };
    }

    const previous = currentUser;
    const handleIso = new Date().toISOString();
    const updated: User = {
      ...currentUser,
      username: check.cleanHandle,
      handleUpdatedAt: handleIso,
    };
    setCurrentUser(updated);
    const syncRes = await updateUserProfileFields(currentUser.id, {
      username: check.cleanHandle,
      handleUpdatedAt: handleIso,
    });
    if (!syncRes.success) {
      setCurrentUser(previous);
      return { success: false, error: syncRes.error || 'Could not save username.' };
    }
    try {
      await claimHandleRecord(check.cleanHandle, currentUser.id);
    } catch (err) {
      return { success: false, error: formatFirebaseError(err, 'Handle reservation failed') };
    }
    return { success: true };
  };

  const requireReauth = (reason: string): Promise<boolean> => {
    return new Promise((resolve) => {
      reauthResolverRef.current = resolve;
      setReauthPromptReason(reason);
      setReauthPromptOpen(true);
    });
  };

  const submitReauth = async (opts: { password?: string; useGoogle?: boolean }) => {
    const res = await reauthenticateUser(opts);
    if (res.success) {
      setReauthPromptOpen(false);
      setReauthPromptReason(null);
      reauthResolverRef.current?.(true);
      reauthResolverRef.current = null;
    }
    return res;
  };

  const cancelReauth = () => {
    setReauthPromptOpen(false);
    setReauthPromptReason(null);
    reauthResolverRef.current?.(false);
    reauthResolverRef.current = null;
  };

  const changePassword = async (newPassword: string) => changeUserPassword(newPassword);

  const linkGoogle = async () => {
    const res = await linkGoogleAccount();
    if (res.success && auth.currentUser) {
      setFirebaseProviders(auth.currentUser.providerData.map((p) => p.providerId));
    }
    return res;
  };

  const unlinkProvider = async (providerId: string) => {
    const res = await unlinkSignInProvider(providerId);
    if (res.success && auth.currentUser) {
      setFirebaseProviders(auth.currentUser.providerData.map((p) => p.providerId));
    }
    return res;
  };

  const signOutOtherSessions = async () => {
    if (!currentUser) return;
    const cur = detectCurrentSessionRecord();
    const updated: User = { ...currentUser, sessions: [cur] };
    setCurrentUser(updated);
    await updateUserProfileFields(currentUser.id, { sessions: [cur] });
  };

  const deleteAccount = async () => {
    const res = await deleteCurrentUserAccount();
    if (res.success) {
      writeCachedUser(null);
      setCurrentUser(null);
      exitGuestMode();
    }
    return res;
  };

  const upgradeListenerToArtist = async (
    stageName?: string,
    country?: string
  ): Promise<{ success: boolean; artistId?: string; error?: string }> => {
    if (!currentUser) return { success: false, error: 'Please sign in first.' };

    // Only already-approved artists or admin can enter Studio directly; listeners must apply & await admin approval.
    if (currentUser.isAdmin || currentUser.role === 'artist' || currentUser.applicationStatus === 'approved') {
      return { success: true, artistId: currentUser.artistId };
    }

    if (currentUser.applicationStatus === 'pending') {
      return {
        success: false,
        error: 'Your Creator Studio application is currently awaiting Admin approval.',
      };
    }

    const cleanStage = (stageName || currentUser.name || 'Artist').trim();
    submitArtistApplication({
      userId: currentUser.id,
      userEmail: currentUser.email,
      stageName: cleanStage,
      legalName: currentUser.name || cleanStage,
      country: country || currentUser.country || 'Global',
      primaryGenre: currentUser.preferredGenres?.[0] || 'Afro-Fusion',
      bio: currentUser.bio || '',
      avatarUrl: currentUser.avatar || DEFAULT_AVATAR_SVG,
      rightsConfirmed: true,
    });
    return {
      success: false,
      error: 'Your Creator Studio application has been submitted for Admin approval.',
    };
  };

  const requireAuth = (action: () => void, reason: string = 'Sign in to continue'): boolean => {
    if (currentUser) {
      action();
      return true;
    }
    pendingActionRef.current = action;
    setAuthPromptReason(reason);
    setAuthModalOpen(true);
    return false;
  };

  const openAuthGateModal = (reason?: string) => {
    setAuthPromptReason(reason || 'Sign in to LOWERVIBE');
    setAuthModalOpen(true);
  };

  const closeAuthGateModal = () => {
    setAuthModalOpen(false);
    setAuthPromptReason(null);
    pendingActionRef.current = null;
  };

  const executePendingAction = () => {
    if (pendingActionRef.current) {
      const action = pendingActionRef.current;
      pendingActionRef.current = null;
      setAuthModalOpen(false);
      setAuthPromptReason(null);
      window.setTimeout(() => action(), 50);
    } else {
      setAuthModalOpen(false);
    }
  };

  const submitArtistApplication = (
    data: Omit<ArtistApplication, 'id' | 'status' | 'submittedAt'>
  ): ArtistApplication => {
    const cleanDemo = resolveDemoUrlFromApplication(data);
    const normalizedInput: Omit<ArtistApplication, 'id' | 'status' | 'submittedAt'> = {
      ...data,
      stageName: (data.stageName || '').trim(),
      legalName: (data.legalName || '').trim(),
      country: (data.country || 'Global').trim(),
      ...(data.city?.trim() ? { city: data.city.trim() } : {}),
      primaryGenre: (data.primaryGenre || 'Afro-Fusion').trim(),
      bio: (data.bio || '').trim(),
      avatarUrl: (data.avatarUrl || currentUser?.avatar || DEFAULT_AVATAR_SVG).trim(),
      ...(cleanDemo ? { demoUrl: cleanDemo, sampleTrackUrl: cleanDemo } : {}),
      rightsConfirmed: Boolean(data.rightsConfirmed),
    };
    const report = evaluateArtistApplicationCompleteness(normalizedInput, currentUser?.avatar);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const autoApproveIso = report.isComplete
      ? new Date(nowMs + ARTIST_AUTO_APPROVAL_DELAY_MS).toISOString()
      : undefined;

    const rawApp: ArtistApplication = {
      ...normalizedInput,
      id: 'app-' + nowMs,
      status: 'pending',
      submittedAt: nowIso,
      isProfileComplete: report.isComplete,
      completenessPercent: report.completenessPercent,
      ...(autoApproveIso ? { autoApproveAt: autoApproveIso } : {}),
    };

    const cleanAppPayload: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rawApp)) {
      if (v !== undefined) {
        cleanAppPayload[k] = v;
      }
    }
    const newApp = cleanAppPayload as unknown as ArtistApplication;

    autoApprovalFailedRef.current.delete(newApp.id);
    setApplications((prev) => [newApp, ...prev.filter((a) => a.userEmail !== data.userEmail)]);
    if (currentUser) {
      const updatedUser: User = {
        ...currentUser,
        applicationStatus: 'pending',
        artistApplication: newApp,
      };
      setCurrentUser(updatedUser);
      void updateUserProfileFields(currentUser.id, {
        applicationStatus: 'pending',
        artistApplication: newApp,
      });
    }

    if (report.isComplete) {
      void setDoc(doc(db, 'applications', newApp.id), {
        ...cleanAppPayload,
        submittedServerAt: serverTimestamp(),
      }).catch(() => {
        void durableSetDoc('applications', newApp.id, cleanAppPayload, {
          merge: true,
          mirrorBackup: true,
        });
      });
    } else {
      void durableSetDoc('applications', newApp.id, cleanAppPayload, {
        merge: true,
        mirrorBackup: true,
      });
    }

    const pendingNotifId = `notif-app-pending-${newApp.id}`;
    void durableSetDoc(
      'notifications',
      pendingNotifId,
      {
        id: pendingNotifId,
        userId: data.userId,
        userEmail: data.userEmail?.toLowerCase(),
        type: 'artist_pending',
        category: 'essential',
        title: report.isComplete
          ? 'Creator Studio 5-hour auto-approval started'
          : 'Creator Studio application received',
        message: report.isComplete
          ? `Your 100% complete artist profile "${data.stageName}" was received. Your Creator Studio will automatically unlock in 5 hours.`
          : `Your artist profile "${data.stageName}" is saved. Complete 100% of your artist details in Studio to activate 5-hour auto-approval.`,
        readBy: [],
        createdAt: nowIso,
        createdBy: 'system',
        actionRoute: '/artistcreator',
      },
      { mirrorBackup: false }
    );
    return newApp;
  };

  const approveArtistApplication = async (
    appId: string,
    options?: { autoApproved?: boolean }
  ) => {
    let app =
      applications.find((a) => a.id === appId) ||
      (currentUser?.artistApplication?.id === appId ? currentUser.artistApplication : undefined);
    if (!app) {
      try {
        const snap = await getDoc(doc(db, 'applications', appId));
        if (snap.exists()) {
          app = { ...(snap.data() as ArtistApplication), id: snap.id };
        }
      } catch {}
    }
    if (!app || app.status === 'approved') return;

    const isAuto = Boolean(options?.autoApproved);
    const baseSlug =
      (app.stageName || 'creator')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'creator';
    let assignedArtistId = `artist-${baseSlug}`.slice(0, 100);
    const updatedAt = new Date().toISOString();
    const reviewedByLabel = isAuto ? 'auto-approval-5h' : currentUser?.name || 'Administrator';
    const updatedApp: ArtistApplication = {
      ...app,
      status: 'approved',
      reviewedAt: updatedAt,
      reviewedBy: reviewedByLabel,
      autoApproved: isAuto,
    };

    try {
      const existingArtistSnap = await getDoc(doc(db, 'artists', assignedArtistId));
      let artistAlreadyOwnedByUser = false;
      if (existingArtistSnap.exists()) {
        const existingArtist = existingArtistSnap.data() as Record<string, unknown>;
        const existingOwner = String(
          existingArtist.ownerId || existingArtist.ownerUserId || existingArtist.claimedByUserId || ''
        );
        if (existingOwner && existingOwner === app.userId) {
          artistAlreadyOwnedByUser = true;
        } else {
          assignedArtistId = `artist-${baseSlug.slice(0, 60)}-${(app.userId || String(Date.now())).slice(0, 6).toLowerCase()}`;
        }
      }

      // 1. Ensure owned artist profile doc exists FIRST so user doc role upgrade rule can verify ownership
      if (artistAlreadyOwnedByUser) {
        if (isAuto) {
          await updateDoc(doc(db, 'artists', assignedArtistId), {
            name: (app.stageName || 'Creator').slice(0, 100),
            country: app.country || 'Global',
            location: app.city ? `${app.city}, ${app.country || 'Global'}` : app.country || 'Global',
            ...(app.city ? { city: app.city } : {}),
            genres: [app.primaryGenre || 'Afro-Fusion'],
            bio: (app.bio || '').slice(0, 1000),
            ...(app.avatarUrl ? { avatar: app.avatarUrl } : {}),
            updatedAt,
          });
        } else {
          await updateDoc(doc(db, 'artists', assignedArtistId), {
            verified: true,
            isVerified: true,
            isCertified: true,
            verifiedAt: updatedAt,
            verifiedBy: PRIMARY_ADMIN_EMAIL,
            updatedAt,
          });
        }
      } else {
        await setDoc(doc(db, 'artists', assignedArtistId), {
          id: assignedArtistId,
          ownerId: app.userId,
          ownerUserId: app.userId,
          claimedByUserId: app.userId,
          name: (app.stageName || 'Creator').slice(0, 100),
          handle: `@${(app.stageName || 'creator').toLowerCase().replace(/[^a-z0-9]/g, '')}`,
          country: app.country || 'Global',
          ...(app.city ? { city: app.city } : {}),
          location: app.city ? `${app.city}, ${app.country || 'Global'}` : app.country || 'Global',
          genres: [app.primaryGenre || 'Afro-Fusion'],
          bio: (app.bio || '').slice(0, 1000),
          avatar: app.avatarUrl || DEFAULT_AVATAR_SVG,
          banner: DEFAULT_BANNER_SVG,
          followersCount: 0,
          likesCount: 0,
          likedByUserIds: [],
          monthlyListeners: 0,
          verified: !isAuto,
          isVerified: !isAuto,
          isCertified: !isAuto,
          isMonetized: false,
          monetizationStatus: 'locked',
          earningsBalanceMwk: 0,
          joinedDate: updatedAt,
          socials: {},
          contactEmail: app.userEmail?.toLowerCase() || '',
        });
      }

      // 2. Promote user document while applications/{appId} is still pending & holds submittedServerAt >= 5h
      if (app.userId) {
        await updateDoc(doc(db, 'users', app.userId), {
          role: 'artist',
          applicationStatus: 'approved',
          artistId: assignedArtistId,
          artistApplication: updatedApp,
          updatedAt,
        });
      }

      // 3. Finalize application record status (with terminal lock in rules)
      await updateDoc(doc(db, 'applications', appId), {
        status: 'approved',
        reviewedAt: updatedApp.reviewedAt,
        reviewedBy: updatedApp.reviewedBy,
        autoApproved: isAuto,
      });

      // 4. Persist celebratory notification
      const notifId = `notif-app-approved-${appId}-${Date.now()}`;
      await setDoc(doc(db, 'notifications', notifId), {
        id: notifId,
        userId: app.userId || app.userEmail,
        userEmail: app.userEmail?.toLowerCase(),
        type: 'artist_approved',
        category: 'essential',
        title: isAuto ? 'Creator Studio unlocked automatically' : 'Creator Studio approved',
        message: isAuto
          ? `Your 5-hour review finished and your artist profile "${app.stageName}" is now live in Creator Studio.`
          : `Your artist profile "${app.stageName}" is approved. You can now upload music in Studio.`,
        readBy: [],
        createdAt: updatedAt,
        createdBy: isAuto ? 'auto-approval-5h' : PRIMARY_ADMIN_EMAIL,
        actionRoute: '/artistcreator',
      });

      setApplications((prev) => prev.map((a) => (a.id === appId ? updatedApp : a)));
      if (
        currentUser &&
        (currentUser.id === app.userId ||
          currentUser.email.toLowerCase() === app.userEmail.toLowerCase())
      ) {
        setCurrentUser((prev) =>
          prev
            ? {
                ...prev,
                role: 'artist',
                applicationStatus: 'approved',
                artistId: prev.artistId || assignedArtistId,
                artistApplication: updatedApp,
              }
            : null
        );
        setCelebrationModal({ isOpen: true, artistName: app.stageName });
      }
      showToast(
        isAuto
          ? `Creator Studio unlocked automatically for ${app.stageName}!`
          : `Approved artist application for ${app.stageName}.`,
        'success'
      );
    } catch (err) {
      if (isAuto) {
        autoApprovalFailedRef.current.add(appId);
        console.warn('5-hour auto-approval deferred:', formatFirebaseError(err));
      } else {
        showToast(formatFirebaseError(err, 'Could not approve artist application'), 'error');
      }
    }
  };

  const autoApprovalInFlightRef = useRef(false);
  const autoApprovalFailedRef = useRef<Set<string>>(new Set());

  const checkAutoApprovalNow = async (): Promise<boolean> => {
    const fbUser = auth.currentUser;
    if (
      !authReady ||
      !fbUser ||
      !currentUser ||
      fbUser.uid !== currentUser.id ||
      currentUser.role === 'artist' ||
      currentUser.role === 'admin' ||
      currentUser.applicationStatus !== 'pending' ||
      autoApprovalInFlightRef.current
    ) {
      return false;
    }

    autoApprovalInFlightRef.current = true;
    try {
      let candidates = applications.filter(
        (a) => a.userId === fbUser.uid && a.status === 'pending'
      );
      if (candidates.length === 0) {
        try {
          const snap = await getDocs(
            query(
              collection(db, 'applications'),
              where('userId', '==', fbUser.uid),
              limit(10)
            )
          );
          candidates = snap.docs
            .map((d) => ({ ...(d.data() as ArtistApplication), id: d.id }))
            .filter((a) => a.status === 'pending')
            .sort((a, b) =>
              String(b.submittedAt || '').localeCompare(String(a.submittedAt || ''))
            );
        } catch {}
      }
      if (candidates.length === 0 && currentUser.artistApplication?.status === 'pending') {
        candidates = [currentUser.artistApplication];
      }

      const target = candidates.find((candidate) => {
        if (autoApprovalFailedRef.current.has(candidate.id)) return false;
        const report = evaluateArtistApplicationCompleteness(candidate, currentUser.avatar);
        if (!report.isComplete) return false;
        const submittedMs = resolveSubmittedAtMillis(candidate);
        if (submittedMs <= 0) return false;
        return Date.now() >= submittedMs + ARTIST_AUTO_APPROVAL_DELAY_MS;
      });

      if (!target) return false;
      await approveArtistApplication(target.id, { autoApproved: true });
      return true;
    } finally {
      autoApprovalInFlightRef.current = false;
    }
  };

  useEffect(() => {
    if (
      !authReady ||
      !currentUser ||
      currentUser.role === 'artist' ||
      currentUser.role === 'admin' ||
      currentUser.applicationStatus !== 'pending'
    ) {
      return;
    }

    const pendingApp =
      applications.find((a) => a.userId === currentUser.id && a.status === 'pending') ||
      (currentUser.artistApplication?.status === 'pending'
        ? currentUser.artistApplication
        : undefined);

    if (!pendingApp) return;
    const report = evaluateArtistApplicationCompleteness(pendingApp, currentUser.avatar);
    if (!report.isComplete) return;

    const submittedMs = resolveSubmittedAtMillis(pendingApp);
    if (submittedMs <= 0) return;

    const dueAtMs = submittedMs + ARTIST_AUTO_APPROVAL_DELAY_MS;
    const remainingMs = dueAtMs - Date.now();
    if (remainingMs <= 0) {
      void checkAutoApprovalNow();
      return;
    }

    const timeoutMs = Math.min(remainingMs + 1200, 2_147_483_000);
    const timer = window.setTimeout(() => {
      void checkAutoApprovalNow();
    }, timeoutMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [
    authReady,
    currentUser?.id,
    currentUser?.role,
    currentUser?.applicationStatus,
    currentUser?.artistApplication?.id,
    applications,
  ]);

  const rejectArtistApplication = async (appId: string, feedback: string) => {
    const app = applications.find((a) => a.id === appId);
    if (!app) return;

    const updatedAt = new Date().toISOString();
    const updatedApp: ArtistApplication = {
      ...app,
      status: 'rejected',
      reviewedAt: updatedAt,
      reviewedBy: currentUser?.name || 'Administrator',
      adminFeedback: feedback,
    };

    try {
      await updateDoc(doc(db, 'applications', appId), {
        status: 'rejected',
        reviewedAt: updatedApp.reviewedAt,
        reviewedBy: updatedApp.reviewedBy,
        adminFeedback: feedback,
      });
      if (app.userId) {
        await updateDoc(doc(db, 'users', app.userId), {
          applicationStatus: 'rejected',
          artistApplication: updatedApp,
          updatedAt,
        });
      }

      const notifId = `notif-app-rejected-${appId}-${Date.now()}`;
      await setDoc(doc(db, 'notifications', notifId), {
        id: notifId,
        userId: app.userId || app.userEmail,
        userEmail: app.userEmail?.toLowerCase(),
        type: 'artist_rejected',
        title: 'Artist request not approved',
        message: `${app.stageName}: ${feedback}`,
        readBy: [],
        createdAt: updatedAt,
        createdBy: PRIMARY_ADMIN_EMAIL,
        actionRoute: '/artistcreator',
      });

      setApplications((prev) => prev.map((a) => (a.id === appId ? updatedApp : a)));
      showToast(`Updated artist request for ${app.stageName}.`);
    } catch (err) {
      showToast(formatFirebaseError(err, 'Could not update artist application'), 'error');
    }
  };

  const dismissCelebrationModal = () => setCelebrationModal(null);

  const processPayout = (recordId: string) => {
    setPayoutRecords((prev) =>
      prev.map((rec) =>
        rec.id === recordId
          ? {
              ...rec,
              status: 'paid',
              processedAt: new Date().toISOString(),
              txRef: `TXN-LV-${Date.now().toString().slice(-7)}`,
            }
          : rec
      )
    );
  };

  const processAllDuePayouts = () => {
    setPayoutRecords((prev) =>
      prev.map((rec) =>
        rec.status !== 'paid'
          ? {
              ...rec,
              status: 'paid',
              processedAt: new Date().toISOString(),
              txRef: `TXN-LV-${Date.now().toString().slice(-7)}`,
            }
          : rec
      )
    );
  };

  const [isLogoutConfirmOpen, setIsLogoutConfirmOpen] = useState(false);
  const logoutCallbackRef = useRef<(() => void) | null>(null);

  const logout = async () => {
    try {
      await signOut(auth);
    } catch {}
    writeCachedUser(null);
    setCurrentUser(null);
    exitGuestMode();
    pendingActionRef.current = null;
  };

  const requestLogout = (onAfterConfirm?: () => void) => {
    logoutCallbackRef.current = onAfterConfirm || null;
    setIsLogoutConfirmOpen(true);
  };

  const cancelLogout = () => {
    setIsLogoutConfirmOpen(false);
    logoutCallbackRef.current = null;
  };

  const confirmLogout = async () => {
    const afterCb = logoutCallbackRef.current;
    logoutCallbackRef.current = null;
    setIsLogoutConfirmOpen(false);
    await logout();
    if (afterCb) {
      afterCb();
    }
  };

  const { showToast } = useToast();
  const likeInFlightRef = useRef<Set<string>>(new Set());
  const toggleLikeTrack = (trackId: string) => {
    if (!currentUser) {
      requireAuth(() => toggleLikeTrack(trackId), 'Sign in to like this song');
      return;
    }
    if (likeInFlightRef.current.has(trackId)) return;

    const prevUser = currentUser;
    const exists = currentUser.likedTrackIds.includes(trackId);
    const updated = exists
      ? currentUser.likedTrackIds.filter((id) => id !== trackId)
      : Array.from(new Set([...currentUser.likedTrackIds, trackId]));

    const updatedUser = { ...currentUser, likedTrackIds: updated };
    setCurrentUser(updatedUser);

    likeInFlightRef.current.add(trackId);
    const trackRef = doc(db, 'tracks', trackId);
    const userRef = doc(db, 'users', currentUser.id);
    Promise.all([
      updateDoc(userRef, { likedTrackIds: updated, updatedAt: new Date().toISOString() }),
      runTransaction(db, async (tx) => {
        const snap = await tx.get(trackRef);
        if (!snap.exists()) return;
        const data = snap.data() as { likedByUserIds?: string[]; likes?: number };
        const existingIds = Array.isArray(data.likedByUserIds) ? data.likedByUserIds.filter(Boolean) : [];
        const nextSet = new Set(existingIds);
        if (exists) nextSet.delete(prevUser.id);
        else nextSet.add(prevUser.id);
        const nextLikedBy = Array.from(nextSet);
        tx.update(trackRef, {
          likedByUserIds: nextLikedBy,
          likes: nextLikedBy.length,
        });
      }),
    ])
      .catch((err) => {
        console.warn('toggleLikeTrack failed, rolling back:', formatFirebaseError(err, 'Like failed'));
        setCurrentUser((cur) => (cur && cur.id === prevUser.id ? { ...cur, likedTrackIds: prevUser.likedTrackIds } : cur));
        void updateUserProfileFields(prevUser.id, { likedTrackIds: prevUser.likedTrackIds });
        showToast('Could not update like. Reverted.', 'error');
      })
      .finally(() => {
        likeInFlightRef.current.delete(trackId);
      });
  };

  const artistLikeInFlightRef = useRef<Set<string>>(new Set());
  const toggleLikeArtist = (artistId: string) => {
    if (!currentUser) {
      requireAuth(() => toggleLikeArtist(artistId), 'Sign in to like this artist');
      return;
    }
    if (artistLikeInFlightRef.current.has(artistId)) return;

    const prevUser = currentUser;
    const currentLiked = currentUser.likedArtistIds || [];
    const exists = currentLiked.includes(artistId);
    const updated = exists ? currentLiked.filter((id) => id !== artistId) : Array.from(new Set([...currentLiked, artistId]));

    const updatedUser = { ...currentUser, likedArtistIds: updated };
    setCurrentUser(updatedUser);

    artistLikeInFlightRef.current.add(artistId);
    const artistRef = doc(db, 'artists', artistId);
    const userRef = doc(db, 'users', currentUser.id);
    Promise.all([
      updateDoc(userRef, { likedArtistIds: updated, updatedAt: new Date().toISOString() }),
      runTransaction(db, async (tx) => {
        const snap = await tx.get(artistRef);
        if (!snap.exists()) return;
        const data = snap.data() as { likedByUserIds?: string[] };
        const existingIds = Array.isArray(data.likedByUserIds) ? data.likedByUserIds.filter(Boolean) : [];
        const nextSet = new Set(existingIds);
        if (exists) nextSet.delete(prevUser.id);
        else nextSet.add(prevUser.id);
        const nextLikedBy = Array.from(nextSet);
        tx.update(artistRef, {
          likedByUserIds: nextLikedBy,
          likesCount: nextLikedBy.length,
        });
      }),
    ])
      .catch((err) => {
        console.warn('toggleLikeArtist failed, rolling back:', formatFirebaseError(err, 'Artist like failed'));
        setCurrentUser((cur) => (cur && cur.id === prevUser.id ? { ...cur, likedArtistIds: prevUser.likedArtistIds || [] } : cur));
        void updateUserProfileFields(prevUser.id, { likedArtistIds: prevUser.likedArtistIds || [] });
        showToast('Could not update artist like. Reverted.', 'error');
      })
      .finally(() => {
        artistLikeInFlightRef.current.delete(artistId);
      });
  };

  const followInFlightRef = useRef<Set<string>>(new Set());
  const toggleFollowArtist = (artistId: string) => {
    if (!currentUser) {
      requireAuth(() => toggleFollowArtist(artistId), 'Sign in to follow this artist');
      return;
    }
    if (followInFlightRef.current.has(artistId)) return;

    const prevUser = currentUser;
    const exists = currentUser.followingArtistIds.includes(artistId);
    const updated = exists
      ? currentUser.followingArtistIds.filter((id) => id !== artistId)
      : [...currentUser.followingArtistIds, artistId];

    const updatedUser = { ...currentUser, followingArtistIds: updated };
    setCurrentUser(updatedUser);
    followInFlightRef.current.add(artistId);

    // Sync follower count atomically & notify artist owner on follow
    Promise.all([
      updateDoc(doc(db, 'users', currentUser.id), {
        followingArtistIds: updated,
        updatedAt: new Date().toISOString(),
      }),
      runTransaction(db, async (tx) => {
        const aRef = doc(db, 'artists', artistId);
        const snap = await tx.get(aRef);
        if (!snap.exists()) return;
        const data = snap.data() as {
          followersCount?: number;
          ownerId?: string;
          ownerUserId?: string;
          claimedByUserId?: string;
          name?: string;
        };
        const prevCount = typeof data.followersCount === 'number' ? data.followersCount : 0;
        tx.update(aRef, {
          followersCount: Math.max(0, prevCount + (exists ? -1 : 1)),
        });
        const targetOwnerId = data.ownerId || data.ownerUserId || data.claimedByUserId;
        if (!exists && targetOwnerId && targetOwnerId !== prevUser.id) {
          const notifId = `notif-follow-${artistId}-${prevUser.id}-${Date.now()}`;
          void setDoc(doc(db, 'notifications', notifId), {
            id: notifId,
            userId: targetOwnerId,
            type: 'new_follower',
            category: 'promotional',
            title: `New follower for ${data.name || 'your artist page'}`,
            message: `${prevUser.name || 'A listener'} started following you on LOWERVIBE.`,
            readBy: [],
            createdAt: new Date().toISOString(),
            createdBy: prevUser.id,
            actionRoute: `/artists/${artistId}`,
          }).catch(() => {});
        }
      }),
    ])
      .catch((err) => {
        console.warn('toggleFollowArtist failed, rolling back:', formatFirebaseError(err, 'Follow failed'));
        setCurrentUser((cur) =>
          cur && cur.id === prevUser.id ? { ...cur, followingArtistIds: prevUser.followingArtistIds } : cur
        );
        void updateUserProfileFields(prevUser.id, { followingArtistIds: prevUser.followingArtistIds });
        showToast('Could not update follow status. Reverted.', 'error');
      })
      .finally(() => {
        followInFlightRef.current.delete(artistId);
      });
  };

  const createPlaylist = (
    name: string,
    description: string = '',
    coverArt?: string,
    meta?: {
      country?: string;
      region?: string;
      genre?: string;
      isPublic?: boolean;
      initialTrackIds?: string[];
    }
  ): Playlist => {
    if (!currentUser) throw new Error('Must be logged in');
    const nowIso = new Date().toISOString();
    const resolvedCountry = meta?.country || meta?.region || currentUser.country || 'Global';
    const initialTrackIds = Array.isArray(meta?.initialTrackIds)
      ? Array.from(new Set(meta.initialTrackIds.filter(Boolean)))
      : [];
    const newPl: Playlist = {
      id: 'pl-' + Date.now(),
      name: name.trim(),
      description: description.trim(),
      coverArt: coverArt || DEFAULT_ARTWORK_SVG,
      trackIds: initialTrackIds,
      createdBy: currentUser.id,
      creatorName: currentUser.name,
      isPublic: meta?.isPublic ?? true,
      followers: 1,
      country: resolvedCountry,
      region: resolvedCountry,
      genre: meta?.genre || 'Mixed',
      plays: 0,
      likes: 0,
      likedByUserIds: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const userId = currentUser.id;
    const nextPlaylists = [newPl, ...(currentUser.playlists || []).filter((p) => p.id !== newPl.id)];
    setCurrentUser((prev) =>
      prev && prev.id === userId ? { ...prev, playlists: nextPlaylists } : prev
    );
    void updateUserProfileFields(userId, { playlists: nextPlaylists });

    // Persist both public and private playlists to /playlists (owner-scoped in firestore.rules)
    void durableSetDoc('playlists', newPl.id, newPl as unknown as Record<string, unknown>, {
      merge: true,
      mirrorBackup: true,
    });
    return newPl;
  };

  const addTrackToPlaylist = (playlistId: string, trackId: string, fallbackPlaylist?: Playlist) => {
    if (!currentUser) return;
    const userId = currentUser.id;
    const nowIso = new Date().toISOString();
    const existingList = currentUser.playlists || [];
    const hasInList = existingList.some((pl) => pl.id === playlistId);
    const sourceList = hasInList
      ? existingList
      : fallbackPlaylist && fallbackPlaylist.createdBy === userId
      ? [fallbackPlaylist, ...existingList]
      : existingList;

    let updatedTarget: Playlist | null = null;
    const updatedPls = sourceList.map((pl) => {
      if (pl.id === playlistId && !pl.trackIds.includes(trackId)) {
        updatedTarget = {
          ...pl,
          trackIds: [...pl.trackIds, trackId],
          updatedAt: nowIso,
        };
        return updatedTarget;
      }
      return pl;
    });

    if (!updatedTarget) return;
    setCurrentUser((prev) =>
      prev && prev.id === userId ? { ...prev, playlists: updatedPls } : prev
    );
    void updateUserProfileFields(userId, { playlists: updatedPls });

    const safeDoc = updatedTarget as Playlist;
    void durableSetDoc('playlists', playlistId, safeDoc as unknown as Record<string, unknown>, {
      merge: true,
    });
    void flushPendingSyncOperations();
  };

  const updateCurrentUser = async (updates: Partial<User>): Promise<{ success: boolean; error?: string }> => {
    if (!currentUser || !auth.currentUser || auth.currentUser.uid !== currentUser.id) {
      return { success: false, error: 'Permission denied: you can only edit your own profile.' };
    }
    const {
      id: _ignoreId,
      email: _ignoreEmail,
      isAdmin: _ignoreAdmin,
      role: _ignoreRole,
      isDeactivated: _ignoreDeactivated,
      ...safeUpdates
    } = updates;
    const previous = currentUser;
    const updated = { ...currentUser, ...safeUpdates };
    setCurrentUser(updated);
    const res = await updateUserProfileFields(currentUser.id, safeUpdates);
    if (!res.success) {
      setCurrentUser(previous);
      return { success: false, error: res.error };
    }
    return { success: true };
  };

  const signInAdminWithGoogle = async (): Promise<{
    success: boolean;
    error?: string;
    errorCode?: string;
  }> => {
    try {
      if (hasNativeExternalGoogleLogin()) {
        const originUrl =
          typeof window !== 'undefined' && window.location?.origin?.startsWith('http')
            ? window.location.origin
            : 'https://lowervibemusic.web.app';
        const nonce = `lv_adm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const nativeRes = await waitForNativeGoogleAuthPayload(originUrl, nonce, true);
        if (nativeRes.error) {
          return { success: false, error: nativeRes.error };
        }
        if (!nativeRes.idToken && !nativeRes.accessToken) {
          return { success: false, error: 'Google verification did not return credentials. Please try again.' };
        }
        const credential = GoogleAuthProvider.credential(
          nativeRes.idToken || null,
          nativeRes.accessToken || null
        );
        const cred = await signInWithCredential(auth, credential);
        const synced = await syncSignedInGoogleUserProfile(cred.user, { requireAdmin: true });
        return synced.success ? { success: true } : { success: false, error: synced.error };
      }

      void setPersistence(auth, indexedDBLocalPersistence)
        .catch(() => setPersistence(auth, browserLocalPersistence))
        .catch(() => {});

      const cred = await signInWithPopup(auth, adminGoogleAuthProvider);
      const fbUser = cred.user;
      if (!fbUser) return { success: false, error: 'Google sign-in returned no user.' };
      const synced = await syncSignedInGoogleUserProfile(fbUser, { requireAdmin: true });
      return synced.success ? { success: true } : { success: false, error: synced.error };
    } catch (err: any) {
      const code = extractAuthErrorCode(err);
      if (
        (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') &&
        !hasNativeExternalGoogleLogin()
      ) {
        try {
          sessionStorage.setItem(
            GOOGLE_REDIRECT_STATE_KEY,
            JSON.stringify({ isAdmin: true, termsAccepted: true })
          );
          await signInWithRedirect(auth, adminGoogleAuthProvider);
          return { success: false, error: 'Redirecting to Google Sign-In...', errorCode: code };
        } catch (redirErr) {
          return {
            success: false,
            error: mapFirebaseAuthError(redirErr),
            errorCode: extractAuthErrorCode(redirErr),
          };
        }
      }
      return {
        success: false,
        error: mapFirebaseAuthError(err),
        errorCode: code,
      };
    }
  };

  const adminLogin = async (
    _password: string
  ): Promise<{ success: boolean; error?: string; errorCode?: string }> => {
    return {
      success: false,
      error: `Administration sign-in requires Google Login Auth with ${PRIMARY_ADMIN_EMAIL}.`,
    };
  };

  const adminInitialize = async (
    _password: string
  ): Promise<{ success: boolean; error?: string; errorCode?: string }> => {
    return {
      success: false,
      error: `Administration uses Google Login Auth only (${PRIMARY_ADMIN_EMAIL}).`,
    };
  };

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        firebaseProviders,
        emailVerified,
        isGuestMode,
        isAuthenticated: Boolean(currentUser),
        isArtist: currentUser?.role === 'artist',
        isAdmin: isVerifiedAdminGoogleSession() && currentUser?.email?.toLowerCase() === PRIMARY_ADMIN_EMAIL,
        authReady,
        userSettings,
        updateUserSettings,
        enterGuestMode,
        exitGuestMode,
        loginWithEmail,
        registerWithEmail,
        signInWithGoogle,
        signInAdminWithGoogle,
        resetPassword,
        resendVerification,
        refreshEmailVerification,
        refreshUserProfile,
        acceptLatestTerms,
        needTermsUpdateAck,
        updateHandleWithCooldown,
        changePassword,
        linkGoogle,
        unlinkProvider,
        signOutOtherSessions,
        deleteAccount,
        upgradeListenerToArtist,
        reauthPromptOpen,
        reauthPromptReason,
        requireReauth,
        submitReauth,
        cancelReauth,
        adminLogin,
        adminInitialize,
        logout,
        isLogoutConfirmOpen,
        requestLogout,
        confirmLogout,
        cancelLogout,
        toggleLikeTrack,
        toggleLikeArtist,
        toggleFollowArtist,
        createPlaylist,
        addTrackToPlaylist,
        updateCurrentUser,
        requireAuth,
        authModalOpen,
        authPromptReason,
        openAuthGateModal,
        closeAuthGateModal,
        executePendingAction,
        applications,
        submitArtistApplication,
        approveArtistApplication,
        rejectArtistApplication,
        checkAutoApprovalNow,
        celebrationModal,
        dismissCelebrationModal,
        payoutRecords,
        processPayout,
        processAllDuePayouts,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
