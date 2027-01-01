import {
  AlertTriangle,
  AlignLeft,
  ArrowRight,
  Ban,
  BarChart3,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Disc3,
  DollarSign,
  Download,
  Edit3,
  ExternalLink,
  FileAudio,
  FileCheck,
  HardDrive,
  HelpCircle,
  History,
  Image as ImageIcon,
  Link2,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Megaphone,
  Mic2,
  Music,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  Server,
  Settings,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  TrendingUp,
  Upload,
  UserPlus,
  Users,
  Volume2,
  X,
  Eye,
  MapPin,
  Phone,
  Globe,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  QueryDocumentSnapshot,
  setDoc,
  startAfter,
  updateDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  formatFirebaseError,
  isFirestoreInternalAssertionError,
  isFirestoreQuotaCooldownActive,
  isQuotaExceededError,
  markFirestoreQuotaExceeded,
  recoverFromFirestoreInternalAssertion,
  resetFirestoreQuotaCooldown,
} from '../services/firebase';
import { useAudio } from '../context/AudioContext';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import { useRouter } from '../context/RouterContext';
import { useToast } from '../context/ToastContext';
import { DEFAULT_ARTWORK_SVG, DEFAULT_AVATAR_SVG, DEFAULT_BANNER_SVG, LOWERVIBE_ICON_ARTWORK } from '../utils/artworkFallback';
import {
  AdminConfig,
  AdminSectionPermission,
  AssistantAdminInvite,
  BannerVerificationRecord,
  BookingStatus,
  CloudinaryBucketConfig,
  DEFAULT_MONETIZATION_CONFIG,
  FirestoreGenre,
  FounderBooking,
  MonetizationConfig,
  NotificationType,
  PlatformSocialLinks,
  StoragePoolConfig,
  StoragePrimaryProvider,
  SupabaseStorageConfig,
  Track,
  User,
} from '../types';
import { formatNumber, formatTime, formatTotalDuration, parseDurationInput, sumTracksDurationSeconds } from '../utils/formatters';
import { isVerifiedAdminGoogleSession, PRIMARY_ADMIN_EMAIL } from '../services/authService';
import { AssistantAdminsManager } from './admin/AssistantAdminsManager';
import {
  extractAudioMetadata,
  ExtractedAudioMetadata,
  probeAudioUrlMetadata,
  saveAudioBlob,
} from '../services/audioStorage';
import { syncArtistLyricsToBeat } from '../services/lyricsService';
import { parseLrc } from '../utils/lrcParser';
import {
  uploadTrackAudioToFirebaseStorage,
  uploadTrackCoverToFirebaseStorage,
} from '../services/firebaseStorage';
import {
  DEFAULT_STORAGE_POOL_CONFIG,
  loadStoragePoolConfig,
  normalizeMediaServerUrl,
  setCachedStoragePoolConfig,
} from '../services/uploadService';
import { CANONICAL_GENRES, subscribeToFirestoreGenres } from '../services/genresService';
import { normalizeGenreCategory } from '../utils/genreCategories';
import { detectDefaultCountry } from '../data/regions';
import { GenreSelectOrCustom } from './common/GenreSelectOrCustom';
import { LowervibeBanner } from './common/LowervibeBanner';
import { MoodSelectOrCustom } from './common/MoodSelectOrCustom';
import { RegionSelect } from './common/RegionSelect';
import {
  AdminSmtpSettingsStatus,
  clearAdminSmtpSettings,
  fetchAdminAuthEmailTemplates,
  fetchAdminReminderEmailStatus,
  fetchAdminSmtpSettings,
  getSavedEmailBackendUrl,
  ReminderEmailsAdminStatus,
  runAdminReminderEmails,
  saveAdminAuthEmailTemplates,
  saveAdminSmtpSettings,
  sendAdminSmtpTest,
  sendLowervibeServiceEmail,
  setSavedEmailBackendUrl,
} from '../services/emailService';
import {
  AuthEmailTemplateId,
  AuthEmailTemplatesConfig,
  DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS,
  renderLowervibeEmail,
  sanitizeHexColor,
} from '../utils/emailTemplates';
import { exportAlertBannerPng } from '../utils/promoBannerExport';
import {
  playNotificationSound,
  sanitizeNotificationArtwork,
  sanitizeNotificationRoute,
} from '../utils/notificationSound';
import { AlbumUploadForm } from './studio/AlbumUploadForm';
import {
  PLATFORM_SOCIAL_FIELDS,
  sanitizePlatformSocialLinks,
  sanitizeSocialUrl,
} from '../utils/socialLinks';
import {
  clearLegacyLocalFallbackEvents,
  fetchPlatformEngagementEvents,
  formatPlatformEventChannelLabel,
  formatPlatformEventTargetLabel,
  PlatformEngagementEvent,
  recordPlatformEvent,
  subscribePlatformEngagementEvents,
} from '../services/engagementTrackingService';
import { getAppDownloadShareUrl } from '../utils/shareLinks';

interface AdminPortalProps {
  onBackToExplore: () => void;
  assistantRecord?: AssistantAdminInvite | null;
}

