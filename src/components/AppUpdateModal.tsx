import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  Lock,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  Repeat1,
  ShieldCheck,
  SkipForward,
  SlidersHorizontal,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAudio } from '../context/AudioContext';
import { useLanguage } from '../context/LanguageContext';
import { useRouter } from '../context/RouterContext';
import { useToast } from '../context/ToastContext';
import { recordPlatformEvent } from '../services/engagementTrackingService';
import {
  cancelNativeInAppApkUpdate,
  cancelNativeUpdateNotification,
  getInstalledNativeAppVersionCode,
  getInstalledNativeAppVersionName,
  hasNativeInAppApkUpdater,
  isRunningInsideNativeAndroidApk,
  NativeUpdateProgress,
  readNativeInAppUpdateState,
  showNativeAndroidSystemNotification,
  startNativeInAppApkUpdate,
  subscribeNativeUpdateState,
} from '../services/nativeAndroidBridge';
import {
  clearUpdateLocksUpToVersion,
  clearUpdateNotifiedState,
  CURRENT_WEB_RELEASE_VERSION_CODE,
  CURRENT_WEB_RELEASE_VERSION_NAME,
  getKnownInstalledAppInfo,
  hasNotifiedUpdateForVersion,
  hasUsedUpdateTrial,
  isUpdateMandatoryForVersion,
  markUpdateNotifiedForVersion,
  markUpdateTrialUsed,
  recordAppInstalledOrDownloaded,
  shouldShowPostUpdateGuide,
  triggerPostUpdateGuideModal,
} from '../utils/apkUpdateState';
import { triggerHaptic } from '../utils/haptics';

interface RemoteApkManifest {
  fileName?: string;
  versionName?: string;
  versionCode?: number;
  sizeBytes?: number;
  sha256?: string;
  chunks?: string[];
  releaseNotes?: string[];
}

type PreviewTab = 'panel' | 'scrubber' | 'alerts';

const APP_ICON_SRC = '/icons/pwa-192x192.png';
const SESSION_UPDATE_SNOOZE_KEY = 'lowervibe_apk_update_snoozed_v1';

function formatClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function triggerAppUpdateCheckModal(forceOpen = false): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent('lowervibe:check-app-update', {
      detail: { source: 'manual', forceOpen },
    })
  );
}

