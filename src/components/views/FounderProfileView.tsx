import {
  ArrowLeft,
  ArrowUpRight,
  Award,
  Camera,
  Check,
  CheckCircle2,
  Cpu,
  Image as ImageIcon,
  Layers,
  Loader2,
  Mail,
  MapPin,
  Pencil,
  Send,
  Share2,
  ShieldCheck,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { LEGAL_CONFIG } from '../../config/legalConfig';
import { useAudio } from '../../context/AudioContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useRouter } from '../../context/RouterContext';
import { useToast } from '../../context/ToastContext';
import { isVerifiedAdminGoogleSession, PRIMARY_ADMIN_EMAIL } from '../../services/authService';
import {
  db,
  formatFirebaseError,
  isFirestoreQuotaCooldownActive,
  isQuotaExceededError,
  markFirestoreQuotaExceeded,
} from '../../services/firebase';
import { uploadCompressedAvatar, uploadCompressedCoverBanner } from '../../services/uploadService';
import {
  BookingServiceType,
  FounderBooking,
  FounderProfile,
  FounderSocialLinks,
} from '../../types';
import { formatTotalDuration, sumTracksDurationSeconds } from '../../utils/formatters';
import { applyFounderSeoMeta, resetDefaultSeoMeta } from '../../utils/seoMeta';
import { getTrustedShareOrigin } from '../../utils/shareLinks';
import { FOUNDER_SOCIAL_FIELDS, sanitizeFounderSocialLinks } from '../../utils/socialLinks';
import { SocialBrandIcon } from '../common/SocialBrandIcons';
import { SafeImage } from '../SafeImage';

type StudioTab = 'about' | 'work' | 'book';

const DEFAULT_FOUNDER_PROFILE: FounderProfile = {
  id: 'founderProfile',
  fullName: 'John Innocent George',
  alias: 'brownjnr',
  dateOfBirth: '2008-02-08',
  hometown: 'Nsanje Boma, TA Ngabu, Malawi',
  secondarySchool: 'Chekerere Community Day Secondary School',
  companyName: 'LOWERVIBE Media House',
  roleTitle: 'Founder, Owner & Lead Developer',
  bio: 'Malawian software developer and founder of LOWERVIBE Media House. Building fast, offline-first music streaming and creator tools from Nsanje Boma for independent artists across Africa.',
  personalMission:
    'Engineer dependable, offline-ready digital platforms from Malawi that keep independent artists in full control of their music, audience, and earnings.',
  skills: {
    technical: [
      'React 19',
      'TypeScript',
      'Tailwind CSS',
      'Firebase Auth & Firestore',
      'Node.js & Express',
      'PWA & Service Workers',
      'IndexedDB Offline Sync',
      'Web Audio & LRC Sync',
      'Technical SEO & Schema',
    ],
    professional: [
      'Full-Stack Architecture',
      'Mobile-First UI Craft',
      'Streaming Platform Ops',
      'Creator Rights & Payouts',
      'Release Campaigns',
    ],
  },
  email: LEGAL_CONFIG.supportEmail,
  socials: {},
};

const SERVICE_OPTIONS: Array<{
  value: BookingServiceType;
  labelEn: string;
  labelNy: string;
}> = [
  {
    value: 'web_app_development',
    labelEn: 'Web & App Development',
    labelNy: 'Kupanga Webusaiti ndi App',
  },
  {
    value: 'music_platform_partnership',
    labelEn: 'Music Platform Partnership',
    labelNy: 'Mgwirizano wa LOWERVIBE',
  },
  {
    value: 'artist_promotion_event',
    labelEn: 'Artist Promotion & Events',
    labelNy: 'Kutsatsa Oimba & Zochitika',
  },
  {
    value: 'brand_collaboration',
    labelEn: 'Brand Collaboration',
    labelNy: 'Mgwirizano wa Makampani',
  },
  {
    value: 'other',
    labelEn: 'General Inquiry',
    labelNy: 'Mafunso Ena',
  },
];

const WORK_HIGHLIGHTS = [
  {
    index: '01',
    icon: Cpu,
    titleEn: 'Offline-First Streaming',
    titleNy: 'Nyimbo Popanda Intaneti',
    bodyEn:
      'Engineered in React, TypeScript, and Firebase with IndexedDB audio caching so playback runs smoothly even on slow 2G/3G networks.',
    bodyNy:
      'Yopangidwa ndi React, TypeScript, ndi Firebase yokhala ndi kusunga nyimbo mufoni popanda intaneti.',
  },
  {
    index: '02',
    icon: Layers,
    titleEn: 'Live Audio & LRC Lyrics Engine',
    titleNy: 'Audio & Mawu Ogwirizana',
    bodyEn:
      'Frame-synced lyrics, gapless queue control, background Android notification playback, and persistent session restore.',
    bodyNy:
      'Mawu a nyimbo ogwirizana ndi nthawi, mndandanda wabwino, ndi kusewera kumbuyo pa foni.',
  },
  {
    index: '03',
    icon: Award,
    titleEn: 'Transparent Artist Ownership',
    titleNy: 'Ufulu & Malipiro a Oimba',
    bodyEn:
      '100% master ownership with verified play tracking, assistant admin moderation, and local mobile-money payout flows.',
    bodyNy:
      'Oimba amasunga ufulu wawo 100%, masewera enieni, ndi njira zoyera za malipiro.',
  },
];

const TIMELINE_ITEMS = [
  {
    year: '2008',
    labelEn: 'Born in Nsanje Boma, TA Ngabu, Malawi',
    labelNy: 'Kubadwa ku Nsanje Boma, TA Ngabu, Malawi',
  },
  {
    year: 'CDSS',
    labelEn: 'Chekerere Community Day Secondary School — self-taught web engineering',
    labelNy: 'Chekerere CDSS — kuphunzira ukadaulo wa mapulogalamu',
  },
  {
    year: '2025–26',
    labelEn: 'Founded LOWERVIBE Media House & shipped Android V.2 APK',
    labelNy: 'Kuyambitsa LOWERVIBE Media House ndi Android V.2 APK',
  },
];

function sanitizeSkillList(input: unknown, fallback: string[]): string[] {
  if (!Array.isArray(input)) return fallback;
  const cleaned = input
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter((item) => item.length >= 2 && item.length <= 48);
  return cleaned.length > 0 ? Array.from(new Set(cleaned)).slice(0, 20) : fallback;
}

function parseSkillsInput(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 2 && s.length <= 48)
    )
  ).slice(0, 20);
}

