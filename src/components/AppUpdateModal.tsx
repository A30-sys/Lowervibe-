import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { useRouter } from '../context/RouterContext';
import { useToast } from '../context/ToastContext';
import { recordPlatformEvent } from '../services/engagementTrackingService';
import {
  cancelNativeInAppApkUpdate,
  getInstalledNativeAppVersionCode,
  getInstalledNativeAppVersionName,
  hasNativeInAppApkUpdater,
  isRunningInsideNativeAndroidApk,
  NativeUpdateProgress,
  readNativeInAppUpdateState,
  startNativeInAppApkUpdate,
  subscribeNativeUpdateState,
} from '../services/nativeAndroidBridge';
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

const SESSION_UPDATE_SNOOZE_KEY = 'lowervibe_apk_update_snoozed_v1';
const APP_ICON_SRC = '/icons/pwa-192x192.png';

export function triggerAppUpdateCheckModal(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('lowervibe:check-app-update'));
}

export const AppUpdateModal: React.FC = () => {
  const { language } = useLanguage();
  const { currentRoute } = useRouter();
  const { showToast } = useToast();
  const isNy = language === 'ny';

  const isNativeApk = isRunningInsideNativeAndroidApk();
  const installedVersionCode = getInstalledNativeAppVersionCode();
  const installedVersionName = getInstalledNativeAppVersionName() || '2.3.1';

  const [isOpen, setIsOpen] = useState(false);
  const [remoteInfo, setRemoteInfo] = useState<RemoteApkManifest | null>(null);
  const [directApkUrl, setDirectApkUrl] = useState<string>('');
  const [progressState, setProgressState] = useState<NativeUpdateProgress>(() => {
    return readNativeInAppUpdateState() || { stage: 'idle', percent: 0, message: '' };
  });
  const [fallbackBlobUrl, setFallbackBlobUrl] = useState<string | null>(null);
  const [checkingRemote, setCheckingRemote] = useState(false);
  const checkedOnBootRef = useRef(false);

  const checkForUpdate = useCallback(
    async (manualTrigger: boolean) => {
      if (!isNativeApk) {
        if (manualTrigger) {
          showToast(
            isNy
              ? 'Zosintha za pulogalamu ya APK zimapezeka mukatsegula pulogalamu ya Android.'
              : 'In-app APK updates run directly inside the LOWERVIBE Android app.',
            'info'
          );
        }
        return;
      }

      if (checkingRemote) return;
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
                versionName: statusJson.version || '2.3.1',
                versionCode: typeof statusJson.versionCode === 'number' ? statusJson.versionCode : 6,
                sizeBytes: typeof statusJson.sizeBytes === 'number' ? statusJson.sizeBytes : undefined,
                releaseNotes: statusJson.releaseNotes,
              };
            }
          }
        } catch {}

        if (!resolvedManifest) {
          if (manualTrigger) {
            showToast(
              isNy
                ? 'Sitinapeze zidziwitso zatsopano panopa. Yesaninso pambuyo.'
                : 'Could not reach the update server right now. Try again shortly.',
              'info'
            );
          }
          return;
        }

        const remoteCode = Number(resolvedManifest.versionCode || 0);
        const currentCode = Number(installedVersionCode || 0);
        const hasNewerVersion = remoteCode > 0 && currentCode > 0 && remoteCode > currentCode;

        setRemoteInfo(resolvedManifest);
        setDirectApkUrl(resolvedDirect || `${window.location.origin}/downloads/lowervibe-v2.apk`);

        if (hasNewerVersion) {
          let snoozedVersion = '';
          try {
            snoozedVersion = sessionStorage.getItem(SESSION_UPDATE_SNOOZE_KEY) || '';
          } catch {}
          if (manualTrigger || snoozedVersion !== String(remoteCode)) {
            setIsOpen(true);
          }
        } else if (manualTrigger) {
          showToast(
            isNy
              ? `LOWERVIBE yanu (${installedVersionName}) ili ndi zosintha zonse zatsopano.`
              : `Your LOWERVIBE app (v${installedVersionName}) is already up to date.`,
            'success'
          );
        }
      } finally {
        setCheckingRemote(false);
      }
    },
    [checkingRemote, installedVersionCode, installedVersionName, isNativeApk, isNy, showToast]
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
      void checkForUpdate(false);
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [isNativeApk, currentRoute.route, checkForUpdate]);

  // Manual trigger event from Account / Settings
  useEffect(() => {
    const onCheckEvent = () => {
      void checkForUpdate(true);
    };
    window.addEventListener('lowervibe:check-app-update', onCheckEvent);
    return () => window.removeEventListener('lowervibe:check-app-update', onCheckEvent);
  }, [checkForUpdate]);

  // Subscribe to native Android background downloader / installer events
  useEffect(() => {
    if (!isNativeApk) return;
    return subscribeNativeUpdateState((next) => {
      setProgressState(next);
      if (
        next.stage === 'installing' ||
        next.stage === 'permission_needed' ||
        next.stage === 'signature_conflict'
      ) {
        setIsOpen(true);
      }
    });
  }, [isNativeApk]);

  useEffect(() => {
    return () => {
      if (fallbackBlobUrl) URL.revokeObjectURL(fallbackBlobUrl);
    };
  }, [fallbackBlobUrl]);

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
          : 'Update downloaded — open LOWERVIBE-v2.apk to finish installing the update.',
      });

      const a = document.createElement('a');
      a.href = downloadHref;
      a.download = 'LOWERVIBE-v2.apk';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) {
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
    triggerHaptic('confirm');
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://lowervibemusic.web.app';
    const manifestUrl = `${origin}/downloads/lowervibe-v2.manifest.json`;
    const directUrl = directApkUrl || `${origin}/downloads/lowervibe-v2.apk`;

    void recordPlatformEvent({
      type: 'download',
      channel: 'apk_update',
      targetType: 'app',
      targetId: `v${remoteInfo?.versionName || '2.3.1'}`,
      targetTitle: `LOWERVIBE v${remoteInfo?.versionName || '2.3.1'} Update`,
      url: directUrl,
    });

    if (hasNativeInAppApkUpdater()) {
      const started = startNativeInAppApkUpdate(manifestUrl, directUrl);
      if (started) {
        showToast(
          isNy
            ? 'Zosintha zikutsitsidwa — mudzangodina kamodzi pakatha kuti pulogalamu itsegulenso yokha.'
            : 'Downloading update in background — LOWERVIBE will restart with the new update when ready.',
          'info'
        );
        return;
      }
    }

    void runLegacyChunkedFallbackDownload();
  };

  const handleDismiss = () => {
    triggerHaptic('tap');
    if (progressState.stage === 'downloading' || progressState.stage === 'verifying') {
      // Minimize modal while background download keeps running inside Android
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

  if (!isOpen || !remoteInfo) return null;

  const isWorking =
    progressState.stage === 'downloading' ||
    progressState.stage === 'verifying' ||
    progressState.stage === 'installing';
  const sizeMb = remoteInfo.sizeBytes
    ? `${(remoteInfo.sizeBytes / (1024 * 1024)).toFixed(1)} MB`
    : '16.0 MB';
  const releaseNotes =
    Array.isArray(remoteInfo.releaseNotes) && remoteInfo.releaseNotes.length > 0
      ? remoteInfo.releaseNotes
      : isNy
      ? [
          'Kukonza mzere wa nthawi ya nyimbo kuti usamayime kapena kugwa.',
          'Kusintha mabatani a Like ndi Repeat pa lock screen ndi zidziwitso.',
          'Kulowa ndi Google mosalala mkati mwa pulogalamu ya LOWERVIBE.',
        ]
      : [
          'Accurate smooth player duration line and touch scrub bar fixes.',
          'Like and Repeat controls right on the lock-screen and notification popup.',
          'Seamless verified Google Sign-In flow and sharper animated icon.',
        ];

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={isNy ? 'Zosintha zatsopano za LOWERVIBE' : 'LOWERVIBE App Update'}
    >
      <div className="relative w-full max-w-md rounded-3xl bg-[#0D100D] border border-[#242B24] shadow-[0_28px_80px_rgba(0,0,0,0.75)] p-5 sm:p-6 space-y-5 text-[#F4F7F2] my-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="relative w-14 h-14 rounded-2xl bg-[#111611] border border-[#C6FF3D]/60 p-1 shrink-0 shadow-[0_0_24px_rgba(198,255,61,0.25)]">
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
              <div className="flex items-center gap-1.5 text-[11px] font-mono text-[#C6FF3D] font-bold">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>{isNy ? 'Zosintha Zatsopano' : 'Update Ready'}</span>
              </div>
              <h2 className="text-lg font-extrabold font-heading leading-tight text-white truncate">
                LOWERVIBE v{remoteInfo.versionName || '2.3.1'}
              </h2>
              <p className="text-xs text-[#9EA89E] font-mono mt-0.5">
                v{installedVersionName} → v{remoteInfo.versionName || '2.3.1'} · {sizeMb}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDismiss}
            aria-label={isNy ? 'Tsekani' : 'Close'}
            className="min-w-[44px] min-h-[44px] rounded-xl text-[#9EA89E] hover:text-white hover:bg-white/5 flex items-center justify-center transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Highlights list */}
        <div className="rounded-2xl bg-[#141814] border border-[#222822] p-4 space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-white">
            <Sparkles className="w-3.5 h-3.5 text-[#C6FF3D] shrink-0" />
            <span>{isNy ? `Zomwe zasintha mu v${remoteInfo.versionName || '2.3.1'}` : "What's new in this update"}</span>
          </div>
          <ul className="space-y-1.5 text-xs text-[#C6D0C6] leading-relaxed">
            {releaseNotes.map((note, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#C6FF3D] shrink-0" />
                <span>{note}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Live Background Download / Verification / Signature Check / Installing Progress */}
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
                (isNy
                  ? 'Pulogalamu yakale pa foni yanu inasainidwa ndi key yakale. Android simalola kuikanso pamwamba pake pokhapokha mutachotsa LOWERVIBE yakaleyo kamodzi. Akaunti yanu ndi playlists zidzakhalabe mu cloud.'
                  : 'Your current phone build was signed with an earlier key, so Android will show "package conflicts with an existing package" if installed on top. Uninstall this old LOWERVIBE once, then open Chrome to install the new signed APK. Your account and playlists remain safely saved in the cloud.')}
            </p>
            <ol className="list-decimal pl-4 space-y-1 text-[11px] text-[#D7D2BA]">
              <li>{isNy ? 'Tsegulani https://lowervibemusic.web.app/download mu Chrome.' : 'Open https://lowervibemusic.web.app/download in Chrome.'}</li>
              <li>{isNy ? 'Chotsani (Uninstall) LOWERVIBE yakaleyo pa foni yanu.' : 'Uninstall the older LOWERVIBE app icon once from your phone.'}</li>
              <li>{isNy ? 'Tsitsani ndi kuika LOWERVIBE-v2.apk yatsopanoyo.' : 'Download and install the new LOWERVIBE-v2.apk cleanly.'}</li>
            </ol>
            <a
              href="https://lowervibemusic.web.app/download"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-400 text-[#0A0B0A] text-[11px] font-extrabold hover:brightness-95 transition"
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
                  ) : progressState.stage === 'installing' || progressState.stage === 'permission_needed' ? (
                    <CheckCircle2 className="w-4 h-4 text-[#C6FF3D] shrink-0" />
                  ) : (
                    <Loader2 className="w-4 h-4 text-[#C6FF3D] animate-spin shrink-0" />
                  )}
                  <span className="truncate">
                    {progressState.message ||
                      (progressState.stage === 'downloading'
                        ? 'Downloading update in background...'
                        : progressState.stage === 'verifying'
                        ? 'Verifying signature...'
                        : progressState.stage === 'installing'
                        ? 'Closing app to install update...'
                        : 'Ready')}
                  </span>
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
                    className="h-full bg-gradient-to-r from-[#C6FF3D] to-[#9be312] rounded-full transition-[width] duration-200"
                    style={{ width: `${Math.max(4, Math.min(100, progressState.percent))}%` }}
                  />
                </div>
              )}
            </div>
          )
        )}

        <p className="text-[11px] text-[#9EA89E] leading-relaxed">
          {isNy
            ? 'Dinani kamodzi batani la "Ikani Tsopano". Zosintha zidzatsitsidwa mwachinsinsi, ndipo pulogalamu idzatseka ndi kudzatsegulanso yokha ikangotha.'
            : 'Tap "Install Update" once. It downloads cleanly in the background, then LOWERVIBE closes for installation and reopens automatically with the new version.'}
        </p>

        <div className="flex items-center gap-2.5 pt-1">
          {progressState.stage === 'downloading' || progressState.stage === 'verifying' ? (
            <>
              <button
                type="button"
                onClick={() => {
                  cancelNativeInAppApkUpdate();
                  setProgressState({ stage: 'idle', percent: 0, message: '' });
                }}
                className="flex-1 min-h-[48px] px-4 rounded-2xl bg-[#161B16] border border-[#2A312A] text-xs font-semibold text-[#C6D0C6] hover:text-white transition cursor-pointer"
              >
                {isNy ? 'Lekanitsani' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleDismiss}
                className="flex-[1.5] min-h-[48px] px-4 rounded-2xl bg-[#C6FF3D] text-[#0A0B0A] text-xs font-extrabold flex items-center justify-center gap-2 hover:brightness-95 transition cursor-pointer"
              >
                <span>{isNy ? 'Pitiliza Kuseri' : 'Continue in Background'}</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleDismiss}
                className="flex-1 min-h-[48px] px-4 rounded-2xl bg-[#161B16] border border-[#2A312A] text-xs font-semibold text-[#C6D0C6] hover:text-white transition cursor-pointer"
              >
                {isNy ? 'Pambuyo' : 'Later'}
              </button>
              <button
                type="button"
                disabled={progressState.stage === 'installing'}
                onClick={handleOneTapInstall}
                className="flex-[1.6] min-h-[48px] px-5 rounded-2xl bg-[#C6FF3D] text-[#0A0B0A] text-xs font-extrabold flex items-center justify-center gap-2 hover:brightness-95 active:scale-[0.98] transition cursor-pointer shadow-[0_8px_28px_rgba(198,255,61,0.3)] disabled:opacity-70"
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
                          : 'Retry Update'
                        : isNy
                        ? 'Ikani Tsopano'
                        : 'Install Update'}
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
