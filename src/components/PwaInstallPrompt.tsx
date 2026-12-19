import {
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  Headphones,
  Loader2,
  MessageCircle,
  RefreshCw,
  Share2,
  ShieldCheck,
  Smartphone,
  Twitter,
  WifiOff,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useRouter } from '../context/RouterContext';
import { useToast } from '../context/ToastContext';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { recordPlatformEvent } from '../services/engagementTrackingService';
import { isRunningInsideNativeAndroidApk } from '../services/nativeAndroidBridge';
import {
  CURRENT_WEB_RELEASE_VERSION_CODE,
  CURRENT_WEB_RELEASE_VERSION_NAME,
  detectInstalledAndroidApkViaBrowser,
  getKnownInstalledAppInfo,
  openAppUpdateExperience,
  recordAppInstalledOrDownloaded,
  UPDATE_STATE_EVENT,
} from '../utils/apkUpdateState';
import { triggerHaptic } from '../utils/haptics';
import { getAppDownloadShareUrl } from '../utils/shareLinks';

const SESSION_DISMISS_APK_KEY = 'lowervibe_install_dismissed_apk_session_v2';
const APP_ICON_SRC = '/icons/pwa-192x192.png';

interface ApkManifestPayload {
  fileName?: string;
  sizeBytes?: number;
  versionName?: string;
  versionCode?: number;
  chunks?: string[];
  sha256?: string;
}

type ApkDeliveryMode = 'direct' | 'chunked-manifest' | 'json-blob' | 'none';

interface ApkAvailabilityState {
  checked: boolean;
  available: boolean;
  downloadUrl: string | null;
  mode: ApkDeliveryMode;
  sizeBytes: number | null;
  versionLabel: string;
  manifest?: ApkManifestPayload;
}

