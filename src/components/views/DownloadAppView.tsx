import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CheckCircle2,
  Download,
  HardDrive,
  Mail,
  Music2,
  Repeat,
  Share2,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import React, { useState } from 'react';
import { LEGAL_CONFIG } from '../../config/legalConfig';
import { useLanguage } from '../../context/LanguageContext';
import { useRouter } from '../../context/RouterContext';
import { useToast } from '../../context/ToastContext';
import { recordPlatformEvent } from '../../services/engagementTrackingService';
import { CURRENT_WEB_RELEASE_VERSION_NAME } from '../../utils/apkUpdateState';
import { getAppDownloadShareUrl } from '../../utils/shareLinks';

interface FaqItem {
  question: string;
  questionNy: string;
  answer: string;
  answerNy: string;
}

const DOWNLOAD_FAQS: FaqItem[] = [
  {
    question: 'Is the LOWERVIBE V.2 Android APK free and official?',
    questionNy: 'Kodi LOWERVIBE V.2 Android APK ndi yaulere komanso yovomerezeka?',
    answer:
      'Yes. LOWERVIBE V.2 is free to download directly from lowervibemusic.web.app and published by LOWERVIBE Media House in Nsanje, Malawi.',
    answerNy:
      'Inde. LOWERVIBE V.2 ndi yaulere ndipo imachokera pa lowervibemusic.web.app yopangidwa ndi LOWERVIBE Media House ku Nsanje, Malawi.',
  },
  {
    question: 'Can I listen to music offline without mobile data?',
    questionNy: 'Kodi ndingamvere nyimbo popanda ma bando (offline)?',
    answer:
      'Yes. Save catalog songs inside the app or scan audio files stored on your phone in the dedicated Offline Playing section so they stay separate from the online feed.',
    answerNy:
      'Inde. Mutha kusunga nyimbo za pa platform kapena nyimbo za pafoni yanu mu Offline Playing kuti muzimvera popanda intaneti.',
  },
  {
    question: 'What should I do if Android shows a package conflict error?',
    questionNy: 'Ndingatani ngati Android ionetsa "package conflicts with an existing package"?',
    answer:
      'Uninstall your older test LOWERVIBE icon once before installing LOWERVIBE-v2.apk. Your account, liked songs, and playlists stay safely stored in the cloud.',
    answerNy:
      'Chotsani LOWERVIBE yakale kamodzi yokha musanaike yatsopanoyi. Akaunti yanu ndi playlists sizitayika.',
  },
  {
    question: 'How do updates work once the app is installed?',
    questionNy: 'Zosintha (updates) zimagwira bwanji ntchito app ikayikidwa?',
    answer:
      'When a new version releases, Chrome shows an Update App button at the top instead of Download, and the app lets you preview new features before installing.',
    answerNy:
      'Update ikatuluka, Chrome imakuonetsani Update App m’malo mwa Download, ndipo mkati mwa app mutha kuyesa zatsopano musanaike.',
  },
];

