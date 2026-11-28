import {
  ArrowLeft,
  ArrowRight,
  Award,
  Briefcase,
  Building2,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  Code2,
  Cpu,
  Disc3,
  GraduationCap,
  Layers,
  Loader2,
  Mail,
  MapPin,
  Music2,
  Pencil,
  Send,
  Share2,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { LEGAL_CONFIG } from '../../config/legalConfig';
import { useAudio } from '../../context/AudioContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useRouter } from '../../context/RouterContext';
import { useToast } from '../../context/ToastContext';
import { isVerifiedAdminGoogleSession, PRIMARY_ADMIN_EMAIL } from '../../services/authService';
import { db, formatFirebaseError } from '../../services/firebase';
import { uploadCompressedAvatar } from '../../services/uploadService';
import {
  BookingServiceType,
  FounderBooking,
  FounderProfile,
  FounderSocialLinks,
} from '../../types';
import { applyFounderSeoMeta, resetDefaultSeoMeta } from '../../utils/seoMeta';
import { getTrustedShareOrigin } from '../../utils/shareLinks';
import { FOUNDER_SOCIAL_FIELDS, sanitizeFounderSocialLinks } from '../../utils/socialLinks';
import { LowerVibeLogo } from '../brand/LowerVibeLogo';
import { SocialBrandIcon } from '../common/SocialBrandIcons';
import { SafeImage } from '../SafeImage';

const DEFAULT_FOUNDER_PROFILE: FounderProfile = {
  id: 'founderProfile',
  fullName: 'John Innocent George',
  alias: 'brownjnr',
  dateOfBirth: '2008-02-08',
  hometown: 'Nsanje Boma, TA Ngabu, Malawi',
  secondarySchool: 'Chekerere Community Day Secondary School',
  companyName: 'LOWERVIBE Media House',
  roleTitle: 'Founder, Owner & Lead Developer',
  bio:
    'John Innocent George, widely known as brownjnr, is an 18-year-old Malawian software developer and digital media entrepreneur born on February 8, 2008 in Nsanje Boma, Traditional Authority Ngabu. An alumnus of Chekerere Community Day Secondary School, he founded LOWERVIBE Media House to give independent artists in Malawi and across Africa a fast, transparent, offline-ready music streaming home.',
  personalMission:
    'My personal mission is to engineer fast, offline-ready streaming and digital tools from Nsanje Boma that place independent Malawian and African artists in full, transparent control of their music, listeners, and earnings.',
  skills: {
    technical: [
      'React 19',
      'TypeScript',
      'Tailwind CSS',
      'Vite',
      'Firebase Auth & Firestore',
      'Node.js & Express',
      'Progressive Web Apps (PWA)',
      'IndexedDB Offline Sync',
      'Web Audio & LRC Lyrics Sync',
      'Technical SEO & Schema.org',
    ],
    professional: [
      'Full-Stack Architecture',
      'Mobile-First Product Design',
      'Music Streaming Platform Ops',
      'Artist Rights & Monetization',
      'Independent Release Campaigns',
      'Digital Media Entrepreneurship',
    ],
  },
  email: LEGAL_CONFIG.supportEmail,
  socials: {},
};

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

const SERVICE_OPTIONS: Array<{
  value: BookingServiceType;
  labelEn: string;
  labelNy: string;
  summaryEn: string;
  summaryNy: string;
}> = [
  {
    value: 'web_app_development',
    labelEn: 'Web & App Development',
    labelNy: 'Kupanga Webusaiti ndi App',
    summaryEn: 'Full-stack React, Firebase, Progressive Web Apps, and streaming architecture.',
    summaryNy: 'Mapulogalamu a zamakono a React, Firebase, ndi PWA.',
  },
  {
    value: 'music_platform_partnership',
    labelEn: 'Music Platform Partnership',
    labelNy: 'Mgwirizano wa LOWERVIBE',
    summaryEn: 'Catalog onboarding, distributor collaboration, and regional label partnerships.',
    summaryNy: 'Mgwirizano wa nyimbo ndi ma studio akuluakulu.',
  },
  {
    value: 'artist_promotion_event',
    labelEn: 'Artist Promotion & Events',
    labelNy: 'Kutsatsa Oimba & Zochitika',
    summaryEn: 'Release rollouts, digital campaigns across Malawi & Africa, and live show features.',
    summaryNy: 'Kutsatsa nyimbo zatsopano ndi zochitika za oimba.',
  },
  {
    value: 'brand_collaboration',
    labelEn: 'Brand Collaboration',
    labelNy: 'Mgwirizano wa Makampani',
    summaryEn: 'Sponsorships, creator challenges, and youth digital empowerment initiatives.',
    summaryNy: 'Ntchito zothandiza achinyamata ndi makampani.',
  },
  {
    value: 'other',
    labelEn: 'General Inquiry',
    labelNy: 'Mafunso Ena',
    summaryEn: 'Press interviews, speaking invitations, and general business inquiries.',
    summaryNy: 'Mafunso, zofalitsa, ndi mauthenga ena.',
  },
];

const ENGINEERING_PILLARS = [
  {
    num: '01',
    icon: Cpu,
    titleEn: 'Mobile-First Architecture',
    titleNy: 'Ukadaulo wa pa Foni',
    bodyEn:
      'Engineered in React, TypeScript, and Firebase to stream rapidly even on 2G/3G mobile networks across Malawi and Southern Africa.',
    bodyNy:
      'Yopangidwa ndi React, TypeScript, ndi Firebase kuti nyimbo zizisewera mwachangu ngakhale pa intaneti yochepa ku Malawi ndi mu Africa.',
  },
  {
    num: '02',
    icon: Layers,
    titleEn: 'Offline Sync & LRC Lyrics',
    titleNy: 'Nyimbo Popanda Intaneti & Mawu',
    bodyEn:
      'Local IndexedDB caching, battery-saver playback telemetry, and frame-synchronized time-coded LRC lyrics inside the fullscreen player.',
    bodyNy:
      'Kusunga nyimbo mufoni popanda intaneti, kusunga mphamvu ya batire, komanso mawu a nyimbo ogwirizana ndi nthawi.',
  },
  {
    num: '03',
    icon: Award,
    titleEn: 'Creator Rights & Payouts',
    titleNy: 'Ufulu wa Oimba & Malipiro',
    bodyEn:
      '100% master ownership for independent artists paired with verified real-play counting and transparent Airtel Money / TNM Mpamba payout workflows.',
    bodyNy:
      'Oimba amasunga ufulu wawo 100%, chiwerengero chenicheni cha omvera, ndi malipiro a Airtel Money ndi TNM Mpamba.',
  },
  {
    num: '04',
    icon: GraduationCap,
    titleEn: 'Youth Tech Leadership',
    titleNy: 'Utsogoleri wa Achinyamata',
    bodyEn:
      'Rooted in Nsanje Boma, TA Ngabu and Chekerere Community Day Secondary School — proving world-class software engineering can originate anywhere in Malawi.',
    bodyNy:
      'Kuchokera ku Nsanje Boma, TA Ngabu ndi Chekerere CDSS — kuwonetsa kuti ukadaulo wapamwamba ungachokere kulikonse ku Malawi.',
  },
];

const BOOKING_STEPS = [
  {
    step: '01',
    titleEn: 'Select Service & Share Brief',
    titleNy: 'Sankhani Ntchito & Perekani Zambiri',
    descEn: 'Choose engineering, platform partnership, or artist campaign and send your scope.',
    descNy: 'Sankhani mtundu wa ntchito kapena mgwirizano ndikutumiza zofunikira.',
  },
  {
    step: '02',
    titleEn: 'Direct Scope Review',
    titleNy: 'Kukambirana Mwachindunji',
    descEn: 'John Innocent George (brownjnr) reviews your brief and replies via email or WhatsApp.',
    descNy: 'John Innocent George (brownjnr) amaunika pempho lanu ndikuyankha kudzera pa imelo kapena WhatsApp.',
  },
  {
    step: '03',
    titleEn: 'Build, Launch & Support',
    titleNy: 'Kupanga & Kukhazikitsa',
    descEn: 'Clear milestones, production-grade delivery, and post-launch maintenance.',
    descNy: 'Ntchito ikuyenda mwatsatanetsatane mpaka kutha bwino ndi thandizo lapadera.',
  },
];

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

  const [founderData, setFounderData] = useState<FounderProfile>(DEFAULT_FOUNDER_PROFILE);
  const [isAdminOwner, setIsAdminOwner] = useState<boolean>(false);
  const [localPhotoPreview, setLocalPhotoPreview] = useState<string>('');
  const [uploadPercent, setUploadPercent] = useState<number>(0);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState<boolean>(false);
  const [isEditingBio, setIsEditingBio] = useState<boolean>(false);
  const [bioDraft, setBioDraft] = useState<string>(DEFAULT_FOUNDER_PROFILE.bio);
  const [missionDraft, setMissionDraft] = useState<string>(
    DEFAULT_FOUNDER_PROFILE.personalMission || ''
  );
  const [isSavingBio, setIsSavingBio] = useState<boolean>(false);
  const [isEditingSocials, setIsEditingSocials] = useState<boolean>(false);
  const [socialsDraft, setSocialsDraft] = useState<FounderSocialLinks>({});
  const [isSavingSocials, setIsSavingSocials] = useState<boolean>(false);
  const [skillFilter, setSkillFilter] = useState<'all' | 'technical' | 'professional'>('all');
  const [isEditingSkills, setIsEditingSkills] = useState<boolean>(false);
  const [technicalSkillsDraft, setTechnicalSkillsDraft] = useState<string>(
    (DEFAULT_FOUNDER_PROFILE.skills?.technical || []).join(', ')
  );
  const [professionalSkillsDraft, setProfessionalSkillsDraft] = useState<string>(
    (DEFAULT_FOUNDER_PROFILE.skills?.professional || []).join(', ')
  );
  const [isSavingSkills, setIsSavingSkills] = useState<boolean>(false);
  const [copiedPageUrl, setCopiedPageUrl] = useState<boolean>(false);

  // Booking Form State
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
  const bookingSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'config', 'founderProfile'),
      (snap) => {
        if (snap.exists()) {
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
            skills: {
              technical: mergedTechnical,
              professional: mergedProfessional,
            },
            socials: mergedSocials,
          });
          setSocialsDraft(mergedSocials);
          setTechnicalSkillsDraft(mergedTechnical.join(', '));
          setProfessionalSkillsDraft(mergedProfessional.join(', '));
          if (typeof remote.bio === 'string' && remote.bio.trim()) {
            setBioDraft(remote.bio);
          }
          if (typeof remote.personalMission === 'string' && remote.personalMission.trim()) {
            setMissionDraft(remote.personalMission);
          }
        }
      },
      (err) => {
        console.warn('[FounderProfileView] config/founderProfile read notice:', formatFirebaseError(err));
      }
    );
    return () => unsub();
  }, []);

  // Keep Schema.org Person/Organization JSON-LD & OpenGraph tags synced with live founder profile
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

  const publishedTracksCount = useMemo(
    () =>
      tracks.filter(
        (item) =>
          !item.isDraft &&
          (!item.moderationStatus ||
            item.moderationStatus === 'approved' ||
            item.moderationStatus === 'published')
      ).length,
    [tracks]
  );

  const publishedAlbumsCount = useMemo(
    () => albums.filter((item) => !item.isDraft).length,
    [albums]
  );

  const activeArtistsCount = artists.length;
  const ageYears = computeCurrentAge(founderData.dateOfBirth);
  const shareUrl = `${getTrustedShareOrigin()}/brownjnr`;
  const displayedPhoto = localPhotoPreview || founderData.photoUrl || '';
  const isOwnerEmailSignedInOnly =
    Boolean(currentUser?.email?.toLowerCase() === PRIMARY_ADMIN_EMAIL.toLowerCase()) && !isAdminOwner;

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
      showToast(
        isNy
          ? `Lowani ndi Google (${PRIMARY_ADMIN_EMAIL}) kuti musinthe chithunzi.`
          : `Verified Google sign-in (${PRIMARY_ADMIN_EMAIL}) is required to update the photo.`
      );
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

      const updatedPayload: FounderProfile = {
        ...founderData,
        photoUrl: uploaded.downloadUrl,
        storagePhotoPath: uploaded.storagePath,
        updatedAt: new Date().toISOString(),
      };

      await setDoc(doc(db, 'config', 'founderProfile'), updatedPayload, { merge: true });
      setFounderData(updatedPayload);
      setLocalPhotoPreview('');
      showToast(t('founder_photo_saved', 'Founder profile photo updated.'));
    } catch (err) {
      setLocalPhotoPreview('');
      showToast(err instanceof Error ? err.message : 'Could not upload profile photo.');
    } finally {
      setIsUploadingPhoto(false);
      setUploadPercent(0);
    }
  };

  const handleSaveBio = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isVerifiedAdminGoogleSession()) return;
    const cleanBio = bioDraft.trim().slice(0, 1200);
    const cleanMission = missionDraft.trim().slice(0, 800);
    if (cleanBio.length < 20) {
      showToast(isNy ? 'Lembani mbiri yokwanira.' : 'Bio must be at least 20 characters.');
      return;
    }
    if (cleanMission.length < 20) {
      showToast(
        isNy
          ? 'Lembani cholinga chanu chokwanira (osachepera malembo 20).'
          : 'Personal mission must be at least 20 characters.'
      );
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
      showToast(isNy ? 'Mbiri ndi cholinga zasungidwa.' : 'Founder biography & mission updated.');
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
      showToast(
        isNy ? 'Maulalo a social media asungidwa.' : 'Founder social profile links saved.'
      );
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
      showToast(
        isNy
          ? 'Lembani maluso osachepera limodzi m\'gulu lililonse.'
          : 'Please include at least one technical and one professional skill.'
      );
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
      setTechnicalSkillsDraft(technical.join(', '));
      setProfessionalSkillsDraft(professional.join(', '));
      setIsEditingSkills(false);
      showToast(isNy ? 'Maluso anu asungidwa.' : 'Skills & expertise updated.');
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
          text: 'Founder, Owner & Developer of LOWERVIBE Media House',
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to clipboard copy
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedPageUrl(true);
      showToast(t('link_copied', 'Link copied!'));
      window.setTimeout(() => setCopiedPageUrl(false), 2200);
    } catch {
      showToast(shareUrl);
    }
  };

  const scrollToBooking = (presetService?: BookingServiceType) => {
    if (presetService) setServiceType(presetService);
    bookingSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
      setFormError(
        isNy ? 'Chonde lembani dzina lanu lonse.' : 'Please enter your name (at least 2 characters).'
      );
      return;
    }
    if (cleanContact.length < 4) {
      setFormError(
        isNy
          ? 'Chonde lembani imelo kapena nambala yanu ya WhatsApp.'
          : 'Please enter a valid email address or phone/WhatsApp number.'
      );
      return;
    }
    if (cleanMessage.length < 10) {
      setFormError(
        isNy
          ? 'Fotokozani mwachidule za ntchito kapena mgwirizano (osachepera malembo 10).'
          : 'Please share brief project or event details (at least 10 characters).'
      );
      return;
    }

    setIsSubmittingBooking(true);
    try {
      const bookingId = `booking-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const createdAt = new Date().toISOString();

      const firestorePayload: Record<string, unknown> = {
        id: bookingId,
        clientName: cleanName,
        contact: cleanContact,
        serviceType,
        message: cleanMessage,
        status: 'new',
        createdAt,
      };
      if (cleanOrg) firestorePayload.organization = cleanOrg;
      if (cleanDate) firestorePayload.preferredDate = cleanDate;
      if (cleanBudget) firestorePayload.budget = cleanBudget;
      if (currentUser?.id) firestorePayload.userId = currentUser.id;

      await setDoc(doc(db, 'bookings', bookingId), firestorePayload);

      const savedRecord: FounderBooking = {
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
      };

      setSubmittedBooking(savedRecord);
      setMessage('');
      setPreferredDate('');
      setBudget('');
      showToast(t('booking_success_title', 'Booking request received'));
    } catch (err) {
      setFormError(formatFirebaseError(err));
    } finally {
      setIsSubmittingBooking(false);
    }
  };

  const selectedServiceInfo =
    SERVICE_OPTIONS.find((opt) => opt.value === serviceType) || SERVICE_OPTIONS[0];

  return (
    <div className="max-w-5xl mx-auto space-y-10 pb-16 animate-fadeIn">
      {/* Top Bar Navigation & Quick Actions */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={goBack}
          className="min-h-[44px] px-4 rounded-xl bg-[var(--surface)] hover:bg-[var(--surface-2)] border border-[var(--border)] text-xs font-semibold text-[var(--text)] inline-flex items-center gap-2 transition cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t('back', 'Back')}</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopyOrShare}
            className="min-h-[44px] px-4 rounded-xl bg-[var(--surface)] hover:bg-[var(--surface-2)] border border-[var(--border)] text-xs font-semibold text-[var(--text)] inline-flex items-center gap-2 transition cursor-pointer"
          >
            {copiedPageUrl ? <Check className="w-4 h-4 text-emerald-500" /> : <Share2 className="w-4 h-4" />}
            <span>{copiedPageUrl ? t('link_copied', 'Copied') : t('share', 'Share')}</span>
          </button>
          <button
            type="button"
            onClick={() => scrollToBooking()}
            className="min-h-[44px] px-4 rounded-xl bg-[var(--accent)] hover:brightness-95 text-[var(--accent-contrast)] text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
          >
            <span>{t('founder_book_cta', 'Book John')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 1. Split Editorial Hero Section */}
      <section className="rounded-3xl bg-[var(--surface)] border border-[var(--border)] p-6 sm:p-8 lg:p-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Left Typographic Identity & Social Profiles Column */}
          <div className="lg:col-span-7 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent-text)]">
                  {founderData.companyName} · @brownjnr · Malawi
                </p>
                <h1 className="text-3xl sm:text-4xl lg:text-[44px] font-black font-heading tracking-tight text-[var(--text)] leading-[1.06]">
                  John Innocent George
                </h1>
                <p className="text-sm sm:text-base font-semibold text-[var(--text-dim)]">
                  {t('founder_role_line', 'Founder, Owner & Lead Developer at LOWERVIBE Media House')}
                </p>
              </div>

              {/* Clean Typographic Identity Facts */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-3 border-t border-[var(--border)] text-xs sm:text-sm">
                <div className="flex items-start gap-2.5">
                  <Calendar className="w-4 h-4 text-[var(--violet)] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                      {t('founder_age_dob_label', 'Age & Date of Birth')}
                    </div>
                    <div className="font-semibold text-[var(--text)] tabular-nums">
                      {ageYears} {isNy ? 'zaka' : 'years old'} · 8 February 2008
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-[var(--accent-text)] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                      {t('founder_birth_location_label', 'Birth Location')}
                    </div>
                    <div className="font-semibold text-[var(--text)]">
                      Nsanje Boma, TA Ngabu, Malawi
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <GraduationCap className="w-4 h-4 text-[var(--violet)] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                      {t('founder_education_label', 'Educational Background')}
                    </div>
                    <div className="font-semibold text-[var(--text)]">
                      Chekerere Community Day Secondary School
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <Building2 className="w-4 h-4 text-[var(--accent-text)] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                      {isNy ? 'Kampani' : 'Company'}
                    </div>
                    <div className="font-semibold text-[var(--text)]">
                      {founderData.companyName}
                    </div>
                  </div>
                </div>
              </div>

              {/* Professional Biography & Personal Mission + Owner Inline Editor */}
              {!isEditingBio ? (
                <div className="space-y-4 pt-3 border-t border-[var(--border)]">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]">
                        {t('founder_biography_heading', 'Professional Biography')}
                      </h2>
                      {isAdminOwner && (
                        <button
                          type="button"
                          onClick={() => {
                            setBioDraft(founderData.bio);
                            setMissionDraft(
                              founderData.personalMission ||
                                DEFAULT_FOUNDER_PROFILE.personalMission ||
                                ''
                            );
                            setIsEditingBio(true);
                          }}
                          className="min-h-[36px] text-xs font-semibold text-[var(--accent-text)] hover:underline inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>{isNy ? 'Sinthani mbiri' : 'Edit bio & mission'}</span>
                        </button>
                      )}
                    </div>
                    <p className="text-sm text-[var(--text-dim)] leading-relaxed">
                      {founderData.bio}
                    </p>
                  </div>

                  <div className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] space-y-1.5">
                    <h2 className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--accent-text)]">
                      {t('founder_personal_mission_heading', 'Personal Mission')}
                    </h2>
                    <p className="text-sm font-medium text-[var(--text)] leading-relaxed">
                      {founderData.personalMission || DEFAULT_FOUNDER_PROFILE.personalMission}
                    </p>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSaveBio} className="space-y-3 pt-3 border-t border-[var(--border)]">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="founder-bio-input"
                      className="block text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]"
                    >
                      {t('founder_biography_heading', 'Professional Biography')}
                    </label>
                    <textarea
                      id="founder-bio-input"
                      rows={4}
                      value={bioDraft}
                      onChange={(e) => setBioDraft(e.target.value)}
                      maxLength={1200}
                      className="w-full p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border-strong)] text-xs sm:text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="founder-mission-input"
                      className="block text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--accent-text)]"
                    >
                      {t('founder_personal_mission_heading', 'Personal Mission')}
                    </label>
                    <textarea
                      id="founder-mission-input"
                      rows={3}
                      value={missionDraft}
                      onChange={(e) => setMissionDraft(e.target.value)}
                      maxLength={800}
                      className="w-full p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border-strong)] text-xs sm:text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={isSavingBio}
                      className="min-h-[44px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {isSavingBio && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>{isSavingBio ? 'Saving...' : 'Save Biography & Mission'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsEditingBio(false)}
                      className="min-h-[44px] px-4 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs font-semibold text-[var(--text-muted)] cursor-pointer"
                    >
                      {t('cancel', 'Cancel')}
                    </button>
                  </div>
                </form>
              )}

              {/* Social Media Profile Icons Strip */}
              <div className="pt-3 border-t border-[var(--border)] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]">
                    {t('founder_socials_heading', 'Connect with brownjnr')}
                  </span>
                  {isAdminOwner && (
                    <button
                      type="button"
                      onClick={() => {
                        setSocialsDraft(sanitizeFounderSocialLinks(founderData.socials));
                        setIsEditingSocials((prev) => !prev);
                      }}
                      className="min-h-[36px] px-2.5 rounded-lg text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--surface-2)] inline-flex items-center gap-1.5 transition cursor-pointer"
                    >
                      {isEditingSocials ? (
                        <>
                          <X className="w-3.5 h-3.5" />
                          <span>{t('cancel', 'Cancel')}</span>
                        </>
                      ) : (
                        <>
                          <Pencil className="w-3.5 h-3.5" />
                          <span>{t('founder_edit_socials', 'Edit social links')}</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                {/* Clickable Social Icon Links (>= 44px touch targets) */}
                <div className="flex flex-wrap items-center gap-2.5">
                  <a
                    href={`mailto:${LEGAL_CONFIG.supportEmail}?subject=${encodeURIComponent(
                      'Direct Inquiry for John Innocent George (brownjnr)'
                    )}`}
                    aria-label="Email John Innocent George"
                    title={LEGAL_CONFIG.supportEmail}
                    className="min-h-[44px] px-3.5 rounded-xl bg-[var(--surface-2)] hover:bg-[var(--bg)] border border-[var(--border)] hover:border-[var(--accent)] text-[var(--text)] inline-flex items-center gap-2 text-xs font-semibold transition"
                  >
                    <Mail className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                    <span>Email</span>
                  </a>

                  {configuredSocialEntries.map((item) => (
                    <a
                      key={item.key}
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`${item.shortLabel} profile of John Innocent George (brownjnr)`}
                      title={`${item.shortLabel}: ${item.url}`}
                      className="min-h-[44px] px-3.5 rounded-xl bg-[var(--surface-2)] hover:bg-[var(--bg)] border border-[var(--border)] hover:border-[var(--accent)] text-[var(--text)] inline-flex items-center gap-2 text-xs font-semibold transition"
                    >
                      <SocialBrandIcon platform={item.key} className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                      <span>{item.shortLabel}</span>
                    </a>
                  ))}
                </div>

                {configuredSocialEntries.length === 0 && isAdminOwner && !isEditingSocials && (
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {t(
                      'founder_no_socials_owner',
                      'Tap "Edit social links" above to add your official Facebook, Instagram, TikTok, YouTube, WhatsApp, GitHub, or X profile URLs.'
                    )}
                  </p>
                )}

                {/* Owner-Only Inline Social Media URL Editor */}
                {isAdminOwner && isEditingSocials && (
                  <form
                    onSubmit={handleSaveSocials}
                    className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border-strong)] space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {FOUNDER_SOCIAL_FIELDS.map((field) => (
                        <div key={field.key} className="space-y-1">
                          <label
                            htmlFor={`founder-social-${field.key}`}
                            className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text)]"
                          >
                            <SocialBrandIcon platform={field.key} className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                            <span>{field.label}</span>
                          </label>
                          <input
                            id={`founder-social-${field.key}`}
                            type="url"
                            value={socialsDraft[field.key] || ''}
                            onChange={(e) =>
                              setSocialsDraft((prev) => ({ ...prev, [field.key]: e.target.value }))
                            }
                            placeholder={field.placeholder}
                            className="w-full min-h-[40px] px-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                          />
                        </div>
                      ))}
                    </div>
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setIsEditingSocials(false)}
                        className="min-h-[40px] px-4 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-semibold text-[var(--text-muted)] cursor-pointer"
                      >
                        {t('cancel', 'Cancel')}
                      </button>
                      <button
                        type="submit"
                        disabled={isSavingSocials}
                        className="min-h-[40px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        {isSavingSocials && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        <span>{isSavingSocials ? t('saving', 'Saving...') : t('save', 'Save links')}</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>

            {/* Primary CTA Buttons */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => scrollToBooking()}
                className="min-h-[44px] px-5 rounded-xl bg-[var(--accent)] hover:brightness-95 text-[var(--accent-contrast)] text-sm font-bold inline-flex items-center gap-2 transition cursor-pointer"
              >
                <Briefcase className="w-4 h-4" />
                <span>{t('founder_book_cta', 'Book John (brownjnr)')}</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('/about')}
                className="min-h-[44px] px-5 rounded-xl bg-[var(--surface-2)] hover:bg-[var(--bg)] border border-[var(--border)] text-sm font-semibold text-[var(--text)] inline-flex items-center gap-2 transition cursor-pointer"
              >
                <Building2 className="w-4 h-4 text-[var(--accent-text)]" />
                <span>LOWERVIBE Media House</span>
              </button>
            </div>
          </div>

          {/* Right Portrait Frame + Owner Upload Control */}
          <div className="lg:col-span-5 flex flex-col justify-between items-center lg:items-end gap-3.5">
            <div className="relative w-full max-w-[360px] aspect-square rounded-3xl overflow-hidden bg-[var(--surface-2)] border border-[var(--border-strong)]">
              {displayedPhoto ? (
                <SafeImage
                  src={displayedPhoto}
                  alt="John Innocent George (brownjnr)"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-[#141124] via-[#0B0C0E] to-[#131910] text-white space-y-4">
                  <div className="w-24 h-24 rounded-3xl bg-[#7C5CFF]/20 border border-[#C6FF3D]/40 flex items-center justify-center text-3xl font-black tracking-tight text-[#C6FF3D]">
                    JG
                  </div>
                  <div className="space-y-1">
                    <div className="text-base font-bold">John Innocent George</div>
                    <div className="text-xs font-mono text-[#C6FF3D]">@brownjnr</div>
                    <div className="text-[11px] text-white/65">
                      {isAdminOwner
                        ? isNy
                          ? 'Kwezani chithunzi chanu pansipa'
                          : 'Upload your portrait photo below'
                        : 'Founder & Developer · LOWERVIBE'}
                    </div>
                  </div>
                </div>
              )}

              {isUploadingPhoto && (
                <div className="absolute inset-0 bg-black/70 backdrop-blur-xs flex flex-col items-center justify-center gap-2 text-white">
                  <Loader2 className="w-6 h-6 animate-spin text-[#C6FF3D]" />
                  <span className="text-xs font-semibold tabular-nums">
                    {t('founder_uploading_photo', 'Uploading photo...')} {uploadPercent}%
                  </span>
                </div>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/avif"
              onChange={handlePhotoFileChange}
              className="hidden"
              aria-label={t('founder_upload_photo', 'Upload profile photo')}
            />

            {isAdminOwner ? (
              <div className="w-full max-w-[360px] flex flex-col gap-1.5">
                <button
                  type="button"
                  disabled={isUploadingPhoto}
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full min-h-[44px] px-4 rounded-xl bg-[var(--surface-2)] hover:bg-[var(--bg)] border border-[var(--border-strong)] text-xs font-bold text-[var(--text)] inline-flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
                >
                  <Camera className="w-4 h-4 text-[var(--accent-text)]" />
                  <span>
                    {displayedPhoto
                      ? isNy
                        ? 'Sinthani chithunzi cha brownjnr'
                        : 'Change profile picture'
                      : t('founder_upload_photo', 'Upload profile photo')}
                  </span>
                </button>
                <p className="text-[11px] text-center text-[var(--text-muted)]">
                  {isNy
                    ? 'Chithunzi chimapita mwachindunji patsambali kwa aliyense.'
                    : 'Saved live to your public LOWERVIBE founder profile.'}
                </p>
              </div>
            ) : isOwnerEmailSignedInOnly ? (
              <div className="w-full max-w-[360px]">
                <button
                  type="button"
                  onClick={() => {
                    void signInAdminWithGoogle().then((res) => {
                      if (res.success) {
                        setIsAdminOwner(true);
                        showToast('Google Admin session verified. You can now upload your photo.');
                      }
                    });
                  }}
                  className="w-full min-h-[44px] px-4 rounded-xl bg-[var(--surface-2)] border border-[var(--border-strong)] text-xs font-bold text-[var(--accent-text)] inline-flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>Verify Google sign-in to upload photo</span>
                </button>
              </div>
            ) : (
              <div className="w-full max-w-[360px] flex items-center justify-between text-xs text-[var(--text-muted)] px-1">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <UserCheck className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                  <span>Verified Founder Profile</span>
                </span>
                <span className="font-mono">@brownjnr</span>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 2. Technical & Professional Skills & Expertise */}
      <section className="rounded-3xl bg-[var(--surface)] border border-[var(--border)] p-6 sm:p-8 space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[var(--border)]">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--accent-text)]">
              {isNy ? 'Ukadaulo & Luso' : 'Core Capabilities'}
            </p>
            <h2 className="text-xl sm:text-2xl font-black font-heading text-[var(--text)] mt-1">
              {t('founder_skills_heading', 'Skills & Expertise')}
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
              {t(
                'founder_skills_sub',
                'Core engineering stack and music-tech leadership capabilities'
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Interactive Skill Group Filter */}
            <div
              role="group"
              aria-label="Filter skills by category"
              className="inline-flex items-center p-1 rounded-xl bg-[var(--surface-2)] border border-[var(--border)]"
            >
              {(
                [
                  { id: 'all', label: t('founder_skills_all', 'All Skills') },
                  { id: 'technical', label: isNy ? 'Ukadaulo' : 'Technical' },
                  { id: 'professional', label: isNy ? 'Utsogoleri' : 'Professional' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSkillFilter(tab.id)}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    skillFilter === tab.id
                      ? 'bg-[var(--accent)] text-[var(--accent-contrast)] font-bold'
                      : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {isAdminOwner && (
              <button
                type="button"
                onClick={() => {
                  setTechnicalSkillsDraft(
                    (
                      founderData.skills?.technical ||
                      DEFAULT_FOUNDER_PROFILE.skills?.technical ||
                      []
                    ).join(', ')
                  );
                  setProfessionalSkillsDraft(
                    (
                      founderData.skills?.professional ||
                      DEFAULT_FOUNDER_PROFILE.skills?.professional ||
                      []
                    ).join(', ')
                  );
                  setIsEditingSkills((prev) => !prev);
                }}
                className="min-h-[40px] px-3 rounded-xl bg-[var(--surface-2)] hover:bg-[var(--bg)] border border-[var(--border)] text-xs font-semibold text-[var(--accent-text)] inline-flex items-center gap-1.5 transition cursor-pointer"
              >
                {isEditingSkills ? <X className="w-3.5 h-3.5" /> : <Pencil className="w-3.5 h-3.5" />}
                <span>
                  {isEditingSkills
                    ? t('cancel', 'Cancel')
                    : t('founder_edit_skills', 'Edit skills')}
                </span>
              </button>
            )}
          </div>
        </div>

        {isAdminOwner && isEditingSkills && (
          <form
            onSubmit={handleSaveSkills}
            className="p-4 sm:p-5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border-strong)] space-y-4"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="founder-tech-skills-input"
                  className="block text-xs font-bold text-[var(--text)]"
                >
                  {t('founder_skills_technical', 'Technical Engineering')}
                </label>
                <textarea
                  id="founder-tech-skills-input"
                  rows={3}
                  value={technicalSkillsDraft}
                  onChange={(e) => setTechnicalSkillsDraft(e.target.value)}
                  placeholder="React 19, TypeScript, Firebase, Node.js..."
                  className="w-full p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs sm:text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                />
                <p className="text-[11px] text-[var(--text-muted)]">
                  {isNy ? 'Siyanitsani ndi koma (,).' : 'Separate skills with commas.'}
                </p>
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="founder-prof-skills-input"
                  className="block text-xs font-bold text-[var(--text)]"
                >
                  {t('founder_skills_professional', 'Professional & Leadership')}
                </label>
                <textarea
                  id="founder-prof-skills-input"
                  rows={3}
                  value={professionalSkillsDraft}
                  onChange={(e) => setProfessionalSkillsDraft(e.target.value)}
                  placeholder="Platform Architecture, Artist Relations..."
                  className="w-full p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs sm:text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                />
                <p className="text-[11px] text-[var(--text-muted)]">
                  {isNy ? 'Siyanitsani ndi koma (,).' : 'Separate skills with commas.'}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsEditingSkills(false)}
                className="min-h-[40px] px-4 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-semibold text-[var(--text-muted)] cursor-pointer"
              >
                {t('cancel', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={isSavingSkills}
                className="min-h-[40px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isSavingSkills && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isSavingSkills ? t('saving', 'Saving...') : t('save', 'Save Skills')}</span>
              </button>
            </div>
          </form>
        )}

        <div
          className={`grid grid-cols-1 gap-6 ${
            skillFilter === 'all' ? 'lg:grid-cols-2' : ''
          }`}
        >
          {(skillFilter === 'all' || skillFilter === 'technical') && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]">
                <Code2 className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                <span>{t('founder_skills_technical', 'Technical Engineering')}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {(
                  founderData.skills?.technical ||
                  DEFAULT_FOUNDER_PROFILE.skills?.technical ||
                  []
                ).map((skill) => (
                  <span
                    key={`tech-${skill}`}
                    className="inline-flex items-center px-3 py-1.5 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-xs sm:text-[13px] font-semibold text-[var(--text)]"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            </div>
          )}

          {(skillFilter === 'all' || skillFilter === 'professional') && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]">
                <Briefcase className="w-4 h-4 text-[var(--violet)] shrink-0" />
                <span>{t('founder_skills_professional', 'Professional & Leadership')}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {(
                  founderData.skills?.professional ||
                  DEFAULT_FOUNDER_PROFILE.skills?.professional ||
                  []
                ).map((skill) => (
                  <span
                    key={`prof-${skill}`}
                    className="inline-flex items-center px-3 py-1.5 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-xs sm:text-[13px] font-semibold text-[var(--text)]"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 3. Engineering Capabilities & Leadership Pillars (01-04 Editorial Grid) */}
      <section className="rounded-3xl bg-[var(--surface)] border border-[var(--border)] p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-4 border-b border-[var(--border)]">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--accent-text)]">
              {isNy ? 'Ntchito & Ukadaulo' : 'Engineering & Leadership'}
            </p>
            <h2 className="text-xl sm:text-2xl font-black font-heading text-[var(--text)] mt-1">
              {t('founder_engineering_heading', 'Built from Nsanje Boma for the continent')}
            </h2>
          </div>
          <span className="text-xs font-mono text-[var(--text-muted)]">
            Chekerere CDSS · LOWERVIBE Media House
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {ENGINEERING_PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div
                key={pillar.num}
                className="p-5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono font-bold text-[var(--accent-text)] tabular-nums">
                    {pillar.num}
                  </span>
                  <Icon className="w-4 h-4 text-[var(--text-muted)]" />
                </div>
                <h3 className="text-sm sm:text-base font-bold text-[var(--text)]">
                  {isNy ? pillar.titleNy : pillar.titleEn}
                </h3>
                <p className="text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed">
                  {isNy ? pillar.bodyNy : pillar.bodyEn}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. Company Showcase: LOWERVIBE Media House & Live Footprint */}
      <section className="rounded-3xl bg-[var(--surface)] border border-[var(--border)] p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[var(--border)]">
          <div className="space-y-1.5">
            <LowerVibeLogo size="md" />
            <h2 className="text-xl sm:text-2xl font-black font-heading text-[var(--text)] pt-1">
              LOWERVIBE Media House
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-muted)] max-w-2xl">
              {isNy
                ? 'Kampani ya ukadaulo wa nyimbo ndi zofalitsa ku Malawi — yomwe imathandiza oimba odziyimira okha ndi omvera kuzungulira dziko lapansi.'
                : 'Malawian music streaming & digital technology company headquartered in Nsanje Boma, TA Ngabu — engineered to empower independent African musicians and listeners.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/about')}
            className="min-h-[44px] px-4 rounded-xl bg-[var(--surface-2)] hover:bg-[var(--bg)] border border-[var(--border)] text-xs font-bold text-[var(--text)] inline-flex items-center gap-2 self-start sm:self-center shrink-0 cursor-pointer"
          >
            <span>{isNy ? 'Zambiri za Kampani' : 'About Company'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Live Platform Footprint (Numbers shown strictly when real catalog records exist) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {publishedTracksCount > 0 && (
            <div className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)]">
              <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                <span>{isNy ? 'Nyimbo' : 'Published Tracks'}</span>
                <Music2 className="w-3.5 h-3.5 text-[var(--accent-text)]" />
              </div>
              <div className="text-2xl font-black text-[var(--accent-text)] tabular-nums mt-1.5">
                {publishedTracksCount}
              </div>
            </div>
          )}
          {publishedAlbumsCount > 0 && (
            <div className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)]">
              <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                <span>{isNy ? 'Ma Alubamu' : 'Albums & EPs'}</span>
                <Disc3 className="w-3.5 h-3.5 text-[var(--violet)]" />
              </div>
              <div className="text-2xl font-black text-[var(--text)] tabular-nums mt-1.5">
                {publishedAlbumsCount}
              </div>
            </div>
          )}
          {activeArtistsCount > 0 && (
            <div className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)]">
              <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                <span>{isNy ? 'Oimba' : 'Artists'}</span>
                <UserCheck className="w-3.5 h-3.5 text-[var(--accent-text)]" />
              </div>
              <div className="text-2xl font-black text-[var(--text)] tabular-nums mt-1.5">
                {activeArtistsCount}
              </div>
            </div>
          )}
          <div className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)]">
            <div className="text-[11px] text-[var(--text-muted)]">
              {isNy ? 'Likulu la Kampani' : 'Headquarters'}
            </div>
            <div className="text-sm font-bold text-[var(--text)] mt-1.5">
              Nsanje Boma, TA Ngabu
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)]">
            <div className="text-[11px] text-[var(--text-muted)]">
              {isNy ? 'Lumikizanani' : 'Official Desk'}
            </div>
            <div className="text-xs font-mono font-bold text-[var(--text)] truncate mt-2">
              {LEGAL_CONFIG.supportEmail}
            </div>
          </div>
        </div>

        {/* Services Available for Booking */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {SERVICE_OPTIONS.slice(0, 4).map((service, idx) => (
            <button
              key={service.value}
              type="button"
              onClick={() => scrollToBooking(service.value)}
              className="text-left p-5 rounded-2xl bg-[var(--surface-2)] hover:border-[var(--accent)] border border-[var(--border)] transition group cursor-pointer flex items-start justify-between gap-4 min-h-[44px]"
            >
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-bold text-[var(--accent-text)]">
                  {idx === 0 ? (
                    <Code2 className="w-4 h-4" />
                  ) : idx === 1 ? (
                    <Music2 className="w-4 h-4" />
                  ) : idx === 2 ? (
                    <Briefcase className="w-4 h-4" />
                  ) : (
                    <Building2 className="w-4 h-4" />
                  )}
                  <span>{isNy ? service.labelNy : service.labelEn}</span>
                </div>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                  {isNy ? service.summaryNy : service.summaryEn}
                </p>
              </div>
              <ArrowRight className="w-4 h-4 text-[var(--text-muted)] group-hover:text-[var(--accent-text)] shrink-0 mt-1 transition" />
            </button>
          ))}
        </div>
      </section>

      {/* 4. Booking Workflow & Direct Intake Section */}
      <section
        ref={bookingSectionRef}
        id="book-brownjnr"
        className="rounded-3xl bg-[var(--surface)] border border-[var(--border)] p-6 sm:p-8 space-y-6"
      >
        <div className="space-y-1.5">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--accent-text)]">
            {t('founder_booking_steps_title', 'Direct Booking & Inquiries')}
          </p>
          <h2 className="text-xl sm:text-2xl font-black font-heading text-[var(--text)]">
            {t('booking_section_title', 'Book John Innocent George')}
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-muted)] max-w-2xl">
            {t(
              'booking_section_sub',
              'Need web or mobile app engineering, music platform partnerships, artist release campaigns, or event collaboration? Send a direct booking request.'
            )}
          </p>
        </div>

        {/* 3-Step Transparent Booking Flow */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {BOOKING_STEPS.map((item) => (
            <div
              key={item.step}
              className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] space-y-1.5"
            >
              <span className="text-xs font-mono font-bold text-[var(--accent-text)] tabular-nums">
                {item.step}
              </span>
              <h3 className="text-xs sm:text-sm font-bold text-[var(--text)]">
                {isNy ? item.titleNy : item.titleEn}
              </h3>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                {isNy ? item.descNy : item.descEn}
              </p>
            </div>
          ))}
        </div>

        {submittedBooking ? (
          <div className="p-6 rounded-2xl bg-[var(--surface-2)] border border-[var(--accent)]/50 space-y-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-6 h-6 text-[var(--accent-text)] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="text-base font-bold text-[var(--text)]">
                  {t('booking_success_title', 'Booking request received')}
                </h3>
                <p className="text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed">
                  {t(
                    'booking_success_body',
                    'Thank you. Your booking reference has been logged directly for John Innocent George (brownjnr). Expect a reply via email or phone.'
                  )}
                </p>
                <p className="text-xs font-mono text-[var(--accent-text)] pt-1">
                  Ref: {submittedBooking.id}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <a
                href={`mailto:${LEGAL_CONFIG.supportEmail}?subject=${encodeURIComponent(
                  `Booking Ref ${submittedBooking.id}: ${submittedBooking.clientName}`
                )}&body=${encodeURIComponent(
                  `Service: ${submittedBooking.serviceType}\nContact: ${submittedBooking.contact}\nPreferred Date: ${
                    submittedBooking.preferredDate || 'Flexible'
                  }\n\n${submittedBooking.message}`
                )}`}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold inline-flex items-center gap-2"
              >
                <Mail className="w-4 h-4" />
                <span>{isNy ? 'Tumizaninso kudzera pa Imelo' : 'Send Email Copy'}</span>
              </a>
              <button
                type="button"
                onClick={() => setSubmittedBooking(null)}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-semibold text-[var(--text)] cursor-pointer"
              >
                {isNy ? 'Tumizani pempho lina' : 'Submit another booking'}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleBookingSubmit} className="space-y-4 pt-2 border-t border-[var(--border)]">
            {formError && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-[var(--danger)]/10 border border-[var(--danger)]/40 text-xs font-medium text-[var(--danger)]"
              >
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="booking-service"
                  className="block text-xs font-semibold text-[var(--text)]"
                >
                  {isNy ? 'Mtundu wa Ntchito' : 'Booking Type'} *
                </label>
                <select
                  id="booking-service"
                  value={serviceType}
                  onChange={(e) => setServiceType(e.target.value as BookingServiceType)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border-strong)] text-xs sm:text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                >
                  {SERVICE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {isNy ? opt.labelNy : opt.labelEn}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {isNy ? selectedServiceInfo.summaryNy : selectedServiceInfo.summaryEn}
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="booking-name"
                  className="block text-xs font-semibold text-[var(--text)]"
                >
                  {isNy ? 'Dzina Lanu Lonse' : 'Your Full Name'} *
                </label>
                <input
                  id="booking-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder={isNy ? 'Mwachitsanzo: Chisomo Banda' : 'e.g. Chisomo Banda'}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border-strong)] text-xs sm:text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="booking-contact"
                  className="block text-xs font-semibold text-[var(--text)]"
                >
                  {isNy ? 'Imelo kapena Nambala ya WhatsApp' : 'Email or WhatsApp Phone'} *
                </label>
                <input
                  id="booking-contact"
                  type="text"
                  required
                  minLength={4}
                  maxLength={120}
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  placeholder="name@example.com / +265..."
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border-strong)] text-xs sm:text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="booking-org"
                  className="block text-xs font-semibold text-[var(--text)]"
                >
                  {isNy ? 'Kampani / Studio / Dzina la Woimba' : 'Company / Label / Artist Name'}
                </label>
                <input
                  id="booking-org"
                  type="text"
                  maxLength={120}
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  placeholder={isNy ? 'Ngati mukuyimira kampani (osakakamizidwa)' : 'Optional'}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border-strong)] text-xs sm:text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="booking-date"
                  className="block text-xs font-semibold text-[var(--text)]"
                >
                  {isNy ? 'Tsiku kapena Mwezi Woyembekezera' : 'Preferred Date / Timeline'}
                </label>
                <input
                  id="booking-date"
                  type="text"
                  maxLength={40}
                  value={preferredDate}
                  onChange={(e) => setPreferredDate(e.target.value)}
                  placeholder={isNy ? 'Mwachitsanzo: Sabata yamawa' : 'e.g. Next month / Urgent'}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border-strong)] text-xs sm:text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="booking-budget"
                  className="block text-xs font-semibold text-[var(--text)]"
                >
                  {isNy ? 'Bajeti (MWK kapena USD)' : 'Estimated Budget (MWK or USD)'}
                </label>
                <input
                  id="booking-budget"
                  type="text"
                  maxLength={80}
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  placeholder={isNy ? 'Osakakamizidwa' : 'Optional'}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border-strong)] text-xs sm:text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="booking-message"
                className="block text-xs font-semibold text-[var(--text)]"
              >
                {isNy ? 'Zambiri za Ntchito kapena Booking' : 'Project / Event Details'} *
              </label>
              <textarea
                id="booking-message"
                required
                minLength={10}
                maxLength={2000}
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={
                  isNy
                    ? 'Fotokozani zomwe mukufuna kupanga kapena kugwirira ntchito limodzi...'
                    : 'Describe what you would like to build, release, or collaborate on...'
                }
                className="w-full p-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border-strong)] text-xs sm:text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <span className="text-[11px] text-[var(--text-muted)]">
                {isNy
                  ? 'Pempho lanu limatumizidwa mwachindunji kwa John Innocent George (brownjnr).'
                  : 'Submitted directly to John Innocent George (brownjnr) & LOWERVIBE Media House.'}
              </span>
              <button
                type="submit"
                disabled={isSubmittingBooking}
                className="min-h-[46px] px-6 rounded-xl bg-[var(--accent)] hover:brightness-95 text-[var(--accent-contrast)] text-sm font-bold inline-flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
              >
                {isSubmittingBooking ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>
                  {isSubmittingBooking
                    ? t('booking_submitting', 'Submitting request...')
                    : t('booking_submit_btn', 'Send booking request')}
                </span>
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
};
