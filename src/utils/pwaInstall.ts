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
    creatorInstalled: isCreatorStandalone || storedCreator,
    isStandalone: standalone,
    isCreatorStandalone,
  };
}

export function markAppInstalled(target: PwaAppTarget = 'main'): void {
  if (typeof window === 'undefined') return;
  window.__lvDeferredInstallPrompt = null;
  window.__lvAppInstalledEventFired = true;
  try {
    localStorage.setItem(
      target === 'creator' ? CREATOR_PWA_INSTALLED_KEY : MAIN_PWA_INSTALLED_KEY,
      'true'
    );
  } catch {}
  window.dispatchEvent(new Event('lowervibe:pwa-installed'));
  notifyListeners();
}

export function initEarlyPwaInstallCapture(): void {
  if (typeof window === 'undefined' || initialized) return;
  initialized = true;

  const handleBeforeInstallPrompt = (e: Event) => {
    e.preventDefault();
    window.__lvDeferredInstallPrompt = e as BeforeInstallPromptEvent;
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

  window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  window.addEventListener('appinstalled', handleAppInstalled);
  window.addEventListener('lowervibe:pwa-installed', handleCustomSync);
  window.addEventListener('lowervibe:pwa-prompt-ready', handleCustomSync);

  // Check if a native WebAPK / TWA is already linked via getInstalledRelatedApps
  const navWithRelated = window.navigator as Navigator & {
    getInstalledRelatedApps?: () => Promise<Array<{ id?: string; platform?: string; url?: string }>>;
  };
  if (typeof navWithRelated.getInstalledRelatedApps === 'function') {
    navWithRelated
      .getInstalledRelatedApps()
      .then((apps) => {
        if (Array.isArray(apps) && apps.length > 0) {
          markAppInstalled('main');
        }
      })
      .catch(() => {});
  }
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
