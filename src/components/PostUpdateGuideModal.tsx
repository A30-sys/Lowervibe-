import {
  ArrowRight,
  Bell,
  CheckCircle2,
  ListMusic,
  Repeat,
  ShieldCheck,
  X,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { useRouter } from '../context/RouterContext';
import {
  CURRENT_WEB_RELEASE_VERSION_CODE,
  CURRENT_WEB_RELEASE_VERSION_NAME,
  markPostUpdateGuideSeen,
} from '../utils/apkUpdateState';
import { triggerHaptic } from '../utils/haptics';

interface GuideStep {
  title: string;
  titleNy: string;
  summary: string;
  summaryNy: string;
  tip: string;
  tipNy: string;
  actionLabel?: string;
  actionLabelNy?: string;
  route?: string;
  Icon: React.ComponentType<{ className?: string }>;
}

const GUIDE_STEPS: GuideStep[] = [
  {
    title: 'Packed Lock-Screen Player',
    titleNy: 'Player ya pa Chidziwitso',
    summary:
      'Your device notification panel now shows Repeat, Play/Pause, and Next right alongside a live synced duration bar.',
    summaryNy:
      'Chidziwitso cha pa foni tsopano chili ndi Repeat, Play/Pause ndi Next pamodzi ndi mzere wa nthawi woyenda bwino.',
    tip: 'Play any song and pull down your notification shade to try Repeat mode instantly.',
    tipNy: 'Imbani nyimbo iliyonse ndikuwona Repeat pa chidziwitso cha foni yanu.',
    Icon: Repeat,
  },
  {
    title: 'Instant Offline-Ready Admin Alerts',
    titleNy: 'Zidziwitso Zamsanga & Popanda Intaneti',
    summary:
      'Admin announcements deliver in under a second while online, and anything sent while offline catches up automatically the moment you reconnect.',
    summaryNy:
      'Zidziwitso zochokera kwa Admin zimafika mwachangu, ndipo zomwe zatumizidwa mulibe intaneti zikubwera nokha mukalumikizanso.',
    tip: 'Keep notification permission enabled inside Android Settings so background alerts appear on time.',
    tipNy: 'Lolani zidziwitso mu Settings ya Android kuti muzilandira nthawi zonse.',
    actionLabel: 'Open Account Notifications',
    actionLabelNy: 'Tsegulani Zidziwitso',
    route: '/account',
    Icon: Bell,
  },
  {
    title: 'Dedicated Offline Playing Library',
    titleNy: 'Malo a Nyimbo za Offline',
    summary:
      'Songs imported directly from your phone storage now stay neatly inside Library → Offline Playing so your main feed stays clean.',
    summaryNy:
      'Nyimbo zomwe mwazitenga kuchokera pa foni yanu tsopano zikukhala mu Library → Offline Playing mokha.',
    tip: 'Scan and play local MP3/M4A files anytime with zero mobile data.',
    tipNy: 'Imbani nyimbo zapafoni panthawi iliyonse popanda ma bando.',
    actionLabel: 'Open Offline Library',
    actionLabelNy: 'Pitani ku Offline Library',
    route: '/library?tab=offline_local',
    Icon: ListMusic,
  },
  {
    title: 'Trusted Sign-In & One-Tap Updates',
    titleNy: 'Kulowa Kotetezeka & Zosintha Zosalala',
    summary:
      'Google Sign-In opens seamlessly via Chrome Custom Tabs and returns directly to the app. Future APK updates download cleanly in the background.',
    summaryNy:
      'Kulowa ndi Google kumatsegula Chrome mosalala ndikubwerera m’pulogalamu. Zosintha zamtsogolo zidzatsitsidwa kuseri.',
    tip: 'You can replay this guide anytime from Account → What’s New Guide.',
    tipNy: 'Mutha kuwonanso malangizowa nthawi iliyonse mu Akaunti.',
    actionLabel: 'Finish & Start Listening',
    actionLabelNy: 'Malizani & Yambani Kumvera',
    Icon: ShieldCheck,
  },
];

export const PostUpdateGuideModal: React.FC = () => {
  const { language } = useLanguage();
  const { navigate } = useRouter();
  const isNy = language === 'ny';

  const [isOpen, setIsOpen] = useState(false);
  const [versionName, setVersionName] = useState(CURRENT_WEB_RELEASE_VERSION_NAME);
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    const onOpen = (e: Event) => {
      const detail = (e as CustomEvent<{ versionName?: string }>).detail;
      if (detail?.versionName) setVersionName(detail.versionName);
      setStepIdx(0);
      setIsOpen(true);
    };
    window.addEventListener('lowervibe:open-post-update-guide', onOpen);
    return () => window.removeEventListener('lowervibe:open-post-update-guide', onOpen);
  }, []);

  if (!isOpen) return null;

  const step = GUIDE_STEPS[stepIdx] || GUIDE_STEPS[0];
  const StepIcon = step.Icon;
  const isLast = stepIdx === GUIDE_STEPS.length - 1;
  const pct = Math.round(((stepIdx + 1) / GUIDE_STEPS.length) * 100);

  const handleClose = () => {
    triggerHaptic('tap');
    markPostUpdateGuideSeen(CURRENT_WEB_RELEASE_VERSION_CODE);
    setIsOpen(false);
  };

  const handleNext = () => {
    triggerHaptic('confirm');
    if (isLast) {
      handleClose();
      return;
    }
    setStepIdx((prev) => prev + 1);
  };

  const handleJump = () => {
    triggerHaptic('confirm');
    markPostUpdateGuideSeen(CURRENT_WEB_RELEASE_VERSION_CODE);
    setIsOpen(false);
    if (step.route) {
      navigate(step.route);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[82] flex items-end sm:items-center justify-center p-0 sm:p-5 bg-black/80 backdrop-blur-md animate-fadeIn"
      role="dialog"
      aria-modal="true"
      aria-label={isNy ? 'Malangizo a Zosintha Zatsopano' : 'What is New Guide'}
    >
      <div className="relative w-full max-w-lg rounded-t-[28px] sm:rounded-[28px] bg-[#0D100D] border border-[#263026] shadow-[0_28px_80px_rgba(0,0,0,0.8)] p-5 sm:p-7 space-y-5 text-[#F4F7F2]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-xs font-semibold text-[#C6FF3D]">
              {isNy
                ? `Malangizo a v${versionName} · Gawo ${stepIdx + 1} / ${GUIDE_STEPS.length}`
                : `Welcome to v${versionName} · Step ${stepIdx + 1} of ${GUIDE_STEPS.length}`}
            </div>
            <h2 className="text-xl font-extrabold font-heading text-white mt-0.5">
              {isNy ? step.titleNy : step.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label={isNy ? 'Tsekani' : 'Close'}
            className="min-w-[44px] min-h-[44px] rounded-xl text-[#9EA89E] hover:text-white hover:bg-white/5 flex items-center justify-center transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
          <div
            className="h-full bg-[#C6FF3D] rounded-full transition-[width] duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>

        <div className="rounded-2xl bg-[#131813] border border-[#222B22] p-5 space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#1A221A] border border-[#C6FF3D]/40 flex items-center justify-center text-[#C6FF3D]">
            <StepIcon className="w-6 h-6" />
          </div>
          <p className="text-sm text-[#E6ECE4] leading-relaxed">
            {isNy ? step.summaryNy : step.summary}
          </p>
          <div className="flex items-start gap-2 text-xs text-[#9EA89E] pt-1 border-t border-[#202820]">
            <CheckCircle2 className="w-4 h-4 text-[#C6FF3D] shrink-0 mt-0.5" />
            <span>{isNy ? step.tipNy : step.tip}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {stepIdx > 0 && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap');
                setStepIdx((prev) => Math.max(0, prev - 1));
              }}
              className="min-h-[46px] px-4 rounded-2xl bg-[#161B16] border border-[#2A312A] text-xs font-semibold text-[#C6D0C6] hover:text-white transition cursor-pointer"
            >
              {isNy ? 'Bwererani' : 'Back'}
            </button>
          )}

          {step.route && (
            <button
              type="button"
              onClick={handleJump}
              className="min-h-[46px] px-4 rounded-2xl bg-[#182018] border border-[#314031] text-xs font-bold text-[#C6FF3D] hover:bg-[#1E281E] transition cursor-pointer"
            >
              {isNy ? step.actionLabelNy : step.actionLabel}
            </button>
          )}

          <button
            type="button"
            onClick={handleNext}
            className="flex-1 min-h-[46px] px-5 rounded-2xl bg-[#C6FF3D] text-[#0A0B0A] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 hover:brightness-95 active:scale-[0.98] transition cursor-pointer"
          >
            <span>
              {isLast
                ? isNy
                  ? 'Yambani Kumvera'
                  : 'Start Listening'
                : isNy
                ? 'Pitilizani'
                : 'Next'}
            </span>
            {!isLast && <ArrowRight className="w-4 h-4 shrink-0" />}
          </button>
        </div>
      </div>
    </div>
  );
};