export const AppUpdateModal: React.FC = () => {
  const { tracks, currentTrack } = useAudio();
  const { language } = useLanguage();
  const { currentRoute } = useRouter();
  const { showToast } = useToast();
  const isNy = language === 'ny';

  const isNativeApk = isRunningInsideNativeAndroidApk();
  const installedVersionCode = isNativeApk
    ? getInstalledNativeAppVersionCode() || CURRENT_WEB_RELEASE_VERSION_CODE
    : getKnownInstalledAppInfo().knownVersionCode || CURRENT_WEB_RELEASE_VERSION_CODE;
  const installedVersionName =
    (isNativeApk ? getInstalledNativeAppVersionName() : getKnownInstalledAppInfo().knownVersionName) ||
    CURRENT_WEB_RELEASE_VERSION_NAME;

  const [isOpen, setIsOpen] = useState(false);
  const [remoteInfo, setRemoteInfo] = useState<RemoteApkManifest | null>(null);
  const [directApkUrl, setDirectApkUrl] = useState<string>('');
  const [progressState, setProgressState] = useState<NativeUpdateProgress>(() => {
    const initial = readNativeInAppUpdateState();
    // Never resurrect a stale "installing" / "permission_needed" screen on app relaunch
    if (
      !initial ||
      initial.stage === 'installing' ||
      initial.stage === 'permission_needed' ||
      initial.stage === 'error'
    ) {
      return { stage: 'idle', percent: 0, message: '' };
    }
    return initial;
  });
  const [fallbackBlobUrl, setFallbackBlobUrl] = useState<string | null>(null);
  const [checkingRemote, setCheckingRemote] = useState(false);
  const [isGenuineNewerUpdate, setIsGenuineNewerUpdate] = useState(false);

  // Interactive 1-time preview state
  const [previewActive, setPreviewActive] = useState(false);
  const [previewTab, setPreviewTab] = useState<PreviewTab>('panel');
  const [trialUsed, setTrialUsed] = useState(false);
  const [mandatoryLocked, setMandatoryLocked] = useState(false);
  const [interactionCount, setInteractionCount] = useState(0);

  // Live preview controls backed by real catalog tracks
  const [previewTrackIdx, setPreviewTrackIdx] = useState(0);
  const [previewPlaying, setPreviewPlaying] = useState(true);
  const [previewRepeat, setPreviewRepeat] = useState<'off' | 'all' | 'one'>('off');
  const [previewTimeSec, setPreviewTimeSec] = useState(42);
  const [previewOnline, setPreviewOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [previewQueuedAlert, setPreviewQueuedAlert] = useState<string | null>(null);
  const [previewDeliveredAlerts, setPreviewDeliveredAlerts] = useState<string[]>([
    'Live notification sync ready across online and reconnecting sessions',
  ]);

  const checkedOnBootRef = useRef(false);
  const guideCheckedRef = useRef(false);
  const userInitiatedInstallRef = useRef(false);
  const checkingRef = useRef(false);

  const remoteVersionCode = Number(
    remoteInfo?.versionCode || CURRENT_WEB_RELEASE_VERSION_CODE
  );
  const remoteVersionName =
    remoteInfo?.versionName || CURRENT_WEB_RELEASE_VERSION_NAME;

  const livePreviewTracks = useMemo(() => {
    const pool = [...(currentTrack ? [currentTrack] : []), ...tracks];
    const seen = new Set<string>();
    const unique: Array<{ title: string; artist: string; durationSec: number; coverArt: string }> = [];
    for (const item of pool) {
      if (!item?.id || seen.has(item.id)) continue;
      seen.add(item.id);
      unique.push({
        title: item.title || 'LOWERVIBE Audio',
        artist: item.artistName || 'LOWERVIBE Media House',
        durationSec: Math.max(30, Math.round(item.durationSeconds || 180)),
        coverArt: item.coverArt || APP_ICON_SRC,
      });
      if (unique.length >= 6) break;
    }
    if (unique.length > 0) return unique;
    return [
      {
        title: 'LOWERVIBE Media Player',
        artist: 'LOWERVIBE Media House',
        durationSec: 180,
        coverArt: APP_ICON_SRC,
      },
    ];
  }, [currentTrack, tracks]);

  const currentPreviewTrack = useMemo(
    () => livePreviewTracks[previewTrackIdx % livePreviewTracks.length],
    [livePreviewTracks, previewTrackIdx]
  );

  // Auto-open post-update guide if the user just finished upgrading to a newer version
  useEffect(() => {
    if (guideCheckedRef.current) return;
    if (!isNativeApk && !getKnownInstalledAppInfo().hasLocalRecord) return;
    const skipRoutes = new Set([
      'login',
      'register',
      'forgot_password',
      'admin',
      'admin_login',
      'admin_dashboard',
      'admin_access_denied',
    ]);
    if (skipRoutes.has(currentRoute.route)) return;
    guideCheckedRef.current = true;
    if (shouldShowPostUpdateGuide(installedVersionCode)) {
      const t = window.setTimeout(() => {
        triggerPostUpdateGuideModal(installedVersionName);
      }, 1500);
      return () => window.clearTimeout(t);
    }
  }, [isNativeApk, currentRoute.route, installedVersionCode, installedVersionName]);

  // Always clear stale trial/mandatory locks for versions <= what is already installed
  useEffect(() => {
    if (installedVersionCode > 0) {
      clearUpdateLocksUpToVersion(installedVersionCode);
    }
  }, [installedVersionCode]);

  const syncTrialLockState = useCallback(
    (versionCode: number, isNewer: boolean) => {
      if (!isNewer) {
        clearUpdateLocksUpToVersion(Math.max(installedVersionCode, versionCode));
        setTrialUsed(false);
        setMandatoryLocked(false);
        return;
      }
      const used = hasUsedUpdateTrial(versionCode);
      const locked = isUpdateMandatoryForVersion(versionCode, installedVersionCode);
      setTrialUsed(used);
      setMandatoryLocked(locked);
    },
    [installedVersionCode]
  );

  const checkForUpdate = useCallback(
    async (manualTrigger: boolean, forceOpen = false) => {
      if (checkingRef.current) return;
      checkingRef.current = true;
      setCheckingRemote(true);

      try {
        let resolvedManifest: RemoteApkManifest | null = null;
        let resolvedDirect = '';

        try {
          const manifestRes = await fetch(`/downloads/lowervibe-v2.manifest.json?t=${Date.now()}`, {
            cache: 'no-store',
          });
          if (
            manifestRes.ok &&
            manifestRes.headers.get('content-type')?.toLowerCase().includes('application/json')
          ) {
            resolvedManifest = (await manifestRes.json()) as RemoteApkManifest;
          }
        } catch {}

        try {
          const statusRes = await fetch(`/api/apk/status?t=${Date.now()}`, { cache: 'no-store' });
          if (
            statusRes.ok &&
            statusRes.headers.get('content-type')?.toLowerCase().includes('application/json')
          ) {
            const statusJson = (await statusRes.json()) as {
              available?: boolean;
              downloadUrl?: string | null;
              version?: string;
              versionCode?: number;
              sizeBytes?: number | null;
              releaseNotes?: string[];
            };
            if (statusJson.available && statusJson.downloadUrl) {
              resolvedDirect = statusJson.downloadUrl.startsWith('http')
                ? statusJson.downloadUrl
                : `${window.location.origin}${statusJson.downloadUrl}`;
            }
            if (!resolvedManifest && statusJson.available) {
              resolvedManifest = {
                fileName: 'LOWERVIBE-v2.apk',
                versionName: statusJson.version || CURRENT_WEB_RELEASE_VERSION_NAME,
                versionCode:
                  typeof statusJson.versionCode === 'number'
                    ? statusJson.versionCode
                    : CURRENT_WEB_RELEASE_VERSION_CODE,
                sizeBytes:
                  typeof statusJson.sizeBytes === 'number' ? statusJson.sizeBytes : undefined,
                releaseNotes: statusJson.releaseNotes,
              };
            }
          }
        } catch {}

        if (!resolvedManifest) {
          if (forceOpen) {
            resolvedManifest = {
              fileName: 'LOWERVIBE-v2.apk',
              versionName: CURRENT_WEB_RELEASE_VERSION_NAME,
              versionCode: CURRENT_WEB_RELEASE_VERSION_CODE,
            };
          } else if (manualTrigger) {
            showToast(
              isNy
                ? 'Sitinapeze zidziwitso zatsopano panopa. Yesaninso pambuyo.'
                : 'Could not reach the update server right now. Try again shortly.',
              'info'
            );
            return;
          } else {
            return;
          }
        }

        const remoteCode = Number(resolvedManifest.versionCode || 0);
        const currentCode = Number(installedVersionCode || 0);
        const hasNewerVersion = remoteCode > 0 && currentCode > 0 && remoteCode > currentCode;

        setRemoteInfo(resolvedManifest);
        setDirectApkUrl(resolvedDirect || `${window.location.origin}/downloads/lowervibe-v2.apk`);
        setIsGenuineNewerUpdate(hasNewerVersion);
        syncTrialLockState(remoteCode || CURRENT_WEB_RELEASE_VERSION_CODE, hasNewerVersion);

        // If user is already on the latest version, clear any leftover locks/installing spinner & cancel notifications immediately
        if (!hasNewerVersion) {
          userInitiatedInstallRef.current = false;
          const upToDateCode = Math.max(currentCode, remoteCode);
          clearUpdateLocksUpToVersion(upToDateCode);
          clearUpdateNotifiedState(upToDateCode);
          cancelNativeUpdateNotification();
          try {
            sessionStorage.removeItem(SESSION_UPDATE_SNOOZE_KEY);
          } catch {}
          setProgressState({ stage: 'idle', percent: 0, message: '' });
        }

        const isMandatoryNow =
          hasNewerVersion && isUpdateMandatoryForVersion(remoteCode, currentCode);

        if (hasNewerVersion) {
          const remoteLabel = resolvedManifest.versionName || CURRENT_WEB_RELEASE_VERSION_NAME;
          const firstNote =
            Array.isArray(resolvedManifest.releaseNotes) && resolvedManifest.releaseNotes[0]
              ? String(resolvedManifest.releaseNotes[0]).trim()
              : '';
          if (!hasNotifiedUpdateForVersion(remoteCode)) {
            markUpdateNotifiedForVersion(remoteCode);
            const notifTitle = isNy
              ? `Zosintha za LOWERVIBE v${remoteLabel} Zafika`
              : `LOWERVIBE v${remoteLabel} Update Available`;
            const notifBody = firstNote
              ? `${firstNote} ${isNy ? 'Dinani kuti muike tsopano.' : 'Tap to install now.'}`
              : isNy
              ? 'Mtundu watsopano wa LOWERVIBE wakonzeka. Dinani kuti muike.'
              : 'A new LOWERVIBE release is ready to install.';

            if (isNativeApk) {
              showNativeAndroidSystemNotification({
                id: `apk-update-v${remoteCode}`,
                title: notifTitle,
                body: notifBody,
                route: '/?checkUpdate=1',
                type: 'app_update',
              });
            } else if (
              typeof window !== 'undefined' &&
              'Notification' in window &&
              Notification.permission === 'granted' &&
              getKnownInstalledAppInfo().hasLocalRecord
            ) {
              try {
                const n = new Notification(notifTitle, {
                  body: notifBody,
                  icon: APP_ICON_SRC,
                  tag: 'lowervibe-app-update',
                });
                n.onclick = () => {
                  window.focus();
                  setIsOpen(true);
                  n.close();
                };
              } catch {}
            }
          }
        }

        if (hasNewerVersion || forceOpen || isMandatoryNow) {
          let snoozedVersion = '';
          try {
            snoozedVersion = sessionStorage.getItem(SESSION_UPDATE_SNOOZE_KEY) || '';
          } catch {}
          if (manualTrigger || forceOpen || isMandatoryNow || snoozedVersion !== String(remoteCode)) {
            setPreviewActive(false);
            setIsOpen(true);
          } else if (hasNewerVersion) {
            showToast(
              isNy
                ? `Zosintha za LOWERVIBE v${resolvedManifest.versionName || CURRENT_WEB_RELEASE_VERSION_NAME} zikukuyembekezerani.`
                : `LOWERVIBE v${resolvedManifest.versionName || CURRENT_WEB_RELEASE_VERSION_NAME} update is ready.`,
              'info'
            );
          }
        } else {
          // Ensure stale modal closes automatically once the update is actually done
          setIsOpen(false);
          if (manualTrigger) {
            showToast(
              isNy
                ? `LOWERVIBE yanu (v${installedVersionName}) ili ndi zosintha zonse zatsopano.`
                : `Your LOWERVIBE app (v${installedVersionName}) is already up to date.`,
              'success'
            );
          }
        }
      } finally {
        checkingRef.current = false;
        setCheckingRemote(false);
      }
    },
    [
      installedVersionCode,
      installedVersionName,
      isNativeApk,
      isNy,
      showToast,
      syncTrialLockState,
    ]
  );

  // Automatic check shortly after native APK launches
  useEffect(() => {
    if (!isNativeApk || checkedOnBootRef.current) return;
    const skipAutoRoutes = new Set([
      'login',
      'register',
      'forgot_password',
      'admin',
      'admin_login',
      'admin_dashboard',
      'admin_access_denied',
    ]);
    if (skipAutoRoutes.has(currentRoute.route)) return;

    checkedOnBootRef.current = true;
    const timer = window.setTimeout(() => {
      void checkForUpdate(false, false);
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [isNativeApk, currentRoute.route, checkForUpdate]);

  // Manual / Chrome top-banner trigger event & ?checkUpdate=1 notification deep link
  useEffect(() => {
    const onCheckEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ source?: string; forceOpen?: boolean }>).detail;
      void checkForUpdate(true, Boolean(detail?.forceOpen));
    };
    window.addEventListener('lowervibe:check-app-update', onCheckEvent);

    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('checkUpdate') === '1') {
        params.delete('checkUpdate');
        const nextSearch = params.toString();
        const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
        window.history.replaceState(null, '', nextUrl);
        void checkForUpdate(true, false);
      }
    } catch {}

    return () => window.removeEventListener('lowervibe:check-app-update', onCheckEvent);
  }, [checkForUpdate]);

  // Subscribe to native Android background downloader / installer events
  useEffect(() => {
    if (!isNativeApk) return;
    return subscribeNativeUpdateState((next) => {
      const allowAutoOpen = isGenuineNewerUpdate || userInitiatedInstallRef.current;
      // Ignore stale native progress events if the app is already updated to the remote version
      if (
        !allowAutoOpen &&
        (next.stage === 'installing' ||
          next.stage === 'permission_needed' ||
          next.stage === 'signature_conflict')
      ) {
        setProgressState({ stage: 'idle', percent: 0, message: '' });
        setIsOpen(false);
        return;
      }
      if (next.stage === 'idle' || next.stage === 'error') {
        userInitiatedInstallRef.current = false;
      }
      setProgressState(next);
      if (
        allowAutoOpen &&
        (next.stage === 'installing' ||
          next.stage === 'permission_needed' ||
          next.stage === 'signature_conflict')
      ) {
        setIsOpen(true);
      }
    });
  }, [isNativeApk, isGenuineNewerUpdate]);

  // Smooth live ticker inside the interactive preview panel
  useEffect(() => {
    if (!isOpen || !previewActive || mandatoryLocked || !previewPlaying) return;
    const timer = window.setInterval(() => {
      setPreviewTimeSec((prev) => {
        if (prev + 1 >= currentPreviewTrack.durationSec) {
          return 0;
        }
        return prev + 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, previewActive, mandatoryLocked, previewPlaying, currentPreviewTrack.durationSec]);

  // Block Escape key when mandatory update lock is active
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !mandatoryLocked) {
        if (previewActive && interactionCount > 0) {
          markUpdateTrialUsed(remoteVersionCode);
          setTrialUsed(true);
          setMandatoryLocked(true);
          setPreviewActive(false);
          return;
        }
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, mandatoryLocked, previewActive, interactionCount, remoteVersionCode]);

  useEffect(() => {
    return () => {
      if (fallbackBlobUrl) URL.revokeObjectURL(fallbackBlobUrl);
    };
  }, [fallbackBlobUrl]);

  const registerPreviewInteraction = () => {
    triggerHaptic('tap');
    setInteractionCount((prev) => prev + 1);
  };

  const handleStartOneTimePreview = () => {
    if (trialUsed || mandatoryLocked) {
      triggerHaptic('tap');
      showToast(
        isNy
          ? 'Mwyesa kale kamodzi — ikani zosintha zatsopano kuti mupitilize.'
          : 'You already tested this update once. Install it now to unlock everything.',
        'info'
      );
      return;
    }
    triggerHaptic('confirm');
    setPreviewActive(true);
    setInteractionCount(1);
  };

  const handleFinishPreviewAndLock = () => {
    triggerHaptic('confirm');
    markUpdateTrialUsed(remoteVersionCode);
    setTrialUsed(true);
    setMandatoryLocked(true);
    setPreviewActive(false);
    showToast(
      isNy
        ? `Mwaona zosintha za v${remoteVersionName} — ikani tsopano kuti musangalale nazo!`
        : `Preview complete — install LOWERVIBE v${remoteVersionName} to unlock the new update.`,
      'info'
    );
  };

  const runLegacyChunkedFallbackDownload = async () => {
    if (!remoteInfo?.chunks?.length && !directApkUrl) return;
    setProgressState({
      stage: 'downloading',
      percent: 4,
      message: isNy
        ? 'Ikutsitsa phukusi latsopano la LOWERVIBE...'
        : 'Downloading latest LOWERVIBE update...',
    });

    try {
      let downloadHref = directApkUrl;
      if (remoteInfo?.chunks?.length) {
        const parts: BlobPart[] = [];
        for (let i = 0; i < remoteInfo.chunks.length; i += 1) {
          const res = await fetch(remoteInfo.chunks[i], { cache: 'no-store' });
          if (!res.ok) throw new Error(`Part ${i + 1} failed to load`);
          const data = (await res.json()) as { base64?: string };
          if (!data.base64) throw new Error('Invalid APK update chunk');
          const bin = atob(data.base64);
          const arr = new Uint8Array(bin.length);
          for (let j = 0; j < bin.length; j += 1) arr[j] = bin.charCodeAt(j);
          parts.push(arr);
          const pct = Math.min(96, Math.round(((i + 1) / remoteInfo.chunks.length) * 95));
          setProgressState({
            stage: 'downloading',
            percent: pct,
            message: isNy
              ? `Ikutsitsa zosintha (${pct}%)...`
              : `Downloading update (${pct}%)...`,
          });
        }
        const blob = new Blob(parts, { type: 'application/vnd.android.package-archive' });
        const objUrl = URL.createObjectURL(blob);
        setFallbackBlobUrl(objUrl);
        downloadHref = objUrl;
      }

      setProgressState({
        stage: 'installing',
        percent: 100,
        message: isNy
          ? 'Fayilo yakonzeka — tsegulani LOWERVIBE-v2.apk kuti pulogalamu yatsopano iikidwe.'
          : 'Update downloaded — open LOWERVIBE-v2.apk to finish installing.',
      });

      // Only record installed hint on external web browsers; inside the native APK wait until
      // PackageInfo reports the new versionCode so cancelled installs keep reminding properly.
      if (!isNativeApk) {
        recordAppInstalledOrDownloaded(remoteVersionCode, remoteVersionName);
        clearUpdateLocksUpToVersion(remoteVersionCode);
        setMandatoryLocked(false);
        setTrialUsed(false);
      }

      const a = document.createElement('a');
      a.href = downloadHref;
      a.download = 'LOWERVIBE-v2.apk';
      document.body.appendChild(a);
      a.click();
      a.remove();

      // Close update modal & clear spinner cleanly so it never stays stuck behind the guide
      userInitiatedInstallRef.current = false;
      setProgressState({ stage: 'idle', percent: 0, message: '' });
      setIsOpen(false);
      showToast(
        isNy
          ? 'LOWERVIBE-v2.apk yatsitsidwa — tsegulani kuti muike.'
          : 'LOWERVIBE-v2.apk downloaded — open it to finish installing.',
        'success'
      );

      // Only show the post-update guide immediately on web browsers; native APK shows it after install
      if (!isNativeApk) {
        window.setTimeout(() => {
          triggerPostUpdateGuideModal(remoteVersionName);
        }, 900);
      }
    } catch (err) {
      userInitiatedInstallRef.current = false;
      setProgressState({
        stage: 'error',
        percent: 0,
        message:
          err instanceof Error
            ? err.message
            : 'Download failed. Check your connection and tap to retry.',
      });
    }
  };

  const handleOneTapInstall = () => {
    userInitiatedInstallRef.current = true;
    triggerHaptic('confirm');
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://lowervibemusic.web.app';
    const manifestUrl = `${origin}/downloads/lowervibe-v2.manifest.json`;
    const directUrl = directApkUrl || `${origin}/downloads/lowervibe-v2.apk`;

    void recordPlatformEvent({
      type: 'download',
      channel: isNativeApk ? 'apk_update' : 'apk_download',
      targetType: 'app',
      targetId: `v${remoteVersionName}`,
      targetTitle: `LOWERVIBE v${remoteVersionName} Update`,
      url: directUrl,
    });

    if (hasNativeInAppApkUpdater()) {
      const started = startNativeInAppApkUpdate(manifestUrl, directUrl);
      if (started) {
        showToast(
          isNy
            ? 'Zosintha zikutsitsidwa — pulogalamu idzatseka ndi kudzatsegulanso yokha pakatha.'
            : 'Downloading update in background — LOWERVIBE will close and reopen with the new version.',
          'info'
        );
        return;
      }
    }

    void runLegacyChunkedFallbackDownload();
  };

  const handleDismiss = () => {
    if (mandatoryLocked) {
      triggerHaptic('tap');
      showToast(
        isNy
          ? 'Ikani zosintha zatsopano kuti mupitilize kugwiritsa ntchito pulogalamu.'
          : `Install LOWERVIBE v${remoteVersionName} to continue enjoying the new update.`,
        'info'
      );
      return;
    }

    if (previewActive && interactionCount > 0) {
      handleFinishPreviewAndLock();
      return;
    }

    triggerHaptic('tap');
    if (progressState.stage === 'downloading' || progressState.stage === 'verifying') {
      setIsOpen(false);
      showToast(
        isNy
          ? 'Zosintha zikupitilira kutsitsidwa — tikuuzani zikangotha.'
          : 'Update continues downloading in background.',
        'info'
      );
      return;
    }
    try {
      if (remoteInfo?.versionCode) {
        sessionStorage.setItem(SESSION_UPDATE_SNOOZE_KEY, String(remoteInfo.versionCode));
      }
    } catch {}
    setIsOpen(false);
  };

  const handleTestOfflineAlert = () => {
    registerPreviewInteraction();
    if (previewOnline) {
      setPreviewOnline(false);
      const alertText = isNy
        ? 'Admin: Nyimbo yatsopano yafika (yasungidwa popanda intaneti)'
        : 'Release alert queued while offline for instant reconnect delivery';
      setPreviewQueuedAlert(alertText);
    } else {
      setPreviewOnline(true);
      if (previewQueuedAlert) {
        setPreviewDeliveredAlerts((prev) => [previewQueuedAlert, ...prev].slice(0, 3));
        setPreviewQueuedAlert(null);
      }
    }
  };

  if (!isOpen || !remoteInfo) return null;

  const isWorking =
    progressState.stage === 'downloading' ||
    progressState.stage === 'verifying' ||
    progressState.stage === 'installing';
  const sizeMb = remoteInfo.sizeBytes
    ? `${(remoteInfo.sizeBytes / (1024 * 1024)).toFixed(1)} MB`
    : '1.9 MB';
  const releaseNotes =
    Array.isArray(remoteInfo.releaseNotes) && remoteInfo.releaseNotes.length > 0
      ? remoteInfo.releaseNotes
      : [
          'Unified v2.4.1 release metadata so update prompts close cleanly once installed.',
          'Compact Repeat, Play/Pause, and Next notification panel with synced duration scrubber.',
          'Real device location detection, startup permissions, and offline reminder alerts.',
          'Auto-generated Made for You playlists and dedicated Offline Playing library.',
        ];

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-0 sm:p-5 bg-black/85 backdrop-blur-md animate-fadeIn overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={isNy ? 'Zosintha zatsopano za LOWERVIBE' : 'LOWERVIBE App Update'}
    >
      <div className="relative w-full max-w-2xl rounded-t-[30px] sm:rounded-[30px] bg-[#0B0E0B] border border-[#242C24] shadow-[0_32px_90px_rgba(0,0,0,0.82)] text-[#F4F7F2] overflow-hidden max-h-[94dvh] flex flex-col">
        {/* Hero Header */}
        <div className="relative px-5 pt-5 pb-4 sm:px-7 sm:pt-6 sm:pb-5 border-b border-[#1E261E] bg-[#0E130E]">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-[#131913] border border-[#C6FF3D]/60 p-1 shrink-0 shadow-[0_0_28px_rgba(198,255,61,0.22)]">
                <img
                  src={APP_ICON_SRC}
                  alt="LOWERVIBE"
                  className="w-full h-full rounded-xl object-cover"
                />
                {isWorking && (
                  <span
                    aria-hidden="true"
                    className="absolute -inset-1 rounded-[18px] border-2 border-transparent border-t-[#C6FF3D] animate-lv-spin pointer-events-none"
                  />
                )}
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-[#C6FF3D] font-semibold">
                  {mandatoryLocked ? (
                    <>
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      <span>{isNy ? 'Chonde Ikani Zosintha Tsopano' : 'Update Required to Continue'}</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      <span>{isNy ? 'Zosintha Zatsopano Zafika' : 'Official Update Ready'}</span>
                    </>
                  )}
                </div>
                <h2 className="text-xl sm:text-2xl font-extrabold font-heading leading-tight text-white tracking-tight truncate mt-0.5">
                  LOWERVIBE v{remoteVersionName}
                </h2>
                <p className="text-xs text-[#9EA89E] tabular-nums mt-0.5">
                  {isGenuineNewerUpdate
                    ? `v${installedVersionName} → v${remoteVersionName} · ${sizeMb}`
                    : `Release v${remoteVersionName} · ${sizeMb} · Verified Android package`}
                </p>
              </div>
            </div>

            {!mandatoryLocked && (
              <button
                type="button"
                onClick={handleDismiss}
                aria-label={isNy ? 'Tsekani' : 'Close'}
                className="min-w-[44px] min-h-[44px] rounded-xl text-[#9EA89E] hover:text-white hover:bg-white/5 flex items-center justify-center transition cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-7 sm:py-6 space-y-5">
          {/* Mandatory Lock Notice after 1-time preview */}
          {mandatoryLocked && (
            <div className="rounded-2xl bg-[#161B14] border border-[#C6FF3D]/45 p-4 flex items-start gap-3">
              <Lock className="w-5 h-5 text-[#C6FF3D] shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs">
                <div className="font-bold text-white text-sm">
                  {isNy
                    ? 'Mayeso anu a kamodzi atha'
                    : 'Your one-time update preview has ended'}
                </div>
                <p className="text-[#C6D0C6] leading-relaxed">
                  {isNy
                    ? `Kuti mupitilize kusangalala ndi zosintha zonse za v${remoteVersionName}, dinani batani la "Ikani Tsopano" pansipa.`
                    : `Install LOWERVIBE v${remoteVersionName} below to unlock the live notification player, smooth duration timeline, and offline-resilient alerts permanently.`}
                </p>
              </div>
            </div>
          )}

          {/* Interactive 1-Time Preview Stage */}
          <div className="rounded-2xl bg-[#121712] border border-[#222B22] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-[#1E261E]">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-white">
                  {isNy ? 'Yesani zatsopano musanaike' : 'Try the new update before installing'}
                </h3>
                <p className="text-xs text-[#9EA89E]">
                  {mandatoryLocked || trialUsed
                    ? isNy
                      ? 'Mwayeso a kamodzi agwiritsidwa ntchito'
                      : '1-time preview used · install to unlock full access'
                    : isNy
                    ? 'Mutha kuyesa kamodzi kokha musanatsitse'
                    : 'Test every new control once right here inside this prompt'}
                </p>
              </div>

              {!previewActive && (
                <button
                  type="button"
                  disabled={trialUsed || mandatoryLocked}
                  onClick={handleStartOneTimePreview}
                  className="min-h-[40px] px-4 rounded-xl bg-[#1A221A] border border-[#324032] text-xs font-bold text-[#C6FF3D] hover:bg-[#222D22] disabled:opacity-45 disabled:text-[#8E988E] disabled:border-[#252D25] disabled:cursor-not-allowed transition cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
                >
                  {trialUsed || mandatoryLocked ? (
                    <>
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      <span>{isNy ? 'Mayeso Atha' : 'Preview Locked'}</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 shrink-0" />
                      <span>{isNy ? 'Yesani Kamodzi' : 'Test Once'}</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {previewActive && !mandatoryLocked ? (
              <div className="p-4 space-y-4">
                {/* Interactive Segmented Control */}
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#0B0E0B] border border-[#1E261E]">
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewTab('panel');
                      registerPreviewInteraction();
                    }}
                    className={`min-h-[40px] px-2 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                      previewTab === 'panel'
                        ? 'bg-[#1D261B] text-[#C6FF3D]'
                        : 'text-[#9EA89E] hover:text-white'
                    }`}
                  >
                    <Repeat className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">Notification</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewTab('scrubber');
                      registerPreviewInteraction();
                    }}
                    className={`min-h-[40px] px-2 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                      previewTab === 'scrubber'
                        ? 'bg-[#1D261B] text-[#C6FF3D]'
                        : 'text-[#9EA89E] hover:text-white'
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">Duration</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewTab('alerts');
                      registerPreviewInteraction();
                    }}
                    className={`min-h-[40px] px-2 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                      previewTab === 'alerts'
                        ? 'bg-[#1D261B] text-[#C6FF3D]'
                        : 'text-[#9EA89E] hover:text-white'
                    }`}
                  >
                    <Bell className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">Offline Alerts</span>
                  </button>
                </div>

                {/* Live Panel Preview */}
                {previewTab === 'panel' && (
                  <div className="rounded-2xl bg-[#161C16] border border-[#283328] p-4 space-y-3.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={currentPreviewTrack.coverArt || APP_ICON_SRC}
                          alt={currentPreviewTrack.title}
                          className="w-11 h-11 rounded-xl object-cover shrink-0 border border-[#2B362B]"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-white truncate">
                            {currentPreviewTrack.title}
                          </div>
                          <div className="text-xs text-[#9EA89E] truncate">
                            {currentPreviewTrack.artist} · Live notification preview
                          </div>
                        </div>
                      </div>
                      <span className="text-[11px] font-mono text-[#C6FF3D] tabular-nums shrink-0">
                        {formatClock(previewTimeSec)}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewRepeat((prev) =>
                            prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off'
                          );
                          registerPreviewInteraction();
                        }}
                        aria-label="Toggle repeat mode"
                        className={`min-h-[44px] rounded-xl border flex items-center justify-center gap-1.5 transition cursor-pointer text-[11px] font-mono ${
                          previewRepeat !== 'off'
                            ? 'bg-[#C6FF3D]/15 border-[#C6FF3D]/50 text-[#C6FF3D]'
                            : 'bg-[#0F140F] border-[#263026] text-[#C6D0C6] hover:text-white'
                        }`}
                      >
                        {previewRepeat === 'one' ? (
                          <Repeat1 className="w-4 h-4" />
                        ) : (
                          <Repeat className="w-4 h-4" />
                        )}
                        <span className="capitalize">
                          {previewRepeat === 'off' ? 'Repeat' : previewRepeat}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewPlaying((p) => !p);
                          registerPreviewInteraction();
                        }}
                        aria-label="Toggle play pause"
                        className="min-h-[44px] rounded-xl bg-[#C6FF3D] text-[#0A0B0A] flex items-center justify-center hover:brightness-95 transition cursor-pointer"
                      >
                        {previewPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewTrackIdx((p) => (p + 1) % livePreviewTracks.length);
                          setPreviewTimeSec(0);
                          registerPreviewInteraction();
                        }}
                        aria-label="Skip track"
                        className="min-h-[44px] rounded-xl bg-[#0F140F] border border-[#263026] text-[#C6D0C6] hover:text-white flex items-center justify-center transition cursor-pointer"
                      >
                        <SkipForward className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}

                {/* Live Duration Line Scrubber Preview */}
                {previewTab === 'scrubber' && (
                  <div className="rounded-2xl bg-[#161C16] border border-[#283328] p-4 space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-white truncate">{currentPreviewTrack.title}</span>
                      <span className="font-mono text-[#C6FF3D] tabular-nums shrink-0">
                        {formatClock(previewTimeSec)} / {formatClock(currentPreviewTrack.durationSec)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={currentPreviewTrack.durationSec}
                      value={previewTimeSec}
                      onChange={(e) => {
                        setPreviewTimeSec(Number(e.target.value));
                        registerPreviewInteraction();
                      }}
                      aria-label="Preview synced duration line"
                      className="w-full accent-[#C6FF3D] cursor-pointer h-2"
                    />
                    <p className="text-xs text-[#9EA89E]">
                      Drag the scrubber — synced timelines update smoothly across both the app player and Android notification shade.
                    </p>
                  </div>
                )}

                {/* Live Offline->Online Admin Alert Preview */}
                {previewTab === 'alerts' && (
                  <div className="rounded-2xl bg-[#161C16] border border-[#283328] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-white">
                        {previewOnline ? (
                          <Wifi className="w-4 h-4 text-[#C6FF3D]" />
                        ) : (
                          <WifiOff className="w-4 h-4 text-amber-400" />
                        )}
                        <span>{previewOnline ? 'Device Online' : 'Offline Queue Check'}</span>
                      </div>
                      <button
                        type="button"
                        onClick={handleTestOfflineAlert}
                        className="min-h-[38px] px-3 rounded-xl bg-[#0F140F] border border-[#2E3A2E] text-xs font-semibold text-[#C6FF3D] hover:bg-[#1E271E] transition cursor-pointer"
                      >
                        {previewOnline ? 'Test Offline Queue' : 'Reconnect & Deliver'}
                      </button>
                    </div>
                    {previewQueuedAlert && (
                      <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3 py-2">
                        Pending delivery: {previewQueuedAlert}
                      </div>
                    )}
                    <ul className="space-y-1.5 text-xs text-[#C6D0C6]">
                      {previewDeliveredAlerts.map((item, idx) => (
                        <li key={idx} className="flex items-center gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#C6FF3D] shrink-0" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="flex items-center justify-between gap-3 pt-1">
                  <span className="text-[11px] text-[#9EA89E] tabular-nums">
                    {isNy ? 'Mukamaliza kuyesa, pulogalamu idzafuna kuika.' : 'When done testing, install to keep these features.'}
                  </span>
                  <button
                    type="button"
                    onClick={handleFinishPreviewAndLock}
                    className="min-h-[40px] px-3.5 rounded-xl bg-[#1A221A] border border-[#324032] text-xs font-semibold text-white hover:border-[#C6FF3D] transition cursor-pointer whitespace-nowrap"
                  >
                    {isNy ? 'Malizani Kuyesa' : 'Done Testing'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="px-4 py-3.5 space-y-2">
                {releaseNotes.map((note, idx) => (
                  <div key={idx} className="flex items-start gap-2.5 text-xs text-[#C6D0C6] leading-relaxed">
                    <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#C6FF3D] shrink-0" />
                    <span>{note}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Live Download / Signature Check Progress */}
          {progressState.stage === 'signature_conflict' ? (
            <div className="rounded-2xl bg-amber-500/10 border border-amber-500/40 p-4 space-y-2.5 text-xs">
              <div className="flex items-start gap-2 text-amber-300 font-bold">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  {isNy
                    ? 'Chonde chotsani LOWERVIBE yakale kamodzi yokha'
                    : 'Previous Test Build Signature Detected'}
                </span>
              </div>
              <p className="text-[11px] text-[#E6DFC5] leading-relaxed">
                {progressState.message ||
                  'Your current phone build was signed with an earlier key. Uninstall the old LOWERVIBE once, then install the new signed APK cleanly from Chrome. Your cloud account stays safe.'}
              </p>
              <a
                href="https://lowervibemusic.web.app/download"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-400 text-[#0A0B0A] text-[11px] font-extrabold hover:brightness-95 transition"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{isNy ? 'Tsegulani Tsamba la APK mu Chrome' : 'Open APK Page in Chrome'}</span>
              </a>
            </div>
          ) : (
            progressState.stage !== 'idle' && (
              <div className="rounded-2xl bg-[#121712] border border-[#263026] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-white flex items-center gap-2 min-w-0">
                    {progressState.stage === 'error' ? (
                      <RefreshCw className="w-4 h-4 text-rose-400 shrink-0" />
                    ) : progressState.stage === 'installing' ||
                      progressState.stage === 'permission_needed' ? (
                      <CheckCircle2 className="w-4 h-4 text-[#C6FF3D] shrink-0" />
                    ) : (
                      <Loader2 className="w-4 h-4 text-[#C6FF3D] animate-spin shrink-0" />
                    )}
                    <span className="truncate">{progressState.message || 'Preparing update...'}</span>
                  </span>
                  {progressState.stage !== 'error' && (
                    <span className="font-mono font-bold text-[#C6FF3D] tabular-nums shrink-0">
                      {progressState.percent}%
                    </span>
                  )}
                </div>

                {progressState.stage !== 'error' && (
                  <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-[#C6FF3D] rounded-full transition-[width] duration-200"
                      style={{ width: `${Math.max(4, Math.min(100, progressState.percent))}%` }}
                    />
                  </div>
                )}
              </div>
            )
          )}
        </div>

        {/* Sticky Action Footer */}
        <div className="px-5 py-4 sm:px-7 border-t border-[#1E261E] bg-[#0E130E] flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          {progressState.stage === 'downloading' || progressState.stage === 'verifying' ? (
            <>
              <button
                type="button"
                onClick={() => {
                  userInitiatedInstallRef.current = false;
                  cancelNativeInAppApkUpdate();
                  setProgressState({ stage: 'idle', percent: 0, message: '' });
                }}
                className="flex-1 min-h-[48px] px-4 rounded-2xl bg-[#161B16] border border-[#2A312A] text-xs font-semibold text-[#C6D0C6] hover:text-white transition cursor-pointer"
              >
                {isNy ? 'Lekanitsani' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={mandatoryLocked}
                onClick={handleDismiss}
                className="flex-[1.6] min-h-[48px] px-4 rounded-2xl bg-[#C6FF3D] text-[#0A0B0A] text-xs font-extrabold flex items-center justify-center gap-2 hover:brightness-95 transition cursor-pointer disabled:opacity-60"
              >
                <span>{isNy ? 'Pitiliza Kuseri' : 'Continue in Background'}</span>
              </button>
            </>
          ) : (
            <>
              {!mandatoryLocked && (
                <button
                  type="button"
                  onClick={handleDismiss}
                  className="flex-1 min-h-[48px] px-4 rounded-2xl bg-[#161B16] border border-[#2A312A] text-xs font-semibold text-[#C6D0C6] hover:text-white transition cursor-pointer"
                >
                  {previewActive
                    ? isNy
                      ? 'Malizani Kuyesa'
                      : 'Finish Preview'
                    : isNy
                    ? 'Pambuyo'
                    : 'Later'}
                </button>
              )}
              <button
                type="button"
                disabled={progressState.stage === 'installing'}
                onClick={handleOneTapInstall}
                className={`${
                  mandatoryLocked ? 'w-full' : 'flex-[1.7]'
                } min-h-[50px] px-5 rounded-2xl bg-[#C6FF3D] text-[#0A0B0A] text-sm font-extrabold flex items-center justify-center gap-2 hover:brightness-95 active:scale-[0.98] transition cursor-pointer shadow-[0_8px_28px_rgba(198,255,61,0.28)] disabled:opacity-70`}
              >
                {progressState.stage === 'installing' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span>{isNy ? 'Ikutsegula Installer...' : 'Installing Update...'}</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4 shrink-0" />
                    <span>
                      {progressState.stage === 'error'
                        ? isNy
                          ? 'Yesaninso Kuika'
                          : 'Retry Install'
                        : isNy
                        ? `Ikani LOWERVIBE v${remoteVersionName}`
                        : `Install Update v${remoteVersionName}`}
                    </span>
                  </>
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
