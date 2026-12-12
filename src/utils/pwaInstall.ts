import {
  CREATOR_PWA_INSTALLED_KEY,
  MAIN_PWA_INSTALLED_KEY,
  PwaAppTarget,
  setActivePwaManifest,
} from './pwaManifest';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform?: string }>;
}

declare global {
  interface Window {
    __lvDeferredInstallPrompt?: BeforeInstallPromptEvent | null;
    __lvAppInstalledEventFired?: boolean;
    __lvCreatorInstalledEventFired?: boolean;
  }
}

type PwaStateListener = () => void;

const listeners = new Set<PwaStateListener>();
let initialized = false;
let swRegistration: ServiceWorkerRegistration | null = null;
let swUpdateAvailable = false;

function notifyListeners(): void {
  listeners.forEach((cb) => {
    try {
      cb();
    } catch {}
  });
}

export function subscribePwaInstallState(listener: PwaStateListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isRunningStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const isStandaloneDisplay =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: window-controls-overlay)').matches ||
      window.matchMedia('(display-mode: minimal-ui)').matches;
    const isIosStandalone =
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    const isAndroidTwaReferrer =
      typeof document !== 'undefined' &&
      typeof document.referrer === 'string' &&
      document.referrer.startsWith('android-app://');
    const isCapacitorNative = Boolean(
      (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor
        ?.isNativePlatform?.()
    );
    return isStandaloneDisplay || isIosStandalone || isAndroidTwaReferrer || isCapacitorNative;
  } catch {
    return false;
  }
}

export function isIOSDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent.toLowerCase();
  const isAppleTouchMac =
    navigator.platform === 'MacIntel' && typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 1;
  return /iphone|ipad|ipod/.test(ua) || isAppleTouchMac;
}

export function isAndroidDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return /android/i.test(window.navigator.userAgent);
}

export type InstallBrowserKind =
  | 'android_chrome'
  | 'android_samsung'
  | 'android_firefox'
  | 'android_edge'
  | 'android_browser'
  | 'ios_safari'
  | 'ios_other'
  | 'desktop_chromium'
  | 'desktop_other';