export const AdminPortal: React.FC<AdminPortalProps> = ({
  onBackToExplore,
  assistantRecord = null,
}) => {
  const {
    tracks,
    albums,
    artists,
    saveNewTrack,
    updateTrack,
    updateAlbum,
    deleteTrack,
    deleteAlbum,
    playTrack,
    playTrackList,
    auditLogs,
    toggleDerankTrack,
    setTrackModerationStatus,
    deleteTrackComment,
    moderateTrackComment,
    isCatalogLoaded,
    catalogError,
    selectedCountry,
    upsertGenre,
    monetizationConfig,
    updateMonetizationConfig,
    payoutMethods,
    payoutRequests,
    updatePayoutRequestStatus,
    supportTickets,
    approveArtistMonetization,
    rejectArtistMonetization,
    suspendArtistMonetization,
    verifyArtistFromAdmin,
    deleteArtistProfile,
  } = useAudio();

  const {
    currentUser,
    emailVerified,
    resendVerification,
    refreshEmailVerification,
    applications,
    approveArtistApplication,
    rejectArtistApplication,
    signInAdminWithGoogle,
    requestLogout,
  } = useAuth();

  const {
    allBroadcastNotifications,
    banners,
    bannerVerifications,
    verifyBannerDraft,
    sendNotification,
    savePlatformBanner,
    togglePlatformBanner,
    deletePlatformBanner,
  } = useNotifications();
  const { navigate } = useRouter();
  const { showToast } = useToast();

  const isHeadAdmin = Boolean(!assistantRecord && isVerifiedAdminGoogleSession(auth.currentUser));
  const allowedAssistantPerms = useMemo<Set<AdminSectionPermission>>(() => {
    if (isHeadAdmin || !assistantRecord) return new Set<AdminSectionPermission>();
    return new Set(assistantRecord.permissions || []);
  }, [isHeadAdmin, assistantRecord]);

  const canAccessTab = (
    tabId:
      | 'overview'
      | 'users'
      | 'applications'
      | 'catalog'
      | 'banners'
      | 'reports'
      | 'royalties'
      | 'engagement'
      | 'support'
      | 'bookings'
      | 'audit'
      | 'settings'
      | 'team'
  ): boolean => {
    if (isHeadAdmin) return true;
    if (tabId === 'team') return false;
    return allowedAssistantPerms.has(tabId);
  };

  const defaultTab = (
    isHeadAdmin
      ? 'overview'
      : assistantRecord?.permissions?.[0] || 'overview'
  ) as
    | 'overview'
    | 'users'
    | 'applications'
    | 'catalog'
    | 'banners'
    | 'reports'
    | 'royalties'
    | 'engagement'
    | 'support'
    | 'bookings'
    | 'audit'
    | 'settings'
    | 'team';

  const [activeTab, setActiveTab] = useState<
    'overview' | 'users' | 'applications' | 'catalog' | 'banners' | 'reports' | 'royalties' | 'engagement' | 'support' | 'bookings' | 'audit' | 'settings' | 'team'
  >(defaultTab);
  const [assistantCount, setAssistantCount] = useState<number>(0);

  useEffect(() => {
    if (!canAccessTab(activeTab)) {
      setActiveTab(defaultTab);
    }
  }, [isHeadAdmin, assistantRecord?.id]);

  const totalCatalogDurationLabel = useMemo(
    () => formatTotalDuration(sumTracksDurationSeconds(tracks)),
    [tracks]
  );

  // Firestore Real-time Users, Reports, Engagement Events & Founder Bookings
  const [dbUsers, setDbUsers] = useState<User[]>([]);
  const [totalFirestoreUsersCount, setTotalFirestoreUsersCount] = useState<number | null>(null);
  const [usersSyncState, setUsersSyncState] = useState<'idle' | 'syncing' | 'live' | 'error'>('idle');
  const [usersSyncError, setUsersSyncError] = useState<string | null>(null);
  const [lastUsersSyncedAt, setLastUsersSyncedAt] = useState<string | null>(null);
  const [usersReloadTick, setUsersReloadTick] = useState(0);
  const [hasMoreUsers, setHasMoreUsers] = useState(false);
  const [isLoadingMoreUsers, setIsLoadingMoreUsers] = useState(false);
  const usersCursorRef = useRef<QueryDocumentSnapshot | null>(null);
  const [selectedInspectUser, setSelectedInspectUser] = useState<User | null>(null);
  const [appStatusFilter, setAppStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [showEmailTemplateCustomizer, setShowEmailTemplateCustomizer] = useState(false);
  const [bookings, setBookings] = useState<FounderBooking[]>([]);
  const [platformEvents, setPlatformEvents] = useState<PlatformEngagementEvent[]>([]);
  const [engagementSyncState, setEngagementSyncState] = useState<'idle' | 'syncing' | 'live' | 'error'>('idle');
  const [engagementSyncError, setEngagementSyncError] = useState<string | null>(null);
  const [engagementReloadTick, setEngagementReloadTick] = useState(0);
  const [engagementTypeFilter, setEngagementTypeFilter] = useState<'all' | 'download' | 'share'>('all');
  const [engagementChannelFilter, setEngagementChannelFilter] = useState<string>('all');
  const [engagementSearch, setEngagementSearch] = useState('');
  const [isRefreshingEngagement, setIsRefreshingEngagement] = useState(false);
  const [copiedOfficialAppUrl, setCopiedOfficialAppUrl] = useState(false);
  const officialAppShareUrl = getAppDownloadShareUrl();
  const [userSearch, setUserSearch] = useState('');
  const [selectedUserFilter, setSelectedUserFilter] = useState<'all' | 'listener' | 'artist' | 'admin'>('all');
  const [confirmDeactivateUserId, setConfirmDeactivateUserId] = useState<string | null>(null);

  const [reports, setReports] = useState<any[]>([]);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [selectedGenreFilter, setSelectedGenreFilter] = useState('all');
  const [confirmDeleteTrackId, setConfirmDeleteTrackId] = useState<string | null>(null);
  const [confirmDeleteArtistId, setConfirmDeleteArtistId] = useState<string | null>(null);
  const [deletingArtistId, setDeletingArtistId] = useState<string | null>(null);
  const [verifyingArtistId, setVerifyingArtistId] = useState<string | null>(null);
  const [confirmPurgeCatalog, setConfirmPurgeCatalog] = useState(false);
  const [editingGenreTrackId, setEditingGenreTrackId] = useState<string | null>(null);
  const [trackGenreDraft, setTrackGenreDraft] = useState('');
  const [isUpdatingTrackGenre, setIsUpdatingTrackGenre] = useState(false);
  const [editingGenreAlbumId, setEditingGenreAlbumId] = useState<string | null>(null);
  const [albumGenreDraft, setAlbumGenreDraft] = useState('');
  const [syncAlbumTrackGenres, setSyncAlbumTrackGenres] = useState(true);
  const [isUpdatingAlbumGenre, setIsUpdatingAlbumGenre] = useState(false);

  // Platform settings
  const [platformConfig, setPlatformConfig] = useState<AdminConfig>({
    id: 'setup',
    adminEmail: PRIMARY_ADMIN_EMAIL,
    isInitialized: true,
    royaltyPerStream: 0.0025,
    maintenanceMode: false,
    updatedAt: new Date().toISOString(),
  });
  const [monConfigForm, setMonConfigForm] = useState<MonetizationConfig>({
    ...DEFAULT_MONETIZATION_CONFIG,
    ...monetizationConfig,
  });
  const [socialLinksForm, setSocialLinksForm] = useState<PlatformSocialLinks>(() => ({
    ...(monetizationConfig.socialLinks || {}),
  }));
  const [isSavingConfig, setIsSavingConfig] = useState(false);
  const [isSavingSocials, setIsSavingSocials] = useState(false);
  const [storagePoolForm, setStoragePoolForm] = useState<StoragePoolConfig>(
    DEFAULT_STORAGE_POOL_CONFIG
  );
  const [isSavingStoragePool, setIsSavingStoragePool] = useState(false);
  const [isTestingRemoteNode, setIsTestingRemoteNode] = useState(false);
  const [remoteNodeStatusText, setRemoteNodeStatusText] = useState<string>('');

  useEffect(() => {
    setMonConfigForm({ ...DEFAULT_MONETIZATION_CONFIG, ...monetizationConfig });
    setSocialLinksForm({ ...(monetizationConfig.socialLinks || {}) });
  }, [monetizationConfig]);

  useEffect(() => {
    void loadStoragePoolConfig(true).then((cfg) => {
      setStoragePoolForm(cfg);
    });
  }, []);

  useEffect(() => {
    const prevTitle = document.title;
    document.title = 'LOWERVIBE — Administration';
    return () => {
      document.title = prevTitle;
    };
  }, []);

  // Real Certified Track & Album Upload State
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [adminUploadMode, setAdminUploadMode] = useState<'single' | 'album'>('single');
  const [confirmDeleteAlbumId, setConfirmDeleteAlbumId] = useState<string | null>(null);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioStreamUrl, setAudioStreamUrl] = useState('');
  const [announceNewRelease, setAnnounceNewRelease] = useState(true);
  const [extractedMeta, setExtractedMeta] = useState<ExtractedAudioMetadata | null>(null);
  const [isAnalyzingAudio, setIsAnalyzingAudio] = useState(false);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadArtist, setUploadArtist] = useState('');
  const [uploadGenre, setUploadGenre] = useState('Afro Chillout');
  const [uploadMood, setUploadMood] = useState('');
  const [uploadRegion, setUploadRegion] = useState(() => {
    const detected = detectDefaultCountry();
    return detected && detected !== 'Global'
      ? detected
      : selectedCountry && selectedCountry !== 'Global'
      ? selectedCountry
      : 'Malawi';
  });
  const [uploadStory, setUploadStory] = useState('');
  const [uploadLyrics, setUploadLyrics] = useState('');
  const [uploadDetectedLanguage, setUploadDetectedLanguage] = useState<string | null>(null);
  const [isRecognizingAdminLyrics, setIsRecognizingAdminLyrics] = useState(false);
  const [uploadBpm, setUploadBpm] = useState(0);
  const [uploadDuration, setUploadDuration] = useState('');
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState('');
  const [coverWarning, setCoverWarning] = useState<string | null>(null);
  const [artworkRightsChecked, setArtworkRightsChecked] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isClearingCatalog, setIsClearingCatalog] = useState(false);
  const [firestoreGenres, setFirestoreGenres] = useState<FirestoreGenre[]>([]);

  // Notification & Live Update Generator State
  const [broadcastType, setBroadcastType] = useState<NotificationType>('platform_announcement');
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastMessage, setBroadcastMessage] = useState('');
  const [broadcastActionLabel, setBroadcastActionLabel] = useState('Explore Now');
  const [broadcastActionRoute, setBroadcastActionRoute] = useState('/discover');
  const [broadcastArtworkUrl, setBroadcastArtworkUrl] = useState('');
  const [broadcastAlsoPinBanner, setBroadcastAlsoPinBanner] = useState(true);
  const [isSendingBroadcast, setIsSendingBroadcast] = useState(false);

  // Admin Signup & Password Reset Auth Email Template Studio ($0 Free)
  const [authEmailTemplates, setAuthEmailTemplates] = useState<AuthEmailTemplatesConfig>(() => ({
    ...DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS,
  }));
  const [activeAuthEmailTab, setActiveAuthEmailTab] = useState<AuthEmailTemplateId>('otp_verification');
  const [authEmailFirebaseMode, setAuthEmailFirebaseMode] = useState(false);
  const [authEmailTestRecipient, setAuthEmailTestRecipient] = useState('');
  const [authEmailSmtpConfigured, setAuthEmailSmtpConfigured] = useState<boolean | null>(null);
  const [authEmailLoadError, setAuthEmailLoadError] = useState<string | null>(null);
  const [lastSampleEmailResult, setLastSampleEmailResult] = useState<{
    previewUrl?: string | null;
    mode?: string;
    to?: string;
  } | null>(null);
  const [isLoadingAuthTemplates, setIsLoadingAuthTemplates] = useState(false);
  const [isSavingAuthTemplates, setIsSavingAuthTemplates] = useState(false);
  const [isSendingTestAuthEmail, setIsSendingTestAuthEmail] = useState(false);
  const [copiedAuthHtml, setCopiedAuthHtml] = useState(false);
  const [copiedFirebaseHtml, setCopiedFirebaseHtml] = useState(false);

  // Live Gmail / Free SMTP Sender + Automatic Comeback Reminder Engine State
  const [smtpStatus, setSmtpStatus] = useState<AdminSmtpSettingsStatus | null>(null);
  const [showSmtpSetup, setShowSmtpSetup] = useState(false);
  const [smtpHostInput, setSmtpHostInput] = useState('smtp.gmail.com');
  const [smtpPortInput, setSmtpPortInput] = useState('465');
  const [smtpUserInput, setSmtpUserInput] = useState('');
  const [smtpPassInput, setSmtpPassInput] = useState('');
  const [smtpFromInput, setSmtpFromInput] = useState('LOWERVIBE <lowervibe@gmail.com>');
  const smtpHostRef = useRef<HTMLInputElement>(null);
  const smtpPortRef = useRef<HTMLInputElement>(null);
  const smtpUserRef = useRef<HTMLInputElement>(null);
  const smtpPassRef = useRef<HTMLInputElement>(null);
  const smtpFromRef = useRef<HTMLInputElement>(null);
  const [isSavingSmtp, setIsSavingSmtp] = useState(false);
  const [isTestingRealSmtp, setIsTestingRealSmtp] = useState(false);
  const [smtpActionFeedback, setSmtpActionFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [reminderStatus, setReminderStatus] = useState<ReminderEmailsAdminStatus | null>(null);
  const [reminderTestEmail, setReminderTestEmail] = useState('');
  const [isRunningReminders, setIsRunningReminders] = useState(false);
  const [reminderFeedback, setReminderFeedback] = useState<string | null>(null);
  const [emailBackendUrlInput, setEmailBackendUrlInput] = useState(() => getSavedEmailBackendUrl());
  const [isConnectingEmailBackend, setIsConnectingEmailBackend] = useState(false);

  const isVerifiedAdminSession = Boolean(
    isVerifiedAdminGoogleSession(auth.currentUser) && (auth.currentUser?.emailVerified || emailVerified)
  ) || Boolean(assistantRecord && assistantRecord.active);

  useEffect(() => {
    let active = true;
    const fbUser = auth.currentUser;
    if (!fbUser || !isVerifiedAdminSession) return;
    setIsLoadingAuthTemplates(true);
    setAuthEmailLoadError(null);
    void Promise.all([
      fetchAdminAuthEmailTemplates(),
      fetchAdminSmtpSettings(),
      fetchAdminReminderEmailStatus(),
    ]).then(([tmplRes, smtpRes, remRes]) => {
      if (!active) return;
      setIsLoadingAuthTemplates(false);
      if (tmplRes.ok) {
        setAuthEmailTemplates(tmplRes.templates);
        setAuthEmailSmtpConfigured(tmplRes.smtpConfigured);
        setAuthEmailLoadError(null);
      } else {
        setAuthEmailLoadError(tmplRes.error || 'Could not load auth email templates.');
      }
      if (smtpRes.ok) {
        setSmtpStatus(smtpRes);
        if (smtpRes.host) setSmtpHostInput(smtpRes.host);
        if (smtpRes.port) setSmtpPortInput(String(smtpRes.port));
        if (smtpRes.fromAddress) setSmtpFromInput(smtpRes.fromAddress);
      } else {
        setSmtpStatus(smtpRes);
      }
      if (remRes.ok) {
        setReminderStatus(remRes);
      }
    });
    return () => {
      active = false;
    };
  }, [currentUser?.id, isVerifiedAdminSession]);

  // Inline Reject / Suspend / Ticket Reply state
  const [rejectingAppId, setRejectingAppId] = useState<string | null>(null);
  const [rejectFeedback, setRejectFeedback] = useState('');
  const [monActionArtistId, setMonActionArtistId] = useState<string | null>(null);
  const [monActionMode, setMonActionMode] = useState<'reject' | 'suspend'>('reject');
  const [monActionReason, setMonActionReason] = useState('');
  const [payoutFailId, setPayoutFailId] = useState<string | null>(null);
  const [payoutFailReason, setPayoutFailReason] = useState('');
  const [ticketReplyId, setTicketReplyId] = useState<string | null>(null);
  const [ticketReplyText, setTicketReplyText] = useState('');

  // Platform Banner CMS state
  const [bannerTitle, setBannerTitle] = useState('');
  const [bannerMessage, setBannerMessage] = useState('');
  const [bannerType, setBannerType] = useState<'platform_announcement' | 'maintenance' | 'new_feature' | 'new_release' | 'account_security'>('platform_announcement');
  const [bannerCategory, setBannerCategory] = useState<'essential' | 'promotional'>('promotional');
  const [bannerAudience, setBannerAudience] = useState<'all' | 'listeners' | 'artists'>('all');
  const [bannerActionLabel, setBannerActionLabel] = useState('');
  const [bannerActionRoute, setBannerActionRoute] = useState('');
  const [bannerArtworkUrl, setBannerArtworkUrl] = useState('');
  const [isSavingBanner, setIsSavingBanner] = useState(false);
  const [latestBannerVerification, setLatestBannerVerification] = useState<BannerVerificationRecord | null>(null);
  const [expandedVerificationId, setExpandedVerificationId] = useState<string | null>(null);

  const liveBannerCheckup = useMemo(() => {
    return verifyBannerDraft({
      type: bannerType,
      category: bannerCategory,
      title: bannerTitle,
      message: bannerMessage,
      audience: bannerAudience,
      actionLabel: bannerActionLabel,
      actionRoute: bannerActionRoute,
      artworkUrl: bannerArtworkUrl,
      dismissible: bannerType !== 'maintenance',
      active: true,
    });
  }, [
    verifyBannerDraft,
    bannerType,
    bannerCategory,
    bannerTitle,
    bannerMessage,
    bannerAudience,
    bannerActionLabel,
    bannerActionRoute,
    bannerArtworkUrl,
  ]);

  // Track moderation note input
  const [moderatingTrackId, setModeratingTrackId] = useState<string | null>(null);
  const [moderationStatusDraft, setModerationStatusDraft] = useState<'published' | 'in_review' | 'rejected' | 'draft'>('published');
  const [moderationFeedbackDraft, setModerationFeedbackDraft] = useState('');

  // Runtime client error log snapshot
  const [runtimeErrors, setRuntimeErrors] = useState<Array<{ id?: string; time?: string; at?: string; message: string; source?: string }>>(() => {
    try {
      const raw = localStorage.getItem('lowervibe_runtime_errors_v1');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    const syncErrors = () => {
      try {
        const raw = localStorage.getItem('lowervibe_runtime_errors_v1');
        const parsed = raw ? JSON.parse(raw) : [];
        setRuntimeErrors(Array.isArray(parsed) ? parsed : []);
      } catch {}
    };
    window.addEventListener('lowervibe:runtime-error', syncErrors);
    window.addEventListener('storage', syncErrors);
    return () => {
      window.removeEventListener('lowervibe:runtime-error', syncErrors);
      window.removeEventListener('storage', syncErrors);
    };
  }, []);

  const resetUploadForm = () => {
    const detected = detectDefaultCountry();
    const defaultReg =
      detected && detected !== 'Global'
        ? detected
        : selectedCountry && selectedCountry !== 'Global'
        ? selectedCountry
        : 'Malawi';
    setAudioFile(null);
    setAudioStreamUrl('');
    setAnnounceNewRelease(true);
    setExtractedMeta(null);
    setUploadTitle('');
    setUploadArtist('');
    setUploadGenre('Afro Chillout');
    setUploadMood('');
    setUploadRegion(defaultReg);
    setUploadStory('');
    setUploadLyrics('');
    setUploadDetectedLanguage(null);
    setIsRecognizingAdminLyrics(false);
    setUploadBpm(0);
    setUploadDuration('');
    setCoverFile(null);
    setCoverPreview('');
    setCoverWarning(null);
    setArtworkRightsChecked(false);
    setIsUploading(false);
    setUploadProgress(0);
  };

  const runAdminBeatSyncForLyrics = async (
    targetFile: File | null,
    targetUrl: string,
    durationSec: number
  ): Promise<void> => {
    const cleanText = uploadLyrics.trim();
    if (!cleanText) {
      showToast('Paste or write the artist’s real lyrics first, then tap Sync to beat.');
      return;
    }
    if (!targetFile && !targetUrl) {
      showToast('Select an audio file or HTTPS audio stream URL first.');
      return;
    }
    setIsRecognizingAdminLyrics(true);
    try {
      const res = await syncArtistLyricsToBeat({
        lyrics: cleanText,
        audioFile: targetFile || undefined,
        audioUrl: targetFile ? undefined : targetUrl,
        title: uploadTitle.trim() || targetFile?.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ').trim(),
        artistName: uploadArtist.trim() || 'Independent Artist',
        durationSeconds: durationSec,
      });
      setUploadLyrics(res.rawLyrics);
      if (res.detectedLanguage) {
        setUploadDetectedLanguage(res.detectedLanguage);
      }
      showToast(
        `Synced to beat (${formatTime(Math.round(res.beatStartSeconds))} · Vocals ${formatTime(
          Math.round(res.vocalStartSeconds)
        )})`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to sync lyrics to beat right now.');
    } finally {
      setIsRecognizingAdminLyrics(false);
    }
  };

  const handleAudioSelect = async (file: File) => {
    setAudioFile(file);
    setIsAnalyzingAudio(true);
    setUploadDetectedLanguage(null);
    try {
      const meta = await extractAudioMetadata(file);
      setExtractedMeta(meta);
      if (meta.durationSeconds > 0) {
        setUploadDuration(formatTime(meta.durationSeconds));
      }
      if (meta.bpm) {
        setUploadBpm(meta.bpm);
      }
      if (!uploadTitle.trim()) {
        const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');
        setUploadTitle(cleanName);
      }
      showToast(
        `Audio analyzed: ${meta.durationSeconds}s${meta.bpm ? ` · ${meta.bpm} BPM` : ''} (${meta.fileSizeFormatted})`
      );
    } catch (err) {
      console.warn('Audio metadata analysis note:', err);
      const ext = file.name.split('.').pop()?.toUpperCase() || 'AUDIO';
      setExtractedMeta({
        durationSeconds: 0,
        sampleRate: 44100,
        bitDepth: '16-bit',
        isMaster24Bit: false,
        waveformData: [],
        fileSizeFormatted: `${(file.size / (1024 * 1024)).toFixed(1)} MB`,
        fileSizeBytes: file.size,
        bitrateLabel: 'Variable',
        audioFormat: ext,
        audioChecksum: `size-${file.size}`,
      });
    } finally {
      setIsAnalyzingAudio(false);
    }
  };

  const handleCoverSelect = (file: File) => {
    setCoverFile(file);
    setCoverWarning(null);
    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target?.result as string;
      setCoverPreview(dataUrl);
      const img = new Image();
      img.onload = () => {
        if (img.width < 1400 || img.height < 1400) {
          setCoverWarning(`Artwork is ${img.width}x${img.height}px. Recommended square 1400x1400px or larger.`);
        } else if (Math.abs(img.width - img.height) > 20) {
          setCoverWarning(`Artwork is ${img.width}x${img.height}px. A square image (1:1) crops cleanly.`);
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleClearCatalog = async () => {
    setIsClearingCatalog(true);
    try {
      for (const colName of ['tracks', 'artists', 'activities', 'claims']) {
        const snap = await getDocs(collection(db, colName));
        for (const d of snap.docs) {
          await deleteDoc(doc(db, colName, d.id));
        }
      }
      localStorage.removeItem('lowervibe_tracks_v3');
      localStorage.removeItem('lowervibe_artists_v3');
      localStorage.removeItem('lowervibe_events_v3');
      localStorage.removeItem('lowervibe_claims_v3');
      localStorage.removeItem('lowervibe_featured_vibe_v3');
      localStorage.removeItem('lowervibe_history_v3');
      showToast('Catalog cleared. Ready for real uploads.');
    } catch (err: any) {
      showToast(err?.message || 'Could not clear catalog.');
    } finally {
      setIsClearingCatalog(false);
      setConfirmPurgeCatalog(false);
    }
  };

  const handleAdminUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAccessTab('catalog')) {
      showToast('Catalog upload permission is required to publish tracks.');
      return;
    }
    const cleanStreamUrl = audioStreamUrl.trim();
    if (!audioFile && !cleanStreamUrl) {
      showToast('Select an audio file or provide an HTTPS audio URL.');
      return;
    }
    if (!uploadTitle.trim()) {
      showToast('Enter a track title.');
      return;
    }
    if (coverFile && !artworkRightsChecked) {
      showToast('Confirm that your uploaded cover artwork has no third-party logos and you own the rights.');
      return;
    }
    const cleanArtist = uploadArtist.trim() || 'Independent Artist';

    setIsUploading(true);
    setUploadProgress(15);

    try {
      const trackId = `track-${Date.now()}`;
      const ownerId = auth.currentUser?.uid || currentUser?.id || 'admin';
      let audioUrl = cleanStreamUrl;
      let storageAudioPath: string | undefined;

      if (audioFile) {
        await saveAudioBlob(trackId, audioFile);
        const uploadedAudio = await uploadTrackAudioToFirebaseStorage({
          ownerId,
          trackId,
          file: audioFile,
          checksum: extractedMeta?.audioChecksum,
          onProgress: (pct) => setUploadProgress(Math.max(20, Math.round(pct * 0.65))),
        });
        audioUrl = uploadedAudio.downloadUrl;
        storageAudioPath = uploadedAudio.storagePath;
      }

      setUploadProgress(75);

      let finalArtwork = LOWERVIBE_ICON_ARTWORK;
      let storageCoverPath: string | undefined;
      if (coverFile) {
        const uploadedCover = await uploadTrackCoverToFirebaseStorage({
          ownerId,
          trackId,
          blob: coverFile,
          originalFilename: coverFile.name,
          contentType: coverFile.type || 'image/jpeg',
        });
        finalArtwork = uploadedCover.downloadUrl;
        storageCoverPath = uploadedCover.storagePath;
      }

      const targetArtist = artists.find((a) => a.name.toLowerCase() === cleanArtist.toLowerCase());
      const artistId = targetArtist?.id || `artist-${Date.now()}`;

      if (!targetArtist) {
        const cleanHandle = `@${cleanArtist.toLowerCase().replace(/[^a-z0-9]/g, '') || 'artist'}`;
        const newArtistObj = {
          id: artistId,
          name: cleanArtist,
          handle: cleanHandle,
          genres: [uploadGenre.trim() || 'Afro Chillout'],
          location: uploadRegion || 'Global',
          country: uploadRegion || 'Global',
          avatar: finalArtwork,
          banner: DEFAULT_BANNER_SVG,
          bio: 'Independent artist on LOWERVIBE.',
          verified: true,
          isCertified: true,
          isMonetized: false,
          monetizationStatus: 'locked' as const,
          earningsBalance: 0,
          earningsBalanceMwk: 0,
          likesCount: 0,
          likedByUserIds: [],
          followersCount: 0,
          monthlyListeners: 0,
          joinedDate: new Date().toISOString(),
          socials: {},
          gearAndSetup: [],
          endorsedBy: [],
        };
        try {
          await setDoc(doc(db, 'artists', artistId), newArtistObj);
        } catch (artistErr: any) {
          console.warn('Could not save new artist profile:', artistErr);
          showToast(
            artistErr?.message
              ? `Track continuing, but artist profile could not be saved: ${artistErr.message}`
              : 'Track continuing, but artist profile could not be saved yet.'
          );
        }
      }

      const finalGenre = normalizeGenreCategory(uploadGenre.trim() || 'Afro Chillout');
      await upsertGenre(finalGenre, { region: uploadRegion || 'Global' });

      const parsedDuration = parseDurationInput(uploadDuration);
      let probedUrlDur = 0;
      if (!audioFile && parsedDuration <= 0 && !extractedMeta?.durationSeconds && audioUrl) {
        try {
          const probed = await probeAudioUrlMetadata(audioUrl);
          probedUrlDur = probed.durationSeconds;
        } catch {}
      }
      const resolvedDuration =
        parsedDuration > 0
          ? parsedDuration
          : extractedMeta?.durationSeconds || probedUrlDur || 180;
      const sampleRateLabel = extractedMeta?.sampleRate ? `${extractedMeta.sampleRate} Hz` : undefined;
      const fileSizeLabel =
        extractedMeta?.fileSizeFormatted ||
        (audioFile ? `${(audioFile.size / (1024 * 1024)).toFixed(1)} MB` : 'HTTPS Stream');
      const formatLabel = extractedMeta?.audioFormat || (audioFile ? 'Audio Upload' : 'HTTPS Stream');
      const resolvedBpm =
        uploadBpm >= 40 && uploadBpm <= 240 ? uploadBpm : extractedMeta?.bpm || 100;

      let resolvedLyricsText = uploadLyrics.trim();
      let resolvedLanguage = uploadDetectedLanguage || undefined;
      if (resolvedLyricsText && !parseLrc(resolvedLyricsText).isSynced && (audioFile || audioUrl)) {
        setUploadProgress(86);
        try {
          const synced = await Promise.race([
            syncArtistLyricsToBeat({
              lyrics: resolvedLyricsText,
              audioFile: audioFile || undefined,
              audioUrl: !audioFile ? audioUrl : undefined,
              title: uploadTitle.trim(),
              artistName: cleanArtist,
              durationSeconds: resolvedDuration,
            }),
            new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 12_000)),
          ]);
          if (synced?.rawLyrics) {
            resolvedLyricsText = synced.rawLyrics;
          }
          if (synced?.detectedLanguage) {
            resolvedLanguage = synced.detectedLanguage;
          }
        } catch {}
      }

      const newTrackObj: Track = {
        id: trackId,
        title: uploadTitle.trim(),
        artistName: cleanArtist,
        artistId,
        artistAvatar: finalArtwork,
        coverArt: finalArtwork,
        audioUrl,
        storageAudioPath,
        storageCoverPath,
        audioChecksum: extractedMeta?.audioChecksum,
        verifiedMetadata: true,
        uploadedByUserId: ownerId,
        artworkRightsConfirmed: true,
        synthPreset: 'tape_warmth',
        durationSeconds: resolvedDuration,
        metadata: {
          Duration: resolvedDuration,
          duration: resolvedDuration,
          durationFormatted: formatTime(resolvedDuration),
          ...(sampleRateLabel ? { sampleRate: sampleRateLabel } : {}),
          fileSize: fileSizeLabel,
          audioFormat: formatLabel,
          bpm: resolvedBpm,
          ...(resolvedLanguage ? { language: resolvedLanguage } : {}),
          composer: cleanArtist,
          checksum: extractedMeta?.audioChecksum,
          verifiedSource: storageAudioPath || audioFile ? 'cloud_media_storage' : 'https_stream',
        },
        genre: finalGenre,
        mood: uploadMood.trim() || undefined,
        region: uploadRegion || 'Global',
        vibeTags: [finalGenre, ...(uploadMood.trim() ? [uploadMood.trim()] : []), uploadRegion || 'Global'].filter(Boolean),
        bpm: resolvedBpm,
        plays: 0,
        downloads: 0,
        likes: 0,
        likedByUserIds: [],
        reposts: 0,
        releaseDate: new Date().toISOString().split('T')[0],
        isDraft: false,
        isDeranked: false,
        moderationStatus: 'published',
        isCertified: true,
        ...(extractedMeta?.waveformData && extractedMeta.waveformData.length > 0
          ? { waveformData: extractedMeta.waveformData }
          : {}),
        ...(sampleRateLabel ? { sampleRate: sampleRateLabel } : {}),
        fileSize: fileSizeLabel,
        audioQuality: formatLabel,
        ...(resolvedLyricsText ? { lyrics: resolvedLyricsText } : {}),
        story: uploadStory.trim() || '',
        comments: [],
        reactions: {},
      };

      setUploadProgress(92);
      const savedTrack = await saveNewTrack(newTrackObj);

      if (announceNewRelease) {
        try {
          await sendNotification({
            userId: 'all',
            type: 'new_release',
            title: `New release: ${savedTrack.title}`,
            message: `${cleanArtist} just released "${savedTrack.title}" (${finalGenre}).`,
            actionRoute: `/tracks/${savedTrack.id}`,
          });
        } catch (notifErr) {
          console.warn('Release notification note:', notifErr);
        }
      }

      setUploadProgress(100);
      showToast(`Published "${savedTrack.title}" live on LOWERVIBE!`);

      setTimeout(() => {
        setIsUploadModalOpen(false);
        resetUploadForm();
        playTrack(savedTrack);
      }, 300);
    } catch (err: any) {
      console.error('Upload error:', err);
      showToast(err?.message || 'Upload failed. Check audio file or URL.');
    } finally {
      setIsUploading(false);
    }
  };

  const applyBroadcastPreset = (preset: {
    type: NotificationType;
    title: string;
    message: string;
    actionLabel: string;
    actionRoute: string;
    alsoBanner?: boolean;
  }) => {
    setBroadcastType(preset.type);
    setBroadcastTitle(preset.title);
    setBroadcastMessage(preset.message);
    setBroadcastActionLabel(preset.actionLabel);
    setBroadcastActionRoute(preset.actionRoute);
    if (typeof preset.alsoBanner === 'boolean') {
      setBroadcastAlsoPinBanner(preset.alsoBanner);
    }
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastTitle.trim() || !broadcastMessage.trim()) {
      showToast('Enter a headline and message.');
      return;
    }
    setIsSendingBroadcast(true);
    try {
      const safeRoute = sanitizeNotificationRoute(broadcastActionRoute) || '/discover';
      const safeArt = sanitizeNotificationArtwork(broadcastArtworkUrl);
      const isEssentialType =
        broadcastType === 'maintenance' ||
        broadcastType === 'account_security' ||
        broadcastType === 'system';

      await sendNotification({
        userId: 'all',
        type: broadcastType,
        category: isEssentialType ? 'essential' : 'promotional',
        title: broadcastTitle.trim(),
        message: broadcastMessage.trim(),
        actionLabel: broadcastActionLabel.trim() || 'Open',
        actionRoute: safeRoute,
        ...(safeArt ? { artworkUrl: safeArt } : {}),
      });

      let bannerOutcomeMessage = 'Live notification broadcast sent to all users.';
      if (broadcastAlsoPinBanner) {
        const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString();
        const bannerRes = await savePlatformBanner({
          type: broadcastType,
          category: isEssentialType ? 'essential' : 'promotional',
          title: broadcastTitle.trim(),
          message: broadcastMessage.trim(),
          ...(safeArt ? { artworkUrl: safeArt } : {}),
          actionLabel: broadcastActionLabel.trim() || 'Explore',
          actionRoute: safeRoute,
          dismissible: true,
          active: true,
          priority: 10,
          audience: 'all',
          expiresAt,
        });
        bannerOutcomeMessage = bannerRes.success
          ? `Live notification sent & verified banner auto-published (${bannerRes.verification?.score || 5}/${bannerRes.verification?.totalChecks || 5}).`
          : `Notification sent, but banner auto-publish was blocked: ${bannerRes.error}`;
      }

      void playNotificationSound(
        broadcastType === 'new_release'
          ? 'release'
          : isEssentialType
          ? 'alert'
          : 'admin',
        { bypassCooldown: true }
      );

      // Best-effort instant Web Push fan-out for subscribed PWA/web clients when Express push backend is active
      void (async () => {
        try {
          const token = await auth.currentUser?.getIdToken(false);
          if (!token) return;
          const ctrl = new AbortController();
          const tid = window.setTimeout(() => ctrl.abort(), 3500);
          const pushRes = await fetch('/api/push/send-broadcast', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              title: broadcastTitle.trim(),
              message: broadcastMessage.trim(),
              type: broadcastType,
              actionRoute: safeRoute,
              artworkUrl: safeArt || '',
            }),
            signal: ctrl.signal,
          });
          window.clearTimeout(tid);
          if (!pushRes.ok) {
            console.warn('Web Push broadcast returned non-OK status:', pushRes.status);
          }
        } catch (pushErr) {
          console.warn('Background Web Push fan-out unavailable:', pushErr);
        }
      })();

      setBroadcastTitle('');
      setBroadcastMessage('');
      setBroadcastArtworkUrl('');
      showToast(bannerOutcomeMessage);
    } catch {
      showToast('Could not send notification.');
    } finally {
      setIsSendingBroadcast(false);
    }
  };

  useEffect(() => {
    const fbUser = auth.currentUser;
    if (!fbUser) {
      setDbUsers([]);
      setTotalFirestoreUsersCount(null);
      setUsersSyncState('idle');
      setReports([]);
      return;
    }

    if (isFirestoreQuotaCooldownActive()) {
      const unsubGenres = subscribeToFirestoreGenres((loaded) => setFirestoreGenres(loaded));
      if (isVerifiedAdminSession) {
        setUsersSyncState('error');
        setUsersSyncError(
          'Firestore daily quota cooldown is active. Tap Retry or Sync Live Data to attempt a live sync.'
        );
      }
      return () => unsubGenres();
    }

    let cancelled = false;
    let unsubGenres = () => {};
    let unsubUsers = () => {};
    let unsubEngagement = () => {};

    const normalizeFirestoreUser = (docSnap: { id: string; data: () => Record<string, any> }): User => {
      const raw = docSnap.data() || {};
      const emailVal = typeof raw.email === 'string' ? raw.email : '';
      const fallbackName = emailVal ? emailVal.split('@')[0] : raw.phoneNumber || 'Listener';
      return {
        ...raw,
        id: docSnap.id,
        name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : fallbackName,
        username:
          typeof raw.username === 'string' && raw.username.trim()
            ? raw.username
            : `user_${docSnap.id.slice(0, 6).toLowerCase()}`,
        email: emailVal,
        role: raw.role === 'admin' || raw.role === 'artist' ? raw.role : 'listener',
        avatar: typeof raw.avatar === 'string' && raw.avatar ? raw.avatar : DEFAULT_AVATAR_SVG,
        likedTrackIds: Array.isArray(raw.likedTrackIds) ? raw.likedTrackIds : [],
        likedArtistIds: Array.isArray(raw.likedArtistIds) ? raw.likedArtistIds : [],
        savedTrackIds: Array.isArray(raw.savedTrackIds) ? raw.savedTrackIds : [],
        followingArtistIds: Array.isArray(raw.followingArtistIds) ? raw.followingArtistIds : [],
        playlists: Array.isArray(raw.playlists) ? raw.playlists : [],
      } as User;
    };

    try {
      const canReadUsers = isHeadAdmin || allowedAssistantPerms.has('users');
      const canReadEngagement = isHeadAdmin || allowedAssistantPerms.has('engagement');
      const canReadReports = isHeadAdmin || allowedAssistantPerms.has('reports');
      const canReadBookings = isHeadAdmin || allowedAssistantPerms.has('bookings');

      if (isVerifiedAdminSession && canReadUsers) {
        setUsersSyncState('syncing');
        setUsersSyncError(null);

        getCountFromServer(collection(db, 'users'))
          .then((countSnap) => {
            if (!cancelled) {
              setTotalFirestoreUsersCount(countSnap.data().count);
            }
          })
          .catch((err) => {
            if (isQuotaExceededError(err)) {
              markFirestoreQuotaExceeded('admin_users_count');
            }
          });

        unsubUsers = onSnapshot(
          query(collection(db, 'users'), orderBy(documentId()), limit(250)),
          (snap) => {
            if (cancelled) return;
            const rows = snap.docs
              .map((d) => normalizeFirestoreUser(d))
              .sort((a, b) =>
                String(b.updatedAt || b.createdAt || '').localeCompare(
                  String(a.updatedAt || a.createdAt || '')
                )
              );
            usersCursorRef.current = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
            setHasMoreUsers(snap.docs.length >= 250);
            setDbUsers(rows);
            setTotalFirestoreUsersCount((prev) =>
              prev === null || rows.length > prev ? rows.length : prev
            );
            setUsersSyncState('live');
            setUsersSyncError(null);
            setLastUsersSyncedAt(new Date().toISOString());
          },
          (err) => {
            if (cancelled) return;
            if (isFirestoreInternalAssertionError(err)) {
              recoverFromFirestoreInternalAssertion();
              return;
            }
            if (isQuotaExceededError(err)) {
              markFirestoreQuotaExceeded('admin_users');
            }
            setUsersSyncState('error');
            setUsersSyncError(formatFirebaseError(err, 'Could not sync users from Firestore'));
          }
        );
      } else {
        setDbUsers([]);
        setTotalFirestoreUsersCount(null);
        setUsersSyncState('idle');
        setUsersSyncError(null);
      }

      if (isVerifiedAdminSession && canReadEngagement) {
        clearLegacyLocalFallbackEvents();
        setEngagementSyncState('syncing');
        setEngagementSyncError(null);
        unsubEngagement = subscribePlatformEngagementEvents(
          350,
          (events) => {
            if (!cancelled) {
              setPlatformEvents(events);
              setEngagementSyncState('live');
              setEngagementSyncError(null);
            }
          },
          (err) => {
            if (!cancelled) {
              setPlatformEvents([]);
              setEngagementSyncState('error');
              setEngagementSyncError(
                formatFirebaseError(
                  err,
                  'Could not load live Downloads & Shares telemetry from Firestore.'
                )
              );
            }
          }
        );
      } else {
        setPlatformEvents([]);
        setEngagementSyncState('idle');
        setEngagementSyncError(null);
      }

      if (isVerifiedAdminSession && canReadReports) {
        getDocs(query(collection(db, 'reports'), limit(120)))
          .then((snap) => {
            if (!cancelled) {
              setReports(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
            }
          })
          .catch((err) => {
            if (isQuotaExceededError(err)) markFirestoreQuotaExceeded('admin_reports');
          });
      } else {
        setReports([]);
      }

      if (isVerifiedAdminSession && canReadBookings) {
        getDocs(query(collection(db, 'bookings'), limit(120)))
          .then((snap) => {
            if (!cancelled) {
              const rows = snap.docs.map((d) => ({ ...d.data(), id: d.id } as FounderBooking));
              rows.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
              setBookings(rows);
            }
          })
          .catch((err) => {
            if (isQuotaExceededError(err)) markFirestoreQuotaExceeded('admin_bookings');
          });
      } else {
        setBookings([]);
      }

      if (isHeadAdmin) {
        getDoc(doc(db, 'admin_config', 'setup'))
          .then((snap) => {
            if (cancelled) return;
            if (snap.exists()) {
              setPlatformConfig(snap.data() as AdminConfig);
            } else {
              const initialConfig: AdminConfig = {
                id: 'setup',
                adminEmail: PRIMARY_ADMIN_EMAIL,
                isInitialized: true,
                royaltyPerStream: monetizationConfig.ratePerPlayMwk || 4.5,
                maintenanceMode: false,
                updatedAt: new Date().toISOString(),
              };
              setPlatformConfig(initialConfig);
              void setDoc(doc(db, 'admin_config', 'setup'), initialConfig, { merge: true }).catch(() => {});
            }
          })
          .catch((err) => {
            if (isQuotaExceededError(err)) markFirestoreQuotaExceeded('admin_config');
          });
      }

      unsubGenres = subscribeToFirestoreGenres((loaded) => {
        setFirestoreGenres(loaded);
      });

      return () => {
        cancelled = true;
        unsubUsers();
        unsubGenres();
        unsubEngagement();
      };
    } catch (e) {
      if (!isQuotaExceededError(e)) {
        console.warn('Admin portal load notice:', e);
      }
    }
  }, [
    currentUser?.id,
    currentUser?.email,
    emailVerified,
    isVerifiedAdminSession,
    isHeadAdmin,
    assistantRecord?.id,
    allowedAssistantPerms,
    usersReloadTick,
    engagementReloadTick,
  ]);

  const handleLoadMoreUsers = async () => {
    if (!usersCursorRef.current || isLoadingMoreUsers || !isVerifiedAdminSession) return;
    setIsLoadingMoreUsers(true);
    try {
      const nextSnap = await getDocs(
        query(collection(db, 'users'), orderBy(documentId()), startAfter(usersCursorRef.current), limit(200))
      );
      if (!nextSnap.empty) {
        usersCursorRef.current = nextSnap.docs[nextSnap.docs.length - 1];
        setHasMoreUsers(nextSnap.docs.length >= 200);
        const added: User[] = nextSnap.docs.map((docSnap) => {
          const raw = docSnap.data() || {};
          const emailVal = typeof raw.email === 'string' ? raw.email : '';
          const fallbackName = emailVal ? emailVal.split('@')[0] : raw.phoneNumber || 'Listener';
          return {
            ...raw,
            id: docSnap.id,
            name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : fallbackName,
            username:
              typeof raw.username === 'string' && raw.username.trim()
                ? raw.username
                : `user_${docSnap.id.slice(0, 6).toLowerCase()}`,
            email: emailVal,
            role: raw.role === 'admin' || raw.role === 'artist' ? raw.role : 'listener',
            avatar: typeof raw.avatar === 'string' && raw.avatar ? raw.avatar : DEFAULT_AVATAR_SVG,
            likedTrackIds: Array.isArray(raw.likedTrackIds) ? raw.likedTrackIds : [],
            likedArtistIds: Array.isArray(raw.likedArtistIds) ? raw.likedArtistIds : [],
            savedTrackIds: Array.isArray(raw.savedTrackIds) ? raw.savedTrackIds : [],
            followingArtistIds: Array.isArray(raw.followingArtistIds) ? raw.followingArtistIds : [],
            playlists: Array.isArray(raw.playlists) ? raw.playlists : [],
          } as User;
        });
        setDbUsers((prev) => {
          const map = new Map(prev.map((u) => [u.id, u]));
          added.forEach((u) => map.set(u.id, u));
          return Array.from(map.values()).sort((a, b) =>
            String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''))
          );
        });
      } else {
        setHasMoreUsers(false);
      }
    } catch (err) {
      showToast(formatFirebaseError(err, 'Could not load more users'));
    } finally {
      setIsLoadingMoreUsers(false);
    }
  };

  const pendingApplicationsCount = applications.filter((a) => a.status === 'pending').length;
  const pendingMonetizationCount = artists.filter((a) => a.monetizationStatus === 'pending').length;
  const pendingPayoutsCount = payoutRequests.filter(
    (p) => p.status === 'awaiting_review' || p.status === 'processing'
  ).length;
  const pendingReportsCount = reports.filter((r) => r.status === 'pending').length;
  const openTicketsCount = supportTickets.filter((t) => t.status === 'open').length;
  const newBookingsCount = bookings.filter((b) => b.status === 'new').length;

  const totalStreams = tracks.reduce((acc, t) => acc + (t.plays || 0), 0);
  const rateMwk = monetizationConfig.ratePerPlayMwk || 4.5;
  const totalRoyaltiesMwk = artists
    .filter((a) => a.monetizationStatus === 'approved')
    .reduce((sum, a) => {
      const plays = tracks
        .filter((t) => t.artistId === a.id)
        .reduce((s, t) => s + (t.plays || 0), 0);
      return sum + (a.earningsBalanceMwk ?? plays * rateMwk);
    }, 0);

  const dynamicCatalogGenres = Array.from(
    new Set([
      ...CANONICAL_GENRES.map((g) => g.name),
      ...firestoreGenres.map((g) => g.name),
      ...tracks.map((t) => t.genre).filter(Boolean),
    ])
  );

  const filteredCatalog = tracks.filter((t) => {
    const q = catalogSearch.toLowerCase();
    const matchesSearch =
      (t.title || '').toLowerCase().includes(q) ||
      (t.artistName || '').toLowerCase().includes(q);
    const matchesGenre = selectedGenreFilter === 'all' || t.genre === selectedGenreFilter;
    return matchesSearch && matchesGenre;
  });

  const filteredUsers = dbUsers.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    const matchesSearch =
      !q ||
      (u.name || '').toLowerCase().includes(q) ||
      (u.email || '').toLowerCase().includes(q) ||
      (u.username || '').toLowerCase().includes(q) ||
      (u.phoneNumber || '').toLowerCase().includes(q) ||
      (u.country || '').toLowerCase().includes(q) ||
      (u.city || '').toLowerCase().includes(q) ||
      (u.id || '').toLowerCase().includes(q);
    const matchesRole = selectedUserFilter === 'all' || u.role === selectedUserFilter;
    return matchesSearch && matchesRole;
  });

  const filteredApplications = applications.filter((a) =>
    appStatusFilter === 'all' ? true : a.status === appStatusFilter
  );

  const getSafeExternalUrl = (raw?: string): string | null => {
    if (!raw || typeof raw !== 'string') return null;
    try {
      const parsed = new URL(raw.trim());
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.toString();
      }
      return null;
    } catch {
      return null;
    }
  };

  const handleResolveReport = async (reportId: string, resolution: 'resolved' | 'dismissed') => {
    try {
      const resolvedAt = new Date().toISOString();
      const resolvedBy = currentUser?.email || PRIMARY_ADMIN_EMAIL;
      await updateDoc(doc(db, 'reports', reportId), {
        status: resolution,
        resolvedAt,
        resolvedBy,
      });
      setReports((prev) =>
        prev.map((r) =>
          r.id === reportId ? { ...r, status: resolution, resolvedAt, resolvedBy } : r
        )
      );
      showToast(`Report marked as ${resolution}`);
    } catch (err) {
      showToast(formatFirebaseError(err, 'Could not update report'));
    }
  };

  const handleSavePlatformSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingConfig(true);
    try {
      await setDoc(
        doc(db, 'admin_config', 'setup'),
        {
          ...platformConfig,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      await updateMonetizationConfig(monConfigForm);
      showToast('Platform settings saved to Firestore.');
    } catch (err) {
      showToast(formatFirebaseError(err, 'Failed to save settings'));
    } finally {
      setIsSavingConfig(false);
    }
  };

  const handleSaveSocialLinks = async (e: React.FormEvent) => {
    e.preventDefault();
    for (const field of PLATFORM_SOCIAL_FIELDS) {
      const rawVal = (socialLinksForm[field.key] || '').trim();
      if (rawVal && !sanitizeSocialUrl(rawVal)) {
        showToast(`Please enter a valid https:// URL for ${field.label}.`);
        return;
      }
    }
    setIsSavingSocials(true);
    try {
      const cleaned = sanitizePlatformSocialLinks(socialLinksForm);
      await updateMonetizationConfig({ socialLinks: cleaned });
      setSocialLinksForm(cleaned);
      showToast('Official LOWERVIBE social media links saved.');
    } catch {
      showToast('Failed to save social media links.');
    } finally {
      setIsSavingSocials(false);
    }
  };

  const handleTestRemoteMediaNode = async () => {
    const cleanUrl = normalizeMediaServerUrl(storagePoolForm.remoteMediaServerUrl);
    if (!cleanUrl) {
      setRemoteNodeStatusText('Enter a valid https:// URL first (e.g. your Cloudflare Tunnel URL).');
      return;
    }
    setIsTestingRemoteNode(true);
    setRemoteNodeStatusText('');
    try {
      const res = await fetch(`${cleanUrl}/api/media-stats`, { method: 'GET' });
      const data = (await res.json()) as {
        ok?: boolean;
        filesCount?: number;
        totalMb?: number;
        storageMode?: string;
      };
      if (res.ok && data.ok) {
        setRemoteNodeStatusText(
          `Connected! Disk node live (${data.filesCount ?? 0} files stored · ${data.totalMb ?? 0} MB used).`
        );
      } else {
        setRemoteNodeStatusText(`Node responded with HTTP ${res.status}. Verify server.ts is running.`);
      }
    } catch (err) {
      setRemoteNodeStatusText(
        `Could not reach ${cleanUrl}/api/media-stats: ${err instanceof Error ? err.message : 'Network error'}`
      );
    } finally {
      setIsTestingRemoteNode(false);
    }
  };

  const handleSaveStoragePool = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawRemote = (storagePoolForm.remoteMediaServerUrl || '').trim();
    const cleanRemote = normalizeMediaServerUrl(rawRemote);
    if (rawRemote && !cleanRemote) {
      showToast('Remote Media Node URL must start with https:// or http://');
      return;
    }

    const cleanCloudinary: CloudinaryBucketConfig[] = (storagePoolForm.cloudinaryBuckets || [])
      .filter((b) => b.cloudName.trim() && b.uploadPreset.trim())
      .map((b, idx) => ({
        id: b.id || `cld-${idx}-${Date.now()}`,
        label: b.label.trim() || `Cloudinary #${idx + 1}`,
        cloudName: b.cloudName.trim(),
        uploadPreset: b.uploadPreset.trim(),
        maxFileMb: Math.max(1, Math.min(100, Number(b.maxFileMb) || 10)),
        active: Boolean(b.active),
      }));

    const rawSupabase = (storagePoolForm.supabaseBuckets || []).filter(
      (b) => normalizeMediaServerUrl(b.url) && b.anonKey.trim() && b.bucket.trim()
    );
    for (const b of rawSupabase) {
      const token = b.anonKey.trim();
      const parts = token.split('.');
      if (parts.length === 3) {
        try {
          const payloadJson = JSON.parse(
            atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'))
          ) as { role?: string };
          if (payloadJson.role === 'service_role') {
            showToast(
              `Security block: "${b.label || 'Supabase bucket'}" uses a secret service_role key. Paste only the public anon key.`
            );
            return;
          }
        } catch {
          // non-JWT publishable keys (sb_publishable_...) are allowed
        }
      } else if (token.startsWith('sb_secret_')) {
        showToast(
          `Security block: "${b.label || 'Supabase bucket'}" uses a secret key. Paste only the public anon/publishable key.`
        );
        return;
      }
    }

    const cleanSupabase: SupabaseStorageConfig[] = rawSupabase.map((b, idx) => ({
      id: b.id || `supa-${idx}-${Date.now()}`,
      label: b.label.trim() || `Supabase #${idx + 1}`,
      url: normalizeMediaServerUrl(b.url),
      anonKey: b.anonKey.trim(),
      bucket: b.bucket.trim(),
      maxFileMb: Math.max(1, Math.min(500, Number(b.maxFileMb) || 50)),
      active: Boolean(b.active),
    }));

    setIsSavingStoragePool(true);
    try {
      const payload: StoragePoolConfig = {
        id: 'storage',
        primaryProvider: storagePoolForm.primaryProvider || 'auto',
        remoteMediaServerUrl: cleanRemote,
        cloudinaryBuckets: cleanCloudinary,
        supabaseBuckets: cleanSupabase,
        updatedAt: new Date().toISOString(),
      };
      await setDoc(doc(db, 'config', 'storage'), payload, { merge: true });
      setStoragePoolForm(payload);
      setCachedStoragePoolConfig(payload);
      showToast('Zero-budget storage pool saved and activated live.');
    } catch (err) {
      showToast(formatFirebaseError(err));
    } finally {
      setIsSavingStoragePool(false);
    }
  };

  const handleAnswerTicket = async (ticketId: string) => {
    if (!ticketReplyText.trim()) return;
    try {
      await updateDoc(doc(db, 'tickets', ticketId), {
        status: 'answered',
        adminReply: ticketReplyText.trim(),
        updatedAt: new Date().toISOString(),
      });
      setTicketReplyId(null);
      setTicketReplyText('');
      showToast('Reply saved to ticket.');
    } catch {
      showToast('Could not save reply.');
    }
  };

  const engagementSummary = useMemo(() => {
    let downloads = 0;
    let shares = 0;
    let apkDownloads = 0;
    let offlineSaves = 0;
    const channelCounts = new Map<string, number>();
    const platformCounts = new Map<string, number>();
    const targetCounts = new Map<string, { title: string; targetType: string; downloads: number; shares: number; total: number }>();

    for (const ev of platformEvents) {
      if (!ev || typeof ev !== 'object') continue;
      const safeChannel = String(ev.channel || 'other');
      const safeTargetType = String(ev.targetType || 'platform');
      if (ev.type === 'download') {
        downloads += 1;
        if (
          safeChannel === 'apk_download' ||
          safeChannel === 'apk_update' ||
          safeChannel === 'creator_app'
        ) {
          apkDownloads += 1;
        }
        if (safeChannel === 'track_offline' || safeChannel === 'batch_offline') {
          offlineSaves += 1;
        }
      } else if (ev.type === 'share') {
        shares += 1;
      }

      channelCounts.set(safeChannel, (channelCounts.get(safeChannel) || 0) + 1);
      const plat = String(ev.platform || (ev.isNativeApk ? 'Android APK' : 'Web Browser'));
      platformCounts.set(plat, (platformCounts.get(plat) || 0) + 1);

      const targetKey = `${safeTargetType}:${ev.targetId || ev.targetTitle || 'platform'}`;
      const existing = targetCounts.get(targetKey) || {
        title: String(ev.targetTitle || formatPlatformEventTargetLabel(safeTargetType)),
        targetType: safeTargetType,
        downloads: 0,
        shares: 0,
        total: 0,
      };
      if (ev.type === 'download') existing.downloads += 1;
      if (ev.type === 'share') existing.shares += 1;
      existing.total += 1;
      targetCounts.set(targetKey, existing);
    }

    const totalCatalogTrackDownloads = tracks.reduce(
      (sum, tr) => sum + Math.max(0, Number(tr.downloads || 0)),
      0
    );

    const channelBreakdown = Array.from(channelCounts.entries())
      .map(([channel, count]) => ({ channel, label: formatPlatformEventChannelLabel(channel), count }))
      .sort((a, b) => b.count - a.count);

    const platformBreakdown = Array.from(platformCounts.entries())
      .map(([platform, count]) => ({ platform, count }))
      .sort((a, b) => b.count - a.count);

    const topTargets = Array.from(targetCounts.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 6);

    const searchLower = engagementSearch.trim().toLowerCase();
    const filteredEvents = platformEvents.filter((ev) => {
      if (!ev || typeof ev !== 'object') return false;
      if (engagementTypeFilter !== 'all' && ev.type !== engagementTypeFilter) return false;
      if (engagementChannelFilter !== 'all' && String(ev.channel || '') !== engagementChannelFilter) return false;
      if (searchLower) {
        const hay = `${ev.targetTitle || ''} ${ev.channel || ''} ${ev.targetType || ''} ${ev.platform || ''} ${ev.url || ''}`.toLowerCase();
        if (!hay.includes(searchLower)) return false;
      }
      return true;
    });

    return {
      downloads,
      shares,
      apkDownloads,
      offlineSaves,
      totalCatalogTrackDownloads,
      channelBreakdown,
      platformBreakdown,
      topTargets,
      filteredEvents,
    };
  }, [platformEvents, tracks, engagementTypeFilter, engagementChannelFilter, engagementSearch]);

  const handleRefreshEngagement = async () => {
    setIsRefreshingEngagement(true);
    setEngagementSyncState('syncing');
    setEngagementSyncError(null);
    try {
      const fresh = await fetchPlatformEngagementEvents(350);
      setPlatformEvents(fresh);
      setEngagementSyncState('live');
      showToast('Live downloads & shares telemetry refreshed.');
    } catch (err) {
      const msg = formatFirebaseError(err, 'Could not refresh engagement analytics.');
      setEngagementSyncState('error');
      setEngagementSyncError(msg);
      showToast(msg, 'error');
    } finally {
      setIsRefreshingEngagement(false);
    }
  };

  const handleCopyOfficialAppUrl = async () => {
    let copied = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(officialAppShareUrl);
        copied = true;
      }
    } catch {}
    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = officialAppShareUrl;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand('copy');
        ta.remove();
      } catch {}
    }
    if (copied) {
      setCopiedOfficialAppUrl(true);
      window.setTimeout(() => setCopiedOfficialAppUrl(false), 2200);
      showToast('Official download link copied.');
      void recordPlatformEvent({
        type: 'share',
        channel: 'copy_link',
        targetType: 'app',
        targetId: 'lowervibe-v2-apk',
        targetTitle: 'LOWERVIBE V.2 Official Link',
        url: officialAppShareUrl,
      });
    } else {
      showToast(officialAppShareUrl);
    }
  };

  const handleAdminLogout = () => {
    requestLogout(() => {
      showToast('Signed out.');
      navigate('/administrationside/login');
    });
  };

  return (
    <div className="space-y-6 sm:space-y-8 animate-fadeIn pb-24">
      {/* Top Staff Header */}
      <div className="p-5 sm:p-6 rounded-3xl bg-[var(--surface)] border border-[var(--border)] flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-2xl overflow-hidden bg-[#0A0B0A] border border-[var(--border-strong)] shrink-0 shadow-md">
            <img
              src="/icons/admin-icon.jpg"
              alt="LOWERVIBE Administration"
              draggable={false}
              className="w-full h-full object-cover"
            />
          </div>
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap text-[11px] font-mono text-[var(--text-muted)]">
              <span className="font-bold text-[var(--accent-text)]">Standalone Administration</span>
              <span>·</span>
              <span>/administrationside</span>
              <span>·</span>
              <span>
                {isHeadAdmin ? 'Head Admin: ' : 'Assistant: '}
                <span className="text-[var(--text)] font-bold">
                  {isHeadAdmin ? PRIMARY_ADMIN_EMAIL : assistantRecord?.email || currentUser?.email}
                </span>
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black font-heading tracking-tight text-[var(--text)]">
              {isHeadAdmin ? 'LOWERVIBE Administration' : `${assistantRecord?.roleTitle || 'Assistant'} Workspace`}
            </h1>
            <p className="text-xs text-[var(--text-muted)]">
              {isHeadAdmin
                ? 'Full administration workspace for staff, users, artist approvals, catalog time, moderation, payouts, and platform rules.'
                : `Scoped assistant workspace assigned by ${PRIMARY_ADMIN_EMAIL}. You have access to your assigned sections only.`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 self-start md:self-auto flex-wrap">
          {canAccessTab('catalog') && (
            <button
              type="button"
              onClick={() => setIsUploadModalOpen(true)}
              className="px-4 py-2 rounded-full bg-[var(--accent)] text-xs font-bold text-[var(--accent-contrast)] transition flex items-center gap-1.5 cursor-pointer min-h-[44px]"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Song</span>
            </button>
          )}

          <button
            type="button"
            onClick={onBackToExplore}
            className="px-4 py-2 rounded-full bg-[var(--surface-2)] hover:border-[var(--border-strong)] text-xs font-medium text-[var(--text)] border border-[var(--border)] transition cursor-pointer min-h-[44px]"
          >
            Open Main App
          </button>

          <button
            type="button"
            onClick={handleAdminLogout}
            className="px-4 py-2 rounded-full bg-[var(--danger)]/15 text-xs font-bold text-[var(--danger)] border border-[var(--danger)]/30 transition cursor-pointer flex items-center gap-1.5 min-h-[44px]"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </div>

      {!isVerifiedAdminSession && (
        <div className="p-4 sm:p-5 rounded-2xl bg-[var(--surface)] border border-[var(--border-strong)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-[var(--accent-text)] shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="text-xs sm:text-sm font-bold text-[var(--text)]">
                Google Login Auth session required for {PRIMARY_ADMIN_EMAIL}
              </p>
              <p className="text-xs text-[var(--text-muted)]">
                Firestore rules strictly require a verified Google Login Auth token for {PRIMARY_ADMIN_EMAIL}.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={async () => {
                const res = await signInAdminWithGoogle();
                showToast(res.success ? 'Verified Google Admin session active.' : res.error || 'Google sign-in required.');
              }}
              className="px-3.5 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold cursor-pointer min-h-[40px]"
            >
              Sign in with Google
            </button>
          </div>
        </div>
      )}

      {/* Metrics Ribbon */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div
          onClick={() => canAccessTab('users') && setActiveTab('users')}
          className={`p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)] space-y-1 transition ${
            canAccessTab('users') ? 'hover:border-[var(--border-strong)] cursor-pointer' : 'opacity-75'
          }`}
        >
          <span className="text-[10px] font-mono text-[var(--text-muted)] uppercase">Users (Live)</span>
          <div className="text-xl font-black text-[var(--text)] tabular-nums">
            {canAccessTab('users')
              ? totalFirestoreUsersCount !== null
                ? totalFirestoreUsersCount
                : dbUsers.length
              : '—'}
          </div>
        </div>

        <div
          onClick={() => canAccessTab('applications') && setActiveTab('applications')}
          className={`p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)] space-y-1 transition ${
            canAccessTab('applications') ? 'hover:border-[var(--border-strong)] cursor-pointer' : 'opacity-75'
          }`}
        >
          <span className="text-[10px] font-mono text-[var(--text-muted)] uppercase">Artist Requests</span>
          <div className={`text-xl font-black tabular-nums ${pendingApplicationsCount > 0 ? 'text-[var(--accent-text)]' : 'text-[var(--text)]'}`}>
            {pendingApplicationsCount}
          </div>
        </div>

        <div
          onClick={() => canAccessTab('catalog') && setActiveTab('catalog')}
          className={`p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)] space-y-1 transition ${
            canAccessTab('catalog') ? 'hover:border-[var(--border-strong)] cursor-pointer' : 'opacity-75'
          }`}
        >
          <span className="text-[10px] font-mono text-[var(--text-muted)] uppercase">Catalog Time</span>
          <div className="text-xl font-black text-[var(--text)] tabular-nums">{totalCatalogDurationLabel}</div>
        </div>

        <div className="p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)] space-y-1">
          <span className="text-[10px] font-mono text-[var(--text-muted)] uppercase">Total Plays</span>
          <div className="text-xl font-black text-[var(--accent-text)] tabular-nums">{formatNumber(totalStreams)}</div>
        </div>

        <div
          onClick={() => canAccessTab('royalties') && setActiveTab('royalties')}
          className={`p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)] space-y-1 transition ${
            canAccessTab('royalties') ? 'hover:border-[var(--border-strong)] cursor-pointer' : 'opacity-75'
          }`}
        >
          <span className="text-[10px] font-mono text-[var(--text-muted)] uppercase">Payout Queue</span>
          <div className={`text-xl font-black tabular-nums ${pendingPayoutsCount > 0 ? 'text-[var(--violet)]' : 'text-[var(--text)]'}`}>
            {canAccessTab('royalties') ? pendingPayoutsCount : '—'}
          </div>
        </div>

        <div
          onClick={() => canAccessTab('reports') && setActiveTab('reports')}
          className={`p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)] space-y-1 transition ${
            canAccessTab('reports') ? 'hover:border-[var(--border-strong)] cursor-pointer' : 'opacity-75'
          }`}
        >
          <span className="text-[10px] font-mono text-[var(--text-muted)] uppercase">Reports</span>
          <div className={`text-xl font-black tabular-nums ${pendingReportsCount > 0 ? 'text-[var(--danger)]' : 'text-[var(--text)]'}`}>
            {canAccessTab('reports') ? pendingReportsCount : '—'}
          </div>
        </div>
      </div>

      {/* Tabs Navigation */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none border-b border-[var(--border)]">
        {[
          {
            id: 'overview',
            label: 'Overview',
            icon: BarChart3,
          },
          {
            id: 'users',
            label: `Users (${totalFirestoreUsersCount !== null ? totalFirestoreUsersCount : dbUsers.length})`,
            icon: Users,
          },
          { id: 'applications', label: `Artist Requests (${pendingApplicationsCount})`, icon: FileCheck },
          { id: 'catalog', label: `Catalog (${totalCatalogDurationLabel})`, icon: Music },
          { id: 'banners', label: `Banners (${banners.filter((b) => b.active).length})`, icon: Bell },
          { id: 'royalties', label: `Monetization & Payouts (${pendingMonetizationCount + pendingPayoutsCount})`, icon: DollarSign },
          { id: 'engagement', label: `Downloads & Shares (${platformEvents.length})`, icon: Share2 },
          { id: 'reports', label: `Reports (${pendingReportsCount})`, icon: ShieldAlert },
          { id: 'support', label: `Support (${openTicketsCount})`, icon: HelpCircle },
          { id: 'bookings', label: `Bookings (${newBookingsCount})`, icon: Calendar },
          { id: 'audit', label: `Activity Log (${auditLogs.length})`, icon: Clock },
          ...(isHeadAdmin
            ? [{ id: 'team', label: assistantCount > 0 ? `Assistants (${assistantCount})` : 'Assistants', icon: UserPlus }]
            : []),
          { id: 'settings', label: 'Settings & Socials', icon: Settings },
        ]
          .filter((tab) => canAccessTab(tab.id as any))
          .map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as any)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-full text-xs font-bold whitespace-nowrap transition cursor-pointer min-h-[44px] ${
                isActive
                  ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                  : 'bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)] border border-[var(--border)]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-6 rounded-3xl bg-[var(--surface)] border border-[var(--border)] space-y-4">
              <h3 className="text-base font-bold font-heading text-[var(--text)] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[var(--accent-text)]" />
                <span>Action Items</span>
              </h3>

              <div className="space-y-2.5">
                <div
                  onClick={() => setActiveTab('applications')}
                  className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--border-strong)] flex items-center justify-between cursor-pointer transition"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-xl bg-[var(--accent)]/15 text-[var(--accent-text)] flex items-center justify-center font-bold">
                      {pendingApplicationsCount}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-[var(--text)]">Artist Applications</div>
                      <div className="text-[11px] text-[var(--text-muted)]">Approve or decline studio requests</div>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[var(--text-muted)]" />
                </div>

                <div
                  onClick={() => setActiveTab('royalties')}
                  className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--border-strong)] flex items-center justify-between cursor-pointer transition"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-xl bg-[var(--violet)]/15 text-[var(--violet)] flex items-center justify-center font-bold">
                      {pendingMonetizationCount + pendingPayoutsCount}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-[var(--text)]">Monetization &amp; Payout Requests</div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {pendingMonetizationCount} eligibility reviews · {pendingPayoutsCount} payouts waiting
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[var(--text-muted)]" />
                </div>

                <div
                  onClick={() => setActiveTab('reports')}
                  className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--border-strong)] flex items-center justify-between cursor-pointer transition"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-xl bg-[var(--danger)]/15 text-[var(--danger)] flex items-center justify-center font-bold">
                      {pendingReportsCount}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-[var(--text)]">Copyright &amp; Content Reports</div>
                      <div className="text-[11px] text-[var(--text-muted)]">Review flagged tracks and bug reports</div>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[var(--text-muted)]" />
                </div>
              </div>
            </div>

            <div className="p-6 rounded-3xl bg-[var(--surface)] border border-[var(--border)] space-y-4">
              <h3 className="text-base font-bold font-heading text-[var(--text)] flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[var(--violet)]" />
                <span>Platform Summary</span>
              </h3>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] space-y-1">
                  <span className="text-[10px] font-mono text-[var(--text-muted)] uppercase">Monetized Balances</span>
                  <div className="text-xl font-black text-[var(--accent-text)]">
                    MWK {Math.round(totalRoyaltiesMwk).toLocaleString()}
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)]">At MWK {rateMwk.toFixed(2)} / play</div>
                </div>

                <div className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] space-y-1">
                  <span className="text-[10px] font-mono text-[var(--text-muted)] uppercase">Open Support Tickets</span>
                  <div className="text-xl font-black text-[var(--text)]">{openTicketsCount}</div>
                  <div className="text-[10px] text-[var(--text-muted)]">From Help &amp; Support form</div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setEngagementTypeFilter('download');
                    setActiveTab('engagement');
                  }}
                  className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--accent)]/50 space-y-1 text-left transition cursor-pointer"
                >
                  <span className="text-[10px] font-mono text-[var(--text-muted)] uppercase">Tracked Downloads</span>
                  <div className="text-xl font-black text-[var(--text)] tabular-nums">
                    {engagementSummary.downloads.toLocaleString()}
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)]">
                    {engagementSummary.apkDownloads} APK · {engagementSummary.offlineSaves} offline saves
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setEngagementTypeFilter('share');
                    setActiveTab('engagement');
                  }}
                  className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--accent)]/50 space-y-1 text-left transition cursor-pointer"
                >
                  <span className="text-[10px] font-mono text-[var(--text-muted)] uppercase">Tracked Shares</span>
                  <div className="text-xl font-black text-[var(--accent-text)] tabular-nums">
                    {engagementSummary.shares.toLocaleString()}
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)]">Across WhatsApp, Facebook, X &amp; Links</div>
                </button>
              </div>
            </div>
          </div>

          {/* Live Notification & Platform Update Generator */}
          <form onSubmit={handleSendBroadcast} className="p-6 rounded-3xl bg-[var(--surface)] border border-[var(--border)] space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold font-heading text-[var(--text)] flex items-center gap-2">
                  <Megaphone className="w-4 h-4 text-[var(--accent-text)]" />
                  <span>Live Notification &amp; Update Generator</span>
                </h3>
                <p className="text-xs text-[var(--text-muted)]">
                  Keep listeners and artists engaged with instant release alerts, chart drops, and platform updates with chime playback.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const isAlert =
                    broadcastType === 'maintenance' ||
                    broadcastType === 'account_security' ||
                    broadcastType === 'system';
                  void playNotificationSound(
                    broadcastType === 'new_release' ? 'release' : isAlert ? 'alert' : 'admin',
                    { bypassCooldown: true }
                  );
                }}
                className="min-h-[40px] px-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--accent)] text-xs font-bold text-[var(--text)] inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto whitespace-nowrap shrink-0"
              >
                <Volume2 className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                <span>Preview Chime</span>
              </button>
            </div>

            {/* Quick Update Presets */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                Quick Templates (tap to prefill)
              </span>
              <div className="flex flex-wrap gap-1.5">
                {[
                  {
                    label: 'New Drop',
                    type: 'new_release' as NotificationType,
                    title: 'Fresh Music Drop on LOWERVIBE',
                    message: 'New independent tracks and albums just landed. Press play to discover tonight’s highlight.',
                    actionLabel: 'Listen Now',
                    actionRoute: tracks[0] ? `/tracks/${tracks[0].id}` : '/discover',
                    alsoBanner: true,
                  },
                  {
                    label: 'Charts Refresh',
                    type: 'trending_alert' as NotificationType,
                    title: 'Top Charts Updated Live',
                    message: 'See which Malawi and African independent releases climbed into the Top 10 today.',
                    actionLabel: 'Open Charts',
                    actionRoute: '/charts',
                    alsoBanner: true,
                  },
                  {
                    label: 'Platform Upgrade',
                    type: 'platform_update' as NotificationType,
                    title: 'Platform Upgrade: Faster Streaming & Sync',
                    message: 'Enjoy smoother continuous playback, live lyric sync, and upgraded notification alerts.',
                    actionLabel: 'Explore Discover',
                    actionRoute: '/discover',
                    alsoBanner: true,
                  },
                  {
                    label: 'Weekend Mix',
                    type: 'playlist_add' as NotificationType,
                    title: 'Weekend Listening Pick',
                    message: 'Queue up chill Afro-Fusion, Amapiano, and Acoustic sessions curated for your weekend.',
                    actionLabel: 'Start Streaming',
                    actionRoute: '/discover',
                    alsoBanner: false,
                  },
                  {
                    label: 'Creator Open Call',
                    type: 'artist_news' as NotificationType,
                    title: 'Creators: Upload Singles & Full Albums Free',
                    message: 'Share full albums and singles directly with fans and get instant share cards & search visibility.',
                    actionLabel: 'Open Studio',
                    actionRoute: '/studio',
                    alsoBanner: false,
                  },
                  {
                    label: 'Trust & Safety',
                    type: 'system' as NotificationType,
                    title: 'Verified Streaming & Offline Protection',
                    message: 'Your saved tracks and play sessions are safely synced across your device.',
                    actionLabel: 'Open Library',
                    actionRoute: '/library',
                    alsoBanner: false,
                  },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => applyBroadcastPreset(preset)}
                    className="min-h-[36px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--accent)] text-xs font-semibold text-[var(--text)] transition cursor-pointer whitespace-nowrap"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[var(--text-muted)]">Alert Category</label>
                <select
                  value={broadcastType}
                  onChange={(e) => setBroadcastType(e.target.value as NotificationType)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                >
                  <option value="news">Platform News</option>
                  <option value="platform_update">Feature &amp; App Update</option>
                  <option value="new_release">New Music / Album Release</option>
                  <option value="trending_alert">Charts &amp; Trending Alert</option>
                  <option value="artist_news">Creator / Studio Update</option>
                  <option value="playlist_add">Playlist Highlight</option>
                  <option value="system">System &amp; Safety Notice</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[var(--text-muted)]">Destination Page</label>
                <select
                  value={broadcastActionRoute}
                  onChange={(e) => setBroadcastActionRoute(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                >
                  <option value="/discover">Discover Feed (/discover)</option>
                  <option value="/charts">Top Charts (/charts)</option>
                  <option value="/artists">Artists Directory (/artists)</option>
                  <option value="/library">My Library (/library)</option>
                  <option value="/studio">Creator Studio (/studio)</option>
                  {albums.slice(0, 8).map((alb) => (
                    <option key={alb.id} value={`/albums/${alb.id}`}>
                      Album: {alb.title}
                    </option>
                  ))}
                  {tracks.slice(0, 8).map((tr) => (
                    <option key={tr.id} value={`/tracks/${tr.id}`}>
                      Track: {tr.title} — {tr.artistName}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[var(--text-muted)]">Action Button Label</label>
                <input
                  type="text"
                  maxLength={32}
                  value={broadcastActionLabel}
                  onChange={(e) => setBroadcastActionLabel(e.target.value)}
                  placeholder="Listen Now"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[var(--text-muted)]">Artwork URL (optional)</label>
                <input
                  type="url"
                  value={broadcastArtworkUrl}
                  onChange={(e) => setBroadcastArtworkUrl(e.target.value)}
                  placeholder="https://... or /icons/..."
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[var(--text-muted)]">Headline *</label>
                <input
                  type="text"
                  required
                  maxLength={90}
                  placeholder="Enter a clear, trust-building headline..."
                  value={broadcastTitle}
                  onChange={(e) => setBroadcastTitle(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div className="md:col-span-2 space-y-1">
                <label className="text-[11px] font-semibold text-[var(--text-muted)]">Notification Message *</label>
                <input
                  type="text"
                  required
                  maxLength={240}
                  placeholder="Tell listeners what is new, trending, or ready to stream..."
                  value={broadcastMessage}
                  onChange={(e) => setBroadcastMessage(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
            </div>

            {/* Listener Preview Card */}
            {(broadcastTitle.trim() || broadcastMessage.trim()) && (
              <div className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] space-y-2">
                <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                  Live Listener Notification Preview
                </div>
                <div className="flex items-start gap-3">
                  {sanitizeNotificationArtwork(broadcastArtworkUrl) ? (
                    <img
                      src={sanitizeNotificationArtwork(broadcastArtworkUrl)}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-xl object-cover border border-[var(--border)] shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-xl bg-[var(--accent)]/15 border border-[var(--border)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                      <Bell className="w-4 h-4" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="text-[11px] font-semibold text-[var(--accent-text)]">
                      {broadcastType.replace(/_/g, ' ')} · Just now
                    </div>
                    <p className="text-xs font-bold text-[var(--text)] truncate">
                      {broadcastTitle.trim() || 'Headline preview'}
                    </p>
                    <p className="text-xs text-[var(--text-muted)] line-clamp-2">
                      {broadcastMessage.trim() || 'Message preview will appear here.'}
                    </p>
                  </div>
                  <span className="px-3 py-1.5 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-[11px] font-bold shrink-0 whitespace-nowrap">
                    {broadcastActionLabel.trim() || 'Open'}
                  </span>
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2.5 text-xs font-semibold text-[var(--text)] cursor-pointer min-h-[40px]">
                <input
                  type="checkbox"
                  checked={broadcastAlsoPinBanner}
                  onChange={(e) => setBroadcastAlsoPinBanner(e.target.checked)}
                  className="accent-[var(--accent)] w-4 h-4"
                />
                <span>Also pin as a 72-hour live banner on the platform</span>
              </label>

              <button
                type="submit"
                disabled={isSendingBroadcast}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{isSendingBroadcast ? 'Publishing Update...' : 'Publish Live Update'}</span>
              </button>
            </div>

            {allBroadcastNotifications.length > 0 && (
              <div className="pt-3 border-t border-[var(--border)] space-y-2">
                <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                  Recent Platform Updates ({allBroadcastNotifications.length})
                </div>
                <div className="divide-y divide-[var(--border)] rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] overflow-hidden">
                  {allBroadcastNotifications.slice(0, 5).map((item) => (
                    <div key={item.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[var(--text)] truncate">{item.title}</div>
                        <div className="text-[11px] text-[var(--text-muted)] truncate">
                          {item.type.replace(/_/g, ' ')} · {(item.readBy?.length || 0).toLocaleString()} opens
                          {item.actionRoute ? ` · ${item.actionRoute}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          applyBroadcastPreset({
                            type: item.type,
                            title: item.title,
                            message: item.message,
                            actionLabel: item.actionLabel || 'Open',
                            actionRoute: item.actionRoute || '/discover',
                            alsoBanner: false,
                          })
                        }
                        className="min-h-[36px] px-3 rounded-lg bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--accent)] text-[11px] font-semibold text-[var(--text)] cursor-pointer shrink-0 whitespace-nowrap"
                      >
                        Reuse
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </form>

          {/* Signup, Login Detector, Password Reset & Automatic Comeback Emails Studio */}
          {(() => {
            const draft = authEmailTemplates[activeAuthEmailTab];
            const updateDraftField = (
              field: keyof typeof draft,
              value: string
            ) => {
              setAuthEmailTemplates((prev) => ({
                ...prev,
                [activeAuthEmailTab]: {
                  ...prev[activeAuthEmailTab],
                  [field]: value,
                },
              }));
            };

            const rawHost =
              typeof window !== 'undefined' ? (window.location?.hostname || '').toLowerCase() : '';
            const origin =
              typeof window !== 'undefined' &&
              window.location?.origin?.startsWith('http') &&
              rawHost !== 'localhost' &&
              rawHost !== '127.0.0.1' &&
              !rawHost.endsWith('.run.app')
                ? window.location.origin
                : 'https://lowervibemusic.web.app';
            const recipientEmailForPreview = authEmailFirebaseMode
              ? '%EMAIL%'
              : authEmailTestRecipient.trim() || PRIMARY_ADMIN_EMAIL;
            const isFirebaseVerifyTab =
              authEmailFirebaseMode && activeAuthEmailTab === 'otp_verification';
            const renderedAuthEmail = renderLowervibeEmail({
              templateId: activeAuthEmailTab,
              origin,
              recipientName: authEmailFirebaseMode ? 'Listener' : 'Chikumbutso Banda',
              recipientEmail: recipientEmailForPreview,
              eyebrow: draft.eyebrow,
              subject: isFirebaseVerifyTab ? 'Verify your LOWERVIBE email' : draft.subject,
              headline: isFirebaseVerifyTab ? 'Verify your LOWERVIBE email' : draft.headline,
              bodyParagraphs: [
                isFirebaseVerifyTab
                  ? 'Tap the secure verification button below to confirm your email address and unlock your LOWERVIBE account.'
                  : draft.introText,
              ],
              ctaLabel: isFirebaseVerifyTab ? 'Verify My Email' : draft.ctaLabel,
              ctaUrl:
                activeAuthEmailTab === 'welcome_listener'
                  ? '/discover'
                  : activeAuthEmailTab === 'password_reset'
                  ? '/forgot-password'
                  : activeAuthEmailTab === 'login_alert'
                  ? '/account'
                  : '/',
              securityNote: isFirebaseVerifyTab
                ? 'This verification link expires automatically and works only once. If you did not create a LOWERVIBE account, you can safely ignore this message.'
                : draft.securityNote,
              footerNote: draft.footerNote,
              accentHex: sanitizeHexColor(draft.accentHex, '#C6FF4A'),
              code: activeAuthEmailTab === 'otp_verification' && !authEmailFirebaseMode ? '482910' : undefined,
              codeExpiresMinutes: 10,
              firebasePlaceholderMode: authEmailFirebaseMode,
              ...(activeAuthEmailTab === 'login_alert'
                ? {
                    loginDevice: 'Chrome on Android',
                    loginBrowser: 'Chrome Mobile',
                    loginLocation: 'Blantyre, Malawi',
                    loginMethod: 'Email & Password',
                    loginTime: new Date().toUTCString().replace('GMT', 'UTC'),
                  }
                : {}),
            });

            const authTemplateTabs: Array<{ id: AuthEmailTemplateId; label: string; desc: string }> = [
              {
                id: 'otp_verification',
                label: 'Signup Verification',
                desc: 'Sent immediately after account registration (6-digit code).',
              },
              {
                id: 'welcome_listener',
                label: 'Signup Welcome',
                desc: 'Sent automatically once a new listener verifies their inbox.',
              },
              {
                id: 'password_reset',
                label: 'Password Reset',
                desc: 'Brand-matched reset email & Firebase Console %LINK% export.',
              },
              {
                id: 'login_alert',
                label: 'Login Detector Alert',
                desc: 'Sent automatically whenever a new device or browser signs in.',
              },
            ];

            const accentPresets = ['#C6FF4A', '#8B6EFF', '#10B981', '#F59E0B', '#EF4444'];
            const isRealSmtpLive = Boolean(smtpStatus?.configured ?? authEmailSmtpConfigured);

            return (
              <div className="p-6 rounded-3xl bg-[var(--surface)] border border-[var(--border)] space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <h3 className="text-base font-bold font-heading text-[var(--text)] flex items-center gap-2">
                      <Mail className="w-4 h-4 text-[var(--accent-text)]" />
                      <span>Automatic Email Delivery &amp; Security Studio</span>
                    </h3>
                    <p className="text-xs text-[var(--text-muted)] max-w-2xl leading-relaxed">
                      Connect a real Gmail App Password or free SMTP relay once, and every 6-digit OTP code, welcome email, password reset notice, Login Detector alert, and 72-hour comeback music reminder delivers straight to users&apos; Gmail inboxes automatically.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-mono border ${
                        authEmailLoadError
                          ? 'bg-[var(--danger)]/10 border-[var(--danger)]/35 text-[var(--danger)]'
                          : isRealSmtpLive
                          ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-400'
                          : 'bg-amber-500/10 border-amber-500/35 text-amber-400'
                      }`}
                    >
                      {isLoadingAuthTemplates
                        ? 'Checking...'
                        : authEmailLoadError
                        ? 'Template Sync Issue'
                        : isRealSmtpLive
                        ? `Gmail / SMTP Connected (${smtpStatus?.source === 'env' ? 'Env' : 'Saved'})`
                        : 'SMTP Not Connected (Test Sandbox)'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowSmtpSetup((prev) => !prev)}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Server className="w-3.5 h-3.5" />
                      <span>{showSmtpSetup ? 'Hide Gmail SMTP' : isRealSmtpLive ? 'Manage Gmail SMTP' : 'Connect Gmail Inbox'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowEmailTemplateCustomizer((prev) => !prev)}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--accent)] text-xs font-semibold text-[var(--text)] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>{showEmailTemplateCustomizer ? 'Hide Wording & Preview' : 'Customize Templates & Preview'}</span>
                      {showEmailTemplateCustomizer ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {!isRealSmtpLive && !showSmtpSetup && (
                  <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/35 text-xs text-[var(--text)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="space-y-0.5">
                      <div className="font-bold text-amber-300">
                        Action Needed for Real Gmail Inbox Delivery
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Without live SMTP credentials, server emails go to Ethereal preview links and Firebase Auth uses its plain-text default template. Tap &ldquo;Connect Gmail Inbox&rdquo; to enter your Gmail App Password once (free 500 emails/day).
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowSmtpSetup(true)}
                      className="px-3.5 py-2 rounded-xl bg-amber-400 text-neutral-950 font-bold text-xs shrink-0 cursor-pointer"
                    >
                      Setup Gmail SMTP
                    </button>
                  </div>
                )}

                {(smtpStatus?.isStaticHostOffline || authEmailLoadError?.includes('static Firebase Hosting')) && (
                  <div className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--danger)]/40 text-xs text-[var(--text)] space-y-2.5">
                    <div className="space-y-1">
                      <div className="font-bold text-[var(--danger)]">
                        Email Backend (/api) Not Active on Static Firebase Hosting
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                        Firebase Hosting serves static files only, so OTP codes, Login Detector alerts, Gmail SMTP saving, and 72h reminders need your Express server (<span className="font-mono">npm start</span>) or a hosted Node URL below. Firebase Console&apos;s <span className="font-mono">%LINK%</span> emails still work automatically once pasted in Step 2!
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="url"
                        value={emailBackendUrlInput}
                        onChange={(e) => setEmailBackendUrlInput(e.target.value)}
                        placeholder="https://your-lowervibe-server.example.com"
                        aria-label="Live Email Backend Server URL"
                        className="flex-1 min-w-[220px] px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--text)]"
                      />
                      <button
                        type="button"
                        disabled={isConnectingEmailBackend}
                        onClick={async () => {
                          setSavedEmailBackendUrl(emailBackendUrlInput);
                          setIsConnectingEmailBackend(true);
                          const [tmplRes, smtpRes, remRes] = await Promise.all([
                            fetchAdminAuthEmailTemplates(),
                            fetchAdminSmtpSettings(),
                            fetchAdminReminderEmailStatus(),
                          ]);
                          setIsConnectingEmailBackend(false);
                          if (tmplRes.ok) {
                            setAuthEmailTemplates(tmplRes.templates);
                            setAuthEmailSmtpConfigured(tmplRes.smtpConfigured);
                            setAuthEmailLoadError(null);
                          } else {
                            setAuthEmailLoadError(tmplRes.error || 'Could not reach email backend.');
                          }
                          setSmtpStatus(smtpRes);
                          if (remRes.ok) setReminderStatus(remRes);
                          showToast(
                            tmplRes.ok
                              ? 'Connected to live email backend!'
                              : 'Could not reach /api on that URL yet.'
                          );
                        }}
                        className="min-h-[38px] px-3.5 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] font-bold text-xs cursor-pointer disabled:opacity-50"
                      >
                        {isConnectingEmailBackend ? 'Checking...' : 'Connect & Refresh'}
                      </button>
                    </div>
                  </div>
                )}

                {/* Live Gmail / SMTP Connection Panel */}
                {showSmtpSetup && (
                  <div className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border-strong)] space-y-4 lv-fade-slide-up">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-bold text-[var(--text)]">
                          Gmail / Free SMTP Live Sender Setup
                        </h4>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          Encrypted AES-256-GCM on the server. Never exposed to users or Firestore.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSmtpHostInput('smtp.gmail.com');
                            setSmtpPortInput('465');
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[11px] font-semibold text-[var(--text)] hover:border-[var(--accent)] cursor-pointer"
                        >
                          Gmail App Password
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSmtpHostInput('smtp-relay.brevo.com');
                            setSmtpPortInput('587');
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[11px] font-semibold text-[var(--text)] hover:border-[var(--accent)] cursor-pointer"
                        >
                          Brevo (300/day Free)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSmtpHostInput('smtp.resend.com');
                            setSmtpPortInput('465');
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[11px] font-semibold text-[var(--text)] hover:border-[var(--accent)] cursor-pointer"
                        >
                          Resend (100/day Free)
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                      <div className="space-y-1">
                        <label className="text-[11px] font-mono text-[var(--text-muted)] block">SMTP Host</label>
                        <input
                          ref={smtpHostRef}
                          type="text"
                          value={smtpHostInput}
                          onChange={(e) => {
                            setSmtpHostInput(e.target.value);
                            if (smtpActionFeedback) setSmtpActionFeedback(null);
                          }}
                          spellCheck={false}
                          autoCapitalize="none"
                          autoCorrect="off"
                          placeholder="smtp.gmail.com"
                          className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--text)]"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11px] font-mono text-[var(--text-muted)] block">Port</label>
                        <input
                          ref={smtpPortRef}
                          type="number"
                          value={smtpPortInput}
                          onChange={(e) => {
                            setSmtpPortInput(e.target.value);
                            if (smtpActionFeedback) setSmtpActionFeedback(null);
                          }}
                          placeholder="465"
                          className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--text)]"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11px] font-mono text-[var(--text-muted)] block">
                          Gmail / SMTP Username
                        </label>
                        <input
                          ref={smtpUserRef}
                          type="text"
                          value={smtpUserInput}
                          onChange={(e) => {
                            setSmtpUserInput(e.target.value);
                            if (smtpActionFeedback) setSmtpActionFeedback(null);
                          }}
                          spellCheck={false}
                          autoCapitalize="none"
                          autoCorrect="off"
                          autoComplete="off"
                          placeholder={smtpStatus?.userMasked || 'lowervibe@gmail.com'}
                          className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--text)]"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11px] font-mono text-[var(--text-muted)] block">
                          16-Char App Password
                        </label>
                        <input
                          ref={smtpPassRef}
                          type="password"
                          value={smtpPassInput}
                          onChange={(e) => {
                            setSmtpPassInput(e.target.value);
                            if (smtpActionFeedback) setSmtpActionFeedback(null);
                          }}
                          autoComplete="new-password"
                          autoCapitalize="none"
                          autoCorrect="off"
                          spellCheck={false}
                          placeholder="xxxx xxxx xxxx xxxx"
                          className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--text)]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs items-end">
                      <div className="space-y-1">
                        <label className="text-[11px] font-mono text-[var(--text-muted)] block">
                          Sender Display Name &amp; Email (From)
                        </label>
                        <input
                          ref={smtpFromRef}
                          type="text"
                          value={smtpFromInput}
                          onChange={(e) => {
                            setSmtpFromInput(e.target.value);
                            if (smtpActionFeedback) setSmtpActionFeedback(null);
                          }}
                          autoComplete="off"
                          placeholder="LOWERVIBE <lowervibe@gmail.com>"
                          className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--text)]"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={isSavingSmtp}
                          onClick={async () => {
                            setSmtpActionFeedback(null);
                            if (smtpStatus?.isStaticHostOffline || authEmailLoadError?.includes('static Firebase Hosting')) {
                              setSmtpActionFeedback({
                                ok: false,
                                message:
                                  'Email backend (/api) is not active on static Firebase Hosting. Paste your live Node server URL in the box above and tap "Connect & Refresh" first.',
                              });
                              return;
                            }
                            const resolvedHost = (smtpHostRef.current?.value ?? smtpHostInput).trim();
                            const resolvedPort = Number(smtpPortRef.current?.value ?? smtpPortInput) || 465;
                            const resolvedUser = (smtpUserRef.current?.value ?? smtpUserInput).trim();
                            const resolvedPass = (smtpPassRef.current?.value ?? smtpPassInput).trim();
                            const resolvedFrom = (smtpFromRef.current?.value ?? smtpFromInput).trim();
                            if (!resolvedHost || !resolvedUser || !resolvedPass) {
                              setSmtpActionFeedback({
                                ok: false,
                                message: 'Enter SMTP Host, Gmail address, and 16-character App Password first.',
                              });
                              return;
                            }
                            if (resolvedHost !== smtpHostInput) setSmtpHostInput(resolvedHost);
                            if (resolvedUser !== smtpUserInput) setSmtpUserInput(resolvedUser);
                            if (resolvedPass !== smtpPassInput) setSmtpPassInput(resolvedPass);
                            if (resolvedFrom !== smtpFromInput) setSmtpFromInput(resolvedFrom);
                            setIsSavingSmtp(true);
                            const res = await saveAdminSmtpSettings({
                              host: resolvedHost,
                              port: resolvedPort,
                              user: resolvedUser,
                              pass: resolvedPass,
                              fromAddress: resolvedFrom,
                            });
                            setIsSavingSmtp(false);
                            if (res.ok) {
                              setSmtpPassInput('');
                              if (smtpPassRef.current) smtpPassRef.current.value = '';
                              setAuthEmailSmtpConfigured(true);
                              const refreshed = await fetchAdminSmtpSettings();
                              if (refreshed.ok) setSmtpStatus(refreshed);
                              setSmtpActionFeedback({
                                ok: true,
                                message: `Verified and connected live SMTP (${res.userMasked || resolvedUser}).`,
                              });
                              showToast('Live Gmail SMTP connected!');
                            } else {
                              setSmtpActionFeedback({
                                ok: false,
                                message: res.error || 'Could not verify SMTP credentials.',
                              });
                            }
                          }}
                          className="min-h-[38px] px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] font-bold text-xs cursor-pointer disabled:opacity-50"
                        >
                          {isSavingSmtp ? 'Verifying...' : 'Verify & Connect SMTP'}
                        </button>

                        <button
                          type="button"
                          disabled={isTestingRealSmtp || !isRealSmtpLive}
                          onClick={async () => {
                            const target = authEmailTestRecipient.trim() || PRIMARY_ADMIN_EMAIL;
                            setIsTestingRealSmtp(true);
                            setSmtpActionFeedback(null);
                            const res = await sendAdminSmtpTest({
                              to: target,
                              templateId: activeAuthEmailTab,
                              language: 'en',
                            });
                            setIsTestingRealSmtp(false);
                            const refreshed = await fetchAdminSmtpSettings();
                            if (refreshed.ok) setSmtpStatus(refreshed);
                            setSmtpActionFeedback({
                              ok: res.ok,
                              message: res.ok
                                ? `Delivered live test (${activeAuthEmailTab}) to ${target}!`
                                : res.error || 'Live SMTP delivery failed.',
                            });
                          }}
                          className="min-h-[38px] px-3.5 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--accent)] font-semibold text-xs text-[var(--text)] cursor-pointer disabled:opacity-45"
                        >
                          {isTestingRealSmtp ? 'Sending...' : 'Send Real Gmail Test'}
                        </button>

                        {smtpStatus?.source === 'saved' && (
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await clearAdminSmtpSettings();
                              if (res.ok) {
                                const refreshed = await fetchAdminSmtpSettings();
                                setSmtpStatus(refreshed);
                                setAuthEmailSmtpConfigured(refreshed.configured);
                                setSmtpActionFeedback({
                                  ok: true,
                                  message: 'Saved SMTP credentials disconnected.',
                                });
                              }
                            }}
                            className="min-h-[38px] px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--danger)]/40 text-xs font-semibold text-[var(--danger)] cursor-pointer"
                          >
                            Disconnect
                          </button>
                        )}
                      </div>
                    </div>

                    {smtpActionFeedback && (
                      <div
                        className={`p-3 rounded-xl border text-xs ${
                          smtpActionFeedback.ok
                            ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300'
                            : 'bg-[var(--danger)]/10 border-[var(--danger)]/35 text-[var(--danger)]'
                        }`}
                      >
                        {smtpActionFeedback.message}
                      </div>
                    )}

                    {smtpStatus?.lastError && !smtpActionFeedback && (
                      <div className="p-3 rounded-xl bg-[var(--danger)]/10 border border-[var(--danger)]/35 text-xs text-[var(--danger)]">
                        Last SMTP error: {smtpStatus.lastError}
                      </div>
                    )}

                    {smtpStatus?.recentDeliveryLogs && smtpStatus.recentDeliveryLogs.length > 0 && (
                      <div className="space-y-1.5 pt-1 border-t border-[var(--border)]">
                        <div className="text-[11px] font-mono text-[var(--text-muted)]">
                          Recent Server Email Deliveries ({smtpStatus.recentDeliveryLogs.length})
                        </div>
                        <div className="space-y-1 max-h-36 overflow-y-auto">
                          {smtpStatus.recentDeliveryLogs.slice(0, 8).map((logItem) => (
                            <div
                              key={logItem.id}
                              className="px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[11px] flex flex-wrap items-center justify-between gap-2"
                            >
                              <span className="font-mono text-[var(--text)]">
                                {logItem.templateId} → {logItem.recipientMasked}
                              </span>
                              <span
                                className={`font-mono ${
                                  logItem.ok ? 'text-emerald-400' : 'text-[var(--danger)]'
                                }`}
                              >
                                {logItem.ok ? `OK (${logItem.mode})` : `FAIL: ${logItem.error || logItem.mode}`}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Quick Automatic Triggers Summary */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                  <div className="p-3 rounded-2xl bg-[var(--surface-2)]/70 border border-[var(--border)] flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-[var(--accent-text)] shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold text-[var(--text)]">6-Digit OTP Verification</div>
                      <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                        Sends automatically on signup (suppresses plain-text link once SMTP is connected).
                      </p>
                    </div>
                  </div>
                  <div className="p-3 rounded-2xl bg-[var(--surface-2)]/70 border border-[var(--border)] flex items-start gap-2.5">
                    <ShieldCheck className="w-4 h-4 text-[var(--accent-text)] shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold text-[var(--text)]">Login Detector Alerts</div>
                      <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                        Emails + alerts listeners whenever an unrecognized device or browser signs in.
                      </p>
                    </div>
                  </div>
                  <div className="p-3 rounded-2xl bg-[var(--surface-2)]/70 border border-[var(--border)] flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-[var(--accent-text)] shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold text-[var(--text)]">In-App Reset &amp; Verify</div>
                      <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                        Custom /auth/action screen handles reset &amp; verify codes natively inside LOWERVIBE.
                      </p>
                    </div>
                  </div>
                  <div className="p-3 rounded-2xl bg-[var(--surface-2)]/70 border border-[var(--border)] flex items-start gap-2.5">
                    <Bell className="w-4 h-4 text-[var(--accent-text)] shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold text-[var(--text)]">72h Comeback Reminders</div>
                      <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                        Auto-invites away listeners back with your latest catalog track every 72h.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Automatic User Comeback Reminder Engine Card */}
                <div className="p-4 rounded-2xl bg-[var(--surface-2)]/60 border border-[var(--border)] flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text)] flex items-center gap-2">
                      <span>Automatic Listener Comeback Reminders</span>
                      <span className="px-2 py-0.5 rounded-md bg-[var(--surface)] border border-[var(--border)] text-[10px] font-mono text-[var(--text-muted)]">
                        72h away · 120h cooldown
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {reminderStatus
                        ? `${reminderStatus.trackedUsers} active listener(s) tracked • ${reminderStatus.optedInCount} opted in • ${reminderStatus.eligibleNow} eligible now • ${reminderStatus.totalSentCount} reminder(s) sent`
                        : 'Tracking authenticated listener activity automatically.'}
                      {reminderStatus?.lastRunAt
                        ? ` • Last check ${new Date(reminderStatus.lastRunAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                        : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="email"
                      value={reminderTestEmail}
                      onChange={(e) => setReminderTestEmail(e.target.value)}
                      placeholder={PRIMARY_ADMIN_EMAIL}
                      aria-label="Comeback reminder test email"
                      className="w-48 px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--text)]"
                    />
                    <button
                      type="button"
                      disabled={isRunningReminders}
                      onClick={async () => {
                        setIsRunningReminders(true);
                        setReminderFeedback(null);
                        const target = reminderTestEmail.trim() || PRIMARY_ADMIN_EMAIL;
                        const res = await runAdminReminderEmails({ testTo: target, language: 'en' });
                        setIsRunningReminders(false);
                        const fresh = await fetchAdminReminderEmailStatus();
                        if (fresh.ok) setReminderStatus(fresh);
                        setReminderFeedback(
                          res.ok
                            ? `Sent sample Comeback Reminder email to ${target}.`
                            : res.error || 'Could not send test reminder email.'
                        );
                      }}
                      className="min-h-[38px] px-3.5 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--accent)] text-xs font-semibold text-[var(--text)] cursor-pointer disabled:opacity-50"
                    >
                      Test Comeback Email
                    </button>
                    <button
                      type="button"
                      disabled={isRunningReminders}
                      onClick={async () => {
                        setIsRunningReminders(true);
                        setReminderFeedback(null);
                        const res = await runAdminReminderEmails({ force: true });
                        setIsRunningReminders(false);
                        const fresh = await fetchAdminReminderEmailStatus();
                        if (fresh.ok) setReminderStatus(fresh);
                        setReminderFeedback(
                          res.ok
                            ? `Batch completed: checked ${res.checked ?? 0}, sent ${res.sent ?? 0}.`
                            : res.error || 'Batch did not run (connect SMTP first).'
                        );
                      }}
                      className="min-h-[38px] px-3.5 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      Run Eligible Batch
                    </button>
                  </div>
                </div>

                {reminderFeedback && (
                  <div className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]">
                    {reminderFeedback}
                  </div>
                )}

                {/* 3-Step Interactive Checklist to Finish Gmail & Firebase Console Setup */}
                <div className="p-4 rounded-2xl bg-[var(--surface-2)]/50 border border-[var(--border)] space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-[var(--text)]">
                      Finish Setting Up Real Gmail Auth Emails (3 Quick Steps)
                    </div>
                    <span className="text-[11px] font-mono text-[var(--text-muted)]">
                      Action URL: {origin}/auth/action
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                    <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-1.5">
                      <div className="font-bold text-[var(--text)] flex items-center justify-between gap-2">
                        <span>1. Connect Gmail SMTP</span>
                        <span className={`text-[10px] font-mono ${isRealSmtpLive ? 'text-emerald-400' : 'text-amber-400'}`}>
                          {isRealSmtpLive ? 'DONE' : 'PENDING'}
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                        In your Google Account Security turn on 2-Step Verification, create a 16-character App Password, then click &ldquo;Connect Gmail Inbox&rdquo; above and verify <span className="font-mono">smtp.gmail.com:465</span>.
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-1.5">
                      <div className="font-bold text-[var(--text)]">2. Configure Free Firebase Console Templates</div>
                      <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                        Open Firebase Console → Authentication → Templates. Paste the clean <span className="font-mono">%LINK%</span> plain text below (free forever, zero server needed), and set Action URL to <span className="font-mono">{origin}/auth/action</span>. Use the HTML buttons only if you connect a custom SMTP relay above.
                      </p>
                      <p className="text-[11px] text-amber-400/95 leading-relaxed">
                        If Firebase shows &ldquo;Email template updates are currently unavailable for this project&rdquo;, that is a Firebase safeguard — your default verification &amp; reset emails still send automatically, and you can tap the Firebase support link in that box to request template editing.
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <button
                          type="button"
                          onClick={async () => {
                            const verifyText = [
                              'Hello %DISPLAY_NAME%,',
                              '',
                              'Welcome to LOWERVIBE! Tap the secure link below to verify your email address and unlock your account:',
                              '',
                              '%LINK%',
                              '',
                              'If you did not create a LOWERVIBE account, you can safely ignore this email.',
                              '',
                              '— LOWERVIBE Music Team',
                              `${origin}`,
                            ].join('\n');
                            let copied = false;
                            try {
                              if (navigator.clipboard && window.isSecureContext) {
                                await navigator.clipboard.writeText(verifyText);
                                copied = true;
                              }
                            } catch {}
                            if (!copied) {
                              try {
                                const ta = document.createElement('textarea');
                                ta.value = verifyText;
                                ta.setAttribute('readonly', '');
                                ta.style.position = 'fixed';
                                ta.style.opacity = '0';
                                document.body.appendChild(ta);
                                ta.select();
                                copied = document.execCommand('copy');
                                ta.remove();
                              } catch {}
                            }
                            showToast(
                              copied
                                ? 'Copied Verify Plain Text (%LINK%) for Firebase Console.'
                                : 'Clipboard blocked — use a secure HTTPS browser to copy.'
                            );
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-[var(--accent-contrast)] text-[10px] font-bold cursor-pointer"
                        >
                          Copy Verify Text (%LINK%)
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const resetText = [
                              'Hello,',
                              '',
                              'We received a request to reset your LOWERVIBE password for %EMAIL%. Tap the secure link below to choose a new password:',
                              '',
                              '%LINK%',
                              '',
                              'If you did not request a password reset, you can safely ignore this message — your password will stay unchanged.',
                              '',
                              '— LOWERVIBE Security Team',
                              `${origin}`,
                            ].join('\n');
                            let copied = false;
                            try {
                              if (navigator.clipboard && window.isSecureContext) {
                                await navigator.clipboard.writeText(resetText);
                                copied = true;
                              }
                            } catch {}
                            if (!copied) {
                              try {
                                const ta = document.createElement('textarea');
                                ta.value = resetText;
                                ta.setAttribute('readonly', '');
                                ta.style.position = 'fixed';
                                ta.style.opacity = '0';
                                document.body.appendChild(ta);
                                ta.select();
                                copied = document.execCommand('copy');
                                ta.remove();
                              } catch {}
                            }
                            showToast(
                              copied
                                ? 'Copied Password Reset Plain Text (%LINK%) for Firebase Console.'
                                : 'Clipboard blocked — use a secure HTTPS browser to copy.'
                            );
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[var(--accent)]/15 border border-[var(--accent)]/40 hover:border-[var(--accent)] text-[10px] font-bold text-[var(--accent-text)] cursor-pointer"
                        >
                          Copy Reset Text (%LINK%)
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const cfg = authEmailTemplates.otp_verification;
                            const htmlOut = renderLowervibeEmail({
                              templateId: 'otp_verification',
                              origin,
                              recipientName: 'Listener',
                              recipientEmail: '%EMAIL%',
                              eyebrow: cfg.eyebrow,
                              subject: 'Verify your LOWERVIBE email',
                              headline: 'Verify your LOWERVIBE email',
                              bodyParagraphs: [
                                'Tap the secure verification button below to confirm your email address and unlock your LOWERVIBE account.',
                              ],
                              ctaLabel: 'Verify My Email',
                              ctaUrl: '/',
                              securityNote:
                                'This verification link expires automatically and works only once. If you did not create a LOWERVIBE account, you can safely ignore this message.',
                              footerNote: cfg.footerNote,
                              accentHex: sanitizeHexColor(cfg.accentHex, '#C6FF4A'),
                              firebasePlaceholderMode: true,
                            });
                            let copied = false;
                            try {
                              if (navigator.clipboard && window.isSecureContext) {
                                await navigator.clipboard.writeText(htmlOut.html);
                                copied = true;
                              }
                            } catch {}
                            if (!copied) {
                              try {
                                const ta = document.createElement('textarea');
                                ta.value = htmlOut.html;
                                ta.setAttribute('readonly', '');
                                ta.style.position = 'fixed';
                                ta.style.opacity = '0';
                                document.body.appendChild(ta);
                                ta.select();
                                copied = document.execCommand('copy');
                                ta.remove();
                              } catch {}
                            }
                            showToast(
                              copied
                                ? 'Copied Email Verification HTML (for SMTP relays).'
                                : 'Clipboard blocked — use a secure HTTPS browser to copy the HTML.'
                            );
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--accent)] text-[10px] font-semibold text-[var(--text)] cursor-pointer"
                        >
                          Copy Verify HTML (SMTP)
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const cfg = authEmailTemplates.password_reset;
                            const htmlOut = renderLowervibeEmail({
                              templateId: 'password_reset',
                              origin,
                              recipientName: 'Listener',
                              recipientEmail: '%EMAIL%',
                              eyebrow: cfg.eyebrow,
                              subject: cfg.subject,
                              headline: cfg.headline,
                              bodyParagraphs: [cfg.introText],
                              ctaLabel: cfg.ctaLabel,
                              ctaUrl: '/',
                              securityNote: cfg.securityNote,
                              footerNote: cfg.footerNote,
                              accentHex: sanitizeHexColor(cfg.accentHex, '#C6FF4A'),
                              firebasePlaceholderMode: true,
                            });
                            let copied = false;
                            try {
                              if (navigator.clipboard && window.isSecureContext) {
                                await navigator.clipboard.writeText(htmlOut.html);
                                copied = true;
                              }
                            } catch {}
                            if (!copied) {
                              try {
                                const ta = document.createElement('textarea');
                                ta.value = htmlOut.html;
                                ta.setAttribute('readonly', '');
                                ta.style.position = 'fixed';
                                ta.style.opacity = '0';
                                document.body.appendChild(ta);
                                ta.select();
                                copied = document.execCommand('copy');
                                ta.remove();
                              } catch {}
                            }
                            showToast(
                              copied
                                ? 'Copied Password Reset HTML (for SMTP relays).'
                                : 'Clipboard blocked — use a secure HTTPS browser to copy the HTML.'
                            );
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--accent)] text-[10px] font-semibold text-[var(--text)] cursor-pointer"
                        >
                          Copy Reset HTML (SMTP)
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const actionUrl = `${origin}/auth/action`;
                            let copied = false;
                            try {
                              if (navigator.clipboard && window.isSecureContext) {
                                await navigator.clipboard.writeText(actionUrl);
                                copied = true;
                              }
                            } catch {}
                            if (!copied) {
                              try {
                                const ta = document.createElement('textarea');
                                ta.value = actionUrl;
                                ta.setAttribute('readonly', '');
                                ta.style.position = 'fixed';
                                ta.style.opacity = '0';
                                document.body.appendChild(ta);
                                ta.select();
                                copied = document.execCommand('copy');
                                ta.remove();
                              } catch {}
                            }
                            showToast(
                              copied
                                ? `Copied Action URL: ${actionUrl}`
                                : `Action URL: ${actionUrl}`
                            );
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--accent)] text-[10px] font-semibold text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
                        >
                          Copy Action URL
                        </button>
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-1.5">
                      <div className="font-bold text-[var(--text)]">3. Configure Gmail &amp; Test Live</div>
                      <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                        Allow <span className="font-mono">{typeof window !== 'undefined' ? window.location.hostname : 'lowervibemusic.web.app'}</span> under Firebase Authentication → Settings → Authorized domains. Both <span className="font-mono">verifyEmail</span>, <span className="font-mono">resetPassword</span>, <span className="font-mono">verifyAndChangeEmail</span> &amp; <span className="font-mono">recoverEmail</span> route cleanly through <span className="font-mono">/auth/action</span>.
                      </p>
                    </div>
                  </div>
                </div>

                {showEmailTemplateCustomizer && (
                  <div className="pt-3 border-t border-[var(--border)] space-y-5 lv-fade-slide-up">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--text-muted)]">
                        Customize wording, accent color, preview live Gmail layout, or export HTML for Firebase Console Templates.
                      </span>
                      <div className="flex items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[var(--text-muted)] cursor-pointer px-2.5 py-1.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)]">
                          <input
                            type="checkbox"
                            checked={authEmailFirebaseMode}
                            onChange={(e) => setAuthEmailFirebaseMode(e.target.checked)}
                            className="accent-[var(--accent)]"
                          />
                          <span>Firebase %LINK% Mode</span>
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setAuthEmailTemplates((prev) => ({
                              ...prev,
                              [activeAuthEmailTab]: {
                                ...DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS[activeAuthEmailTab],
                              },
                            }));
                            showToast('Reset current message to default wording.');
                          }}
                          className="px-3 py-1.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--border-strong)] text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
                        >
                          Reset Default Wording
                        </button>
                      </div>
                    </div>

                    {/* Template Tabs */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                      {authTemplateTabs.map((tab) => {
                        const active = activeAuthEmailTab === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => {
                              setActiveAuthEmailTab(tab.id);
                              setCopiedAuthHtml(false);
                              setCopiedFirebaseHtml(false);
                              setLastSampleEmailResult(null);
                            }}
                            className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                              active
                                ? 'bg-[var(--surface-2)] border-[var(--accent)] text-[var(--text)] shadow-sm'
                                : 'bg-[var(--bg)]/40 border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)] hover:border-[var(--border-strong)]'
                            }`}
                          >
                            <div className="text-xs font-bold flex items-center justify-between gap-2">
                              <span>{tab.label}</span>
                              {active && <span className="w-2 h-2 rounded-full bg-[var(--accent)]" />}
                            </div>
                            <p className="text-[11px] text-[var(--text-muted)] mt-0.5 line-clamp-2">
                              {tab.desc}
                            </p>
                          </button>
                        );
                      })}
                    </div>

                    {/* Editor + Live Preview Grid */}
                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
                      <div className="space-y-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)]">
                          <span className="text-xs font-semibold text-[var(--text)]">Accent Color</span>
                          <div className="flex items-center gap-2">
                            {accentPresets.map((hex) => (
                              <button
                                key={hex}
                                type="button"
                                onClick={() => updateDraftField('accentHex', hex)}
                                aria-label={`Select accent color ${hex}`}
                                className={`w-6 h-6 rounded-lg border cursor-pointer transition ${
                                  draft.accentHex.toUpperCase() === hex
                                    ? 'border-white scale-110 ring-2 ring-[var(--accent)]'
                                    : 'border-white/20'
                                }`}
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                            <input
                              type="text"
                              value={draft.accentHex}
                              onChange={(e) => updateDraftField('accentHex', e.target.value)}
                              maxLength={7}
                              aria-label="Custom accent color"
                              className="w-22 px-2.5 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-xs font-mono text-[var(--text)]"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <label className="text-[11px] font-mono text-[var(--text-muted)] block">
                              Header Label
                            </label>
                            <input
                              type="text"
                              value={draft.eyebrow}
                              onChange={(e) => updateDraftField('eyebrow', e.target.value)}
                              maxLength={60}
                              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[11px] font-mono text-[var(--text-muted)] block">
                              Action Button Label
                            </label>
                            <input
                              type="text"
                              value={draft.ctaLabel}
                              onChange={(e) => updateDraftField('ctaLabel', e.target.value)}
                              maxLength={60}
                              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                            />
                          </div>
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] font-mono text-[var(--text-muted)] block">
                            Email Subject Line
                          </label>
                          <input
                            type="text"
                            value={draft.subject}
                            onChange={(e) => updateDraftField('subject', e.target.value)}
                            maxLength={160}
                            className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] font-mono text-[var(--text-muted)] block">
                            Headline
                          </label>
                          <input
                            type="text"
                            value={draft.headline}
                            onChange={(e) => updateDraftField('headline', e.target.value)}
                            maxLength={160}
                            className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] font-mono text-[var(--text-muted)] block">
                            Main Message
                          </label>
                          <textarea
                            rows={3}
                            value={draft.introText}
                            onChange={(e) => updateDraftField('introText', e.target.value)}
                            maxLength={900}
                            className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] font-mono text-[var(--text-muted)] block">
                            Security Note
                          </label>
                          <textarea
                            rows={2}
                            value={draft.securityNote}
                            onChange={(e) => updateDraftField('securityNote', e.target.value)}
                            maxLength={400}
                            className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] font-mono text-[var(--text-muted)] block">
                            Footer Signature
                          </label>
                          <input
                            type="text"
                            value={draft.footerNote}
                            onChange={(e) => updateDraftField('footerNote', e.target.value)}
                            maxLength={240}
                            className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                          />
                        </div>
                      </div>

                      <div className="space-y-3 flex flex-col">
                        <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[var(--text-muted)] px-1">
                          <span className="truncate">Subject: {renderedAuthEmail.subject}</span>
                          <span className="shrink-0">Gmail Executive Preview</span>
                        </div>

                        <iframe
                          sandbox=""
                          title={`LOWERVIBE ${activeAuthEmailTab} preview`}
                          srcDoc={renderedAuthEmail.html}
                          className="w-full h-[440px] rounded-2xl border border-[var(--border)] bg-[#F2F4F0] flex-1"
                        />

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={isSavingAuthTemplates}
                            onClick={async () => {
                              setIsSavingAuthTemplates(true);
                              const res = await saveAdminAuthEmailTemplates(authEmailTemplates);
                              setIsSavingAuthTemplates(false);
                              if (res.ok && res.templates) {
                                setAuthEmailTemplates(res.templates);
                                showToast('Automatic email design saved.');
                              } else {
                                showToast(res.error || 'Could not save email design.');
                              }
                            }}
                            className="min-h-[42px] px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <Save className="w-3.5 h-3.5" />
                            <span>{isSavingAuthTemplates ? 'Saving...' : 'Save Automatic Design'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={async () => {
                              let copied = false;
                              try {
                                if (navigator.clipboard && window.isSecureContext) {
                                  await navigator.clipboard.writeText(renderedAuthEmail.html);
                                  copied = true;
                                }
                              } catch {}
                              if (!copied) {
                                try {
                                  const ta = document.createElement('textarea');
                                  ta.value = renderedAuthEmail.html;
                                  ta.setAttribute('readonly', '');
                                  ta.style.position = 'fixed';
                                  ta.style.opacity = '0';
                                  document.body.appendChild(ta);
                                  ta.select();
                                  copied = document.execCommand('copy');
                                  ta.remove();
                                } catch {}
                              }
                              if (copied) {
                                setCopiedAuthHtml(true);
                                setTimeout(() => setCopiedAuthHtml(false), 2000);
                                showToast('Copied email HTML.');
                              } else {
                                showToast('Clipboard blocked — copy from an HTTPS browser tab.');
                              }
                            }}
                            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--accent)] text-xs font-semibold text-[var(--text)] inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            {copiedAuthHtml ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                            )}
                            <span>{copiedAuthHtml ? 'Copied' : 'Copy Design'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={async () => {
                              const isVerify = activeAuthEmailTab === 'otp_verification';
                              const firebaseRendered = renderLowervibeEmail({
                                templateId: activeAuthEmailTab,
                                origin,
                                recipientName: 'Listener',
                                recipientEmail: '%EMAIL%',
                                eyebrow: draft.eyebrow,
                                subject: isVerify ? 'Verify your LOWERVIBE email' : draft.subject,
                                headline: isVerify ? 'Verify your LOWERVIBE email' : draft.headline,
                                bodyParagraphs: [
                                  isVerify
                                    ? 'Tap the secure verification button below to confirm your email address and unlock your LOWERVIBE account.'
                                    : draft.introText,
                                ],
                                ctaLabel: isVerify ? 'Verify My Email' : draft.ctaLabel,
                                ctaUrl: '/',
                                securityNote: isVerify
                                  ? 'This verification link expires automatically and works only once. If you did not create a LOWERVIBE account, you can safely ignore this message.'
                                  : draft.securityNote,
                                footerNote: draft.footerNote,
                                accentHex: sanitizeHexColor(draft.accentHex, '#C6FF4A'),
                                firebasePlaceholderMode: true,
                              });
                              let copied = false;
                              try {
                                if (navigator.clipboard && window.isSecureContext) {
                                  await navigator.clipboard.writeText(firebaseRendered.html);
                                  copied = true;
                                }
                              } catch {}
                              if (!copied) {
                                try {
                                  const ta = document.createElement('textarea');
                                  ta.value = firebaseRendered.html;
                                  ta.setAttribute('readonly', '');
                                  ta.style.position = 'fixed';
                                  ta.style.opacity = '0';
                                  document.body.appendChild(ta);
                                  ta.select();
                                  copied = document.execCommand('copy');
                                  ta.remove();
                                } catch {}
                              }
                              if (copied) {
                                setCopiedFirebaseHtml(true);
                                setTimeout(() => setCopiedFirebaseHtml(false), 2500);
                                showToast('Copied clean Firebase Console %LINK% HTML template.');
                              } else {
                                showToast('Clipboard blocked — copy from an HTTPS browser tab.');
                              }
                            }}
                            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--accent)] text-xs font-semibold text-[var(--text)] inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            {copiedFirebaseHtml ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                            )}
                            <span>
                              {copiedFirebaseHtml
                                ? 'Copied %LINK% HTML!'
                                : 'Copy Firebase Console HTML (%LINK%)'}
                            </span>
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[var(--border)]">
                          <input
                            type="email"
                            value={authEmailTestRecipient}
                            onChange={(e) => setAuthEmailTestRecipient(e.target.value)}
                            placeholder={PRIMARY_ADMIN_EMAIL}
                            aria-label="Test email recipient"
                            className="flex-1 min-w-[180px] px-3.5 py-2 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                          />
                          <button
                            type="button"
                            disabled={isSendingTestAuthEmail}
                            onClick={async () => {
                              const targetEmail = authEmailTestRecipient.trim() || PRIMARY_ADMIN_EMAIL;
                              setIsSendingTestAuthEmail(true);
                              setLastSampleEmailResult(null);
                              const res = await sendLowervibeServiceEmail({
                                toEmail: targetEmail,
                                template: {
                                  templateId: activeAuthEmailTab,
                                  recipientName: 'LOWERVIBE Member',
                                  recipientEmail: targetEmail,
                                  eyebrow: draft.eyebrow,
                                  subject: draft.subject,
                                  headline: draft.headline,
                                  bodyParagraphs: [draft.introText],
                                  ctaLabel: draft.ctaLabel,
                                  ctaUrl:
                                    activeAuthEmailTab === 'welcome_listener'
                                      ? '/discover'
                                      : activeAuthEmailTab === 'password_reset'
                                      ? '/forgot-password'
                                      : activeAuthEmailTab === 'login_alert'
                                      ? '/account'
                                      : '/',
                                  securityNote: draft.securityNote,
                                  footerNote: draft.footerNote,
                                  accentHex: sanitizeHexColor(draft.accentHex, '#C6FF4A'),
                                  code: activeAuthEmailTab === 'otp_verification' ? '482910' : undefined,
                                  ...(activeAuthEmailTab === 'login_alert'
                                    ? {
                                        loginDevice: 'Chrome on Android',
                                        loginBrowser: 'Chrome Mobile',
                                        loginLocation: 'Blantyre, Malawi',
                                        loginMethod: 'Email & Password',
                                        loginTime: new Date().toUTCString().replace('GMT', 'UTC'),
                                      }
                                    : {}),
                                },
                              });
                              setIsSendingTestAuthEmail(false);
                              if (res.ok) {
                                setLastSampleEmailResult({
                                  previewUrl: res.previewUrl || null,
                                  mode: res.mode,
                                  to: targetEmail,
                                });
                              }
                              showToast(
                                res.ok
                                  ? `Sample email dispatched to ${targetEmail} (${res.mode === 'smtp' ? 'Gmail/SMTP' : 'Test Sandbox'}).`
                                  : res.error || 'Could not send sample email.'
                              );
                            }}
                            className="min-h-[40px] px-4 py-2 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--accent)] text-xs font-bold text-[var(--text)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <Send className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                            <span>{isSendingTestAuthEmail ? 'Sending...' : 'Send Sample'}</span>
                          </button>
                        </div>

                        {lastSampleEmailResult && (
                          <div className="p-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="text-[var(--text-muted)]">
                              Dispatched to <strong className="text-[var(--text)]">{lastSampleEmailResult.to}</strong>{' '}
                              ({lastSampleEmailResult.mode === 'smtp' ? 'Live Gmail / SMTP' : 'Test Sandbox — connect SMTP for real Gmail'})
                            </span>
                            {lastSampleEmailResult.previewUrl && (
                              <a
                                href={lastSampleEmailResult.previewUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[var(--accent-text)] font-bold hover:underline"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>Open Sandbox Email Preview</span>
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* System Health & Error Monitor */}
          <div className="p-6 rounded-3xl bg-[var(--surface)] border border-[var(--border)] space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold font-heading text-[var(--text)]">
                  System Health &amp; Error Monitor
                </h3>
                <p className="text-xs text-[var(--text-muted)]">
                  Live Firestore catalog status, active platform banners, and client error diagnostics.
                </p>
              </div>
              {runtimeErrors.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    localStorage.removeItem('lowervibe_runtime_errors_v1');
                    setRuntimeErrors([]);
                    showToast('Error log cleared.');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
                >
                  Clear log
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)]">
                <div className="text-[10px] font-mono uppercase text-[var(--text-muted)]">Catalog Sync</div>
                <div className={`text-sm font-bold mt-1 ${catalogError ? 'text-[var(--danger)]' : 'text-[var(--accent-text)]'}`}>
                  {catalogError ? 'Error' : isCatalogLoaded ? 'Connected' : 'Loading...'}
                </div>
              </div>
              <div className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)]">
                <div className="text-[10px] font-mono uppercase text-[var(--text-muted)]">Active Banners</div>
                <div className="text-sm font-bold text-[var(--text)] mt-1">
                  {banners.filter((b) => b.active).length} active
                </div>
              </div>
              <div className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)]">
                <div className="text-[10px] font-mono uppercase text-[var(--text-muted)]">Recorded Errors</div>
                <div className={`text-sm font-bold mt-1 ${runtimeErrors.length > 0 ? 'text-[var(--danger)]' : 'text-[var(--text)]'}`}>
                  {runtimeErrors.length}
                </div>
              </div>
            </div>

            {runtimeErrors.length > 0 && (
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {runtimeErrors.slice(0, 6).map((errItem, idx) => {
                  const rawTs = errItem.time || errItem.at;
                  const parsedDate = rawTs ? new Date(rawTs) : null;
                  const timeLabel =
                    parsedDate && !Number.isNaN(parsedDate.getTime())
                      ? parsedDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                      : '--:--';
                  return (
                    <div key={errItem.id || `${rawTs || 'err'}-${idx}`} className="p-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-[11px] flex items-start justify-between gap-2">
                      <span className="text-[var(--text)] break-all">{errItem.message}</span>
                      <span className="font-mono text-[10px] text-[var(--text-muted)] shrink-0">
                        {timeLabel}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: USERS (Live Firestore Sync) */}
      {activeTab === 'users' && (
        <div className="space-y-4">
          {/* Live Firestore Sync Header */}
          <div className="p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-xs font-bold text-[var(--text)] flex items-center gap-2">
                <span>Live Firestore User Directory</span>
                <span className="font-mono text-[11px] text-[var(--accent-text)]">
                  {totalFirestoreUsersCount !== null
                    ? `${totalFirestoreUsersCount} total in Firestore`
                    : `${dbUsers.length} loaded`}
                </span>
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">
                {usersSyncState === 'live'
                  ? `Synced live with Firestore${
                      lastUsersSyncedAt
                        ? ` · updated ${new Date(lastUsersSyncedAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}`
                        : ''
                    }`
                  : usersSyncState === 'syncing'
                  ? 'Connecting to live Firestore users...'
                  : 'Sign in with verified Google Admin account to sync all user documents.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                resetFirestoreQuotaCooldown();
                setUsersReloadTick((n) => n + 1);
                showToast('Syncing live user directory from Firestore...');
              }}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--accent)] text-xs font-semibold text-[var(--text)] inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${usersSyncState === 'syncing' ? 'animate-spin' : ''}`} />
              <span>Sync Live Data</span>
            </button>
          </div>

          {usersSyncError && (
            <div className="p-3.5 rounded-2xl bg-[var(--danger)]/10 border border-[var(--danger)]/40 text-xs text-[var(--danger)] flex items-center justify-between gap-2">
              <span>{usersSyncError}</span>
              <button
                type="button"
                onClick={() => {
                  resetFirestoreQuotaCooldown();
                  setUsersReloadTick((n) => n + 1);
                }}
                className="px-3 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] font-bold cursor-pointer shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-3" />
              <input
                type="text"
                placeholder="Search by name, email, handle, phone, or country..."
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2.5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <select
              value={selectedUserFilter}
              onChange={(e) => setSelectedUserFilter(e.target.value as any)}
              className="px-4 py-2.5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
            >
              <option value="all">All Roles ({dbUsers.length})</option>
              <option value="listener">Listeners ({dbUsers.filter((u) => u.role === 'listener').length})</option>
              <option value="artist">Artists ({dbUsers.filter((u) => u.role === 'artist').length})</option>
              <option value="admin">Admins ({dbUsers.filter((u) => u.role === 'admin').length})</option>
            </select>
          </div>

          <div className="rounded-3xl bg-[var(--surface)] border border-[var(--border)] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--surface-2)] text-[var(--text-muted)] font-mono text-[10px] uppercase border-b border-[var(--border)]">
                  <tr>
                    <th className="p-3.5 pl-4">User</th>
                    <th className="p-3.5">Role &amp; Status</th>
                    <th className="p-3.5">Contact &amp; Location</th>
                    <th className="p-3.5">Library Activity</th>
                    <th className="p-3.5 text-right pr-4">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-8 text-center text-xs text-[var(--text-muted)]">
                        {usersSyncState === 'syncing'
                          ? 'Loading live user accounts from Firestore...'
                          : 'No matching users found in Firestore.'}
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((user) => {
                      const joinedLabel = user.createdAt
                        ? new Date(user.createdAt).toLocaleDateString()
                        : user.updatedAt
                        ? new Date(user.updatedAt).toLocaleDateString()
                        : '—';
                      return (
                        <tr
                          key={user.id}
                          onClick={() => setSelectedInspectUser(user)}
                          className="hover:bg-[var(--surface-2)] transition cursor-pointer"
                        >
                          <td className="p-3.5 pl-4">
                            <div className="flex items-center gap-3">
                              <img
                                src={user.avatar || DEFAULT_AVATAR_SVG}
                                alt={user.name || 'User'}
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                  (e.currentTarget as HTMLImageElement).src = DEFAULT_AVATAR_SVG;
                                }}
                                className="w-9 h-9 rounded-xl object-cover shrink-0 border border-[var(--border)]"
                              />
                              <div className="min-w-0">
                                <div className="font-bold text-[var(--text)] truncate max-w-[180px]">
                                  {user.name || 'Unnamed User'}
                                </div>
                                <div className="text-[11px] text-[var(--text-muted)] truncate">
                                  @{user.username || 'listener'} · Joined {joinedLabel}
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="p-3.5">
                            <div className="space-y-0.5">
                              <div className="text-xs font-mono font-semibold text-[var(--text)] capitalize">
                                {user.role || 'listener'}
                              </div>
                              <div
                                className={`text-[10.5px] font-mono ${
                                  user.isDeactivated
                                    ? 'text-[var(--danger)]'
                                    : user.emailVerified || user.phoneVerified
                                    ? 'text-[var(--accent-text)]'
                                    : 'text-[var(--text-muted)]'
                                }`}
                              >
                                {user.isDeactivated
                                  ? 'Deactivated'
                                  : user.emailVerified
                                  ? 'Email verified'
                                  : user.phoneVerified
                                  ? 'Phone verified'
                                  : 'Unverified'}
                              </div>
                            </div>
                          </td>

                          <td className="p-3.5 text-[var(--text-muted)] font-mono text-[11px]">
                            <div className="truncate max-w-[210px] text-[var(--text)]">
                              {user.email || user.phoneNumber || '—'}
                            </div>
                            <div className="text-[10.5px] text-[var(--text-muted)] truncate">
                              {[user.city, user.country].filter(Boolean).join(', ') || 'Location not set'}
                            </div>
                          </td>

                          <td className="p-3.5 font-mono text-[11px] text-[var(--text-muted)]">
                            <div>{user.likedTrackIds?.length || 0} likes · {user.followingArtistIds?.length || 0} following</div>
                            <div className="text-[10.5px]">
                              {user.playlists?.length || 0} playlists
                              {user.applicationStatus && user.applicationStatus !== 'none'
                                ? ` · Artist app: ${user.applicationStatus}`
                                : ''}
                            </div>
                          </td>

                          <td className="p-3.5 text-right pr-4" onClick={(e) => e.stopPropagation()}>
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setSelectedInspectUser(user)}
                                className="px-2.5 py-1.5 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-[11px] font-semibold text-[var(--text)] hover:border-[var(--accent)] inline-flex items-center gap-1 cursor-pointer"
                                title="Inspect real Firestore account details"
                              >
                                <Eye className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                                <span>Inspect</span>
                              </button>

                              {user.email !== PRIMARY_ADMIN_EMAIL && (
                                user.isDeactivated ? (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      try {
                                        await updateDoc(doc(db, 'users', user.id), {
                                          isDeactivated: false,
                                          updatedAt: new Date().toISOString(),
                                        });
                                        showToast(`${user.name || 'User'} reactivated.`);
                                      } catch (err) {
                                        showToast(formatFirebaseError(err));
                                      }
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg bg-[var(--accent)]/15 text-[var(--accent-text)] text-[10px] font-bold cursor-pointer"
                                  >
                                    Reactivate
                                  </button>
                                ) : confirmDeactivateUserId === user.id ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        try {
                                          await updateDoc(doc(db, 'users', user.id), {
                                            isDeactivated: true,
                                            updatedAt: new Date().toISOString(),
                                          });
                                          setConfirmDeactivateUserId(null);
                                          showToast(`${user.name || 'User'} deactivated.`);
                                        } catch (err) {
                                          showToast(formatFirebaseError(err));
                                        }
                                      }}
                                      className="px-2.5 py-1.5 rounded-lg bg-[var(--danger)] text-white text-[10px] font-bold cursor-pointer"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeactivateUserId(null)}
                                      className="px-2 py-1.5 rounded-lg bg-[var(--surface-2)] text-[var(--text-muted)] text-[10px] cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeactivateUserId(user.id)}
                                    className="p-2 rounded-lg bg-[var(--surface-2)] text-[var(--text-muted)] hover:text-[var(--danger)] transition cursor-pointer"
                                    title="Deactivate user"
                                  >
                                    <Ban className="w-3.5 h-3.5" />
                                  </button>
                                )
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            {hasMoreUsers && (
              <div className="p-3 border-t border-[var(--border)] flex justify-center">
                <button
                  type="button"
                  disabled={isLoadingMoreUsers}
                  onClick={handleLoadMoreUsers}
                  className="px-4 py-2 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--accent)] text-xs font-bold text-[var(--text)] cursor-pointer disabled:opacity-50"
                >
                  {isLoadingMoreUsers ? 'Loading more...' : 'Load More Users from Firestore'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: ARTIST APPLICATIONS */}
      {activeTab === 'applications' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold font-heading text-[var(--text)]">Artist Applications</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Review live artist applications synced from Firestore and approve or guide creators.
              </p>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {(['all', 'pending', 'approved', 'rejected'] as const).map((statusKey) => (
                <button
                  key={statusKey}
                  type="button"
                  onClick={() => setAppStatusFilter(statusKey)}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-bold capitalize border cursor-pointer transition ${
                    appStatusFilter === statusKey
                      ? 'bg-[var(--accent)] text-[var(--accent-contrast)] border-[var(--accent)]'
                      : 'bg-[var(--surface)] border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]'
                  }`}
                >
                  {statusKey} (
                  {statusKey === 'all'
                    ? applications.length
                    : applications.filter((a) => a.status === statusKey).length}
                  )
                </button>
              ))}
            </div>
          </div>

          {filteredApplications.length === 0 ? (
            <div className="p-10 rounded-3xl bg-[var(--surface)] border border-[var(--border)] text-center space-y-2">
              <FileCheck className="w-8 h-8 text-[var(--accent-text)] mx-auto" />
              <h3 className="text-sm font-bold text-[var(--text)]">
                {appStatusFilter === 'all' ? 'No Applications Yet' : `No ${appStatusFilter} applications`}
              </h3>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredApplications.map((app) => {
                const safeDemo = getSafeExternalUrl(app.demoUrl || app.sampleTrackUrl);
                const locationText = [app.city, app.country].filter(Boolean).join(', ');
                return (
                <div key={app.id} className="p-5 sm:p-6 rounded-3xl bg-[var(--surface)] border border-[var(--border)] space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <img
                        src={app.avatarUrl || DEFAULT_AVATAR_SVG}
                        alt={app.stageName}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).src = DEFAULT_AVATAR_SVG;
                        }}
                        className="w-12 h-12 rounded-2xl object-cover border border-[var(--border)] shrink-0"
                      />
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-base font-bold text-[var(--text)]">{app.stageName}</span>
                          <span
                            className={`text-[11px] font-mono capitalize ${
                              app.status === 'approved'
                                ? 'text-[var(--accent-text)]'
                                : app.status === 'rejected'
                                ? 'text-[var(--danger)]'
                                : 'text-[var(--violet)]'
                            }`}
                          >
                            · {app.status}
                          </span>
                          <span className="text-[11px] font-mono text-[var(--text-muted)]">
                            · {locationText || app.country} · {app.primaryGenre}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--text-muted)]">
                          Legal name: <span className="text-[var(--text)] font-medium">{app.legalName || app.stageName}</span> · Email:{' '}
                          <span className="text-[var(--text)] font-medium">{app.userEmail || '—'}</span>
                        </p>
                      </div>
                    </div>

                    <div className="text-right text-[10px] font-mono text-[var(--text-muted)] space-y-0.5">
                      <div>Submitted {new Date(app.submittedAt).toLocaleString()}</div>
                      {app.rightsConfirmed && (
                        <div className="text-[var(--accent-text)]">Original rights confirmed</div>
                      )}
                    </div>
                  </div>

                  {app.bio && (
                    <div className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)] leading-relaxed">
                      "{app.bio}"
                    </div>
                  )}

                  {safeDemo && (
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-[var(--text-muted)]">Demo / Social:</span>
                      <a
                        href={safeDemo}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[var(--accent-text)] hover:underline inline-flex items-center gap-1 truncate max-w-md"
                      >
                        <span className="truncate">{safeDemo}</span>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      </a>
                    </div>
                  )}

                  {app.status === 'pending' && (
                    <div className="space-y-3 pt-1">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <button
                          type="button"
                          onClick={async () => {
                            await approveArtistApplication(app.id);
                            if (app.userEmail) {
                              void sendLowervibeServiceEmail({
                                toEmail: app.userEmail,
                                template: {
                                  templateId: 'artist_status',
                                  recipientName: app.stageName,
                                  recipientEmail: app.userEmail,
                                  artistName: app.stageName,
                                  status: 'approved',
                                  ctaUrl: '/artistcreator',
                                },
                              });
                            }
                            showToast(`Approved ${app.stageName} as Artist.`);
                          }}
                          className="px-5 py-2.5 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold cursor-pointer flex items-center gap-1.5"
                        >
                          <Check className="w-4 h-4 stroke-[3]" />
                          <span>Approve Artist</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            if (rejectingAppId === app.id) {
                              setRejectingAppId(null);
                              setRejectFeedback('');
                            } else {
                              setRejectingAppId(app.id);
                              setRejectFeedback('');
                            }
                          }}
                          className="px-4 py-2.5 rounded-full bg-[var(--surface-2)] text-[var(--danger)] text-xs font-bold cursor-pointer border border-[var(--border)]"
                        >
                          {rejectingAppId === app.id ? 'Cancel' : 'Decline'}
                        </button>
                      </div>

                      {rejectingAppId === app.id && (
                        <div className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--danger)]/40 space-y-2.5">
                          <label className="text-[11px] font-mono font-bold text-[var(--danger)] block">
                            Reason (sent automatically to applicant):
                          </label>
                          <input
                            type="text"
                            value={rejectFeedback}
                            onChange={(e) => setRejectFeedback(e.target.value)}
                            placeholder="Share clear next steps for the artist..."
                            className="w-full px-3.5 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={async () => {
                                const feedbackReason =
                                  rejectFeedback.trim() || 'Does not meet current upload requirements.';
                                await rejectArtistApplication(app.id, feedbackReason);
                                if (app.userEmail) {
                                  void sendLowervibeServiceEmail({
                                    toEmail: app.userEmail,
                                    template: {
                                      templateId: 'artist_status',
                                      recipientName: app.stageName,
                                      recipientEmail: app.userEmail,
                                      artistName: app.stageName,
                                      status: 'rejected',
                                      reason: feedbackReason,
                                      ctaUrl: '/artistcreator',
                                    },
                                  });
                                }
                                setRejectingAppId(null);
                                setRejectFeedback('');
                                showToast(`Decline notice sent to ${app.stageName}.`);
                              }}
                              className="px-4 py-1.5 rounded-xl bg-[var(--danger)] text-white text-xs font-bold cursor-pointer"
                            >
                              Confirm Decline
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )})}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: SONGS CATALOG */}
      {activeTab === 'catalog' && (
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row gap-3 md:items-center justify-between">
            <div className="flex flex-1 flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-3" />
                <input
                  type="text"
                  placeholder="Search songs or artists..."
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  className="w-full pl-9 pr-4 py-2.5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <select
                value={selectedGenreFilter}
                onChange={(e) => setSelectedGenreFilter(e.target.value)}
                className="px-4 py-2.5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
              >
                <option value="all">All Genres</option>
                {dynamicCatalogGenres.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setAdminUploadMode('single');
                  setIsUploadModalOpen(true);
                }}
                className="px-4 py-2.5 rounded-2xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Song</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAdminUploadMode('album');
                  setIsUploadModalOpen(true);
                }}
                className="px-4 py-2.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border-strong)] hover:border-[var(--accent)] text-[var(--text)] text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Disc3 className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                <span>Upload Album / EP</span>
              </button>

              {confirmPurgeCatalog ? (
                <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-[var(--danger)]/15 border border-[var(--danger)]/40">
                  <button
                    type="button"
                    onClick={handleClearCatalog}
                    disabled={isClearingCatalog}
                    className="px-3 py-1.5 rounded-xl bg-[var(--danger)] text-white text-xs font-bold cursor-pointer"
                  >
                    {isClearingCatalog ? 'Clearing...' : 'Confirm Clear All'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmPurgeCatalog(false)}
                    className="px-2.5 py-1.5 text-xs text-[var(--text)] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmPurgeCatalog(true)}
                  className="px-4 py-2.5 rounded-2xl bg-[var(--surface)] hover:text-[var(--danger)] text-[var(--text-muted)] border border-[var(--border)] text-xs font-mono transition flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear Catalog</span>
                </button>
              )}
            </div>
          </div>

          {albums.length > 0 && (
            <div className="p-4 sm:p-5 rounded-3xl bg-[var(--surface)] border border-[var(--border)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[var(--text)] flex items-center gap-2">
                  <Disc3 className="w-4 h-4 text-[var(--accent-text)]" />
                  <span>Uploaded Albums & EPs ({albums.length})</span>
                </h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {albums.map((album) => {
                  const albumTracks = tracks
                    .filter((tr) => tr.albumId === album.id || album.trackIds.includes(tr.id))
                    .sort((a, b) => (a.trackNumber || 999) - (b.trackNumber || 999));
                  return (
                    <div
                      key={album.id}
                      className="p-3 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] space-y-2.5"
                    >
                      <div className="flex items-center gap-3">
                        <img
                          src={album.coverArt || LOWERVIBE_ICON_ARTWORK}
                          alt={album.title}
                          referrerPolicy="no-referrer"
                          className="w-14 h-14 rounded-xl object-cover shrink-0 border border-[var(--border)]"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="text-xs font-bold text-[var(--text)] truncate">{album.title}</div>
                          <div className="text-[11px] text-[var(--text-muted)] truncate">
                            {album.artistName} · {album.albumType.toUpperCase()} · {album.genre || 'Afro-Fusion'} · {formatTotalDuration(sumTracksDurationSeconds(albumTracks))}
                          </div>
                          <div className="flex items-center gap-1.5 pt-0.5 flex-wrap">
                            {albumTracks.length > 0 && (
                              <button
                                type="button"
                                onClick={() => playTrackList(albumTracks, 0)}
                                className="px-2 py-1 rounded-lg bg-[var(--accent)]/15 text-[var(--accent-text)] text-[10px] font-bold cursor-pointer"
                              >
                                Play
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                if (editingGenreAlbumId === album.id) {
                                  setEditingGenreAlbumId(null);
                                } else {
                                  setEditingGenreAlbumId(album.id);
                                  setAlbumGenreDraft(album.genre || 'Afro-Fusion');
                                  setSyncAlbumTrackGenres(true);
                                }
                              }}
                              className={`px-2 py-1 rounded-lg border text-[10px] font-semibold cursor-pointer inline-flex items-center gap-1 ${
                                editingGenreAlbumId === album.id
                                  ? 'bg-[var(--accent)]/15 border-[var(--accent)] text-[var(--accent-text)]'
                                  : 'bg-[var(--surface)] border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)]'
                              }`}
                              title="Change and update album genre"
                            >
                              <Edit3 className="w-2.5 h-2.5" />
                              <span>Edit Genre</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => navigate(`/albums/${album.id}`)}
                              className="px-2 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] text-[10px] font-semibold cursor-pointer inline-flex items-center gap-1"
                              title="Open SEO Album Page"
                            >
                              <ExternalLink className="w-2.5 h-2.5" />
                              <span>Album Page</span>
                            </button>
                            {confirmDeleteAlbumId === album.id ? (
                              <>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const res = await deleteAlbum(album.id);
                                    setConfirmDeleteAlbumId(null);
                                    showToast(res.success ? `Deleted album "${album.title}"` : res.error || 'Delete failed');
                                  }}
                                  className="px-2 py-1 rounded-lg bg-[var(--danger)] text-white text-[10px] font-bold cursor-pointer"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteAlbumId(null)}
                                  className="px-2 py-1 text-[10px] text-[var(--text-muted)] cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteAlbumId(album.id)}
                                className="p-1 rounded-lg bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                                title="Delete album"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      {editingGenreAlbumId === album.id && (
                        <div className="pt-2.5 border-t border-[var(--border)] space-y-2.5">
                          <div className="space-y-1">
                            <label className="text-[10px] font-mono uppercase text-[var(--text-muted)] block">
                              New Album Genre
                            </label>
                            <GenreSelectOrCustom
                              value={albumGenreDraft}
                              onChange={setAlbumGenreDraft}
                              onCustomGenreCreated={(name) => upsertGenre(name, { region: album.region }).catch(() => {})}
                            />
                          </div>
                          {albumTracks.length > 0 && (
                            <label className="flex items-center gap-2 text-[11px] text-[var(--text-muted)] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={syncAlbumTrackGenres}
                                onChange={(e) => setSyncAlbumTrackGenres(e.target.checked)}
                                className="accent-[var(--accent)]"
                              />
                              <span>Also update genre across this entire release ({formatTotalDuration(sumTracksDurationSeconds(albumTracks))})</span>
                            </label>
                          )}
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              disabled={isUpdatingAlbumGenre}
                              onClick={() => setEditingGenreAlbumId(null)}
                              className="px-3 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[11px] font-semibold text-[var(--text-muted)] cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={isUpdatingAlbumGenre || !albumGenreDraft.trim()}
                              onClick={async () => {
                                const cleanGenre = normalizeGenreCategory(albumGenreDraft.trim());
                                if (!cleanGenre) {
                                  showToast('Select or enter a valid genre.');
                                  return;
                                }
                                setIsUpdatingAlbumGenre(true);
                                try {
                                  await upsertGenre(cleanGenre, { region: album.region || 'Global' }).catch(() => {});
                                  await updateAlbum(album.id, { genre: cleanGenre });
                                  if (syncAlbumTrackGenres && albumTracks.length > 0) {
                                    for (const tr of albumTracks) {
                                      const nextTags = Array.from(
                                        new Set(
                                          [cleanGenre, ...(tr.mood ? [tr.mood] : []), tr.albumTitle || ''].filter(Boolean)
                                        )
                                      );
                                      await updateTrack(tr.id, {
                                        genre: cleanGenre,
                                        vibeTags: nextTags,
                                      });
                                    }
                                  }
                                  setEditingGenreAlbumId(null);
                                  showToast(`Updated genre for "${album.title}" to ${cleanGenre}.`);
                                } catch (err: any) {
                                  showToast(err?.message || 'Could not update album genre.');
                                } finally {
                                  setIsUpdatingAlbumGenre(false);
                                }
                              }}
                              className="px-3 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-contrast)] text-[11px] font-bold cursor-pointer disabled:opacity-50"
                            >
                              {isUpdatingAlbumGenre ? 'Updating...' : 'Update Genre'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tracks.length === 0 ? (
            <div className="p-10 text-center rounded-3xl bg-[var(--surface)] border border-[var(--border)] space-y-4">
              <Music className="w-8 h-8 text-[var(--accent-text)] mx-auto" />
              <div className="space-y-1">
                <h3 className="text-lg font-bold font-heading text-[var(--text)]">No songs uploaded yet</h3>
                <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
                  Upload a song to test streaming and downloads.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsUploadModalOpen(true)}
                className="px-6 py-3 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                <span>Upload Song</span>
              </button>
            </div>
          ) : (
            <div className="rounded-3xl bg-[var(--surface)] border border-[var(--border)] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[var(--surface-2)] text-[var(--text-muted)] font-mono text-[10px] uppercase border-b border-[var(--border)]">
                    <tr>
                      <th className="p-3.5 pl-4">Song</th>
                      <th className="p-3.5">Genre</th>
                      <th className="p-3.5">Duration</th>
                      <th className="p-3.5">Plays</th>
                      <th className="p-3.5">Status</th>
                      <th className="p-3.5 text-right pr-4">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {filteredCatalog.map((track) => (
                      <tr key={track.id} className="hover:bg-[var(--surface-2)] transition">
                        <td className="p-3.5 pl-4">
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => playTrack(track)}
                              className="w-10 h-10 rounded-xl overflow-hidden relative group/cover shrink-0 cursor-pointer border border-[var(--border)]"
                              title="Play"
                            >
                              <img
                                src={track.coverArt || DEFAULT_ARTWORK_SVG}
                                alt={track.title}
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                  (e.currentTarget as HTMLImageElement).src = DEFAULT_ARTWORK_SVG;
                                }}
                                className="w-full h-full object-cover"
                              />
                            </button>
                            <div className="min-w-0 max-w-[200px]">
                              <div className="font-bold text-[var(--text)] truncate">{track.title}</div>
                              <div className="text-[11px] text-[var(--text-muted)] truncate">{track.artistName}</div>
                            </div>
                          </div>
                        </td>

                        <td className="p-3.5 text-[var(--text-muted)] font-mono">
                          <button
                            type="button"
                            onClick={() => {
                              if (editingGenreTrackId === track.id) {
                                setEditingGenreTrackId(null);
                              } else {
                                setEditingGenreTrackId(track.id);
                                setTrackGenreDraft(track.genre || 'Afro-Fusion');
                              }
                            }}
                            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg hover:bg-[var(--surface-2)] text-[var(--text)] transition cursor-pointer"
                            title="Click to change genre"
                          >
                            <span>{track.genre}</span>
                            <Edit3 className="w-3 h-3 text-[var(--accent-text)]" />
                          </button>
                        </td>
                        <td className="p-3.5 text-[var(--text-muted)] font-mono">{formatTime(track.durationSeconds)}</td>
                        <td className="p-3.5 font-mono text-[var(--text)] font-bold">{track.plays || 0}</td>
                        <td className="p-3.5">
                          <div className="flex flex-col gap-1">
                            <span
                              className={`text-[11px] font-mono font-semibold uppercase tracking-wider w-fit ${
                                track.isDeranked
                                  ? 'text-[var(--danger)]'
                                  : track.isDraft
                                    ? 'text-[var(--text-muted)]'
                                    : 'text-[var(--accent-text)]'
                              }`}
                            >
                              {track.isDeranked ? 'Hidden' : track.isDraft ? 'Draft' : track.moderationStatus || 'published'}
                            </span>
                            {track.moderationFeedback && (
                              <span className="text-[10px] text-[var(--text-muted)] truncate max-w-[140px]" title={track.moderationFeedback}>
                                {track.moderationFeedback}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="p-3.5 text-right pr-4">
                          <div className="flex items-center justify-end gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => playTrack(track)}
                              className="px-2.5 py-1 rounded-lg bg-[var(--accent)]/15 text-[var(--accent-text)] text-[10px] font-mono font-bold cursor-pointer"
                            >
                              Play
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (editingGenreTrackId === track.id) {
                                  setEditingGenreTrackId(null);
                                } else {
                                  setEditingGenreTrackId(track.id);
                                  setTrackGenreDraft(track.genre || 'Afro-Fusion');
                                }
                              }}
                              className={`px-2.5 py-1 rounded-lg border text-[10px] font-mono cursor-pointer ${
                                editingGenreTrackId === track.id
                                  ? 'bg-[var(--accent)]/15 border-[var(--accent)] text-[var(--accent-text)] font-bold'
                                  : 'bg-[var(--surface-2)] border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)]'
                              }`}
                            >
                              Genre
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleDerankTrack(track.id)}
                              className="px-2.5 py-1 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-[10px] font-mono text-[var(--text)] cursor-pointer"
                            >
                              {track.isDeranked ? 'Restore' : 'Hide'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setModeratingTrackId(moderatingTrackId === track.id ? null : track.id);
                                const rawMod = track.moderationStatus;
                                setModerationStatusDraft(
                                  rawMod === 'in_review' || rawMod === 'rejected' || rawMod === 'draft'
                                    ? rawMod
                                    : 'published'
                                );
                                setModerationFeedbackDraft(track.moderationFeedback || '');
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-[10px] font-mono text-[var(--violet)] cursor-pointer"
                            >
                              Status
                            </button>
                            {confirmDeleteTrackId === track.id ? (
                              <>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const res = await deleteTrack(track.id);
                                    if (!res.success) {
                                      showToast(res.error || 'Could not delete track');
                                      return;
                                    }
                                    setConfirmDeleteTrackId(null);
                                    showToast(`Deleted "${track.title}"`);
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-[var(--danger)] text-white text-[10px] font-bold cursor-pointer"
                                >
                                  Confirm Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteTrackId(null)}
                                  className="px-2 py-1 text-[10px] text-[var(--text-muted)] cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteTrackId(track.id)}
                                className="p-1.5 rounded-lg bg-[var(--surface-2)] text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                                title="Delete"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          {editingGenreTrackId === track.id && (
                            <div className="mt-2 p-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--accent)]/40 space-y-2 text-left">
                              <div className="text-[10px] font-mono uppercase text-[var(--text-muted)]">
                                Update Genre for &ldquo;{track.title}&rdquo;
                              </div>
                              <GenreSelectOrCustom
                                value={trackGenreDraft}
                                onChange={setTrackGenreDraft}
                                onCustomGenreCreated={(name) => upsertGenre(name, { region: track.region }).catch(() => {})}
                              />
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  disabled={isUpdatingTrackGenre}
                                  onClick={() => setEditingGenreTrackId(null)}
                                  className="px-2.5 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[11px] text-[var(--text-muted)] cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={isUpdatingTrackGenre || !trackGenreDraft.trim()}
                                  onClick={async () => {
                                    const cleanGenre = normalizeGenreCategory(trackGenreDraft.trim());
                                    if (!cleanGenre) {
                                      showToast('Select or enter a valid genre.');
                                      return;
                                    }
                                    setIsUpdatingTrackGenre(true);
                                    try {
                                      await upsertGenre(cleanGenre, { region: track.region || 'Global' }).catch(() => {});
                                      const nextTags = Array.from(
                                        new Set(
                                          [
                                            cleanGenre,
                                            ...(track.mood ? [track.mood] : []),
                                            track.region || '',
                                            track.albumTitle || '',
                                          ].filter(Boolean)
                                        )
                                      );
                                      await updateTrack(track.id, {
                                        genre: cleanGenre,
                                        vibeTags: nextTags,
                                      });
                                      setEditingGenreTrackId(null);
                                      showToast(`Updated genre for "${track.title}" to ${cleanGenre}.`);
                                    } catch (err: any) {
                                      showToast(err?.message || 'Could not update song genre.');
                                    } finally {
                                      setIsUpdatingTrackGenre(false);
                                    }
                                  }}
                                  className="px-3 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-contrast)] text-[11px] font-bold cursor-pointer disabled:opacity-50"
                                >
                                  {isUpdatingTrackGenre ? 'Updating...' : 'Update Genre'}
                                </button>
                              </div>
                            </div>
                          )}
                          {moderatingTrackId === track.id && (
                            <div className="mt-2 p-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] flex flex-col sm:flex-row items-stretch sm:items-center gap-2 text-left">
                              <select
                                value={moderationStatusDraft}
                                onChange={(e) => setModerationStatusDraft(e.target.value as any)}
                                className="px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[11px] text-[var(--text)]"
                              >
                                <option value="published">Published / Approved</option>
                                <option value="in_review">In Review</option>
                                <option value="rejected">Needs Attention / Rejected</option>
                                <option value="draft">Draft</option>
                              </select>
                              <input
                                type="text"
                                value={moderationFeedbackDraft}
                                onChange={(e) => setModerationFeedbackDraft(e.target.value)}
                                placeholder="Respectful feedback for the artist..."
                                className="flex-1 px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[11px] text-[var(--text)]"
                              />
                              <button
                                type="button"
                                onClick={async () => {
                                  await setTrackModerationStatus(track.id, moderationStatusDraft, moderationFeedbackDraft.trim() || undefined);
                                  setModeratingTrackId(null);
                                  showToast(`Updated moderation for "${track.title}"`);
                                }}
                                className="px-3 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-contrast)] text-[11px] font-bold cursor-pointer"
                              >
                                Save
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4B: PLATFORM BANNERS & AUTOMATED SYSTEM VERIFICATION */}
      {activeTab === 'banners' && (
        <div className="space-y-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!bannerTitle.trim() || !bannerMessage.trim()) {
                showToast('Enter headline and message.');
                return;
              }
              setIsSavingBanner(true);
              try {
                const result = await savePlatformBanner({
                  type: bannerType,
                  category: bannerCategory,
                  title: bannerTitle.trim(),
                  message: bannerMessage.trim(),
                  audience: bannerAudience,
                  priority: 50,
                  artworkUrl: bannerArtworkUrl.trim() || undefined,
                  actionLabel: bannerActionLabel.trim() || undefined,
                  actionRoute: bannerActionRoute.trim() || undefined,
                  dismissible: bannerType !== 'maintenance',
                  active: true,
                });
                if (result.verification) {
                  setLatestBannerVerification(result.verification);
                  setExpandedVerificationId(result.verification.id);
                }
                if (result.success) {
                  setBannerTitle('');
                  setBannerMessage('');
                  setBannerActionLabel('');
                  setBannerActionRoute('');
                  setBannerArtworkUrl('');
                  showToast(
                    `Banner verified (${result.verification?.score || 5}/${result.verification?.totalChecks || 5}) & auto-published.`
                  );
                } else {
                  showToast(result.error || 'System checkup blocked banner publishing.');
                }
              } catch {
                showToast('Could not complete banner checkup.');
              } finally {
                setIsSavingBanner(false);
              }
            }}
            className="p-6 rounded-3xl bg-[var(--surface)] border border-[var(--border)] space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold font-heading text-[var(--text)]">
                  Create &amp; Auto-Verify Platform Banner
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Every generated banner passes automated safety, route, WCAG contrast, and collision checks before auto-publishing.
                </p>
              </div>
              <div className="inline-flex items-center gap-2 text-xs font-mono shrink-0">
                {liveBannerCheckup.passed ? (
                  <span className="inline-flex items-center gap-1.5 text-[var(--accent-text)] font-bold">
                    <ShieldCheck className="w-4 h-4" />
                    <span>
                      System Checkup {liveBannerCheckup.score}/{liveBannerCheckup.totalChecks} Ready
                    </span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-[var(--danger)] font-bold">
                    <ShieldAlert className="w-4 h-4" />
                    <span>Checkup Requires Fix</span>
                  </span>
                )}
              </div>
            </div>

            {/* Ready-to-Use Banner Sample Presets */}
            <div className="space-y-2">
              <p className="text-[11px] font-semibold text-[var(--text-dim)]">
                Quick Banner Samples (Click to load)
              </p>
              <div className="flex flex-wrap gap-2">
                {[
                  {
                    label: 'New Release Drop',
                    type: 'new_release' as const,
                    category: 'promotional' as const,
                    audience: 'all' as const,
                    title: 'Fresh Sounds Live on LOWERVIBE',
                    message: 'Stream the latest Malawian Afro-Pop, Amapiano, and Hip-Hop drops free on any mobile network.',
                    actionLabel: 'Listen Now',
                    actionRoute: '/discover',
                  },
                  {
                    label: 'Artist Open Call ($0)',
                    type: 'platform_announcement' as const,
                    category: 'promotional' as const,
                    audience: 'all' as const,
                    title: 'Upload Your Music Free on LOWERVIBE',
                    message: 'Independent artists get verified artist pages, real-time analytics, and direct fan shares at zero cost.',
                    actionLabel: 'Artist Studio',
                    actionRoute: '/studio',
                  },
                  {
                    label: 'New Player Upgrade',
                    type: 'new_feature' as const,
                    category: 'promotional' as const,
                    audience: 'all' as const,
                    title: 'Smooth Crossfades & Pull-Up Player Live',
                    message: 'Pull up the player bar smoothly for full screen playback or swipe artwork left and right to skip tracks.',
                    actionLabel: 'Explore',
                    actionRoute: '/',
                  },
                  {
                    label: 'Maintenance Notice',
                    type: 'maintenance' as const,
                    category: 'essential' as const,
                    audience: 'all' as const,
                    title: 'Scheduled Audio CDN Upgrade Tonight',
                    message: 'Brief stream buffering may occur between 02:00 and 02:20 CAT while we optimize mobile playback servers.',
                    actionLabel: 'Details',
                    actionRoute: '/account',
                  },
                  {
                    label: 'Security Alert',
                    type: 'account_security' as const,
                    category: 'essential' as const,
                    audience: 'all' as const,
                    title: 'Protect Your Creator Account',
                    message: 'Verify your account email and remain cautious of anyone asking for your sign-in access on external chats.',
                    actionLabel: 'Account Security',
                    actionRoute: '/account',
                  },
                ].map((sample) => (
                  <button
                    key={sample.label}
                    type="button"
                    onClick={() => {
                      setBannerType(sample.type);
                      setBannerCategory(sample.category);
                      setBannerAudience(sample.audience);
                      setBannerTitle(sample.title);
                      setBannerMessage(sample.message);
                      setBannerActionLabel(sample.actionLabel);
                      setBannerActionRoute(sample.actionRoute);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-[var(--surface-2)] hover:bg-[var(--bg)] border border-[var(--border)] text-xs font-semibold text-[var(--text)] transition cursor-pointer"
                  >
                    {sample.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                value={bannerType}
                onChange={(e) => {
                  const val = e.target.value as any;
                  setBannerType(val);
                  if (val === 'maintenance' || val === 'account_security') {
                    setBannerCategory('essential');
                  }
                }}
                className="px-3.5 py-2.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
              >
                <option value="platform_announcement">Platform Announcement</option>
                <option value="new_feature">New Feature</option>
                <option value="new_release">New Music Release</option>
                <option value="maintenance">Service Maintenance</option>
                <option value="account_security">Account / Security Alert</option>
              </select>

              <select
                value={bannerCategory}
                onChange={(e) => setBannerCategory(e.target.value as any)}
                className="px-3.5 py-2.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
              >
                <option value="promotional">Promotional (Respects user opt-out)</option>
                <option value="essential">Essential (Always shown)</option>
              </select>

              <select
                value={bannerAudience}
                onChange={(e) => setBannerAudience(e.target.value as any)}
                className="px-3.5 py-2.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
              >
                <option value="all">All Users</option>
                <option value="listeners">Listeners Only</option>
                <option value="artists">Artists Only</option>
              </select>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={bannerTitle}
                onChange={(e) => setBannerTitle(e.target.value)}
                placeholder="Banner headline (4–120 chars)..."
                className="px-4 py-2.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
              />
              <input
                type="text"
                required
                value={bannerMessage}
                onChange={(e) => setBannerMessage(e.target.value)}
                placeholder="Clear concise banner message (12–360 chars)..."
                className="md:col-span-2 px-4 py-2.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                value={bannerActionLabel}
                onChange={(e) => setBannerActionLabel(e.target.value)}
                placeholder="Optional CTA label (e.g. Explore)"
                className="px-4 py-2.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
              />
              <input
                type="text"
                value={bannerActionRoute}
                onChange={(e) => setBannerActionRoute(e.target.value)}
                placeholder="Optional route (/discover or https://...)"
                className="px-4 py-2.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
              />
              <input
                type="url"
                value={bannerArtworkUrl}
                onChange={(e) => setBannerArtworkUrl(e.target.value)}
                placeholder="Optional artwork URL (https://...)"
                className="px-4 py-2.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
              />
            </div>

            {/* Automated System Checkup Gates Panel */}
            <div className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[var(--text)]">
                  <ShieldCheck className="w-4 h-4 text-[var(--accent-text)]" />
                  <span>Pre-Publish System Verification Checkup</span>
                </div>
                <span className="text-[11px] font-mono text-[var(--text-muted)] tabular-nums">
                  {liveBannerCheckup.score}/{liveBannerCheckup.totalChecks} checks passing
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {liveBannerCheckup.checks.map((chk) => (
                  <div
                    key={chk.key}
                    className={`p-3 rounded-xl border text-xs space-y-1 ${
                      chk.status === 'passed'
                        ? 'bg-[var(--surface)] border-[var(--border)]'
                        : chk.status === 'warning'
                        ? 'bg-amber-500/8 border-amber-500/35'
                        : 'bg-rose-500/10 border-rose-500/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-bold">
                      <span className="text-[var(--text)] truncate">{chk.label}</span>
                      {chk.status === 'passed' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                      ) : chk.status === 'warning' ? (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      ) : (
                        <ShieldAlert className="w-3.5 h-3.5 text-[var(--danger)] shrink-0" />
                      )}
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)] leading-snug">
                      {chk.detail}
                    </p>
                  </div>
                ))}
              </div>

              {latestBannerVerification && (
                <div
                  className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${
                    latestBannerVerification.passed
                      ? 'bg-[var(--accent)]/10 border-[var(--accent)]/35 text-[var(--accent-text)]'
                      : 'bg-rose-500/10 border-rose-500/35 text-[var(--danger)]'
                  }`}
                >
                  <span className="font-semibold">{latestBannerVerification.summary}</span>
                  <span className="font-mono text-[10px] opacity-80 shrink-0">
                    {latestBannerVerification.id}
                  </span>
                </div>
              )}
            </div>

            {/* Live Redesigned Banner Preview */}
            <div className="space-y-2 pt-1">
              <p className="text-[11px] font-semibold text-[var(--text-muted)]">
                Live Banner Preview
              </p>
              <LowervibeBanner
                id="admin-live-preview"
                type={bannerType}
                category={bannerCategory}
                title={bannerTitle.trim() || 'Fresh Sounds Live on LOWERVIBE'}
                message={
                  bannerMessage.trim() ||
                  'Stream the latest Malawian Afro-Pop, Amapiano, and Hip-Hop drops free on any mobile network.'
                }
                artworkUrl={bannerArtworkUrl.trim() || undefined}
                actionLabel={bannerActionLabel.trim() || 'Listen Now'}
                actionRoute={bannerActionRoute.trim() || '/discover'}
                dismissible={bannerType !== 'maintenance'}
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={async () => {
                  const ok = await exportAlertBannerPng({
                    type: bannerType,
                    title: bannerTitle.trim() || 'Fresh Sounds Live on LOWERVIBE',
                    message:
                      bannerMessage.trim() ||
                      'Stream the latest Malawian Afro-Pop, Amapiano, and Hip-Hop drops free on any mobile network.',
                    actionLabel: bannerActionLabel.trim() || 'Listen Now',
                    artworkUrl: bannerArtworkUrl.trim() || undefined,
                    verificationSummary: liveBannerCheckup.passed
                      ? `${liveBannerCheckup.score}/${liveBannerCheckup.totalChecks} checks verified`
                      : undefined,
                  });
                  showToast(ok ? 'Verified social banner PNG downloaded.' : 'Could not export banner image.');
                }}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[var(--surface-2)] hover:bg-[var(--bg)] border border-[var(--border)] text-[var(--text)] text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Verified Banner (PNG)</span>
              </button>
              <button
                type="submit"
                disabled={isSavingBanner}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {isSavingBanner
                    ? 'Verifying & Publishing...'
                    : 'Verify Checkup & Auto-Publish'}
                </span>
              </button>
            </div>
          </form>

          <div className="rounded-3xl bg-[var(--surface)] border border-[var(--border)] overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--border)]">
              <h3 className="text-sm font-bold text-[var(--text)] font-heading">
                Active &amp; Saved Banners ({banners.length})
              </h3>
            </div>
            {banners.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--text-muted)]">
                No platform banners published yet.
              </div>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {banners.map((bn) => (
                  <div key={bn.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-[var(--text)]">{bn.title}</span>
                        <span className="text-[11px] font-mono text-[var(--text-muted)]">
                          · {bn.category} · {bn.audience}
                        </span>
                        <span className={`text-[11px] font-mono font-semibold ${bn.active ? 'text-[var(--accent-text)]' : 'text-[var(--text-muted)]'}`}>
                          · {bn.active ? 'Active' : 'Paused'}
                        </span>
                        {bn.verificationPassed && (
                          <span className="text-[11px] font-mono text-[var(--accent-text)] inline-flex items-center gap-1">
                            · <CheckCircle2 className="w-3 h-3" /> Verified {bn.verificationScore || 5}/{bn.verificationTotal || 5}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[var(--text-muted)]">{bn.message}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => togglePlatformBanner(bn.id, !bn.active)}
                        className="px-3 py-1.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs font-semibold text-[var(--text)] cursor-pointer"
                      >
                        {bn.active ? 'Pause' : 'Activate'}
                      </button>
                      <button
                        type="button"
                        onClick={() => deletePlatformBanner(bn.id)}
                        className="p-2 rounded-xl bg-[var(--surface-2)] text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                        aria-label="Delete banner"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Banner System Verification Audit History Ledger */}
          <div className="rounded-3xl bg-[var(--surface)] border border-[var(--border)] overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-[var(--accent-text)]" />
                <h3 className="text-sm font-bold text-[var(--text)] font-heading">
                  System Verification Checkup History ({bannerVerifications.length})
                </h3>
              </div>
              <span className="text-[11px] font-mono text-[var(--text-muted)]">
                Immutable pre-publish audit ledger
              </span>
            </div>

            {bannerVerifications.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--text-muted)]">
                Verification records will appear here whenever a banner is verified for auto-publish.
              </div>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {bannerVerifications.map((ver) => {
                  const isExpanded = expandedVerificationId === ver.id;
                  return (
                    <div key={ver.id} className="p-4 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            {ver.passed ? (
                              <CheckCircle2 className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                            ) : (
                              <ShieldAlert className="w-4 h-4 text-[var(--danger)] shrink-0" />
                            )}
                            <span className="text-xs font-bold text-[var(--text)]">
                              {ver.bannerTitle}
                            </span>
                            <span
                              className={`text-[11px] font-mono font-bold ${
                                ver.passed ? 'text-[var(--accent-text)]' : 'text-[var(--danger)]'
                              }`}
                            >
                              {ver.autoPublished
                                ? `Verified & Auto-Published (${ver.score}/${ver.totalChecks})`
                                : `Blocked (${ver.score}/${ver.totalChecks})`}
                            </span>
                          </div>
                          <p className="text-xs text-[var(--text-muted)]">{ver.summary}</p>
                          <p className="text-[11px] font-mono text-[var(--text-muted)]">
                            {new Date(ver.checkedAt).toLocaleString()} · Checked by {ver.checkedBy} · ID {ver.id}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setExpandedVerificationId(isExpanded ? null : ver.id)
                          }
                          className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs font-semibold text-[var(--text)] inline-flex items-center gap-1.5 self-start sm:self-center shrink-0 cursor-pointer"
                        >
                          <span>{isExpanded ? 'Hide Checks' : 'Inspect Checkup'}</span>
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>

                      {isExpanded && Array.isArray(ver.checks) && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-2 border-t border-[var(--border)]">
                          {ver.checks.map((gate) => (
                            <div
                              key={`${ver.id}-${gate.key}`}
                              className="p-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs space-y-0.5"
                            >
                              <div className="flex items-center justify-between gap-2 font-semibold">
                                <span className="text-[var(--text)] truncate">{gate.label}</span>
                                <span
                                  className={`text-[10px] font-mono uppercase ${
                                    gate.status === 'passed'
                                      ? 'text-[var(--accent-text)]'
                                      : gate.status === 'warning'
                                      ? 'text-amber-400'
                                      : 'text-[var(--danger)]'
                                  }`}
                                >
                                  {gate.status}
                                </span>
                              </div>
                              <p className="text-[11px] text-[var(--text-muted)] leading-snug">
                                {gate.detail}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: MONETIZATION & PAYOUT REQUESTS */}
      {activeTab === 'royalties' && (
        <div className="space-y-6">
          {/* Auto-Acceptance Status Banner */}
          <div className="p-4 sm:p-5 rounded-3xl bg-[var(--surface)] border border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-sm font-bold text-[var(--text)]">
                Automatic Payout &amp; Eligibility Acceptance Active
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                Eligible artists ({monetizationConfig.requiredPublishedTracks}+ tracks, {monetizationConfig.requiredPlays30d.toLocaleString()}+ plays, {monetizationConfig.requiredFollowers}+ followers, 0 strikes) and verified payout methods are accepted automatically.
              </p>
            </div>
            <div className="px-3.5 py-2 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-xs font-mono text-[var(--accent-text)] shrink-0">
              {payoutMethods.filter((m) => m.status === 'accepted' || new Date(m.payoutHoldUntil).getTime() <= Date.now()).length} accepted payout method(s)
            </div>
          </div>

          {/* Payout Requests Queue */}
          <div className="rounded-3xl bg-[var(--surface)] border border-[var(--border)] overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-[var(--text)] font-heading">
                  Payout Requests ({payoutRequests.length})
                </h3>
                <p className="text-xs text-[var(--text-muted)]">
                  Provider mode: {monetizationConfig.payoutProviderConfigured ? 'Automated provider' : 'Manual transfer settlement'}
                </p>
              </div>
              <span className="text-xs font-mono text-[var(--violet)]">
                {pendingPayoutsCount} waiting
              </span>
            </div>

            {payoutRequests.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--text-muted)]">
                No withdrawal requests submitted yet.
              </div>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {payoutRequests.map((req) => (
                  <div key={req.id} className="p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-[var(--text)]">{req.artistName}</span>
                          <span className="text-[11px] font-mono font-semibold text-[var(--accent-text)] capitalize">
                            · {req.status === 'awaiting_review' ? 'Awaiting manual review' : req.status}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--text-muted)] mt-0.5">
                          {req.payoutMethodLabel} ({req.payoutDestinationMasked}) · Net: MWK {req.netAmountMwk.toLocaleString()} (Fee: MWK {req.feeMwk.toLocaleString()})
                        </p>
                        {(req.payoutToken || req.txRef) && (
                          <p className="text-[10px] font-mono text-[var(--accent-text)] mt-1">
                            {req.payoutToken ? `Token: ${req.payoutToken}` : ''}
                            {req.payoutToken && req.txRef ? ' · ' : ''}
                            {req.txRef ? `Ref: ${req.txRef}` : ''}
                          </p>
                        )}
                      </div>

                      {(req.status === 'awaiting_review' || req.status === 'processing') && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              updatePayoutRequestStatus(req.id, 'paid');
                              const ownerEmail =
                                artists.find((a) => a.id === req.artistId)?.contactEmail ||
                                dbUsers.find((u) => u.id === req.userId || u.artistId === req.artistId)?.email;
                              if (ownerEmail) {
                                void sendLowervibeServiceEmail({
                                  toEmail: ownerEmail,
                                  template: {
                                    templateId: 'payout_update',
                                    recipientName: req.artistName,
                                    recipientEmail: ownerEmail,
                                    status: 'paid',
                                    amountLabel: `MWK ${(req.netAmountMwk || req.grossAmountMwk || 0).toLocaleString()}`,
                                    payoutToken: req.payoutToken,
                                    ctaUrl: '/artistcreator?tab=withdrawals',
                                  },
                                });
                              }
                              showToast(`Marked payout for ${req.artistName} as Paid.`);
                            }}
                            className="px-3.5 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold cursor-pointer"
                          >
                            Mark Paid
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPayoutFailId(payoutFailId === req.id ? null : req.id);
                              setPayoutFailReason('');
                            }}
                            className="px-3.5 py-2 rounded-full bg-[var(--surface-2)] border border-[var(--border)] text-[var(--danger)] text-xs font-bold cursor-pointer"
                          >
                            Mark Failed
                          </button>
                        </div>
                      )}
                    </div>

                    {payoutFailId === req.id && (
                      <div className="p-3 rounded-2xl bg-[var(--surface-2)] border border-[var(--danger)]/40 flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={payoutFailReason}
                          onChange={(e) => setPayoutFailReason(e.target.value)}
                          placeholder="Reason for failure..."
                          className="flex-1 px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--text)]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const failText = payoutFailReason.trim() || 'Transfer rejected';
                            updatePayoutRequestStatus(req.id, 'failed', failText);
                            const ownerEmail =
                              artists.find((a) => a.id === req.artistId)?.contactEmail ||
                              dbUsers.find((u) => u.id === req.userId || u.artistId === req.artistId)?.email;
                            if (ownerEmail) {
                              void sendLowervibeServiceEmail({
                                toEmail: ownerEmail,
                                template: {
                                  templateId: 'payout_update',
                                  recipientName: req.artistName,
                                  recipientEmail: ownerEmail,
                                  status: 'failed',
                                  amountLabel: `MWK ${(req.netAmountMwk || req.grossAmountMwk || 0).toLocaleString()}`,
                                  reason: failText,
                                  payoutToken: req.payoutToken,
                                  ctaUrl: '/artistcreator?tab=withdrawals',
                                },
                              });
                            }
                            setPayoutFailId(null);
                            setPayoutFailReason('');
                            showToast('Payout marked failed.');
                          }}
                          className="px-4 py-2 rounded-xl bg-[var(--danger)] text-white text-xs font-bold cursor-pointer"
                        >
                          Save Failed Status
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Creator Verification & Monetization Roster */}
          <div className="rounded-3xl bg-[var(--surface)] border border-[var(--border)] overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[var(--text)] font-heading">
                Artist Verification &amp; Monetization ({artists.length})
              </h3>
              <div className="flex items-center gap-3 text-xs font-mono">
                <span className="text-emerald-500">
                  {artists.filter((a) => Boolean(a.verified || a.isVerified)).length} verified
                </span>
                <span className="text-[var(--accent-text)]">
                  {pendingMonetizationCount} awaiting review
                </span>
              </div>
            </div>

            {artists.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--text-muted)]">No artists registered yet.</div>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {artists.map((artist) => {
                  const status = artist.monetizationStatus || 'locked';
                  const isMon = status === 'approved';
                  const isArtVerified = Boolean(artist.verified || artist.isVerified);
                  const isVerifyingRow = verifyingArtistId === artist.id;
                  const artistStreams = tracks
                    .filter((t) => t.artistId === artist.id)
                    .reduce((sum, t) => sum + (t.plays || 0), 0);

                  return (
                    <div key={artist.id} className="p-4 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={artist.avatar || DEFAULT_AVATAR_SVG}
                            alt={artist.name}
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).src = DEFAULT_AVATAR_SVG;
                            }}
                            className="w-11 h-11 rounded-xl object-cover border border-[var(--border)] shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-bold text-[var(--text)] truncate">{artist.name}</span>
                              {isArtVerified && (
                                <span
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#090A09] border border-white/20 text-[10px] font-bold text-white"
                                  title="Verified"
                                >
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>Verified</span>
                                </span>
                              )}
                              <span className="text-[11px] font-mono font-semibold text-[var(--accent-text)] capitalize">
                                · {status}
                              </span>
                              {artist.verificationToken && (
                                <span className="px-2 py-0.5 rounded bg-[var(--surface-2)] border border-emerald-500/30 text-[9px] font-mono text-emerald-500">
                                  {artist.verificationToken}
                                </span>
                              )}
                              {artist.monetizationApprovalToken && (
                                <span className="px-2 py-0.5 rounded bg-[var(--surface-2)] border border-[var(--accent)]/40 text-[9px] font-mono text-[var(--accent-text)]">
                                  {artist.monetizationApprovalToken}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] font-mono text-[var(--text-muted)] truncate mt-0.5">
                              {artist.country || artist.location || 'Global'} · {artistStreams} plays · {artist.followersCount || 0} followers
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 flex-wrap">
                          <button
                            type="button"
                            disabled={isVerifyingRow}
                            onClick={async () => {
                              setVerifyingArtistId(artist.id);
                              const nextVerified = !isArtVerified;
                              const res = await verifyArtistFromAdmin(artist.id, nextVerified);
                              setVerifyingArtistId(null);
                              if (!res.success) {
                                showToast(res.error || 'Could not update artist verification');
                                return;
                              }
                              const artistEmail =
                                artist.contactEmail ||
                                dbUsers.find(
                                  (u) =>
                                    u.id === artist.ownerId ||
                                    u.id === artist.ownerUserId ||
                                    u.artistId === artist.id
                                )?.email;
                              if (nextVerified && artistEmail) {
                                void sendLowervibeServiceEmail({
                                  toEmail: artistEmail,
                                  template: {
                                    templateId: 'artist_verified',
                                    recipientName: artist.name,
                                    recipientEmail: artistEmail,
                                    artistName: artist.name,
                                    ctaUrl: `/artists/${encodeURIComponent(artist.slug || artist.id)}`,
                                  },
                                });
                              }
                              showToast(
                                nextVerified
                                  ? `Verified ${artist.name}`
                                  : `Verification paused for ${artist.name}`
                              );
                            }}
                            className={`px-3.5 py-2 rounded-full border text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                              isArtVerified
                                ? 'bg-[var(--surface-2)] border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]'
                                : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-500 hover:bg-emerald-500/25'
                            }`}
                          >
                            {isVerifyingRow ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <ShieldCheck className="w-3.5 h-3.5" />
                            )}
                            <span>{isArtVerified ? 'Revoke Verify' : 'Verify Artist'}</span>
                          </button>

                          {!isMon && (
                            <button
                              type="button"
                              onClick={() => {
                                approveArtistMonetization(artist.id);
                                const artistEmail =
                                  artist.contactEmail ||
                                  dbUsers.find(
                                    (u) =>
                                      u.id === artist.ownerId ||
                                      u.id === artist.ownerUserId ||
                                      u.artistId === artist.id
                                  )?.email;
                                if (artistEmail) {
                                  void sendLowervibeServiceEmail({
                                    toEmail: artistEmail,
                                    template: {
                                      templateId: 'monetization_status',
                                      recipientName: artist.name,
                                      recipientEmail: artistEmail,
                                      artistName: artist.name,
                                      status: 'approved',
                                      ctaUrl: '/artistcreator',
                                    },
                                  });
                                }
                                showToast(`Approved monetization for ${artist.name}`);
                              }}
                              className="px-4 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Approve</span>
                            </button>
                          )}

                          {status === 'pending' && (
                            <button
                              type="button"
                              onClick={() => {
                                setMonActionArtistId(artist.id);
                                setMonActionMode('reject');
                                setMonActionReason('');
                              }}
                              className="px-4 py-2 rounded-full bg-[var(--surface-2)] border border-[var(--border)] text-[var(--danger)] text-xs font-bold cursor-pointer"
                            >
                              Reject
                            </button>
                          )}

                          {isMon && (
                            <button
                              type="button"
                              onClick={() => {
                                setMonActionArtistId(artist.id);
                                setMonActionMode('suspend');
                                setMonActionReason('');
                              }}
                              className="px-4 py-2 rounded-full bg-[var(--surface-2)] border border-[var(--border)] text-[var(--danger)] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                            >
                              <Lock className="w-3.5 h-3.5" />
                              <span>Suspend</span>
                            </button>
                          )}

                          {confirmDeleteArtistId === artist.id ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={deletingArtistId === artist.id}
                                onClick={async () => {
                                  setDeletingArtistId(artist.id);
                                  const res = await deleteArtistProfile(artist.id);
                                  setDeletingArtistId(null);
                                  if (!res.success) {
                                    showToast(res.error || 'Could not remove artist');
                                    return;
                                  }
                                  setConfirmDeleteArtistId(null);
                                  showToast(
                                    `Removed ${artist.name}${
                                      res.deletedTracks > 0 ? ` & ${res.deletedTracks} song(s)` : ''
                                    }`
                                  );
                                }}
                                className="px-3 py-2 rounded-full bg-[var(--danger)] text-white text-xs font-bold cursor-pointer"
                              >
                                {deletingArtistId === artist.id ? 'Removing...' : 'Confirm Remove'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteArtistId(null)}
                                className="px-2.5 py-2 text-xs text-[var(--text-muted)] cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteArtistId(artist.id)}
                              className="px-3.5 py-2 rounded-full bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--danger)] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                              title="Remove artist and their tracks"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Remove</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {monActionArtistId === artist.id && (
                        <div className="p-3 rounded-2xl bg-[var(--surface-2)] border border-[var(--danger)]/40 flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={monActionReason}
                            onChange={(e) => setMonActionReason(e.target.value)}
                            placeholder={`Reason to ${monActionMode} monetization...`}
                            className="flex-1 px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--text)]"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              const reason = monActionReason.trim() || 'Policy requirements not met.';
                              if (monActionMode === 'reject') {
                                await rejectArtistMonetization(artist.id, reason);
                              } else {
                                await suspendArtistMonetization(artist.id, reason);
                              }
                              setMonActionArtistId(null);
                              setMonActionReason('');
                              showToast(`Updated monetization for ${artist.name}`);
                            }}
                            className="px-4 py-2 rounded-xl bg-[var(--danger)] text-white text-xs font-bold cursor-pointer"
                          >
                            Confirm {monActionMode === 'reject' ? 'Reject' : 'Suspend'}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 6: REPORTS */}
      {activeTab === 'reports' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold font-heading text-[var(--text)]">Reports &amp; Takedowns</h2>
              <p className="text-xs text-[var(--text-muted)]">Copyright claims, content flags, and bug reports.</p>
            </div>
            <span className="text-xs font-mono text-[var(--danger)]">{pendingReportsCount} pending</span>
          </div>

          {reports.length === 0 ? (
            <div className="p-10 rounded-3xl bg-[var(--surface)] border border-[var(--border)] text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-[var(--accent-text)] mx-auto" />
              <h3 className="text-sm font-bold text-[var(--text)]">No active reports</h3>
            </div>
          ) : (
            <div className="space-y-3">
              {reports.map((rep) => (
                <div key={rep.id} className="p-5 rounded-3xl bg-[var(--surface)] border border-[var(--border)] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-mono font-bold text-[var(--danger)] uppercase">{rep.reason}</span>
                      <h4 className="text-sm font-bold text-[var(--text)]">{rep.trackTitle || rep.type}</h4>
                      <p className="text-xs text-[var(--text-muted)]">
                        From: {rep.reporterEmail} · {new Date(rep.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                    <span className="text-xs font-mono font-semibold text-[var(--text)] capitalize">
                      {rep.status}
                    </span>
                  </div>
                  {rep.details && (
                    <div className="p-3 rounded-2xl bg-[var(--surface-2)] text-xs text-[var(--text)]">"{rep.details}"</div>
                  )}
                  {rep.status === 'pending' && (
                    <div className="flex items-center flex-wrap gap-2 pt-1">
                      {rep.type === 'comment' && rep.trackId && rep.commentId && (
                        <>
                          <button
                            type="button"
                            onClick={async () => {
                              await moderateTrackComment(rep.trackId, rep.commentId, true);
                              await handleResolveReport(rep.id, 'resolved');
                            }}
                            className="px-4 py-2 rounded-full bg-[var(--violet)] text-white text-xs font-bold cursor-pointer"
                          >
                            Hide Comment
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteTrackComment(rep.trackId, rep.commentId);
                              await handleResolveReport(rep.id, 'resolved');
                            }}
                            className="px-4 py-2 rounded-full bg-[var(--danger)] text-white text-xs font-bold cursor-pointer"
                          >
                            Delete Comment
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => handleResolveReport(rep.id, 'resolved')}
                        className="px-4 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold cursor-pointer"
                      >
                        Resolve
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResolveReport(rep.id, 'dismissed')}
                        className="px-4 py-2 rounded-full bg-[var(--surface-2)] border border-[var(--border)] text-xs font-bold text-[var(--text-muted)] cursor-pointer"
                      >
                        Dismiss
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 7: SUPPORT TICKETS */}
      {activeTab === 'support' && (
        <div className="space-y-4">
          <div>
            <h2 className="text-base font-bold font-heading text-[var(--text)]">Support Tickets</h2>
            <p className="text-xs text-[var(--text-muted)]">Questions and help requests submitted from Account &gt; Support.</p>
          </div>
          {supportTickets.length === 0 ? (
            <div className="p-10 rounded-3xl bg-[var(--surface)] border border-[var(--border)] text-center text-xs text-[var(--text-muted)]">
              No support tickets yet.
            </div>
          ) : (
            <div className="space-y-3">
              {supportTickets.map((t) => (
                <div key={t.id} className="p-5 rounded-3xl bg-[var(--surface)] border border-[var(--border)] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-mono uppercase text-[var(--accent-text)]">{t.category}</span>
                      <h4 className="text-sm font-bold text-[var(--text)]">{t.subject}</h4>
                      <p className="text-xs text-[var(--text-muted)]">
                        {t.userName} ({t.userEmail}) · {new Date(t.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                    <span className="text-xs font-mono font-semibold text-[var(--text)] capitalize">
                      {t.status}
                    </span>
                  </div>
                  <p className="p-3 rounded-2xl bg-[var(--surface-2)] text-xs text-[var(--text)]">{t.message}</p>
                  {t.adminReply && (
                    <p className="p-3 rounded-2xl bg-[var(--accent)]/10 border border-[var(--accent)]/30 text-xs text-[var(--text)]">
                      Reply: {t.adminReply}
                    </p>
                  )}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setTicketReplyId(ticketReplyId === t.id ? null : t.id);
                        setTicketReplyText(t.adminReply || '');
                      }}
                      className="px-3.5 py-1.5 rounded-full bg-[var(--surface-2)] border border-[var(--border)] text-xs font-bold text-[var(--text)] cursor-pointer"
                    >
                      {t.adminReply ? 'Edit Reply' : 'Reply'}
                    </button>
                  </div>
                  {ticketReplyId === t.id && (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={ticketReplyText}
                        onChange={(e) => setTicketReplyText(e.target.value)}
                        placeholder="Type response..."
                        className="flex-1 px-3 py-2 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                      />
                      <button
                        type="button"
                        onClick={() => handleAnswerTicket(t.id)}
                        className="px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold cursor-pointer"
                      >
                        Send
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 7B: FOUNDER & COMPANY BOOKINGS */}
      {activeTab === 'bookings' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold font-heading text-[var(--text)]">
                Bookings — John Innocent George (brownjnr)
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Direct development, music partnership, and event booking requests submitted via /brownjnr.
              </p>
            </div>
            <span className="text-xs font-mono text-[var(--accent-text)]">
              {newBookingsCount} new · {bookings.length} total
            </span>
          </div>

          {bookings.length === 0 ? (
            <div className="p-10 rounded-3xl bg-[var(--surface)] border border-[var(--border)] text-center space-y-2">
              <Calendar className="w-8 h-8 text-[var(--text-muted)] mx-auto" />
              <p className="text-sm font-bold text-[var(--text)]">No booking requests yet</p>
              <p className="text-xs text-[var(--text-muted)]">
                Requests submitted on /brownjnr appear here in real time.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {bookings.map((b) => (
                <div
                  key={b.id}
                  className="p-5 rounded-3xl bg-[var(--surface)] border border-[var(--border)] space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-[var(--text)]">{b.clientName}</span>
                        {b.organization && (
                          <span className="text-xs text-[var(--text-muted)]">· {b.organization}</span>
                        )}
                        <span className="text-[11px] font-mono font-semibold text-[var(--accent-text)] uppercase">
                          · {b.status}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--text-muted)]">
                        Contact: <span className="text-[var(--text)] font-medium">{b.contact}</span> ·{' '}
                        Service: <span className="font-mono">{b.serviceType}</span>
                        {b.preferredDate ? ` · Date: ${b.preferredDate}` : ''}
                        {b.budget ? ` · Budget: ${b.budget}` : ''}
                      </p>
                      <p className="text-[11px] font-mono text-[var(--text-muted)]">
                        Submitted {b.createdAt ? new Date(b.createdAt).toLocaleString() : '—'} · ID: {b.id}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap shrink-0">
                      {(['confirmed', 'completed', 'archived'] as BookingStatus[]).map((nextStatus) => (
                        <button
                          key={nextStatus}
                          type="button"
                          disabled={b.status === nextStatus}
                          onClick={async () => {
                            try {
                              const updatedAt = new Date().toISOString();
                              await updateDoc(doc(db, 'bookings', b.id), {
                                status: nextStatus,
                                updatedAt,
                              });
                              setBookings((prev) =>
                                prev.map((row) =>
                                  row.id === b.id ? { ...row, status: nextStatus, updatedAt } : row
                                )
                              );
                              showToast(`Booking marked as ${nextStatus}.`);
                            } catch (err) {
                              showToast(formatFirebaseError(err));
                            }
                          }}
                          className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold capitalize cursor-pointer disabled:opacity-40 ${
                            nextStatus === 'confirmed'
                              ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                              : 'bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)]'
                          }`}
                        >
                          {nextStatus}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)] leading-relaxed">
                    {b.message}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 8: AUDIT LOG */}
      {activeTab === 'audit' && (
        <div className="space-y-4">
          <div>
            <h2 className="text-base font-bold font-heading text-[var(--text)]">Activity Log</h2>
            <p className="text-xs text-[var(--text-muted)]">Recent admin actions recorded on the platform.</p>
          </div>
          <div className="divide-y divide-[var(--border)] rounded-3xl bg-[var(--surface)] border border-[var(--border)] overflow-hidden">
            {auditLogs.map((log) => (
              <div key={log.id} className="p-4 flex items-center justify-between gap-3 text-xs">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-[var(--text)]">{log.action}</span>
                    <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-[var(--surface-2)] text-[var(--text-muted)] uppercase">
                      {log.targetType}
                    </span>
                  </div>
                  <p className="text-[var(--text-muted)] text-[11px] truncate">{log.details}</p>
                </div>
                <div className="text-right font-mono text-[10px] text-[var(--text-muted)] shrink-0">
                  <div>{log.adminEmail}</div>
                  <div>{new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 9: PLATFORM SETTINGS, ZERO-BUDGET STORAGE ENGINE & OFFICIAL SOCIAL LINKS */}
      {activeTab === 'settings' && (
        <div className="space-y-6 max-w-3xl">
          {/* Zero-Budget High-Capacity Storage Pool */}
          <form onSubmit={handleSaveStoragePool} className="p-6 rounded-3xl bg-[var(--surface)] border border-[var(--border)] space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold font-heading text-[var(--text)] flex items-center gap-2">
                  <HardDrive className="w-4 h-4 text-[var(--accent-text)]" />
                  <span>Zero-Budget Multi-Storage Engine</span>
                </h2>
                <p className="text-xs text-[var(--text-muted)] mt-1 leading-relaxed">
                  Bypass Firebase Spark&apos;s 1 GiB database ceiling at $0 cost with no credit card. Connect your own disk server (Termux / PC / free VPS via Cloudflare Tunnel), free Supabase 1 GB buckets (50 MB/file), and multiple free Cloudinary presets (25 GB each).
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="storage-primary-provider" className="text-xs font-mono font-bold text-[var(--text)] block">
                Upload Routing Priority
              </label>
              <select
                id="storage-primary-provider"
                value={storagePoolForm.primaryProvider}
                onChange={(e) =>
                  setStoragePoolForm((prev) => ({
                    ...prev,
                    primaryProvider: e.target.value as StoragePrimaryProvider,
                  }))
                }
                className="w-full px-4 py-2.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
              >
                <option value="auto">Auto Failover (Remote Node -&gt; Supabase -&gt; Cloudinary -&gt; Firestore Emergency)</option>
                <option value="remote_node">Remote Media Node First (Termux / Free VPS Disk)</option>
                <option value="supabase_pool">Supabase Free Pool First (50 MB/file, No Card)</option>
                <option value="cloudinary_pool">Cloudinary Multi-Bucket Pool First (10 MB/file, 25 GB/acct)</option>
                <option value="firestore_emergency">Firestore Emergency Only (&lt;= 12 MB, 1 GiB Total)</option>
              </select>
            </div>

            {/* 1. Self-Hosted / Termux / VPS Disk Node via Free Cloudflare Tunnel */}
            <div className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Server className="w-4 h-4 text-[var(--accent-text)]" />
                  <span className="text-xs font-bold text-[var(--text)]">
                    Remote Self-Hosted Media Node (64 GB – 1 TB+ Free on Your Disk)
                  </span>
                </div>
              </div>
              <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                Run <span className="font-mono text-[var(--text)]">npm run start</span> on Termux, an old laptop, or Oracle Always Free VPS (200 GB free disk) and expose it via free <span className="font-mono text-[var(--text)]">cloudflared tunnel --url http://localhost:3000</span>. Songs up to 120 MB upload straight to disk and use 0 bytes of Firestore quota.
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  value={storagePoolForm.remoteMediaServerUrl || ''}
                  onChange={(e) =>
                    setStoragePoolForm((prev) => ({
                      ...prev,
                      remoteMediaServerUrl: e.target.value,
                    }))
                  }
                  placeholder="https://media.yourdomain.com or https://your-tunnel.trycloudflare.com"
                  className="flex-1 px-3.5 py-2.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--text)]"
                />
                <button
                  type="button"
                  onClick={handleTestRemoteMediaNode}
                  disabled={isTestingRemoteNode}
                  className="min-h-[40px] px-4 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-semibold text-[var(--text)] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isTestingRemoteNode ? 'animate-spin' : ''}`} />
                  <span>{isTestingRemoteNode ? 'Testing...' : 'Test Node'}</span>
                </button>
              </div>
              {remoteNodeStatusText && (
                <p className="text-[11px] font-medium text-[var(--accent-text)]">{remoteNodeStatusText}</p>
              )}
            </div>

            {/* 2. Supabase Storage Pool (No Credit Card, 50 MB max/file) */}
            <div className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-[var(--text)]">
                    Supabase Free Storage Pool (No Credit Card · up to 50 MB/track)
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Create a public bucket on supabase.com (1 GB free per project) and paste public Project URL + Anon Key.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setStoragePoolForm((prev) => ({
                      ...prev,
                      supabaseBuckets: [
                        ...(prev.supabaseBuckets || []),
                        {
                          id: `supa-${Date.now()}`,
                          label: `Supabase Pool ${(prev.supabaseBuckets?.length || 0) + 1}`,
                          url: '',
                          anonKey: '',
                          bucket: 'lowervibe-media',
                          maxFileMb: 50,
                          active: true,
                        },
                      ],
                    }))
                  }
                  className="min-h-[36px] px-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-bold text-[var(--accent-text)] inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Bucket</span>
                </button>
              </div>

              {(storagePoolForm.supabaseBuckets || []).map((bucket, idx) => (
                <div key={bucket.id || idx} className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      value={bucket.label}
                      onChange={(e) =>
                        setStoragePoolForm((prev) => ({
                          ...prev,
                          supabaseBuckets: (prev.supabaseBuckets || []).map((item, i) =>
                            i === idx ? { ...item, label: e.target.value } : item
                          ),
                        }))
                      }
                      placeholder="Label"
                      className="px-2.5 py-1.5 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-xs font-semibold text-[var(--text)]"
                    />
                    <div className="flex items-center gap-3">
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={bucket.active}
                          onChange={(e) =>
                            setStoragePoolForm((prev) => ({
                              ...prev,
                              supabaseBuckets: (prev.supabaseBuckets || []).map((item, i) =>
                                i === idx ? { ...item, active: e.target.checked } : item
                              ),
                            }))
                          }
                          className="accent-[var(--accent)]"
                        />
                        <span>Active</span>
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setStoragePoolForm((prev) => ({
                            ...prev,
                            supabaseBuckets: (prev.supabaseBuckets || []).filter((_, i) => i !== idx),
                          }))
                        }
                        className="text-xs text-red-400 hover:text-red-300 cursor-pointer"
                        aria-label="Remove Supabase bucket"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="url"
                      value={bucket.url}
                      onChange={(e) =>
                        setStoragePoolForm((prev) => ({
                          ...prev,
                          supabaseBuckets: (prev.supabaseBuckets || []).map((item, i) =>
                            i === idx ? { ...item, url: e.target.value } : item
                          ),
                        }))
                      }
                      placeholder="https://xxxx.supabase.co"
                      className="px-2.5 py-2 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                    />
                    <input
                      type="text"
                      value={bucket.bucket}
                      onChange={(e) =>
                        setStoragePoolForm((prev) => ({
                          ...prev,
                          supabaseBuckets: (prev.supabaseBuckets || []).map((item, i) =>
                            i === idx ? { ...item, bucket: e.target.value } : item
                          ),
                        }))
                      }
                      placeholder="Bucket name (e.g. lowervibe-media)"
                      className="px-2.5 py-2 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                    />
                    <input
                      type="text"
                      value={bucket.anonKey}
                      onChange={(e) =>
                        setStoragePoolForm((prev) => ({
                          ...prev,
                          supabaseBuckets: (prev.supabaseBuckets || []).map((item, i) =>
                            i === idx ? { ...item, anonKey: e.target.value } : item
                          ),
                        }))
                      }
                      placeholder="Public anon key"
                      className="px-2.5 py-2 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* 3. Multi-Account Cloudinary Pool (25 GB each, No Credit Card) */}
            <div className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-[var(--text)]">
                    Multi-Account Cloudinary Pool (25 GB Free per Account · Auto-Failover)
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Add 1 or more free unsigned Cloudinary upload presets (public cloud name + unsigned preset only).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setStoragePoolForm((prev) => ({
                      ...prev,
                      cloudinaryBuckets: [
                        ...(prev.cloudinaryBuckets || []),
                        {
                          id: `cld-${Date.now()}`,
                          label: `Cloudinary Pool ${(prev.cloudinaryBuckets?.length || 0) + 1}`,
                          cloudName: '',
                          uploadPreset: '',
                          maxFileMb: 10,
                          active: true,
                        },
                      ],
                    }))
                  }
                  className="min-h-[36px] px-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-bold text-[var(--accent-text)] inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Preset</span>
                </button>
              </div>

              {(storagePoolForm.cloudinaryBuckets || []).map((bucket, idx) => (
                <div key={bucket.id || idx} className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      value={bucket.label}
                      onChange={(e) =>
                        setStoragePoolForm((prev) => ({
                          ...prev,
                          cloudinaryBuckets: (prev.cloudinaryBuckets || []).map((item, i) =>
                            i === idx ? { ...item, label: e.target.value } : item
                          ),
                        }))
                      }
                      placeholder="Label"
                      className="px-2.5 py-1.5 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-xs font-semibold text-[var(--text)]"
                    />
                    <div className="flex items-center gap-3">
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={bucket.active}
                          onChange={(e) =>
                            setStoragePoolForm((prev) => ({
                              ...prev,
                              cloudinaryBuckets: (prev.cloudinaryBuckets || []).map((item, i) =>
                                i === idx ? { ...item, active: e.target.checked } : item
                              ),
                            }))
                          }
                          className="accent-[var(--accent)]"
                        />
                        <span>Active</span>
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setStoragePoolForm((prev) => ({
                            ...prev,
                            cloudinaryBuckets: (prev.cloudinaryBuckets || []).filter((_, i) => i !== idx),
                          }))
                        }
                        className="text-xs text-red-400 hover:text-red-300 cursor-pointer"
                        aria-label="Remove Cloudinary preset"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={bucket.cloudName}
                      onChange={(e) =>
                        setStoragePoolForm((prev) => ({
                          ...prev,
                          cloudinaryBuckets: (prev.cloudinaryBuckets || []).map((item, i) =>
                            i === idx ? { ...item, cloudName: e.target.value } : item
                          ),
                        }))
                      }
                      placeholder="Cloud Name"
                      className="px-2.5 py-2 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                    />
                    <input
                      type="text"
                      value={bucket.uploadPreset}
                      onChange={(e) =>
                        setStoragePoolForm((prev) => ({
                          ...prev,
                          cloudinaryBuckets: (prev.cloudinaryBuckets || []).map((item, i) =>
                            i === idx ? { ...item, uploadPreset: e.target.value } : item
                          ),
                        }))
                      }
                      placeholder="Unsigned Upload Preset"
                      className="px-2.5 py-2 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                    />
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={bucket.maxFileMb || 10}
                      onChange={(e) =>
                        setStoragePoolForm((prev) => ({
                          ...prev,
                          cloudinaryBuckets: (prev.cloudinaryBuckets || []).map((item, i) =>
                            i === idx
                              ? { ...item, maxFileMb: parseInt(e.target.value, 10) || 10 }
                              : item
                          ),
                        }))
                      }
                      placeholder="Max MB (10 free)"
                      className="px-2.5 py-2 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                    />
                  </div>
                </div>
              ))}
            </div>

            <button
              type="submit"
              disabled={isSavingStoragePool}
              className="px-6 py-3 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold cursor-pointer flex items-center gap-2 disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              <span>{isSavingStoragePool ? 'Saving Storage Engine...' : 'Save Zero-Budget Storage Pool'}</span>
            </button>
          </form>

          <form onSubmit={handleSaveSocialLinks} className="p-6 rounded-3xl bg-[var(--surface)] border border-[var(--border)] space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-bold font-heading text-[var(--text)] flex items-center gap-2">
                  <Link2 className="w-4 h-4 text-[var(--accent-text)]" />
                  <span>Official LOWERVIBE Social Media Links</span>
                </h2>
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  Enter your real WhatsApp, Facebook, Instagram, TikTok, YouTube, and X links. Saved links appear live in the site footer for all listeners and artists.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {PLATFORM_SOCIAL_FIELDS.map((field) => {
                const rawValue = socialLinksForm[field.key] || '';
                const verifiedHref = rawValue.trim() ? sanitizeSocialUrl(rawValue) : undefined;
                const hasInvalidInput = Boolean(rawValue.trim() && !verifiedHref);
                return (
                  <div key={field.key} className="space-y-1.5">
                    <label
                      htmlFor={`admin-social-${field.key}`}
                      className="text-xs font-mono font-bold text-[var(--text)] block"
                    >
                      {field.label}
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        id={`admin-social-${field.key}`}
                        type="url"
                        value={rawValue}
                        onChange={(e) =>
                          setSocialLinksForm((prev) => ({
                            ...prev,
                            [field.key]: e.target.value,
                          }))
                        }
                        placeholder={field.placeholder}
                        className={`flex-1 min-w-0 px-3.5 py-2.5 rounded-2xl bg-[var(--surface-2)] border text-xs text-[var(--text)] focus:outline-none ${
                          hasInvalidInput
                            ? 'border-red-500'
                            : 'border-[var(--border)] focus:border-[var(--accent)]'
                        }`}
                      />
                      {rawValue.trim() && (
                        <button
                          type="button"
                          onClick={() =>
                            setSocialLinksForm((prev) => {
                              const next = { ...prev };
                              delete next[field.key];
                              return next;
                            })
                          }
                          title={`Clear ${field.label}`}
                          className="w-9 h-9 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text-muted)] hover:text-red-500 flex items-center justify-center shrink-0 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {verifiedHref && (
                        <a
                          href={verifiedHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={`Open ${field.label}`}
                          className="w-9 h-9 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-[var(--accent-text)] flex items-center justify-center shrink-0"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                    <p className={`text-[11px] ${hasInvalidInput ? 'text-red-500' : 'text-[var(--text-muted)]'}`}>
                      {hasInvalidInput ? 'Must be a valid https:// URL.' : field.helperText}
                    </p>
                  </div>
                );
              })}
            </div>

            <button
              type="submit"
              disabled={isSavingSocials}
              className="px-6 py-3 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold cursor-pointer flex items-center gap-2 disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              <span>{isSavingSocials ? 'Saving Social Links...' : 'Save Social Links'}</span>
            </button>
          </form>

          <form onSubmit={handleSavePlatformSettings} className="p-6 rounded-3xl bg-[var(--surface)] border border-[var(--border)] space-y-5">
            <div>
              <h2 className="text-base font-bold font-heading text-[var(--text)]">Monetization &amp; Platform Settings</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Configure real payout rates, eligibility thresholds, and payout provider mode.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-mono font-bold text-[var(--text)]">Rate per qualifying play (MWK)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={monConfigForm.ratePerPlayMwk}
                  onChange={(e) =>
                    setMonConfigForm({ ...monConfigForm, ratePerPlayMwk: parseFloat(e.target.value) || 0 })
                  }
                  className="w-full px-4 py-2.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-mono font-bold text-[var(--text)]">Minimum withdrawal (MWK)</label>
                <input
                  type="number"
                  step="500"
                  min="1000"
                  value={monConfigForm.minWithdrawalMwk}
                  onChange={(e) =>
                    setMonConfigForm({ ...monConfigForm, minWithdrawalMwk: parseInt(e.target.value, 10) || 20000 })
                  }
                  className="w-full px-4 py-2.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-mono font-bold text-[var(--text)]">Payout processing fee (%)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="20"
                  value={monConfigForm.payoutFeePercent}
                  onChange={(e) =>
                    setMonConfigForm({ ...monConfigForm, payoutFeePercent: parseFloat(e.target.value) || 0 })
                  }
                  className="w-full px-4 py-2.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-mono font-bold text-[var(--text)]">Required published songs</label>
                <input
                  type="number"
                  min="1"
                  value={monConfigForm.requiredPublishedTracks}
                  onChange={(e) =>
                    setMonConfigForm({ ...monConfigForm, requiredPublishedTracks: parseInt(e.target.value, 10) || 3 })
                  }
                  className="w-full px-4 py-2.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-mono font-bold text-[var(--text)]">Required plays (30 days)</label>
                <input
                  type="number"
                  min="0"
                  value={monConfigForm.requiredPlays30d}
                  onChange={(e) =>
                    setMonConfigForm({ ...monConfigForm, requiredPlays30d: parseInt(e.target.value, 10) || 500 })
                  }
                  className="w-full px-4 py-2.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-mono font-bold text-[var(--text)]">Required followers</label>
                <input
                  type="number"
                  min="0"
                  value={monConfigForm.requiredFollowers}
                  onChange={(e) =>
                    setMonConfigForm({ ...monConfigForm, requiredFollowers: parseInt(e.target.value, 10) || 50 })
                  }
                  className="w-full px-4 py-2.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                />
              </div>
            </div>

            <label className="flex items-center justify-between p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] cursor-pointer">
              <div>
                <div className="text-xs font-bold text-[var(--text)]">Automated Payout Provider Configured</div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  Enable only when Flutterwave/PayChangu/USDT keys are configured on Cloud Functions.
                </div>
              </div>
              <input
                type="checkbox"
                checked={monConfigForm.payoutProviderConfigured}
                onChange={(e) =>
                  setMonConfigForm({ ...monConfigForm, payoutProviderConfigured: e.target.checked })
                }
                className="w-5 h-5 accent-[var(--accent)]"
              />
            </label>

            <label className="flex items-center justify-between p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] cursor-pointer">
              <div>
                <div className="text-xs font-bold text-[var(--text)]">
                  Automatic Artist Verification by Administration
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  Automatically grant official verification badges when an artist meets published tracks, plays, followers, and strike requirements.
                </div>
              </div>
              <input
                type="checkbox"
                checked={monConfigForm.autoVerifyArtists !== false}
                onChange={(e) =>
                  setMonConfigForm({ ...monConfigForm, autoVerifyArtists: e.target.checked })
                }
                className="w-5 h-5 accent-[var(--accent)]"
              />
            </label>

            <label className="flex items-center justify-between p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] cursor-pointer">
              <div>
                <div className="text-xs font-bold text-[var(--text)]">Maintenance Mode</div>
                <div className="text-[11px] text-[var(--text-muted)]">Pause new uploads during maintenance</div>
              </div>
              <input
                type="checkbox"
                checked={platformConfig.maintenanceMode}
                onChange={(e) => setPlatformConfig({ ...platformConfig, maintenanceMode: e.target.checked })}
                className="w-5 h-5 accent-[var(--accent)]"
              />
            </label>

            <button
              type="submit"
              disabled={isSavingConfig}
              className="px-6 py-3 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold cursor-pointer flex items-center gap-2"
            >
              <Save className="w-4 h-4" />
              <span>{isSavingConfig ? 'Saving...' : 'Save Settings'}</span>
            </button>
          </form>
        </div>
      )}

      {/* HEAD ADMIN ONLY: ASSISTANT ADMINISTRATORS */}
      {isHeadAdmin && activeTab === 'team' && (
        <AssistantAdminsManager onInviteCountChange={setAssistantCount} />
      )}

      {/* TAB 10: DOWNLOADS & SHARES ANALYTICS */}
      {activeTab === 'engagement' && (
        <div className="space-y-6">
          {/* Header & Official App Link Card */}
          <div className="p-6 rounded-3xl bg-[var(--surface)] border border-[var(--border)] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--accent-text)] font-bold">
                Official Distribution &amp; Virality Telemetry
              </div>
              <h2 className="text-lg font-extrabold font-heading text-[var(--text)]">
                LOWERVIBE Downloads &amp; Shares
              </h2>
              <p className="text-xs text-[var(--text-muted)] max-w-2xl">
                Track every APK download, in-app update, offline song save, and platform/track share across WhatsApp, Facebook, X, Telegram, and native mobile share sheets.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
              <div className="flex items-center gap-2 px-3 py-2 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)]">
                <Link2 className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                <span className="text-xs font-mono text-[var(--text)] truncate max-w-[230px]">
                  {officialAppShareUrl}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyOfficialAppUrl()}
                  className="min-h-[42px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer hover:brightness-95 transition"
                >
                  {copiedOfficialAppUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedOfficialAppUrl ? 'Copied' : 'Copy Link'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/download')}
                  className="min-h-[42px] px-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--border-strong)] text-xs font-bold text-[var(--text)] inline-flex items-center gap-1.5 cursor-pointer transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open Page</span>
                </button>
                <button
                  type="button"
                  disabled={isRefreshingEngagement}
                  onClick={() => void handleRefreshEngagement()}
                  className="min-h-[42px] px-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--border-strong)] text-xs font-bold text-[var(--text)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingEngagement ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>
            </div>
          </div>

          {engagementSyncState === 'error' && engagementSyncError && (
            <div
              role="alert"
              className="lv-error-shake p-4 rounded-2xl bg-[var(--danger)]/10 border border-[var(--danger)]/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 text-xs text-[var(--danger)]">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="font-bold">Live Firestore telemetry unavailable</div>
                  <div className="text-[var(--text-dim)]">{engagementSyncError}</div>
                </div>
              </div>
              <button
                type="button"
                disabled={isRefreshingEngagement}
                onClick={() => void handleRefreshEngagement()}
                className="min-h-[38px] px-4 rounded-xl bg-[var(--surface)] border border-[var(--border-strong)] text-xs font-bold text-[var(--text)] hover:border-[var(--accent)] cursor-pointer shrink-0"
              >
                Retry Live Sync
              </button>
            </div>
          )}

          {engagementSyncState === 'syncing' && platformEvents.length === 0 && (
            <div className="p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--text-muted)] flex items-center gap-2">
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-[var(--accent-text)]" />
              <span>Syncing verified Downloads &amp; Shares events from Firestore...</span>
            </div>
          )}

          {/* 4 KPI Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="p-4 sm:p-5 rounded-3xl bg-[var(--surface)] border border-[var(--border)] space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-mono uppercase text-[var(--text-muted)]">
                <span>Total Downloads</span>
                <Download className="w-4 h-4 text-[var(--accent-text)]" />
              </div>
              <div className="text-2xl sm:text-3xl font-black text-[var(--text)] tabular-nums">
                {engagementSummary.downloads.toLocaleString()}
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">All APK &amp; offline downloads</div>
            </div>

            <div className="p-4 sm:p-5 rounded-3xl bg-[var(--surface)] border border-[var(--border)] space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-mono uppercase text-[var(--text-muted)]">
                <span>Total Shares</span>
                <Share2 className="w-4 h-4 text-[var(--violet)]" />
              </div>
              <div className="text-2xl sm:text-3xl font-black text-[var(--accent-text)] tabular-nums">
                {engagementSummary.shares.toLocaleString()}
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">Social links, cards &amp; copies</div>
            </div>

            <div className="p-4 sm:p-5 rounded-3xl bg-[var(--surface)] border border-[var(--border)] space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-mono uppercase text-[var(--text-muted)]">
                <span>APK Installs &amp; Updates</span>
                <Smartphone className="w-4 h-4 text-emerald-400" />
              </div>
              <div className="text-2xl sm:text-3xl font-black text-[var(--text)] tabular-nums">
                {engagementSummary.apkDownloads.toLocaleString()}
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">Main &amp; Creator Android APKs</div>
            </div>

            <div className="p-4 sm:p-5 rounded-3xl bg-[var(--surface)] border border-[var(--border)] space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-mono uppercase text-[var(--text-muted)]">
                <span>Offline Song Saves</span>
                <HardDrive className="w-4 h-4 text-sky-400" />
              </div>
              <div className="text-2xl sm:text-3xl font-black text-[var(--text)] tabular-nums">
                {engagementSummary.offlineSaves.toLocaleString()}
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                {engagementSummary.totalCatalogTrackDownloads.toLocaleString()} lifetime catalog saves
              </div>
            </div>
          </div>

          {/* Channel + Device/Top Items Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-5 sm:p-6 rounded-3xl bg-[var(--surface)] border border-[var(--border)] space-y-4">
              <h3 className="text-sm font-bold font-heading text-[var(--text)] flex items-center justify-between">
                <span>Distribution Channels</span>
                <span className="text-[11px] font-mono text-[var(--text-muted)] tabular-nums">
                  {platformEvents.length} events
                </span>
              </h3>
              {engagementSummary.channelBreakdown.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                  No download or share activity recorded yet. Share https://lowervibemusic.web.app/download to see live data here.
                </p>
              ) : (
                <div className="space-y-3">
                  {engagementSummary.channelBreakdown.map((row) => {
                    const pct = Math.max(
                      6,
                      Math.round((row.count / Math.max(1, platformEvents.length)) * 100)
                    );
                    return (
                      <div key={row.channel} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-[var(--text)]">{row.label}</span>
                          <span className="font-mono font-bold text-[var(--accent-text)] tabular-nums">
                            {row.count}
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-[var(--surface-2)] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[var(--accent)]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="p-5 sm:p-6 rounded-3xl bg-[var(--surface)] border border-[var(--border)] space-y-5">
              <div className="space-y-3">
                <h3 className="text-sm font-bold font-heading text-[var(--text)]">Device Platforms</h3>
                {engagementSummary.platformBreakdown.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">Waiting for platform telemetry...</p>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5">
                    {engagementSummary.platformBreakdown.map((p) => (
                      <div
                        key={p.platform}
                        className="p-3 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] flex items-center justify-between gap-2"
                      >
                        <span className="text-xs font-semibold text-[var(--text)] truncate">
                          {p.platform}
                        </span>
                        <span className="text-xs font-mono font-black text-[var(--accent-text)] tabular-nums">
                          {p.count}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-3 pt-3 border-t border-[var(--border)]">
                <h3 className="text-sm font-bold font-heading text-[var(--text)]">
                  Top Downloaded &amp; Shared Items
                </h3>
                {engagementSummary.topTargets.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">No tracked items yet.</p>
                ) : (
                  <div className="space-y-2">
                    {engagementSummary.topTargets.map((item, idx) => (
                      <div
                        key={`${item.title}-${idx}`}
                        className="p-3 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[var(--text)] truncate">
                            {item.title}
                          </div>
                          <div className="text-[10px] font-mono text-[var(--text-muted)] uppercase">
                            {formatPlatformEventTargetLabel(item.targetType)}
                          </div>
                        </div>
                        <div className="text-right text-[11px] font-mono shrink-0 tabular-nums">
                          <div className="font-bold text-[var(--text)]">{item.total} total</div>
                          <div className="text-[10px] text-[var(--text-muted)]">
                            {item.downloads} dl · {item.shares} sh
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Search, Filters & Live Activity Table */}
          <div className="rounded-3xl bg-[var(--surface)] border border-[var(--border)] overflow-hidden">
            <div className="p-5 border-b border-[var(--border)] flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={engagementSearch}
                  onChange={(e) => setEngagementSearch(e.target.value)}
                  placeholder="Search song, app, platform, or channel..."
                  className="w-full pl-9 pr-4 py-2 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(['all', 'download', 'share'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setEngagementTypeFilter(mode)}
                    className={`min-h-[36px] px-3.5 rounded-xl text-xs font-bold capitalize cursor-pointer transition ${
                      engagementTypeFilter === mode
                        ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                        : 'bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    {mode === 'all' ? 'All Events' : mode === 'download' ? 'Downloads' : 'Shares'}
                  </button>
                ))}

                <select
                  value={engagementChannelFilter}
                  onChange={(e) => setEngagementChannelFilter(e.target.value)}
                  className="min-h-[36px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none"
                  aria-label="Filter by channel"
                >
                  <option value="all">All Channels</option>
                  {engagementSummary.channelBreakdown.map((c) => (
                    <option key={c.channel} value={c.channel}>
                      {c.label} ({c.count})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[var(--surface-2)] border-b border-[var(--border)] text-[10px] font-mono uppercase text-[var(--text-muted)]">
                    <th className="py-3 px-4">Time</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Channel</th>
                    <th className="py-3 px-4">Item Shared / Downloaded</th>
                    <th className="py-3 px-4">Device / Origin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {engagementSummary.filteredEvents.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-[var(--text-muted)]">
                        No matching download or share events found.
                      </td>
                    </tr>
                  ) : (
                    engagementSummary.filteredEvents.slice(0, 120).map((ev) => (
                      <tr key={ev.id} className="hover:bg-[var(--surface-2)]/60 transition">
                        <td className="py-3 px-4 font-mono text-[11px] text-[var(--text-muted)] whitespace-nowrap tabular-nums">
                          {(() => {
                            const d = new Date(ev.createdAt);
                            return Number.isNaN(d.getTime())
                              ? '—'
                              : d.toLocaleString([], {
                                  month: 'short',
                                  day: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                });
                          })()}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono font-bold uppercase ${
                              ev.type === 'download'
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : 'bg-[var(--accent)]/15 text-[var(--accent-text)]'
                            }`}
                          >
                            {ev.type}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-semibold text-[var(--text)] whitespace-nowrap">
                          {formatPlatformEventChannelLabel(ev.channel)}
                        </td>
                        <td className="py-3 px-4 min-w-[200px]">
                          <div className="font-semibold text-[var(--text)] truncate max-w-[280px]">
                            {ev.targetTitle || formatPlatformEventTargetLabel(ev.targetType)}
                          </div>
                          <div className="text-[10px] font-mono text-[var(--text-muted)] truncate max-w-[280px]">
                            {ev.url || formatPlatformEventTargetLabel(ev.targetType)}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-[11px] text-[var(--text-muted)] whitespace-nowrap">
                          <span>{ev.platform || 'Web'}</span>
                          {ev.isNativeApk && (
                            <span className="ml-1.5 text-[10px] font-mono text-[var(--accent-text)]">
                              · APK
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: UPLOAD SONG OR ALBUM */}
      {isUploadModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/75 backdrop-blur-sm overflow-y-auto animate-fadeIn">
          <div className="relative w-full max-w-3xl rounded-3xl bg-[var(--surface)] border border-[var(--border)] p-5 sm:p-7 shadow-2xl space-y-5 my-8">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <h2 className="text-xl sm:text-2xl font-black font-heading text-[var(--text)]">
                  {adminUploadMode === 'album' ? 'Upload Album / EP / Mixtape' : 'Upload Song'}
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Files upload directly to Firebase Storage and publish to the catalog.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsUploadModalOpen(false);
                  setAdminUploadMode('single');
                  resetUploadForm();
                }}
                className="p-2 rounded-full bg-[var(--surface-2)] text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--surface-2)] border border-[var(--border)]">
              <button
                type="button"
                onClick={() => setAdminUploadMode('single')}
                className={`min-h-[38px] px-4 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                  adminUploadMode === 'single'
                    ? 'bg-[var(--accent)] text-[var(--accent-contrast)] shadow-sm'
                    : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                <Music className="w-3.5 h-3.5" />
                <span>Single Track</span>
              </button>
              <button
                type="button"
                onClick={() => setAdminUploadMode('album')}
                className={`min-h-[38px] px-4 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                  adminUploadMode === 'album'
                    ? 'bg-[var(--accent)] text-[var(--accent-contrast)] shadow-sm'
                    : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                <Disc3 className="w-3.5 h-3.5" />
                <span>Album / EP / Mixtape</span>
              </button>
            </div>

            {adminUploadMode === 'album' ? (
              <AlbumUploadForm
                mode="admin"
                defaultRegion={selectedCountry || 'Global'}
                onSuccess={(album, savedTracks) => {
                  setIsUploadModalOpen(false);
                  setAdminUploadMode('single');
                  resetUploadForm();
                  showToast(`Published album "${album.title}" (${formatTotalDuration(sumTracksDurationSeconds(savedTracks))})!`);
                }}
                onCancel={() => {
                  setIsUploadModalOpen(false);
                  setAdminUploadMode('single');
                  resetUploadForm();
                }}
              />
            ) : (
            <form onSubmit={handleAdminUploadSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-mono font-bold text-[var(--text)] flex items-center justify-between">
                  <span>Audio file (.mp3, .wav, .m4a) *</span>
                  {extractedMeta && (
                    <span className="text-[var(--accent-text)] text-[10px]">
                      {extractedMeta.durationSeconds}s · {extractedMeta.fileSizeFormatted}
                    </span>
                  )}
                </label>
                <label className="relative flex flex-col items-center justify-center p-5 rounded-2xl border-2 border-dashed border-[var(--border-strong)] hover:border-[var(--accent)] bg-[var(--surface-2)] transition cursor-pointer">
                  <input
                    type="file"
                    accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac"
                    onChange={(e) => {
                      if (e.target.files?.[0]) handleAudioSelect(e.target.files[0]);
                    }}
                    className="sr-only"
                  />
                  <div className="flex flex-col items-center gap-2 text-center">
                    <FileAudio className="w-6 h-6 text-[var(--accent-text)]" />
                    {audioFile ? (
                      <div className="text-xs font-bold text-[var(--text)] truncate max-w-sm">
                        {audioFile.name} {isAnalyzingAudio ? '(Reading audio...)' : ''}
                      </div>
                    ) : (
                      <div className="text-xs text-[var(--text-muted)]">Click to choose an audio file (max 120MB)</div>
                    )}
                  </div>
                </label>

                <input
                  type="url"
                  value={audioStreamUrl}
                  onChange={(e) => setAudioStreamUrl(e.target.value)}
                  placeholder="Or paste an HTTPS audio file URL"
                  className="w-full px-3.5 py-2 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-mono font-bold text-[var(--text)]">Title *</label>
                  <input
                    type="text"
                    required
                    value={uploadTitle}
                    onChange={(e) => setUploadTitle(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-mono font-bold text-[var(--text)]">Artist name *</label>
                  <input
                    type="text"
                    required
                    value={uploadArtist}
                    onChange={(e) => setUploadArtist(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-mono font-bold text-[var(--text)]">Genre *</label>
                  <GenreSelectOrCustom
                    value={uploadGenre}
                    onChange={setUploadGenre}
                    onCustomGenreCreated={(name) => upsertGenre(name, { region: uploadRegion })}
                    className="flex-1 min-w-0 px-3 py-2.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-mono font-bold text-[var(--text)]">Country / Region *</label>
                  <RegionSelect
                    value={uploadRegion}
                    onChange={setUploadRegion}
                    className="w-full px-3 py-2.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-mono font-bold text-[var(--text)]">Mood (optional)</label>
                  <MoodSelectOrCustom
                    value={uploadMood}
                    onChange={setUploadMood}
                    className="w-full px-3 py-2.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-mono font-bold text-[var(--text)]">BPM</label>
                  <input
                    type="number"
                    min="40"
                    max="240"
                    placeholder="Auto"
                    value={uploadBpm || ''}
                    onChange={(e) => setUploadBpm(parseInt(e.target.value, 10) || 0)}
                    className="w-full px-3 py-2.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-mono font-bold text-[var(--text)]">Duration</label>
                  <input
                    type="text"
                    placeholder="Auto"
                    value={uploadDuration}
                    onChange={(e) => setUploadDuration(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-xs font-mono text-[var(--text)]"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-mono font-bold text-[var(--text)] block">
                  Cover artwork (Optional · Auto-uses LOWERVIBE icon if skipped)
                </label>
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)] cursor-pointer">
                    <ImageIcon className="w-4 h-4 text-[var(--text-muted)]" />
                    <span>{coverPreview ? 'Change Cover Image' : 'Upload Cover Image'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        if (e.target.files?.[0]) handleCoverSelect(e.target.files[0]);
                      }}
                      className="sr-only"
                    />
                  </label>
                  <img
                    src={coverPreview || LOWERVIBE_ICON_ARTWORK}
                    alt={coverPreview ? 'Cover preview' : 'Default LOWERVIBE icon cover'}
                    className="w-12 h-12 rounded-xl object-cover border border-[var(--border)]"
                  />
                </div>
                {coverWarning && (
                  <p className="text-[11px] text-amber-500 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{coverWarning}</span>
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-mono font-bold text-[var(--text)]">
                    Lyrics (Artist-written · Any language)
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    {isRecognizingAdminLyrics && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent-text)]">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>Syncing to beat...</span>
                      </span>
                    )}
                    {!isRecognizingAdminLyrics && uploadDetectedLanguage && (
                      <span className="text-[11px] font-mono text-[var(--accent-text)]">
                        Language: {uploadDetectedLanguage}
                      </span>
                    )}
                    {(audioFile || audioStreamUrl.trim().startsWith('https://')) && (
                      <button
                        type="button"
                        disabled={isRecognizingAdminLyrics}
                        onClick={() =>
                          void runAdminBeatSyncForLyrics(
                            audioFile,
                            audioStreamUrl.trim(),
                            extractedMeta?.durationSeconds || parseDurationInput(uploadDuration) || 0
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--accent)]/15 border border-[var(--accent)]/35 text-[11px] font-bold text-[var(--accent-text)] cursor-pointer disabled:opacity-50"
                      >
                        <Mic2 className="w-3 h-3" />
                        <span>Sync to beat</span>
                      </button>
                    )}
                    <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-[11px] font-semibold text-[var(--text)] cursor-pointer">
                      <AlignLeft className="w-3 h-3 text-[var(--accent-text)]" />
                      <span>Import .lrc / .txt</span>
                      <input
                        type="file"
                        accept=".lrc,.txt,text/plain"
                        className="sr-only"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          try {
                            const text = await file.text();
                            setUploadLyrics(text);
                          } catch (fileErr) {
                            console.warn('Could not read lyrics file:', fileErr);
                            showToast('Could not read that lyrics file. Use UTF-8 .lrc or .txt.');
                          }
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                </div>
                <textarea
                  rows={3}
                  value={uploadLyrics}
                  onChange={(e) => setUploadLyrics(e.target.value)}
                  placeholder="Write or paste the artist's real lyrics line by line, then click Sync to beat..."
                  className="w-full px-3.5 py-2 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-xs font-mono text-[var(--text)]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-mono font-bold text-[var(--text)]">Description</label>
                <textarea
                  rows={2}
                  value={uploadStory}
                  onChange={(e) => setUploadStory(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                />
              </div>

              <div className="space-y-2">
                {coverFile && (
                  <label className="flex items-center gap-2.5 px-3 py-2 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] cursor-pointer text-xs text-[var(--text)]">
                    <input
                      type="checkbox"
                      checked={artworkRightsChecked}
                      onChange={(e) => setArtworkRightsChecked(e.target.checked)}
                      className="accent-[var(--accent)]"
                    />
                    <span>This artwork has no other platform&apos;s logo and I own the rights *</span>
                  </label>
                )}

                <label className="flex items-center gap-2.5 px-3 py-2 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] cursor-pointer text-xs text-[var(--text)]">
                  <input
                    type="checkbox"
                    checked={announceNewRelease}
                    onChange={(e) => setAnnounceNewRelease(e.target.checked)}
                    className="accent-[var(--accent)]"
                  />
                  <span>Notify listeners about this release</span>
                </label>
              </div>

              {isUploading && (
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] font-mono text-[var(--accent-text)]">
                    <span>Uploading track &amp; artwork...</span>
                    <span>{uploadProgress}%</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-[var(--surface-2)] overflow-hidden">
                    <div className="h-full bg-[var(--accent)] transition-all" style={{ width: `${uploadProgress}%` }} />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsUploadModalOpen(false);
                    resetUploadForm();
                  }}
                  className="px-5 py-2.5 rounded-full bg-[var(--surface-2)] text-xs text-[var(--text)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isUploading || isAnalyzingAudio}
                  className="px-6 py-2.5 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold cursor-pointer flex items-center gap-2 disabled:opacity-50"
                >
                  <Upload className="w-4 h-4" />
                  <span>{isUploading ? 'Publishing...' : 'Publish Song'}</span>
                </button>
              </div>
            </form>
            )}
          </div>
        </div>
      )}

      {/* MODAL: REAL FIRESTORE USER INSPECTOR */}
      {selectedInspectUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm lv-backdrop-in"
          onClick={() => setSelectedInspectUser(null)}
        >
          <div
            role="dialog"
            aria-label="Firestore User Details"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-3xl bg-[var(--surface)] border border-[var(--border-strong)] shadow-2xl p-6 space-y-5 lv-modal-in max-h-[88vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <img
                  src={selectedInspectUser.avatar || DEFAULT_AVATAR_SVG}
                  alt={selectedInspectUser.name || 'User'}
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = DEFAULT_AVATAR_SVG;
                  }}
                  className="w-14 h-14 rounded-2xl object-cover border border-[var(--border)] shrink-0"
                />
                <div className="min-w-0">
                  <h3 className="text-lg font-black font-heading text-[var(--text)] truncate">
                    {selectedInspectUser.name || 'Unnamed User'}
                  </h3>
                  <p className="text-xs font-mono text-[var(--text-muted)] truncate">
                    @{selectedInspectUser.username || 'listener'} · {selectedInspectUser.role || 'listener'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedInspectUser(null)}
                aria-label="Close user inspector"
                className="w-9 h-9 rounded-xl bg-[var(--surface-2)] text-[var(--text-muted)] hover:text-[var(--text)] flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div className="p-3 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] space-y-0.5">
                <div className="text-[10px] font-mono uppercase text-[var(--text-muted)]">User ID</div>
                <div className="font-mono text-[11px] text-[var(--text)] break-all">{selectedInspectUser.id}</div>
              </div>
              <div className="p-3 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] space-y-0.5">
                <div className="text-[10px] font-mono uppercase text-[var(--text-muted)]">Account Status</div>
                <div className={`font-bold ${selectedInspectUser.isDeactivated ? 'text-[var(--danger)]' : 'text-[var(--accent-text)]'}`}>
                  {selectedInspectUser.isDeactivated
                    ? 'Deactivated'
                    : selectedInspectUser.emailVerified
                    ? 'Active & Email Verified'
                    : selectedInspectUser.phoneVerified
                    ? 'Active & Phone Verified'
                    : 'Active (Email Unverified)'}
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] space-y-0.5">
                <div className="text-[10px] font-mono uppercase text-[var(--text-muted)]">Email</div>
                <div className="text-[var(--text)] break-all">{selectedInspectUser.email || 'Not provided'}</div>
              </div>
              <div className="p-3 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] space-y-0.5">
                <div className="text-[10px] font-mono uppercase text-[var(--text-muted)] flex items-center gap-1">
                  <Phone className="w-3 h-3" />
                  <span>Phone Number</span>
                </div>
                <div className="text-[var(--text)]">{selectedInspectUser.phoneNumber || 'Not linked'}</div>
              </div>
              <div className="p-3 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] space-y-0.5">
                <div className="text-[10px] font-mono uppercase text-[var(--text-muted)] flex items-center gap-1">
                  <MapPin className="w-3 h-3" />
                  <span>Location</span>
                </div>
                <div className="text-[var(--text)]">
                  {[selectedInspectUser.city, selectedInspectUser.country].filter(Boolean).join(', ') || 'Not specified'}
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] space-y-0.5">
                <div className="text-[10px] font-mono uppercase text-[var(--text-muted)] flex items-center gap-1">
                  <Globe className="w-3 h-3" />
                  <span>Joined / Last Sync</span>
                </div>
                <div className="text-[var(--text)] font-mono text-[11px]">
                  {selectedInspectUser.createdAt
                    ? new Date(selectedInspectUser.createdAt).toLocaleDateString()
                    : '—'}{' '}
                  ·{' '}
                  {selectedInspectUser.updatedAt
                    ? new Date(selectedInspectUser.updatedAt).toLocaleDateString()
                    : '—'}
                </div>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] grid grid-cols-4 gap-2 text-center">
              <div>
                <div className="text-base font-black text-[var(--text)] tabular-nums">
                  {selectedInspectUser.likedTrackIds?.length || 0}
                </div>
                <div className="text-[10px] font-mono text-[var(--text-muted)]">Likes</div>
              </div>
              <div>
                <div className="text-base font-black text-[var(--text)] tabular-nums">
                  {selectedInspectUser.savedTrackIds?.length || 0}
                </div>
                <div className="text-[10px] font-mono text-[var(--text-muted)]">Saved</div>
              </div>
              <div>
                <div className="text-base font-black text-[var(--text)] tabular-nums">
                  {selectedInspectUser.followingArtistIds?.length || 0}
                </div>
                <div className="text-[10px] font-mono text-[var(--text-muted)]">Following</div>
              </div>
              <div>
                <div className="text-base font-black text-[var(--text)] tabular-nums">
                  {selectedInspectUser.playlists?.length || 0}
                </div>
                <div className="text-[10px] font-mono text-[var(--text-muted)]">Playlists</div>
              </div>
            </div>

            {selectedInspectUser.artistId && (
              <div className="p-3 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] flex items-center justify-between gap-2 text-xs">
                <div>
                  <span className="text-[var(--text-muted)]">Linked Artist Profile: </span>
                  <span className="font-bold text-[var(--text)]">{selectedInspectUser.artistId}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const id = selectedInspectUser.artistId!;
                    setSelectedInspectUser(null);
                    navigate(`/artists/${encodeURIComponent(id)}`);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-[var(--accent-text)] font-bold cursor-pointer"
                >
                  View Artist Page
                </button>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border)]">
              {selectedInspectUser.email !== PRIMARY_ADMIN_EMAIL ? (
                <button
                  type="button"
                  onClick={async () => {
                    const nextDeactivated = !selectedInspectUser.isDeactivated;
                    try {
                      await updateDoc(doc(db, 'users', selectedInspectUser.id), {
                        isDeactivated: nextDeactivated,
                        updatedAt: new Date().toISOString(),
                      });
                      setSelectedInspectUser((prev) =>
                        prev ? { ...prev, isDeactivated: nextDeactivated } : null
                      );
                      showToast(
                        nextDeactivated
                          ? `${selectedInspectUser.name || 'User'} deactivated.`
                          : `${selectedInspectUser.name || 'User'} reactivated.`
                      );
                    } catch (err) {
                      showToast(formatFirebaseError(err));
                    }
                  }}
                  className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                    selectedInspectUser.isDeactivated
                      ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                      : 'bg-[var(--danger)]/15 text-[var(--danger)] border border-[var(--danger)]/40'
                  }`}
                >
                  {selectedInspectUser.isDeactivated ? 'Reactivate Account' : 'Deactivate Account'}
                </button>
              ) : (
                <span className="text-xs font-mono text-[var(--accent-text)]">Primary Administrator</span>
              )}
              <button
                type="button"
                onClick={() => setSelectedInspectUser(null)}
                className="px-4 py-2 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs font-bold text-[var(--text)] cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