export const PwaInstallPrompt: React.FC = () => {
  const { updateUserSettings } = useAuth();
  const { language, t } = useLanguage();
  const { currentRoute } = useRouter();
  const { showToast } = useToast();
  const isNy = language === 'ny';

  const { isIOS, isInstalled, swUpdateReady, applyUpdate } = usePWAInstall();

  const [showTopBar, setShowTopBar] = useState(false);
  const [showDownloadSheet, setShowDownloadSheet] = useState(false);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [apkInstalledOnDevice, setApkInstalledOnDevice] = useState<boolean>(() => {
    return isRunningInsideNativeAndroidApk() || getKnownInstalledAppInfo().hasLocalRecord;
  });
  const [knownInstalledCode, setKnownInstalledCode] = useState<number>(() => {
    return getKnownInstalledAppInfo().knownVersionCode;
  });
  const [apkInfo, setApkInfo] = useState<ApkAvailabilityState>({
    checked: false,
    available: false,
    downloadUrl: null,
    mode: 'none',
    sizeBytes: null,
    versionLabel: `v${CURRENT_WEB_RELEASE_VERSION_NAME}`,
  });
  const [apkBlobUrl, setApkBlobUrl] = useState<string | null>(null);
  const [apkPreparing, setApkPreparing] = useState(false);
  const [apkPrepPercent, setApkPrepPercent] = useState(0);
  const [apkPrepError, setApkPrepError] = useState<string | null>(null);
  const [shareOptionsOpen, setShareOptionsOpen] = useState(false);
  const [copiedShareLink, setCopiedShareLink] = useState(false);
  const [showConflictHelp, setShowConflictHelp] = useState(false);
  const isNativeApk = isRunningInsideNativeAndroidApk();
  const officialDownloadShareUrl = getAppDownloadShareUrl();

  const isSocialInAppBrowser =
    !isNativeApk &&
    typeof navigator !== 'undefined' &&
    /(FBAN|FBAV|Instagram|WhatsApp|TikTok|BytedanceWebview|ByteLocale|Snapchat|Line\/|MicroMessenger|\bwv\b)/i.test(
      navigator.userAgent || ''
    );

  const probeApkAvailability = useCallback(async (signal?: { active: boolean }) => {
    const stillActive = () => !signal || signal.active;

    try {
      const res = await fetch('/api/apk/status', { cache: 'no-store' });
      if (res.ok && res.headers.get('content-type')?.includes('application/json')) {
        const data = (await res.json()) as {
          available?: boolean;
          downloadUrl?: string | null;
          sizeBytes?: number | null;
          version?: string;
          versionCode?: number;
        };
        if (!stillActive()) return;
        if (data.available && data.downloadUrl) {
          setApkInfo({
            checked: true,
            available: true,
            downloadUrl: data.downloadUrl,
            mode: 'direct',
            sizeBytes: typeof data.sizeBytes === 'number' ? data.sizeBytes : null,
            versionLabel: data.version ? `v${data.version}` : `v${CURRENT_WEB_RELEASE_VERSION_NAME}`,
            manifest: {
              versionName: data.version || CURRENT_WEB_RELEASE_VERSION_NAME,
              versionCode:
                typeof data.versionCode === 'number'
                  ? data.versionCode
                  : CURRENT_WEB_RELEASE_VERSION_CODE,
              sizeBytes: typeof data.sizeBytes === 'number' ? data.sizeBytes : undefined,
            },
          });
          return;
        }
      }
    } catch {}

    try {
      const head = await fetch('/downloads/lowervibe-v2.apk', { method: 'HEAD', cache: 'no-store' });
      const ct = (head.headers.get('content-type') || '').toLowerCase();
      const isBinaryApk =
        head.ok && !ct.includes('text/html') && !ct.includes('application/json');
      if (isBinaryApk) {
        if (!stillActive()) return;
        setApkInfo({
          checked: true,
          available: true,
          downloadUrl: '/downloads/lowervibe-v2.apk',
          mode: 'direct',
          sizeBytes: Number(head.headers.get('content-length') || 0) || null,
          versionLabel: `v${CURRENT_WEB_RELEASE_VERSION_NAME}`,
        });
        return;
      }
    } catch {}

    try {
      const manifestRes = await fetch('/downloads/lowervibe-v2.manifest.json', { cache: 'no-store' });
      const mct = (manifestRes.headers.get('content-type') || '').toLowerCase();
      if (manifestRes.ok && mct.includes('application/json')) {
        const manifest = (await manifestRes.json()) as ApkManifestPayload;
        if (Array.isArray(manifest.chunks) && manifest.chunks.length > 0) {
          if (!stillActive()) return;
          setApkInfo({
            checked: true,
            available: true,
            downloadUrl: '/downloads/lowervibe-v2.manifest.json',
            mode: 'chunked-manifest',
            sizeBytes: typeof manifest.sizeBytes === 'number' ? manifest.sizeBytes : null,
            versionLabel: manifest.versionName ? `v${manifest.versionName}` : `v${CURRENT_WEB_RELEASE_VERSION_NAME}`,
            manifest,
          });
          return;
        }
      }
    } catch {}

    try {
      const jsonHead = await fetch('/downloads/lowervibe-v2.json', { method: 'HEAD', cache: 'no-store' });
      const jct = (jsonHead.headers.get('content-type') || '').toLowerCase();
      if (jsonHead.ok && jct.includes('application/json')) {
        if (!stillActive()) return;
        setApkInfo({
          checked: true,
          available: true,
          downloadUrl: '/downloads/lowervibe-v2.json',
          mode: 'json-blob',
          sizeBytes: Number(jsonHead.headers.get('content-length') || 0)
            ? Math.round(Number(jsonHead.headers.get('content-length') || 0) * 0.74)
            : null,
          versionLabel: `v${CURRENT_WEB_RELEASE_VERSION_NAME}`,
        });
        return;
      }
    } catch {}

    if (!stillActive()) return;
    setApkInfo({
      checked: true,
      available: false,
      downloadUrl: null,
      mode: 'none',
      sizeBytes: null,
      versionLabel: `v${CURRENT_WEB_RELEASE_VERSION_NAME}`,
    });
  }, []);

  useEffect(() => {
    const signal = { active: true };
    void probeApkAvailability(signal);
    const syncInstalledState = () => {
      void detectInstalledAndroidApkViaBrowser().then((found) => {
        if (!signal.active) return;
        const info = getKnownInstalledAppInfo();
        setApkInstalledOnDevice(found || info.hasLocalRecord || isInstalled);
        setKnownInstalledCode(info.knownVersionCode);
      });
    };
    syncInstalledState();
    window.addEventListener(UPDATE_STATE_EVENT, syncInstalledState);
    window.addEventListener('lowervibe:pwa-installed', syncInstalledState);
    document.addEventListener('visibilitychange', syncInstalledState);
    return () => {
      signal.active = false;
      window.removeEventListener(UPDATE_STATE_EVENT, syncInstalledState);
      window.removeEventListener('lowervibe:pwa-installed', syncInstalledState);
      document.removeEventListener('visibilitychange', syncInstalledState);
    };
  }, [probeApkAvailability, isInstalled]);

  const assembleApkBlob = useCallback(async (triggerDownload = false): Promise<string | null> => {
    if (apkBlobUrl) return apkBlobUrl;
    if (!apkInfo.available || !apkInfo.downloadUrl) return null;

    setApkPreparing(true);
    setApkPrepError(null);
    setApkPrepPercent(4);

    try {
      let blobParts: BlobPart[] = [];
      let reportedSize = apkInfo.sizeBytes;

      if (apkInfo.mode === 'chunked-manifest' && apkInfo.manifest?.chunks?.length) {
        const chunks = apkInfo.manifest.chunks;
        for (let idx = 0; idx < chunks.length; idx += 1) {
          const chunkUrl = chunks[idx];
          const res = await fetch(chunkUrl, { cache: 'no-store' });
          if (!res.ok) throw new Error(`Failed loading APK package part ${idx + 1}/${chunks.length}`);
          const payload = (await res.json()) as { base64?: string };
          if (!payload.base64) throw new Error(`Invalid APK part ${idx + 1}`);
          const bin = atob(payload.base64);
          const bytes = new Uint8Array(bin.length);
          for (let j = 0; j < bin.length; j += 1) {
            bytes[j] = bin.charCodeAt(j);
          }
          blobParts.push(bytes);
          setApkPrepPercent(Math.min(96, Math.round(((idx + 1) / chunks.length) * 94)));
        }
      } else if (apkInfo.mode === 'json-blob') {
        const res = await fetch(apkInfo.downloadUrl, { cache: 'no-store' });
        if (!res.ok) throw new Error('Failed loading APK package');
        const payload = (await res.json()) as { base64?: string; sizeBytes?: number };
        if (!payload?.base64) throw new Error('Invalid APK archive');
        const binStr = atob(payload.base64);
        const bytes = new Uint8Array(binStr.length);
        for (let i = 0; i < binStr.length; i += 1) {
          bytes[i] = binStr.charCodeAt(i);
        }
        blobParts = [bytes];
        if (typeof payload.sizeBytes === 'number') {
          reportedSize = payload.sizeBytes;
        }
        setApkPrepPercent(96);
      }

      if (blobParts.length === 0) return null;
      const rawBlob = new Blob(blobParts, { type: 'application/vnd.android.package-archive' });
      const apkFile =
        typeof File === 'function'
          ? new File([rawBlob], 'LOWERVIBE-v2.apk', {
              type: 'application/vnd.android.package-archive',
            })
          : rawBlob;
      const objectUrl = URL.createObjectURL(apkFile);
      setApkBlobUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return objectUrl;
      });
      setApkInfo((prev) => ({
        ...prev,
        sizeBytes: reportedSize || rawBlob.size || prev.sizeBytes,
      }));
      setApkPrepPercent(100);

      if (triggerDownload) {
        const a = document.createElement('a');
        a.href = objectUrl;
        a.download = 'LOWERVIBE-v2.apk';
        document.body.appendChild(a);
        a.click();
        a.remove();
        const dlCode = Number(apkInfo.manifest?.versionCode || CURRENT_WEB_RELEASE_VERSION_CODE);
        const dlName = apkInfo.manifest?.versionName || CURRENT_WEB_RELEASE_VERSION_NAME;
        recordAppInstalledOrDownloaded(dlCode, dlName);
        setApkInstalledOnDevice(true);
        setKnownInstalledCode(dlCode);
        void recordPlatformEvent({
          type: 'download',
          channel: 'apk_download',
          targetType: 'app',
          targetId: 'lowervibe-v2-apk',
          targetTitle: `LOWERVIBE-v2.apk (${apkInfo.versionLabel})`,
          url: officialDownloadShareUrl,
        });
        showToast(
          isNy
            ? 'LOWERVIBE-v2.apk ikutsitsidwa — tsegulani kuti muike pa foni!'
            : 'Downloading LOWERVIBE-v2.apk — open the file when complete to install!',
          'success'
        );
      }
      return objectUrl;
    } catch (err) {
      setApkPrepError(
        err instanceof Error ? err.message : 'Could not assemble APK package. Tap to retry.'
      );
      return null;
    } finally {
      setApkPreparing(false);
    }
  }, [apkBlobUrl, apkInfo, isNy, officialDownloadShareUrl, showToast]);

  useEffect(() => {
    if (
      !showDownloadSheet ||
      (apkInfo.mode !== 'chunked-manifest' && apkInfo.mode !== 'json-blob') ||
      apkBlobUrl ||
      apkPreparing ||
      apkPrepError
    ) {
      return;
    }
    void assembleApkBlob(false);
  }, [showDownloadSheet, apkInfo.mode, apkBlobUrl, apkPreparing, apkPrepError, assembleApkBlob]);

  useEffect(() => {
    return () => {
      if (apkBlobUrl) {
        URL.revokeObjectURL(apkBlobUrl);
      }
    };
  }, [apkBlobUrl]);

  useEffect(() => {
    const handleOpenInstallModal = () => {
      if (!isNativeApk) {
        setShowTopBar(true);
      }
      setShowDownloadSheet(true);
      if (!apkInfo.checked) {
        void probeApkAvailability();
      }
    };

    window.addEventListener('lowervibe:open-install-prompt', handleOpenInstallModal);
    return () => {
      window.removeEventListener('lowervibe:open-install-prompt', handleOpenInstallModal);
    };
  }, [isNativeApk, apkInfo.checked, probeApkAvailability]);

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

    if (isNativeApk || skipAutoRoutes.has(currentRoute.route)) {
      setShowTopBar(false);
      return;
    }

    let dismissedThisSession = false;
    try {
      dismissedThisSession = sessionStorage.getItem(SESSION_DISMISS_APK_KEY) === 'true';
    } catch {}

    if (dismissedThisSession) {
      setShowTopBar(false);
      return;
    }

    const timer = window.setTimeout(() => {
      setShowTopBar(true);
    }, 450);

    return () => window.clearTimeout(timer);
  }, [isNativeApk, currentRoute.route]);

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

  const handleDismiss = () => {
    triggerHaptic('tap');
    try {
      sessionStorage.setItem(SESSION_DISMISS_APK_KEY, 'true');
    } catch {}
    setShowTopBar(false);
    setShowDownloadSheet(false);
  };

  const handleDownloadStartNotice = () => {
    triggerHaptic('confirm');
    const dlCode = Number(apkInfo.manifest?.versionCode || CURRENT_WEB_RELEASE_VERSION_CODE);
    const dlName = apkInfo.manifest?.versionName || CURRENT_WEB_RELEASE_VERSION_NAME;
    recordAppInstalledOrDownloaded(dlCode, dlName);
    setApkInstalledOnDevice(true);
    setKnownInstalledCode(dlCode);
    void requestDeviceAlertsIfSupported();
    void recordPlatformEvent({
      type: 'download',
      channel: 'apk_download',
      targetType: 'app',
      targetId: 'lowervibe-v2-apk',
      targetTitle: `LOWERVIBE-v2.apk (${apkInfo.versionLabel})`,
      url: officialDownloadShareUrl,
    });
    showToast(
      isNy
        ? 'LOWERVIBE-v2.apk ikutsitsidwa — tsegulani kuti muike pa foni!'
        : 'Downloading LOWERVIBE-v2.apk — open the file when complete to install!',
      'success'
    );
  };

  const handleCopyOfficialShareLink = async () => {
    triggerHaptic('tap');
    let copied = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(officialDownloadShareUrl);
        copied = true;
      }
    } catch {}
    if (!copied) {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = officialDownloadShareUrl;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        copied = document.execCommand('copy');
        textarea.remove();
      } catch {}
    }
    if (copied) {
      setCopiedShareLink(true);
      window.setTimeout(() => setCopiedShareLink(false), 2200);
      showToast(isNy ? 'Ulalo wa LOWERVIBE wakopedwa' : 'Official LOWERVIBE link copied!', 'success');
      void recordPlatformEvent({
        type: 'share',
        channel: 'copy_link',
        targetType: 'app',
        targetId: 'lowervibe-v2-apk',
        targetTitle: 'LOWERVIBE V.2 Official Link',
        url: officialDownloadShareUrl,
      });
    } else {
      showToast(officialDownloadShareUrl, 'info');
    }
  };

  const appShareHeadline = 'LOWERVIBE V.2 — African Independent Music';
  const appShareBody = isNy
    ? 'Tsitsani pulogalamu yeniyeni ya LOWERVIBE V.2 Android APK kapena mverani nyimbo pa ulalo wathu:'
    : 'Stream independent African music & download the official LOWERVIBE V.2 Android APK:';

  const handleShareButtonAction = async () => {
    triggerHaptic('tap');
    setShareOptionsOpen((prev) => !prev);
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: appShareHeadline,
          text: appShareBody,
          url: officialDownloadShareUrl,
        });
        void recordPlatformEvent({
          type: 'share',
          channel: 'native_share',
          targetType: 'app',
          targetId: 'lowervibe-v2-apk',
          targetTitle: 'LOWERVIBE V.2 Official Link',
          url: officialDownloadShareUrl,
        });
      } catch {
        // Keep inline share panel visible so user can copy or pick WhatsApp/Facebook/X
      }
    }
  };

  const remoteVersionCode = Number(
    apkInfo.manifest?.versionCode || CURRENT_WEB_RELEASE_VERSION_CODE
  );
  const remoteVersionName =
    apkInfo.manifest?.versionName || CURRENT_WEB_RELEASE_VERSION_NAME;
  const userAlreadyHasApp = Boolean(apkInstalledOnDevice || isInstalled);
  const hasNewerApkForInstalledUser =
    userAlreadyHasApp &&
    ((knownInstalledCode > 0 && remoteVersionCode > knownInstalledCode) || swUpdateReady);

  // Never show auto browser install banner inside native Android APK unless explicitly opened on /download
  if (isNativeApk && !showDownloadSheet) return null;

  // When user already has the app installed on their device and an update is released -> show UPDATE banner at top of Chrome instead of DOWNLOAD!
  if (!isNativeApk && hasNewerApkForInstalledUser && !updateDismissed && !showDownloadSheet) {
    return (
      <div
        className="fixed top-[calc(env(safe-area-inset-top,0px)+8px)] inset-x-3 sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-[560px] z-[65] lv-top-pop-down"
        role="region"
        aria-label={isNy ? 'Zosintha za pulogalamu ya LOWERVIBE' : 'LOWERVIBE app update available'}
      >
        <div className="flex items-center justify-between gap-2.5 px-3 py-2 rounded-2xl bg-[var(--surface)]/98 backdrop-blur-md border border-[var(--accent)]/60 shadow-[0_18px_46px_rgba(0,0,0,0.48)]">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('tap');
              if (swUpdateReady && !(knownInstalledCode > 0 && remoteVersionCode > knownInstalledCode)) {
                applyUpdate();
              } else {
                openAppUpdateExperience({ source: 'chrome_banner', forceOpen: true });
              }
            }}
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
          >
            <img
              src={APP_ICON_SRC}
              alt="LOWERVIBE Update"
              className="w-10 h-10 rounded-xl object-cover border border-[var(--accent)]/60 shrink-0"
            />
            <div className="min-w-0">
              <div className="text-xs sm:text-[13px] font-extrabold text-[var(--text)] font-heading truncate">
                {isNy
                  ? `Zosintha za LOWERVIBE v${remoteVersionName} zafika`
                  : `LOWERVIBE v${remoteVersionName} update ready`}
              </div>
              <div className="text-[11px] text-[var(--text-muted)] truncate">
                {isNy
                  ? 'Muli ndi pulogalamu kale · Dinani kuti muwone & kuika zosintha'
                  : 'App installed · Tap to preview & install the latest update'}
              </div>
            </div>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('confirm');
                if (swUpdateReady && !(knownInstalledCode > 0 && remoteVersionCode > knownInstalledCode)) {
                  applyUpdate();
                } else {
                  openAppUpdateExperience({ source: 'chrome_banner', forceOpen: true });
                }
              }}
              className="min-h-[44px] px-3.5 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 hover:brightness-95 active:scale-95 transition"
            >
              <RefreshCw className="w-3.5 h-3.5 shrink-0" />
              <span>{isNy ? 'Sinthani App' : 'Update App'}</span>
            </button>
            <button
              type="button"
              onClick={() => setUpdateDismissed(true)}
              aria-label={t('close', 'Close')}
              className="min-w-[44px] min-h-[44px] rounded-xl text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-2)] flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // If user already has the app installed and there is NO newer update released yet, keep Chrome quiet unless manually opened
  if (userAlreadyHasApp && !showDownloadSheet) return null;

  if (!showTopBar && !showDownloadSheet) return null;

  const formattedSize =
    apkInfo.available && apkInfo.sizeBytes
      ? `${(apkInfo.sizeBytes / (1024 * 1024)).toFixed(1)} MB`
      : null;

  const resolvedDownloadHref =
    apkInfo.mode === 'direct'
      ? apkInfo.downloadUrl
      : apkBlobUrl;

  return (
    <>
      {/* Top-Anchored APK-Only Download Banner (shown only when user does NOT yet have the app installed) */}
      {showTopBar && !showDownloadSheet && (
        <div
          className="fixed top-[calc(env(safe-area-inset-top,0px)+8px)] inset-x-3 sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-[560px] z-[65] lv-top-pop-down"
          role="region"
          aria-label={isNy ? 'Tsitsani LOWERVIBE Android APK' : 'Download LOWERVIBE Android APK'}
        >
          <div className="flex items-center justify-between gap-2.5 px-3 py-2 rounded-2xl bg-[var(--surface)]/[0.98] backdrop-blur-md border border-[var(--accent)]/45 shadow-[0_18px_46px_rgba(0,0,0,0.45)]">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap');
                setShowDownloadSheet(true);
              }}
              className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
            >
              <img
                src={APP_ICON_SRC}
                alt="LOWERVIBE APK"
                className="w-10 h-10 rounded-xl object-cover border border-[var(--border-strong)] shadow-xs shrink-0"
              />
              <div className="min-w-0">
                <div className="text-xs sm:text-[13px] font-extrabold text-[var(--text)] font-heading truncate flex items-center gap-1.5">
                  <span>LOWERVIBE V.2 APK</span>
                  {formattedSize && (
                    <span className="text-[10px] font-mono text-[var(--accent-text)] font-bold">
                      · {formattedSize}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-[var(--text-muted)] truncate">
                  {isNy
                    ? 'Pulogalamu yeniyeni ya Android · Offline, lyrics & nyimbo zapafoni'
                    : 'Standalone Android app · Offline songs, lock-screen lyrics & controls'}
                </div>
              </div>
            </button>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tap');
                  setShowDownloadSheet(true);
                }}
                className="min-h-[44px] px-3.5 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 shadow-xs hover:brightness-95 active:scale-95 transition"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>{isNy ? 'Tengani APK' : 'Download APK'}</span>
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

      {/* APK-Only Download Sheet (No WebApp / Chrome Shortcut Install Prompts) */}
      {showDownloadSheet && (
        <div
          className="fixed inset-0 z-[70] flex items-start justify-center pt-[calc(env(safe-area-inset-top,0px)+12px)] px-3 sm:px-6 pb-6 bg-black/75 backdrop-blur-sm animate-fadeIn overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Download LOWERVIBE Android APK"
          onClick={() => setShowDownloadSheet(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md bg-[var(--surface)] border border-[var(--border-strong)] rounded-3xl p-5 sm:p-6 shadow-2xl space-y-4 text-[var(--text)] lv-top-pop-down"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={APP_ICON_SRC}
                  alt="LOWERVIBE APK"
                  className="w-12 h-12 rounded-2xl object-cover border border-[var(--border-strong)] shadow-sm shrink-0"
                />
                <div className="min-w-0">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--accent-text)] font-bold inline-flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" />
                    <span>
                      {isNy ? 'Fayilo Yeniyeni Yosainidwa' : 'Signed Official Android Package'}
                    </span>
                  </span>
                  <h3 className="text-base font-bold text-[var(--text)] font-heading leading-tight">
                    LOWERVIBE V.2 APK {formattedSize ? `(${formattedSize})` : ''}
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

            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              {isNy
                ? 'Tsitsani fayilo yeniyeni ya LOWERVIBE V.2 APK pa foni yanu ya Android. Ikugwira ntchito popanda browser, imasunga nyimbo popanda intaneti, ndipo ili ndi lock-screen lyrics, Repeat, Play/Pause ndi Next m’chidziwitso.'
                : 'Install the official standalone LOWERVIBE V.2 Android APK directly on your phone — works independently of any browser version with built-in offline playback, lock-screen synced lyrics, compact Repeat & Play/Pause notification controls, real location detection, and device song scanner.'}
            </p>

            <div className="grid grid-cols-2 gap-2 text-[11px] text-[var(--text)]">
              <div className="p-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] flex items-center gap-2">
                <Headphones className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                <span>{isNy ? 'Nyimbo za Offline' : 'Offline Library & Bundle'}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] flex items-center gap-2">
                <Bell className="w-4 h-4 text-[var(--violet)] shrink-0" />
                <span>{isNy ? 'Repeat & Lockscreen' : 'Lock-Screen Controls'}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{isNy ? 'Google Sign-In Yosalala' : 'Verified Google Sign-In'}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] flex items-center gap-2">
                <WifiOff className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                <span>{isNy ? 'Popanda Chrome App' : 'Standalone Android App'}</span>
              </div>
            </div>

            {isIOS && (
              <div className="p-3 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-[11px] text-[var(--text-muted)] leading-relaxed">
                {isNy
                  ? 'Fayilo ya .apk imapangidwira mafoni a Android okha. Tsegulani tsambali pa foni ya Android kuti mutsitse ndi kuika LOWERVIBE-v2.apk.'
                  : 'Android .apk packages install on Android devices. Open this page on an Android phone or transfer LOWERVIBE-v2.apk to Android to install.'}
              </div>
            )}

            {isSocialInAppBrowser && (
              <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/35 text-[11px] text-amber-200 leading-relaxed space-y-1.5">
                <div className="font-bold flex items-center gap-1.5 text-amber-300">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{isNy ? 'Tsegulani mu Google Chrome' : 'Open in Chrome to download'}</span>
                </div>
                <p>
                  {isNy
                    ? 'Ma browser a mkati mwa WhatsApp, Facebook kapena Instagram amakaniza kutsitsa mafayilo a .apk. Dinani madontho atatu (⋮) pamwamba ndikusankha "Open in Chrome" kapena koperani ulalo pansipa.'
                    : 'In-app browsers (WhatsApp, Facebook, Instagram, TikTok) block APK downloads. Tap the menu (⋮) and choose "Open in Chrome" or copy the official link below.'}
                </p>
              </div>
            )}

            <div className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--accent)]/40 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[var(--accent-text)] flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>LOWERVIBE-v2.apk</span>
                </span>
                <span className="text-[10px] font-mono text-[var(--text-muted)]">
                  {formattedSize ? `${formattedSize} · ${apkInfo.versionLabel}` : apkInfo.versionLabel}
                </span>
              </div>

              {apkPreparing && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-mono text-[var(--text-muted)]">
                    <span>{isNy ? 'Ikukonzekera phukusi la APK...' : 'Preparing verified APK package...'}</span>
                    <span>{apkPrepPercent}%</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-black/25 overflow-hidden">
                    <div
                      className="h-full bg-[var(--accent)] rounded-full transition-[width] duration-200"
                      style={{ width: `${apkPrepPercent}%` }}
                    />
                  </div>
                </div>
              )}

              {apkPrepError && (
                <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/35 text-[11px] text-rose-400 flex items-center justify-between gap-2">
                  <span>{apkPrepError}</span>
                  <button
                    type="button"
                    onClick={() => void assembleApkBlob(true)}
                    className="px-2.5 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] font-bold cursor-pointer shrink-0"
                  >
                    {isNy ? 'Yesaninso' : 'Retry'}
                  </button>
                </div>
              )}

              <ol className="list-decimal pl-4 space-y-1 text-[var(--text-muted)] text-[11px]">
                <li>
                  {isNy
                    ? 'Dinani batani la "Tsitsani LOWERVIBE-v2.apk" pansipa.'
                    : 'Tap "Download LOWERVIBE-v2.apk" below to save the installer.'}
                </li>
                <li>
                  {isNy
                    ? 'Tsegulani fayilo ya LOWERVIBE-v2.apk kuchokera mu Downloads kapena zidziwitso.'
                    : 'Open LOWERVIBE-v2.apk from your browser Downloads or notification bar.'}
                </li>
                <li>
                  {isNy
                    ? 'Dinani Install (lolani kamodzi "Install unknown apps" ngati Android ikufunsa).'
                    : 'Tap Install (if prompted once, allow installs from this source) and launch LOWERVIBE.'}
                </li>
              </ol>

              <div className="pt-1 border-t border-[var(--border)]">
                <button
                  type="button"
                  onClick={() => setShowConflictHelp((prev) => !prev)}
                  className="w-full flex items-center justify-between gap-2 text-left text-[11px] font-semibold text-amber-400 hover:underline cursor-pointer py-1"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {isNy
                        ? 'Mukulandira uthenga wakuti "Package conflicts"?'
                        : 'Seeing "App not installed / package conflicts"?'}
                    </span>
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                      showConflictHelp ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {showConflictHelp && (
                  <div className="mt-1.5 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-[var(--text-muted)] leading-relaxed space-y-1">
                    <p className="text-[var(--text)] font-semibold">
                      {isNy
                        ? 'Chifukwa chake: Muli ndi LOWERVIBE yakale yomwe inasainidwa ndi key yakale.'
                        : 'Why this happens: An earlier test build on your phone used a different signing key.'}
                    </p>
                    <p>
                      {isNy
                        ? 'Chotsani (Uninstall) LOWERVIBE yakaleyo kamodzi yokha pa foni yanu, kenako tsegulaninso LOWERVIBE-v2.apk mu Downloads. Akaunti yanu ndi playlists zidzakhalabe mosatayika.'
                        : 'Fix in 10 seconds: Uninstall the older LOWERVIBE icon once, then tap LOWERVIBE-v2.apk again in Chrome Downloads. Your cloud account, likes, and playlists remain safe.'}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Official Shareable Download Link + Social Share Options */}
            <div className="p-3 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[var(--text)]">
                  {isNy ? 'Ulalo Wovomerezeka wa LOWERVIBE' : 'Official Shareable App Link'}
                </span>
                <span className="text-[10px] font-mono text-[var(--accent-text)]">lowervibemusic.web.app</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={officialDownloadShareUrl}
                  aria-label="Official LOWERVIBE download link"
                  className="flex-1 min-w-0 px-2.5 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-[11px] font-mono text-[var(--text-muted)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleCopyOfficialShareLink()}
                  className="min-h-[38px] px-3 rounded-xl bg-[var(--surface)] hover:bg-[var(--bg)] border border-[var(--border-strong)] text-[11px] font-bold text-[var(--text)] inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition"
                >
                  {copiedShareLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedShareLink ? (isNy ? 'Wakopedwa' : 'Copied') : (isNy ? 'Koperani' : 'Copy')}</span>
                </button>
              </div>

              {shareOptionsOpen && (
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <a
                    href={`https://api.whatsapp.com/send?text=${encodeURIComponent(`${appShareBody} ${officialDownloadShareUrl}`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      void recordPlatformEvent({
                        type: 'share',
                        channel: 'whatsapp',
                        targetType: 'app',
                        targetId: 'lowervibe-v2-apk',
                        targetTitle: 'LOWERVIBE V.2 Official Link',
                        url: officialDownloadShareUrl,
                      });
                    }}
                    className="min-h-[40px] px-2.5 rounded-xl bg-[var(--surface)] hover:border-emerald-500/50 border border-[var(--border)] text-[11px] font-semibold text-[var(--text)] flex items-center justify-center gap-1.5 transition"
                  >
                    <MessageCircle className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>WhatsApp</span>
                  </a>
                  <a
                    href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(officialDownloadShareUrl)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      void recordPlatformEvent({
                        type: 'share',
                        channel: 'facebook',
                        targetType: 'app',
                        targetId: 'lowervibe-v2-apk',
                        targetTitle: 'LOWERVIBE V.2 Official Link',
                        url: officialDownloadShareUrl,
                      });
                    }}
                    className="min-h-[40px] px-2.5 rounded-xl bg-[var(--surface)] hover:border-blue-500/50 border border-[var(--border)] text-[11px] font-semibold text-[var(--text)] flex items-center justify-center gap-1.5 transition"
                  >
                    <Share2 className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                    <span>Facebook</span>
                  </a>
                  <a
                    href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(appShareBody)}&url=${encodeURIComponent(officialDownloadShareUrl)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      void recordPlatformEvent({
                        type: 'share',
                        channel: 'x',
                        targetType: 'app',
                        targetId: 'lowervibe-v2-apk',
                        targetTitle: 'LOWERVIBE V.2 Official Link',
                        url: officialDownloadShareUrl,
                      });
                    }}
                    className="min-h-[40px] px-2.5 rounded-xl bg-[var(--surface)] hover:border-sky-500/50 border border-[var(--border)] text-[11px] font-semibold text-[var(--text)] flex items-center justify-center gap-1.5 transition"
                  >
                    <Twitter className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    <span>X</span>
                  </a>
                </div>
              )}
            </div>

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => void handleShareButtonAction()}
                className="flex-1 py-3 px-3 rounded-xl bg-[var(--surface-2)] hover:border-[var(--accent)] border border-[var(--border)] text-[var(--text)] text-xs font-bold transition cursor-pointer min-h-[46px] inline-flex items-center justify-center gap-1.5"
              >
                <Share2 className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                <span>{t('share', 'Share')}</span>
              </button>

              {apkInfo.available && resolvedDownloadHref ? (
                <a
                  href={resolvedDownloadHref}
                  download="LOWERVIBE-v2.apk"
                  onClick={handleDownloadStartNotice}
                  className="flex-[1.5] py-3 px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-extrabold transition flex items-center justify-center gap-2 cursor-pointer min-h-[46px] hover:brightness-95 shadow-md"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>
                    {isNy
                      ? 'Tsitsani LOWERVIBE-v2.apk'
                      : 'Download LOWERVIBE-v2.apk'}
                  </span>
                </a>
              ) : apkInfo.available ? (
                <button
                  type="button"
                  disabled={apkPreparing}
                  onClick={() => void assembleApkBlob(true)}
                  className="flex-[1.5] py-3 px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-extrabold transition flex items-center justify-center gap-2 cursor-pointer min-h-[46px] disabled:opacity-75"
                >
                  {apkPreparing ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  ) : (
                    <Download className="w-4 h-4 shrink-0" />
                  )}
                  <span>
                    {apkPreparing
                      ? `${isNy ? 'Ikukonzekera' : 'Preparing'} ${apkPrepPercent}%`
                      : isNy
                      ? 'Tsitsani LOWERVIBE-v2.apk'
                      : 'Download LOWERVIBE-v2.apk'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void probeApkAvailability()}
                  className="flex-[1.5] py-3 px-4 rounded-xl bg-[var(--surface-2)] border border-[var(--border-strong)] text-[var(--text)] text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer min-h-[46px]"
                >
                  <RefreshCw className="w-4 h-4 shrink-0" />
                  <span>{isNy ? 'Fufuzani APK' : 'Refresh APK Link'}</span>
                </button>
              )}
            </div>

            {apkBlobUrl && (
              <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-400 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  {isNy
                    ? 'Fayilo ya LOWERVIBE-v2.apk yakonzeka — dinani batani lalikulu kuti mutsitse.'
                    : 'Signed LOWERVIBE-v2.apk verified and ready — tap Download above to save.'}
                </span>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
