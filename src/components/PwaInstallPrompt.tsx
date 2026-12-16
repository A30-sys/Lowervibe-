import {
  Bell,
  CheckCircle2,
  Download,
  Headphones,
  Lock,
  MoreVertical,
  Music,
  RefreshCw,
  Share,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useRouter } from '../context/RouterContext';
import { useToast } from '../context/ToastContext';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { isRunningInsideNativeAndroidApk } from '../services/nativeAndroidBridge';
import { triggerHaptic } from '../utils/haptics';
import { PwaAppTarget, setActivePwaManifest } from '../utils/pwaManifest';

const SESSION_DISMISS_MAIN_KEY = 'lowervibe_install_dismissed_main_session_v1';
const SESSION_DISMISS_CREATOR_KEY = 'lowervibe_install_dismissed_creator_session_v1';
const APP_ICON_SRC = '/icons/pwa-192x192.png';

export const PwaInstallPrompt: React.FC = () => {
  const { currentUser, isArtist, isAdmin, updateUserSettings } = useAuth();
  const { language, t } = useLanguage();
  const { currentRoute, navigate } = useRouter();
  const { showToast } = useToast();
  const isNy = language === 'ny';

  const {
    isInstallable,
    isMainInstalled,
    isCreatorInstalled,
    isStandalone,
    isIOS,
    isAndroid,
    browserKind,
    swUpdateReady,
    install,
    applyUpdate,
  } = usePWAInstall();

  const [showTopBar, setShowTopBar] = useState(false);
  const [showGuideSheet, setShowGuideSheet] = useState(false);
  const [targetApp, setTargetApp] = useState<PwaAppTarget>('main');
  const [platformTab, setPlatformTab] = useState<'android' | 'ios'>(() =>
    isIOS ? 'ios' : 'android'
  );
  const [installNotice, setInstallNotice] = useState<string | null>(null);
  const [isPrompting, setIsPrompting] = useState(false);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [apkInfo, setApkInfo] = useState<{
    checked: boolean;
    available: boolean;
    downloadUrl: string | null;
    mode: 'direct' | 'json-blob' | 'none';
    sizeBytes: number | null;
    reason?: string | null;
  }>({
    checked: false,
    available: false,
    downloadUrl: null,
    mode: 'none',
    sizeBytes: null,
    reason: null,
  });
  const [apkBlobUrl, setApkBlobUrl] = useState<string | null>(null);
  const [apkPreparing, setApkPreparing] = useState(false);
  const isNativeApk = isRunningInsideNativeAndroidApk();

  const isApprovedArtist = Boolean(
    currentUser &&
      (isArtist ||
        isAdmin ||
        currentUser.role === 'artist' ||
        currentUser.applicationStatus === 'approved')
  );

  useEffect(() => {
    setPlatformTab(isIOS ? 'ios' : 'android');
  }, [isIOS]);

  useEffect(() => {
    let active = true;
    const probeApk = async () => {
      try {
        const res = await fetch('/api/apk/status');
        if (res.ok && res.headers.get('content-type')?.includes('application/json')) {
          const data = (await res.json()) as {
            available?: boolean;
            downloadUrl?: string | null;
            sizeBytes?: number | null;
            reason?: string | null;
          };
          if (!active) return;
          if (data.available && data.downloadUrl) {
            setApkInfo({
              checked: true,
              available: true,
              downloadUrl: data.downloadUrl,
              mode: 'direct',
              sizeBytes: typeof data.sizeBytes === 'number' ? data.sizeBytes : null,
              reason: data.reason || null,
            });
            return;
          }
        }
      } catch {}

      try {
        const head = await fetch('/downloads/lowervibe-v2.apk', { method: 'HEAD' });
        const ct = (head.headers.get('content-type') || '').toLowerCase();
        const isBinaryApk =
          head.ok && !ct.includes('text/html') && !ct.includes('application/json');
        if (isBinaryApk) {
          if (!active) return;
          setApkInfo({
            checked: true,
            available: true,
            downloadUrl: '/downloads/lowervibe-v2.apk',
            mode: 'direct',
            sizeBytes: Number(head.headers.get('content-length') || 0) || null,
            reason: null,
          });
          return;
        }
      } catch {}

      try {
        const jsonHead = await fetch('/downloads/lowervibe-v2.json', { method: 'HEAD' });
        const jct = (jsonHead.headers.get('content-type') || '').toLowerCase();
        if (jsonHead.ok && jct.includes('application/json')) {
          if (!active) return;
          setApkInfo({
            checked: true,
            available: true,
            downloadUrl: '/downloads/lowervibe-v2.json',
            mode: 'json-blob',
            sizeBytes: Number(jsonHead.headers.get('content-length') || 0)
              ? Math.round(Number(jsonHead.headers.get('content-length') || 0) * 0.74)
              : null,
            reason: null,
          });
          return;
        }
      } catch {}

      if (!active) return;
      setApkInfo({
        checked: true,
        available: false,
        downloadUrl: null,
        mode: 'none',
        sizeBytes: null,
        reason: null,
      });
    };
    void probeApk();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!showGuideSheet || apkInfo.mode !== 'json-blob' || !apkInfo.downloadUrl || apkBlobUrl) {
      return;
    }
    let cancelled = false;
    setApkPreparing(true);
    fetch(apkInfo.downloadUrl)
      .then((res) => (res.ok ? res.json() : null))
      .then((payload: { base64?: string; sizeBytes?: number } | null) => {
        if (cancelled || !payload?.base64) return;
        const binStr = atob(payload.base64);
        const bytes = new Uint8Array(binStr.length);
        for (let i = 0; i < binStr.length; i += 1) {
          bytes[i] = binStr.charCodeAt(i);
        }
        const blob = new Blob([bytes], { type: 'application/vnd.android.package-archive' });
        const objectUrl = URL.createObjectURL(blob);
        setApkBlobUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return objectUrl;
        });
        if (typeof payload.sizeBytes === 'number') {
          setApkInfo((prev) => ({ ...prev, sizeBytes: payload.sizeBytes || prev.sizeBytes }));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setApkPreparing(false);
      });

    return () => {
      cancelled = true;
    };
  }, [showGuideSheet, apkInfo.mode, apkInfo.downloadUrl, apkBlobUrl]);

  useEffect(() => {
    return () => {
      if (apkBlobUrl) {
        URL.revokeObjectURL(apkBlobUrl);
      }
    };
  }, [apkBlobUrl]);

  useEffect(() => {
    const handleOpenInstallModal = (e: Event) => {
      const detail = (e as CustomEvent<{ target?: PwaAppTarget; direct?: boolean }>).detail;
      const nextTarget: PwaAppTarget = detail?.target === 'creator' ? 'creator' : 'main';
      setTargetApp(nextTarget);
      if (nextTarget === 'main' || isApprovedArtist) {
        setActivePwaManifest(nextTarget);
      } else {
        setActivePwaManifest('main');
      }
      setInstallNotice(null);
      setShowTopBar(true);
      setShowGuideSheet(true);
    };

    window.addEventListener('lowervibe:open-install-prompt', handleOpenInstallModal);
    return () => {
      window.removeEventListener('lowervibe:open-install-prompt', handleOpenInstallModal);
    };
  }, [isApprovedArtist]);

  useEffect(() => {
    const skipAutoRoutes = new Set([
      'login',
      'register',
      'forgot_password',
      'admin',
      'admin_login',
      'admin_dashboard',
      'admin_access_denied',
    ]);

    if (isStandalone || isNativeApk || skipAutoRoutes.has(currentRoute.route)) {
      setShowTopBar(false);
      return;
    }

    const wantCreator = currentRoute.route === 'studio' && isApprovedArtist;
    const desiredTarget: PwaAppTarget = wantCreator ? 'creator' : 'main';
    const alreadyInstalled = wantCreator ? isCreatorInstalled : isMainInstalled;
    const dismissKey = wantCreator ? SESSION_DISMISS_CREATOR_KEY : SESSION_DISMISS_MAIN_KEY;

    let dismissedThisSession = false;
    try {
      dismissedThisSession = sessionStorage.getItem(dismissKey) === 'true';
    } catch {}

    if (alreadyInstalled || dismissedThisSession) {
      setShowTopBar(false);
      return;
    }

    const timer = window.setTimeout(() => {
      setTargetApp(desiredTarget);
      setActivePwaManifest(desiredTarget);
      setShowTopBar(true);
    }, wantCreator ? 420 : 480);

    return () => window.clearTimeout(timer);
  }, [
    isStandalone,
    isNativeApk,
    isApprovedArtist,
    isMainInstalled,
    isCreatorInstalled,
    currentRoute.route,
    currentUser?.id,
  ]);

  const handleSelectTarget = (next: PwaAppTarget) => {
    setTargetApp(next);
    setInstallNotice(null);
    if (next === 'main' || isApprovedArtist) {
      setActivePwaManifest(next);
    } else {
      setActivePwaManifest('main');
    }
  };

  const requestDeviceAlertsIfSupported = async () => {
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      try {
        const perm = await Notification.requestPermission();
        if (perm === 'granted') {
          await updateUserSettings({
            notifications: {
              newReleasesPush: true,
              payoutUpdatesPush: true,
              productNewsPush: true,
              soundEnabled: true,
            },
          });
        }
      } catch {}
    }
  };

  const handleInstallClick = async (fromTopBar = false) => {
    triggerHaptic('tap');
    if (targetApp === 'creator' && !isApprovedArtist) {
      setShowGuideSheet(true);
      return;
    }

    if (fromTopBar && isAndroid && targetApp === 'main' && apkInfo.available && apkInfo.downloadUrl) {
      setShowGuideSheet(true);
      return;
    }

    setIsPrompting(true);
    try {
      setActivePwaManifest(targetApp);
      const outcome = await install(targetApp);
      if (outcome === 'accepted') {
        triggerHaptic('confirm');
        await requestDeviceAlertsIfSupported();
        setShowTopBar(false);
        setShowGuideSheet(false);
        showToast(
          isNy
            ? 'LOWERVIBE App ikuikidwa pa foni yanu!'
            : `${targetApp === 'creator' ? 'LOWERVIBE Creator' : 'LOWERVIBE'} is installing on your device!`,
          'success'
        );
        return;
      }

      await requestDeviceAlertsIfSupported();
      const appLabel = targetApp === 'creator' ? 'LOWERVIBE Creator' : 'LOWERVIBE';
      const fallbackMessage =
        platformTab === 'ios'
          ? browserKind === 'ios_other'
            ? isNy
              ? `Tsegulani tsambali mu Safari, dinani Share kenako "Add to Home Screen" kuti muike ${appLabel}.`
              : `Open this link in Apple Safari, tap Share, and choose "Add to Home Screen" to install ${appLabel}.`
            : isNy
            ? `Mu Safari, dinani batani la Share ndipo sankhani "Add to Home Screen" kuti muike ${appLabel}.`
            : `In Safari, tap Share below and choose "Add to Home Screen" to install ${appLabel}.`
          : browserKind === 'android_samsung'
          ? isNy
            ? `Mu Samsung Internet, dinani menyu ya ≡ (kapena chizindikiro cha Download) ndipo sankhani "Add page to → Home screen" ya ${appLabel}.`
            : `In Samsung Internet, tap the ≡ menu (or Download bar icon) and select "Add page to → Home screen" for ${appLabel}.`
          : browserKind === 'android_firefox'
          ? isNy
            ? `Mu Firefox Android, dinani ⋮ ndipo sankhani "Install" kuti muike ${appLabel} ngati app yeniyeni.`
            : `In Firefox for Android, tap the ⋮ menu and select "Install" to add ${appLabel} to your home screen.`
          : browserKind === 'desktop_chromium'
          ? isNy
            ? `Mu Chrome kapena Edge pa kompyuta, dinani chizindikiro cha Install (⊕) mu address bar kuti muike ${appLabel}.`
            : `Click the Install App icon (⊕) on the right side of your browser address bar to install ${appLabel}.`
          : isNy
          ? `Mu Chrome pa Android, dinani ⋮ pamwamba kumanja ndipo sankhani "Install app" kapena "Add to Home screen" ya ${appLabel}.`
          : `In Android Chrome, tap the ⋮ menu at top-right and select "Install app" (or "Add to Home screen") for ${appLabel}.`;
      setInstallNotice(fallbackMessage);
      if (fromTopBar) {
        setShowGuideSheet(true);
      }
    } finally {
      setIsPrompting(false);
    }
  };

  const handleDismiss = () => {
    triggerHaptic('tap');
    try {
      const sessionKey =
        targetApp === 'creator' ? SESSION_DISMISS_CREATOR_KEY : SESSION_DISMISS_MAIN_KEY;
      sessionStorage.setItem(sessionKey, 'true');
    } catch {}
    setShowTopBar(false);
    setShowGuideSheet(false);
  };

  // Show live app update bar from the top when a new release is ready
  if (swUpdateReady && !updateDismissed && !showGuideSheet) {
    return (
      <div
        className="fixed top-[calc(env(safe-area-inset-top,0px)+8px)] inset-x-3 sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-[520px] z-[65] lv-top-pop-down"
        role="region"
        aria-label={isNy ? 'Zosintha za pulogalamu' : 'App update available'}
      >
        <div className="flex items-center justify-between gap-2.5 px-3 py-2 rounded-2xl bg-[var(--surface)]/98 backdrop-blur-md border border-[var(--accent)]/50 shadow-[0_14px_38px_rgba(0,0,0,0.42)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={APP_ICON_SRC}
              alt="LOWERVIBE"
              className="w-9 h-9 rounded-xl object-cover border border-[var(--border)] shrink-0"
            />
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-[var(--text)] truncate">
                {isNy ? 'Pulogalamu ya LOWERVIBE yakonzedwa' : 'New LOWERVIBE update ready'}
              </div>
              <div className="text-[11px] text-[var(--text-muted)] truncate">
                {isNy ? 'Dinani kuti mubwezeretse mawonekedwe atsopano' : 'Tap to load the latest app speed & features'}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('confirm');
                applyUpdate();
              }}
              className="min-h-[44px] px-3.5 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{isNy ? 'Konza' : 'Update'}</span>
            </button>
            <button
              type="button"
              onClick={() => setUpdateDismissed(true)}
              aria-label={t('close', 'Close')}
              className="min-w-[44px] min-h-[44px] rounded-xl text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-2)] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!showTopBar && !showGuideSheet) return null;

  const isTargetInstalled = targetApp === 'creator' ? isCreatorInstalled : isMainInstalled;
  const isCreatorLocked = targetApp === 'creator' && !isApprovedArtist;

  return (
    <>
      {/* Top-of-Platform Pop-Down App Install Bar */}
      {showTopBar && !showGuideSheet && !isStandalone && !isNativeApk && !isTargetInstalled && (
        <div
          className="fixed top-[calc(env(safe-area-inset-top,0px)+8px)] inset-x-3 sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-[560px] z-[65] lv-top-pop-down"
          role="region"
          aria-label={isNy ? 'Ikani LOWERVIBE App' : 'Install LOWERVIBE App'}
        >
          <div className="flex items-center justify-between gap-2.5 px-3 py-2 rounded-2xl bg-[var(--surface)]/[0.98] backdrop-blur-md border border-[var(--accent)]/45 shadow-[0_18px_46px_rgba(0,0,0,0.45)]">
            <button
              type="button"
              onClick={() => setShowGuideSheet(true)}
              className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
            >
              <img
                src={APP_ICON_SRC}
                alt={targetApp === 'creator' ? 'LOWERVIBE Creator' : 'LOWERVIBE'}
                className="w-10 h-10 rounded-xl object-cover border border-[var(--border-strong)] shadow-xs shrink-0"
              />
              <div className="min-w-0">
                <div className="text-xs sm:text-[13px] font-extrabold text-[var(--text)] font-heading truncate">
                  {targetApp === 'creator' ? 'LOWERVIBE Creator' : 'LOWERVIBE App'}
                </div>
                <div className="text-[11px] text-[var(--text-muted)] truncate">
                  {isNy
                    ? isAndroid && apkInfo.available && targetApp === 'main'
                      ? 'LOWERVIBE V.2 APK · Tsitsani mwachindunji'
                      : 'Nyimbo popanda intaneti & phokoso la zidziwitso'
                    : isAndroid && apkInfo.available && targetApp === 'main'
                    ? 'Direct Android APK · Works on any browser'
                    : isInstallable
                    ? '1-tap install · Offline music & lock-screen player'
                    : 'Offline audio, lock-screen player & alerts'}
                </div>
              </div>
            </button>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                disabled={isPrompting}
                onClick={() => void handleInstallClick(true)}
                className="min-h-[44px] px-3.5 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs hover:brightness-95 active:scale-95 transition disabled:opacity-70"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isPrompting
                    ? isNy
                      ? 'Ikuyamba...'
                      : 'Opening...'
                    : isAndroid && apkInfo.available && targetApp === 'main'
                    ? isNy
                      ? 'Tengani APK'
                      : 'Get APK'
                    : isNy
                    ? 'Ikani App'
                    : 'Install App'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleDismiss}
                className="min-w-[44px] min-h-[44px] rounded-xl text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-2)] flex items-center justify-center transition cursor-pointer shrink-0"
                aria-label={t('close', 'Close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top-Anchored Full App Installation Sheet (1-Tap Native + Dual App + iOS/Android Steps) */}
      {showGuideSheet && (
        <div
          className="fixed inset-0 z-[70] flex items-start justify-center pt-[calc(env(safe-area-inset-top,0px)+10px)] px-3 sm:px-6 pb-6 bg-black/70 backdrop-blur-sm animate-fadeIn overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Install LOWERVIBE App"
          onClick={() => setShowGuideSheet(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md bg-[var(--surface)] border border-[var(--border-strong)] rounded-3xl p-5 sm:p-6 shadow-2xl space-y-4 text-[var(--text)] lv-top-pop-down"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={APP_ICON_SRC}
                  alt={targetApp === 'creator' ? 'LOWERVIBE Creator' : 'LOWERVIBE'}
                  className="w-12 h-12 rounded-2xl object-cover border border-[var(--border-strong)] shadow-sm shrink-0"
                />
                <div className="min-w-0">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--accent-text)] font-bold inline-flex items-center gap-1">
                    {targetApp === 'creator' ? (
                      <>
                        <ShieldCheck className="w-3 h-3" />
                        <span>
                          {isApprovedArtist
                            ? isNy
                              ? 'Pulogalamu ya Woimba'
                              : 'Approved Creator App'
                            : isNy
                            ? 'Ikufuna Kuvomerezedwa ndi Situdiyo'
                            : 'Requires Studio Approval'}
                        </span>
                      </>
                    ) : (
                      <>
                        <Headphones className="w-3 h-3" />
                        <span>{isNy ? 'Pulogalamu Yaikulu ya Foni' : 'Real Mobile & Desktop App'}</span>
                      </>
                    )}
                  </span>
                  <h3 className="text-base font-bold text-[var(--text)] font-heading leading-tight">
                    {targetApp === 'creator' ? 'LOWERVIBE Creator' : 'Install LOWERVIBE App'}
                  </h3>
                </div>
              </div>

              <button
                type="button"
                onClick={handleDismiss}
                className="min-w-[44px] min-h-[44px] text-[var(--text-muted)] hover:text-[var(--text)] rounded-xl hover:bg-[var(--surface-2)] transition cursor-pointer shrink-0 flex items-center justify-center"
                aria-label={t('close', 'Close')}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Dual App Selector */}
            <div className="p-1 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => handleSelectTarget('main')}
                className={`min-h-[42px] px-3 rounded-xl text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5 ${
                  targetApp === 'main'
                    ? 'bg-[var(--accent)] text-[var(--accent-contrast)] shadow-xs'
                    : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                <Headphones className="w-3.5 h-3.5" />
                <span>LOWERVIBE</span>
              </button>
              <button
                type="button"
                onClick={() => handleSelectTarget('creator')}
                className={`min-h-[42px] px-3 rounded-xl text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5 ${
                  targetApp === 'creator'
                    ? 'bg-[var(--accent)] text-[var(--accent-contrast)] shadow-xs'
                    : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                {isApprovedArtist ? <Music className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                <span>{t('creator_app', 'Creator App')}</span>
              </button>
            </div>

            {isCreatorLocked ? (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-[var(--violet)]">
                    <Lock className="w-4 h-4 shrink-0" />
                    <span>
                      {currentUser?.applicationStatus === 'pending'
                        ? t('studio_pending_badge', 'Pending approval')
                        : isNy
                        ? 'Lembani mu Situdiyo kuti mutsegule LOWERVIBE Creator'
                        : 'Apply in Studio to unlock LOWERVIBE Creator'}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                    {currentUser?.applicationStatus === 'pending'
                      ? isNy
                        ? 'Pempho lanu la woimba likudikira kuvomerezedwa ndi Oyang\'anira. Mukavomerezedwa, mutha kuika pulogalamu yapadera ya LOWERVIBE Creator.'
                        : 'Your artist application is waiting for Administrator approval. Once approved, you can install the separate LOWERVIBE Creator app directly onto your home screen.'
                      : isNy
                      ? 'Omvera atha kuika pulogalamu yaikulu ya LOWERVIBE tsopano. Kuti muike LOWERVIBE Creator, lembani ku Situdiyo ndi kudikira chilolezo.'
                      : 'Listeners can install the main LOWERVIBE app right now to explore all music. To install LOWERVIBE Creator, apply in Artist Creator Studio and wait for Admin approval.'}
                  </p>
                </div>

                <div className="flex gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleSelectTarget('main')}
                    className="flex-1 py-3 px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] text-xs font-semibold cursor-pointer min-h-[44px]"
                  >
                    {isNy ? 'Ikani Pulogalamu Yaikulu' : 'Install Main App'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowGuideSheet(false);
                      navigate(currentUser ? '/artistcreator' : '/register');
                    }}
                    className="flex-1 py-3 px-3 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold cursor-pointer min-h-[44px]"
                  >
                    {currentUser?.applicationStatus === 'pending'
                      ? isNy
                        ? 'Onani Momwe Zayendera'
                        : 'Check Approval'
                      : currentUser
                      ? t('apply_in_studio', 'Apply in Studio')
                      : t('create_account', 'Create Account')}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                  {targetApp === 'creator'
                    ? isNy
                      ? 'Ikani LOWERVIBE Creator pa foni yanu ngati pulogalamu yeniyeni kuti mukweze nyimbo, muone chiwerengero ndi kutenga ndalama mwachangu.'
                      : 'Install LOWERVIBE Creator onto your home screen as a standalone app for uploads, real-time analytics, and payouts.'
                    : isNy
                    ? 'Ikani pulogalamu ya LOWERVIBE pa foni kapena kompyuta yanu — ikugwira ntchito popanda browser bar, ikusunga nyimbo popanda intaneti ndipo ikubweretsa zidziwitso zaphokoso.'
                    : 'Install LOWERVIBE directly onto your home screen or desktop — full-screen app window, lock-screen controls, offline playback, and live chime alerts.'}
                </p>

                <div className="grid grid-cols-2 gap-2 text-[11px] text-[var(--text)]">
                  <div className="p-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] flex items-center gap-2">
                    <Smartphone className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                    <span>
                      {targetApp === 'creator'
                        ? isNy
                          ? 'Pulogalamu ya Woimba'
                          : 'Standalone Studio'
                        : isNy
                        ? 'Full Screen & Offline'
                        : 'Native Shell & Offline'}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] flex items-center gap-2">
                    <Bell className="w-4 h-4 text-[var(--violet)] shrink-0" />
                    <span>
                      {targetApp === 'creator'
                        ? isNy
                          ? 'Zidziwitso za Situdiyo'
                          : 'Studio & Payout Alerts'
                        : isNy
                        ? 'Zidziwitso Zaphokoso'
                        : 'Lock-Screen Alerts'}
                    </span>
                  </div>
                </div>

                <div className="p-1 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setPlatformTab('android');
                      setInstallNotice(null);
                    }}
                    className={`min-h-[40px] px-3 rounded-xl text-xs font-bold transition cursor-pointer ${
                      platformTab === 'android'
                        ? 'bg-[var(--surface)] text-[var(--text)] border border-[var(--border-strong)] shadow-xs'
                        : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    {isNy ? 'Android / Kompyuta' : 'Android / Desktop'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPlatformTab('ios');
                      setInstallNotice(null);
                    }}
                    className={`min-h-[40px] px-3 rounded-xl text-xs font-bold transition cursor-pointer ${
                      platformTab === 'ios'
                        ? 'bg-[var(--surface)] text-[var(--text)] border border-[var(--border-strong)] shadow-xs'
                        : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    iPhone &amp; iPad
                  </button>
                </div>

                {platformTab === 'android' ? (
                  <div className="space-y-2.5">
                    {targetApp === 'main' && (
                      <div className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--accent)]/45 text-xs text-[var(--text)] space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[var(--accent-text)] flex items-center gap-1.5">
                            <Smartphone className="w-3.5 h-3.5" />
                            <span>LOWERVIBE V.2 Android APK</span>
                          </span>
                          <span className="text-[10px] font-mono text-[var(--text-muted)]">
                            {apkInfo.available && apkInfo.sizeBytes
                              ? `${(apkInfo.sizeBytes / (1024 * 1024)).toFixed(2)} MB · v2.0.0`
                              : 'v2.0.0'}
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                          {apkInfo.available
                            ? isNy
                              ? 'Tsitsani fayilo yeniyeni ya LOWERVIBE V.2 APK mwachindunji — simufunikira mtundu wapadera wa Chrome. Ikugwira ntchito m’mbuyo, pa loko komanso nyimbo zapafoni.'
                              : 'Download the signed LOWERVIBE V.2 APK directly onto your phone — works on any browser or Chrome version. Includes background playback after closing Recents, sticky resume notification, device song scanner, and full-song lock-screen lyrics.'
                            : isNy
                            ? 'Khodi ya Android APK (v2.0.0) yakonzedwa. Pangani .apk kudzera ku GitHub Actions (build-android-apk.yml) kapena Android Studio kuti mutsitse mwachindunji.'
                            : 'Native Android APK project (/android) is ready. Compile LOWERVIBE-v2.apk via the build workflow or install the standalone app below.'}
                        </p>
                        {apkInfo.available && apkInfo.downloadUrl && (
                          <>
                            {apkInfo.mode === 'json-blob' && !apkBlobUrl ? (
                              <button
                                type="button"
                                disabled
                                className="w-full min-h-[46px] px-4 rounded-xl bg-[var(--accent)]/80 text-[var(--accent-contrast)] text-xs font-extrabold inline-flex items-center justify-center gap-2 opacity-80"
                              >
                                <Download className="w-4 h-4 shrink-0 animate-pulse" />
                                <span>
                                  {apkPreparing
                                    ? isNy
                                      ? 'Ikukonzekera APK...'
                                      : 'Preparing LOWERVIBE-v2.apk...'
                                    : isNy
                                    ? 'Tsitsani LOWERVIBE-v2.apk (Yaulere)'
                                    : 'Download LOWERVIBE-v2.apk (Free)'}
                                </span>
                              </button>
                            ) : (
                              <a
                                href={
                                  apkInfo.mode === 'json-blob' && apkBlobUrl
                                    ? apkBlobUrl
                                    : apkInfo.downloadUrl
                                }
                                download="LOWERVIBE-v2.apk"
                                onClick={() => {
                                  triggerHaptic('confirm');
                                  void requestDeviceAlertsIfSupported();
                                  showToast(
                                    isNy
                                      ? 'LOWERVIBE-v2.apk ikutsitsidwa — tsegulani kuti muike!'
                                      : 'Downloading LOWERVIBE-v2.apk — open it when finished to install!',
                                    'success'
                                  );
                                }}
                                className="w-full min-h-[46px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-extrabold inline-flex items-center justify-center gap-2 hover:brightness-95 transition shadow-sm"
                              >
                                <Download className="w-4 h-4 shrink-0" />
                                <span>
                                  {isNy
                                    ? 'Tsitsani LOWERVIBE-v2.apk (Yaulere)'
                                    : 'Download LOWERVIBE-v2.apk (Free)'}
                                </span>
                              </a>
                            )}
                            <ol className="list-decimal pl-4 space-y-1 text-[var(--text-muted)] text-[11px] pt-0.5">
                              <li>
                                {isNy
                                  ? 'Dinani batani la pamwambali kuti mutsitse fayilo ya APK.'
                                  : 'Tap the download button above to save LOWERVIBE-v2.apk.'}
                              </li>
                              <li>
                                {isNy
                                  ? 'Tsegulani fayiloyo kuchokera mu zidziwitso kapena Downloads.'
                                  : 'Open LOWERVIBE-v2.apk from your notification shade or Downloads app.'}
                              </li>
                              <li>
                                {isNy
                                  ? 'Dinani Install (ngati foni ikufunsa chilolezo, lolani kamodzi "Allow from this source").'
                                  : 'Tap Install (if prompted once by Android, allow installs from this browser) and open LOWERVIBE.'}
                              </li>
                            </ol>
                          </>
                        )}
                      </div>
                    )}

                    {(!apkInfo.available || targetApp === 'creator' || !isAndroid) && (
                      <div className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)] space-y-2">
                        <div className="font-bold text-[var(--accent-text)] flex items-center gap-1.5">
                          <MoreVertical className="w-3.5 h-3.5" />
                          {isNy ? 'Momwe mungaikire' : 'Install Web App:'}{' '}
                          {targetApp === 'creator' ? 'LOWERVIBE Creator' : 'LOWERVIBE'}
                        </div>
                        <ol className="list-decimal pl-4 space-y-1 text-[var(--text-muted)] text-[11px]">
                          <li>
                            {browserKind === 'android_samsung' ? (
                              <>
                                {isNy ? 'Mu' : 'In'}{' '}
                                <strong className="text-[var(--text)]">Samsung Internet</strong>,{' '}
                                {isNy
                                  ? 'dinani menyu ya ≡ → "Add page to" → "Home screen".'
                                  : 'tap ≡ menu → "Add page to" → "Home screen".'}
                              </>
                            ) : browserKind === 'android_firefox' ? (
                              <>
                                {isNy ? 'Mu' : 'In'}{' '}
                                <strong className="text-[var(--text)]">Firefox Android</strong>,{' '}
                                {isNy ? 'dinani ⋮ → "Install".' : 'tap the ⋮ menu → "Install".'}
                              </>
                            ) : browserKind === 'desktop_chromium' ? (
                              <>
                                {isNy ? 'Dinani' : 'Tap'}{' '}
                                <strong className="text-[var(--text)]">
                                  {isNy ? 'Ikani Tsopano' : 'Install Now'}
                                </strong>{' '}
                                {isNy
                                  ? 'pansipa kapena chizindikiro cha Install mu address bar.'
                                  : 'below, or click the Install icon in the browser address bar.'}
                              </>
                            ) : (
                              <>
                                {isNy ? 'Dinani menyu ya' : 'Open your browser menu'}{' '}
                                <strong className="text-[var(--text)]">⋮</strong>{' '}
                                {isNy
                                  ? 'ndipo sankhani "Install app" kapena "Add to Home screen".'
                                  : 'and select "Install app" or "Add to Home screen".'}
                              </>
                            )}
                          </li>
                          <li>
                            {isNy
                              ? 'Lolani zidziwitso kuti muzilandira lock-screen lyrics ndi sticky player.'
                              : 'Allow notifications for sticky resume controls & full-song lock-screen lyrics.'}
                          </li>
                        </ol>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)] space-y-2">
                    <div className="font-bold text-[var(--accent-text)] flex items-center gap-1.5">
                      <Share className="w-3.5 h-3.5" />
                      {isNy ? 'Ikani pa iPhone & iPad:' : 'Install on iPhone & iPad:'}
                    </div>
                    <ol className="list-decimal pl-4 space-y-1 text-[var(--text-muted)] text-[11px]">
                      <li>
                        {isNy ? 'Tsegulani tsambali mu' : 'Open this page in'}{' '}
                        <strong className="text-[var(--text)]">Apple Safari</strong>.
                      </li>
                      <li>
                        {isNy ? 'Dinani chizindikiro cha' : 'Tap the'}{' '}
                        <strong className="text-[var(--text)]">Share icon</strong>.
                      </li>
                      <li>
                        {isNy ? 'Sankhani' : 'Choose'}{' '}
                        <strong className="text-[var(--accent-text)]">"Add to Home Screen"</strong>.
                      </li>
                    </ol>
                  </div>
                )}

                {isTargetInstalled && (
                  <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-500 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      {targetApp === 'creator' ? 'LOWERVIBE Creator' : 'LOWERVIBE'}{' '}
                      {isNy ? 'waikidwa kale pa chipangizochi.' : 'is installed on this device.'}
                    </span>
                  </div>
                )}

                {installNotice && (
                  <div className="p-2.5 rounded-xl bg-[var(--accent)]/10 border border-[var(--accent)]/30 text-[11px] text-[var(--accent-text)] flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{installNotice}</span>
                  </div>
                )}

                <div className="flex gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={handleDismiss}
                    className="flex-1 py-3 rounded-xl bg-[var(--surface-2)] hover:border-[var(--border-strong)] border border-[var(--border)] text-[var(--text)] text-xs font-semibold transition cursor-pointer min-h-[44px]"
                  >
                    {t('maybe_later', 'Maybe later')}
                  </button>

                  {platformTab === 'android' ? (
                    targetApp === 'main' && apkInfo.available && apkInfo.downloadUrl ? (
                      apkInfo.mode === 'json-blob' && !apkBlobUrl ? (
                        <button
                          type="button"
                          disabled
                          className="flex-1 py-3 rounded-xl bg-[var(--accent)]/80 text-[var(--accent-contrast)] text-xs font-bold transition flex items-center justify-center gap-2 min-h-[44px]"
                        >
                          <Download className="w-4 h-4 animate-pulse" />
                          <span>{isNy ? 'Ikukonzekera...' : 'Preparing...'}</span>
                        </button>
                      ) : (
                        <a
                          href={
                            apkInfo.mode === 'json-blob' && apkBlobUrl
                              ? apkBlobUrl
                              : apkInfo.downloadUrl
                          }
                          download="LOWERVIBE-v2.apk"
                          onClick={() => {
                            triggerHaptic('confirm');
                            void requestDeviceAlertsIfSupported();
                          }}
                          className="flex-1 py-3 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer min-h-[44px]"
                        >
                          <Download className="w-4 h-4" />
                          <span>{isNy ? 'Tsitsani APK' : 'Download APK'}</span>
                        </a>
                      )
                    ) : (
                      <button
                        type="button"
                        disabled={isPrompting}
                        onClick={() => void handleInstallClick(false)}
                        className="flex-1 py-3 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer min-h-[44px] disabled:opacity-70"
                      >
                        <Download className="w-4 h-4" />
                        <span>
                          {targetApp === 'creator'
                            ? t('creator_app', 'Creator App')
                            : isInstallable
                            ? isNy
                              ? 'Ikani Tsopano'
                              : 'Install Now'
                            : t('install_app', 'Install App')}
                        </span>
                      </button>
                    )
                  ) : (
                    <button
                      type="button"
                      onClick={async () => {
                        await requestDeviceAlertsIfSupported();
                        handleDismiss();
                      }}
                      className="flex-1 py-3 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer min-h-[44px]"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{isNy ? 'Zatheka' : 'Done'}</span>
                    </button>
                  )}
                </div>
                {platformTab === 'android' && targetApp === 'main' && apkInfo.available && isInstallable && (
                  <button
                    type="button"
                    disabled={isPrompting}
                    onClick={() => void handleInstallClick(false)}
                    className="w-full py-2 text-[11px] text-[var(--text-muted)] hover:text-[var(--text)] underline underline-offset-2 text-center cursor-pointer"
                  >
                    {isNy
                      ? 'Kapena ikani kudzera mu browser shortcut'
                      : 'Or add lightweight browser shortcut'}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
};