export function getInstallBrowserKind(): InstallBrowserKind {
  if (typeof window === 'undefined') return 'desktop_other';
  const ua = window.navigator.userAgent;
  if (isIOSDevice()) {
    const isSafari = /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
    return isSafari ? 'ios_safari' : 'ios_other';
  }
  if (isAndroidDevice()) {
    if (/SamsungBrowser/i.test(ua)) return 'android_samsung';
    if (/Firefox|FxiOS/i.test(ua)) return 'android_firefox';
    if (/EdgA|Edg\//i.test(ua)) return 'android_edge';
    if (/Chrome|CriOS/i.test(ua)) return 'android_chrome';
    return 'android_browser';
  }
  if (/Chrome|Edg\/|OPR\//i.test(ua)) {
    return 'desktop_chromium';
  }
  return 'desktop_other';
}

export function getDeferredInstallPrompt(): BeforeInstallPromptEvent | null {
  if (typeof window === 'undefined') return null;
  return window.__lvDeferredInstallPrompt || null;
}

export function clearDeferredInstallPrompt(): void {
  if (typeof window === 'undefined') return;
  window.__lvDeferredInstallPrompt = null;
  notifyListeners();
}

export function getStoredInstalledFlags(): {
  mainInstalled: boolean;
  creatorInstalled: boolean;
  isStandalone: boolean;
  isCreatorStandalone: boolean;
} {
  if (typeof window === 'undefined') {
    return {
      mainInstalled: false,
      creatorInstalled: false,
      isStandalone: false,
      isCreatorStandalone: false,
    };
  }
  const standalone = isRunningStandalone();
  let isCreatorParam = false;
  try {
    const params = new URLSearchParams(window.location.search);
    isCreatorParam = params.get('standalone') === 'artist';
  } catch {}
  const isCreatorStandalone = standalone && isCreatorParam;
  const isMainStandalone = standalone && !isCreatorStandalone;

  let storedMain = false;
  let storedCreator = false;
  try {
    if (isMainStandalone) {
      localStorage.setItem(MAIN_PWA_INSTALLED_KEY, 'true');
    }
    if (isCreatorStandalone) {
      localStorage.setItem(CREATOR_PWA_INSTALLED_KEY, 'true');
    }
    storedMain = localStorage.getItem(MAIN_PWA_INSTALLED_KEY) === 'true';
    storedCreator = localStorage.getItem(CREATOR_PWA_INSTALLED_KEY) === 'true';
  } catch {}

  return {
    mainInstalled: isMainStandalone || storedMain || Boolean(window.__lvAppInstalledEventFired),
    creatorInstalled:
      isCreatorStandalone || storedCreator || Boolean(window.__lvCreatorInstalledEventFired),
    isStandalone: standalone,
    isCreatorStandalone,
  };
}

export function markAppInstalled(target: PwaAppTarget = 'main'): void {
  if (typeof window === 'undefined') return;
  window.__lvDeferredInstallPrompt = null;
  if (target === 'creator') {
    window.__lvCreatorInstalledEventFired = true;
  } else {
    window.__lvAppInstalledEventFired = true;
  }
  try {
    localStorage.setItem(
      target === 'creator' ? CREATOR_PWA_INSTALLED_KEY : MAIN_PWA_INSTALLED_KEY,
      'true'
    );
  } catch {}
  window.dispatchEvent(new Event('lowervibe:pwa-installed'));
  notifyListeners();
}

function clearTargetInstalledFlag(target: PwaAppTarget): void {
  if (typeof window === 'undefined') return;
  if (target === 'creator') {
    window.__lvCreatorInstalledEventFired = false;
  } else {
    window.__lvAppInstalledEventFired = false;
  }
  try {
    localStorage.removeItem(
      target === 'creator' ? CREATOR_PWA_INSTALLED_KEY : MAIN_PWA_INSTALLED_KEY
    );
  } catch {}
}

export function initEarlyPwaInstallCapture(): void {
  if (typeof window === 'undefined' || initialized) return;
  initialized = true;

  const syncInstalledRelatedApps = () => {
    const navWithRelated = window.navigator as Navigator & {
      getInstalledRelatedApps?: () => Promise<Array<{ id?: string; platform?: string; url?: string }>>;
    };
    if (typeof navWithRelated.getInstalledRelatedApps !== 'function') return;
    navWithRelated
      .getInstalledRelatedApps()
      .then((apps) => {
        if (Array.isArray(apps) && apps.length > 0) {
          const hasMain = apps.some((a) => !a.url || !a.url.includes('manifest-creator'));
          const hasCreator = apps.some((a) => Boolean(a.url && a.url.includes('manifest-creator')));
          if (hasMain) markAppInstalled('main');
          if (hasCreator) markAppInstalled('creator');
        } else if (
          Array.isArray(apps) &&
          apps.length === 0 &&
          !isRunningStandalone() &&
          window.location.hostname === 'lowervibemusic.web.app'
        ) {
          clearTargetInstalledFlag('main');
          notifyListeners();
        }
      })
      .catch(() => {});
  };

  const handleBeforeInstallPrompt = (e: Event) => {
    e.preventDefault();
    window.__lvDeferredInstallPrompt = e as BeforeInstallPromptEvent;
    const manifestHref =
      document.head.querySelector('link[rel="manifest"]')?.getAttribute('href') || '';
    const activeTarget: PwaAppTarget = manifestHref.includes('creator') ? 'creator' : 'main';
    clearTargetInstalledFlag(activeTarget);
    notifyListeners();
  };

  const handleAppInstalled = () => {
    const manifestHref =
      document.head.querySelector('link[rel="manifest"]')?.getAttribute('href') || '';
    const activeTarget: PwaAppTarget = manifestHref.includes('creator') ? 'creator' : 'main';
    markAppInstalled(activeTarget);
  };

  const handleCustomSync = () => {
    notifyListeners();
  };

  const handleVisibilitySync = () => {
    if (document.visibilityState === 'visible') {
      syncInstalledRelatedApps();
      notifyListeners();
    }
  };

  window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  window.addEventListener('appinstalled', handleAppInstalled);
  window.addEventListener('lowervibe:pwa-installed', handleCustomSync);
  window.addEventListener('lowervibe:pwa-prompt-ready', handleCustomSync);
  document.addEventListener('visibilitychange', handleVisibilitySync);

  try {
    const standaloneMedia = window.matchMedia('(display-mode: standalone)');
    if (typeof standaloneMedia.addEventListener === 'function') {
      standaloneMedia.addEventListener('change', handleCustomSync);
    } else if (typeof standaloneMedia.addListener === 'function') {
      standaloneMedia.addListener(handleCustomSync);
    }
  } catch {}

  syncInstalledRelatedApps();
}

export async function triggerNativeInstall(
  target: PwaAppTarget = 'main'
): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  setActivePwaManifest(target);
  const promptEvent = getDeferredInstallPrompt();
  if (!promptEvent) {
    return 'unavailable';
  }
  try {
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    if (outcome === 'accepted') {
      markAppInstalled(target);
      return 'accepted';
    }
    return 'dismissed';
  } catch {
    clearDeferredInstallPrompt();
    return 'unavailable';
  }
}

export function registerPwaServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => {
        swRegistration = reg;
        if (reg.waiting) {
          swUpdateAvailable = true;
          notifyListeners();
        }
        reg.addEventListener('updatefound', () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              swUpdateAvailable = true;
              notifyListeners();
            }
          });
        });
      })
      .catch((err) => {
        console.warn('Service worker registration failed:', err);
      });
  });

  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshing) return;
    refreshing = true;
    swUpdateAvailable = false;
    notifyListeners();
  });
}

export function isSwUpdateAvailable(): boolean {
  return swUpdateAvailable;
}

export function applySwUpdate(): void {
  if (!swRegistration) {
    window.location.reload();
    return;
  }
  if (swRegistration.waiting) {
    swRegistration.waiting.postMessage({ type: 'SKIP_WAITING' });
    window.setTimeout(() => {
      window.location.reload();
    }, 320);
  } else {
    void swRegistration.update().then(() => window.location.reload());
  }
}
