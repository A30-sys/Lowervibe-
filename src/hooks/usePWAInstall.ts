import { useCallback, useEffect, useState } from 'react';
import {
  applySwUpdate,
  getDeferredInstallPrompt,
  getInstallBrowserKind,
  getStoredInstalledFlags,
  initEarlyPwaInstallCapture,
  isAndroidDevice,
  isIOSDevice,
  isSwUpdateAvailable,
  subscribePwaInstallState,
  triggerNativeInstall,
} from '../utils/pwaInstall';
import { PwaAppTarget } from '../utils/pwaManifest';

export function usePWAInstall() {
  const [hasDeferredPrompt, setHasDeferredPrompt] = useState<boolean>(() =>
    Boolean(getDeferredInstallPrompt())
  );
  const [flags, setFlags] = useState(() => getStoredInstalledFlags());
  const [swUpdateReady, setSwUpdateReady] = useState<boolean>(() => isSwUpdateAvailable());
  const [isIOS] = useState<boolean>(() => isIOSDevice());
  const [isAndroid] = useState<boolean>(() => isAndroidDevice());
  const [browserKind] = useState(() => getInstallBrowserKind());

  useEffect(() => {
    initEarlyPwaInstallCapture();

    const sync = () => {
      setHasDeferredPrompt(Boolean(getDeferredInstallPrompt()));
      setFlags(getStoredInstalledFlags());
      setSwUpdateReady(isSwUpdateAvailable());
    };

    sync();
    const unsub = subscribePwaInstallState(sync);
    return unsub;
  }, []);

  const install = useCallback(async (target: PwaAppTarget = 'main') => {
    return triggerNativeInstall(target);
  }, []);

  return {
    isInstallable: hasDeferredPrompt,
    isInstalled: flags.isStandalone || flags.mainInstalled,
    isMainInstalled: flags.mainInstalled,
    isCreatorInstalled: flags.creatorInstalled,
    isStandalone: flags.isStandalone,
    isCreatorStandalone: flags.isCreatorStandalone,
    isIOS,
    isAndroid,
    browserKind,
    swUpdateReady,
    install,
    applyUpdate: applySwUpdate,
  };
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}