export const DownloadAppView: React.FC = () => {
  const { language, t } = useLanguage();
  const { navigate } = useRouter();
  const { showToast } = useToast();
  const isNy = language === 'ny';
  const [openFaq, setOpenFaq] = useState<number>(0);

  const handleShare = async () => {
    const shareUrl = getAppDownloadShareUrl();
    let shared = false;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'LOWERVIBE V.2 — Android APK',
          text: 'Download the official LOWERVIBE V.2 Android music app:',
          url: shareUrl,
        });
        shared = true;
        void recordPlatformEvent({
          type: 'share',
          channel: 'native_share',
          targetType: 'app',
          targetId: 'lowervibe-v2-apk',
          targetTitle: 'LOWERVIBE V.2 Official Link',
          url: shareUrl,
        });
      } catch {}
    }
    if (!shared) {
      try {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(shareUrl);
          void recordPlatformEvent({
            type: 'share',
            channel: 'copy_link',
            targetType: 'app',
            targetId: 'lowervibe-v2-apk',
            targetTitle: 'LOWERVIBE V.2 Official Link',
            url: shareUrl,
          });
          showToast(
            isNy ? 'Ulalo wa LOWERVIBE wakopedwa' : 'Official LOWERVIBE link copied!',
            'success'
          );
          return;
        }
      } catch {}
      showToast(shareUrl, 'info');
    }
  };

  return (
    <article className="max-w-4xl mx-auto py-8 sm:py-12 space-y-10">
      {/* Breadcrumb Navigation */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="hover:text-[var(--text)] transition cursor-pointer"
        >
          LOWERVIBE
        </button>
        <span aria-hidden="true">/</span>
        <span className="text-[var(--text)] font-medium">
          {isNy ? 'Tsitsani App ya Android' : 'Download Android APK'}
        </span>
      </nav>

      {/* Primary Hero Download Card */}
      <header className="rounded-[28px] bg-[var(--surface)] border border-[var(--border-strong)] p-6 sm:p-10 space-y-7 shadow-2xl">
        <div className="flex flex-col sm:flex-row sm:items-center gap-5">
          <img
            src="/icons/pwa-192x192.png"
            alt="LOWERVIBE V.2 Android App Icon"
            width={80}
            height={80}
            className="w-20 h-20 rounded-2xl object-cover border border-[var(--accent)]/60 shadow-[0_0_24px_rgba(198,255,61,0.2)] shrink-0"
          />
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[var(--accent-text)] font-semibold">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>{isNy ? 'Fayilo Yeniyeni ya Android' : 'Official Android Release'}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">v{CURRENT_WEB_RELEASE_VERSION_NAME}</span>
              <span aria-hidden="true">·</span>
              <span>{isNy ? 'Yaulere' : 'Free'}</span>
            </div>
            <h1 className="text-2xl sm:text-4xl font-extrabold font-heading text-[var(--text)] leading-tight text-balance">
              Download LOWERVIBE V.2 Android APK
            </h1>
            <p className="text-sm text-[var(--text-muted)] max-w-2xl leading-relaxed">
              {isNy
                ? 'Stream nyimbo za ku Malawi ndi mu Africa, sungani nyimbo za offline, werengani lyrics pa lock screen, ndipo gwiritsani ntchito Repeat, Play/Pause ndi Next m’chidziwitso cha foni.'
                : 'Stream independent Malawian and African music offline with synchronized lock-screen lyrics, compact Repeat & Play/Pause notification controls, real location detection, and seamless Google Sign-In.'}
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('lowervibe:open-install-prompt'))}
            className="flex-[1.5] min-h-[50px] px-6 rounded-2xl bg-[var(--accent)] text-[var(--accent-contrast)] font-extrabold text-sm flex items-center justify-center gap-2 hover:brightness-95 transition cursor-pointer shadow-lg"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>{isNy ? 'Tsitsani LOWERVIBE-v2.apk' : 'Download LOWERVIBE-v2.apk'}</span>
          </button>

          <button
            type="button"
            onClick={handleShare}
            className="flex-1 min-h-[50px] px-5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border-strong)] text-[var(--text)] font-bold text-xs flex items-center justify-center gap-2 hover:border-[var(--accent)] transition cursor-pointer"
          >
            <Share2 className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
            <span>{t('share', 'Share App Link')}</span>
          </button>
        </div>

        {/* Clean Unboxed Technical Metadata Row */}
        <div className="pt-4 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--text-muted)]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono">
            <span className="inline-flex items-center gap-1.5 text-[var(--text)]">
              <Smartphone className="w-3.5 h-3.5 text-[var(--accent-text)]" />
              app.web.lowervibemusic.app
            </span>
            <span aria-hidden="true">·</span>
            <span>Android 7.0+</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">~1.9 MB</span>
            <span aria-hidden="true">·</span>
            <span>SHA-256 Verified</span>
          </div>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="font-bold text-[var(--accent-text)] hover:underline cursor-pointer inline-flex items-center gap-1"
          >
            <span>{isNy ? 'Pitirizani ku Nyimbo' : 'Browse Web Player'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Core Highlights Grid */}
      <section aria-labelledby="lv-apk-features" className="space-y-4">
        <h2
          id="lv-apk-features"
          className="text-lg sm:text-xl font-extrabold font-heading text-[var(--text)]"
        >
          {isNy ? 'Zomwe Zili Mkati mwa LOWERVIBE V.2' : 'What You Get in LOWERVIBE V.2'}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              icon: HardDrive,
              title: isNy ? 'Nyimbo za Offline' : 'Offline Listening',
              desc: isNy
                ? 'Sungani nyimbo ndi kufufuza zili pafoni mu Offline Playing.'
                : 'Save releases and play local phone audio privately inside Offline Playing.',
            },
            {
              icon: Repeat,
              title: isNy ? 'Lock-Screen Controls' : 'Compact Lock Controls',
              desc: isNy
                ? 'Repeat, Play/Pause, ndi Next pa chidziwitso cha foni.'
                : 'Repeat, Play/Pause, and Next controls right on your notification bar.',
            },
            {
              icon: Bell,
              title: isNy ? 'Zidziwitso Zachangu' : 'Instant Alerts',
              desc: isNy
                ? 'Landirani zidziwitso za nyimbo zatsopano ngakhale muli offline.'
                : 'Receive release and admin alerts fast as soon as you reconnect.',
            },
            {
              icon: Music2,
              title: isNy ? 'Synced Lyrics' : 'Synced Lyrics Stage',
              desc: isNy
                ? 'Werengani mawu a nyimbo pamene ikuyimba mwachidule.'
                : 'Follow line-by-line LRC lyrics synchronized with every beat.',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="p-5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] space-y-2.5"
              >
                <Icon className="w-5 h-5 text-[var(--accent-text)]" />
                <h3 className="text-sm font-bold text-[var(--text)]">{item.title}</h3>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">{item.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Install Steps & Conflict Safety Notice */}
      <section className="grid grid-cols-1 md:grid-cols-5 gap-5">
        <div className="md:col-span-3 p-6 rounded-3xl bg-[var(--surface)] border border-[var(--border)] space-y-4">
          <h2 className="text-base sm:text-lg font-extrabold font-heading text-[var(--text)]">
            {isNy ? 'Momwe Mungayikire pa Android' : 'How to Install on Android'}
          </h2>
          <ol className="space-y-3 text-xs sm:text-sm text-[var(--text-muted)]">
            {[
              isNy
                ? 'Dinani "Download LOWERVIBE-v2.apk" pamwambapa.'
                : 'Tap Download LOWERVIBE-v2.apk above to start the verified download.',
              isNy
                ? 'Tsegulani fayilo yatsitsidwa ndipo lolani "Install from this source" ngati Android ikufunsa.'
                : 'Open the downloaded file and allow installs from Chrome if Android asks once.',
              isNy
                ? 'Lowani ndi Google kapena imelo yanu kuti mulumikize playlists ndi nyimbo zokondedwa.'
                : 'Sign in with Google or email to sync your likes, playlists, and artist tools.',
            ].map((step, idx) => (
              <li key={idx} className="flex items-start gap-3">
                <span className="font-mono text-xs font-bold text-[var(--accent-text)] mt-0.5 tabular-nums">
                  0{idx + 1}.
                </span>
                <span className="leading-relaxed text-[var(--text)]">{step}</span>
              </li>
            ))}
          </ol>
        </div>

        <div className="md:col-span-2 p-6 rounded-3xl bg-amber-500/10 border border-amber-500/30 space-y-3">
          <div className="font-bold text-amber-400 text-xs sm:text-sm flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              {isNy
                ? 'Kuti musapeze vuto la "Package conflicts"'
                : 'Upgrading from an older test APK?'}
            </span>
          </div>
          <p className="text-xs text-[var(--text-muted)] leading-relaxed">
            {isNy
              ? 'Ngati mudayikapo LOWERVIBE yakale kalekale, chotsani yakaleyo kamodzi yokha musanaike yatsopanoyi. Akaunti yanu ndi playlists zidzakhalabe mosatayika.'
              : 'If Android says "App not installed as package conflicts with an existing package", uninstall your older LOWERVIBE icon once before installing LOWERVIBE-v2.apk. Your account and playlists stay safe.'}
          </p>
          <div className="pt-2 border-t border-amber-500/20 flex items-center gap-2 text-xs text-[var(--text)]">
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>
              {isNy ? 'Chithandizo:' : 'Support desk:'}{' '}
              <a
                href={`mailto:${LEGAL_CONFIG.supportEmail}`}
                className="underline font-semibold hover:text-[var(--accent-text)]"
              >
                {LEGAL_CONFIG.supportEmail}
              </a>
            </span>
          </div>
        </div>
      </section>

      {/* SEO FAQ Accordion */}
      <section aria-labelledby="lv-apk-faq" className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2
            id="lv-apk-faq"
            className="text-lg sm:text-xl font-extrabold font-heading text-[var(--text)]"
          >
            {isNy ? 'Mafunso Amene Amakhala Akufunsidwa' : 'Frequently Asked Questions'}
          </h2>
          <a
            href={`mailto:${LEGAL_CONFIG.supportEmail}?subject=LOWERVIBE%20APK%20Support`}
            className="text-xs font-semibold text-[var(--accent-text)] hover:underline inline-flex items-center gap-1.5"
          >
            <Mail className="w-3.5 h-3.5" />
            <span>{LEGAL_CONFIG.supportEmail}</span>
          </a>
        </div>

        <div className="divide-y divide-[var(--border)] rounded-3xl bg-[var(--surface)] border border-[var(--border)] overflow-hidden">
          {DOWNLOAD_FAQS.map((faq, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={faq.question}>
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                  aria-expanded={isOpen}
                  className="w-full px-6 py-4 text-left flex items-center justify-between gap-4 hover:bg-[var(--surface-2)]/60 transition cursor-pointer"
                >
                  <span className="text-xs sm:text-sm font-bold text-[var(--text)]">
                    {isNy ? faq.questionNy : faq.question}
                  </span>
                  <span className="text-xs font-mono text-[var(--accent-text)] shrink-0">
                    {isOpen ? '−' : '+'}
                  </span>
                </button>
                {isOpen && (
                  <div className="px-6 pb-5 text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed">
                    {isNy ? faq.answerNy : faq.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </article>
  );
};
