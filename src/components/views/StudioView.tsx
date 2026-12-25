import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlignLeft,
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  BarChart3,
  Bell,
  BellRing,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Disc3,
  DollarSign,
  Download,
  Edit3,
  ExternalLink,
  FileAudio,
  Heart,
  Image as ImageIcon,
  Info,
  Loader2,
  Lock,
  Mic2,
  Music,
  Pause,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Share2,
  ShieldCheck,
  Trash2,
  UploadCloud,
  Wallet,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../../services/firebase';
import { useAuth } from '../../context/AuthContext';
import { useAudio } from '../../context/AudioContext';
import { useLanguage } from '../../context/LanguageContext';
import { useNotifications } from '../../context/NotificationContext';
import { useRouter } from '../../context/RouterContext';
import { useToast } from '../../context/ToastContext';
import {
  ExtractedAudioMetadata,
  probeAudioUrlMetadata,
  saveAudioBlob,
} from '../../services/audioStorage';
import {
  compressImage,
  deleteUploadedStoragePaths,
  ResumableUploadController,
  uploadCompressedAvatar,
  uploadCompressedCoverBanner,
  uploadTrackCoverArtwork,
  uploadValidatedTrackAudio,
  validateTrack,
} from '../../services/uploadService';
import { clearCachedTrackLyrics, syncArtistLyricsToBeat } from '../../services/lyricsService';
import { verifyServerToken } from '../../services/payoutTokenService';
import { PayoutProviderType, Track } from '../../types';
import { DEFAULT_ARTWORK_SVG, DEFAULT_AVATAR_SVG, DEFAULT_BANNER_SVG, LOWERVIBE_ICON_ARTWORK } from '../../utils/artworkFallback';
import {
  ARTIST_AUTO_APPROVAL_DELAY_MS,
  ArtistCompletenessFieldKey,
  evaluateArtistApplicationCompleteness,
  formatRemainingCountdown,
  isRealUploadedAvatarUrl,
  resolveAutoApproveAtMillis,
  resolveDemoUrlFromApplication,
} from '../../utils/artistApplicationUtils';
import { formatTime, sumTracksDurationSeconds } from '../../utils/formatters';
import { normalizeGenreCategory, translateGenreCategory } from '../../utils/genreCategories';
import { triggerHaptic } from '../../utils/haptics';
import { parseLrc } from '../../utils/lrcParser';
import { isRunningInsideNativeAndroidApk } from '../../services/nativeAndroidBridge';
import { openPwaInstallPrompt } from '../../utils/pwaManifest';
import { CatalogRuntimeBadge } from '../common/CatalogRuntimeBadge';
import { GenreSelectOrCustom } from '../common/GenreSelectOrCustom';
import { MoodSelectOrCustom } from '../common/MoodSelectOrCustom';
import { RegionSelect } from '../common/RegionSelect';
import { VerifiedArtistBadge } from '../common/VerifiedArtistBadge';
import { AlbumUploadForm } from '../studio/AlbumUploadForm';
import { CountUpValue } from '../studio/CountUpValue';
import { StudioSongEarningsPanel } from '../studio/StudioSongEarningsPanel';
import { StudioStatsTab } from '../studio/StudioStatsTab';
import { StudioWithdrawalsTab } from '../studio/StudioWithdrawalsTab';
import { useStudioLiveTrackMetrics } from '../studio/useStudioLiveTrackMetrics';

type StudioTab = 'overview' | 'upload' | 'tracks' | 'analytics' | 'monetization' | 'withdrawals';

