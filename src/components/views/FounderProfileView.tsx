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
  Compass,
  Cpu,
  Disc3,
  GraduationCap,
  Image as ImageIcon,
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
import { DEFAULT_BANNER_SVG } from '../../utils/artworkFallback';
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

const FOUNDER_TIMELINE = [
  {
    year: '2008',
    titleEn: 'Born in Nsanje Boma, TA Ngabu',
    titleNy: 'Kubadwa ku Nsanje Boma, TA Ngabu',
    detailEn: '8 February 2008 — Raised along the Shire Valley corridor in southern Malawi.',
    detailNy: '8 February 2008 — Kukula ku Nsanje Boma m\'chigwa cha Shire ku Malawi.',
  },
  {
    year: 'CDSS',
    titleEn: 'Chekerere Community Day Secondary School',
    titleNy: 'Chekerere Community Day Secondary School',
    detailEn: 'Self-taught web systems, JavaScript/TypeScript, and mobile-first UI craft alongside secondary education.',
    detailNy: 'Kuphunzira kupanga mapulogalamu a pa intaneti ndi ukadaulo pamene amaphunzira ku Chekerere CDSS.',
  },
  {
    year: '2025–2026',
    titleEn: 'LOWERVIBE Media House',
    titleNy: 'LOWERVIBE Media House',
    detailEn: 'Founded Malawi’s independent audio streaming house, PWA Studio, offline player, and creator payouts.',
    detailNy: 'Kuyambitsa LOWERVIBE Media House — nsanja ya nyimbo, Situdiyo ya oimba, ndi kusunga nyimbo popanda intaneti.',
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
  const bannerInputRef = useRef<HTMLInputElement | null>(null);
  const bookingSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (isFirestoreQuotaCooldownActive()) return;
    let cancelled = false;
    getDoc(doc(db, 'config', 'founderProfile'))
      .then((snap) => {
        if (cancelled) return;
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
      })
      .catch((err) => {
        if (isQuotaExceededError(err)) {
          markFirestoreQuotaExceeded('founderProfile');
        } else {
          console.warn('[FounderProfileView] config/founderProfile read notice:', formatFirebaseError(err));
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
  const displayedBanner = localBannerPreview || founderData.bannerUrl || '';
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

  const handleBannerFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!isVerifiedAdminGoogleSession() || !currentUser?.id) {
      showToast(
        isNy
          ? `Lowani ndi Google (${PRIMARY_ADMIN_EMAIL}) kuti musinthe chithunzi cha kumbuyo.`
          : `Verified Google sign-in (${PRIMARY_ADMIN_EMAIL}) is required to update the banner.`
      );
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

      const updatedPayload: FounderProfile = {
        ...founderData,
        bannerUrl: uploaded.downloadUrl,
        storageBannerPath: uploaded.storagePath,
        updatedAt: new Date().toISOString(),
      };

      await setDoc(doc(db, 'config', 'founderProfile'), updatedPayload, { merge: true });
      setFounderData(updatedPayload);
      setLocalBannerPreview('');
      showToast(isNy ? 'Chithunzi cha pamwamba pa tsamba chasungidwa.' : 'Founder cover banner updated.');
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
    <div className="lv-founder-theme max-w-5xl mx-auto space-y-8 pb-16">
      {/* Top Bar Navigation & Quick Actions */}
      <div className="lv-stagger-in flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={goBack}
          className="min-h-[44px] px-4 rounded-xl bg-[var(--founder-surface)] hover:bg-[var(--founder-surface-2)] border border-[var(--founder-border)] text-xs font-semibold text-[var(--founder-text)] inline-flex items-center gap-2 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t('back', 'Back')}</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopyOrShare}
            className="min-h-[44px] px-4 rounded-xl bg-[var(--founder-surface)] hover:bg-[var(--founder-surface-2)] border border-[var(--founder-border)] text-xs font-semibold text-[var(--founder-text)] inline-flex items-center gap-2 cursor-pointer"
          >
            {copiedPageUrl ? (
              <Check className="w-4 h-4 text-[var(--founder-gold)]" />
            ) : (
              <Share2 className="w-4 h-4 text-[var(--founder-gold)]" />
            )}
            <span>{copiedPageUrl ? t('link_copied', 'Copied') : t('share', 'Share')}</span>
          </button>
          <button
            type="button"
            onClick={() => scrollToBooking()}
            className="min-h-[44px] px-4 rounded-xl bg-[var(--founder-gold)] hover:brightness-95 text-[var(--founder-gold-ink)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
          >
            <span>{t('founder_book_cta', 'Book John')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 1. Editorial Monograph Hero with Dedicated Cover Banner + Anchored Portrait */}
      <section className="lv-stagger-in rounded-[28px] bg-[var(--founder-surface)] border border-[var(--founder-border)] overflow-hidden shadow-xl">
        {/* Full-Width Cover Banner positioned cleanly at top edge */}
        <div className="relative h-48 sm:h-60 lg:h-68 w-full bg-[var(--founder-bg)] border-b border-[var(--founder-border)] overflow-hidden group">
          {displayedBanner ? (
            <SafeImage
              src={displayedBanner}
              alt={`${founderData.fullName} cover banner`}
              fallbackSrc={DEFAULT_BANNER_SVG}
              containerClassName="w-full h-full"
              className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-[1.02]"
            />
          ) : (
            <div
              aria-hidden="true"
              className="w-full h-full relative"
              style={{
                background:
                  'radial-gradient(ellipse at 18% 28%, rgba(56,201,154,0.24), transparent 56%), radial-gradient(ellipse at 82% 72%, rgba(242,185,73,0.20), transparent 54%), linear-gradient(135deg, #07100E 0%, #0E1916 52%, #131B16 100%)',
              }}
            >
              <div className="absolute inset-0 opacity-25 bg-[linear-gradient(to_right,rgba(56,201,154,0.14)_1px,transparent_1px),linear-gradient(to_bottom,rgba(242,185,73,0.12)_1px,transparent_1px)] bg-[size:40px_40px]" />
              <div className="absolute bottom-6 left-6 sm:left-8 right-6 flex items-end justify-between gap-4">
                <div className="space-y-1">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-[0.22em] text-[#38C99A]">
                    FOUNDER MONOGRAPH · NSANJE BOMA · MALAWI
                  </span>
                  <p className="font-editorial italic text-xl sm:text-2xl text-[#F3F2ED]/95">
                    LOWERVIBE Media House
                  </p>
                </div>
                <span className="hidden sm:inline font-mono text-[11px] text-[#F2B949]/90">
                  16°55′S 35°16′E · Est. Malawi
                </span>
              </div>
            </div>
          )}

          {/* Subtle bottom readability scrim blending smoothly into card surface */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/65 via-black/25 to-transparent"
          />

          {/* Top-right owner banner upload action (cleanly out of portrait/text path) */}
          <input
            ref={bannerInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif"
            onChange={handleBannerFileChange}
            className="hidden"
            aria-label={isNy ? 'Kwezani chithunzi cha pamwamba' : 'Upload cover banner'}
          />

          {isAdminOwner && (
            <button
              type="button"
              disabled={isUploadingBanner}
              onClick={() => bannerInputRef.current?.click()}
              className="absolute top-3.5 right-3.5 z-20 min-h-[44px] px-3.5 rounded-xl bg-black/70 hover:bg-black/85 backdrop-blur-md border border-white/25 text-xs font-semibold text-white inline-flex items-center gap-2 shadow-md cursor-pointer disabled:opacity-60"
            >
              {isUploadingBanner ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#38C99A]" />
              ) : (
                <ImageIcon className="w-3.5 h-3.5 text-[#F2B949]" />
              )}
              <span>
                {isUploadingBanner
                  ? `${bannerUploadPercent}%`
                  : displayedBanner
                  ? isNy
                    ? 'Sinthani Banner'
                    : 'Change banner'
                  : isNy
                  ? 'Kwezani Banner'
                  : 'Upload banner'}
              </span>
            </button>
          )}
        </div>

        {/* Clean Straddling Portrait & Editorial Identity Strip (Zero Overlap Collisions) */}
        <div className="px-5 sm:px-8 lg:px-10 pb-8 sm:pb-10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 -mt-14 sm:-mt-18 relative z-20 pb-6 border-b border-[var(--founder-border)]">
            <div className="flex flex-col sm:flex-row sm:items-end gap-5">
              {/* Anchored Studio Portrait */}
              <div className="relative w-28 h-28 sm:w-36 sm:h-36 rounded-2xl overflow-hidden bg-[var(--founder-surface-2)] border-4 border-[var(--founder-surface)] ring-1 ring-[var(--founder-border-strong)] shadow-2xl shrink-0">
                {displayedPhoto ? (
                  <SafeImage
                    src={displayedPhoto}
                    alt="John Innocent George (brownjnr)"
                    containerClassName="w-full h-full"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-3 text-center bg-gradient-to-br from-[#0E1F1A] via-[#07100E] to-[#1A160B] text-white space-y-1.5">
                    <span className="font-editorial text-2xl sm:text-3xl font-bold text-[#F2B949] tracking-tight">
                      JG
                    </span>
                    <span className="text-[10px] font-mono text-[#38C99A]">@brownjnr</span>
                  </div>
                )}

                {isUploadingPhoto && (
                  <div className="absolute inset-0 z-20 bg-black/75 flex flex-col items-center justify-center gap-1.5 text-white">
                    <Loader2 className="w-5 h-5 animate-spin text-[#38C99A]" />
                    <span className="text-[11px] font-mono font-bold tabular-nums">
                      {uploadPercent}%
                    </span>
                  </div>
                )}
              </div>

              {/* Clean Identity Typography */}
              <div className="space-y-1.5 pt-1 sm:pb-1">
                <p className="text-[11px] font-mono font-bold uppercase tracking-[0.16em] text-[var(--founder-jade)]">
                  {founderData.companyName} · @brownjnr · Malawi
                </p>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h1 className="font-editorial text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-[var(--founder-text)] leading-[1.06]">
                    John Innocent George
                  </h1>
                  <CheckCircle2
                    className="w-5 h-5 text-[var(--founder-jade)] shrink-0"
                    aria-label="Verified Founder"
                  />
                </div>
                <p className="text-sm sm:text-base font-medium text-[var(--founder-muted)]">
                  {t('founder_role_line', 'Founder, Owner & Lead Developer at LOWERVIBE Media House')}
                </p>
              </div>
            </div>

            {/* Portrait Upload Control OR Verified Badge */}
            <div className="shrink-0 flex flex-col items-start md:items-end gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif"
                onChange={handlePhotoFileChange}
                className="hidden"
                aria-label={t('founder_upload_photo', 'Upload profile photo')}
              />

              {isAdminOwner ? (
                <button
                  type="button"
                  disabled={isUploadingPhoto}
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[44px] px-4 rounded-xl bg-[var(--founder-surface-2)] hover:bg-[var(--founder-bg)] border border-[var(--founder-border-strong)] text-xs font-bold text-[var(--founder-text)] inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Camera className="w-4 h-4 text-[var(--founder-gold)]" />
                  <span>
                    {displayedPhoto
                      ? isNy
                        ? 'Sinthani chithunzi'
                        : 'Change portrait photo'
                      : t('founder_upload_photo', 'Upload portrait photo')}
                  </span>
                </button>
              ) : isOwnerEmailSignedInOnly ? (
                <button
                  type="button"
                  onClick={() => {
                    void signInAdminWithGoogle().then((res) => {
                      if (res.success) {
                        setIsAdminOwner(true);
                        showToast('Google Admin session verified. You can now update portrait & banner.');
                      }
                    });
                  }}
                  className="min-h-[44px] px-4 rounded-xl bg-[var(--founder-surface-2)] border border-[var(--founder-border-strong)] text-xs font-bold text-[var(--founder-gold)] inline-flex items-center gap-2 cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>Verify Google sign-in to edit media</span>
                </button>
              ) : (
                <div className="inline-flex items-center gap-2 text-xs font-mono text-[var(--founder-jade)]">
                  <UserCheck className="w-4 h-4 shrink-0" />
                  <span>Verified Founder · @brownjnr</span>
                </div>
              )}
            </div>
          </div>

          {/* Structured Key Facts Strip + Bio + Mission + Socials + Primary CTAs */}
          <div className="pt-6 space-y-6">
            {/* Clean Typographic Identity Facts Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 text-xs sm:text-sm">
              <div className="lv-card-interactive p-3.5 rounded-2xl bg-[var(--founder-surface-2)] border border-[var(--founder-border)] hover:border-[var(--founder-border-strong)] flex items-start gap-2.5">
                <Calendar className="w-4 h-4 text-[var(--founder-gold)] shrink-0 mt-0.5" />
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--founder-muted)]">
                    {t('founder_age_dob_label', 'Age & Date of Birth')}
                  </div>
                  <div className="font-semibold text-[var(--founder-text)] tabular-nums mt-0.5">
                    {ageYears} {isNy ? 'zaka' : 'years old'} · 8 Feb 2008
                  </div>
                </div>
              </div>

              <div className="lv-card-interactive p-3.5 rounded-2xl bg-[var(--founder-surface-2)] border border-[var(--founder-border)] hover:border-[var(--founder-border-strong)] flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-[var(--founder-jade)] shrink-0 mt-0.5" />
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--founder-muted)]">
                    {t('founder_birth_location_label', 'Birth Location')}
                  </div>
                  <div className="font-semibold text-[var(--founder-text)] mt-0.5">
                    Nsanje Boma, TA Ngabu, MW
                  </div>
                </div>
              </div>

              <div className="lv-card-interactive p-3.5 rounded-2xl bg-[var(--founder-surface-2)] border border-[var(--founder-border)] hover:border-[var(--founder-border-strong)] flex items-start gap-2.5">
                <GraduationCap className="w-4 h-4 text-[var(--founder-gold)] shrink-0 mt-0.5" />
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--founder-muted)]">
                    {t('founder_education_label', 'Secondary Education')}
                  </div>
                  <div className="font-semibold text-[var(--founder-text)] mt-0.5">
                    Chekerere CDSS
                  </div>
                </div>
              </div>

              <div className="lv-card-interactive p-3.5 rounded-2xl bg-[var(--founder-surface-2)] border border-[var(--founder-border)] hover:border-[var(--founder-border-strong)] flex items-start gap-2.5">
                <Building2 className="w-4 h-4 text-[var(--founder-copper)] shrink-0 mt-0.5" />
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--founder-muted)]">
                    {isNy ? 'Kampani' : 'Media House'}
                  </div>
                  <div className="font-semibold text-[var(--founder-text)] mt-0.5">
                    {founderData.companyName}
                  </div>
                </div>
              </div>
            </div>

            {/* Professional Biography & Personal Mission */}
            {!isEditingBio ? (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-2">
                <div className="lg:col-span-7 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[11px] font-mono font-bold uppercase tracking-[0.14em] text-[var(--founder-jade)]">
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
                        className="min-h-[36px] text-xs font-semibold text-[var(--founder-gold)] hover:underline inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>{isNy ? 'Sinthani mbiri' : 'Edit bio & mission'}</span>
                      </button>
                    )}
                  </div>
                  <p className="text-sm sm:text-[15px] text-[var(--founder-text)]/90 leading-relaxed">
                    {founderData.bio}
                  </p>
                </div>

                <div className="lg:col-span-5 p-5 rounded-2xl bg-[var(--founder-surface-2)] border border-[var(--founder-border-strong)] space-y-2 flex flex-col justify-center">
                  <div className="flex items-center gap-2 text-[11px] font-mono font-bold uppercase tracking-[0.14em] text-[var(--founder-jade)]">
                    <Compass className="w-3.5 h-3.5 shrink-0" />
                    <span>{t('founder_personal_mission_heading', 'Personal Mission')}</span>
                  </div>
                  <p className="font-editorial italic text-base sm:text-[17px] text-[var(--founder-text)] leading-relaxed">
                    “{founderData.personalMission || DEFAULT_FOUNDER_PROFILE.personalMission}”
                  </p>
                </div>
              </div>
            ) : (
              <form
                onSubmit={handleSaveBio}
                className="space-y-3 p-4 rounded-2xl bg-[var(--founder-surface-2)] border border-[var(--founder-border-strong)]"
              >
                <div className="space-y-1.5">
                  <label
                    htmlFor="founder-bio-input"
                    className="block text-[11px] font-mono font-bold uppercase tracking-[0.12em] text-[var(--founder-muted)]"
                  >
                    {t('founder_biography_heading', 'Professional Biography')}
                  </label>
                  <textarea
                    id="founder-bio-input"
                    rows={4}
                    value={bioDraft}
                    onChange={(e) => setBioDraft(e.target.value)}
                    maxLength={1200}
                    className="w-full p-3 rounded-xl bg-[var(--founder-surface)] border border-[var(--founder-border-strong)] text-xs sm:text-sm text-[var(--founder-text)] focus:outline-none focus:border-[var(--founder-gold)]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="founder-mission-input"
                    className="block text-[11px] font-mono font-bold uppercase tracking-[0.12em] text-[var(--founder-gold)]"
                  >
                    {t('founder_personal_mission_heading', 'Personal Mission')}
                  </label>
                  <textarea
                    id="founder-mission-input"
                    rows={3}
                    value={missionDraft}
                    onChange={(e) => setMissionDraft(e.target.value)}
                    maxLength={800}
                    className="w-full p-3 rounded-xl bg-[var(--founder-surface)] border border-[var(--founder-border-strong)] text-xs sm:text-sm text-[var(--founder-text)] focus:outline-none focus:border-[var(--founder-gold)]"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={isSavingBio}
                    className="min-h-[44px] px-4 rounded-xl bg-[var(--founder-gold)] text-[var(--founder-gold-ink)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isSavingBio && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{isSavingBio ? 'Saving...' : 'Save Biography & Mission'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEditingBio(false)}
                    className="min-h-[44px] px-4 rounded-xl bg-[var(--founder-surface)] border border-[var(--founder-border)] text-xs font-semibold text-[var(--founder-muted)] cursor-pointer"
                  >
                    {t('cancel', 'Cancel')}
                  </button>
                </div>
              </form>
            )}

            {/* Social Media Profile Icons + Primary CTAs */}
            <div className="pt-4 border-t border-[var(--founder-border)] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-2.5 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono font-bold uppercase tracking-[0.12em] text-[var(--founder-muted)]">
                    {t('founder_socials_heading', 'Connect with brownjnr')}
                  </span>
                  {isAdminOwner && (
                    <button
                      type="button"
                      onClick={() => {
                        setSocialsDraft(sanitizeFounderSocialLinks(founderData.socials));
                        setIsEditingSocials((prev) => !prev);
                      }}
                      className="min-h-[36px] px-2.5 rounded-lg text-xs font-semibold text-[var(--founder-gold)] hover:bg-[var(--founder-surface-2)] inline-flex items-center gap-1.5 cursor-pointer"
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

                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={`mailto:${LEGAL_CONFIG.supportEmail}?subject=${encodeURIComponent(
                      'Direct Inquiry for John Innocent George (brownjnr)'
                    )}`}
                    aria-label="Email John Innocent George"
                    title={LEGAL_CONFIG.supportEmail}
                    className="lv-btn-press min-h-[44px] px-3.5 rounded-xl bg-[var(--founder-surface-2)] hover:border-[var(--founder-gold)] border border-[var(--founder-border)] text-[var(--founder-text)] inline-flex items-center gap-2 text-xs font-semibold"
                  >
                    <Mail className="w-4 h-4 text-[var(--founder-gold)] shrink-0" />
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
                      className="lv-btn-press min-h-[44px] px-3.5 rounded-xl bg-[var(--founder-surface-2)] hover:border-[var(--founder-gold)] border border-[var(--founder-border)] text-[var(--founder-text)] inline-flex items-center gap-2 text-xs font-semibold"
                    >
                      <SocialBrandIcon
                        platform={item.key}
                        className="w-4 h-4 text-[var(--founder-gold)] shrink-0"
                      />
                      <span>{item.shortLabel}</span>
                    </a>
                  ))}
                </div>

                {configuredSocialEntries.length === 0 && isAdminOwner && !isEditingSocials && (
                  <p className="text-[11px] text-[var(--founder-muted)]">
                    {t(
                      'founder_no_socials_owner',
                      'Tap "Edit social links" above to add your official Facebook, Instagram, TikTok, YouTube, WhatsApp, GitHub, or X profile URLs.'
                    )}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => scrollToBooking()}
                  className="min-h-[44px] px-5 rounded-xl bg-[var(--founder-gold)] hover:brightness-95 text-[var(--founder-gold-ink)] text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer shadow-sm"
                >
                  <Briefcase className="w-4 h-4" />
                  <span>{t('founder_book_cta', 'Book John (brownjnr)')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/about')}
                  className="min-h-[44px] px-4 rounded-xl bg-[var(--founder-surface-2)] hover:border-[var(--founder-border-strong)] border border-[var(--founder-border)] text-xs sm:text-sm font-semibold text-[var(--founder-text)] inline-flex items-center gap-2 cursor-pointer"
                >
                  <Building2 className="w-4 h-4 text-[var(--founder-gold)]" />
                  <span>LOWERVIBE Media House</span>
                </button>
              </div>
            </div>

            {isAdminOwner && isEditingSocials && (
              <form
                onSubmit={handleSaveSocials}
                className="p-4 rounded-2xl bg-[var(--founder-surface-2)] border border-[var(--founder-border-strong)] space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {FOUNDER_SOCIAL_FIELDS.map((field) => (
                    <div key={field.key} className="space-y-1">
                      <label
                        htmlFor={`founder-social-${field.key}`}
                        className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--founder-text)]"
                      >
                        <SocialBrandIcon
                          platform={field.key}
                          className="w-3.5 h-3.5 text-[var(--founder-gold)]"
                        />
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
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[var(--founder-surface)] border border-[var(--founder-border)] text-xs text-[var(--founder-text)] focus:outline-none focus:border-[var(--founder-gold)]"
                      />
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setIsEditingSocials(false)}
                    className="min-h-[40px] px-4 rounded-xl bg-[var(--founder-surface)] border border-[var(--founder-border)] text-xs font-semibold text-[var(--founder-muted)] cursor-pointer"
                  >
                    {t('cancel', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingSocials}
                    className="min-h-[40px] px-4 rounded-xl bg-[var(--founder-gold)] text-[var(--founder-gold-ink)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isSavingSocials && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{isSavingSocials ? t('saving', 'Saving...') : t('save', 'Save links')}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </section>

      {/* 2. Roots & Journey Milestones */}
      <section className="lv-stagger-in rounded-[28px] bg-[var(--founder-surface)] border border-[var(--founder-border)] p-6 sm:p-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-4 border-b border-[var(--founder-border)]">
          <div>
            <p className="text-[11px] font-mono font-bold uppercase tracking-[0.14em] text-[var(--founder-jade)]">
              {isNy ? 'Mbiri ya Ntchito' : 'Roots & Milestones'}
            </p>
            <h2 className="font-editorial text-2xl sm:text-[26px] font-bold text-[var(--founder-text)] mt-0.5">
              {isNy
                ? 'Kuchokera ku Nsanje Boma kupita ku LOWERVIBE'
                : 'From Nsanje Boma & Chekerere CDSS to LOWERVIBE'}
            </h2>
          </div>
          <span className="text-xs font-mono text-[var(--founder-muted)] tabular-nums">
            {ageYears} yrs · Independent Builder
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {FOUNDER_TIMELINE.map((milestone) => (
            <div
              key={milestone.year}
              className="lv-card-interactive p-5 rounded-2xl bg-[var(--founder-surface-2)] border border-[var(--founder-border)] hover:border-[var(--founder-border-strong)] space-y-2"
            >
              <span className="inline-block font-mono text-xs font-bold text-[var(--founder-gold)] tabular-nums">
                {milestone.year}
              </span>
              <h3 className="text-sm sm:text-base font-bold text-[var(--founder-text)]">
                {isNy ? milestone.titleNy : milestone.titleEn}
              </h3>
              <p className="text-xs sm:text-sm text-[var(--founder-muted)] leading-relaxed">
                {isNy ? milestone.detailNy : milestone.detailEn}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Technical & Professional Skills & Expertise */}
      <section className="lv-stagger-in rounded-[28px] bg-[var(--founder-surface)] border border-[var(--founder-border)] p-6 sm:p-8 space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[var(--founder-border)]">
          <div>
            <p className="text-[11px] font-mono font-bold uppercase tracking-[0.14em] text-[var(--founder-jade)]">
              {isNy ? 'Ukadaulo & Luso' : 'Core Capabilities'}
            </p>
            <h2 className="font-editorial text-2xl sm:text-[26px] font-bold text-[var(--founder-text)] mt-0.5">
              {t('founder_skills_heading', 'Skills & Expertise')}
            </h2>
            <p className="text-xs sm:text-sm text-[var(--founder-muted)] mt-0.5">
              {t(
                'founder_skills_sub',
                'Core engineering stack and music-tech leadership capabilities'
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Filter skills by category"
              className="inline-flex items-center p-1 rounded-xl bg-[var(--founder-surface-2)] border border-[var(--founder-border)]"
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
                  className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    skillFilter === tab.id
                      ? 'bg-[var(--founder-jade)] text-[#07100E] font-bold'
                      : 'text-[var(--founder-muted)] hover:text-[var(--founder-text)]'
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
                className="min-h-[40px] px-3 rounded-xl bg-[var(--founder-surface-2)] border border-[var(--founder-border)] text-xs font-semibold text-[var(--founder-gold)] inline-flex items-center gap-1.5 cursor-pointer"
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
            className="p-4 sm:p-5 rounded-2xl bg-[var(--founder-surface-2)] border border-[var(--founder-border-strong)] space-y-4"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="founder-tech-skills-input"
                  className="block text-xs font-bold text-[var(--founder-text)]"
                >
                  {t('founder_skills_technical', 'Technical Engineering')}
                </label>
                <textarea
                  id="founder-tech-skills-input"
                  rows={3}
                  value={technicalSkillsDraft}
                  onChange={(e) => setTechnicalSkillsDraft(e.target.value)}
                  placeholder="React 19, TypeScript, Firebase, Node.js..."
                  className="w-full p-3 rounded-xl bg-[var(--founder-surface)] border border-[var(--founder-border)] text-xs sm:text-sm text-[var(--founder-text)] focus:outline-none focus:border-[var(--founder-gold)]"
                />
                <p className="text-[11px] text-[var(--founder-muted)]">
                  {isNy ? 'Siyanitsani ndi koma (,).' : 'Separate skills with commas.'}
                </p>
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="founder-prof-skills-input"
                  className="block text-xs font-bold text-[var(--founder-text)]"
                >
                  {t('founder_skills_professional', 'Professional & Leadership')}
                </label>
                <textarea
                  id="founder-prof-skills-input"
                  rows={3}
                  value={professionalSkillsDraft}
                  onChange={(e) => setProfessionalSkillsDraft(e.target.value)}
                  placeholder="Platform Architecture, Artist Relations..."
                  className="w-full p-3 rounded-xl bg-[var(--founder-surface)] border border-[var(--founder-border)] text-xs sm:text-sm text-[var(--founder-text)] focus:outline-none focus:border-[var(--founder-gold)]"
                />
                <p className="text-[11px] text-[var(--founder-muted)]">
                  {isNy ? 'Siyanitsani ndi koma (,).' : 'Separate skills with commas.'}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsEditingSkills(false)}
                className="min-h-[40px] px-4 rounded-xl bg-[var(--founder-surface)] border border-[var(--founder-border)] text-xs font-semibold text-[var(--founder-muted)] cursor-pointer"
              >
                {t('cancel', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={isSavingSkills}
                className="min-h-[40px] px-4 rounded-xl bg-[var(--founder-gold)] text-[var(--founder-gold-ink)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isSavingSkills && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isSavingSkills ? t('saving', 'Saving...') : t('save', 'Save Skills')}</span>
              </button>
            </div>
          </form>
        )}

        <div
          className={`grid grid-cols-1 gap-6 ${skillFilter === 'all' ? 'lg:grid-cols-2' : ''}`}
        >
          {(skillFilter === 'all' || skillFilter === 'technical') && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-mono font-bold uppercase tracking-[0.12em] text-[var(--founder-muted)]">
                <Code2 className="w-4 h-4 text-[var(--founder-gold)] shrink-0" />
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
                    className="inline-flex items-center px-3 py-1.5 rounded-lg bg-[var(--founder-surface-2)] border border-[var(--founder-border)] text-xs sm:text-[13px] font-semibold text-[var(--founder-text)]"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            </div>
          )}

          {(skillFilter === 'all' || skillFilter === 'professional') && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-mono font-bold uppercase tracking-[0.12em] text-[var(--founder-muted)]">
                <Briefcase className="w-4 h-4 text-[var(--founder-copper)] shrink-0" />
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
                    className="inline-flex items-center px-3 py-1.5 rounded-lg bg-[var(--founder-surface-2)] border border-[var(--founder-border)] text-xs sm:text-[13px] font-semibold text-[var(--founder-text)]"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 4. Engineering Capabilities & Leadership Pillars */}
      <section className="lv-stagger-in rounded-[28px] bg-[var(--founder-surface)] border border-[var(--founder-border)] p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-4 border-b border-[var(--founder-border)]">
          <div>
            <p className="text-[11px] font-mono font-bold uppercase tracking-[0.14em] text-[var(--founder-gold)]">
              {isNy ? 'Ntchito & Ukadaulo' : 'Engineering & Leadership'}
            </p>
            <h2 className="font-editorial text-2xl sm:text-[26px] font-bold text-[var(--founder-text)] mt-0.5">
              {t('founder_engineering_heading', 'Built from Nsanje Boma for the continent')}
            </h2>
          </div>
          <span className="text-xs font-mono text-[var(--founder-muted)]">
            Chekerere CDSS · LOWERVIBE Media House
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {ENGINEERING_PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div
                key={pillar.num}
                className="lv-card-interactive p-5 rounded-2xl bg-[var(--founder-surface-2)] border border-[var(--founder-border)] space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono font-bold text-[var(--founder-gold)] tabular-nums">
                    {pillar.num}
                  </span>
                  <Icon className="w-4 h-4 text-[var(--founder-muted)]" />
                </div>
                <h3 className="text-sm sm:text-base font-bold text-[var(--founder-text)]">
                  {isNy ? pillar.titleNy : pillar.titleEn}
                </h3>
                <p className="text-xs sm:text-sm text-[var(--founder-muted)] leading-relaxed">
                  {isNy ? pillar.bodyNy : pillar.bodyEn}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 5. Company Showcase: LOWERVIBE Media House & Live Footprint */}
      <section className="lv-stagger-in rounded-[28px] bg-[var(--founder-surface)] border border-[var(--founder-border)] p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[var(--founder-border)]">
          <div className="space-y-1.5">
            <LowerVibeLogo size="md" />
            <h2 className="font-editorial text-2xl sm:text-[26px] font-bold text-[var(--founder-text)] pt-1">
              LOWERVIBE Media House
            </h2>
            <p className="text-xs sm:text-sm text-[var(--founder-muted)] max-w-2xl">
              {isNy
                ? 'Kampani ya ukadaulo wa nyimbo ndi zofalitsa ku Malawi — yomwe imathandiza oimba odziyimira okha ndi omvera kuzungulira dziko lapansi.'
                : 'Malawian music streaming & digital technology company headquartered in Nsanje Boma, TA Ngabu — engineered to empower independent African musicians and listeners.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/about')}
            className="min-h-[44px] px-4 rounded-xl bg-[var(--founder-surface-2)] hover:border-[var(--founder-gold)] border border-[var(--founder-border)] text-xs font-bold text-[var(--founder-text)] inline-flex items-center gap-2 self-start sm:self-center shrink-0 cursor-pointer"
          >
            <span>{isNy ? 'Zambiri za Kampani' : 'About Company'}</span>
            <ArrowRight className="w-3.5 h-3.5 text-[var(--founder-gold)]" />
          </button>
        </div>

        {/* Live Platform Footprint */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {publishedTracksCount > 0 && (
            <div className="p-4 rounded-2xl bg-[var(--founder-surface-2)] border border-[var(--founder-border)]">
              <div className="flex items-center justify-between text-[11px] text-[var(--founder-muted)]">
                <span>{isNy ? 'Nyimbo' : 'Published Tracks'}</span>
                <Music2 className="w-3.5 h-3.5 text-[var(--founder-gold)]" />
              </div>
              <div className="text-2xl font-black text-[var(--founder-gold)] tabular-nums mt-1.5">
                {publishedTracksCount}
              </div>
            </div>
          )}
          {publishedAlbumsCount > 0 && (
            <div className="p-4 rounded-2xl bg-[var(--founder-surface-2)] border border-[var(--founder-border)]">
              <div className="flex items-center justify-between text-[11px] text-[var(--founder-muted)]">
                <span>{isNy ? 'Ma Alubamu' : 'Albums & EPs'}</span>
                <Disc3 className="w-3.5 h-3.5 text-[var(--founder-copper)]" />
              </div>
              <div className="text-2xl font-black text-[var(--founder-text)] tabular-nums mt-1.5">
                {publishedAlbumsCount}
              </div>
            </div>
          )}
          {activeArtistsCount > 0 && (
            <div className="p-4 rounded-2xl bg-[var(--founder-surface-2)] border border-[var(--founder-border)]">
              <div className="flex items-center justify-between text-[11px] text-[var(--founder-muted)]">
                <span>{isNy ? 'Oimba' : 'Artists'}</span>
                <UserCheck className="w-3.5 h-3.5 text-[var(--founder-gold)]" />
              </div>
              <div className="text-2xl font-black text-[var(--founder-text)] tabular-nums mt-1.5">
                {activeArtistsCount}
              </div>
            </div>
          )}
          <div className="p-4 rounded-2xl bg-[var(--founder-surface-2)] border border-[var(--founder-border)]">
            <div className="text-[11px] text-[var(--founder-muted)]">
              {isNy ? 'Likulu la Kampani' : 'Headquarters'}
            </div>
            <div className="text-sm font-bold text-[var(--founder-text)] mt-1.5">
              Nsanje Boma, TA Ngabu
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-[var(--founder-surface-2)] border border-[var(--founder-border)]">
            <div className="text-[11px] text-[var(--founder-muted)]">
              {isNy ? 'Lumikizanani' : 'Official Desk'}
            </div>
            <div className="text-xs font-mono font-bold text-[var(--founder-text)] truncate mt-2">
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
              className="lv-card-interactive text-left p-5 rounded-2xl bg-[var(--founder-surface-2)] hover:border-[var(--founder-gold)] border border-[var(--founder-border)] group cursor-pointer flex items-start justify-between gap-4 min-h-[44px]"
            >
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-bold text-[var(--founder-gold)]">
                  {idx === 0 ? (
                    <Code2 className="w-4 h-4" />
                  ) : idx === 1 ? (
                    <Music2 className="w-4 h-4" />
                  ) : idx === 2 ? (
                    <Briefcase className="w-4 h-4" />
                  ) : (
                    <Compass className="w-4 h-4" />
                  )}
                  <span>{isNy ? service.labelNy : service.labelEn}</span>
                </div>
                <p className="text-xs text-[var(--founder-muted)] leading-relaxed">
                  {isNy ? service.summaryNy : service.summaryEn}
                </p>
              </div>
              <ArrowRight className="w-4 h-4 text-[var(--founder-muted)] group-hover:text-[var(--founder-gold)] shrink-0 mt-1 transition" />
            </button>
          ))}
        </div>
      </section>

      {/* 6. Booking Workflow & Direct Intake Section */}
      <section
        ref={bookingSectionRef}
        id="book-brownjnr"
        className="lv-stagger-in rounded-[28px] bg-[var(--founder-surface)] border border-[var(--founder-border)] p-6 sm:p-8 space-y-6"
      >
        <div className="space-y-1.5">
          <p className="text-[11px] font-mono font-bold uppercase tracking-[0.14em] text-[var(--founder-gold)]">
            {t('founder_booking_steps_title', 'Direct Booking & Inquiries')}
          </p>
          <h2 className="font-editorial text-2xl sm:text-[26px] font-bold text-[var(--founder-text)]">
            {t('booking_section_title', 'Book John Innocent George')}
          </h2>
          <p className="text-xs sm:text-sm text-[var(--founder-muted)] max-w-2xl">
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
              className="p-4 rounded-2xl bg-[var(--founder-surface-2)] border border-[var(--founder-border)] space-y-1.5"
            >
              <span className="text-xs font-mono font-bold text-[var(--founder-gold)] tabular-nums">
                {item.step}
              </span>
              <h3 className="text-xs sm:text-sm font-bold text-[var(--founder-text)]">
                {isNy ? item.titleNy : item.titleEn}
              </h3>
              <p className="text-xs text-[var(--founder-muted)] leading-relaxed">
                {isNy ? item.descNy : item.descEn}
              </p>
            </div>
          ))}
        </div>

        {submittedBooking ? (
          <div className="p-6 rounded-2xl bg-[var(--founder-surface-2)] border border-[var(--founder-gold)]/50 space-y-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-6 h-6 text-[var(--founder-gold)] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="text-base font-bold text-[var(--founder-text)]">
                  {t('booking_success_title', 'Booking request received')}
                </h3>
                <p className="text-xs sm:text-sm text-[var(--founder-muted)] leading-relaxed">
                  {t(
                    'booking_success_body',
                    'Thank you. Your booking reference has been logged directly for John Innocent George (brownjnr). Expect a reply via email or phone.'
                  )}
                </p>
                <p className="text-xs font-mono text-[var(--founder-gold)] pt-1">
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
                className="lv-btn-press min-h-[44px] px-4 rounded-xl bg-[var(--founder-gold)] text-[var(--founder-gold-ink)] text-xs font-bold inline-flex items-center gap-2"
              >
                <Mail className="w-4 h-4" />
                <span>{isNy ? 'Tumizaninso kudzera pa Imelo' : 'Send Email Copy'}</span>
              </a>
              <button
                type="button"
                onClick={() => setSubmittedBooking(null)}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--founder-surface)] border border-[var(--founder-border)] text-xs font-semibold text-[var(--founder-text)] cursor-pointer"
              >
                {isNy ? 'Tumizani pempho lina' : 'Submit another booking'}
              </button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleBookingSubmit}
            className="space-y-4 pt-4 border-t border-[var(--founder-border)]"
          >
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
                  className="block text-xs font-semibold text-[var(--founder-text)]"
                >
                  {isNy ? 'Mtundu wa Ntchito' : 'Booking Type'} *
                </label>
                <select
                  id="booking-service"
                  value={serviceType}
                  onChange={(e) => setServiceType(e.target.value as BookingServiceType)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--founder-surface-2)] border border-[var(--founder-border-strong)] text-xs sm:text-sm text-[var(--founder-text)] focus:outline-none focus:border-[var(--founder-gold)]"
                >
                  {SERVICE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {isNy ? opt.labelNy : opt.labelEn}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-[var(--founder-muted)]">
                  {isNy ? selectedServiceInfo.summaryNy : selectedServiceInfo.summaryEn}
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="booking-name"
                  className="block text-xs font-semibold text-[var(--founder-text)]"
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
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--founder-surface-2)] border border-[var(--founder-border-strong)] text-xs sm:text-sm text-[var(--founder-text)] focus:outline-none focus:border-[var(--founder-gold)]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="booking-contact"
                  className="block text-xs font-semibold text-[var(--founder-text)]"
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
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--founder-surface-2)] border border-[var(--founder-border-strong)] text-xs sm:text-sm text-[var(--founder-text)] focus:outline-none focus:border-[var(--founder-gold)]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="booking-org"
                  className="block text-xs font-semibold text-[var(--founder-text)]"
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
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--founder-surface-2)] border border-[var(--founder-border-strong)] text-xs sm:text-sm text-[var(--founder-text)] focus:outline-none focus:border-[var(--founder-gold)]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="booking-date"
                  className="block text-xs font-semibold text-[var(--founder-text)]"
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
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--founder-surface-2)] border border-[var(--founder-border-strong)] text-xs sm:text-sm text-[var(--founder-text)] focus:outline-none focus:border-[var(--founder-gold)]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="booking-budget"
                  className="block text-xs font-semibold text-[var(--founder-text)]"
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
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--founder-surface-2)] border border-[var(--founder-border-strong)] text-xs sm:text-sm text-[var(--founder-text)] focus:outline-none focus:border-[var(--founder-gold)]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="booking-message"
                className="block text-xs font-semibold text-[var(--founder-text)]"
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
                className="w-full p-3.5 rounded-xl bg-[var(--founder-surface-2)] border border-[var(--founder-border-strong)] text-xs sm:text-sm text-[var(--founder-text)] focus:outline-none focus:border-[var(--founder-gold)]"
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <span className="text-[11px] text-[var(--founder-muted)]">
                {isNy
                  ? 'Pempho lanu limatumizidwa mwachindunji kwa John Innocent George (brownjnr).'
                  : 'Submitted directly to John Innocent George (brownjnr) & LOWERVIBE Media House.'}
              </span>
              <button
                type="submit"
                disabled={isSubmittingBooking}
                className="min-h-[46px] px-6 rounded-xl bg-[var(--founder-gold)] hover:brightness-95 text-[var(--founder-gold-ink)] text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shadow-sm"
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
