import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Lock,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useAudio } from '../../context/AudioContext';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { useToast } from '../../context/ToastContext';
import { recordPlatformEvent } from '../../services/engagementTrackingService';
import { CREATOR_PWA_INSTALLED_KEY, setActivePwaManifest } from '../../utils/pwaManifest';
import { VerifiedArtistBadge } from '../common/VerifiedArtistBadge';

export const CREATOR_ICON_SRC = '/icons/creator-icon.jpg';

export const CreatorInstallModal: React.FC = () => {
  const { currentUser, isAdmin } = useAuth();
  const { artists } = useAudio();
  const { isIOS, install } = usePWAInstall();
  const { showToast } = useToast();

  const [isOpen, setIsOpen] = useState(false);
  const [isInstalling, setIsInstalling] = useState(false);
  const [installedDone, setInstalledDone] = useState(false);
  const [creatorApkUrl, setCreatorApkUrl] = useState<string | null>(null);
  const [creatorManifestChunks, setCreatorManifestChunks] = useState<string[] | null>(null);
  const [creatorApkSizeMb, setCreatorApkSizeMb] = useState<string | null>(null);
  const [creatorPrepPercent, setCreatorPrepPercent] = useState<number>(0);
  const [checkingApk, setCheckingApk] = useState(false);

  const currentArtist = currentUser
    ? artists.find(
        (a) =>
          (currentUser.artistId && a.id === currentUser.artistId) ||
          a.ownerId === currentUser.id ||
          a.ownerUserId === currentUser.id ||
          a.claimedByUserId === currentUser.id
      ) || null
    : null;

  const isVerifiedArtist = Boolean(
    isAdmin || currentArtist?.verified || currentArtist?.isVerified
  );

  useEffect(() => {
    const handleOpen = (ev: Event) => {
      const detail = (ev as CustomEvent<{ target?: string }>).detail;
      if (detail?.target === 'creator') {
        setActivePwaManifest('creator');
        setInstalledDone(false);
        setIsOpen(true);
      }
    };
    window.addEventListener('lowervibe:open-install-prompt', handleOpen as EventListener);
    return () => {
      window.removeEventListener('lowervibe:open-install-prompt', handleOpen as EventListener);
    };
  }, []);

  useEffect(() => {
    if (!isOpen || !isVerifiedArtist) return;
    let cancelled = false;
    const probeCreatorApk = async () => {
      setCheckingApk(true);
      try {
        const res = await fetch('/api/creator-apk/status', { cache: 'no-store' });
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (res.ok && ct.includes('application/json')) {
          const data = (await res.json()) as {
            available?: boolean;
            downloadUrl?: string | null;
            sizeBytes?: number | null;
          };
          if (!cancelled && data.available && data.downloadUrl) {
            setCreatorApkUrl(data.downloadUrl);
            setCreatorManifestChunks(null);
            setCreatorApkSizeMb(
              typeof data.sizeBytes === 'number' && data.sizeBytes > 0
                ? `${(data.sizeBytes / (1024 * 1024)).toFixed(1)} MB`
                : null
            );
            return;
          }
        }
      } catch {}

      try {
        const head = await fetch('/downloads/lowervibe-creator.apk', {
          method: 'HEAD',
          cache: 'no-store',
        });
        const ct = (head.headers.get('content-type') || '').toLowerCase();
        const len = Number(head.headers.get('content-length') || '0');
        if (
          !cancelled &&
          head.ok &&
          !ct.includes('text/html') &&
          !ct.includes('application/json') &&
          (len === 0 || len > 100_000)
        ) {
          setCreatorApkUrl('/downloads/lowervibe-creator.apk');
          setCreatorManifestChunks(null);
          setCreatorApkSizeMb(len > 0 ? `${(len / (1024 * 1024)).toFixed(1)} MB` : null);
          return;
        }
      } catch {}

      try {
        const manifestRes = await fetch('/downloads/lowervibe-creator.manifest.json', {
          cache: 'no-store',
        });
        const mct = (manifestRes.headers.get('content-type') || '').toLowerCase();
        if (!cancelled && manifestRes.ok && mct.includes('application/json')) {
          const manifest = (await manifestRes.json()) as {
            sizeBytes?: number;
            chunks?: string[];
          };
          if (Array.isArray(manifest.chunks) && manifest.chunks.length > 0) {
            setCreatorApkUrl(null);
            setCreatorManifestChunks(manifest.chunks);
            setCreatorApkSizeMb(
              typeof manifest.sizeBytes === 'number' && manifest.sizeBytes > 0
                ? `${(manifest.sizeBytes / (1024 * 1024)).toFixed(1)} MB`
                : null
            );
            return;
          }
        }
      } catch {}

      if (!cancelled) {
        setCreatorApkUrl(null);
        setCreatorManifestChunks(null);
        setCreatorApkSizeMb(null);
      }
    };

    void probeCreatorApk().finally(() => {
      if (!cancelled) setCheckingApk(false);
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, isVerifiedArtist]);

  if (!isOpen) return null;

  const hasCreatorApkPackage = Boolean(creatorApkUrl || creatorManifestChunks?.length);

  const handleDirectCreatorApkDownload = () => {
    if (!isVerifiedArtist || !creatorApkUrl) return;
    void recordPlatformEvent({
      type: 'download',
      channel: 'creator_app',
      targetType: 'app',
      targetId: 'lowervibe-creator-apk',
      targetTitle: 'LOWERVIBE-Creator.apk',
      url: /^https?:\/\//i.test(creatorApkUrl)
        ? creatorApkUrl
        : `${window.location.origin}${creatorApkUrl}`,
    });
    const link = document.createElement('a');
    link.href = creatorApkUrl;
    link.download = 'LOWERVIBE-Creator.apk';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setInstalledDone(true);
    showToast('Downloading standalone LOWERVIBE-Creator.apk...');
  };

  const handleChunkedCreatorApkDownload = async () => {
    if (!isVerifiedArtist || !creatorManifestChunks?.length) return;
    setIsInstalling(true);
    setCreatorPrepPercent(5);
    try {
      const parts: BlobPart[] = [];
      for (let i = 0; i < creatorManifestChunks.length; i += 1) {
        const res = await fetch(creatorManifestChunks[i], { cache: 'no-store' });
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (!res.ok || !ct.includes('application/json')) {
          throw new Error('Creator APK package is currently unavailable. Please try again shortly.');
        }
        const payload = (await res.json()) as { base64?: string };
        if (!payload.base64) {
          throw new Error(`Invalid Creator APK part ${i + 1}`);
        }
        const bin = atob(payload.base64);
        const bytes = new Uint8Array(bin.length);
        for (let j = 0; j < bin.length; j += 1) {
          bytes[j] = bin.charCodeAt(j);
        }
        parts.push(bytes);
        setCreatorPrepPercent(Math.min(96, Math.round(((i + 1) / creatorManifestChunks.length) * 95)));
      }
      const rawBlob = new Blob(parts, { type: 'application/vnd.android.package-archive' });
      const file =
        typeof File === 'function'
          ? new File([rawBlob], 'LOWERVIBE-Creator.apk', {
              type: 'application/vnd.android.package-archive',
            })
          : rawBlob;
      const objUrl = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = objUrl;
      link.download = 'LOWERVIBE-Creator.apk';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objUrl), 60_000);
      setCreatorPrepPercent(100);
      setInstalledDone(true);
      void recordPlatformEvent({
        type: 'download',
        channel: 'creator_app',
        targetType: 'app',
        targetId: 'lowervibe-creator-apk',
        targetTitle: 'LOWERVIBE-Creator.apk',
        url: `${window.location.origin}/downloads/lowervibe-creator.manifest.json`,
      });
      showToast('Downloading standalone LOWERVIBE-Creator.apk...');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not download Creator APK. Please retry.'
      );
    } finally {
      setIsInstalling(false);
    }
  };

  const handleInstallCreator = async () => {
    if (!isVerifiedArtist) return;
    if (creatorApkUrl) {
      handleDirectCreatorApkDownload();
      return;
    }
    if (creatorManifestChunks?.length) {
      await handleChunkedCreatorApkDownload();
      return;
    }
    setIsInstalling(true);
    try {
      setActivePwaManifest('creator');
      const outcome = await install('creator');
      if (outcome === 'accepted') {
        try {
          localStorage.setItem(CREATOR_PWA_INSTALLED_KEY, 'true');
        } catch {}
        setInstalledDone(true);
        void recordPlatformEvent({
          type: 'download',
          channel: 'creator_app',
          targetType: 'app',
          targetId: 'lowervibe-creator-app',
          targetTitle: 'LOWERVIBE Creator App',
          url: `${window.location.origin}/artistcreator?standalone=artist`,
        });
        showToast('LOWERVIBE Creator standalone app installed!');
        return;
      }
      if (outcome === 'dismissed') {
        showToast('Install cancelled. You can install anytime from Studio.');
        return;
      }
      showToast(
        isIOS
          ? 'In Safari, tap Share and then "Add to Home Screen" to install LOWERVIBE Creator.'
          : 'Open Chrome menu (⋮) and tap "Install app" / "Add to Home screen" to install LOWERVIBE Creator.'
      );
    } finally {
      setIsInstalling(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="LOWERVIBE Creator App"
      onClick={() => setIsOpen(false)}
    >
      <div
        className="w-full sm:max-w-md rounded-t-[28px] sm:rounded-[28px] bg-[var(--surface)] border border-[var(--border-strong)] p-6 space-y-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-16 h-16 rounded-[18px] overflow-hidden bg-[#0A0B0A] border border-[var(--border-strong)] shrink-0 shadow-lg">
              <img
                src={CREATOR_ICON_SRC}
                alt="LOWERVIBE Creator"
                draggable={false}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h2 className="text-lg font-extrabold text-[var(--text)] leading-tight">
                  LOWERVIBE Creator
                </h2>
                <VerifiedArtistBadge variant="chip" size="xs" />
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                Official standalone artist APK · Verified artists only
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            aria-label="Close"
            className="w-9 h-9 rounded-full bg-[var(--surface-2)] border border-[var(--border)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isVerifiedArtist ? (
          <>
            <div className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] space-y-2.5 text-xs text-[var(--text-muted)]">
              <div className="flex items-center gap-2 font-bold text-[var(--text)]">
                <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>Verified artist access confirmed</span>
              </div>
              <ul className="space-y-1.5 leading-relaxed">
                <li>• Separate standalone package (app.web.lowervibemusic.creator) — installs side-by-side</li>
                <li>• Dedicated app icon with the official LOWERVIBE logo &amp; gear mark</li>
                <li>• Opens directly into your isolated Artist Studio — never the listener feed</li>
              </ul>
            </div>

            {installedDone ? (
              <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-500 text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  {hasCreatorApkPackage
                    ? 'LOWERVIBE-Creator.apk download started. Tap the file on your phone to install.'
                    : 'LOWERVIBE Creator is installed as a standalone app on your home screen.'}
                </span>
              </div>
            ) : (
              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={isInstalling || checkingApk}
                  onClick={() => void handleInstallCreator()}
                  className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 hover:brightness-95 transition"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>
                    {checkingApk
                      ? 'Checking Creator APK...'
                      : isInstalling
                      ? creatorManifestChunks?.length && creatorPrepPercent > 0
                        ? `Preparing Creator APK (${creatorPrepPercent}%)...`
                        : 'Preparing Creator App...'
                      : hasCreatorApkPackage
                      ? `Download Creator APK${creatorApkSizeMb ? ` (${creatorApkSizeMb})` : ''}`
                      : 'Install Standalone Creator App'}
                  </span>
                </button>

                {!checkingApk && !hasCreatorApkPackage && (
                  <p className="text-[11px] text-amber-500 bg-amber-500/10 border border-amber-500/25 rounded-xl px-3 py-2 leading-relaxed">
                    The signed standalone .apk file has not been uploaded to this server yet. You can install the standalone Creator app right now or publish the compiled Creator APK from Android Studio / CI.
                  </p>
                )}

                <a
                  href="/artistcreator?standalone=artist"
                  onClick={() => setIsOpen(false)}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--accent)] text-[var(--text)] text-xs font-bold flex items-center justify-center gap-2 transition"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                  <span>Open Creator Studio Mode Now</span>
                </a>
              </div>
            )}

            <p className="text-[11px] text-[var(--text-muted)] leading-relaxed flex items-start gap-2">
              <Smartphone className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--accent-text)]" />
              <span>
                {isIOS
                  ? 'On iPhone/iPad, tap Share in Safari and choose "Add to Home Screen".'
                  : hasCreatorApkPackage
                  ? 'Direct APK download from LOWERVIBE — installs side-by-side with the main listener app.'
                  : 'Installs directly as a standalone Android app with the Creator gear icon and isolated Artist Studio shell.'}
              </span>
            </p>
          </>
        ) : (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border-strong)] text-xs text-[var(--text-muted)] space-y-2">
              <div className="flex items-center gap-2 font-bold text-[var(--text)]">
                <Lock className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                <span>Verified Artists Only</span>
              </div>
              <p className="leading-relaxed">
                The downloadable LOWERVIBE Creator app is restricted exclusively to verified artists.
                Complete your verification milestones in Artist Studio Overview to unlock instant access.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] text-xs font-bold cursor-pointer"
            >
              Back to Studio
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