function isValidHttpsUrl(val: string): boolean {
  try {
    const parsed = new URL(val.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function normalizeSafeHttpUrl(raw?: string): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
  } catch {}
  return null;
}

export const StudioView: React.FC<{ onOpenTrackDetails: (track: Track) => void }> = ({
  onOpenTrackDetails,
}) => {
  const {
    currentUser,
    isAdmin,
    isArtist,
    applications,
    submitArtistApplication,
    checkAutoApprovalNow,
    refreshUserProfile,
    updateCurrentUser,
    requireReauth,
  } = useAuth();
  const {
    tracks,
    albums,
    artists,
    currentTrack,
    isPlaying,
    playTrack,
    playTrackList,
    togglePlayPause,
    saveNewTrack,
    updateArtistProfile,
    updateTrack,
    deleteTrack,
    toggleDraftTrack,
    updateAlbum,
    deleteAlbum,
    upsertGenre,
    monetizationConfig,
    payoutMethods,
    payoutRequests,
    requestArtistMonetization,
    addPayoutMethod,
    removePayoutMethod,
    setDefaultPayoutMethod,
    submitPayoutRequest,
    setActiveDetailTrack,
    setActiveShareTrack,
  } = useAudio();
  const {
    notifications,
    isNotificationRead,
    markAsRead,
    sendNotification,
    pushTransientBanner,
    clearTransientBanner,
  } = useNotifications();
  const { navigate, searchParams } = useRouter();
  const { showToast } = useToast();
  const { language, t: translate } = useLanguage();

  const [activeTab, setActiveTab] = useState<StudioTab>('overview');
  const [notice, setNotice] = useState<{ text: string; type: 'ok' | 'err' } | null>(null);
  const [earningsRefreshKey, setEarningsRefreshKey] = useState(0);
  const [isRefreshingEarnings, setIsRefreshingEarnings] = useState(false);
  const [publishedCelebrationTrack, setPublishedCelebrationTrack] = useState<Track | null>(null);
  const [showRealPlaysTooltip, setShowRealPlaysTooltip] = useState(false);
  const [isPayoutNotifOpen, setIsPayoutNotifOpen] = useState(false);
  const payoutNotifPopoverRef = useRef<HTMLDivElement | null>(null);
  const prevPayoutStatusMapRef = useRef<Record<string, string>>({});
  const payoutInitializedRef = useRef(false);
  const notifiedTransitionKeysRef = useRef<Set<string>>(new Set());
  const showNotice = (text: string, type: 'ok' | 'err' = 'ok') => {
    setNotice({ text, type });
    window.setTimeout(() => setNotice(null), 5000);
  };

  // Detect live Firestore withdrawal status changes (e.g. Processing -> Paid) and push to NotificationProvider
  useEffect(() => {
    if (!currentUser) {
      prevPayoutStatusMapRef.current = {};
      payoutInitializedRef.current = false;
      return;
    }

    const myRequests = payoutRequests.filter(
      (r) => !r.userId || r.userId === currentUser.id
    );

    if (!payoutInitializedRef.current) {
      const initialMap: Record<string, string> = {};
      myRequests.forEach((r) => {
        initialMap[r.id] = r.status;
      });
      prevPayoutStatusMapRef.current = initialMap;
      if (myRequests.length > 0) {
        payoutInitializedRef.current = true;
      }
      return;
    }

    const formatStatus = (s: string) => {
      switch (s) {
        case 'paid':
          return 'Paid';
        case 'processing':
          return 'Processing';
        case 'failed':
          return 'Failed';
        default:
          return 'Awaiting Review';
      }
    };

    const nextMap: Record<string, string> = { ...prevPayoutStatusMapRef.current };
    for (const req of myRequests) {
      const prevStatus = prevPayoutStatusMapRef.current[req.id];
      if (prevStatus && prevStatus !== req.status) {
        const transitionKey = `${req.id}:${req.status}`;
        const alreadyInProvider = notifications.some(
          (n) =>
            n.type === 'withdrawal_status' &&
            n.payoutRequestId === req.id &&
            n.payoutStatus === req.status
        );
        if (!notifiedTransitionKeysRef.current.has(transitionKey) && !alreadyInProvider) {
          notifiedTransitionKeysRef.current.add(transitionKey);
          const amountText = `${(req.netAmountMwk || req.grossAmountMwk || 0).toLocaleString()} MWK`;
          const tokenText = req.payoutToken ? ` (${req.payoutToken})` : '';
          void sendNotification({
            userId: currentUser.id,
            userEmail: currentUser.email,
            type: 'withdrawal_status',
            title:
              req.status === 'paid'
                ? 'Withdrawal Paid'
                : req.status === 'processing'
                ? 'Withdrawal Processing'
                : req.status === 'failed'
                ? 'Withdrawal Failed'
                : 'Withdrawal Updated',
            message: `${amountText} payout${tokenText} moved from ${formatStatus(prevStatus)} to ${formatStatus(req.status)}.`,
            actionRoute: '/artistcreator?tab=withdrawals',
            payoutRequestId: req.id,
            payoutStatus: req.status,
          });
        }
      }
      nextMap[req.id] = req.status;
    }
    prevPayoutStatusMapRef.current = nextMap;
  }, [payoutRequests, currentUser, notifications, sendNotification]);

  const withdrawalNotifications = useMemo(
    () =>
      notifications.filter(
        (n) => n.type === 'withdrawal_status' || n.actionRoute?.includes('tab=withdrawals')
      ),
    [notifications]
  );

  const unreadWithdrawalNotifs = useMemo(
    () => withdrawalNotifications.filter((n) => !isNotificationRead(n)),
    [withdrawalNotifications, isNotificationRead]
  );

  const latestWithdrawalNotif = unreadWithdrawalNotifs[0] || withdrawalNotifications[0] || null;
  const activeProcessingCount = useMemo(
    () =>
      payoutRequests.filter(
        (r) =>
          (!currentUser || !r.userId || r.userId === currentUser.id) &&
          (r.status === 'processing' || r.status === 'awaiting_review')
      ).length,
    [payoutRequests, currentUser]
  );

  useEffect(() => {
    if (!isPayoutNotifOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        payoutNotifPopoverRef.current &&
        !payoutNotifPopoverRef.current.contains(e.target as Node)
      ) {
        setIsPayoutNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isPayoutNotifOpen]);

  const handleOpenWithdrawalsFromAlert = async () => {
    setIsPayoutNotifOpen(false);
    setActiveTab('withdrawals');
    for (const item of unreadWithdrawalNotifs) {
      await markAsRead(item.id);
    }
  };

  // Listener -> Artist application inputs (100% data required for 5-hour automatic approval)
  const [upgradeStageName, setUpgradeStageName] = useState(currentUser?.name || '');
  const [upgradeLegalName, setUpgradeLegalName] = useState(currentUser?.name || '');
  const [upgradePrimaryGenre, setUpgradePrimaryGenre] = useState(
    currentUser?.preferredGenres?.[0] || 'Afro-Fusion'
  );
  const [upgradeCountry, setUpgradeCountry] = useState(currentUser?.country || 'Global');
  const [upgradeCity, setUpgradeCity] = useState(currentUser?.city || '');
  const [upgradeDemoUrl, setUpgradeDemoUrl] = useState('');
  const [upgradeBio, setUpgradeBio] = useState(currentUser?.bio || '');
  const [upgradeAvatarUrl, setUpgradeAvatarUrl] = useState(currentUser?.avatar || '');
  const [upgradeRightsConfirmed, setUpgradeRightsConfirmed] = useState(false);
  const [isSubmittingApplication, setIsSubmittingApplication] = useState(false);
  const [isRefreshingApprovalStatus, setIsRefreshingApprovalStatus] = useState(false);
  const [isUploadingUpgradeAvatar, setIsUploadingUpgradeAvatar] = useState(false);
  const [upgradeAvatarProgress, setUpgradeAvatarProgress] = useState(0);
  const upgradeAvatarInputRef = useRef<HTMLInputElement | null>(null);
  const prefilledAppKeyRef = useRef<string>('');
  const autoCheckTriggeredRef = useRef<string>('');
  const [nowTickMs, setNowTickMs] = useState(() => Date.now());

  const activePendingApp = useMemo(() => {
    if (!currentUser) return undefined;
    const fromCollection = applications.find(
      (a) => a.userId === currentUser.id && a.status === 'pending'
    );
    if (fromCollection && currentUser.artistApplication?.id === fromCollection.id) {
      return { ...currentUser.artistApplication, ...fromCollection };
    }
    return fromCollection || currentUser.artistApplication;
  }, [applications, currentUser]);

  const pendingAppCompleteness = useMemo(
    () => evaluateArtistApplicationCompleteness(activePendingApp, currentUser?.avatar),
    [activePendingApp, currentUser?.avatar]
  );

  const formCompleteness = useMemo(
    () =>
      evaluateArtistApplicationCompleteness(
        {
          stageName: upgradeStageName,
          legalName: upgradeLegalName,
          country: upgradeCountry,
          city: upgradeCity,
          primaryGenre: upgradePrimaryGenre,
          bio: upgradeBio,
          avatarUrl: upgradeAvatarUrl || currentUser?.avatar || '',
          demoUrl: upgradeDemoUrl,
          rightsConfirmed: upgradeRightsConfirmed,
        },
        currentUser?.avatar
      ),
    [
      upgradeStageName,
      upgradeLegalName,
      upgradeCountry,
      upgradeCity,
      upgradePrimaryGenre,
      upgradeBio,
      upgradeAvatarUrl,
      upgradeDemoUrl,
      upgradeRightsConfirmed,
      currentUser?.avatar,
    ]
  );

  useEffect(() => {
    if (!currentUser) return;
    const key = `${currentUser.id}:${activePendingApp?.id || 'draft'}`;
    if (prefilledAppKeyRef.current === key) return;
    prefilledAppKeyRef.current = key;
    if (activePendingApp?.stageName) setUpgradeStageName(activePendingApp.stageName);
    else if (currentUser.name) setUpgradeStageName(currentUser.name);
    if (activePendingApp?.legalName) setUpgradeLegalName(activePendingApp.legalName);
    else if (currentUser.name) setUpgradeLegalName(currentUser.name);
    if (activePendingApp?.primaryGenre) setUpgradePrimaryGenre(activePendingApp.primaryGenre);
    if (activePendingApp?.country) setUpgradeCountry(activePendingApp.country);
    if (activePendingApp?.city) setUpgradeCity(activePendingApp.city);
    const existingDemo = resolveDemoUrlFromApplication(activePendingApp);
    if (existingDemo) setUpgradeDemoUrl(existingDemo);
    if (activePendingApp?.bio) setUpgradeBio(activePendingApp.bio);
    else if (currentUser.bio) setUpgradeBio(currentUser.bio);
    if (isRealUploadedAvatarUrl(activePendingApp?.avatarUrl)) {
      setUpgradeAvatarUrl(activePendingApp!.avatarUrl);
    } else if (isRealUploadedAvatarUrl(currentUser.avatar)) {
      setUpgradeAvatarUrl(currentUser.avatar);
    }
  }, [currentUser, activePendingApp]);

  useEffect(() => {
    if (
      !currentUser ||
      isArtist ||
      currentUser.applicationStatus !== 'pending' ||
      !pendingAppCompleteness.isComplete
    ) {
      return;
    }
    setNowTickMs(Date.now());
    const intervalId = window.setInterval(() => {
      const now = Date.now();
      setNowTickMs(now);
      const dueMs = resolveAutoApproveAtMillis(activePendingApp);
      if (dueMs > 0 && now >= dueMs && autoCheckTriggeredRef.current !== (activePendingApp?.id || 'pending')) {
        autoCheckTriggeredRef.current = activePendingApp?.id || 'pending';
        void checkAutoApprovalNow();
      }
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, [
    currentUser,
    isArtist,
    pendingAppCompleteness.isComplete,
    activePendingApp,
    checkAutoApprovalNow,
  ]);

  // Strict owner-only creator artist profile resolution matching ownerId (or legacy ownerUserId)
  const currentArtist = useMemo(() => {
    if (!currentUser) return null;
    const ownedByOwnerId = artists.find((a) => a.ownerId === currentUser.id);
    if (ownedByOwnerId) return ownedByOwnerId;

    const ownedByLegacy = artists.find(
      (a) =>
        !a.ownerId &&
        (a.ownerUserId === currentUser.id || a.claimedByUserId === currentUser.id)
    );
    if (ownedByLegacy) return ownedByLegacy;

    if (currentUser.artistId) {
      const byId = artists.find(
        (a) =>
          a.id === currentUser.artistId &&
          !a.ownerId &&
          !a.ownerUserId &&
          !a.claimedByUserId
      );
      if (byId) return byId;
    }
    return null;
  }, [artists, currentUser]);

  const isVerifiedStudioOwner = Boolean(
    currentUser &&
      currentArtist &&
      (currentArtist.ownerId
        ? currentArtist.ownerId === currentUser.id
        : currentArtist.ownerUserId === currentUser.id ||
          currentArtist.claimedByUserId === currentUser.id ||
          (!currentArtist.ownerUserId &&
            !currentArtist.claimedByUserId &&
            currentUser.artistId === currentArtist.id))
  );

  // Sync deep-link shortcuts (?tab=withdrawals or ?view=artist-page from Artist WebApp)
  useEffect(() => {
    const requestedTab = searchParams.get('tab');
    const validTabs: StudioTab[] = [
      'overview',
      'upload',
      'tracks',
      'analytics',
      'monetization',
      'withdrawals',
    ];
    if (requestedTab && validTabs.includes(requestedTab as StudioTab)) {
      setActiveTab(requestedTab as StudioTab);
    }
    if (searchParams.get('view') === 'artist-page' && currentArtist) {
      navigate(`/artists/${currentArtist.slug || currentArtist.id}?standalone=artist`, {
        replace: true,
      });
    }
  }, [searchParams, currentArtist, navigate]);

  const myPayoutMethods = useMemo(() => {
    if (!currentUser) return [];
    return payoutMethods.filter((m) => m.userId === currentUser.id);
  }, [payoutMethods, currentUser]);

  const myPayoutRequests = useMemo(() => {
    if (!currentUser) return [];
    return payoutRequests.filter((r) => r.userId === currentUser.id);
  }, [payoutRequests, currentUser]);

  // Owner-only artist profile editor & photo upload state
  const [isEditingArtistProfile, setIsEditingArtistProfile] = useState(false);
  const [artistEditName, setArtistEditName] = useState('');
  const [artistEditCity, setArtistEditCity] = useState('');
  const [artistEditCountry, setArtistEditCountry] = useState('Global');
  const [artistEditBio, setArtistEditBio] = useState('');
  const [artistEditInstagram, setArtistEditInstagram] = useState('');
  const [artistEditTiktok, setArtistEditTiktok] = useState('');
  const [artistEditYoutube, setArtistEditYoutube] = useState('');
  const [isSavingArtistProfile, setIsSavingArtistProfile] = useState(false);
  const [artistProfileError, setArtistProfileError] = useState<string | null>(null);
  const artistAvatarInputRef = useRef<HTMLInputElement | null>(null);
  const artistBannerInputRef = useRef<HTMLInputElement | null>(null);
  const [isUploadingArtistAvatar, setIsUploadingArtistAvatar] = useState(false);
  const [isUploadingArtistBanner, setIsUploadingArtistBanner] = useState(false);
  const [artistAvatarProgress, setArtistAvatarProgress] = useState(0);
  const [artistBannerProgress, setArtistBannerProgress] = useState(0);
  const [optimisticArtistAvatar, setOptimisticArtistAvatar] = useState<string | null>(null);
  const [optimisticArtistBanner, setOptimisticArtistBanner] = useState<string | null>(null);

  const myTracks = useMemo(() => {
    if (!currentUser) return [];
    const artistId = currentArtist?.id;
    return tracks.filter(
      (t) =>
        t.uploadedByUserId === currentUser.id ||
        (Boolean(artistId) &&
          t.artistId === artistId &&
          (!t.uploadedByUserId || t.uploadedByUserId === currentUser.id))
    );
  }, [tracks, currentArtist?.id, currentUser]);

  const myAlbums = useMemo(() => {
    if (!currentUser) return [];
    const artistId = currentArtist?.id;
    return albums.filter(
      (a) =>
        a.uploadedByUserId === currentUser.id ||
        (Boolean(artistId) && a.artistId === artistId)
    );
  }, [albums, currentArtist?.id, currentUser]);

  // Strict Monetization Gate
  const monetizationStatus = currentArtist?.monetizationStatus || 'locked';
  const isMonetized = Boolean(
    currentArtist &&
      currentArtist.isMonetized === true &&
      monetizationStatus === 'approved'
  );

  // Real-time Firestore playback metrics & per-track earnings shared across Studio
  const liveTrackMetrics = useStudioLiveTrackMetrics({
    artistId: currentArtist?.id,
    userId: currentUser?.id,
    isMonetized,
    ratePerPlayMwk: monetizationConfig.ratePerPlayMwk,
    fallbackTracks: myTracks,
  });

  const publishedTracks = useMemo(
    () =>
      (liveTrackMetrics.songs.length > 0 ? liveTrackMetrics.songs.map((s) => s.track) : myTracks).filter(
        (t) => !t.isDraft && !t.isDeranked
      ),
    [liveTrackMetrics.songs, myTracks]
  );

  const totalPlays = liveTrackMetrics.isSynced
    ? liveTrackMetrics.totalLivePlays
    : myTracks.reduce((sum, t) => sum + (t.plays || 0), 0);

  const totalLikes = liveTrackMetrics.isSynced
    ? liveTrackMetrics.totalLikes
    : myTracks.reduce((sum, t) => sum + (t.likes || 0), 0);

  const activeStrikes = currentArtist?.copyrightStrikes || 0;
  const followersCount = currentArtist?.followersCount || 0;

  const eligibilityChecks = [
    {
      label: `Published tracks (${publishedTracks.length}/${monetizationConfig.requiredPublishedTracks})`,
      met: publishedTracks.length >= monetizationConfig.requiredPublishedTracks,
      current: publishedTracks.length,
      target: monetizationConfig.requiredPublishedTracks,
    },
    {
      label: `Real plays (${totalPlays.toLocaleString()}/${monetizationConfig.requiredPlays30d.toLocaleString()})`,
      met: totalPlays >= monetizationConfig.requiredPlays30d,
      current: totalPlays,
      target: monetizationConfig.requiredPlays30d,
    },
    {
      label: `Followers (${followersCount}/${monetizationConfig.requiredFollowers})`,
      met: followersCount >= monetizationConfig.requiredFollowers,
      current: followersCount,
      target: monetizationConfig.requiredFollowers,
    },
    {
      label: `Zero active copyright strikes (${activeStrikes}/${monetizationConfig.maxActiveStrikes})`,
      met: activeStrikes <= monetizationConfig.maxActiveStrikes,
      current: activeStrikes <= monetizationConfig.maxActiveStrikes ? 1 : 0,
      target: 1,
    },
  ];
  const allEligible = eligibilityChecks.every((c) => c.met);

  // ================== 3-STEP UPLOAD WIZARD STATE ==================
  const [uploadMode, setUploadMode] = useState<'single' | 'album'>('single');
  const [uploadStep, setUploadStep] = useState<1 | 2 | 3>(1);
  const [confirmDeleteAlbumId, setConfirmDeleteAlbumId] = useState<string | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioUrlInput, setAudioUrlInput] = useState('');
  const [extractedMeta, setExtractedMeta] = useState<ExtractedAudioMetadata | null>(null);
  const [probedUrlDuration, setProbedUrlDuration] = useState<number | null>(null);
  const [duplicateAudioMatch, setDuplicateAudioMatch] = useState<Track | null>(null);
  const [isAnalyzingAudio, setIsAnalyzingAudio] = useState(false);

  const [coverBlob, setCoverBlob] = useState<Blob | null>(null);
  const [coverPreview, setCoverPreview] = useState<string>('');
  const [coverOriginalName, setCoverOriginalName] = useState<string>('cover.webp');
  const [coverContentType, setCoverContentType] = useState<string>('image/webp');
  const [coverCompressionNote, setCoverCompressionNote] = useState<string>('');
  const [coverError, setCoverError] = useState<string | null>(null);
  const [artworkNoLogoConfirmed, setArtworkNoLogoConfirmed] = useState(false);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);

  const [title, setTitle] = useState('');
  const [genre, setGenre] = useState('Afro-Fusion');
  const [region, setRegion] = useState(currentUser?.country || 'Global');
  const [mood, setMood] = useState('');
  const [bpm, setBpm] = useState('');
  const [lyrics, setLyrics] = useState('');
  const [detectedSongLanguage, setDetectedSongLanguage] = useState<string | null>(null);
  const [isRecognizingLyrics, setIsRecognizingLyrics] = useState(false);
  const [story, setStory] = useState('');

  const [isUploading, setIsUploading] = useState(false);
  const [isUploadPaused, setIsUploadPaused] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStatusText, setUploadStatusText] = useState('');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const activeUploadControllerRef = useRef<ResumableUploadController | null>(null);

  // ================== TRACKS SEARCH / SORT / EDIT / DELETE STATE ==================
  const [tracksSearchQuery, setTracksSearchQuery] = useState('');
  const [tracksSortBy, setTracksSortBy] = useState<'newest' | 'plays' | 'earnings'>('newest');
  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editGenre, setEditGenre] = useState('');
  const [editMood, setEditMood] = useState('');
  const [editStory, setEditStory] = useState('');
  const [editLyrics, setEditLyrics] = useState('');
  const [isDetectingEditLyrics, setIsDetectingEditLyrics] = useState(false);
  const [savingTrackId, setSavingTrackId] = useState<string | null>(null);
  const [togglingTrackId, setTogglingTrackId] = useState<string | null>(null);
  const [deletingTrackId, setDeletingTrackId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // ================== MONETIZATION / PAYOUTS STATE ==================
  const [termsAcceptedForMonetization, setTermsAcceptedForMonetization] = useState(false);
  const [isRequestingMonetization, setIsRequestingMonetization] = useState(false);

  const [pmType, setPmType] = useState<PayoutProviderType>('airtel_money');
  const [pmIdentifier, setPmIdentifier] = useState('');
  const [pmHolderName, setPmHolderName] = useState(currentUser?.name || '');
  const [isAddingPm, setIsAddingPm] = useState(false);

  const [selectedPmId, setSelectedPmId] = useState('');
  const [withdrawAmountMwk, setWithdrawAmountMwk] = useState('');
  const [isSubmittingWithdraw, setIsSubmittingWithdraw] = useState(false);

  // Compute real earnings ONLY when isMonetized === true
  const computedEarningsMwk = isMonetized
    ? Math.round(totalPlays * monetizationConfig.ratePerPlayMwk)
    : 0;
  const withdrawnOrPendingMwk = myPayoutRequests
    .filter((r) => r.status !== 'failed')
    .reduce((sum, r) => sum + (r.grossAmountMwk || 0), 0);
  const availableBalanceMwk = isMonetized
    ? Math.max(0, computedEarningsMwk - withdrawnOrPendingMwk)
    : 0;

  const monthlyEarningsChart = useMemo(() => {
    if (!isMonetized) return [];
    const currentMonth = new Date().toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
    return [{ month: currentMonth, mwk: computedEarningsMwk }];
  }, [isMonetized, computedEarningsMwk]);

  const handleRefreshEarnings = async () => {
    setIsRefreshingEarnings(true);
    try {
      if (currentArtist?.id) {
        await getDoc(doc(db, 'artists', currentArtist.id)).catch(() => {});
      }
      setEarningsRefreshKey((k) => k + 1);
      showNotice('Total earnings refreshed.');
    } finally {
      window.setTimeout(() => setIsRefreshingEarnings(false), 320);
    }
  };

  const runBeatSyncForLyrics = async (
    targetFile: File | null,
    targetUrl: string,
    metaOverride: ExtractedAudioMetadata | null
  ): Promise<void> => {
    const cleanText = lyrics.trim();
    if (!cleanText) {
      showNotice(
        'Write your real lyrics first so LOWERVIBE can detect where the beat starts and sync them.',
        'err'
      );
      return;
    }
    if (!targetFile && !targetUrl) {
      showNotice(
        'Add an audio file or stream link first.',
        'err'
      );
      return;
    }

    setIsRecognizingLyrics(true);
    try {
      const res = await syncArtistLyricsToBeat({
        lyrics: cleanText,
        audioFile: targetFile,
        audioUrl: targetFile ? undefined : targetUrl,
        title: title.trim() || targetFile?.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim(),
        artistName: currentArtist?.name || currentUser?.name,
        durationSeconds: metaOverride?.durationSeconds || probedUrlDuration || 0,
      });
      setLyrics(res.rawLyrics);
      setDetectedSongLanguage(res.detectedLanguage);
      const beatLabel = formatTime(Math.round(res.beatStartSeconds));
      const vocalLabel = formatTime(Math.round(res.vocalStartSeconds));
      showNotice(
        `Lyrics synced to beat (${beatLabel} · Vocals ${vocalLabel}).`
      );
    } catch (err) {
      showNotice(
        err instanceof Error
          ? err.message
          : 'Could not sync lyrics to beat right now.',
        'err'
      );
    } finally {
      setIsRecognizingLyrics(false);
    }
  };

  // Handlers
  const handleAudioFile = async (file: File) => {
    setUploadError(null);
    setDuplicateAudioMatch(null);
    setExtractedMeta(null);
    setDetectedSongLanguage(null);
    setAudioFile(null);
    setIsAnalyzingAudio(true);
    try {
      const validated = await validateTrack(file);
      setAudioFile(validated.file);
      setExtractedMeta(validated.metadata);
      if (validated.metadata.bpm && (!bpm.trim() || bpm === '110')) {
        setBpm(String(validated.metadata.bpm));
      }
      if (!title.trim()) {
        setTitle(file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim());
      }
      const dup = tracks.find(
        (t) =>
          t.audioChecksum &&
          validated.metadata.audioChecksum &&
          t.audioChecksum === validated.metadata.audioChecksum
      );
      if (dup) {
        setDuplicateAudioMatch(dup);
      }
    } catch (err) {
      setAudioFile(null);
      setUploadError(
        err instanceof Error
          ? err.message
          : 'Could not verify audio file.'
      );
    } finally {
      setIsAnalyzingAudio(false);
    }
  };

  const handleCoverFile = async (file: File) => {
    setCoverError(null);
    try {
      const compressed = await compressImage(file, 'cover');
      if (coverPreview && coverPreview.startsWith('blob:')) {
        URL.revokeObjectURL(coverPreview);
      }
      setCoverBlob(compressed.blob);
      setCoverPreview(compressed.previewUrl);
      setCoverOriginalName(file.name);
      setCoverContentType(compressed.contentType || 'image/webp');
      const kb = Math.max(1, Math.round(compressed.compressedBytes / 1024));
      setCoverCompressionNote(
        `${compressed.width}×${compressed.height} · ${kb} KB compressed`
      );
    } catch (err) {
      setCoverError(
        err instanceof Error
          ? err.message
          : 'Upload a clear cover photo (at least 200 × 200 px).'
      );
    }
  };

  const resetUploadWizard = () => {
    if (coverPreview && coverPreview.startsWith('blob:')) {
      URL.revokeObjectURL(coverPreview);
    }
    setUploadStep(1);
    setAudioFile(null);
    setAudioUrlInput('');
    setExtractedMeta(null);
    setProbedUrlDuration(null);
    setDuplicateAudioMatch(null);
    setCoverBlob(null);
    setCoverPreview('');
    setCoverContentType('image/webp');
    setCoverCompressionNote('');
    setCoverError(null);
    setArtworkNoLogoConfirmed(false);
    setRightsConfirmed(false);
    setTitle('');
    setMood('');
    setBpm('');
    setLyrics('');
    setDetectedSongLanguage(null);
    setIsRecognizingLyrics(false);
    setStory('');
    setUploadProgress(0);
    setIsUploadPaused(false);
    setUploadStatusText('');
    setUploadError(null);
    activeUploadControllerRef.current = null;
  };

  const handlePublishOrDraft = async (saveAsDraft: boolean) => {
    if (!currentUser) return;
    setUploadError(null);

    if (!audioFile && !isValidHttpsUrl(audioUrlInput)) {
      setUploadError(
        'Select an audio file or provide a valid HTTPS audio link.'
      );
      setUploadStep(1);
      return;
    }
    if (!title.trim()) {
      setUploadError('Enter a track title.');
      setUploadStep(2);
      return;
    }
    if (coverBlob && !artworkNoLogoConfirmed) {
      setUploadError(
        'Please confirm the cover artwork checkbox.'
      );
      setUploadStep(2);
      return;
    }
    if (!rightsConfirmed) {
      setUploadError(
        'Please confirm that you own or control the audio rights.'
      );
      setUploadStep(2);
      return;
    }

    const trackId = `track-${Date.now()}`;
    const artistId = currentArtist?.id || currentUser.artistId || `artist-${currentUser.id.slice(0, 10)}`;
    const artistName = currentArtist?.name || currentUser.name;

    setIsUploading(true);
    setIsUploadPaused(false);
    setUploadProgress(5);

    try {
      let finalAudioUrl = audioUrlInput.trim();
      let storageAudioPath: string | undefined;
      let durationSeconds = extractedMeta?.durationSeconds || probedUrlDuration || 0;

      if (!finalAudioUrl && !audioFile) {
        throw new Error('No audio source selected.');
      }

      if (audioFile) {
        await saveAudioBlob(trackId, audioFile).catch(() => {});
      }

      // Guarantee canonical Firestore artist profile exists & is owner-linked before writing track
      try {
        const artistRef = doc(db, 'artists', artistId);
        const artistSnap = await getDoc(artistRef);
        if (!artistSnap.exists()) {
          const nowIso = new Date().toISOString();
          await setDoc(artistRef, {
            id: artistId,
            name: artistName,
            handle: `@${currentUser.username || artistName.toLowerCase().replace(/[^a-z0-9]/g, '') || 'artist'}`,
            country: currentUser.country || 'Global',
            city: currentUser.city || '',
            location: currentUser.city
              ? `${currentUser.city}, ${currentUser.country || 'Global'}`
              : currentUser.country || 'Global',
            genres: [genre || 'Afro-Fusion'],
            bio: currentUser.bio || '',
            avatar: currentArtist?.avatar || currentUser.avatar || DEFAULT_AVATAR_SVG,
            banner: currentArtist?.banner || '',
            followersCount: currentArtist?.followersCount || 0,
            likesCount: currentArtist?.likesCount || 0,
            likedByUserIds: [],
            monthlyListeners: currentArtist?.monthlyListeners || 0,
            verified: false,
            isCertified: false,
            isMonetized: false,
            monetizationStatus: 'locked',
            earningsBalanceMwk: 0,
            joinedDate: nowIso,
            socials: {},
            contactEmail: currentUser.email || '',
            ownerUserId: currentUser.id,
            claimedByUserId: currentUser.id,
          });
        }
      } catch (err) {
        console.warn('Artist profile preflight check:', err);
      }

      setUploadStatusText(
        coverBlob
          ? 'Uploading audio & compressed artwork...'
          : 'Uploading audio...'
      );
      let audioPct = audioFile ? 0 : 100;
      let coverPct = coverBlob ? 0 : 100;
      const syncCombinedProgress = () => {
        const combined = Math.round(audioPct * 0.72 + coverPct * 0.22);
        setUploadProgress(Math.max(5, Math.min(94, combined)));
      };

      const audioUploadPromise = audioFile
        ? uploadValidatedTrackAudio({
            ownerId: currentUser.id,
            trackId,
            file: audioFile,
            checksum: extractedMeta?.audioChecksum,
            onControllerReady: (controller) => {
              activeUploadControllerRef.current = controller;
            },
            onProgress: (snap) => {
              audioPct = snap.percent;
              setIsUploadPaused(snap.state === 'paused');
              setUploadStatusText(
                snap.state === 'paused'
                  ? 'Upload paused — tap Resume to continue'
                  : coverBlob
                  ? 'Uploading audio & compressed artwork...'
                  : 'Uploading audio...'
              );
              syncCombinedProgress();
            },
          })
        : Promise.resolve(null);

      const urlProbePromise =
        !audioFile && !durationSeconds && finalAudioUrl
          ? probeAudioUrlMetadata(finalAudioUrl).catch(() => null)
          : Promise.resolve(null);

      const coverUploadPromise = coverBlob
        ? uploadTrackCoverArtwork({
            ownerId: currentUser.id,
            trackId,
            blob: coverBlob,
            originalFilename: coverOriginalName,
            contentType: coverContentType,
            onProgress: (snap) => {
              coverPct = snap.percent;
              syncCombinedProgress();
            },
          })
        : Promise.resolve({
            downloadUrl: LOWERVIBE_ICON_ARTWORK,
            storagePath: undefined as string | undefined,
          });

      const [audioRes, probedRes, coverRes] = await Promise.all([
        audioUploadPromise,
        urlProbePromise,
        coverUploadPromise,
      ]);

      if (audioRes) {
        finalAudioUrl = audioRes.downloadUrl;
        storageAudioPath = audioRes.storagePath;
      } else if (probedRes) {
        durationSeconds = probedRes.durationSeconds;
      }

      let resolvedLyricsText = lyrics.trim();
      let resolvedSongLanguage = detectedSongLanguage || undefined;
      if (resolvedLyricsText && !parseLrc(resolvedLyricsText).isSynced && (audioFile || finalAudioUrl)) {
        setUploadStatusText(
          'Detecting beat start & syncing artist lyrics...'
        );
        try {
          const synced = await Promise.race([
            syncArtistLyricsToBeat({
              lyrics: resolvedLyricsText,
              audioFile: audioFile || undefined,
              audioUrl: !audioFile ? finalAudioUrl : undefined,
              title: title.trim(),
              artistName,
              durationSeconds,
            }),
            new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 12_000)),
          ]);
          if (synced?.rawLyrics) resolvedLyricsText = synced.rawLyrics;
          if (synced?.detectedLanguage) resolvedSongLanguage = synced.detectedLanguage;
        } catch {
          // Keep artist's original lyrics cleanly if sync times out
        }
      }

      setUploadStatusText('Saving track details...');
      setUploadProgress(96);
      const canonicalGenre = normalizeGenreCategory(genre);
      await upsertGenre(canonicalGenre, { region }).catch((err) => {
        console.warn('Genre catalog update skipped:', err);
      });

      const resolvedDuration = Math.max(1, Math.round(durationSeconds));
      const cleanBpm = bpm.trim()
        ? Math.max(40, Math.min(240, parseInt(bpm, 10) || 100))
        : extractedMeta?.bpm || 100;

      const cleanMood = mood.trim();
      const savedTrack = await saveNewTrack({
        id: trackId,
        title: title.trim(),
        artistId,
        artistName,
        artistAvatar: currentArtist?.avatar || currentUser.avatar || DEFAULT_AVATAR_SVG,
        coverArt: coverRes.downloadUrl || LOWERVIBE_ICON_ARTWORK,
        audioUrl: finalAudioUrl,
        storageAudioPath,
        ...(coverRes.storagePath ? { storageCoverPath: coverRes.storagePath } : {}),
        audioChecksum: extractedMeta?.audioChecksum,
        verifiedMetadata: true,
        uploadedByUserId: currentUser.id,
        artworkRightsConfirmed: true,
        synthPreset: 'rainy_rhodes',
        durationSeconds: resolvedDuration,
        metadata: {
          Duration: resolvedDuration,
          duration: resolvedDuration,
          durationFormatted: formatTime(resolvedDuration),
          bitrate: extractedMeta?.bitrateLabel,
          sampleRate: extractedMeta ? `${extractedMeta.sampleRate} Hz` : undefined,
          bitDepth: extractedMeta?.bitDepth,
          fileSize: extractedMeta?.fileSizeFormatted,
          audioFormat: extractedMeta?.audioFormat,
          bpm: cleanBpm,
          ...(resolvedSongLanguage ? { language: resolvedSongLanguage } : {}),
          checksum: extractedMeta?.audioChecksum,
          verifiedSource: storageAudioPath || audioFile ? 'cloud_media_storage' : 'https_stream',
        },
        genre: canonicalGenre,
        mood: cleanMood || undefined,
        region,
        vibeTags: [canonicalGenre, ...(cleanMood ? [cleanMood] : [])].filter(Boolean),
        bpm: cleanBpm,
        lyrics: resolvedLyricsText || undefined,
        story: story.trim() || undefined,
        downloadable: true,
        isCertified: false,
        isMaster24Bit: Boolean(extractedMeta?.isMaster24Bit),
        waveformData: extractedMeta?.waveformData,
        audioFormat: extractedMeta?.audioFormat,
        fileSize: extractedMeta?.fileSizeFormatted,
        bitrate: extractedMeta?.bitrateLabel,
        isDraft: saveAsDraft,
      });

      setUploadProgress(100);
      clearTransientBanner('transient-upload-failed');
      resetUploadWizard();
      setActiveTab('tracks');
      if (saveAsDraft) {
        showNotice('Saved as draft.');
        pushTransientBanner({
          id: 'transient-upload-completed',
          type: 'upload_completed',
          category: 'essential',
          title: 'Draft upload saved',
          message: `"${savedTrack.title}" finished processing and is saved as a draft.`,
          artworkUrl: savedTrack.coverArt,
        });
      } else {
        setPublishedCelebrationTrack(savedTrack);
        pushTransientBanner({
          id: 'transient-upload-completed',
          type: 'upload_completed',
          category: 'essential',
          title: 'Upload completed',
          message: `"${savedTrack.title}" finished processing and is ready to stream.`,
          artworkUrl: savedTrack.coverArt,
          actionLabel: 'View track',
          actionRoute: `/tracks/${savedTrack.id}`,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed.';
      setUploadError(msg);
      showNotice(msg, 'err');
      pushTransientBanner({
        id: 'transient-upload-failed',
        type: 'upload_failed',
        category: 'essential',
        title: 'Upload failed',
        message: msg,
        actionLabel: 'Retry',
        onAction: () => {
          clearTransientBanner('transient-upload-failed');
          void handlePublishOrDraft(saveAsDraft);
        },
      });
    } finally {
      activeUploadControllerRef.current = null;
      setIsUploadPaused(false);
      setIsUploading(false);
    }
  };

  const handleArtistAvatarUpload = async (file: File) => {
    if (!currentUser || !currentArtist || !isVerifiedStudioOwner) {
      const msg = 'Permission denied: only the artist profile owner can upload a profile photo.';
      setArtistProfileError(msg);
      showNotice(msg, 'err');
      return;
    }
    setArtistProfileError(null);
    setIsUploadingArtistAvatar(true);
    setArtistAvatarProgress(10);
    let localPreview: string | null = null;
    try {
      const uploaded = await uploadCompressedAvatar({
        userId: currentUser.id,
        artistId: currentArtist.id,
        file,
        onPreviewReady: (previewUrl) => {
          localPreview = previewUrl;
          setOptimisticArtistAvatar(previewUrl);
        },
        onProgress: (snap) => setArtistAvatarProgress(snap.percent),
      });
      const oldPath = currentArtist.storageAvatarPath;
      const res = await updateArtistProfile(currentArtist.id, {
        avatar: uploaded.downloadUrl,
        storageAvatarPath: uploaded.storagePath,
      });
      if (!res.success) {
        await deleteUploadedStoragePaths([uploaded.storagePath]).catch(() => {});
        setOptimisticArtistAvatar(null);
        const msg =
          res.error ||
          ('Could not save artist profile photo.');
        setArtistProfileError(msg);
        showNotice(msg, 'err');
        return;
      }
      if (oldPath && oldPath !== uploaded.storagePath) {
        deleteUploadedStoragePaths([oldPath]).catch(() => {});
      }
      setOptimisticArtistAvatar(null);
      showNotice('Artist profile photo updated.');
    } catch (err) {
      setOptimisticArtistAvatar(null);
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not upload artist profile photo.';
      setArtistProfileError(msg);
      showNotice(msg, 'err');
    } finally {
      if (localPreview) URL.revokeObjectURL(localPreview);
      setIsUploadingArtistAvatar(false);
      setArtistAvatarProgress(0);
    }
  };

  const handleArtistBannerUpload = async (file: File) => {
    if (!currentUser || !currentArtist || !isVerifiedStudioOwner) {
      const msg = 'Permission denied: only the artist profile owner can upload a cover photo.';
      setArtistProfileError(msg);
      showNotice(msg, 'err');
      return;
    }
    setArtistProfileError(null);
    setIsUploadingArtistBanner(true);
    setArtistBannerProgress(10);
    let localPreview: string | null = null;
    try {
      const uploaded = await uploadCompressedCoverBanner({
        userId: currentUser.id,
        artistId: currentArtist.id,
        file,
        onPreviewReady: (previewUrl) => {
          localPreview = previewUrl;
          setOptimisticArtistBanner(previewUrl);
        },
        onProgress: (snap) => setArtistBannerProgress(snap.percent),
      });
      const oldPath = currentArtist.storageBannerPath;
      const res = await updateArtistProfile(currentArtist.id, {
        banner: uploaded.downloadUrl,
        storageBannerPath: uploaded.storagePath,
      });
      if (!res.success) {
        await deleteUploadedStoragePaths([uploaded.storagePath]).catch(() => {});
        setOptimisticArtistBanner(null);
        const msg =
          res.error ||
          ('Could not save artist cover photo.');
        setArtistProfileError(msg);
        showNotice(msg, 'err');
        return;
      }
      if (oldPath && oldPath !== uploaded.storagePath) {
        deleteUploadedStoragePaths([oldPath]).catch(() => {});
      }
      setOptimisticArtistBanner(null);
      showNotice('Artist cover photo updated.');
    } catch (err) {
      setOptimisticArtistBanner(null);
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not upload artist cover photo.';
      setArtistProfileError(msg);
      showNotice(msg, 'err');
    } finally {
      if (localPreview) URL.revokeObjectURL(localPreview);
      setIsUploadingArtistBanner(false);
      setArtistBannerProgress(0);
    }
  };

  const handleDeleteTrackConfirm = async (track: Track) => {
    setDeletingTrackId(track.id);
    const res = await deleteTrack(track.id);
    setDeletingTrackId(null);
    if (!res.success) {
      showNotice(res.error || ('Could not delete track.'), 'err');
      return;
    }
    deleteUploadedStoragePaths([track.storageAudioPath, track.storageCoverPath]).catch(() => {});
    setConfirmDeleteId(null);
    showNotice(`Deleted "${track.title}".`);
  };

  const handleAddPayoutMethodSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await requireReauth(
      'Confirm it is you before adding a payout method.'
    );
    if (!ok) return;

    setIsAddingPm(true);
    const res = await addPayoutMethod({
      type: pmType,
      identifier: pmIdentifier,
      accountHolderName: pmHolderName,
      artistId: currentArtist?.id,
    });
    setIsAddingPm(false);
    if (res.success) {
      setPmIdentifier('');
      showNotice(
        isMonetized || allEligible
          ? 'Payout method accepted automatically.'
          : 'Payout method saved.'
      );
    } else {
      showNotice(res.error || ('Could not add payout method.'), 'err');
    }
  };

  const handleWithdrawSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentArtist) return;
    const amount = Number(withdrawAmountMwk);
    if (!Number.isFinite(amount) || amount < monetizationConfig.minWithdrawalMwk) {
      showNotice(
        `Minimum withdrawal is ${monetizationConfig.minWithdrawalMwk.toLocaleString()} MWK.`,
        'err'
      );
      return;
    }
    if (amount > availableBalanceMwk) {
      showNotice('Amount exceeds your available balance.', 'err');
      return;
    }
    const methodId =
      selectedPmId || myPayoutMethods.find((m) => m.isDefault)?.id || myPayoutMethods[0]?.id;
    if (!methodId) {
      showNotice('Add a payout method first.', 'err');
      return;
    }

    const ok = await requireReauth(
      'Confirm your identity before submitting a withdrawal.'
    );
    if (!ok) return;

    setIsSubmittingWithdraw(true);
    const res = await submitPayoutRequest({
      artistId: currentArtist.id,
      artistName: currentArtist.name,
      payoutMethodId: methodId,
      grossAmountMwk: amount,
    });
    setIsSubmittingWithdraw(false);
    if (res.success) {
      setWithdrawAmountMwk('');
      const tok = res.request?.payoutToken ? ` · Token ${res.request.payoutToken}` : '';
      showNotice(
        res.request?.settlementVerified
          ? `Withdrawal dispatched${tok}`
          : `Withdrawal verified & queued${tok}`
      );
    } else {
      showNotice(res.error || ('Withdrawal failed.'), 'err');
    }
  };

  // Sign-in required
  if (!currentUser) {
    return (
      <div className="max-w-xl mx-auto px-4 py-12 pb-6 text-center space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-[var(--surface)] border border-[var(--border)] flex items-center justify-center mx-auto text-[var(--accent-text)]">
          <Music className="w-8 h-8" />
        </div>
        <h1 className="text-2xl font-extrabold text-[var(--text)]">{translate('studio_signin_title')}</h1>
        <p className="text-sm text-[var(--text-muted)]">{translate('studio_signin_sub')}</p>
        <button
          type="button"
          onClick={() => navigate('/login')}
          className="px-6 py-3 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] font-bold text-sm cursor-pointer"
        >
          {translate('sign_in')}
        </button>
      </div>
    );
  }

  // Listener / Non-owner Artist Application Wait Page & 100% Data Submission Gate
  // Note: Admin role does NOT bypass artist ownership in Studio; admins manage platform moderation in /administrationside.
  if (!isArtist && !isVerifiedStudioOwner) {
    if (currentUser.applicationStatus === 'pending' && pendingAppCompleteness.isComplete) {
      const app = activePendingApp;
      const autoApproveAtMs = resolveAutoApproveAtMillis(app);
      const submittedMs =
        autoApproveAtMs > 0 ? autoApproveAtMs - ARTIST_AUTO_APPROVAL_DELAY_MS : 0;
      const elapsedMs =
        submittedMs > 0 ? Math.max(0, nowTickMs - submittedMs) : 0;
      const remainingMs =
        autoApproveAtMs > 0 ? Math.max(0, autoApproveAtMs - nowTickMs) : ARTIST_AUTO_APPROVAL_DELAY_MS;
      const isDueNow = autoApproveAtMs > 0 && remainingMs <= 0;
      const progressPct = isDueNow
        ? 100
        : Math.min(98, Math.max(6, Math.round((elapsedMs / ARTIST_AUTO_APPROVAL_DELAY_MS) * 100)));
      const countdownText = formatRemainingCountdown(remainingMs);
      const elapsedMinutes =
        submittedMs > 0 && Number.isFinite(submittedMs)
          ? Math.max(0, Math.floor((nowTickMs - submittedMs) / 60000))
          : null;
      const submittedRelative =
        elapsedMinutes === null
          ? 'Just submitted'
          : elapsedMinutes < 1
          ? 'Moments ago'
          : elapsedMinutes < 60
          ? `${elapsedMinutes} min ago`
          : `${Math.floor(elapsedMinutes / 60)} hr ago`;
      const safeDemoLink = normalizeSafeHttpUrl(resolveDemoUrlFromApplication(app));
      const locationSummary = [app?.city, app?.country].filter(Boolean).join(', ');

      const handleCheckApprovalStatus = async () => {
        if (isRefreshingApprovalStatus) return;
        triggerHaptic('tap');
        setIsRefreshingApprovalStatus(true);
        try {
          const autoApproved = await checkAutoApprovalNow();
          if (autoApproved) {
            showToast(
              'Your Creator Studio unlocked automatically!',
              'success'
            );
            return;
          }
          const updated = await refreshUserProfile();
          if (updated) {
            showToast(
              `Synced! Automatic Studio activation completes in ${countdownText}.`
            );
          } else {
            showToast(
              'Your 5-hour countdown is active — Studio will unlock automatically.'
            );
          }
        } finally {
          window.setTimeout(() => setIsRefreshingApprovalStatus(false), 350);
        }
      };

      return (
        <div className="max-w-2xl mx-auto px-4 py-8 pb-10 animate-fadeIn">
          <div className="rounded-[28px] bg-[var(--surface)] border border-[var(--border-strong)] p-6 sm:p-9 space-y-7 lv-fade-slide-up">
            {/* Concentric Animated Review Emblem */}
            <div className="text-center space-y-4">
              <div className="relative w-20 h-20 mx-auto flex items-center justify-center">
                <span
                  aria-hidden="true"
                  className="lv-review-ring absolute inset-0 rounded-3xl border-2 border-[var(--accent)]/45"
                />
                <div className="relative w-16 h-16 rounded-2xl bg-[var(--surface-2)] border border-[var(--border-strong)] flex items-center justify-center text-[var(--accent-text)] shadow-sm">
                  <Mic2 className="w-7 h-7" />
                </div>
              </div>

              <div className="space-y-2">
                <span className="text-[11px] font-mono font-semibold uppercase tracking-[0.14em] text-[var(--violet)] block">
                  {translate('studio_pending_badge')}
                </span>
                <h1 className="text-2xl sm:text-3xl font-extrabold font-heading text-[var(--text)] [text-wrap:balance]">
                  {isDueNow
                    ? 'Activating your Creator Studio...'
                    : 'Your 100% artist profile is in 5-hour auto-approval'}
                </h1>
                <p className="text-xs sm:text-sm text-[var(--text-muted)] max-w-lg mx-auto leading-relaxed">
                  {'Now that 100% of your artist details have been verified and received, LOWERVIBE will approve and unlock your Creator Studio automatically after 5 hours. Keep listening, liking, and saving playlists while the timer finishes.'}
                </p>
              </div>
            </div>

            {/* Live 5-Hour Auto-Approval Countdown */}
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs px-0.5">
                <span className="font-bold text-[var(--text)]">
                  {'5-Hour Auto-Approval Timer'}
                </span>
                <span className="font-mono text-xs font-bold text-[var(--accent-text)] tabular-nums">
                  {isDueNow
                    ? '00:00:00 · Ready'
                    : `${countdownText} · ${progressPct}%`}
                </span>
              </div>

              <div className="h-1.5 w-full rounded-full bg-[var(--surface-2)] border border-[var(--border)] overflow-hidden relative">
                <div
                  className="h-full rounded-full bg-[var(--accent)] transition-all duration-500"
                  style={{ width: `${progressPct}%` }}
                />
                <div
                  aria-hidden="true"
                  className="lv-review-bar absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/45 to-transparent"
                />
              </div>

              <div className="space-y-2.5 text-xs pt-1">
                <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[var(--surface-2)]/70 border border-[var(--border)]">
                  <div className="flex items-center gap-3 min-w-0">
                    <CheckCircle2 className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                    <div className="min-w-0">
                      <p className="font-bold text-[var(--text)] truncate">
                        {'1. 100% artist data collected'}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {'All 9 profile & rights requirements saved'}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-mono text-[var(--accent-text)] tabular-nums shrink-0">
                    100%
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--accent)]/45">
                  <div className="flex items-center gap-3 min-w-0">
                    <Clock className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                    <div className="min-w-0">
                      <p className="font-bold text-[var(--text)] truncate">
                        {'2. 5-hour automatic verification window'}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {autoApproveAtMs > 0
                          ? `Unlocks automatically at ${new Date(autoApproveAtMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                          : 'Unlocks automatically 5 hours after submission'}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-mono font-semibold text-[var(--violet)] tabular-nums shrink-0">
                    {countdownText}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[var(--surface-2)]/40 border border-[var(--border)] text-[var(--text-muted)]">
                  <div className="flex items-center gap-3 min-w-0">
                    <Music className="w-4 h-4 shrink-0" />
                    <div className="min-w-0">
                      <p className="font-semibold truncate">
                        {'3. Upload singles, albums & track earnings'}
                      </p>
                      <p className="text-[11px] opacity-80 truncate">
                        {'Full Creator Studio opens automatically once the 5-hour timer finishes'}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-mono shrink-0">
                    {'Next'}
                  </span>
                </div>
              </div>
            </div>

            {app && (
              <div className="rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] divide-y divide-[var(--border)] px-4 text-xs">
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <span className="text-[var(--text-muted)]">
                    {'Stage / Artist name'}
                  </span>
                  <span className="font-bold text-[var(--text)] text-right truncate">{app.stageName}</span>
                </div>
                {app.legalName && app.legalName !== app.stageName && (
                  <div className="py-2.5 flex items-center justify-between gap-3">
                    <span className="text-[var(--text-muted)]">
                      {'Legal name'}
                    </span>
                    <span className="font-semibold text-[var(--text)] text-right truncate">{app.legalName}</span>
                  </div>
                )}
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <span className="text-[var(--text-muted)]">
                    {'Primary genre'}
                  </span>
                  <span className="font-semibold text-[var(--text)]">
                    {translateGenreCategory(app.primaryGenre, language)}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <span className="text-[var(--text-muted)]">{'Location'}</span>
                  <span className="font-semibold text-[var(--text)] text-right">
                    {locationSummary || app.country}
                  </span>
                </div>
                {safeDemoLink && (
                  <div className="py-2.5 flex items-center justify-between gap-3">
                    <span className="text-[var(--text-muted)]">{'Demo / Social link'}</span>
                    <a
                      href={safeDemoLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-[var(--accent-text)] hover:underline inline-flex items-center gap-1 truncate max-w-[220px]"
                    >
                      <span className="truncate">{safeDemoLink.replace(/^https?:\/\//, '')}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  </div>
                )}
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <span className="text-[var(--text-muted)]">{'Submitted'}</span>
                  <span className="font-mono tabular-nums text-[var(--text)]">
                    {new Date(app.submittedAt).toLocaleDateString()} ({submittedRelative})
                  </span>
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleCheckApprovalStatus}
                disabled={isRefreshingApprovalStatus}
                className="flex-1 py-3 px-4 rounded-2xl bg-[var(--accent)] text-[var(--accent-contrast)] font-bold text-sm cursor-pointer min-h-[48px] inline-flex items-center justify-center gap-2 transition active:scale-[0.98] disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 ${isRefreshingApprovalStatus ? 'animate-spin' : ''}`} />
                <span>
                  {isRefreshingApprovalStatus
                    ? 'Checking...'
                    : isDueNow
                    ? 'Activate Studio Now'
                    : 'Check Approval Status'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => navigate('/')}
                className="py-3 px-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] font-semibold text-sm cursor-pointer min-h-[48px] transition active:scale-[0.98]"
              >
                {translate('studio_back_home')}
              </button>
              <button
                type="button"
                onClick={() => navigate('/account')}
                className="py-3 px-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] font-semibold text-sm cursor-pointer min-h-[48px] transition active:scale-[0.98]"
              >
                {translate('studio_go_profile')}
              </button>
            </div>
          </div>
        </div>
      );
    }

    const wasRejected = currentUser.applicationStatus === 'rejected';
    const hasPendingIncompleteDraft =
      currentUser.applicationStatus === 'pending' && !pendingAppCompleteness.isComplete;
    const previewStageName = upgradeStageName.trim() || ('Your Stage Name');
    const previewLocation = [upgradeCity.trim(), upgradeCountry.trim()].filter(Boolean).join(', ');
    const previewGenre = translateGenreCategory(
      normalizeGenreCategory(upgradePrimaryGenre) || 'Afro-Fusion',
      language
    );
    const activePreviewAvatar =
      (isRealUploadedAvatarUrl(upgradeAvatarUrl) && upgradeAvatarUrl) ||
      (isRealUploadedAvatarUrl(currentUser.avatar) && currentUser.avatar) ||
      DEFAULT_AVATAR_SVG;

    const fieldLabel = (key: ArtistCompletenessFieldKey): string => {
      switch (key) {
        case 'stageName':
          return 'Stage name';
        case 'legalName':
          return 'Legal name';
        case 'country':
          return 'Country';
        case 'city':
          return 'City';
        case 'primaryGenre':
          return 'Primary genre';
        case 'bio':
          return 'Bio (20+ chars)';
        case 'demoUrl':
          return 'Demo or social URL';
        case 'avatarUrl':
          return 'Profile photo';
        case 'rightsConfirmed':
          return 'Rights confirmation';
      }
    };

    const handleUpgradeAvatarFileChange = async (
      e: React.ChangeEvent<HTMLInputElement>
    ) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file || !currentUser) return;
      setIsUploadingUpgradeAvatar(true);
      setUpgradeAvatarProgress(10);
      try {
        const uploaded = await uploadCompressedAvatar({
          userId: currentUser.id,
          file,
          onProgress: (snap) => setUpgradeAvatarProgress(snap.percent),
        });
        setUpgradeAvatarUrl(uploaded.downloadUrl);
        await updateCurrentUser({
          avatar: uploaded.downloadUrl,
          storageAvatarPath: uploaded.storagePath,
        });
        showNotice(
          'Artist profile photo uploaded cleanly.'
        );
      } catch (err) {
        showNotice(
          err instanceof Error
            ? err.message
            : 'Could not upload profile photo.',
          'err'
        );
      } finally {
        setIsUploadingUpgradeAvatar(false);
        setUpgradeAvatarProgress(0);
      }
    };

    return (
      <div className="max-w-4xl mx-auto px-4 py-8 pb-10 animate-fadeIn">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const cleanStage = upgradeStageName.trim();
              const cleanLegal = upgradeLegalName.trim();
              const cleanCity = upgradeCity.trim();
              const cleanBio = upgradeBio.trim();
              const rawDemo = upgradeDemoUrl.trim();
              const validDemo = rawDemo ? normalizeSafeHttpUrl(rawDemo) : null;
              const resolvedAvatar = isRealUploadedAvatarUrl(upgradeAvatarUrl)
                ? upgradeAvatarUrl
                : isRealUploadedAvatarUrl(currentUser.avatar)
                ? currentUser.avatar
                : '';

              if (cleanStage.length < 2) {
                showNotice(
                  'Enter your artist or stage name (at least 2 characters).',
                  'err'
                );
                return;
              }
              if (cleanLegal.length < 2) {
                showNotice(
                  'Enter your legal full name so your artist record reaches 100%.',
                  'err'
                );
                return;
              }
              if (cleanCity.length < 2) {
                showNotice(
                  'Enter your city or music scene (required for 100% completion).',
                  'err'
                );
                return;
              }
              if (!validDemo) {
                showNotice(
                  'Enter a valid demo or social link starting with https:// or http://.',
                  'err'
                );
                return;
              }
              if (cleanBio.length < 20) {
                showNotice(
                  'Write at least 20 characters about your sound and artistry.',
                  'err'
                );
                return;
              }
              if (!resolvedAvatar) {
                showNotice(
                  'Upload a real artist profile photo to reach 100% data.',
                  'err'
                );
                return;
              }
              if (!upgradeRightsConfirmed) {
                showNotice(
                  'Please confirm that your uploads will be original or properly licensed works.',
                  'err'
                );
                return;
              }

              setIsSubmittingApplication(true);
              try {
                triggerHaptic('confirm');
                submitArtistApplication({
                  userId: currentUser.id,
                  userEmail: currentUser.email || '',
                  stageName: cleanStage,
                  legalName: cleanLegal,
                  country: upgradeCountry || 'Global',
                  city: cleanCity,
                  primaryGenre: normalizeGenreCategory(upgradePrimaryGenre) || 'Afro-Fusion',
                  demoUrl: validDemo,
                  sampleTrackUrl: validDemo,
                  bio: cleanBio,
                  avatarUrl: resolvedAvatar,
                  rightsConfirmed: true,
                });
                showToast(
                  '100% artist profile received! Your Studio will auto-approve in 5 hours.',
                  'success'
                );
              } finally {
                setIsSubmittingApplication(false);
              }
            }}
            className="lg:col-span-7 rounded-[26px] bg-[var(--surface)] border border-[var(--border)] p-6 sm:p-8 space-y-5"
          >
            <div className="flex items-start gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] flex items-center justify-center text-[var(--accent-text)] shrink-0">
                <UploadCloud className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h1 className="text-xl sm:text-2xl font-extrabold font-heading text-[var(--text)] [text-wrap:balance]">
                  {wasRejected ? translate('studio_reapply_title') : translate('studio_apply_title')}
                </h1>
                <p className="text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed">
                  {'Complete 100% of your artist data below. Once submitted, LOWERVIBE approves your Creator Studio automatically in 5 hours.'}
                </p>
              </div>
            </div>

            {hasPendingIncompleteDraft && (
              <div className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--accent)]/40 text-xs text-[var(--text)] space-y-1">
                <div className="font-bold text-[var(--accent-text)]">
                  {'Finish the remaining artist fields to start your 5-hour auto-approval:'}
                </div>
                <p className="text-[var(--text-muted)] leading-relaxed">
                  {`Your signup draft is at ${pendingAppCompleteness.completenessPercent}%. Complete all missing fields below to reach 100%.`}
                </p>
              </div>
            )}

            {/* 100% Artist Data Progress Meter */}
            <div className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-[var(--text)]">
                  {'Artist Profile Completeness'}
                </span>
                <span className="font-mono font-bold text-[var(--accent-text)] tabular-nums">
                  {formCompleteness.completedCount}/{formCompleteness.totalCount} · {formCompleteness.completenessPercent}%
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[var(--surface)] border border-[var(--border)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
                  style={{ width: `${formCompleteness.completenessPercent}%` }}
                />
              </div>
              {formCompleteness.missingFields.length > 0 ? (
                <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                  {'Still needed: '}
                  <span className="text-[var(--text)] font-medium">
                    {formCompleteness.missingFields.map(fieldLabel).join(' · ')}
                  </span>
                </p>
              ) : (
                <p className="text-[11px] font-semibold text-[var(--accent-text)] flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {'100% complete — ready to submit for 5-hour automatic approval.'}
                  </span>
                </p>
              )}
            </div>

            {wasRejected && currentUser.artistApplication?.adminFeedback && (
              <div className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--danger)]/50 text-xs text-[var(--danger)] space-y-1">
                <div className="font-bold">
                  {'Previous review note:'}
                </div>
                <p className="leading-relaxed">{currentUser.artistApplication.adminFeedback}</p>
              </div>
            )}

            <div className="space-y-4">
              {/* Required Artist Profile Photo Upload */}
              <div className="flex items-center justify-between gap-4 p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)]">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={activePreviewAvatar}
                    alt={previewStageName}
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = DEFAULT_AVATAR_SVG;
                    }}
                    className="w-12 h-12 rounded-2xl object-cover border border-[var(--border)] bg-[var(--surface)] shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[var(--text)] truncate">
                      {'Artist Profile Photo *'}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)] truncate">
                      {formCompleteness.checks.avatarUrl
                        ? 'Verified photo ready'
                        : 'Upload a real profile photo (required)'}
                    </p>
                  </div>
                </div>
                <input
                  ref={upgradeAvatarInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleUpgradeAvatarFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => upgradeAvatarInputRef.current?.click()}
                  disabled={isUploadingUpgradeAvatar}
                  className="px-4 py-2.5 rounded-xl bg-[var(--surface)] border border-[var(--border-strong)] text-xs font-bold text-[var(--text)] hover:border-[var(--accent)] cursor-pointer min-h-[44px] inline-flex items-center gap-1.5 shrink-0 disabled:opacity-60"
                >
                  <Camera className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                  <span>
                    {isUploadingUpgradeAvatar
                      ? `${upgradeAvatarProgress}%`
                      : formCompleteness.checks.avatarUrl
                      ? 'Change photo'
                      : 'Upload photo'}
                  </span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[var(--text)]">
                    {'Artist / Stage name *'}
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={100}
                    value={upgradeStageName}
                    onChange={(e) => setUpgradeStageName(e.target.value)}
                    placeholder={'e.g. Chikumbutso'}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-sm text-[var(--text)] focus:outline-none focus:border-[var(--focus-ring)]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[var(--text)]">
                    {'Legal / Full name *'}
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={100}
                    value={upgradeLegalName}
                    onChange={(e) => setUpgradeLegalName(e.target.value)}
                    placeholder={currentUser.name || ('For verification & payouts')}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-sm text-[var(--text)] focus:outline-none focus:border-[var(--focus-ring)]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[var(--text)]">
                    {'Primary genre *'}
                  </label>
                  <GenreSelectOrCustom
                    value={upgradePrimaryGenre}
                    onChange={setUpgradePrimaryGenre}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[var(--text)]">
                    {'Country *'}
                  </label>
                  <RegionSelect
                    value={upgradeCountry}
                    onChange={setUpgradeCountry}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-sm text-[var(--text)]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[var(--text)]">
                    {'City / Music scene *'}
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={upgradeCity}
                    onChange={(e) => setUpgradeCity(e.target.value)}
                    placeholder={'e.g. Blantyre, Lilongwe'}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-sm text-[var(--text)] focus:outline-none focus:border-[var(--focus-ring)]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[var(--text)]">
                    {'Demo or social link *'}
                  </label>
                  <input
                    type="url"
                    required
                    maxLength={300}
                    value={upgradeDemoUrl}
                    onChange={(e) => setUpgradeDemoUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-sm text-[var(--text)] focus:outline-none focus:border-[var(--focus-ring)]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[var(--text)]">
                    {'About your sound & story (20+ chars) *'}
                  </label>
                  <span className="text-[11px] font-mono text-[var(--text-muted)] tabular-nums">
                    {upgradeBio.trim().length}/500
                  </span>
                </div>
                <textarea
                  rows={3}
                  required
                  minLength={20}
                  maxLength={500}
                  value={upgradeBio}
                  onChange={(e) => setUpgradeBio(e.target.value)}
                  placeholder={
                    'Tell listeners and reviewers about your sound, inspirations, or upcoming releases...'
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-sm text-[var(--text)] focus:outline-none focus:border-[var(--focus-ring)]"
                />
              </div>

              <label className="flex items-start gap-3 p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] cursor-pointer select-none min-h-[48px]">
                <input
                  type="checkbox"
                  checked={upgradeRightsConfirmed}
                  onChange={(e) => setUpgradeRightsConfirmed(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[var(--accent)] shrink-0 cursor-pointer"
                />
                <span className="text-xs text-[var(--text)] leading-relaxed">
                  {'I confirm that all tracks and artwork I publish are my original creations or fully licensed works, and I accept the LOWERVIBE Creator Standards.'}
                </span>
              </label>
            </div>

            {notice && (
              <div
                role="alert"
                className={`p-3 rounded-xl text-xs font-semibold border ${
                  notice.type === 'err'
                    ? 'bg-[var(--danger)]/10 border-[var(--danger)]/40 text-[var(--danger)]'
                    : 'bg-[var(--accent)]/10 border-[var(--accent)]/40 text-[var(--accent-text)]'
                }`}
              >
                {notice.text}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmittingApplication || isUploadingUpgradeAvatar || !formCompleteness.isComplete}
              className="w-full py-3.5 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] font-bold text-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed min-h-[48px] transition active:scale-[0.98]"
            >
              {isSubmittingApplication
                ? translate('studio_submitting')
                : !formCompleteness.isComplete
                ? `Complete 100% profile data first (${formCompleteness.completenessPercent}%)`
                : translate('studio_submit_btn')}
            </button>
          </form>

          {/* Live Artist Card Preview & 5-Hour Auto-Approval Guide */}
          <aside className="lg:col-span-5 space-y-4">
            <div className="rounded-[26px] bg-[var(--surface)] border border-[var(--border)] p-6 space-y-4">
              <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                {'Live Artist Card Preview'}
              </div>

              <div className="flex items-center gap-3.5">
                <img
                  src={activePreviewAvatar}
                  alt={previewStageName}
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = DEFAULT_AVATAR_SVG;
                  }}
                  className="w-16 h-16 rounded-2xl object-cover border border-[var(--border)] bg-[var(--surface-2)] shrink-0"
                />
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <h2 className="text-base font-extrabold font-heading text-[var(--text)] truncate">
                      {previewStageName}
                    </h2>
                    <VerifiedArtistBadge variant="icon" size="xs" />
                  </div>
                  <p className="text-xs text-[var(--text-muted)] truncate">
                    {previewGenre}
                    {previewLocation ? ` · ${previewLocation}` : ''}
                  </p>
                </div>
              </div>

              <p className="text-xs text-[var(--text-dim)] leading-relaxed border-t border-[var(--border)] pt-3 min-h-[44px]">
                {upgradeBio.trim() ||
                  ('Your artist introduction appears here on your public profile once your Studio is approved.')}
              </p>
            </div>

            <div className="rounded-[26px] bg-[var(--surface)] border border-[var(--border)] p-6 space-y-3">
              <h3 className="text-sm font-extrabold font-heading text-[var(--text)]">
                {'How 5-Hour Auto-Approval Works'}
              </h3>
              <ul className="space-y-2.5 text-xs text-[var(--text-muted)]">
                <li className="flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-[var(--accent-text)] shrink-0 mt-0.5" />
                  <span>
                    {'Once LOWERVIBE receives 100% of your artist data (all 9 items including bio, demo link, city & photo), your 5-hour auto-approval clock begins.'}
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <BellRing className="w-4 h-4 text-[var(--accent-text)] shrink-0 mt-0.5" />
                  <span>
                    {'After 5 hours, your Creator Studio unlocks automatically with an in-app and email alert.'}
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Music className="w-4 h-4 text-[var(--accent-text)] shrink-0 mt-0.5" />
                  <span>
                    {'Keep streaming, liking songs, and saving offline playlists freely while the 5-hour timer finishes.'}
                  </span>
                </li>
              </ul>
            </div>
          </aside>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-4 pb-6 space-y-6 animate-fadeIn">
      {/* Song Upload Celebration Modal (🎊) */}
      {publishedCelebrationTrack && (
        <div
          className="fixed inset-0 z-80 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-fadeIn"
          onClick={() => setPublishedCelebrationTrack(null)}
        >
          <div
            role="dialog"
            aria-label="Song upload celebration"
            className="relative w-full max-w-md rounded-[28px] bg-[var(--surface)] border border-[var(--border-strong)] shadow-2xl p-6 sm:p-7 text-center space-y-5 text-[var(--text)] animate-slideUp"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setPublishedCelebrationTrack(null)}
              className="absolute top-4 right-4 w-10 h-10 rounded-xl bg-[var(--surface-2)] text-[var(--text-muted)] hover:text-[var(--text)] flex items-center justify-center transition cursor-pointer"
              aria-label="Close celebration"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="mx-auto w-24 h-24 rounded-2xl overflow-hidden border-2 border-[var(--accent)] shadow-lg bg-[var(--surface-2)]">
              <img
                src={publishedCelebrationTrack.coverArt || DEFAULT_ARTWORK_SVG}
                alt={publishedCelebrationTrack.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>

            <div className="space-y-2">
              <div className="mx-auto w-10 h-10 rounded-2xl bg-[var(--accent)]/15 border border-[var(--accent)]/40 text-[var(--accent-text)] flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <h2 className="text-xl sm:text-2xl font-extrabold font-heading text-[var(--text)]">
                {'Congratulations! Your song is live'}
              </h2>
              <p className="text-sm font-bold text-[var(--accent-text)] truncate">
                “{publishedCelebrationTrack.title}”
              </p>
              <p className="text-xs text-[var(--text-muted)] font-mono tabular-nums">
                {translateGenreCategory(publishedCelebrationTrack.genre, language)} ·{' '}
                {formatTime(publishedCelebrationTrack.durationSeconds)} · {publishedCelebrationTrack.region}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  const chosen = publishedCelebrationTrack;
                  setPublishedCelebrationTrack(null);
                  playTrack(chosen);
                }}
                className="flex-1 py-3 px-4 rounded-2xl bg-[var(--accent)] text-[var(--accent-contrast)] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer min-h-[48px]"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>{translate('play_now')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const chosen = publishedCelebrationTrack;
                  setPublishedCelebrationTrack(null);
                  setActiveShareTrack(chosen);
                }}
                className="py-3 px-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer min-h-[48px]"
              >
                <Share2 className="w-4 h-4" />
                <span>{translate('share')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className={`fixed top-20 right-4 z-50 px-4 py-3 rounded-2xl border shadow-xl text-xs font-semibold flex items-center gap-2 ${
            notice.type === 'err'
              ? 'bg-[var(--surface)] border-[var(--danger)] text-[var(--danger)]'
              : 'bg-[var(--surface)] border-[var(--border-strong)] text-[var(--text)]'
          }`}
        >
          {notice.type === 'err' ? (
            <AlertCircle className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Studio Header */}
      <div className="rounded-[24px] bg-[var(--surface)] border border-[var(--border)] overflow-hidden">
        {(optimisticArtistBanner || (currentArtist?.banner && currentArtist.banner !== DEFAULT_BANNER_SVG)) && (
          <div className="w-full h-28 sm:h-36 bg-[var(--surface-2)] border-b border-[var(--border)] overflow-hidden">
            <img
              src={optimisticArtistBanner || currentArtist?.banner || DEFAULT_BANNER_SVG}
              alt={`${currentArtist?.name || currentUser.name} cover`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        )}
        <div className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <img
              src={optimisticArtistAvatar || currentArtist?.avatar || currentUser.avatar || DEFAULT_AVATAR_SVG}
              alt={currentArtist?.name || currentUser.name}
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-2xl object-cover border border-[var(--border)] shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-extrabold text-[var(--text)] truncate">
                  {currentArtist?.name || currentUser.name}
                </h1>
                {(currentArtist?.verified || currentArtist?.isVerified) && (
                  <VerifiedArtistBadge variant="chip" size="sm" animated />
                )}
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                {`Studio · ${myTracks.length} track${myTracks.length === 1 ? '' : 's'}`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {(unreadWithdrawalNotifs.length > 0 ||
              withdrawalNotifications.length > 0 ||
              activeProcessingCount > 0) && (
              <div className="relative" ref={payoutNotifPopoverRef}>
                <button
                  type="button"
                  onClick={() => setIsPayoutNotifOpen((prev) => !prev)}
                  className={`relative px-3.5 py-2 rounded-full border text-xs font-bold flex items-center gap-2 cursor-pointer transition ${
                    unreadWithdrawalNotifs.length > 0
                      ? latestWithdrawalNotif?.payoutStatus === 'paid'
                        ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-500 shadow-sm'
                        : latestWithdrawalNotif?.payoutStatus === 'failed'
                        ? 'bg-[var(--danger)]/15 border-[var(--danger)]/45 text-[var(--danger)] shadow-sm'
                        : 'bg-[var(--violet)]/15 border-[var(--violet)]/45 text-[var(--violet)] shadow-sm'
                      : 'bg-[var(--surface-2)] border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)]'
                  }`}
                  aria-label={'Withdrawal status notifications'}
                  title={'Real-time withdrawal status alerts'}
                >
                  {unreadWithdrawalNotifs.length > 0 ? (
                    <BellRing className="w-3.5 h-3.5" />
                  ) : (
                    <Bell className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {unreadWithdrawalNotifs.length > 0
                      ? latestWithdrawalNotif?.title || ('Payout Update')
                      : activeProcessingCount > 0
                      ? `${activeProcessingCount} Pending Payout`
                      : 'Payout Alerts'}
                  </span>
                  {unreadWithdrawalNotifs.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-current/15 text-[10px] font-mono tabular-nums">
                      {unreadWithdrawalNotifs.length}
                    </span>
                  )}
                </button>

                {isPayoutNotifOpen && (
                  <div
                    role="dialog"
                    aria-label={'Withdrawal status alerts'}
                    className="absolute right-0 top-12 z-50 w-80 sm:w-96 rounded-[22px] bg-[var(--surface)] border border-[var(--border-strong)] shadow-2xl overflow-hidden animate-slideUp"
                  >
                    <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-extrabold text-[var(--text)]">
                          {'Withdrawal Status Alerts'}
                        </div>
                        <div className="text-[10px] font-mono text-[var(--text-muted)]">
                          {unreadWithdrawalNotifs.length > 0
                            ? `${unreadWithdrawalNotifs.length} unread update${unreadWithdrawalNotifs.length === 1 ? '' : 's'}`
                            : 'Live payout status synced'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleOpenWithdrawalsFromAlert}
                        className="px-3 py-1.5 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] text-[11px] font-bold cursor-pointer"
                      >
                        {'Open Withdrawals'}
                      </button>
                    </div>

                    <div className="max-h-64 overflow-y-auto divide-y divide-[var(--border)]">
                      {withdrawalNotifications.length === 0 ? (
                        <div className="p-4 text-xs text-[var(--text-muted)] text-center">
                          {activeProcessingCount > 0
                            ? `${activeProcessingCount} withdrawal request${activeProcessingCount === 1 ? ' is' : 's are'} currently being processed.`
                            : 'No withdrawal status changes yet.'}
                        </div>
                      ) : (
                        withdrawalNotifications.slice(0, 6).map((item) => {
                          const read = isNotificationRead(item);
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={async () => {
                                if (!read) await markAsRead(item.id);
                                setIsPayoutNotifOpen(false);
                                setActiveTab('withdrawals');
                              }}
                              className={`w-full p-3.5 text-left hover:bg-[var(--surface-2)]/70 transition cursor-pointer flex items-start gap-2.5 ${
                                !read ? 'bg-[var(--surface-2)]/40' : ''
                              }`}
                            >
                              <span
                                className={`mt-1 w-2 h-2 rounded-full shrink-0 ${
                                  item.payoutStatus === 'paid'
                                    ? 'bg-emerald-500'
                                    : item.payoutStatus === 'failed'
                                    ? 'bg-[var(--danger)]'
                                    : 'bg-[var(--violet)]'
                                }`}
                              />
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-bold text-[var(--text)] truncate">
                                    {item.title}
                                  </span>
                                  {!read && (
                                    <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-[var(--accent)]/20 text-[var(--accent-text)] font-bold">
                                      {'New'}
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-[var(--text-muted)] leading-snug">
                                  {item.message}
                                </p>
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {!(
              searchParams.get('standalone') === 'artist' ||
              (() => {
                try {
                  return sessionStorage.getItem('lowervibe_creator_shell_v1') === '1';
                } catch {
                  return false;
                }
              })()
            ) && (
              <button
                type="button"
                onClick={() => openPwaInstallPrompt('creator')}
                className={`px-3.5 py-2 rounded-full border text-xs font-bold flex items-center gap-2 cursor-pointer transition ${
                  isAdmin || currentArtist?.verified || currentArtist?.isVerified
                    ? 'bg-[var(--surface-2)] border-[var(--accent)]/50 hover:border-[var(--accent)] text-[var(--accent-text)]'
                    : 'bg-[var(--surface-2)] border-[var(--border)] hover:border-[var(--border-strong)] text-[var(--text-muted)]'
                }`}
                title={
                  isAdmin || currentArtist?.verified || currentArtist?.isVerified
                    ? 'Install LOWERVIBE Creator App (Verified Artist)'
                    : 'LOWERVIBE Creator App — Verified Artists Only'
                }
              >
                <img
                  src="/icons/creator-icon.jpg"
                  alt=""
                  className="w-4 h-4 rounded-[5px] object-cover shrink-0"
                />
                <span>{'Creator App'}</span>
                {!(isAdmin || currentArtist?.verified || currentArtist?.isVerified) && (
                  <Lock className="w-3 h-3 shrink-0 opacity-75" />
                )}
              </button>
            )}
            {currentArtist && (
              <button
                type="button"
                onClick={() => navigate(`/artists/${currentArtist.slug || currentArtist.id}`)}
                className="px-4 py-2 rounded-full bg-[var(--surface-2)] border border-[var(--border)] text-xs font-semibold text-[var(--text)] flex items-center gap-1.5 cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{translate('view_artist_btn')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveTab('upload')}
              className="px-4 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{translate('upload')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* 6 Studio Tabs including dedicated Withdrawals dashboard */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
        {[
          { id: 'overview' as const, label: translate('studio_tab_overview'), icon: ShieldCheck },
          { id: 'upload' as const, label: translate('studio_tab_upload'), icon: UploadCloud },
          { id: 'tracks' as const, label: translate('studio_tab_tracks', undefined, { count: myTracks.length }), icon: Music },
          { id: 'analytics' as const, label: translate('studio_tab_analytics'), icon: BarChart3 },
          { id: 'monetization' as const, label: translate('studio_tab_monetization'), icon: DollarSign },
          { id: 'withdrawals' as const, label: translate('studio_tab_withdrawals'), icon: Wallet },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id);
                if (tab.id === 'withdrawals' && unreadWithdrawalNotifs.length > 0) {
                  unreadWithdrawalNotifs.forEach((n) => {
                    void markAsRead(n.id);
                  });
                }
              }}
              className={`px-4 py-2.5 rounded-full text-xs font-semibold whitespace-nowrap flex items-center gap-2 cursor-pointer transition ${
                active
                  ? 'bg-[var(--accent)] text-[var(--accent-contrast)] font-bold'
                  : 'bg-[var(--surface)] border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
              {tab.id === 'withdrawals' && unreadWithdrawalNotifs.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-emerald-500 text-white text-[10px] font-mono font-bold tabular-nums">
                  {unreadWithdrawalNotifs.length}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ==================== TAB 1: OVERVIEW ==================== */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-4 rounded-[20px] bg-[var(--surface)] border border-[var(--border)] flex flex-col justify-center">
              <CatalogRuntimeBadge
                variant="card"
                totalSeconds={sumTracksDurationSeconds(publishedTracks)}
                label={'Published runtime'}
              />
            </div>
            <div className="p-4 rounded-[20px] bg-[var(--surface)] border border-[var(--border)] relative">
              <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                <span>{translate('studio_real_plays')}</span>
                <div className="relative inline-flex items-center group">
                  <button
                    type="button"
                    onClick={() => setShowRealPlaysTooltip((prev) => !prev)}
                    onBlur={() => setShowRealPlaysTooltip(false)}
                    aria-label={
                      'How Real plays are counted'
                    }
                    aria-expanded={showRealPlaysTooltip}
                    className="inline-flex items-center justify-center w-6 h-6 -m-1 rounded-full text-[var(--text-muted)] hover:text-[var(--accent-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] transition cursor-pointer"
                  >
                    <Info className="w-3.5 h-3.5" />
                  </button>
                  <div
                    role="tooltip"
                    className={`absolute left-0 sm:left-1/2 sm:-translate-x-1/2 top-full mt-2 z-30 w-64 p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border-strong)] shadow-xl text-[11px] leading-relaxed text-[var(--text)] transition-opacity ${
                      showRealPlaysTooltip
                        ? 'opacity-100 pointer-events-auto'
                        : 'opacity-0 pointer-events-none group-hover:opacity-100 group-focus-within:opacity-100'
                    }`}
                  >
                    {'A play counts after 30 seconds of listening or 50% of the track, whichever is shorter. The same user replaying the same track counts once per hour.'}
                  </div>
                </div>
              </div>
              <div className="text-2xl font-extrabold text-[var(--text)] mt-1 tabular-nums">
                {totalPlays.toLocaleString()}
              </div>
            </div>
            <div className="p-4 rounded-[20px] bg-[var(--surface)] border border-[var(--border)]">
              <div className="text-xs text-[var(--text-muted)]">{translate('studio_track_likes')}</div>
              <div className="text-2xl font-extrabold text-[var(--text)] mt-1 tabular-nums">
                {totalLikes.toLocaleString()}
              </div>
            </div>
            <div className="p-4 rounded-[20px] bg-[var(--surface)] border border-[var(--border)]">
              <div className="text-xs text-[var(--text-muted)]">{translate('followers')}</div>
              <div className="text-2xl font-extrabold text-[var(--text)] mt-1 tabular-nums">
                {followersCount.toLocaleString()}
              </div>
            </div>
          </div>

          <div className="p-5 sm:p-6 rounded-[24px] bg-[var(--surface)] border border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs font-semibold text-[var(--text-muted)]">
                {translate('studio_total_earnings')}
              </div>
              <div className="text-2xl sm:text-3xl font-extrabold font-heading text-[var(--text)] tabular-nums">
                <CountUpValue value={computedEarningsMwk} suffix=" MWK" replayKey={earningsRefreshKey} />
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                {isMonetized
                  ? `Available: ${availableBalanceMwk.toLocaleString()} MWK · Rate: ${monetizationConfig.ratePerPlayMwk} MWK/play`
                  : allEligible
                  ? 'You meet every requirement! Monetization activates automatically when enabled.'
                  : monetizationStatus === 'pending'
                  ? 'Your profile will be automatically approved once eligibility milestones are reached.'
                  : 'Meet all eligibility requirements in Monetization to unlock earnings.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
              <button
                type="button"
                onClick={handleRefreshEarnings}
                disabled={isRefreshingEarnings}
                aria-label={'Refresh Total Earnings'}
                className="px-3.5 py-2.5 rounded-full bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--accent)] text-xs font-semibold text-[var(--text)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingEarnings ? 'animate-spin' : ''}`} />
                <span>{'Refresh'}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('withdrawals')}
                className="px-4 py-2.5 rounded-full bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--accent)] text-xs font-bold text-[var(--text)] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Wallet className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                <span>{translate('studio_tab_withdrawals')}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('monetization')}
                className="px-5 py-2.5 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold cursor-pointer"
              >
                {isMonetized
                  ? 'Open Earnings'
                  : 'View eligibility'}
              </button>
            </div>
          </div>

          {currentArtist && (
            <div className="p-5 sm:p-6 rounded-[24px] bg-[var(--surface)] border border-[var(--border)] space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div
                    className={`w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0 ${
                      currentArtist.verified || currentArtist.isVerified
                        ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-500'
                        : 'bg-[var(--surface-2)] border-[var(--border)] text-[var(--accent-text)]'
                    }`}
                  >
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-base font-bold text-[var(--text)]">
                        {'Artist Verification'}
                      </h2>
                      {(currentArtist.verified || currentArtist.isVerified) && (
                        <VerifiedArtistBadge variant="chip" size="xs" animated />
                      )}
                    </div>
                    <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                      {currentArtist.verified || currentArtist.isVerified
                        ? `Official Verified badge active${
                              currentArtist.verificationToken
                                ? ` (${currentArtist.verificationToken})`
                                : ''
                            } across your artist profile and song pages.`
                        : 'Reach every milestone below to receive your official Verified badge automatically.'}
                    </p>
                  </div>
                </div>
              </div>

              {!(currentArtist.verified || currentArtist.isVerified) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {eligibilityChecks.map((check) => {
                    const pct = Math.min(100, Math.round((check.current / Math.max(1, check.target)) * 100));
                    return (
                      <div
                        key={`verify-${check.label}`}
                        className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-semibold text-[var(--text)] truncate">{check.label}</span>
                          <span
                            className={`font-bold shrink-0 ${
                              check.met ? 'text-emerald-500' : 'text-[var(--text-muted)]'
                            }`}
                          >
                            {check.met ? ('Met') : `${pct}%`}
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-[var(--surface)] overflow-hidden">
                          <div
                            className={`h-full transition-all duration-300 ${
                              check.met ? 'bg-emerald-500' : 'bg-[var(--accent)]'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Dedicated LOWERVIBE Creator App card — Verified Artists Only */}
          <div className="p-5 sm:p-6 rounded-[24px] bg-[var(--surface)] border border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-4 min-w-0">
              <div className="w-16 h-16 rounded-[18px] overflow-hidden bg-[#0A0B0A] border border-[var(--border-strong)] shrink-0 shadow-md">
                <img
                  src="/icons/creator-icon.jpg"
                  alt="LOWERVIBE Creator"
                  draggable={false}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base font-extrabold text-[var(--text)]">
                    {'LOWERVIBE Creator App'}
                  </h2>
                  {isAdmin || currentArtist?.verified || currentArtist?.isVerified ? (
                    <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-500">
                      {'Verified Artist Eligible'}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--text-muted)]">
                      <Lock className="w-3 h-3" />
                      <span>{'Verified Artists Only'}</span>
                    </span>
                  )}
                </div>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed max-w-xl">
                  {isAdmin || currentArtist?.verified || currentArtist?.isVerified
                    ? 'Install the official LOWERVIBE Creator studio app with its dedicated logo & gear icon. Runs completely isolated from the listener platform — only your music, analytics, profile, and payouts.'
                    : 'The downloadable LOWERVIBE Creator app with its dedicated logo & gear icon is reserved for verified artists. Complete your verification milestones above to unlock installation.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {isAdmin || currentArtist?.verified || currentArtist?.isVerified ? (
                <>
                  <button
                    type="button"
                    onClick={() => openPwaInstallPrompt('creator')}
                    className="px-4 py-2.5 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer hover:brightness-95 transition"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{'Install Creator App'}</span>
                  </button>
                  {!(
                    searchParams.get('standalone') === 'artist' ||
                    (() => {
                      try {
                        return sessionStorage.getItem('lowervibe_creator_shell_v1') === '1';
                      } catch {
                        return false;
                      }
                    })()
                  ) && (
                    <a
                      href="/artistcreator?standalone=artist"
                      className="px-4 py-2.5 rounded-full bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--accent)] text-xs font-bold text-[var(--text)] inline-flex items-center gap-1.5 transition"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                      <span>{'Open Creator Mode'}</span>
                    </a>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => openPwaInstallPrompt('creator')}
                  className="px-4 py-2.5 rounded-full bg-[var(--surface-2)] border border-[var(--border-strong)] text-xs font-bold text-[var(--text-muted)] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>{'Locked · Verified Only'}</span>
                </button>
              )}
            </div>
          </div>

          <StudioSongEarningsPanel
            artistId={currentArtist?.id}
            userId={currentUser.id}
            isMonetized={isMonetized}
            ratePerPlayMwk={monetizationConfig.ratePerPlayMwk}
            fallbackTracks={myTracks}
            maxRows={5}
            replayKey={earningsRefreshKey}
            title={'Real-time earnings per song'}
            onPlayTrack={(track) =>
              currentTrack?.id === track.id ? togglePlayPause() : playTrack(track)
            }
            onOpenTrackDetails={(track) => {
              setActiveDetailTrack(track);
              onOpenTrackDetails(track);
            }}
          />

          {currentArtist && isVerifiedStudioOwner && (
            <div className="p-5 sm:p-6 rounded-[24px] bg-[var(--surface)] border border-[var(--border)] space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-[var(--text)]">
                    {'Artist profile & photos'}
                  </h2>
                  <p className="text-xs text-[var(--text-muted)]">
                    {'Only you can upload your artist profile photo, cover banner, or edit these details.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setArtistProfileError(null);
                    if (!isEditingArtistProfile) {
                      setArtistEditName(currentArtist.name || '');
                      setArtistEditCity(currentArtist.city || '');
                      setArtistEditCountry(currentArtist.country || 'Global');
                      setArtistEditBio(currentArtist.bio || '');
                      setArtistEditInstagram(currentArtist.socials?.instagram || '');
                      setArtistEditTiktok(currentArtist.socials?.tiktok || '');
                      setArtistEditYoutube(currentArtist.socials?.youtube || '');
                    }
                    setIsEditingArtistProfile((prev) => !prev);
                  }}
                  className="px-4 py-2 rounded-full bg-[var(--surface-2)] border border-[var(--border)] text-xs font-bold text-[var(--text)] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>
                    {isEditingArtistProfile
                      ? 'Close editor'
                      : 'Edit artist info'}
                  </span>
                </button>
              </div>

              {artistProfileError && (
                <div className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--danger)] text-xs text-[var(--danger)] font-medium flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{artistProfileError}</span>
                </div>
              )}

              {/* Artist Profile Photo + Cover Photo Uploaders (1 trigger per photo) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] flex items-center gap-4">
                  <div className="relative w-16 h-16 rounded-2xl overflow-hidden border border-[var(--border)] bg-[var(--surface)] shrink-0">
                    <img
                      src={optimisticArtistAvatar || currentArtist.avatar || DEFAULT_AVATAR_SVG}
                      alt={currentArtist.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    {isUploadingArtistAvatar && (
                      <span className="absolute inset-0 bg-black/50 text-white flex items-center justify-center">
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="text-xs font-bold text-[var(--text)]">
                      {'Artist profile photo'}
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {'Square avatar · auto-compressed for fast upload'}
                    </p>
                    <input
                      ref={artistAvatarInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleArtistAvatarUpload(f);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      disabled={isUploadingArtistAvatar}
                      onClick={() => artistAvatarInputRef.current?.click()}
                      className="px-3.5 py-1.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--accent)] text-xs font-semibold text-[var(--text)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {isUploadingArtistAvatar ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin text-[var(--accent-text)]" />
                      ) : (
                        <Camera className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                      )}
                      <span>
                        {isUploadingArtistAvatar
                          ? `Uploading (${artistAvatarProgress}%)...`
                          : 'Change profile photo'}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] flex items-center gap-4">
                  <div className="relative w-24 h-16 rounded-2xl overflow-hidden border border-[var(--border)] bg-[var(--surface)] shrink-0">
                    <img
                      src={
                        optimisticArtistBanner ||
                        (currentArtist.banner && currentArtist.banner !== DEFAULT_BANNER_SVG
                          ? currentArtist.banner
                          : currentArtist.avatar || DEFAULT_BANNER_SVG)
                      }
                      alt={`${currentArtist.name} cover`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    {isUploadingArtistBanner && (
                      <span className="absolute inset-0 bg-black/50 text-white flex items-center justify-center">
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="text-xs font-bold text-[var(--text)]">
                      {'Artist cover photo'}
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {'Wide banner · minimum 320 × 120 px'}
                    </p>
                    <input
                      ref={artistBannerInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleArtistBannerUpload(f);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      disabled={isUploadingArtistBanner}
                      onClick={() => artistBannerInputRef.current?.click()}
                      className="px-3.5 py-1.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--accent)] text-xs font-semibold text-[var(--text)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {isUploadingArtistBanner ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin text-[var(--accent-text)]" />
                      ) : (
                        <ImageIcon className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                      )}
                      <span>
                        {isUploadingArtistBanner
                          ? `Uploading (${artistBannerProgress}%)...`
                          : 'Change cover photo'}
                      </span>
                    </button>
                  </div>
                </div>
              </div>

              {isEditingArtistProfile && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setArtistProfileError(null);
                    if (!artistEditName.trim()) {
                      const msg = 'Stage name cannot be empty.';
                      setArtistProfileError(msg);
                      showNotice(msg, 'err');
                      return;
                    }
                    setIsSavingArtistProfile(true);
                    const cleanCity = artistEditCity.trim();
                    const cleanCountry = artistEditCountry.trim();
                    const res = await updateArtistProfile(currentArtist.id, {
                      name: artistEditName.trim(),
                      city: cleanCity,
                      country: cleanCountry,
                      location: [cleanCity, cleanCountry].filter(Boolean).join(', ') || currentArtist.location,
                      bio: artistEditBio.trim(),
                      socials: {
                        ...currentArtist.socials,
                        instagram: artistEditInstagram.trim(),
                        tiktok: artistEditTiktok.trim(),
                        youtube: artistEditYoutube.trim(),
                      },
                    });
                    setIsSavingArtistProfile(false);
                    if (!res.success) {
                      const errText = res.error || ('Could not update artist details.');
                      setArtistProfileError(errText);
                      showNotice(errText, 'err');
                      return;
                    }
                    setIsEditingArtistProfile(false);
                    showNotice('Artist details updated.');
                  }}
                  className="space-y-3 pt-2 border-t border-[var(--border)]"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-[var(--text)]">
                        {'Stage name'}
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={100}
                        value={artistEditName}
                        onChange={(e) => setArtistEditName(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-[var(--text)]">
                        {'City'}
                      </label>
                      <input
                        type="text"
                        maxLength={60}
                        value={artistEditCity}
                        onChange={(e) => setArtistEditCity(e.target.value)}
                        placeholder="Blantyre, Lilongwe..."
                        className="w-full px-3 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-[var(--text)]">
                        {'Country'}
                      </label>
                      <RegionSelect
                        value={artistEditCountry}
                        onChange={setArtistEditCountry}
                        className="w-full px-3 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-[var(--text)]">
                      {'Artist bio'}
                    </label>
                    <textarea
                      rows={3}
                      maxLength={1000}
                      value={artistEditBio}
                      onChange={(e) => setArtistEditBio(e.target.value)}
                      placeholder={'Tell listeners about your sound...'}
                      className="w-full px-3 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      value={artistEditInstagram}
                      onChange={(e) => setArtistEditInstagram(e.target.value)}
                      placeholder={'Instagram handle or URL'}
                      className="px-3 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                    />
                    <input
                      type="text"
                      value={artistEditTiktok}
                      onChange={(e) => setArtistEditTiktok(e.target.value)}
                      placeholder={'TikTok handle or URL'}
                      className="px-3 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                    />
                    <input
                      type="text"
                      value={artistEditYoutube}
                      onChange={(e) => setArtistEditYoutube(e.target.value)}
                      placeholder={'YouTube channel URL'}
                      className="px-3 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                    />
                  </div>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setArtistProfileError(null);
                        setIsEditingArtistProfile(false);
                      }}
                      className="px-4 py-2 rounded-full bg-[var(--surface-2)] text-xs font-semibold text-[var(--text-muted)] cursor-pointer"
                    >
                      {translate('cancel')}
                    </button>
                    <button
                      type="submit"
                      disabled={isSavingArtistProfile}
                      className="px-5 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>
                        {isSavingArtistProfile
                          ? 'Saving...'
                          : 'Save changes'}
                      </span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 2: UPLOAD (3-STEP WIZARD) ==================== */}
      {activeTab === 'upload' && (() => {
        const hasAudioSource = Boolean(audioFile || isValidHttpsUrl(audioUrlInput));
        const missingRequirements = [
          !hasAudioSource ? ('Audio file or HTTPS link') : null,
          !title.trim() ? ('Track title') : null,
          coverBlob && !artworkNoLogoConfirmed
            ? 'Clean artwork checkbox'
            : null,
          !rightsConfirmed ? ('Audio rights checkbox') : null,
        ].filter((item): item is string => Boolean(item));
        const isReadyForReview = missingRequirements.length === 0;

        return (
          <div className="rounded-[24px] bg-[var(--surface)] border border-[var(--border)] p-5 sm:p-6 space-y-6">
            {/* Release Mode Segmented Toggle (Single Track vs Album / EP) */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--border)]">
              <div>
                <h2 className="text-base font-bold text-[var(--text)]">
                  {translate('album_release_type', 'Release Type')}
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  {'Choose between releasing a single song or a multi-track Album / EP / Mixtape.'}
                </p>
              </div>
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setUploadMode('single')}
                  className={`min-h-[40px] px-4 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                    uploadMode === 'single'
                      ? 'bg-[var(--accent)] text-[var(--accent-contrast)] shadow-sm'
                      : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                  }`}
                >
                  <Music className="w-3.5 h-3.5" />
                  <span>{translate('album_single_track_mode', 'Single Track')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setUploadMode('album')}
                  className={`min-h-[40px] px-4 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                    uploadMode === 'album'
                      ? 'bg-[var(--accent)] text-[var(--accent-contrast)] shadow-sm'
                      : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                  }`}
                >
                  <Disc3 className="w-3.5 h-3.5" />
                  <span>{translate('album_multi_track_mode', 'Album / EP')}</span>
                </button>
              </div>
            </div>

            {uploadMode === 'album' ? (
              <AlbumUploadForm
                mode="studio"
                lockedArtist={currentArtist}
                defaultRegion={region || currentArtist?.country || 'Global'}
                onSuccess={(savedAlbum, savedTracks) => {
                  showNotice(
                    `Album "${savedAlbum.title}" (${savedTracks.length} tracks) saved! Public SEO link: /albums/${savedAlbum.id}`,
                    'ok'
                  );
                  setUploadMode('single');
                  setActiveTab('tracks');
                }}
                onCancel={() => setUploadMode('single')}
              />
            ) : (
              <>
            {/* Simple 3-Step Publish Overview */}
            <div className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="space-y-0.5">
                <div className="font-bold text-[var(--text)]">
                  {'Easy 3-step publish'}
                </div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {'Only audio, title, and rights confirmation are required. Cover artwork, mood, BPM, story, and lyrics are optional.'}
                </p>
              </div>
              <span className="px-3 py-1 rounded-full bg-[var(--surface)] border border-[var(--border)] text-[11px] font-mono text-[var(--accent-text)] font-bold shrink-0 self-start sm:self-center">
                {`Step ${uploadStep} of 3`}
              </span>
            </div>

            {/* Stepper Header */}
            <div className="flex items-center justify-between gap-2 pb-4 border-b border-[var(--border)]">
              {[
                { step: 1 as const, label: '1. Audio' },
                { step: 2 as const, label: '2. Details' },
                { step: 3 as const, label: '3. Publish' },
              ].map((s) => (
                <button
                  key={s.step}
                  type="button"
                  onClick={() => {
                    if (
                      s.step < uploadStep ||
                      (s.step === 2 && hasAudioSource) ||
                      (s.step === 3 && isReadyForReview)
                    ) {
                      setUploadStep(s.step);
                    }
                  }}
                  className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold transition cursor-pointer ${
                    uploadStep === s.step
                      ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                      : uploadStep > s.step
                      ? 'bg-[var(--surface-2)] text-[var(--accent-text)] border border-[var(--border)]'
                      : 'bg-[var(--surface-2)] text-[var(--text-muted)]'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            {uploadError && (
              <div className="p-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--danger)] text-xs text-[var(--danger)] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{uploadError}</span>
                </div>
                {uploadStep === 3 && (
                  <button
                    type="button"
                    disabled={isUploading}
                    onClick={() => void handlePublishOrDraft(false)}
                    className="px-3 py-1.5 rounded-lg bg-[var(--danger)] text-white text-[11px] font-bold shrink-0 cursor-pointer"
                  >
                    {'Retry'}
                  </button>
                )}
              </div>
            )}

            {/* Live Upload Requirements Checklist */}
            <div className="p-3.5 rounded-2xl bg-[var(--surface-2)]/70 border border-[var(--border)] space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                {'Upload requirements checklist'}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                {[
                  {
                    met: hasAudioSource,
                    label: 'Audio file (MP3/WAV/FLAC/M4A <= 120 MB) or HTTPS link',
                  },
                  {
                    met: Boolean(title.trim()),
                    label: 'Track title & genre metadata',
                  },
                  {
                    met: !coverBlob || artworkNoLogoConfirmed,
                    label: 'Clean 1:1 artwork (or official LOWERVIBE icon)',
                  },
                  {
                    met: rightsConfirmed,
                    label: 'Audio publishing rights confirmed',
                  },
                ].map((reqItem) => (
                  <div key={reqItem.label} className="flex items-center gap-2 text-[11px]">
                    <CheckCircle2
                      className={`w-3.5 h-3.5 shrink-0 ${
                        reqItem.met ? 'text-[var(--accent-text)]' : 'text-[var(--text-muted)]/50'
                      }`}
                    />
                    <span className={reqItem.met ? 'text-[var(--text)] font-medium' : 'text-[var(--text-muted)]'}>
                      {reqItem.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* STEP 1: AUDIO */}
            {uploadStep === 1 && (
              <div className="space-y-4">
                <div>
                  <h2 className="text-base font-bold text-[var(--text)]">
                    {'Step 1: Choose your song file'}
                  </h2>
                  <p className="text-xs text-[var(--text-muted)]">
                    {'MP3, WAV, FLAC, or M4A (max 120 MB)'}
                  </p>
                </div>

                <div
                  onClick={() => audioInputRef.current?.click()}
                  className="p-8 rounded-2xl border-2 border-dashed border-[var(--border)] hover:border-[var(--accent-text)] bg-[var(--surface-2)] text-center cursor-pointer transition space-y-2"
                >
                  <input
                    ref={audioInputRef}
                    type="file"
                    accept="audio/*,.mp3,.wav,.flac,.m4a,.aac,.ogg"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleAudioFile(f);
                    }}
                  />
                  {isAnalyzingAudio ? (
                    <div className="flex flex-col items-center gap-2">
                      <RefreshCw className="w-7 h-7 text-[var(--accent-text)] animate-spin" />
                      <span className="text-xs font-semibold text-[var(--text)]">
                        {'Checking audio file...'}
                      </span>
                    </div>
                  ) : audioFile ? (
                    <div className="space-y-1">
                      <FileAudio className="w-8 h-8 text-[var(--accent-text)] mx-auto" />
                      <div className="text-sm font-bold text-[var(--text)] truncate max-w-md mx-auto">
                        {audioFile.name}
                      </div>
                      <div className="text-xs font-mono text-[var(--text-muted)]">
                        {extractedMeta ? `${formatTime(extractedMeta.durationSeconds)} · ${extractedMeta.fileSizeFormatted}` : ''}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <UploadCloud className="w-8 h-8 text-[var(--text-muted)] mx-auto" />
                      <div className="text-sm font-semibold text-[var(--text)]">
                        {'Tap to choose an audio file'}
                      </div>
                      <div className="text-xs text-[var(--text-muted)]">
                        {'Max 120 MB · Fast resumable upload'}
                      </div>
                    </div>
                  )}
                </div>

                {duplicateAudioMatch && (
                  <div className="p-3.5 rounded-xl bg-[var(--surface-2)] border border-amber-500/50 text-xs text-amber-500 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      {`Warning: this exact audio file matches an existing track ("${duplicateAudioMatch.title}"). Uploading duplicates can cause copyright flags.`}
                    </span>
                  </div>
                )}

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[var(--text-muted)]">
                    {'Or paste a direct HTTPS audio link (optional if uploading a file)'}
                  </label>
                  <input
                    type="url"
                    value={audioUrlInput}
                    onChange={(e) => setAudioUrlInput(e.target.value)}
                    onBlur={async () => {
                      if (!audioFile && isValidHttpsUrl(audioUrlInput)) {
                        try {
                          const res = await probeAudioUrlMetadata(audioUrlInput.trim());
                          setProbedUrlDuration(res.durationSeconds);
                        } catch {}
                      }
                    }}
                    placeholder="https://..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                  />
                </div>

                <div className="flex items-center justify-between gap-3 pt-2">
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {hasAudioSource
                      ? 'Audio ready — continue to details.'
                      : 'Select an audio file or link to continue.'}
                  </span>
                  <button
                    type="button"
                    disabled={!hasAudioSource}
                    onClick={() => setUploadStep(2)}
                    className="px-6 py-2.5 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <span>{'Next: Details'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* STEP 2: DETAILS & SQUARE COVER */}
            {uploadStep === 2 && (
              <div className="space-y-5">
                {/* Required Section */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--accent-text)]">
                      {'Required to publish'}
                    </h3>
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {'Fields marked * are needed'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-[var(--text)]">
                        {'Track title *'}
                      </label>
                      <input
                        type="text"
                        required
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder={'Enter song title'}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-sm text-[var(--text)]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-[var(--text)]">
                        {'Genre'}
                      </label>
                      <GenreSelectOrCustom
                        value={genre}
                        onChange={setGenre}
                        onCustomGenreCreated={(name: string) => {
                          upsertGenre(name, { region }).catch(() => {});
                        }}
                      />
                    </div>
                  </div>

                  {/* Cover Art Upload (Optional — uses LOWERVIBE icon logo automatically if omitted) */}
                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-[var(--text)]">
                      {'Cover artwork (Optional · Auto-uses LOWERVIBE icon if skipped)'}
                    </label>
                    <div
                      onClick={() => coverInputRef.current?.click()}
                      className="p-4 rounded-2xl border border-dashed border-[var(--border)] hover:border-[var(--accent-text)] bg-[var(--surface-2)] flex items-center gap-4 cursor-pointer"
                    >
                      <input
                        ref={coverInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleCoverFile(f);
                        }}
                      />
                      <div className="w-16 h-16 rounded-xl bg-[var(--surface)] border border-[var(--border)] overflow-hidden shrink-0 flex items-center justify-center">
                        <img
                          src={coverPreview || LOWERVIBE_ICON_ARTWORK}
                          alt={
                            coverPreview
                              ? 'Cover preview'
                              : 'Default LOWERVIBE cover logo'
                          }
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[var(--text)] truncate">
                          {coverPreview
                            ? coverOriginalName
                            : 'Tap to upload custom cover (or leave default LOWERVIBE icon)'}
                        </div>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          {coverCompressionNote ||
                            ('Optional 1:1 WebP cover. If skipped, LOWERVIBE applies your official icon artwork automatically.')}
                        </p>
                      </div>
                    </div>
                    {coverError && (
                      <p className="text-xs text-[var(--danger)] font-medium">{coverError}</p>
                    )}
                  </div>

                  {/* Required Checkboxes */}
                  <div className="space-y-2">
                    {coverBlob && (
                      <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] cursor-pointer text-xs text-[var(--text)]">
                        <input
                          type="checkbox"
                          checked={artworkNoLogoConfirmed}
                          onChange={(e) => setArtworkNoLogoConfirmed(e.target.checked)}
                          className="mt-0.5 accent-[var(--accent)]"
                        />
                        <span>
                          {"This artwork has no other platform's logo and I own the rights *"}
                        </span>
                      </label>
                    )}

                    <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] cursor-pointer text-xs text-[var(--text)]">
                      <input
                        type="checkbox"
                        checked={rightsConfirmed}
                        onChange={(e) => setRightsConfirmed(e.target.checked)}
                        className="mt-0.5 accent-[var(--accent)]"
                      />
                      <span>
                        {'I own or control the rights to publish this audio recording *'}
                      </span>
                    </label>
                  </div>
                </div>

                {/* Optional Details Section */}
                <div className="pt-4 border-t border-[var(--border)] space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                      {'Optional details (you can skip)'}
                    </h3>
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {'Pick preset, write custom, or skip'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-[var(--text)]">
                        {'Country'}
                      </label>
                      <RegionSelect
                        value={region}
                        onChange={setRegion}
                        className="w-full px-3 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <label className="text-xs font-semibold text-[var(--text)]">
                        {'Mood'}{' '}
                        <span className="text-[var(--text-muted)] font-normal">
                          {'(optional · preset, custom, or skip)'}
                        </span>
                      </label>
                      <MoodSelectOrCustom
                        value={mood}
                        onChange={setMood}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-[var(--text)]">
                        {'BPM (optional)'}
                      </label>
                      <input
                        type="number"
                        min={40}
                        max={240}
                        placeholder={'Auto BPM'}
                        value={bpm}
                        onChange={(e) => setBpm(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs font-mono text-[var(--text)]"
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <label className="text-xs font-semibold text-[var(--text)]">
                        {'About this song (optional)'}
                      </label>
                      <input
                        type="text"
                        value={story}
                        onChange={(e) => setStory(e.target.value)}
                        placeholder={'Share credits or story behind the track...'}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-[var(--text)]">
                        {'Lyrics (Artist-written · Any language)'}
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        {isRecognizingLyrics && (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--accent-text)]">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            <span>{'Syncing with beat...'}</span>
                          </span>
                        )}
                        {!isRecognizingLyrics && detectedSongLanguage && (
                          <span className="text-[11px] font-mono text-[var(--accent-text)]">
                            {`Language: ${detectedSongLanguage}`}
                          </span>
                        )}
                        {(() => {
                          const p = parseLrc(lyrics);
                          if (!p.hasLyrics) return null;
                          return (
                            <span className="text-[11px] font-mono text-[var(--text-muted)] tabular-nums">
                              {p.isSynced
                                ? `Synced LRC · ${p.lines.length} lines`
                                : `${p.plainLines.length} lines`}
                            </span>
                          );
                        })()}
                        {(audioFile || isValidHttpsUrl(audioUrlInput)) && (
                          <button
                            type="button"
                            disabled={isRecognizingLyrics}
                            onClick={() =>
                              void runBeatSyncForLyrics(
                                audioFile,
                                audioUrlInput.trim(),
                                extractedMeta
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--accent)]/15 hover:bg-[var(--accent)]/25 border border-[var(--accent)]/35 text-[11px] font-bold text-[var(--accent-text)] cursor-pointer transition disabled:opacity-50"
                          >
                            <Mic2 className="w-3 h-3" />
                            <span>{'Sync to beat'}</span>
                          </button>
                        )}
                        <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--surface-2)] hover:bg-[var(--surface)] border border-[var(--border)] text-[11px] font-semibold text-[var(--text)] cursor-pointer transition">
                          <AlignLeft className="w-3 h-3 text-[var(--accent-text)]" />
                          <span>{'Import .lrc / .txt'}</span>
                          <input
                            type="file"
                            accept=".lrc,.txt,text/plain"
                            className="sr-only"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              try {
                                const text = await file.text();
                                setLyrics(text);
                              } catch {}
                              e.target.value = '';
                            }}
                          />
                        </label>
                      </div>
                    </div>
                    <textarea
                      rows={4}
                      value={lyrics}
                      onChange={(e) => setLyrics(e.target.value)}
                      placeholder={
                        'Write your real lyrics line by line in any language — LOWERVIBE detects where the beat starts and syncs them automatically...'
                      }
                      className="w-full px-3.5 py-2 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs font-mono text-[var(--text)]"
                    />
                  </div>
                </div>

                {/* Publish Readiness Indicator */}
                <div className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] flex items-center justify-between gap-3 text-xs">
                  {isReadyForReview ? (
                    <span className="inline-flex items-center gap-2 font-semibold text-[var(--accent-text)]">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>
                        {'All required fields ready — tap Next: Review to publish.'}
                      </span>
                    </span>
                  ) : (
                    <span className="text-[var(--text-muted)]">
                      <strong className="text-[var(--text)]">
                        {'Still needed:'}
                      </strong>{' '}
                      {missingRequirements.join(' · ')}
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => setUploadStep(1)}
                    className="px-4 py-2 rounded-full bg-[var(--surface-2)] text-xs font-semibold text-[var(--text)] flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>{translate('back')}</span>
                  </button>
                  <button
                    type="button"
                    disabled={!isReadyForReview}
                    onClick={() => setUploadStep(3)}
                    className="px-6 py-2.5 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <span>{'Next: Review & Publish'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* STEP 3: REVIEW & PUBLISH / SAVE DRAFT */}
            {uploadStep === 3 && (
              <div className="space-y-5">
                <div className="flex items-center gap-4 p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)]">
                  <img
                    src={coverPreview || LOWERVIBE_ICON_ARTWORK}
                    alt={title}
                    className="w-20 h-20 rounded-xl object-cover shrink-0 border border-[var(--border)]"
                  />
                  <div className="min-w-0 space-y-1">
                    <div className="text-base font-extrabold text-[var(--text)] truncate">{title}</div>
                    <div className="text-xs text-[var(--text-muted)]">
                      {currentArtist?.name || currentUser.name} · {translateGenreCategory(genre, language)} · {region}
                      {mood.trim() ? ` · ${mood.trim()}` : ''}
                    </div>
                    <div className="text-xs font-mono text-[var(--text-muted)]">
                      {extractedMeta
                        ? `${formatTime(extractedMeta.durationSeconds)} · ${bpm} BPM · ${extractedMeta.fileSizeFormatted}`
                        : probedUrlDuration
                        ? `${formatTime(probedUrlDuration)} · ${bpm} BPM`
                        : `${bpm} BPM`}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] space-y-0.5">
                    <div className="font-bold text-[var(--text)]">
                      {'Publish track (Live now)'}
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {'Appears immediately on Home, Discover, and your Artist page for streaming and sharing.'}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] space-y-0.5">
                    <div className="font-bold text-[var(--text)]">
                      {'Save draft (Private)'}
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {'Uploads and saves securely inside Studio Tracks only — tap Publish anytime later.'}
                    </p>
                  </div>
                </div>

                {isUploading && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-xs font-semibold text-[var(--accent-text)]">
                      <span>{uploadStatusText || ('Uploading...')}</span>
                      <span className="font-mono tabular-nums">{uploadProgress}%</span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-[var(--surface-2)] overflow-hidden">
                      <div
                        className="h-full bg-[var(--accent)] transition-all duration-200"
                        style={{ width: `${uploadProgress}%` }}
                      />
                    </div>
                    {activeUploadControllerRef.current && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (isUploadPaused) {
                              activeUploadControllerRef.current?.resume();
                              setIsUploadPaused(false);
                            } else {
                              activeUploadControllerRef.current?.pause();
                              setIsUploadPaused(true);
                            }
                          }}
                          className="px-3 py-1 rounded-full bg-[var(--surface-2)] border border-[var(--border)] text-[11px] font-semibold text-[var(--text)] cursor-pointer"
                        >
                          {isUploadPaused
                            ? 'Resume upload'
                            : 'Pause upload'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            activeUploadControllerRef.current?.cancel();
                          }}
                          className="px-3 py-1 rounded-full bg-[var(--surface-2)] border border-[var(--border)] text-[11px] font-semibold text-[var(--danger)] cursor-pointer"
                        >
                          {translate('cancel')}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    disabled={isUploading}
                    onClick={() => setUploadStep(2)}
                    className="px-4 py-2.5 rounded-full bg-[var(--surface-2)] text-xs font-semibold text-[var(--text)] flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>{'Back to details'}</span>
                  </button>

                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      disabled={isUploading}
                      onClick={() => handlePublishOrDraft(true)}
                      className="px-5 py-2.5 rounded-full bg-[var(--surface-2)] border border-[var(--border)] text-xs font-bold text-[var(--text)] cursor-pointer disabled:opacity-50"
                    >
                      {'Save draft'}
                    </button>
                    <button
                      type="button"
                      disabled={isUploading}
                      onClick={() => handlePublishOrDraft(false)}
                      className="px-6 py-2.5 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {isUploading
                        ? 'Publishing...'
                        : 'Publish track'}
                    </button>
                  </div>
                </div>
              </div>
            )}
              </>
            )}
          </div>
        );
      })()}

      {/* ==================== TAB 3: TRACKS (REAL-TIME FIRESTORE METRICS & EARNINGS) ==================== */}
      {activeTab === 'tracks' && (
        <div className="space-y-4">
          {/* Real-time Tracks Summary & Controls Bar */}
          <div className="p-4 sm:p-5 rounded-[24px] bg-[var(--surface)] border border-[var(--border)] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base font-bold text-[var(--text)]">
                    {'Your tracks & live metrics'}
                  </h2>
                  {liveTrackMetrics.isSynced && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--surface-2)] border border-[var(--border)] text-[10px] font-mono text-[var(--accent-text)]">
                      <Radio className="w-3 h-3" />
                      <span>{'Live'}</span>
                    </span>
                  )}
                </div>
                <p className="text-xs text-[var(--text-muted)]">
                  {'Real-time plays, verified 30s+ streams, likes, and MWK earnings synced from Firestore'}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setActiveTab('upload')}
                className="px-4 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{'Upload track'}</span>
              </button>
            </div>

            {liveTrackMetrics.listenerError && (
              <div className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--danger)] text-xs text-[var(--danger)] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{liveTrackMetrics.listenerError}</span>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)]">
                <div className="text-[11px] text-[var(--text-muted)]">
                  {'Total live plays'}
                </div>
                <div className="text-base font-mono font-extrabold text-[var(--text)] tabular-nums mt-0.5">
                  {totalPlays.toLocaleString()}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)]">
                <div className="text-[11px] text-[var(--text-muted)]">
                  {'Verified 30s+'}
                </div>
                <div className="text-base font-mono font-extrabold text-[var(--text)] tabular-nums mt-0.5">
                  {liveTrackMetrics.totalVerifiedLedgerPlays.toLocaleString()}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)]">
                <div className="text-[11px] text-[var(--text-muted)]">
                  {'Likes · Saves'}
                </div>
                <div className="text-base font-mono font-extrabold text-[var(--text)] tabular-nums mt-0.5">
                  {totalLikes.toLocaleString()} · {liveTrackMetrics.totalDownloads.toLocaleString()}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)]">
                <div className="text-[11px] text-[var(--text-muted)]">
                  {'Catalog earned'}
                </div>
                <div className="text-base font-mono font-extrabold text-[var(--accent-text)] tabular-nums mt-0.5">
                  {liveTrackMetrics.totalEarningsMwk.toLocaleString()} MWK
                </div>
              </div>
            </div>

            {liveTrackMetrics.songs.length > 0 && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={tracksSearchQuery}
                    onChange={(e) => setTracksSearchQuery(e.target.value)}
                    placeholder={'Filter your songs by title or genre...'}
                    className="w-full pl-8 pr-3 py-2 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setTracksSortBy((prev) =>
                      prev === 'newest' ? 'plays' : prev === 'plays' ? 'earnings' : 'newest'
                    )
                  }
                  className="px-3.5 py-2 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs font-semibold text-[var(--text)] inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
                >
                  <ArrowUpDown className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                  <span>
                    {'Sort:'}{' '}
                    {tracksSortBy === 'newest'
                      ? 'Newest'
                      : tracksSortBy === 'plays'
                      ? 'Most Played'
                      : 'Top Earning'}
                  </span>
                </button>
              </div>
            )}
          </div>

          {myAlbums.length > 0 && (
            <div className="p-4 sm:p-5 rounded-[24px] bg-[var(--surface)] border border-[var(--border)] space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[var(--text)] flex items-center gap-2">
                  <Disc3 className="w-4 h-4 text-[var(--accent-text)]" />
                  <span>
                    {translate('albums_and_eps', 'Albums & EPs')} ({myAlbums.length})
                  </span>
                </h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {myAlbums.map((album) => {
                  const albumTrackList = myTracks
                    .filter((t) => t.albumId === album.id || album.trackIds.includes(t.id))
                    .sort((a, b) => (a.trackNumber || 999) - (b.trackNumber || 999));
                  const isConfirmDel = confirmDeleteAlbumId === album.id;
                  return (
                    <div
                      key={album.id}
                      className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] flex items-center gap-3.5"
                    >
                      <img
                        src={album.coverArt || LOWERVIBE_ICON_ARTWORK}
                        alt={album.title}
                        referrerPolicy="no-referrer"
                        className="w-16 h-16 rounded-xl object-cover shrink-0 border border-[var(--border)]"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-sm font-bold text-[var(--text)] truncate">{album.title}</div>
                        <div className="text-xs text-[var(--text-muted)]">
                          {album.albumType.toUpperCase()} · {albumTrackList.length || album.trackCount || album.trackIds.length}{' '}
                          {'tracks'} ·{' '}
                          {album.isDraft ? ('Draft') : 'Published'}
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap pt-1">
                          {albumTrackList.length > 0 && (
                            <button
                              type="button"
                              onClick={() => playTrackList(albumTrackList, 0)}
                              className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-[var(--accent-contrast)] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Play className="w-3 h-3 fill-current" />
                              <span>{translate('album_play', 'Play album')}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              void updateAlbum(album.id, { isDraft: !album.isDraft })
                                .then(() => {
                                  showNotice(
                                    album.isDraft
                                      ? 'Album published'
                                      : 'Album moved to draft',
                                    'ok'
                                  );
                                })
                                .catch((err) => {
                                  showNotice(
                                    err instanceof Error ? err.message : 'Failed to update album',
                                    'err'
                                  );
                                });
                            }}
                            className="px-2.5 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[11px] font-semibold text-[var(--text)] cursor-pointer"
                          >
                            {album.isDraft ? ('Publish') : 'Set draft'}
                          </button>
                          {isConfirmDel ? (
                            <>
                              <button
                                type="button"
                                onClick={async () => {
                                  const res = await deleteAlbum(album.id);
                                  setConfirmDeleteAlbumId(null);
                                  showNotice(
                                    res.success
                                      ? 'Album deleted'
                                      : res.error || 'Could not delete album',
                                    res.success ? 'ok' : 'err'
                                  );
                                }}
                                className="px-2.5 py-1 rounded-lg bg-[var(--danger)] text-white text-[11px] font-bold cursor-pointer"
                              >
                                {'Confirm'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteAlbumId(null)}
                                className="px-2 py-1 text-[11px] text-[var(--text-muted)] cursor-pointer"
                              >
                                {translate('cancel', 'Cancel')}
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteAlbumId(album.id)}
                              className="p-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                              title={'Delete album'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="rounded-[24px] bg-[var(--surface)] border border-[var(--border)] overflow-hidden">
            {liveTrackMetrics.songs.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <Music className="w-8 h-8 text-[var(--text-muted)] mx-auto" />
                <div className="text-sm font-bold text-[var(--text)]">
                  {'No songs uploaded yet'}
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('upload')}
                  className="px-5 py-2.5 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold cursor-pointer"
                >
                  {'Upload your first track'}
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {(() => {
                  const q = tracksSearchQuery.trim().toLowerCase();
                  const filtered = liveTrackMetrics.songs.filter(({ track }) => {
                    if (!q) return true;
                    return (
                      track.title.toLowerCase().includes(q) ||
                      (track.genre || '').toLowerCase().includes(q) ||
                      translateGenreCategory(track.genre, language).toLowerCase().includes(q)
                    );
                  });

                  const sorted = [...filtered].sort((a, b) => {
                    if (tracksSortBy === 'plays') return b.effectivePlays - a.effectivePlays;
                    if (tracksSortBy === 'earnings') {
                      return b.earnedMwk - a.earnedMwk || b.effectivePlays - a.effectivePlays;
                    }
                    return (
                      new Date(b.track.releaseDate || b.track.createdAt || 0).getTime() -
                      new Date(a.track.releaseDate || a.track.createdAt || 0).getTime()
                    );
                  });

                  if (sorted.length === 0) {
                    return (
                      <div className="p-8 text-center text-xs text-[var(--text-muted)]">
                        {`No songs match “${tracksSearchQuery}”.`}
                      </div>
                    );
                  }

                  return sorted.map((metric) => {
                    const { track, effectivePlays, verifiedLedgerPlays, totalLikes: rowLikes, totalDownloads: rowDownloads, earnedMwk, sharePct } = metric;
                    const isTrackActive = currentTrack?.id === track.id;
                    const isEditing = editingTrackId === track.id;
                    const isConfirmingDel = confirmDeleteId === track.id;
                    const isSavingRow = savingTrackId === track.id;
                    const isTogglingRow = togglingTrackId === track.id;
                    const isDeletingRow = deletingTrackId === track.id;

                    return (
                      <div key={track.id} className="p-4 sm:p-5 space-y-3 hover:bg-[var(--surface-2)]/35 transition-colors">
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                          <div className="flex items-center gap-3.5 min-w-0 flex-1">
                            <div className="relative w-14 h-14 rounded-xl overflow-hidden shrink-0 border border-[var(--border)] bg-[var(--surface-2)]">
                              <img
                                src={track.coverArt || LOWERVIBE_ICON_ARTWORK}
                                alt={track.title}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                              <button
                                type="button"
                                onClick={() => (isTrackActive ? togglePlayPause() : playTrack(track))}
                                aria-label={isTrackActive && isPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
                                className="absolute inset-0 bg-black/45 flex items-center justify-center text-white opacity-0 hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                              >
                                {isTrackActive && isPlaying ? (
                                  <Pause className="w-4 h-4 fill-current" />
                                ) : (
                                  <Play className="w-4 h-4 fill-current ml-0.5" />
                                )}
                              </button>
                            </div>

                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span
                                  onClick={() => {
                                    setActiveDetailTrack(track);
                                    onOpenTrackDetails(track);
                                  }}
                                  className="text-sm font-bold text-[var(--text)] truncate cursor-pointer hover:underline"
                                >
                                  {track.title}
                                </span>
                                <span className="text-[11px] font-medium text-[var(--text-muted)]">
                                  · {track.isDraft ? ('Draft') : 'Published'} ·{' '}
                                  {translateGenreCategory(track.genre, language)}
                                </span>
                                {track.moderationStatus && track.moderationStatus !== 'published' && (
                                  <span
                                    className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold uppercase border ${
                                      track.moderationStatus === 'rejected'
                                        ? 'bg-[var(--danger)]/10 text-[var(--danger)] border-[var(--danger)]/30'
                                        : 'bg-[var(--surface-2)] text-[var(--violet)] border-[var(--border)]'
                                    }`}
                                  >
                                    {track.moderationStatus === 'rejected'
                                      ? 'Needs attention'
                                      : track.moderationStatus === 'in_review'
                                      ? 'In review'
                                      : 'Draft'}
                                  </span>
                                )}
                              </div>

                              {track.moderationFeedback && (
                                <div className="p-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-[11px] text-[var(--text)]">
                                  <span className="font-bold text-[var(--violet)]">
                                    {'Moderation note: '}
                                  </span>
                                  <span>{track.moderationFeedback}</span>
                                </div>
                              )}

                              {/* Real-time Firestore Playback Metrics Strip */}
                              <div className="flex items-center flex-wrap gap-x-3 gap-y-1 text-xs font-mono tabular-nums text-[var(--text-muted)]">
                                <span className="inline-flex items-center gap-1 text-[var(--text)] font-semibold">
                                  <Play className="w-3 h-3 text-[var(--accent-text)]" />
                                  {effectivePlays.toLocaleString()} {'plays'}
                                </span>
                                {verifiedLedgerPlays > 0 && (
                                  <span>
                                    {verifiedLedgerPlays.toLocaleString()} {'verified 30s+'}
                                  </span>
                                )}
                                <span className="inline-flex items-center gap-1">
                                  <Heart className="w-3 h-3" />
                                  {rowLikes.toLocaleString()}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <Download className="w-3 h-3" />
                                  {rowDownloads.toLocaleString()}
                                </span>
                                {sharePct > 0 && (
                                  <span>
                                    {sharePct}% {'catalog share'}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => navigate(`/tracks/${encodeURIComponent(track.id)}`)}
                                  className="hover:text-[var(--accent-text)] hover:underline cursor-pointer"
                                  title={'Open song page'}
                                >
                                  ID: {track.id}
                                </button>
                              </div>

                              {totalPlays > 0 && (
                                <div className="w-full max-w-[240px] h-1 rounded-full bg-[var(--surface-2)] overflow-hidden">
                                  <div
                                    className="h-full bg-[var(--accent)] transition-all duration-300"
                                    style={{ width: `${Math.max(3, sharePct)}%` }}
                                  />
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Real-time Attached Track Earnings + Quick Actions */}
                          <div className="flex flex-wrap items-center justify-between lg:justify-end gap-3 shrink-0">
                            <div className="px-3.5 py-2 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-left lg:text-right min-w-[140px]">
                              {isMonetized ? (
                                <>
                                  <div className="text-sm font-mono font-extrabold text-[var(--accent-text)] tabular-nums">
                                    {earnedMwk.toLocaleString()} MWK
                                  </div>
                                  <div className="text-[10px] font-mono text-[var(--text-muted)]">
                                    @{monetizationConfig.ratePerPlayMwk} MWK/{'play · Live'}
                                  </div>
                                </>
                              ) : (
                                <>
                                  <div className="text-xs font-mono font-bold text-[var(--text-muted)] tabular-nums flex items-center lg:justify-end gap-1">
                                    <Lock className="w-3 h-3" />
                                    <span>0 MWK</span>
                                  </div>
                                  <div className="text-[10px] text-[var(--text-muted)]">
                                    {'Unlocks on eligibility'}
                                  </div>
                                </>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setActiveShareTrack(track)}
                                className="px-3 py-1.5 rounded-xl bg-[var(--accent)]/12 border border-[var(--accent)]/35 text-xs font-semibold text-[var(--accent-text)] cursor-pointer flex items-center gap-1 hover:bg-[var(--accent)] hover:text-[var(--accent-contrast)] transition-colors"
                              >
                                <Share2 className="w-3.5 h-3.5" />
                                <span>{translate('share')}</span>
                              </button>

                              <button
                                type="button"
                                  onClick={() => {
                                    if (isEditing) {
                                      setEditingTrackId(null);
                                    } else {
                                      setEditingTrackId(track.id);
                                      setEditTitle(track.title);
                                      setEditGenre(track.genre);
                                      setEditMood(track.mood || '');
                                      setEditStory(track.story || '');
                                      setEditLyrics(track.lyrics || '');
                                    }
                                  }}
                                  className="px-3 py-1.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs font-semibold text-[var(--text)] cursor-pointer flex items-center gap-1 hover:border-[var(--accent)] transition-colors"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  <span>{'Edit'}</span>
                                </button>

                                <button
                                  type="button"
                                  disabled={isTogglingRow}
                                  onClick={async () => {
                                    setTogglingTrackId(track.id);
                                    const res = await toggleDraftTrack(track.id);
                                    setTogglingTrackId(null);
                                    if (!res.success) {
                                      showNotice(
                                        res.error || ('Could not update track status.'),
                                        'err'
                                      );
                                      return;
                                    }
                                    showNotice(
                                      track.isDraft
                                        ? 'Track published.'
                                        : 'Moved to drafts.'
                                    );
                                  }}
                                  className="px-3 py-1.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs font-semibold text-[var(--text)] cursor-pointer hover:border-[var(--accent)] transition-colors disabled:opacity-50"
                                >
                                  {isTogglingRow
                                    ? 'Updating...'
                                    : track.isDraft
                                    ? 'Publish'
                                    : 'Unpublish'}
                                </button>

                                {!isConfirmingDel ? (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(track.id)}
                                    className="p-1.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer transition-colors"
                                    title={'Delete track'}
                                    aria-label={`Delete ${track.title}`}
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                ) : (
                                  <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[var(--surface-2)] border border-[var(--danger)]/40">
                                    <span className="text-[11px] text-[var(--text)]">
                                      {'Are you sure?'}
                                    </span>
                                    <button
                                      type="button"
                                      disabled={isDeletingRow}
                                      onClick={() => handleDeleteTrackConfirm(track)}
                                      className="px-2 py-0.5 rounded-lg bg-[var(--danger)] text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                                    >
                                      {isDeletingRow ? '...' : 'Delete'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(null)}
                                      className="text-[11px] text-[var(--text-muted)] cursor-pointer"
                                    >
                                      {translate('cancel')}
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>

                          {isEditing && (
                            <div className="p-4 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] space-y-3">
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <input
                                  type="text"
                                  value={editTitle}
                                  onChange={(e) => setEditTitle(e.target.value)}
                                  placeholder={'Title'}
                                  className="px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--text)]"
                                />
                                <GenreSelectOrCustom value={editGenre} onChange={setEditGenre} />
                              </div>
                              <div className="space-y-1">
                                <label className="text-[11px] font-semibold text-[var(--text-muted)]">
                                  {'Mood (optional)'}
                                </label>
                                <MoodSelectOrCustom
                                  value={editMood}
                                  onChange={setEditMood}
                                  className="flex-1 min-w-0 px-3 py-2 bg-[var(--surface)] border border-[var(--border)] rounded-xl text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                                />
                              </div>
                              <textarea
                                rows={2}
                                value={editStory}
                                onChange={(e) => setEditStory(e.target.value)}
                                placeholder={'About this track'}
                                className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--text)]"
                              />
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <label className="text-[11px] font-semibold text-[var(--text-muted)]">
                                    {'Lyrics / LRC synced'}
                                  </label>
                                  <div className="flex items-center gap-2">
                                    {(() => {
                                      const p = parseLrc(editLyrics);
                                      if (!p.hasLyrics) return null;
                                      return (
                                        <span className="text-[10.5px] font-mono text-[var(--accent-text)] tabular-nums">
                                          {p.isSynced
                                            ? `LRC · ${p.lines.length}`
                                            : `${p.plainLines.length} lines`}
                                        </span>
                                      );
                                    })()}
                                    {track.audioUrl && (
                                      <button
                                        type="button"
                                        disabled={isDetectingEditLyrics}
                                        onClick={async () => {
                                          if (!editLyrics.trim()) {
                                            showNotice(
                                              'Write your real lyrics first so we can sync them with the beat.',
                                              'err'
                                            );
                                            return;
                                          }
                                          setIsDetectingEditLyrics(true);
                                          try {
                                            const res = await syncArtistLyricsToBeat({
                                              lyrics: editLyrics.trim(),
                                              audioUrl: track.audioUrl,
                                              title: editTitle.trim() || track.title,
                                              artistName: track.artistName,
                                              durationSeconds: track.durationSeconds,
                                            });
                                            setEditLyrics(res.rawLyrics);
                                            const beatLabel = formatTime(Math.round(res.beatStartSeconds));
                                            const vocalLabel = formatTime(Math.round(res.vocalStartSeconds));
                                            showNotice(
                                              `Lyrics synced to beat (${beatLabel} · Vocals ${vocalLabel}).`
                                            );
                                          } catch (err) {
                                            showNotice(
                                              err instanceof Error
                                                ? err.message
                                                : 'Could not sync lyrics to beat.',
                                              'err'
                                            );
                                          } finally {
                                            setIsDetectingEditLyrics(false);
                                          }
                                        }}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--accent)]/12 border border-[var(--accent)]/35 text-[10.5px] font-semibold text-[var(--accent-text)] cursor-pointer disabled:opacity-50"
                                      >
                                        {isDetectingEditLyrics ? (
                                          <Loader2 className="w-3 h-3 animate-spin" />
                                        ) : (
                                          <Mic2 className="w-3 h-3" />
                                        )}
                                        <span>
                                          {isDetectingEditLyrics
                                            ? 'Syncing...'
                                            : 'Sync to beat'}
                                        </span>
                                      </button>
                                    )}
                                    <label className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[10.5px] font-semibold text-[var(--text)] cursor-pointer">
                                      <AlignLeft className="w-3 h-3 text-[var(--accent-text)]" />
                                      <span>{'Import .lrc'}</span>
                                      <input
                                        type="file"
                                        accept=".lrc,.txt,text/plain"
                                        className="sr-only"
                                        onChange={async (e) => {
                                          const file = e.target.files?.[0];
                                          if (!file) return;
                                          try {
                                            const text = await file.text();
                                            setEditLyrics(text);
                                          } catch {}
                                          e.target.value = '';
                                        }}
                                      />
                                    </label>
                                  </div>
                                </div>
                                <textarea
                                  rows={3}
                                  value={editLyrics}
                                  onChange={(e) => setEditLyrics(e.target.value)}
                                  placeholder={
                                    'Write real lyrics in any language or paste [00:12.40] LRC lines...'
                                  }
                                  className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-mono text-[var(--text)]"
                                />
                              </div>
                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingTrackId(null)}
                                  className="px-3 py-1.5 text-xs text-[var(--text-muted)] cursor-pointer"
                                >
                                  {translate('cancel')}
                                </button>
                                <button
                                  type="button"
                                  disabled={isSavingRow}
                                  onClick={async () => {
                                    setSavingTrackId(track.id);
                                    try {
                                      const nextGenre = normalizeGenreCategory(editGenre || track.genre);
                                      const nextMood = editMood.trim();
                                      let finalEditLyrics = editLyrics.trim();
                                      if (
                                        finalEditLyrics &&
                                        !parseLrc(finalEditLyrics).isSynced &&
                                        track.audioUrl
                                      ) {
                                        try {
                                          const synced = await Promise.race([
                                            syncArtistLyricsToBeat({
                                              lyrics: finalEditLyrics,
                                              audioUrl: track.audioUrl,
                                              title: editTitle.trim() || track.title,
                                              artistName: track.artistName,
                                              durationSeconds: track.durationSeconds,
                                            }),
                                            new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 10_000)),
                                          ]);
                                          if (synced?.rawLyrics) finalEditLyrics = synced.rawLyrics;
                                        } catch {}
                                      }
                                      await updateTrack(track.id, {
                                        title: editTitle.trim() || track.title,
                                        genre: nextGenre,
                                        mood: nextMood,
                                        vibeTags: [nextGenre, ...(nextMood ? [nextMood] : [])].filter(Boolean),
                                        story: editStory.trim(),
                                        lyrics: finalEditLyrics,
                                      });
                                      clearCachedTrackLyrics(track.id);
                                      setEditingTrackId(null);
                                      showNotice('Track updated.');
                                    } catch (err) {
                                      showNotice(
                                        err instanceof Error
                                          ? err.message
                                          : 'Could not update track.',
                                        'err'
                                      );
                                    } finally {
                                      setSavingTrackId(null);
                                    }
                                  }}
                                  className="px-4 py-1.5 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold cursor-pointer disabled:opacity-50"
                                >
                                  {isSavingRow ? ('Saving...') : translate('save')}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    });
                })()}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 4: ANALYTICS ==================== */}
      {activeTab === 'analytics' && (
        <StudioStatsTab
          artistId={currentArtist?.id}
          artistName={currentArtist?.name}
          userArtistId={currentUser.artistId}
          userName={currentUser.name}
          isAdmin={Boolean(isAdmin)}
          isMonetized={isMonetized}
          ratePerPlayMwk={monetizationConfig.ratePerPlayMwk}
          fallbackTracks={tracks}
          currentTrackId={currentTrack?.id}
          isPlaying={isPlaying}
          onPlayTrack={playTrack}
          onTogglePlayPause={togglePlayPause}
          onOpenTrackDetails={(track) => {
            setActiveDetailTrack(track);
            onOpenTrackDetails(track);
          }}
          onGoToUpload={() => setActiveTab('upload')}
        />
      )}

      {/* ==================== TAB 5: MONETIZATION (STRICTLY GATED) ==================== */}
      {activeTab === 'monetization' && (
        <div className="space-y-6">
          {!isMonetized ? (
            /* LOCKED / PENDING / REJECTED / SUSPENDED SCREEN — ZERO EARNINGS SHOWN */
            <div className="rounded-[24px] bg-[var(--surface)] border border-[var(--border)] p-6 space-y-6">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] flex items-center justify-center text-[var(--text-muted)] shrink-0">
                  <Lock className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-lg font-extrabold text-[var(--text)]">
                      {monetizationStatus === 'pending'
                        ? 'Monetization under review'
                        : monetizationStatus === 'rejected'
                        ? 'Monetization not approved'
                        : monetizationStatus === 'suspended'
                        ? 'Monetization paused'
                        : 'Monetization locked'}
                    </h2>
                  </div>
                  <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                    {monetizationStatus === 'pending'
                      ? 'We received your application. You will get a notification when an admin completes the review.'
                      : monetizationStatus === 'rejected'
                      ? `${currentArtist?.monetizationRejectionReason || 'Your profile did not pass review yet.'} You can re-apply after ${monetizationConfig.reapplyCooldownDays} days.`
                      : monetizationStatus === 'suspended'
                      ? currentArtist?.monetizationRevokedReason ||
                        ('Monetization is currently paused.')
                      : 'Meet every goal below and request review before earnings and withdrawals unlock.'}
                  </p>
                </div>
              </div>

              {/* Live Progress Bars */}
              <div className="space-y-3">
                <div className="text-xs font-bold text-[var(--text)]">
                  {'Eligibility checklist'}
                </div>
                {eligibilityChecks.map((check) => {
                  const pct = Math.min(100, Math.round((check.current / Math.max(1, check.target)) * 100));
                  return (
                    <div
                      key={check.label}
                      className="p-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[var(--text)]">{check.label}</span>
                        <span className={check.met ? 'text-[var(--accent-text)] font-bold' : 'text-[var(--text-muted)]'}>
                          {check.met ? ('Done') : `${pct}%`}
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-[var(--surface)] overflow-hidden">
                        <div
                          className="h-full bg-[var(--accent)] transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Request Review Action */}
              {currentArtist && monetizationStatus !== 'pending' && monetizationStatus !== 'suspended' && (
                <div className="pt-2 border-t border-[var(--border)] space-y-3">
                  <label className="flex items-start gap-2.5 text-xs text-[var(--text-muted)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={termsAcceptedForMonetization}
                      onChange={(e) => setTermsAcceptedForMonetization(e.target.checked)}
                      className="mt-0.5 accent-[var(--accent)]"
                    />
                    <span>
                      {'I have read and accept the LOWERVIBE Creator Monetization Terms. Self-plays and automated plays do not qualify.'}
                    </span>
                  </label>

                  <button
                    type="button"
                    disabled={!allEligible || !termsAcceptedForMonetization || isRequestingMonetization}
                    onClick={async () => {
                      if (!currentArtist) return;
                      setIsRequestingMonetization(true);
                      const res = await requestArtistMonetization(currentArtist.id, true);
                      setIsRequestingMonetization(false);
                      if (!res.success) {
                        showNotice(res.error || ('Could not request monetization.'), 'err');
                        return;
                      }
                      showNotice(
                        res.autoApproved
                          ? 'Monetization approved automatically!'
                          : 'Monetization review submitted.'
                      );
                    }}
                    className="px-6 py-3 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold cursor-pointer disabled:opacity-45"
                  >
                    {isRequestingMonetization
                      ? 'Checking eligibility...'
                      : allEligible
                      ? 'Activate monetization automatically'
                      : 'Request monetization review'}
                  </button>
                </div>
              )}
            </div>
          ) : (
            /* APPROVED MONETIZATION DASHBOARD */
            <div className="space-y-6">
              {/* Balance, Total Earnings Count-Up & Payout Status */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-[var(--text)]">
                    {'Earnings overview'}
                  </h2>
                  <p className="text-xs text-[var(--text-muted)]">
                    {'Real-time royalties calculated per qualifying play'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('withdrawals')}
                    className="px-3.5 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Wallet className="w-3.5 h-3.5" />
                    <span>{'Open Withdrawals'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleRefreshEarnings}
                    disabled={isRefreshingEarnings}
                    className="px-3.5 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--accent)] text-xs font-semibold text-[var(--text)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingEarnings ? 'animate-spin' : ''}`} />
                    <span>{'Refresh earnings'}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-5 rounded-[20px] bg-[var(--surface)] border border-[var(--border)] space-y-1">
                  <div className="text-xs text-[var(--text-muted)]">
                    {'Available balance'}
                  </div>
                  <div className="text-2xl font-extrabold text-[var(--text)] tabular-nums">
                    <CountUpValue value={availableBalanceMwk} suffix=" MWK" replayKey={earningsRefreshKey} />
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {'Minimum withdrawal:'}{' '}
                    {monetizationConfig.minWithdrawalMwk.toLocaleString()} MWK
                  </div>
                </div>

                <div className="p-5 rounded-[20px] bg-[var(--surface)] border border-[var(--border)] space-y-1">
                  <div className="text-xs text-[var(--text-muted)]">
                    {'Total Earnings'}
                  </div>
                  <div className="text-2xl font-extrabold text-[var(--accent-text)] tabular-nums">
                    <CountUpValue value={computedEarningsMwk} suffix=" MWK" replayKey={earningsRefreshKey} />
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {`Calculated at ${monetizationConfig.ratePerPlayMwk} MWK / qualifying play`}
                  </div>
                </div>

                <div className="p-5 rounded-[20px] bg-[var(--surface)] border border-[var(--border)] space-y-1.5">
                  <div className="text-xs text-[var(--text-muted)]">
                    {'Payout status & Approval token'}
                  </div>
                  <div className="text-base font-bold text-[var(--text)]">
                    {myPayoutMethods.length === 0
                      ? 'Approved — Add method'
                      : myPayoutMethods.some((m) => m.status === 'accepted') ||
                        monetizationConfig.payoutProviderConfigured
                      ? 'Accepted (Auto-verified)'
                      : 'Connected'}
                  </div>
                  {currentArtist?.monetizationApprovalToken ? (
                    <div className="flex items-center gap-1.5 pt-0.5 flex-wrap">
                      <span className="px-2 py-0.5 rounded-md bg-[var(--surface-2)] border border-[var(--accent)]/40 text-[10px] font-mono font-bold text-[var(--accent-text)]">
                        {currentArtist.monetizationApprovalToken}
                      </span>
                      {currentArtist.monetizationTokenSignature && (
                        <button
                          type="button"
                          onClick={async () => {
                            const v = await verifyServerToken(currentArtist.monetizationTokenSignature!);
                            if (v.valid) {
                              showNotice(
                                'Approval token signature verified cleanly on server.'
                              );
                            } else {
                              showNotice(v.error || ('Token verification failed.'), 'err');
                            }
                          }}
                          className="text-[10px] font-semibold text-[var(--violet)] underline cursor-pointer"
                        >
                          {'Verify token'}
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {myPayoutMethods.length === 0
                        ? 'Add Airtel Money, Mpamba, or USDT below'
                        : `${myPayoutMethods.length} payout method(s) accepted`}
                    </div>
                  )}
                </div>
              </div>

              {/* Real-time Song-by-song Earnings Breakdown */}
              <StudioSongEarningsPanel
                artistId={currentArtist?.id}
                userId={currentUser.id}
                isMonetized={isMonetized}
                ratePerPlayMwk={monetizationConfig.ratePerPlayMwk}
                fallbackTracks={myTracks}
                replayKey={earningsRefreshKey}
                title={'Song-by-song earnings'}
                onPlayTrack={(track) =>
                  currentTrack?.id === track.id ? togglePlayPause() : playTrack(track)
                }
                onOpenTrackDetails={(track) => {
                  setActiveDetailTrack(track);
                  onOpenTrackDetails(track);
                }}
              />

              {/* Monthly Earnings Bar Chart */}
              <div className="p-5 rounded-[24px] bg-[var(--surface)] border border-[var(--border)] space-y-3">
                <h3 className="text-sm font-bold text-[var(--text)]">
                  {'Monthly earnings (MWK)'}
                </h3>
                <div className="h-[200px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={monthlyEarningsChart}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                      <XAxis dataKey="month" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} />
                      <YAxis tick={{ fill: 'var(--text-muted)', fontSize: 11 }} />
                      <Tooltip />
                      <Bar
                        dataKey="mwk"
                        name={'Estimated MWK'}
                        fill="#C6FF3D"
                        radius={[6, 6, 0, 0]}
                        maxBarSize={48}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Payout Methods (Airtel Money / TNM Mpamba / USDT TRC-20 & BEP-20) */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="p-5 rounded-[24px] bg-[var(--surface)] border border-[var(--border)] space-y-4">
                  <h3 className="text-sm font-bold text-[var(--text)] flex items-center gap-2">
                    <Wallet className="w-4 h-4 text-[var(--accent-text)]" />
                    <span>{'Payout methods'}</span>
                  </h3>

                  {myPayoutMethods.length > 0 && (
                    <div className="space-y-2">
                      {myPayoutMethods.map((pm) => {
                        const isAccepted =
                          pm.status === 'accepted' ||
                          new Date(pm.payoutHoldUntil).getTime() <= Date.now();
                        return (
                          <div
                            key={pm.id}
                            className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-[var(--text)] flex items-center gap-2 flex-wrap">
                                <span>{pm.label}</span>
                                {pm.isDefault && (
                                  <span className="px-2 py-0.5 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] text-[10px]">
                                    {'Default'}
                                  </span>
                                )}
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] border ${
                                    isAccepted
                                      ? 'bg-[var(--surface)] border-[var(--accent)]/40 text-[var(--accent-text)]'
                                      : 'bg-[var(--surface)] border-[var(--border)] text-amber-500'
                                  }`}
                                >
                                  {isAccepted
                                    ? 'Accepted'
                                    : 'Pending hold'}
                                </span>
                              </div>
                              <div className="text-[11px] font-mono text-[var(--text-muted)]">
                                {pm.maskedIdentifier} · {pm.accountHolderName}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {!pm.isDefault && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const res = await setDefaultPayoutMethod(pm.id);
                                    if (!res.success) {
                                      showNotice(
                                        res.error ||
                                          ('Could not update default payout method.'),
                                        'err'
                                      );
                                    } else {
                                      showNotice('Default payout method updated.');
                                    }
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[11px] text-[var(--text)] cursor-pointer"
                                >
                                  {'Set default'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={async () => {
                                  const res = await removePayoutMethod(pm.id);
                                  if (!res.success) {
                                    showNotice(
                                      res.error || ('Could not remove payout method.'),
                                      'err'
                                    );
                                  } else {
                                    showNotice('Payout method removed.');
                                  }
                                }}
                                className="p-1.5 text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <form onSubmit={handleAddPayoutMethodSubmit} className="space-y-3 pt-2 border-t border-[var(--border)]">
                    <div className="text-xs font-semibold text-[var(--text)]">
                      {'Add payout method'}
                    </div>
                    <select
                      value={pmType}
                      onChange={(e) => setPmType(e.target.value as PayoutProviderType)}
                      className="w-full px-3 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                    >
                      <option value="airtel_money">Airtel Money (+265 99 / 98)</option>
                      <option value="tnm_mpamba">TNM Mpamba (+265 88 / 89)</option>
                      <option value="usdt_trc20">USDT (TRON / TRC-20)</option>
                      <option value="usdt_bep20">USDT (BNB Smart Chain / BEP-20)</option>
                    </select>

                    {(pmType === 'usdt_trc20' || pmType === 'usdt_bep20') && (
                      <div className="p-2.5 rounded-xl bg-[var(--surface-2)] border border-amber-500/40 text-[11px] text-amber-500">
                        {`Check your wallet network carefully (${pmType === 'usdt_trc20' ? 'TRC-20 starts with T' : 'BEP-20 starts with 0x'}). Wrong-network crypto transfers cannot be recovered.`}
                      </div>
                    )}

                    <input
                      type="text"
                      required
                      value={pmIdentifier}
                      onChange={(e) => setPmIdentifier(e.target.value)}
                      placeholder={
                        pmType === 'airtel_money'
                          ? '+265991234567'
                          : pmType === 'tnm_mpamba'
                          ? '+265881234567'
                          : pmType === 'usdt_trc20'
                          ? 'T... (34 chars)'
                          : '0x... (42 chars)'
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs font-mono text-[var(--text)]"
                    />
                    <input
                      type="text"
                      required
                      value={pmHolderName}
                      onChange={(e) => setPmHolderName(e.target.value)}
                      placeholder={'Full account holder name'}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                    />
                    <button
                      type="submit"
                      disabled={isAddingPm}
                      className="w-full py-2.5 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold cursor-pointer"
                    >
                      {isAddingPm
                        ? 'Saving...'
                        : 'Save payout method'}
                    </button>
                  </form>
                </div>

                {/* Request Withdrawal Form */}
                <div className="p-5 rounded-[24px] bg-[var(--surface)] border border-[var(--border)] space-y-4">
                  <h3 className="text-sm font-bold text-[var(--text)]">
                    {'Request withdrawal'}
                  </h3>
                  <form onSubmit={handleWithdrawSubmit} className="space-y-3">
                    {myPayoutMethods.length > 0 && (
                      <select
                        value={selectedPmId || myPayoutMethods.find((m) => m.isDefault)?.id || myPayoutMethods[0]?.id}
                        onChange={(e) => setSelectedPmId(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                      >
                        {myPayoutMethods.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label} ({m.maskedIdentifier})
                          </option>
                        ))}
                      </select>
                    )}

                    <input
                      type="number"
                      min={monetizationConfig.minWithdrawalMwk}
                      step={500}
                      value={withdrawAmountMwk}
                      onChange={(e) => setWithdrawAmountMwk(e.target.value)}
                      placeholder={
                        `Amount in MWK (min ${monetizationConfig.minWithdrawalMwk.toLocaleString()})`
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs font-mono text-[var(--text)]"
                    />

                    {Number(withdrawAmountMwk) > 0 && (
                      <div className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs space-y-1">
                        <div className="flex justify-between text-[var(--text-muted)]">
                          <span>
                            {'Fee'} ({monetizationConfig.payoutFeePercent}%)
                          </span>
                          <span className="font-mono">
                            {Math.round(
                              (Number(withdrawAmountMwk) * monetizationConfig.payoutFeePercent) / 100
                            ).toLocaleString()}{' '}
                            MWK
                          </span>
                        </div>
                        <div className="flex justify-between font-bold text-[var(--text)]">
                          <span>{'Net payout'}</span>
                          <span className="font-mono">
                            {Math.max(
                              0,
                              Number(withdrawAmountMwk) -
                                Math.round(
                                  (Number(withdrawAmountMwk) * monetizationConfig.payoutFeePercent) / 100
                                )
                            ).toLocaleString()}{' '}
                            MWK
                          </span>
                        </div>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={isSubmittingWithdraw || myPayoutMethods.length === 0}
                      className="w-full py-2.5 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {isSubmittingWithdraw
                        ? 'Submitting...'
                        : 'Request withdrawal'}
                    </button>
                  </form>

                  {/* Payout Request History */}
                  {myPayoutRequests.length > 0 && (
                    <div className="pt-3 border-t border-[var(--border)] space-y-2">
                      <div className="text-xs font-bold text-[var(--text)]">
                        {'Recent withdrawals'}
                      </div>
                      {myPayoutRequests.slice(0, 5).map((req) => (
                        <div
                          key={req.id}
                          className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-[var(--text)] flex items-center gap-1.5 flex-wrap">
                              <span>{req.netAmountMwk.toLocaleString()} MWK</span>
                              {req.payoutToken && (
                                <span className="px-1.5 py-0.5 rounded bg-[var(--surface)] border border-[var(--accent)]/40 text-[10px] font-mono text-[var(--accent-text)]">
                                  {req.payoutToken}
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-[var(--text-muted)] truncate">
                              {req.payoutMethodLabel} · {req.payoutDestinationMasked}
                              {req.txRef ? ` · ${req.txRef}` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {req.payoutTokenSignature && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const v = await verifyServerToken(req.payoutTokenSignature!);
                                  if (v.valid) {
                                    showNotice(
                                      `Settlement token ${req.payoutToken} is cryptographically valid.`
                                    );
                                  } else {
                                    showNotice(
                                      v.error || ('Invalid settlement token.'),
                                      'err'
                                    );
                                  }
                                }}
                                className="px-2 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[10px] font-semibold text-[var(--violet)] cursor-pointer"
                              >
                                {'Verify'}
                              </button>
                            )}
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] capitalize">
                              {req.status === 'awaiting_review'
                                ? 'Awaiting manual review'
                                : req.status}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 6: WITHDRAWALS DASHBOARD ==================== */}
      {activeTab === 'withdrawals' && (
        <StudioWithdrawalsTab
          currentArtist={currentArtist}
          isMonetized={isMonetized}
          monetizationStatus={monetizationStatus}
          allEligible={allEligible}
          monetizationConfig={monetizationConfig}
          availableBalanceMwk={availableBalanceMwk}
          computedEarningsMwk={computedEarningsMwk}
          payoutMethods={myPayoutMethods}
          payoutRequests={myPayoutRequests}
          earningsRefreshKey={earningsRefreshKey}
          isRefreshingEarnings={isRefreshingEarnings}
          onRefreshEarnings={handleRefreshEarnings}
          onOpenMonetizationTab={() => setActiveTab('monetization')}
          onAddPayoutMethod={addPayoutMethod}
          onSubmitWithdrawal={submitPayoutRequest}
          onRequireReauth={requireReauth}
          onShowNotice={showNotice}
        />
      )}
    </div>
  );
};