function computeCurrentAge(isoDob: string): number {
  const parts = isoDob.split('-').map((n) => Number.parseInt(n, 10));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return 18;
  const [year, month, day] = parts;
  const now = new Date();
  let age = now.getFullYear() - year;
  const monthDiff = now.getMonth() + 1 - month;
  if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < day)) {
    age -= 1;
  }
  return Math.max(18, age);
}

export const FounderProfileView: React.FC = () => {
  const { language, t } = useLanguage();
  const { goBack, navigate } = useRouter();
  const { currentUser, signInAdminWithGoogle } = useAuth();
  const { tracks, albums, artists } = useAudio();
  const { showToast } = useToast();
  const isNy = language === 'ny';

  const [activeTab, setActiveTab] = useState<StudioTab>('about');
  const [founderData, setFounderData] = useState<FounderProfile>(DEFAULT_FOUNDER_PROFILE);
  const [isAdminOwner, setIsAdminOwner] = useState<boolean>(false);
  const [localPhotoPreview, setLocalPhotoPreview] = useState<string>('');
  const [localBannerPreview, setLocalBannerPreview] = useState<string>('');
  const [uploadPercent, setUploadPercent] = useState<number>(0);
  const [bannerUploadPercent, setBannerUploadPercent] = useState<number>(0);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState<boolean>(false);
  const [isUploadingBanner, setIsUploadingBanner] = useState<boolean>(false);
  const [isEditingBio, setIsEditingBio] = useState<boolean>(false);
  const [bioDraft, setBioDraft] = useState<string>(DEFAULT_FOUNDER_PROFILE.bio);
  const [missionDraft, setMissionDraft] = useState<string>(
    DEFAULT_FOUNDER_PROFILE.personalMission || ''
  );
  const [isSavingBio, setIsSavingBio] = useState<boolean>(false);
  const [isEditingSocials, setIsEditingSocials] = useState<boolean>(false);
  const [socialsDraft, setSocialsDraft] = useState<FounderSocialLinks>({});
  const [isSavingSocials, setIsSavingSocials] = useState<boolean>(false);
  const [isEditingSkills, setIsEditingSkills] = useState<boolean>(false);
  const [technicalSkillsDraft, setTechnicalSkillsDraft] = useState<string>(
    (DEFAULT_FOUNDER_PROFILE.skills?.technical || []).join(', ')
  );
  const [professionalSkillsDraft, setProfessionalSkillsDraft] = useState<string>(
    (DEFAULT_FOUNDER_PROFILE.skills?.professional || []).join(', ')
  );
  const [isSavingSkills, setIsSavingSkills] = useState<boolean>(false);
  const [copiedPageUrl, setCopiedPageUrl] = useState<boolean>(false);

  // Booking form state
  const [serviceType, setServiceType] = useState<BookingServiceType>('web_app_development');
  const [clientName, setClientName] = useState<string>(() => currentUser?.name || '');
  const [contact, setContact] = useState<string>(() => currentUser?.email || '');
  const [organization, setOrganization] = useState<string>('');
  const [preferredDate, setPreferredDate] = useState<string>('');
  const [budget, setBudget] = useState<string>('');
  const [message, setMessage] = useState<string>('');
  const [formError, setFormError] = useState<string>('');
  const [isSubmittingBooking, setIsSubmittingBooking] = useState<boolean>(false);
  const [submittedBooking, setSubmittedBooking] = useState<FounderBooking | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bannerInputRef = useRef<HTMLInputElement | null>(null);
  const cardRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (isFirestoreQuotaCooldownActive()) return;
    let cancelled = false;
    getDoc(doc(db, 'config', 'founderProfile'))
      .then((snap) => {
        if (cancelled || !snap.exists()) return;
        const remote = snap.data() as Partial<FounderProfile>;
        const mergedSocials = sanitizeFounderSocialLinks(remote.socials);
        const mergedTechnical = sanitizeSkillList(
          remote.skills?.technical,
          DEFAULT_FOUNDER_PROFILE.skills?.technical || []
        );
        const mergedProfessional = sanitizeSkillList(
          remote.skills?.professional,
          DEFAULT_FOUNDER_PROFILE.skills?.professional || []
        );
        setFounderData({
          ...DEFAULT_FOUNDER_PROFILE,
          ...remote,
          id: 'founderProfile',
          fullName: 'John Innocent George',
          alias: 'brownjnr',
          dateOfBirth: '2008-02-08',
          hometown: 'Nsanje Boma, TA Ngabu, Malawi',
          secondarySchool: 'Chekerere Community Day Secondary School',
          companyName: 'LOWERVIBE Media House',
          email: LEGAL_CONFIG.supportEmail,
          skills: { technical: mergedTechnical, professional: mergedProfessional },
          socials: mergedSocials,
        });
        setSocialsDraft(mergedSocials);
        setTechnicalSkillsDraft(mergedTechnical.join(', '));
        setProfessionalSkillsDraft(mergedProfessional.join(', '));
        if (typeof remote.bio === 'string' && remote.bio.trim()) setBioDraft(remote.bio);
        if (typeof remote.personalMission === 'string' && remote.personalMission.trim()) {
          setMissionDraft(remote.personalMission);
        }
      })
      .catch((err) => {
        if (isQuotaExceededError(err)) {
          markFirestoreQuotaExceeded('founderProfile');
        } else {
          console.warn('[FounderProfileView]', formatFirebaseError(err));
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    applyFounderSeoMeta(founderData);
    return () => {
      resetDefaultSeoMeta();
    };
  }, [founderData]);

  useEffect(() => {
    setIsAdminOwner(isVerifiedAdminGoogleSession());
  }, [currentUser?.id, currentUser?.email]);

  useEffect(() => {
    if (currentUser?.name && !clientName) setClientName(currentUser.name);
    if (currentUser?.email && !contact) setContact(currentUser.email);
  }, [currentUser?.name, currentUser?.email]);

  const publishedTracks = useMemo(
    () =>
      tracks.filter(
        (item) =>
          !item.isDraft &&
          (!item.moderationStatus ||
            item.moderationStatus === 'approved' ||
            item.moderationStatus === 'published')
      ),
    [tracks]
  );

  const totalCatalogDurationLabel = useMemo(
    () => formatTotalDuration(sumTracksDurationSeconds(publishedTracks)),
    [publishedTracks]
  );

  const publishedAlbumsCount = useMemo(
    () => albums.filter((item) => !item.isDraft).length,
    [albums]
  );

  const ageYears = computeCurrentAge(founderData.dateOfBirth);
  const shareUrl = `${getTrustedShareOrigin()}/brownjnr`;
  const displayedPhoto = localPhotoPreview || founderData.photoUrl || '';
  const displayedBanner = localBannerPreview || founderData.bannerUrl || '';
  const isOwnerEmailSignedInOnly =
    Boolean(currentUser?.email?.toLowerCase() === PRIMARY_ADMIN_EMAIL.toLowerCase()) &&
    !isAdminOwner;

  const configuredSocialEntries = useMemo(() => {
    const clean = sanitizeFounderSocialLinks(founderData.socials);
    return FOUNDER_SOCIAL_FIELDS.filter((field) => Boolean(clean[field.key])).map((field) => ({
      ...field,
      url: clean[field.key] as string,
    }));
  }, [founderData.socials]);

  const handlePhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!isVerifiedAdminGoogleSession() || !currentUser?.id) {
      showToast(`Verified Google sign-in (${PRIMARY_ADMIN_EMAIL}) is required.`);
      return;
    }
    setIsUploadingPhoto(true);
    setUploadPercent(10);
    try {
      const uploaded = await uploadCompressedAvatar({
        userId: currentUser.id,
        artistId: 'founder-brownjnr',
        file,
        onPreviewReady: (preview) => setLocalPhotoPreview(preview),
        onProgress: (snap) => setUploadPercent(snap.percent),
      });
      const updated: FounderProfile = {
        ...founderData,
        photoUrl: uploaded.downloadUrl,
        storagePhotoPath: uploaded.storagePath,
        updatedAt: new Date().toISOString(),
      };
      await setDoc(doc(db, 'config', 'founderProfile'), updated, { merge: true });
      setFounderData(updated);
      setLocalPhotoPreview('');
      showToast(t('founder_photo_saved', 'Profile photo updated.'));
    } catch (err) {
      setLocalPhotoPreview('');
      showToast(err instanceof Error ? err.message : 'Could not upload profile photo.');
    } finally {
      setIsUploadingPhoto(false);
      setUploadPercent(0);
    }
  };

  const handleBannerFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!isVerifiedAdminGoogleSession() || !currentUser?.id) {
      showToast(`Verified Google sign-in (${PRIMARY_ADMIN_EMAIL}) is required.`);
      return;
    }
    setIsUploadingBanner(true);
    setBannerUploadPercent(10);
    try {
      const uploaded = await uploadCompressedCoverBanner({
        userId: currentUser.id,
        artistId: 'founder-brownjnr',
        file,
        onPreviewReady: (preview) => setLocalBannerPreview(preview),
        onProgress: (snap) => setBannerUploadPercent(snap.percent),
      });
      const updated: FounderProfile = {
        ...founderData,
        bannerUrl: uploaded.downloadUrl,
        storageBannerPath: uploaded.storagePath,
        updatedAt: new Date().toISOString(),
      };
      await setDoc(doc(db, 'config', 'founderProfile'), updated, { merge: true });
      setFounderData(updated);
      setLocalBannerPreview('');
      showToast('Cover banner updated.');
    } catch (err) {
      setLocalBannerPreview('');
      showToast(err instanceof Error ? err.message : 'Could not upload cover banner.');
    } finally {
      setIsUploadingBanner(false);
      setBannerUploadPercent(0);
    }
  };

  const handleSaveBio = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isVerifiedAdminGoogleSession()) return;
    const cleanBio = bioDraft.trim().slice(0, 1200);
    const cleanMission = missionDraft.trim().slice(0, 800);
    if (cleanBio.length < 20 || cleanMission.length < 20) {
      showToast('Bio and mission must each be at least 20 characters.');
      return;
    }
    setIsSavingBio(true);
    try {
      const payload: FounderProfile = {
        ...founderData,
        bio: cleanBio,
        personalMission: cleanMission,
        updatedAt: new Date().toISOString(),
      };
      await setDoc(doc(db, 'config', 'founderProfile'), payload, { merge: true });
      setFounderData(payload);
      setIsEditingBio(false);
      showToast('Biography updated.');
    } catch (err) {
      showToast(formatFirebaseError(err));
    } finally {
      setIsSavingBio(false);
    }
  };

  const handleSaveSocials = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isVerifiedAdminGoogleSession()) return;
    setIsSavingSocials(true);
    try {
      const sanitized = sanitizeFounderSocialLinks(socialsDraft);
      const payload: FounderProfile = {
        ...founderData,
        socials: sanitized,
        updatedAt: new Date().toISOString(),
      };
      await setDoc(doc(db, 'config', 'founderProfile'), payload, { merge: true });
      setFounderData(payload);
      setSocialsDraft(sanitized);
      setIsEditingSocials(false);
      showToast('Social links saved.');
    } catch (err) {
      showToast(formatFirebaseError(err));
    } finally {
      setIsSavingSocials(false);
    }
  };

  const handleSaveSkills = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isVerifiedAdminGoogleSession()) return;
    const technical = parseSkillsInput(technicalSkillsDraft);
    const professional = parseSkillsInput(professionalSkillsDraft);
    if (technical.length === 0 || professional.length === 0) {
      showToast('Include at least one technical and one professional skill.');
      return;
    }
    setIsSavingSkills(true);
    try {
      const payload: FounderProfile = {
        ...founderData,
        skills: { technical, professional },
        updatedAt: new Date().toISOString(),
      };
      await setDoc(doc(db, 'config', 'founderProfile'), payload, { merge: true });
      setFounderData(payload);
      setIsEditingSkills(false);
      showToast('Skills updated.');
    } catch (err) {
      showToast(formatFirebaseError(err));
    } finally {
      setIsSavingSkills(false);
    }
  };

  const handleCopyOrShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'John Innocent George (brownjnr) — LOWERVIBE',
          text: 'Founder & Lead Developer of LOWERVIBE Media House',
          url: shareUrl,
        });
        return;
      } catch {}
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedPageUrl(true);
      showToast(t('link_copied', 'Link copied'));
      window.setTimeout(() => setCopiedPageUrl(false), 2000);
    } catch {
      showToast(shareUrl);
    }
  };

  const openBookTab = () => {
    setActiveTab('book');
    cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const handleBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const cleanName = clientName.trim().slice(0, 100);
    const cleanContact = contact.trim().slice(0, 120);
    const cleanOrg = organization.trim().slice(0, 120);
    const cleanDate = preferredDate.trim().slice(0, 40);
    const cleanBudget = budget.trim().slice(0, 80);
    const cleanMessage = message.trim().slice(0, 2000);

    if (cleanName.length < 2) {
      setFormError(isNy ? 'Lembani dzina lanu.' : 'Enter your name (at least 2 characters).');
      return;
    }
    if (cleanContact.length < 4) {
      setFormError(isNy ? 'Lembani imelo kapena WhatsApp.' : 'Enter an email or WhatsApp number.');
      return;
    }
    if (cleanMessage.length < 10) {
      setFormError(isNy ? 'Fotokozani mwachidule (malembo 10+).' : 'Add a brief project note (10+ characters).');
      return;
    }

    setIsSubmittingBooking(true);
    try {
      const bookingId = `booking-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const createdAt = new Date().toISOString();
      const payload: Record<string, unknown> = {
        id: bookingId,
        clientName: cleanName,
        contact: cleanContact,
        serviceType,
        message: cleanMessage,
        status: 'new',
        createdAt,
      };
      if (cleanOrg) payload.organization = cleanOrg;
      if (cleanDate) payload.preferredDate = cleanDate;
      if (cleanBudget) payload.budget = cleanBudget;
      if (currentUser?.id) payload.userId = currentUser.id;

      await setDoc(doc(db, 'bookings', bookingId), payload);
      setSubmittedBooking({
        id: bookingId,
        clientName: cleanName,
        contact: cleanContact,
        organization: cleanOrg || undefined,
        serviceType,
        preferredDate: cleanDate || undefined,
        budget: cleanBudget || undefined,
        message: cleanMessage,
        status: 'new',
        userId: currentUser?.id || null,
        createdAt,
      });
      setMessage('');
      setPreferredDate('');
      setBudget('');
      showToast(t('booking_success_title', 'Request received'));
    } catch (err) {
      setFormError(formatFirebaseError(err));
    } finally {
      setIsSubmittingBooking(false);
    }
  };

  const tabs: Array<{ id: StudioTab; label: string }> = [
    { id: 'about', label: isNy ? 'Mbiri & Maluso' : 'About' },
    { id: 'work', label: isNy ? 'Zopangidwa' : 'Work' },
    { id: 'book', label: isNy ? 'Kugwira Ntchito' : 'Inquire' },
  ];

  return (
    <div
      className="-mx-3 -mt-3 sm:-mx-6 sm:-mt-6 px-4 sm:px-8 py-6 sm:py-10 min-h-[calc(100vh-5rem)] rounded-none sm:rounded-[28px] transition-colors"
      style={{
        backgroundColor: '#F5F1E8',
        color: '#181613',
        backgroundImage:
          'radial-gradient(circle at 12% 0%, rgba(200, 75, 36, 0.08), transparent 45%), radial-gradient(circle at 90% 100%, rgba(24, 22, 19, 0.04), transparent 42%)',
      }}
    >
      <div className="max-w-3xl mx-auto space-y-5">
        {/* Compact Top Bar */}
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="flex items-center justify-between gap-3"
        >
          <button
            type="button"
            onClick={goBack}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5E584E] hover:text-[#181613] transition cursor-pointer min-h-[40px]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t('back', 'Back')}</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyOrShare}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full border border-[#DDD6C7] bg-[#FFFDF9] text-xs font-semibold text-[#181613] hover:border-[#181613]/40 transition cursor-pointer min-h-[38px]"
            >
              {copiedPageUrl ? (
                <Check className="w-3.5 h-3.5 text-[#C84B24]" />
              ) : (
                <Share2 className="w-3.5 h-3.5 text-[#5E584E]" />
              )}
              <span>{copiedPageUrl ? (isNy ? 'Yakopedwa' : 'Copied') : isNy ? 'Gawani' : 'Share'}</span>
            </button>

            <button
              type="button"
              onClick={openBookTab}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#181613] text-[#F5F1E8] text-xs font-semibold hover:bg-[#C84B24] transition-colors cursor-pointer min-h-[38px]"
            >
              <span>{isNy ? 'Tumizani uthenga' : 'Book'}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </motion.div>

        {/* Owner Sign-in Hint (only if signed into head email without Google verified session) */}
        {isOwnerEmailSignedInOnly && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-2xl border border-[#C84B24]/30 bg-[#FFF5F1] text-xs text-[#5E584E]">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#C84B24] shrink-0" />
              Verify with Google to edit profile photo or bio.
            </span>
            <button
              type="button"
              onClick={() => signInAdminWithGoogle()}
              className="font-semibold text-[#C84B24] hover:underline cursor-pointer"
            >
              Verify Google
            </button>
          </div>
        )}

        {/* Editorial Hero Card */}
        <motion.section
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="rounded-3xl border border-[#E2DBCC] bg-[#FFFDF9] overflow-hidden shadow-[0_18px_48px_-30px_rgba(24,22,19,0.22)]"
        >
          {/* Optional thin editorial banner strip */}
          <div
            className={`relative w-full overflow-hidden ${displayedBanner ? 'h-28 sm:h-36' : 'h-14'}`}
            style={{
              background: displayedBanner
                ? '#181613'
                : 'linear-gradient(120deg, #181613 0%, #2D261F 55%, #C84B24 140%)',
            }}
          >
            {displayedBanner && (
              <SafeImage
                src={displayedBanner}
                alt="John Innocent George studio banner"
                className="w-full h-full object-cover opacity-90"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/35 to-transparent pointer-events-none" />

            <div className="absolute top-3 left-5 right-4 flex items-center justify-between">
              <span
                className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#F5F1E8]/85"
                style={{ fontFamily: "'JetBrains Mono', monospace" }}
              >
                LOWERVIBE · Builder Dossier
              </span>

              {isAdminOwner && (
                <>
                  <input
                    ref={bannerInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleBannerFileChange}
                  />
                  <button
                    type="button"
                    onClick={() => bannerInputRef.current?.click()}
                    disabled={isUploadingBanner}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/55 hover:bg-black/75 text-[10px] font-medium text-white backdrop-blur cursor-pointer"
                  >
                    {isUploadingBanner ? (
                      <>
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>{bannerUploadPercent}%</span>
                      </>
                    ) : (
                      <>
                        <ImageIcon className="w-3 h-3" />
                        <span>Banner</span>
                      </>
                    )}
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="px-5 sm:px-7 pb-6 pt-0">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 -mt-9 sm:-mt-10 mb-4">
              <div className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden border-[3px] border-[#FFFDF9] bg-[#181613] shadow-md shrink-0">
                {displayedPhoto ? (
                  <SafeImage
                    src={displayedPhoto}
                    alt={founderData.fullName}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div
                    className="w-full h-full flex items-center justify-center text-2xl font-bold text-[#F5F1E8]"
                    style={{ fontFamily: "'Playfair Display', Georgia, serif" }}
                  >
                    JG
                  </div>
                )}

                {isAdminOwner && (
                  <>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handlePhotoFileChange}
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isUploadingPhoto}
                      aria-label="Upload profile photo"
                      className="absolute bottom-1 right-1 w-7 h-7 rounded-lg bg-[#181613]/80 hover:bg-[#C84B24] text-white flex items-center justify-center transition cursor-pointer"
                    >
                      {isUploadingPhoto ? (
                        <span className="text-[9px] font-mono">{uploadPercent}</span>
                      ) : (
                        <Camera className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#5E584E]">
                <span style={{ fontFamily: "'JetBrains Mono', monospace" }}>
                  <strong className="text-[#181613] font-semibold tabular-nums">
                    {totalCatalogDurationLabel}
                  </strong>{' '}
                  {isNy ? 'nyimbo' : 'audio'}
                </span>
                <span className="text-[#CFC6B4]">·</span>
                <span style={{ fontFamily: "'JetBrains Mono', monospace" }}>
                  <strong className="text-[#181613] font-semibold tabular-nums">
                    {publishedAlbumsCount}
                  </strong>{' '}
                  {isNy ? 'alubamu' : 'releases'}
                </span>
                <span className="text-[#CFC6B4]">·</span>
                <span style={{ fontFamily: "'JetBrains Mono', monospace" }}>
                  <strong className="text-[#181613] font-semibold tabular-nums">
                    {artists.length}
                  </strong>{' '}
                  {isNy ? 'oimba' : 'artists'}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h1
                  className="text-2xl sm:text-4xl font-bold tracking-tight text-[#181613] leading-tight"
                  style={{ fontFamily: "'Playfair Display', Georgia, serif" }}
                >
                  {founderData.fullName}
                </h1>
                <span
                  className="text-xs font-semibold text-[#C84B24]"
                  style={{ fontFamily: "'JetBrains Mono', monospace" }}
                >
                  @{founderData.alias}
                </span>
              </div>

              <p className="text-xs sm:text-sm text-[#5E584E] flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-medium text-[#181613]">
                  {isNy ? 'Woyambitsa & Wopanga LOWERVIBE' : 'Founder & Lead Developer'}
                </span>
                <span className="text-[#CFC6B4]">·</span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-[#C84B24]" />
                  Nsanje Boma, Malawi
                </span>
                <span className="text-[#CFC6B4]">·</span>
                <span>{ageYears} yrs</span>
              </p>

              {/* Bio (editable by Head Admin) */}
              {isEditingBio && isAdminOwner ? (
                <form onSubmit={handleSaveBio} className="space-y-2.5 pt-2">
                  <textarea
                    rows={3}
                    value={bioDraft}
                    onChange={(e) => setBioDraft(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDD6C7] bg-[#FBF9F4] text-xs text-[#181613] focus:outline-none focus:border-[#C84B24]"
                    placeholder="Biography"
                  />
                  <textarea
                    rows={2}
                    value={missionDraft}
                    onChange={(e) => setMissionDraft(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#DDD6C7] bg-[#FBF9F4] text-xs text-[#181613] focus:outline-none focus:border-[#C84B24]"
                    placeholder="Personal mission"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={isSavingBio}
                      className="px-4 py-1.5 rounded-full bg-[#181613] text-[#F5F1E8] text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {isSavingBio ? 'Saving...' : 'Save'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsEditingBio(false)}
                      className="px-3 py-1.5 text-xs text-[#5E584E] hover:text-[#181613] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <div className="pt-1 space-y-2">
                  <p className="text-sm text-[#3F3A32] leading-relaxed max-w-2xl">
                    {founderData.bio}
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <a
                      href={`mailto:${LEGAL_CONFIG.supportEmail}`}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#C84B24] hover:underline"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>{LEGAL_CONFIG.supportEmail}</span>
                    </a>

                    {configuredSocialEntries.map((item) => (
                      <a
                        key={item.key}
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#5E584E] hover:text-[#181613] transition"
                        title={item.label}
                      >
                        <SocialBrandIcon platform={item.key} className="w-3.5 h-3.5" />
                        <span>{item.label}</span>
                      </a>
                    ))}

                    {isAdminOwner && (
                      <div className="ml-auto flex items-center gap-2 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setIsEditingBio(true)}
                          className="inline-flex items-center gap-1 text-[#5E584E] hover:text-[#C84B24] cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          Edit bio
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsEditingSocials((prev) => !prev)}
                          className="inline-flex items-center gap-1 text-[#5E584E] hover:text-[#C84B24] cursor-pointer"
                        >
                          Links
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Social Links Editor (Head Admin only) */}
              <AnimatePresence>
                {isEditingSocials && isAdminOwner && (
                  <motion.form
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    onSubmit={handleSaveSocials}
                    className="overflow-hidden pt-3 border-t border-[#E8E1D3] space-y-2.5"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {FOUNDER_SOCIAL_FIELDS.map((field) => (
                        <input
                          key={field.key}
                          type="url"
                          value={socialsDraft[field.key] || ''}
                          onChange={(e) =>
                            setSocialsDraft((prev) => ({ ...prev, [field.key]: e.target.value }))
                          }
                          placeholder={`${field.label} URL`}
                          className="px-3 py-1.5 rounded-lg border border-[#DDD6C7] bg-[#FBF9F4] text-xs text-[#181613] focus:outline-none focus:border-[#C84B24]"
                        />
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={isSavingSocials}
                        className="px-4 py-1.5 rounded-full bg-[#181613] text-[#F5F1E8] text-xs font-semibold cursor-pointer"
                      >
                        {isSavingSocials ? 'Saving...' : 'Save links'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsEditingSocials(false)}
                        className="text-xs text-[#5E584E] hover:text-[#181613] cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </motion.form>
                )}
              </AnimatePresence>
            </div>
          </div>
        </motion.section>

        {/* Compact Interactive Studio Panel */}
        <motion.section
          ref={cardRef}
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
          className="rounded-3xl border border-[#E2DBCC] bg-[#FFFDF9] p-5 sm:p-7 space-y-5 shadow-[0_14px_40px_-28px_rgba(24,22,19,0.2)]"
        >
          {/* Minimal Underline Tabs with shared layoutId animation */}
          <div className="flex items-center justify-between border-b border-[#E8E1D3]">
            <div className="flex items-center gap-5 sm:gap-7">
              {tabs.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`relative pb-3 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                      isActive ? 'text-[#181613]' : 'text-[#7A7367] hover:text-[#181613]'
                    }`}
                  >
                    {tab.label}
                    {isActive && (
                      <motion.span
                        layoutId="founderStudioTabLine"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute left-0 right-0 -bottom-[1px] h-[2px] bg-[#C84B24]"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => navigate('/download')}
              className="hidden sm:inline-flex items-center gap-1 pb-3 text-[11px] font-medium text-[#5E584E] hover:text-[#C84B24] transition cursor-pointer"
            >
              <span>Download APK</span>
              <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>

          {/* Animated Tab Body */}
          <AnimatePresence mode="wait">
            {activeTab === 'about' && (
              <motion.div
                key="about"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.24 }}
                className="space-y-5"
              >
                {founderData.personalMission && (
                  <blockquote
                    className="text-sm sm:text-base italic text-[#3F3A32] leading-relaxed"
                    style={{ fontFamily: "'Playfair Display', Georgia, serif" }}
                  >
                    “{founderData.personalMission}”
                  </blockquote>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-1">
                  {/* Technical & Craft */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h2
                        className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#7A7367]"
                        style={{ fontFamily: "'JetBrains Mono', monospace" }}
                      >
                        {isNy ? 'Ukadaulo & Maluso' : 'Core Stack'}
                      </h2>
                      {isAdminOwner && !isEditingSkills && (
                        <button
                          type="button"
                          onClick={() => setIsEditingSkills(true)}
                          className="text-[11px] text-[#C84B24] hover:underline cursor-pointer"
                        >
                          Edit
                        </button>
                      )}
                    </div>

                    {isEditingSkills && isAdminOwner ? (
                      <form onSubmit={handleSaveSkills} className="space-y-2">
                        <textarea
                          rows={2}
                          value={technicalSkillsDraft}
                          onChange={(e) => setTechnicalSkillsDraft(e.target.value)}
                          placeholder="Technical skills (comma separated)"
                          className="w-full px-3 py-1.5 rounded-lg border border-[#DDD6C7] bg-[#FBF9F4] text-xs"
                        />
                        <textarea
                          rows={2}
                          value={professionalSkillsDraft}
                          onChange={(e) => setProfessionalSkillsDraft(e.target.value)}
                          placeholder="Professional skills (comma separated)"
                          className="w-full px-3 py-1.5 rounded-lg border border-[#DDD6C7] bg-[#FBF9F4] text-xs"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="submit"
                            disabled={isSavingSkills}
                            className="px-3 py-1 rounded-full bg-[#181613] text-[#F5F1E8] text-xs font-semibold cursor-pointer"
                          >
                            {isSavingSkills ? 'Saving...' : 'Save'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setIsEditingSkills(false)}
                            className="text-xs text-[#5E584E] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="space-y-2 text-xs text-[#3F3A32] leading-relaxed">
                        <p>{(founderData.skills?.technical || []).join(' · ')}</p>
                        <p className="text-[#7A7367]">
                          {(founderData.skills?.professional || []).join(' · ')}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Minimal Journey */}
                  <div className="space-y-2.5">
                    <h2
                      className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#7A7367]"
                      style={{ fontFamily: "'JetBrains Mono', monospace" }}
                    >
                      {isNy ? 'Ulendo' : 'Journey'}
                    </h2>
                    <ul className="space-y-2">
                      {TIMELINE_ITEMS.map((step) => (
                        <li key={step.year} className="flex items-baseline gap-3 text-xs">
                          <span
                            className="shrink-0 w-14 text-[11px] font-semibold text-[#C84B24]"
                            style={{ fontFamily: "'JetBrains Mono', monospace" }}
                          >
                            {step.year}
                          </span>
                          <span className="text-[#3F3A32] leading-snug">
                            {isNy ? step.labelNy : step.labelEn}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </motion.div>
            )}

            {activeTab === 'work' && (
              <motion.div
                key="work"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.24 }}
                className="divide-y divide-[#EDE6D8]"
              >
                {WORK_HIGHLIGHTS.map((item, idx) => {
                  const Icon = item.icon;
                  return (
                    <motion.div
                      key={item.index}
                      initial={{ opacity: 0, x: -6 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: idx * 0.06, duration: 0.28 }}
                      className="py-3.5 first:pt-0 last:pb-0 flex items-start gap-4"
                    >
                      <div className="w-8 h-8 rounded-xl bg-[#F5F1E8] border border-[#E2DBCC] text-[#C84B24] flex items-center justify-center shrink-0 mt-0.5">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-baseline gap-2">
                          <span
                            className="text-[10px] font-semibold text-[#C84B24]"
                            style={{ fontFamily: "'JetBrains Mono', monospace" }}
                          >
                            {item.index}
                          </span>
                          <h3 className="text-sm font-bold text-[#181613]">
                            {isNy ? item.titleNy : item.titleEn}
                          </h3>
                        </div>
                        <p className="text-xs text-[#5E584E] leading-relaxed">
                          {isNy ? item.bodyNy : item.bodyEn}
                        </p>
                      </div>
                    </motion.div>
                  );
                })}
              </motion.div>
            )}

            {activeTab === 'book' && (
              <motion.div
                key="book"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.24 }}
              >
                {submittedBooking ? (
                  <div className="py-4 text-center space-y-3">
                    <CheckCircle2 className="w-8 h-8 text-[#C84B24] mx-auto" />
                    <h3
                      className="text-lg font-bold text-[#181613]"
                      style={{ fontFamily: "'Playfair Display', Georgia, serif" }}
                    >
                      {t('booking_success_title', 'Booking request received')}
                    </h3>
                    <p className="text-xs text-[#5E584E] max-w-md mx-auto">
                      Ref <span className="font-mono text-[#181613]">{submittedBooking.id}</span> ·{' '}
                      {isNy
                        ? 'John Innocent George adzayankha posachedwa.'
                        : 'Expect a reply directly from the studio desk.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => setSubmittedBooking(null)}
                      className="px-4 py-2 rounded-full border border-[#DDD6C7] text-xs font-semibold text-[#181613] hover:border-[#181613] cursor-pointer"
                    >
                      {isNy ? 'Tumizani pempho lina' : 'Send another inquiry'}
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleBookingSubmit} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="space-y-1 block">
                        <span className="text-[11px] font-medium text-[#5E584E]">
                          {isNy ? 'Ntchito' : 'Service'}
                        </span>
                        <select
                          value={serviceType}
                          onChange={(e) => setServiceType(e.target.value as BookingServiceType)}
                          className="w-full px-3 py-2 rounded-xl border border-[#DDD6C7] bg-[#FBF9F4] text-xs text-[#181613] focus:outline-none focus:border-[#C84B24]"
                        >
                          {SERVICE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {isNy ? opt.labelNy : opt.labelEn}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="space-y-1 block">
                        <span className="text-[11px] font-medium text-[#5E584E]">
                          {isNy ? 'Dzina lanu *' : 'Your name *'}
                        </span>
                        <input
                          type="text"
                          value={clientName}
                          onChange={(e) => setClientName(e.target.value)}
                          placeholder="Full name"
                          className="w-full px-3 py-2 rounded-xl border border-[#DDD6C7] bg-[#FBF9F4] text-xs text-[#181613] focus:outline-none focus:border-[#C84B24]"
                        />
                      </label>

                      <label className="space-y-1 block">
                        <span className="text-[11px] font-medium text-[#5E584E]">
                          {isNy ? 'Imelo kapena WhatsApp *' : 'Email or WhatsApp *'}
                        </span>
                        <input
                          type="text"
                          value={contact}
                          onChange={(e) => setContact(e.target.value)}
                          placeholder={LEGAL_CONFIG.supportEmail}
                          className="w-full px-3 py-2 rounded-xl border border-[#DDD6C7] bg-[#FBF9F4] text-xs text-[#181613] focus:outline-none focus:border-[#C84B24]"
                        />
                      </label>

                      <label className="space-y-1 block">
                        <span className="text-[11px] font-medium text-[#5E584E]">
                          {isNy ? 'Bungwe / Studio' : 'Organization (optional)'}
                        </span>
                        <input
                          type="text"
                          value={organization}
                          onChange={(e) => setOrganization(e.target.value)}
                          placeholder="Label, studio, or brand"
                          className="w-full px-3 py-2 rounded-xl border border-[#DDD6C7] bg-[#FBF9F4] text-xs text-[#181613] focus:outline-none focus:border-[#C84B24]"
                        />
                      </label>

                      <label className="space-y-1 block">
                        <span className="text-[11px] font-medium text-[#5E584E]">
                          {isNy ? 'Tsiku' : 'Preferred date (optional)'}
                        </span>
                        <input
                          type="date"
                          value={preferredDate}
                          onChange={(e) => setPreferredDate(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-[#DDD6C7] bg-[#FBF9F4] text-xs text-[#181613] focus:outline-none focus:border-[#C84B24]"
                        />
                      </label>

                      <label className="space-y-1 block">
                        <span className="text-[11px] font-medium text-[#5E584E]">
                          {isNy ? 'Bajeti' : 'Budget (optional)'}
                        </span>
                        <input
                          type="text"
                          value={budget}
                          onChange={(e) => setBudget(e.target.value)}
                          placeholder="MWK / USD estimate"
                          className="w-full px-3 py-2 rounded-xl border border-[#DDD6C7] bg-[#FBF9F4] text-xs text-[#181613] focus:outline-none focus:border-[#C84B24]"
                        />
                      </label>
                    </div>

                    <label className="space-y-1 block">
                      <span className="text-[11px] font-medium text-[#5E584E]">
                        {isNy ? 'Zambiri za ntchito *' : 'Project details *'}
                      </span>
                      <textarea
                        rows={3}
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        placeholder={
                          isNy
                            ? 'Fotokozani zomwe mukufuna...'
                            : 'Share your goals, timeline, or collaboration idea...'
                        }
                        className="w-full px-3 py-2 rounded-xl border border-[#DDD6C7] bg-[#FBF9F4] text-xs text-[#181613] focus:outline-none focus:border-[#C84B24]"
                      />
                    </label>

                    {formError && <p className="text-xs text-[#C84B24] font-medium">{formError}</p>}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] text-[#7A7367]">
                        Desk: {LEGAL_CONFIG.supportEmail}
                      </span>
                      <button
                        type="submit"
                        disabled={isSubmittingBooking}
                        className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-[#181613] hover:bg-[#C84B24] text-[#F5F1E8] text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
                      >
                        {isSubmittingBooking ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {isSubmittingBooking
                            ? t('booking_submitting', 'Sending...')
                            : t('booking_submit_btn', 'Send inquiry')}
                        </span>
                      </button>
                    </div>
                  </form>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </motion.section>

        {/* Quiet Editorial Footer */}
        <div
          className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-[#7A7367]"
          style={{ fontFamily: "'JetBrains Mono', monospace" }}
        >
          <span>© LOWERVIBE Media House · Malawi</span>
          <span>Official Desk: {LEGAL_CONFIG.supportEmail}</span>
        </div>
      </div>
    </div>
  );
};
