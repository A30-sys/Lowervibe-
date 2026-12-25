import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Battery,
  BatteryCharging,
  Bell,
  Bug,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Disc3,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  HardDrive,
  Headphones,
  Heart,
  HelpCircle,
  Image as ImageIcon,
  KeyRound,
  Link2,
  ListMusic,
  LogOut,
  Mail,
  MapPin,
  MessageSquare,
  Monitor,
  Moon,
  Music,
  Palette,
  Play,
  RefreshCw,
  Search,
  Share2,
  Shield,
  Sliders,
  Smartphone,
  Star,
  Sun,
  Trash2,
  Upload,
  User as UserIcon,
  Users,
  Volume2,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import { LEGAL_CONFIG } from '../../config/legalConfig';
import { useAuth } from '../../context/AuthContext';
import { useAudio } from '../../context/AudioContext';
import { useLanguage } from '../../context/LanguageContext';
import { useNotifications } from '../../context/NotificationContext';
import { useRouter } from '../../context/RouterContext';
import { useTheme } from '../../context/ThemeContext';
import { AudioQualityPreference } from '../../context/AudioContext';
import { AnimatedReminderIcon } from '../common/AnimatedReminderIcon';
import { COUNTRIES_LIST } from '../../data/regions';
import { setBatterySaverMode, useBatterySaver } from '../../utils/batterySaver';
import {
  clearOfflineCache,
  getOfflineCacheStats,
  OfflineCacheStats,
  removeTrackOfflineCache,
} from '../../services/audioStorage';
import { PRIMARY_ADMIN_EMAIL, updateUserProfileFields } from '../../services/authService';
import {
  getDeviceDetectorInfo,
  sendLowervibeServiceEmail,
  sendSignupOtpEmail,
  sendSignupWelcomeEmail,
  triggerLoginDetector,
  verifySignupOtpCode,
} from '../../services/emailService';
import {
  deleteUploadedStoragePaths,
  uploadCompressedAvatar,
  uploadCompressedCoverBanner,
} from '../../services/uploadService';
import { getShortArtistShareUrl, getTrustedShareOrigin } from '../../utils/shareLinks';
import { EqPreset } from '../../types';
import { DEFAULT_ARTWORK_SVG, DEFAULT_AVATAR_SVG, DEFAULT_BANNER_SVG } from '../../utils/artworkFallback';
import { playNotificationSound } from '../../utils/notificationSound';
import { CURRENT_WEB_RELEASE_VERSION_NAME } from '../../utils/apkUpdateState';
import {
  DetectedLocation,
  detectRealDeviceLocation,
  getSavedDetectedLocation,
} from '../../services/locationService';
import {
  cancelNativeOfflineReminder,
  getInstalledNativeAppVersionName,
  getNativeOfflineReminderConfig,
  getNativePermissionStatus,
  isRunningInsideNativeAndroidApk,
  requestLocationPermission,
  requestMediaUploadPermissions,
  requestNativeLockScreenPermissions,
  scheduleNativeOfflineReminder,
} from '../../services/nativeAndroidBridge';
import { sumTracksDurationSeconds } from '../../utils/formatters';
import { triggerAppUpdateCheckModal } from '../AppUpdateModal';
import { triggerPostUpdateGuideModal } from '../../utils/apkUpdateState';
import { openPwaInstallPrompt } from '../../utils/pwaManifest';
import { LowerVibeLogo } from '../brand/LowerVibeLogo';
import { CatalogRuntimeBadge } from '../common/CatalogRuntimeBadge';
import { SafeImage } from '../SafeImage';

function maskEmailAddress(email?: string): string {
  if (!email || !email.includes('@')) return 'Not added';
  const [local, domain] = email.split('@');
  if (local.length <= 2) return `${local[0] || '*'}***@${domain}`;
  return `${local[0]}***${local[local.length - 1]}@${domain}`;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function getHelpTopics() {
  return [
    {
      q: 'How do I upload my music to LOWERVIBE?',
      a: 'Tap "Become an artist" in Creator Tools (or open Studio if you are already an artist), pick an audio file (MP3, WAV, FLAC, or M4A) and a square cover image (at least 1400×1400 px), then publish.',
    },
    {
      q: 'Why does cover art need to be square and at least 1400×1400?',
      a: 'Clean square high-resolution artwork prevents blurry thumbnails across phones, TVs, and share cards, and avoids cut-off text or third-party app banners.',
    },
    {
      q: 'How do plays and likes count?',
      a: 'Every play counts only after 30+ seconds of real listening and is deduplicated per listener every 30 minutes. Likes are 1 per signed-in listener.',
    },
    {
      q: 'When can artists earn money and withdraw?',
      a: 'Monetization unlocks only after you meet the catalog, plays, and follower requirements in Studio → Monetization and an admin approves your request. Self-plays never earn revenue.',
    },
    {
      q: 'What payout methods are supported?',
      a: 'Approved artists can add Airtel Money (+265 99/98), TNM Mpamba (+265 88/89), or global USDT (TRC-20 / BEP-20). Newly added methods have a 24-hour security hold.',
    },
    {
      q: 'Why is the minimum withdrawal 20,000 MWK?',
      a: 'Mobile money and transfer fees make smaller payouts costly. Keeping the minimum at 20,000 MWK protects artist net earnings.',
    },
    {
      q: 'Can I listen offline without mobile data?',
      a: 'Yes. Tap Download on any downloadable track to save it in your device storage. You can manage or clear downloaded files anytime under Data & Storage.',
    },
    {
      q: 'How often can I change my @username?',
      a: 'You can update your @username once every 30 days to keep artist links and mentions stable.',
    },
    {
      q: 'What happens when I turn on Data Saver?',
      a: 'Data Saver switches streaming to lower-bandwidth bitrate (~0.6 MB/min) to help stretch your mobile data plan anywhere in the world.',
    },
    {
      q: 'How do I verify my email or link Google?',
      a: 'Check your inbox for our verification link (remember Spam/Promotions), or link Google under Account → Linked sign-in methods.',
    },
    {
      q: 'How do I report stolen music or copyright infringement?',
      a: 'Open the three-dot menu on any track or artist and tap Report, or review our Copyright Policy at /copyright.',
    },
    {
      q: 'Can I export or delete my personal data?',
      a: 'Yes. Go to Privacy & Safety → Download my account data, or delete your account anytime under Account → Danger zone.',
    },
  ];
}

export const AccountView: React.FC = () => {
  const {
    currentUser,
    isAdmin,
    isArtist,
    isGuestMode,
    firebaseProviders,
    emailVerified,
    userSettings,
    updateUserSettings,
    updateCurrentUser,
    updateHandleWithCooldown,
    requireReauth,
    changePassword,
    linkGoogle,
    unlinkProvider,
    signOutOtherSessions,
    deleteAccount,
    requestLogout,
    resendVerification,
    refreshEmailVerification,
    refreshUserProfile,
    openAuthGateModal,
  } = useAuth();

  const {
    tracks,
    artists,
    savedTrackIds,
    playHistory,
    clearHistory,
    audioQuality,
    effectiveAudioQuality,
    effectiveBitrateKbps,
    estimatedMbPerMinute,
    setAudioQuality,
    setCrossfadeSeconds,
    setEqPreset,
    submitSupportTicket,
    submitContentReportRecord,
    setSelectedCountry,
    playTrack,
  } = useAudio();

  const [detectedLoc, setDetectedLoc] = useState<DetectedLocation | null>(() =>
    getSavedDetectedLocation()
  );
  const [locBusy, setLocBusy] = useState(false);
  const [reminderEnabled, setReminderEnabled] = useState<boolean>(() => {
    const cfg = getNativeOfflineReminderConfig();
    return cfg ? cfg.enabled : true;
  });
  const [reminderHours, setReminderHours] = useState<number>(() => {
    const cfg = getNativeOfflineReminderConfig();
    return cfg ? cfg.delayHours : 6;
  });

  useEffect(() => {
    const onLoc = (e: Event) => {
      const detail = (e as CustomEvent<DetectedLocation>).detail;
      if (detail?.country) setDetectedLoc(detail);
    };
    window.addEventListener('lowervibe:location-updated', onLoc);
    return () => window.removeEventListener('lowervibe:location-updated', onLoc);
  }, []);

  const {
    fcmStatus,
    fcmError,
    hasVapidKey,
    enablePushNotifications,
    disablePushNotifications,
  } = useNotifications();

  const { navigate } = useRouter();
  const { themeMode, setThemeMode } = useTheme();
  const { language, setLanguage, t } = useLanguage();
  const batterySaver = useBatterySaver();

  const [toast, setToast] = useState<{ text: string; type: 'ok' | 'err' } | null>(null);
  const showNotice = (text: string, type: 'ok' | 'err' = 'ok') => {
    setToast({ text, type });
    window.setTimeout(() => setToast(null), 4200);
  };

  // Profile Edit State
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [editName, setEditName] = useState(currentUser?.name || '');
  const [editUsername, setEditUsername] = useState(currentUser?.username || '');
  const [editBio, setEditBio] = useState(currentUser?.bio || '');
  const [editCity, setEditCity] = useState(currentUser?.city || '');
  const [editCountry, setEditCountry] = useState(currentUser?.country || 'Global');
  const [editGender, setEditGender] = useState<'' | 'male' | 'female' | 'non-binary' | 'prefer_not_to_say'>(
    currentUser?.gender || ''
  );
  const [editAge, setEditAge] = useState<string>(
    typeof currentUser?.age === 'number' ? String(currentUser.age) : ''
  );
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Avatar & Cover Photo Uploads
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [isUploadingCover, setIsUploadingCover] = useState(false);
  const [avatarProgress, setAvatarProgress] = useState(0);
  const [coverProgress, setCoverProgress] = useState(0);
  const [optimisticAvatar, setOptimisticAvatar] = useState<string | null>(null);
  const [optimisticCover, setOptimisticCover] = useState<string | null>(null);

  // Email reveal & Change Password
  const [emailRevealed, setEmailRevealed] = useState(false);
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  // Account-level OTP Email Verification & Login Detector
  const [accountOtpCode, setAccountOtpCode] = useState('');
  const [isVerifyingAccountOtp, setIsVerifyingAccountOtp] = useState(false);
  const [accountOtpPreviewUrl, setAccountOtpPreviewUrl] = useState<string | null>(null);
  const [isTestingLoginAlert, setIsTestingLoginAlert] = useState(false);
  const [loginAlertFeedback, setLoginAlertFeedback] = useState<{
    text: string;
    previewUrl?: string | null;
    isError?: boolean;
  } | null>(null);
  const currentDeviceInfo = useMemo(() => getDeviceDetectorInfo(), []);

  // Danger zone delete account & clear history inline confirm
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

  // Offline Cache Drawer
  const [offlineStats, setOfflineStats] = useState<OfflineCacheStats>({ totalBytes: 0, count: 0, entries: [] });
  const [isManageDownloadsOpen, setIsManageDownloadsOpen] = useState(false);
  const [confirmClearCache, setConfirmClearCache] = useState(false);

  // Accordion sections state (default open Account & Playback)
  const [openSection, setOpenSection] = useState<string>('account');

  // Support & About Modals
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [helpQuery, setHelpQuery] = useState('');
  const [isSupportOpen, setIsSupportOpen] = useState(false);
  const [supportSubject, setSupportSubject] = useState('');
  const [supportCategory, setSupportCategory] = useState<'account' | 'playback' | 'uploads' | 'payouts' | 'other'>('account');
  const [supportMessage, setSupportMessage] = useState('');
  const [isSendingSupport, setIsSendingSupport] = useState(false);

  const [isBugOpen, setIsBugOpen] = useState(false);
  const [bugSummary, setBugSummary] = useState('');
  const [bugDetails, setBugDetails] = useState('');
  const [isSendingBug, setIsSendingBug] = useState(false);

  const [isLicensesOpen, setIsLicensesOpen] = useState(false);
  const [isRateOpen, setIsRateOpen] = useState(false);
  const [ratingStars, setRatingStars] = useState(5);
  const [ratingFeedback, setRatingFeedback] = useState('');

  useEffect(() => {
    if (currentUser) {
      setEditName(currentUser.name || '');
      setEditUsername(currentUser.username || '');
      setEditBio(currentUser.bio || '');
      setEditCity(currentUser.city || '');
      setEditCountry(currentUser.country || 'Global');
      setEditGender(currentUser.gender || '');
      setEditAge(typeof currentUser.age === 'number' ? String(currentUser.age) : '');
    }
  }, [currentUser?.id, currentUser?.gender, currentUser?.age]);

  // Anchor scroll support (#privacy-data, #danger-zone)
  useEffect(() => {
    const hash = window.location.hash;
    if (hash === '#privacy-data') {
      setOpenSection('privacy');
      setTimeout(() => document.getElementById('privacy-data')?.scrollIntoView({ behavior: 'smooth' }), 100);
    } else if (hash === '#danger-zone') {
      setOpenSection('account');
      setTimeout(() => document.getElementById('danger-zone')?.scrollIntoView({ behavior: 'smooth' }), 100);
    }
  }, []);

  const refreshCacheStats = async () => {
    const stats = await getOfflineCacheStats();
    setOfflineStats(stats);
  };

  useEffect(() => {
    refreshCacheStats();
  }, [savedTrackIds.length]);

  const linkedArtist = useMemo(() => {
    if (!currentUser?.artistId) return null;
    return artists.find((a) => a.id === currentUser.artistId) || null;
  }, [artists, currentUser?.artistId]);

  const myPlaylistsCount = currentUser?.playlists?.length || 0;
  const followingCount = currentUser?.followingArtistIds?.length || 0;
  const followersCount = linkedArtist?.followersCount || 0;

  const helpTopics = useMemo(() => getHelpTopics(), []);

  const filteredHelpTopics = useMemo(() => {
    const q = helpQuery.trim().toLowerCase();
    if (!q) return helpTopics;
    return helpTopics.filter(
      (item) => item.q.toLowerCase().includes(q) || item.a.toLowerCase().includes(q)
    );
  }, [helpQuery, helpTopics]);

  // Handlers
  const handleAvatarUpload = async (file: File) => {
    if (!currentUser) return;
    setIsUploadingAvatar(true);
    setAvatarProgress(10);
    let localPreview: string | null = null;
    try {
      const uploaded = await uploadCompressedAvatar({
        userId: currentUser.id,
        file,
        onPreviewReady: (previewUrl) => {
          localPreview = previewUrl;
          setOptimisticAvatar(previewUrl);
        },
        onProgress: (snap) => setAvatarProgress(snap.percent),
      });
      const oldPath = currentUser.storageAvatarPath;
      const saveRes = await updateCurrentUser({
        avatar: uploaded.downloadUrl,
        storageAvatarPath: uploaded.storagePath,
      });
      if (!saveRes.success) {
        await deleteUploadedStoragePaths([uploaded.storagePath]).catch(() => {});
        setOptimisticAvatar(null);
        showNotice(
          saveRes.error || ('Could not save new profile photo.'),
          'err'
        );
        return;
      }
      if (oldPath && oldPath !== uploaded.storagePath) {
        deleteUploadedStoragePaths([oldPath]).catch(() => {});
      }
      setOptimisticAvatar(null);
      showNotice('Profile photo updated.');
    } catch (err) {
      setOptimisticAvatar(null);
      showNotice(
        err instanceof Error ? err.message : 'Could not upload profile photo.',
        'err'
      );
    } finally {
      if (localPreview) URL.revokeObjectURL(localPreview);
      setIsUploadingAvatar(false);
      setAvatarProgress(0);
    }
  };

  const handleCoverPhotoUpload = async (file: File) => {
    if (!currentUser) return;
    setIsUploadingCover(true);
    setCoverProgress(10);
    let localPreview: string | null = null;
    try {
      const uploaded = await uploadCompressedCoverBanner({
        userId: currentUser.id,
        file,
        onPreviewReady: (previewUrl) => {
          localPreview = previewUrl;
          setOptimisticCover(previewUrl);
        },
        onProgress: (snap) => setCoverProgress(snap.percent),
      });
      const oldPath = currentUser.storageBannerPath;
      const saveRes = await updateCurrentUser({
        banner: uploaded.downloadUrl,
        storageBannerPath: uploaded.storagePath,
      });
      if (!saveRes.success) {
        await deleteUploadedStoragePaths([uploaded.storagePath]).catch(() => {});
        setOptimisticCover(null);
        showNotice(
          saveRes.error || ('Could not save cover photo.'),
          'err'
        );
        return;
      }
      if (oldPath && oldPath !== uploaded.storagePath) {
        deleteUploadedStoragePaths([oldPath]).catch(() => {});
      }
      setOptimisticCover(null);
      showNotice('Cover photo updated.');
    } catch (err) {
      setOptimisticCover(null);
      showNotice(
        err instanceof Error ? err.message : 'Could not upload cover photo.',
        'err'
      );
    } finally {
      if (localPreview) URL.revokeObjectURL(localPreview);
      setIsUploadingCover(false);
      setCoverProgress(0);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    const cleanName = editName.trim();
    if (cleanName.length < 2) {
      showNotice(
        'Display name must be at least 2 characters.',
        'err'
      );
      return;
    }

    const parsedAge = editAge.trim() ? Math.floor(Number(editAge)) : undefined;
    if (editAge.trim() && (!Number.isFinite(parsedAge) || (parsedAge as number) < 13 || (parsedAge as number) > 120)) {
      showNotice('Age must be between 13 and 120.', 'err');
      return;
    }

    setIsSavingProfile(true);
    try {
      const cleanedTargetHandle = editUsername.replace(/^@/, '').trim().toLowerCase();
      if (cleanedTargetHandle && cleanedTargetHandle !== currentUser.username) {
        const res = await updateHandleWithCooldown(cleanedTargetHandle);
        if (!res.success) {
          showNotice(res.error || ('Could not update @username.'), 'err');
          setIsSavingProfile(false);
          return;
        }
      }

      const saveRes = await updateCurrentUser({
        name: cleanName,
        bio: editBio.trim().slice(0, 500),
        city: editCity.trim(),
        country: editCountry || 'Global',
        ...(editGender ? { gender: editGender } : {}),
        ...(typeof parsedAge === 'number' ? { age: parsedAge } : {}),
      });
      if (!saveRes.success) {
        showNotice(
          saveRes.error || ('Could not save profile changes.'),
          'err'
        );
        return;
      }
      setSelectedCountry(editCountry || 'Global');
      setIsEditingProfile(false);
      showNotice('Profile saved.');
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Could not save profile changes.',
        'err'
      );
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleRevealEmail = async () => {
    if (emailRevealed) {
      setEmailRevealed(false);
      return;
    }
    const ok = await requireReauth(
      'Confirm it is you to view your full email address.'
    );
    if (ok) {
      setEmailRevealed(true);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      showNotice(
        'New password must be at least 8 characters.',
        'err'
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      showNotice('Passwords do not match.', 'err');
      return;
    }

    const ok = await requireReauth(
      'Confirm your current sign-in before changing your password.'
    );
    if (!ok) return;

    setIsChangingPassword(true);
    const res = await changePassword(newPassword);
    setIsChangingPassword(false);
    if (res.success) {
      setNewPassword('');
      setConfirmPassword('');
      setIsChangePasswordOpen(false);
      showNotice('Password updated.');
    } else {
      showNotice(res.error || ('Could not update password.'), 'err');
    }
  };

  const handleDeleteAccountConfirm = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') return;
    const ok = await requireReauth(
      'Confirm your identity before permanently deleting your account.'
    );
    if (!ok) return;

    setIsDeletingAccount(true);
    const res = await deleteAccount();
    setIsDeletingAccount(false);
    if (res.success) {
      setIsDeleteModalOpen(false);
      navigate('/');
    } else {
      showNotice(res.error || ('Could not delete account.'), 'err');
    }
  };

  const handleDownloadMyData = () => {
    if (!currentUser) return;
    const payload = {
      exportedAt: new Date().toISOString(),
      account: {
        id: currentUser.id,
        name: currentUser.name,
        username: currentUser.username,
        email: currentUser.email,
        country: currentUser.country,
        city: currentUser.city,
        role: currentUser.role,
        termsAcceptedAt: currentUser.termsAcceptedAt,
      },
      settings: userSettings,
      likedTrackIds: currentUser.likedTrackIds,
      followingArtistIds: currentUser.followingArtistIds,
      playlists: currentUser.playlists,
      listeningHistory: playHistory.map((h) => ({
        trackId: h.trackId,
        title: h.track.title,
        artistName: h.track.artistName,
        playedAt: h.playedAt,
        listenedSeconds: h.listenedDurationSeconds,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lowervibe-data-${currentUser.username || 'export'}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showNotice('Your data export is downloading.');
  };

  const handleRequestPushPermission = async (key: keyof typeof userSettings.notifications, nextVal: boolean) => {
    await updateUserSettings({ notifications: { [key]: nextVal } });
    if (nextVal && fcmStatus !== 'registered') {
      const res = await enablePushNotifications();
      if (res.ok) {
        showNotice(t('fcm_push_active', 'Lock-screen alerts active'));
      } else if (res.error) {
        showNotice(res.error, 'err');
      }
    }
  };

  const handleSendSupport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supportSubject.trim() || !supportMessage.trim()) return;
    setIsSendingSupport(true);
    const cleanSubject = supportSubject.trim();
    const cleanMessage = supportMessage.trim();
    const res = await submitSupportTicket({
      subject: cleanSubject,
      category: supportCategory,
      message: cleanMessage,
    });
    if (res.success && currentUser?.email) {
      void sendLowervibeServiceEmail({
        toEmail: PRIMARY_ADMIN_EMAIL,
        template: {
          templateId: 'support_contact',
          recipientName: 'LOWERVIBE Support',
          recipientEmail: currentUser.email,
          senderName: currentUser.name,
          language,
          subjectLine: `[${supportCategory}] ${cleanSubject}`,
          supportCategory,
          messageBody: cleanMessage,
          ctaUrl: '/admin',
        },
      });
    }
    setIsSendingSupport(false);
    if (res.success) {
      setSupportSubject('');
      setSupportMessage('');
      setIsSupportOpen(false);
      showNotice('Support request sent. We will reply by email.');
    } else {
      showNotice(res.error || ('Could not send request.'), 'err');
    }
  };

  const handleSendBugReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bugSummary.trim()) return;
    setIsSendingBug(true);
    const res = await submitContentReportRecord({
      type: 'bug_report',
      reason: bugSummary.trim(),
      details: bugDetails.trim(),
    });
    setIsSendingBug(false);
    if (res.success) {
      setBugSummary('');
      setBugDetails('');
      setIsBugOpen(false);
      showNotice('Bug report received. Thank you.');
    } else {
      showNotice(res.error || ('Could not submit bug report.'), 'err');
    }
  };

  const handleShareProfile = () => {
    if (!currentUser) return;
    const shareUrl = currentUser.artistId
      ? getShortArtistShareUrl({ id: currentUser.artistId })
      : `${getTrustedShareOrigin()}/account`;
    if (navigator.share) {
      navigator.share({ title: `${currentUser.name} on LOWERVIBE`, url: shareUrl }).catch(() => {});
    } else {
      navigator.clipboard?.writeText(shareUrl);
      showNotice('Profile link copied.');
    }
  };

  // Guest state screen (clean sign in CTA + Appearance/Language preferences still work!)
  if (!currentUser) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-6 pb-6 space-y-6">
        <div className="rounded-[24px] bg-[var(--surface)] border border-[var(--border)] p-6 sm:p-8 text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] flex items-center justify-center mx-auto text-[var(--accent-text)]">
            <UserIcon className="w-8 h-8" />
          </div>
          <div className="space-y-1">
            <h1 className="text-2xl font-extrabold tracking-tight text-[var(--text)]">
              {isGuestMode ? t('browsing_as_guest') : t('sign_in_profile')}
            </h1>
            <p className="text-sm text-[var(--text-muted)] max-w-md mx-auto">
              {t('guest_profile_sub')}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="px-6 py-3 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] font-bold text-sm hover:brightness-95 transition cursor-pointer"
            >
              {t('sign_in')}
            </button>
            <button
              type="button"
              onClick={() => navigate('/register')}
              className="px-6 py-3 rounded-full bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] font-semibold text-sm hover:opacity-90 transition cursor-pointer"
            >
              {t('create_account')}
            </button>
          </div>
        </div>

        {/* Appearance & Language for guests */}
        <div className="rounded-[20px] bg-[var(--surface)] border border-[var(--border)] p-5 space-y-4">
          <h2 className="text-sm font-bold text-[var(--text)]">{t('appearance_language')}</h2>
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 'system' as const, label: 'System' },
              { id: 'light' as const, label: 'Light' },
              { id: 'dark' as const, label: 'Dark' },
            ].map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => {
                  setThemeMode(mode.id);
                  updateUserSettings({ appearance: { theme: mode.id } });
                }}
                className={`py-2.5 px-3 rounded-xl border text-xs font-semibold cursor-pointer transition ${
                  themeMode === mode.id
                    ? 'bg-[var(--accent)] text-[var(--accent-contrast)] border-transparent font-bold'
                    : 'bg-[var(--surface-2)] text-[var(--text)] border-[var(--border)]'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const hasPasswordProvider = firebaseProviders.includes('password');
  const hasGoogleProvider = firebaseProviders.includes('google.com');

  const handleCooldownDays = currentUser.handleUpdatedAt
    ? Math.max(
        0,
        Math.ceil(30 - (Date.now() - new Date(currentUser.handleUpdatedAt).getTime()) / (1000 * 60 * 60 * 24))
      )
    : 0;

  return (
    <div className="max-w-4xl mx-auto px-4 py-4 pb-6 space-y-6 animate-fadeIn">
      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed top-20 right-4 z-50 px-4 py-3 rounded-2xl border shadow-xl text-xs font-semibold flex items-center gap-2 ${
            toast.type === 'err'
              ? 'bg-[var(--surface)] border-[var(--danger)] text-[var(--danger)]'
              : 'bg-[var(--surface)] border-[var(--border-strong)] text-[var(--text)]'
          }`}
        >
          {toast.type === 'err' ? <AlertCircle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 text-[var(--accent-text)] shrink-0" />}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Email Verification Prompt if unverified */}
      {!emailVerified && currentUser.email && (
        <div className="p-4 rounded-2xl bg-[var(--surface)] border border-amber-500/40 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <Mail className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-bold text-[var(--text)]">
                  {'Verify your email address'}
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {`Enter your 6-digit security code or open the link sent to ${maskEmailAddress(currentUser.email)}.`}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <button
                type="button"
                onClick={async () => {
                  const res = await refreshEmailVerification();
                  showNotice(
                    res.verified
                      ? 'Email verified!'
                      : 'Not verified yet. Open the link or enter your 6-digit code below.'
                  );
                }}
                className="px-3 py-1.5 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold cursor-pointer"
              >
                {'I verified'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  const [fbRes, otpRes] = await Promise.all([
                    resendVerification(),
                    sendSignupOtpEmail({
                      email: currentUser.email,
                      recipientName: currentUser.name,
                      language: 'en',
                    }),
                  ]);
                  if (otpRes.ok && otpRes.mode === 'smtp') {
                    setAccountOtpPreviewUrl(null);
                    showNotice(
                      `6-digit verification code sent directly to ${currentUser.email}.`
                    );
                  } else if (otpRes.ok && otpRes.mode === 'ethereal_free' && otpRes.previewUrl) {
                    setAccountOtpPreviewUrl(otpRes.previewUrl);
                    showNotice(
                      'Custom SMTP is not connected yet — open the preview link below for your code.'
                    );
                  } else if (fbRes.success && !fbRes.customSmtpHandled) {
                    showNotice('Verification link sent to your email.');
                  } else {
                    showNotice(
                      otpRes.error ||
                        fbRes.error ||
                        ('Could not send verification email.'),
                      'err'
                    );
                  }
                }}
                className="px-3 py-1.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] text-xs font-semibold cursor-pointer"
              >
                {'Send Code & Link'}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border)]">
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={accountOtpCode}
              onChange={(e) => setAccountOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder={'6-digit code'}
              aria-label="6-digit email verification code"
              className="w-36 px-3 py-1.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs font-mono tracking-widest text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
            />
            <button
              type="button"
              disabled={isVerifyingAccountOtp || accountOtpCode.length !== 6}
              onClick={async () => {
                setIsVerifyingAccountOtp(true);
                const verifyRes = await verifySignupOtpCode({
                  email: currentUser.email,
                  code: accountOtpCode,
                });
                if (!verifyRes.verified) {
                  setIsVerifyingAccountOtp(false);
                  showNotice(verifyRes.error || ('Invalid or expired code.'), 'err');
                  return;
                }
                await updateUserProfileFields(currentUser.id, { emailVerified: true });
                await refreshUserProfile().catch(() => false);
                void sendSignupWelcomeEmail({
                  recipientName: currentUser.name,
                  language: 'en',
                });
                setAccountOtpCode('');
                setAccountOtpPreviewUrl(null);
                setIsVerifyingAccountOtp(false);
                showNotice('Email verified!');
              }}
              className="px-3.5 py-1.5 rounded-xl bg-[var(--surface-2)] border border-[var(--accent)]/40 hover:border-[var(--accent)] text-xs font-bold text-[var(--accent-text)] cursor-pointer disabled:opacity-40"
            >
              {isVerifyingAccountOtp ? ('Verifying...') : 'Verify Code'}
            </button>
            {accountOtpPreviewUrl && (
              <a
                href={accountOtpPreviewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-text)] hover:underline ml-auto"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{'Open inbox preview'}</span>
              </a>
            )}
          </div>
        </div>
      )}

      {/* TOP PROFILE CARD */}
      <section className="rounded-[26px] bg-[var(--surface)] border border-[var(--border)] overflow-hidden shadow-sm">
        {/* User Cover Banner + Upload Button */}
        <div className="relative h-36 sm:h-48 lg:h-52 w-full bg-[var(--surface-2)] border-b border-[var(--border)] overflow-hidden">
          <SafeImage
            src={
              optimisticCover ||
              (currentUser.banner && currentUser.banner !== DEFAULT_BANNER_SVG
                ? currentUser.banner
                : DEFAULT_BANNER_SVG)
            }
            alt={`${currentUser.name} cover`}
            fallbackSrc={DEFAULT_BANNER_SVG}
            referrerPolicy="no-referrer"
            containerClassName="w-full h-full"
            className="w-full h-full object-cover"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/55 via-black/15 to-transparent"
          />
          <button
            type="button"
            onClick={() => coverInputRef.current?.click()}
            disabled={isUploadingCover}
            className="absolute top-3.5 right-3.5 z-20 min-h-[40px] px-3.5 rounded-xl bg-[var(--surface)]/90 backdrop-blur-md border border-[var(--border-strong)] text-xs font-semibold text-[var(--text)] flex items-center gap-1.5 shadow-md cursor-pointer hover:border-[var(--accent)] transition disabled:opacity-60"
          >
            {isUploadingCover ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-[var(--accent-text)]" />
            ) : (
              <ImageIcon className="w-3.5 h-3.5 text-[var(--accent-text)]" />
            )}
            <span>
              {isUploadingCover
                ? `Uploading ${coverProgress}%`
                : 'Upload cover'}
            </span>
          </button>
          <input
            ref={coverInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleCoverPhotoUpload(file);
              e.target.value = '';
            }}
          />
        </div>

        <div className="px-5 sm:px-7 pb-6 pt-0 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end gap-4 sm:gap-5">
            {/* Avatar Upload Control cleanly anchored across banner edge */}
            <div className="relative w-24 h-24 sm:w-28 sm:h-28 shrink-0 -mt-12 sm:-mt-14 z-20">
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                disabled={isUploadingAvatar}
                aria-label="Change profile photo"
                className="relative w-full h-full rounded-2xl overflow-visible border-4 border-[var(--surface)] bg-[var(--surface-2)] shadow-xl group cursor-pointer block"
              >
                <div className="w-full h-full rounded-xl overflow-hidden">
                  <SafeImage
                    src={optimisticAvatar || currentUser.avatar || DEFAULT_AVATAR_SVG}
                    alt={currentUser.name}
                    fallbackSrc={DEFAULT_AVATAR_SVG}
                    referrerPolicy="no-referrer"
                    containerClassName="w-full h-full"
                    className="w-full h-full object-cover"
                  />
                </div>
                {isUploadingAvatar && (
                  <span className="absolute inset-0 z-20 rounded-xl bg-black/60 text-white flex flex-col items-center justify-center text-[10px] font-bold">
                    <RefreshCw className="w-4 h-4 animate-spin mb-0.5" />
                    <span>{avatarProgress}%</span>
                  </span>
                )}
                <span
                  aria-hidden="true"
                  className="absolute -bottom-1.5 -right-1.5 z-20 w-8 h-8 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] flex items-center justify-center shadow-md border-2 border-[var(--surface)]"
                >
                  {isUploadingAvatar ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Camera className="w-3.5 h-3.5" />
                  )}
                </span>
              </button>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleAvatarUpload(file);
                  e.target.value = '';
                }}
              />
            </div>

            {/* Clean Unboxed Identity Lockup */}
            <div className="flex-1 min-w-0 space-y-1 sm:pt-3">
              <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[var(--accent-text)] font-bold">
                {isAdmin ? t('admin') : isArtist ? t('artist') : t('listener')} · @{currentUser.username}
              </div>
              <h1 className="text-2xl sm:text-3xl font-black font-heading text-[var(--text)] truncate">
                {currentUser.name}
              </h1>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--text-muted)]">
                <span>{[currentUser.city, currentUser.country || 'Global'].filter(Boolean).join(', ')}</span>
                <span>·</span>
                <span>{emailRevealed ? currentUser.email : maskEmailAddress(currentUser.email)}</span>
                {currentUser.email && (
                  <button
                    type="button"
                    onClick={handleRevealEmail}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent-text)] hover:underline cursor-pointer"
                  >
                    <Eye className="w-3 h-3" />
                    <span>{emailRevealed ? ('Hide') : ('Reveal')}</span>
                  </button>
                )}
              </div>
              {currentUser.bio && (
                <p className="text-xs sm:text-sm text-[var(--text-dim)] line-clamp-2 pt-1">
                  {currentUser.bio}
                </p>
              )}
            </div>
          </div>

          {/* Packed Account Counters */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 border-t border-[var(--border)]">
            <div className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)]">
              <div className="text-[11px] text-[var(--text-muted)]">{t('followers')}</div>
              <div className="text-lg font-extrabold text-[var(--text)] tabular-nums mt-0.5">
                {followersCount}
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)]">
              <div className="text-[11px] text-[var(--text-muted)]">{t('following')}</div>
              <div className="text-lg font-extrabold text-[var(--text)] tabular-nums mt-0.5">
                {followingCount}
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)]">
              <div className="text-[11px] text-[var(--text-muted)]">{t('playlists_label')}</div>
              <div className="text-lg font-extrabold text-[var(--text)] tabular-nums mt-0.5">
                {myPlaylistsCount}
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)]">
              <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                <span>{'Likes & Offline'}</span>
                <Heart className="w-3 h-3 text-[var(--accent-text)]" />
              </div>
              <div className="text-lg font-extrabold text-[var(--accent-text)] tabular-nums mt-0.5">
                {(currentUser.likedTrackIds?.length || 0)} · {offlineStats.count}
              </div>
            </div>
          </div>

          {/* Quick Actions & Shortcuts Row */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setIsEditingProfile(!isEditingProfile)}
              className="min-h-[44px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold hover:brightness-95 transition cursor-pointer"
            >
              {isEditingProfile ? t('close_editor') : t('edit_profile')}
            </button>

            {currentUser.artistId && (
              <button
                type="button"
                onClick={() => navigate(`/artists/${currentUser.artistId}`)}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] text-xs font-semibold hover:border-[var(--border-strong)] transition cursor-pointer flex items-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                <span>{t('view_public_profile')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => navigate('/library')}
              className="min-h-[44px] px-4 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] text-xs font-semibold hover:border-[var(--border-strong)] transition cursor-pointer flex items-center gap-1.5"
            >
              <ListMusic className="w-3.5 h-3.5 text-[var(--accent-text)]" />
              <span>{t('library', 'Library')}</span>
            </button>

            <button
              type="button"
              onClick={handleShareProfile}
              className="min-h-[44px] px-4 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] text-xs font-semibold hover:border-[var(--border-strong)] transition cursor-pointer flex items-center gap-1.5"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>{t('share_profile')}</span>
            </button>

            <button
              type="button"
              onClick={() => requestLogout()}
              className="sm:ml-auto min-h-[44px] px-4 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--danger)] hover:border-[var(--danger)]/40 text-xs font-semibold transition cursor-pointer flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{t('sign_out')}</span>
            </button>
          </div>

        {/* Inline Edit Profile Form */}
        {isEditingProfile && (
          <form onSubmit={handleSaveProfile} className="pt-4 border-t border-[var(--border)] space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[var(--text)]">
                  {'Display name'}
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent-text)]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[var(--text)] flex items-center justify-between">
                  <span>{'@username'}</span>
                  {handleCooldownDays > 0 && (
                    <span className="text-[10px] text-[var(--text-muted)]">
                      {`Cooldown: ${handleCooldownDays}d left`}
                    </span>
                  )}
                </label>
                <input
                  type="text"
                  value={editUsername}
                  onChange={(e) => setEditUsername(e.target.value)}
                  disabled={handleCooldownDays > 0}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-sm font-mono text-[var(--text)] focus:outline-none focus:border-[var(--accent-text)] disabled:opacity-60"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[var(--text)]">
                  {'City'}
                </label>
                <input
                  type="text"
                  placeholder={'e.g. Blantyre, Lilongwe, Lagos'}
                  value={editCity}
                  onChange={(e) => setEditCity(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent-text)]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[var(--text)]">
                  Country
                </label>
                <select
                  value={editCountry}
                  onChange={(e) => setEditCountry(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent-text)]"
                >
                  {COUNTRIES_LIST.map((c) => (
                    <option key={c} value={c}>
                      {c === 'Global' ? 'Worldwide (Global)' : c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[var(--text)]">
                  {'Gender'}
                </label>
                <select
                  value={editGender}
                  onChange={(e) =>
                    setEditGender(
                      e.target.value as '' | 'male' | 'female' | 'non-binary' | 'prefer_not_to_say'
                    )
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent-text)]"
                >
                  <option value="">{'Not specified'}</option>
                  <option value="male">{'Male'}</option>
                  <option value="female">{'Female'}</option>
                  <option value="non-binary">{'Non-binary'}</option>
                  <option value="prefer_not_to_say">{'Prefer not to say'}</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[var(--text)]">
                  {'Age'}
                </label>
                <input
                  type="number"
                  min={13}
                  max={120}
                  inputMode="numeric"
                  placeholder="13 - 120"
                  value={editAge}
                  onChange={(e) => setEditAge(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent-text)]"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-[var(--text)]">
                {'Bio'}
              </label>
              <textarea
                rows={2}
                maxLength={500}
                value={editBio}
                onChange={(e) => setEditBio(e.target.value)}
                placeholder={'Tell listeners what you love...'}
                className="w-full px-3.5 py-2 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent-text)]"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsEditingProfile(false)}
                className="px-4 py-2 rounded-xl bg-[var(--surface-2)] text-xs font-semibold text-[var(--text-muted)] cursor-pointer"
              >
                {t('cancel')}
              </button>
              <button
                type="submit"
                disabled={isSavingProfile}
                className="px-5 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {isSavingProfile ? t('saving') : ('Save changes')}
              </button>
            </div>
          </form>
        )}
        </div>
      </section>

      {/* SETTINGS SECTIONS (8 Grouped Interactive Categories) */}
      <div className="space-y-3">
        {/* 1. ACCOUNT */}
        <SettingsGroup
          id="account"
          icon={KeyRound}
          title={t('account')}
          subtitle={
            'Password, linked accounts, devices, and danger zone'
          }
          isOpen={openSection === 'account'}
          onToggle={() => setOpenSection(openSection === 'account' ? '' : 'account')}
        >
          <div className="space-y-4">
            {/* Change Password */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)]">
              <div>
                <div className="text-xs font-bold text-[var(--text)]">{t('auth_password')}</div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {hasPasswordProvider
                    ? 'Update your email sign-in password'
                    : 'Add a password to sign in with email as well'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsChangePasswordOpen(!isChangePasswordOpen)}
                className="px-3.5 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-semibold text-[var(--text)] cursor-pointer self-start sm:self-auto"
              >
                {isChangePasswordOpen ? t('close') : ('Change password')}
              </button>
            </div>

            {isChangePasswordOpen && (
              <form onSubmit={handleChangePassword} className="p-4 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="password"
                    required
                    minLength={8}
                    placeholder={'New password (8+ chars)'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="px-3.5 py-2.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent-text)]"
                  />
                  <input
                    type="password"
                    required
                    placeholder={'Confirm new password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="px-3.5 py-2.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent-text)]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isChangingPassword}
                  className="px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold cursor-pointer"
                >
                  {isChangingPassword
                    ? 'Updating...'
                    : 'Save new password'}
                </button>
              </form>
            )}

            {/* Linked Sign-in Methods */}
            <div className="p-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] space-y-2.5">
              <div className="text-xs font-bold text-[var(--text)]">
                {'Linked sign-in methods'}
              </div>
              <div className="flex flex-wrap gap-2">
                <div className="px-3 py-1.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs flex items-center gap-2 text-[var(--text)]">
                  <span>
                    {'Email:'}{' '}
                    {hasPasswordProvider ? ('Connected') : ('Not set')}
                  </span>
                </div>
                <div className="px-3 py-1.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs flex items-center gap-2 text-[var(--text)]">
                  <span>
                    Google:{' '}
                    {hasGoogleProvider ? ('Connected') : ('Not linked')}
                  </span>
                  {hasGoogleProvider ? (
                    firebaseProviders.length > 1 && (
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await unlinkProvider('google.com');
                          showNotice(
                            res.success
                              ? 'Google unlinked.'
                              : res.error || ('Could not unlink.'),
                            res.success ? 'ok' : 'err'
                          );
                        }}
                        className="text-[11px] font-semibold text-[var(--danger)] cursor-pointer"
                      >
                        {'Unlink'}
                      </button>
                    )
                  ) : (
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await linkGoogle();
                        showNotice(
                          res.success
                            ? 'Google linked.'
                            : res.error || ('Could not link.'),
                          res.success ? 'ok' : 'err'
                        );
                      }}
                      className="text-[11px] font-semibold text-[var(--accent-text)] cursor-pointer"
                    >
                      {'Link'}
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Active Sessions */}
            <div className="p-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-[var(--text)]">
                    {'Active devices'}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {`${(currentUser.sessions || []).length || 1} recent session(s)`}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await signOutOtherSessions();
                      showNotice('Other device sessions cleared.');
                    } catch (err) {
                      showNotice(
                        err instanceof Error ? err.message : 'Could not clear sessions.',
                        'err'
                      );
                    }
                  }}
                  className="px-3 py-1.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-semibold text-[var(--text)] cursor-pointer"
                >
                  {'Sign out other devices'}
                </button>
              </div>
              <div className="space-y-1.5">
                {(currentUser.sessions || []).map((sess) => (
                  <div
                    key={sess.id}
                    className="flex items-center justify-between text-[11px] px-3 py-2 rounded-lg bg-[var(--surface)] border border-[var(--border)]"
                  >
                    <span className="text-[var(--text)] font-medium">
                      {sess.deviceLabel} • {sess.browser}
                    </span>
                    <span className="text-[var(--text-muted)]">
                      {sess.isCurrent ? ('This device') : new Date(sess.lastActiveAt).toLocaleDateString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Login Detector & Security Alerts */}
            <div className="p-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-[var(--text)] flex items-center gap-1.5">
                    <Shield className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                    <span>{'Login Detector & Security Alerts'}</span>
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {`This device: ${currentDeviceInfo.deviceLabel} • Sends an automatic email and security alert whenever a new device signs in.`}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isTestingLoginAlert}
                  onClick={async () => {
                    setIsTestingLoginAlert(true);
                    setLoginAlertFeedback(null);
                    const res = await triggerLoginDetector({
                      recipientName: currentUser.name,
                      loginMethod: 'Account Security Check',
                      language: 'en',
                      forceTest: true,
                    });
                    setIsTestingLoginAlert(false);
                    if (res.ok && res.emailSent) {
                      if (res.emailMode === 'smtp') {
                        setLoginAlertFeedback({
                          text: `Login Detector alert sent to ${currentUser.email}.`,
                        });
                      } else {
                        setLoginAlertFeedback({
                          text: 'Custom SMTP is not connected yet — open the preview link to view the Login Detector email.',
                          previewUrl: res.previewUrl || null,
                        });
                      }
                    } else {
                      setLoginAlertFeedback({
                        text: res.emailError || ('Could not dispatch Login Detector alert.'),
                        isError: true,
                      });
                    }
                  }}
                  className="px-3 py-1.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--accent)] text-xs font-semibold text-[var(--text)] cursor-pointer self-start sm:self-auto shrink-0 disabled:opacity-50"
                >
                  {isTestingLoginAlert
                    ? 'Sending...'
                    : 'Test Login Alert'}
                </button>
              </div>
              {loginAlertFeedback && (
                <div
                  className={`p-2.5 rounded-xl border text-[11px] flex flex-wrap items-center justify-between gap-2 ${
                    loginAlertFeedback.isError
                      ? 'bg-[var(--danger)]/10 border-[var(--danger)]/35 text-[var(--danger)]'
                      : 'bg-[var(--surface)] border-[var(--border)] text-[var(--text-muted)]'
                  }`}
                >
                  <span>{loginAlertFeedback.text}</span>
                  {loginAlertFeedback.previewUrl && (
                    <a
                      href={loginAlertFeedback.previewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[var(--accent-text)] font-bold hover:underline"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>{'Open alert preview'}</span>
                    </a>
                  )}
                </div>
              )}
            </div>

            {/* Danger Zone */}
            <div
              id="danger-zone"
              className="p-4 rounded-xl bg-[var(--surface-2)] border border-[var(--danger)]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div>
                <div className="text-xs font-bold text-[var(--danger)]">
                  {'Delete account'}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {'Permanently remove your account, playlists, and saved preferences.'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsDeleteModalOpen(true)}
                className="px-4 py-2 rounded-xl bg-[var(--danger)] text-white text-xs font-bold cursor-pointer self-start sm:self-auto"
              >
                {'Delete account'}
              </button>
            </div>
          </div>
        </SettingsGroup>

        {/* 2. PLAYBACK */}
        <SettingsGroup
          id="playback"
          icon={Headphones}
          title={t('playback')}
          subtitle={
            'Audio quality, crossfade, equalizer, and lyrics'
          }
          isOpen={openSection === 'playback'}
          onToggle={() => setOpenSection(openSection === 'playback' ? '' : 'playback')}
        >
          <div className="space-y-4">
            <div className="space-y-3">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[var(--text)]">
                    {'Streaming quality & data saver'}
                  </label>
                  <span className="text-[11px] font-mono text-[var(--accent-text)] font-bold tabular-nums">
                    {effectiveBitrateKbps} · ~{estimatedMbPerMinute.toFixed(1)} MB/min
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    {
                      id: 'auto' as const,
                      title: 'Auto',
                      sub: '96–320 kbps adaptive',
                    },
                    {
                      id: 'saver' as const,
                      title: 'Data Saver · 96 kbps',
                      sub: '~0.6 MB/min',
                    },
                    {
                      id: 'high' as const,
                      title: 'High · 320 kbps',
                      sub: '~1.8 MB/min',
                    },
                  ].map((mode) => {
                    const isSelected =
                      mode.id === 'saver'
                        ? effectiveAudioQuality === 'saver' && (audioQuality === 'saver' || userSettings.dataSaver.enabled)
                        : !userSettings.dataSaver.enabled && audioQuality === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => {
                          setAudioQuality(mode.id);
                          showNotice(
                            t('switched_quality_toast', 'Audio quality set to {quality}', {
                              quality: mode.title,
                            })
                          );
                        }}
                        className={`p-2.5 rounded-xl border text-left transition cursor-pointer min-h-[48px] ${
                          isSelected
                            ? 'bg-[var(--accent)] text-[var(--accent-contrast)] border-transparent'
                            : 'bg-[var(--surface-2)] text-[var(--text)] border-[var(--border)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <div className="text-xs font-bold">{mode.title}</div>
                        <div
                          className={`text-[11px] font-mono tabular-nums ${
                            isSelected ? 'opacity-80' : 'text-[var(--text-muted)]'
                          }`}
                        >
                          {mode.sub}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[var(--text)]">
                  {'Download quality'}
                </label>
                <select
                  value={userSettings.playback.downloadQuality}
                  onChange={(e) =>
                    updateUserSettings({ playback: { downloadQuality: e.target.value as 'high' | 'saver' } })
                  }
                  className="w-full px-3 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                >
                  <option value="high">{'High (Original file)'}</option>
                  <option value="saver">{'Data Saver (96 kbps)'}</option>
                </select>
              </div>
            </div>

            {/* Crossfade Slider 0-12s */}
            <div className="p-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--text)]">
                  {'Crossfade between songs'}
                </span>
                <span className="font-mono font-bold text-[var(--accent-text)]">
                  {userSettings.playback.crossfadeSeconds === 0
                    ? t('timer_off')
                    : `${userSettings.playback.crossfadeSeconds}s`}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={12}
                step={1}
                value={userSettings.playback.crossfadeSeconds}
                onChange={(e) => setCrossfadeSeconds(Number(e.target.value))}
                className="w-full accent-[var(--accent)] cursor-pointer"
              />
            </div>

            {/* Equalizer Preset */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[var(--text)]">{t('equalizer')}</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { id: 'flat' as const, label: 'Flat' },
                  { id: 'bass_boost' as const, label: 'Bass Boost' },
                  { id: 'vocal' as const, label: 'Vocal' },
                  { id: 'treble' as const, label: 'Treble' },
                ].map((eq) => (
                  <button
                    key={eq.id}
                    type="button"
                    onClick={() => setEqPreset(eq.id as EqPreset)}
                    className={`py-2 px-3 rounded-xl border text-xs font-semibold cursor-pointer ${
                      userSettings.playback.eqPreset === eq.id
                        ? 'bg-[var(--accent)] text-[var(--accent-contrast)] border-transparent font-bold'
                        : 'bg-[var(--surface-2)] text-[var(--text)] border-[var(--border)]'
                    }`}
                  >
                    {eq.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <ToggleRow
                label={'Gapless playback'}
                description={'Preload the next track for seamless transitions'}
                checked={userSettings.playback.gapless}
                onChange={(v) => updateUserSettings({ playback: { gapless: v } })}
              />
              <ToggleRow
                label={'Normalize volume'}
                description={'Keep volume steady across tracks using live audio compression'}
                checked={userSettings.playback.normalizeVolume}
                onChange={(v) => updateUserSettings({ playback: { normalizeVolume: v } })}
              />
              <ToggleRow
                label={'Autoplay similar tracks'}
                description={'Keep music playing when your queue ends'}
                checked={userSettings.playback.autoplaySimilar}
                onChange={(v) => updateUserSettings({ playback: { autoplaySimilar: v } })}
              />
              <ToggleRow
                label={'Mono audio'}
                description={'Combine left and right channels into one signal'}
                checked={userSettings.playback.monoAudio}
                onChange={(v) => updateUserSettings({ playback: { monoAudio: v } })}
              />
              <ToggleRow
                label={'Show lyrics when available'}
                description={'Display track lyrics in the player drawer'}
                checked={userSettings.playback.showLyrics}
                onChange={(v) => updateUserSettings({ playback: { showLyrics: v } })}
              />
            </div>
          </div>
        </SettingsGroup>

        {/* 3. DATA & STORAGE */}
        <SettingsGroup
          id="storage"
          icon={HardDrive}
          title={t('data_storage')}
          subtitle={
            `${formatBytes(offlineStats.totalBytes)} downloaded · Data saver & bundle controls`
          }
          isOpen={openSection === 'storage'}
          onToggle={() => setOpenSection(openSection === 'storage' ? '' : 'storage')}
        >
          <div className="space-y-3">
            <ToggleRow
              label={'Data Saver (96 kbps)'}
              description={'Reduces streaming audio bitrate to 96 kbps (~0.6 MB/min) and limits background preloading'}
              checked={userSettings.dataSaver.enabled}
              onChange={(v) => setAudioQuality(v ? 'saver' : 'auto')}
            />
            <ToggleRow
              label={'Stream over Wi-Fi only'}
              description={'Avoid mobile data while streaming'}
              checked={userSettings.dataSaver.streamWifiOnly}
              onChange={(v) => updateUserSettings({ dataSaver: { streamWifiOnly: v } })}
            />
            <ToggleRow
              label={'Download over Wi-Fi only'}
              description={'Wait for Wi-Fi before saving tracks offline'}
              checked={userSettings.dataSaver.downloadWifiOnly}
              onChange={(v) => updateUserSettings({ dataSaver: { downloadWifiOnly: v } })}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="p-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)]">
                <div className="text-[11px] text-[var(--text-muted)]">
                  {'Estimated data used this month'}
                </div>
                <div className="text-base font-bold text-[var(--text)] mt-0.5 tabular-nums">
                  {formatBytes(userSettings.dataSaver.estimatedDataUsedBytesThisMonth)}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] flex items-center justify-between">
                <div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {'Offline storage'}
                  </div>
                  <div className="text-base font-bold text-[var(--text)] mt-0.5 tabular-nums">
                    {formatBytes(offlineStats.totalBytes)} ({offlineStats.count})
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    refreshCacheStats();
                    setIsManageDownloadsOpen(true);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-semibold text-[var(--text)] cursor-pointer"
                >
                  {'Manage'}
                </button>
              </div>
            </div>
          </div>
        </SettingsGroup>

        {/* 4. NOTIFICATIONS */}
        <SettingsGroup
          id="notifications"
          icon={Bell}
          title={t('notifications')}
          subtitle={
            'Choose what updates arrive in the app and by browser push'
          }
          isOpen={openSection === 'notifications'}
          onToggle={() => setOpenSection(openSection === 'notifications' ? '' : 'notifications')}
        >
          <div className="space-y-3">
            <div className="p-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 text-xs font-bold text-[var(--text)]">
                  <Volume2 className="w-4 h-4 text-[var(--accent-text)]" />
                  <span>{'Real-time notification sound'}</span>
                </div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {'Play an instant chime inside the installed app for artist releases & administration updates.'}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    void playNotificationSound('artist').then((played) => {
                      showNotice(
                        played
                          ? 'Notification chime played.'
                          : 'Tap anywhere in the app first to unlock audio playback.',
                        played ? 'ok' : 'err'
                      );
                    });
                  }}
                  className="px-3 py-1.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-[11px] font-semibold text-[var(--text)] hover:border-[var(--accent)] cursor-pointer"
                >
                  {'Test Sound'}
                </button>
                <label className="flex items-center gap-1.5 cursor-pointer text-xs font-semibold text-[var(--text)] px-2.5 py-1.5 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
                  <input
                    type="checkbox"
                    checked={userSettings.notifications.soundEnabled !== false}
                    onChange={(e) =>
                      updateUserSettings({ notifications: { soundEnabled: e.target.checked } })
                    }
                    className="accent-[var(--accent)]"
                  />
                  <span>
                    {userSettings.notifications.soundEnabled !== false
                      ? 'On'
                      : 'Muted'}
                  </span>
                </label>
              </div>
            </div>

            {typeof Notification !== 'undefined' && (
              <div className="p-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <AnimatedReminderIcon
                    variant="player"
                    active
                    isPlaying={fcmStatus === 'registered'}
                    size="md"
                    className="mt-0.5"
                  />
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-[var(--text)]">
                      {t('fcm_push_title', 'Background & Lock-Screen Reminders')}{' '}
                      <span
                        className={
                          fcmStatus === 'registered'
                            ? 'text-[var(--accent-text)] font-bold'
                            : fcmStatus === 'denied' || fcmStatus === 'error'
                            ? 'text-[var(--danger)] font-bold'
                            : 'text-[var(--text-muted)] font-bold'
                        }
                      >
                        ·{' '}
                        {fcmStatus === 'registered'
                          ? t('fcm_push_active', 'Active')
                          : fcmStatus === 'registering'
                          ? t('fcm_push_syncing', 'Connecting...')
                          : fcmStatus === 'denied'
                          ? t('fcm_push_blocked', 'Blocked in browser')
                          : fcmStatus === 'unsupported'
                          ? 'Not supported'
                          : 'Not enabled'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                      {fcmError
                        ? fcmError
                        : 'Receive morning-to-night music reminders and new release alerts anytime you have internet — even when LOWERVIBE and Chrome are completely closed.'}
                    </p>
                  </div>
                </div>

                {hasVapidKey && fcmStatus !== 'unsupported' && (
                  <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
                    {fcmStatus === 'registered' ? (
                      <>
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await enablePushNotifications();
                            showNotice(
                              res.ok
                                ? 'Push token refreshed.'
                                : res.error || 'Could not refresh push token.',
                              res.ok ? 'ok' : 'err'
                            );
                          }}
                          className="px-3 py-1.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-semibold text-[var(--text)] cursor-pointer min-h-[38px]"
                        >
                          {'Sync'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await disablePushNotifications();
                            showNotice(
                              'Lock-screen push paused on this device.'
                            );
                          }}
                          className="px-3 py-1.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--danger)] text-xs font-semibold text-[var(--danger)] cursor-pointer min-h-[38px]"
                        >
                          {t('fcm_push_disable', 'Pause')}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={fcmStatus === 'registering' || fcmStatus === 'denied'}
                        onClick={async () => {
                          const res = await enablePushNotifications();
                          if (res.ok) {
                            await updateUserSettings({
                              notifications: {
                                newReleasesPush: true,
                                payoutUpdatesPush: true,
                              },
                            });
                            showNotice(t('fcm_push_active', 'Lock-screen alerts active'));
                          } else if (res.error) {
                            showNotice(res.error, 'err');
                          }
                        }}
                        className="px-3.5 py-1.5 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold cursor-pointer min-h-[38px] disabled:opacity-50 whitespace-nowrap"
                      >
                        {fcmStatus === 'registering'
                          ? t('fcm_push_syncing', 'Connecting...')
                          : t('fcm_push_enable', 'Enable Lock-Screen Push')}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="p-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-[var(--text)]">
                <Shield className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                <span>
                  {'Essential account, security & upload alerts (Always enabled)'}
                </span>
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">
                {'Security warnings, upload processing status, artist application decisions, and critical maintenance notices stay active to protect your account.'}
              </p>
            </div>

            <ToggleRow
              label={t('promo_banner_toggle_label', 'Promotional banners & feature announcements')}
              description={t(
                'promo_banner_toggle_desc',
                'Show optional release highlights, new platform features, and community announcements.'
              )}
              checked={userSettings.notifications.promotionalBanners !== false}
              onChange={(v) => updateUserSettings({ notifications: { promotionalBanners: v } })}
            />

            <div className="space-y-2">
              {[
                {
                  title: 'New releases from followed artists',
                  inApp: 'newReleasesInApp' as const,
                  push: 'newReleasesPush' as const,
                },
                {
                  title: 'Likes & new followers',
                  inApp: 'likesFollowsInApp' as const,
                  push: 'likesFollowsPush' as const,
                },
                {
                  title: 'Playlist updates',
                  inApp: 'playlistUpdatesInApp' as const,
                  push: 'playlistUpdatesPush' as const,
                },
                {
                  title: 'Weekly listening recap',
                  inApp: 'weeklyRecapInApp' as const,
                  push: 'weeklyRecapPush' as const,
                },
                {
                  title: 'Artist monetization & payout updates',
                  inApp: 'payoutUpdatesInApp' as const,
                  push: 'payoutUpdatesPush' as const,
                },
                {
                  title: 'Platform news & tips',
                  inApp: 'productNewsInApp' as const,
                  push: 'productNewsPush' as const,
                },
              ].map((row) => (
                <div
                  key={row.inApp}
                  className="p-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <span className="text-xs font-semibold text-[var(--text)]">{row.title}</span>
                  <div className="flex items-center gap-4 text-xs">
                    <label className="flex items-center gap-1.5 cursor-pointer text-[var(--text-muted)]">
                      <input
                        type="checkbox"
                        checked={userSettings.notifications[row.inApp] !== false}
                        onChange={(e) => updateUserSettings({ notifications: { [row.inApp]: e.target.checked } })}
                        className="accent-[var(--accent)]"
                      />
                      <span>{'In-App'}</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer text-[var(--text-muted)]">
                      <input
                        type="checkbox"
                        checked={Boolean(userSettings.notifications[row.push])}
                        onChange={(e) => handleRequestPushPermission(row.push, e.target.checked)}
                        className="accent-[var(--accent)]"
                      />
                      <span>{'Push'}</span>
                    </label>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </SettingsGroup>

        {/* 5. PRIVACY & SAFETY (#privacy-data) */}
        <SettingsGroup
          id="privacy"
          domId="privacy-data"
          icon={Shield}
          title={t('privacy_safety')}
          subtitle={
            'Profile visibility, listening activity, and personal data export'
          }
          isOpen={openSection === 'privacy'}
          onToggle={() => setOpenSection(openSection === 'privacy' ? '' : 'privacy')}
        >
          <div className="space-y-3">
            <ToggleRow
              label={'Public profile'}
              description={'Let others discover your profile and creator page'}
              checked={userSettings.privacy.publicProfile}
              onChange={(v) => updateUserSettings({ privacy: { publicProfile: v } })}
            />
            <ToggleRow
              label={'Show listening activity'}
              description={'Allow followed creators to see aggregated play counts'}
              checked={userSettings.privacy.showListeningActivity}
              onChange={(v) => updateUserSettings({ privacy: { showListeningActivity: v } })}
            />
            <ToggleRow
              label={'Show playlists publicly'}
              description={'Display your public playlists in Search and Discover'}
              checked={userSettings.privacy.showPlaylistsPublicly}
              onChange={(v) => updateUserSettings({ privacy: { showPlaylistsPublicly: v } })}
            />
            <ToggleRow
              label={'Hide explicit content'}
              description={'Skip or blur tracks marked explicit'}
              checked={userSettings.privacy.explicitContentFilter}
              onChange={(v) => updateUserSettings({ privacy: { explicitContentFilter: v } })}
            />

            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                onClick={handleDownloadMyData}
                className="px-4 py-2 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs font-semibold text-[var(--text)] flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{'Download my account data'}</span>
              </button>

              {!confirmClearHistory ? (
                <button
                  type="button"
                  onClick={() => setConfirmClearHistory(true)}
                  className="px-4 py-2 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                >
                  {'Clear listening history'}
                </button>
              ) : (
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[var(--surface-2)] border border-[var(--danger)]/40">
                  <span className="text-xs text-[var(--text)]">
                    {`Clear ${playHistory.length} items?`}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      clearHistory();
                      setConfirmClearHistory(false);
                      showNotice('Listening history cleared.');
                    }}
                    className="px-2.5 py-1 rounded-lg bg-[var(--danger)] text-white text-xs font-bold cursor-pointer"
                  >
                    {'Yes, clear'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearHistory(false)}
                    className="px-2 py-1 text-xs text-[var(--text-muted)] cursor-pointer"
                  >
                    {t('cancel')}
                  </button>
                </div>
              )}
            </div>
          </div>
        </SettingsGroup>

        {/* 6. APPEARANCE & LANGUAGE */}
        <SettingsGroup
          id="appearance"
          icon={Palette}
          title={t('appearance_language')}
          subtitle={
            'Theme (System / Light / Dark), language, and layout density'
          }
          isOpen={openSection === 'appearance'}
          onToggle={() => setOpenSection(openSection === 'appearance' ? '' : 'appearance')}
        >
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[var(--text)]">
                {'Theme appearance'}
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'system' as const, label: 'System', icon: Monitor },
                  { id: 'light' as const, label: 'Light', icon: Sun },
                  { id: 'dark' as const, label: 'Dark', icon: Moon },
                ].map((opt) => {
                  const Icon = opt.icon;
                  const active = themeMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setThemeMode(opt.id);
                        updateUserSettings({ appearance: { theme: opt.id } });
                      }}
                      className={`py-2.5 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition ${
                        active
                          ? 'bg-[var(--accent)] text-[var(--accent-contrast)] border-transparent font-bold'
                          : 'bg-[var(--surface-2)] text-[var(--text)] border-[var(--border)]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[var(--text)]">
                {'Card density'}
              </label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'comfortable' as const, label: 'Comfortable' },
                  { id: 'compact' as const, label: 'Compact' },
                ].map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => updateUserSettings({ appearance: { density: d.id } })}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-semibold cursor-pointer ${
                      userSettings.appearance.density === d.id
                        ? 'bg-[var(--accent)] text-[var(--accent-contrast)] border-transparent font-bold'
                        : 'bg-[var(--surface-2)] text-[var(--text)] border-[var(--border)]'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            <ToggleRow
              label={t('reduced_motion_label', 'Reduced animations')}
              description={t(
                'reduced_motion_desc',
                'Minimize motion transitions for smoother performance on Android and reduced eye strain.'
              )}
              checked={Boolean(userSettings.appearance.reducedMotion)}
              onChange={(v) => updateUserSettings({ appearance: { reducedMotion: v } })}
            />

            {/* Battery Saver Mode */}
            <div className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                      batterySaver.active
                        ? 'bg-[var(--accent)] text-[var(--accent-contrast)] border-transparent'
                        : 'bg-[var(--surface)] text-[var(--accent-text)] border-[var(--border)]'
                    }`}
                  >
                    {batterySaver.charging ? (
                      <BatteryCharging className="w-4 h-4" />
                    ) : (
                      <Battery className="w-4 h-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs sm:text-sm font-bold text-[var(--text)]">
                        {'Battery Saver'}
                      </span>
                      <span
                        className={`text-[11px] font-mono font-semibold ${
                          batterySaver.active ? 'text-[var(--accent-text)]' : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {batterySaver.active
                          ? '· Active'
                          : '· Standard'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)] leading-relaxed mt-0.5">
                      {'Reduces UI refresh rates (1Hz player updates, pauses audio canvas visualizers) and disables non-essential animations when battery is low.'}
                    </p>
                  </div>
                </div>
              </div>

              {batterySaver.batterySupported && batterySaver.level !== null && (
                <div className="flex items-center gap-2 text-[11px] font-mono text-[var(--text-muted)] px-1">
                  <Zap className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                  <span>
                    {Math.round(batterySaver.level * 100)}%
                    {' · '}
                    {batterySaver.charging
                      ? 'Charging'
                      : batterySaver.isLowBattery
                      ? 'Low power (≤20%)'
                      : 'On battery'}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'auto' as const, label: 'Auto (≤20%)' },
                  { id: 'on' as const, label: 'Always On' },
                  { id: 'off' as const, label: 'Off' },
                ].map((opt) => {
                  const selected = (userSettings.appearance.batterySaverMode || batterySaver.mode) === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setBatterySaverMode(opt.id);
                        updateUserSettings({ appearance: { batterySaverMode: opt.id } });
                        showNotice(
                          opt.id === 'on'
                            ? 'Battery Saver enabled — animations & UI refresh reduced.'
                            : opt.id === 'off'
                            ? 'Battery Saver turned off.'
                            : 'Battery Saver set to Auto on low battery (≤20%).'
                        );
                      }}
                      className={`py-2.5 px-3 rounded-xl border text-xs font-semibold cursor-pointer min-h-[44px] transition ${
                        selected
                          ? 'bg-[var(--accent)] text-[var(--accent-contrast)] border-transparent font-bold'
                          : 'bg-[var(--surface)] text-[var(--text)] border-[var(--border)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </SettingsGroup>

        {/* 7. CREATOR TOOLS */}
        <SettingsGroup
          id="creator"
          icon={Music}
          title={t('creator_tools')}
          subtitle={
            'Upload your songs, check analytics, and manage monetization'
          }
          isOpen={openSection === 'creator'}
          onToggle={() => setOpenSection(openSection === 'creator' ? '' : 'creator')}
        >
          <div className="space-y-3">
            {isArtist || isAdmin ? (
              <div className="p-4 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-[var(--text)]">{t('artist_creator')}</div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {'Upload tracks, review real stats, and manage your payouts.'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/artistcreator')}
                  className="px-4 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold cursor-pointer self-start sm:self-auto"
                >
                  {t('go_to_studio')}
                </button>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-[var(--text)]">
                    {currentUser.applicationStatus === 'pending'
                      ? 'Artist application under review'
                      : 'Ready to release music?'}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {currentUser.applicationStatus === 'pending'
                      ? 'Your creator request is queued for review. View your status in Artist Creator.'
                      : 'Submit your artist details to unlock Artist Creator and upload music.'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/artistcreator')}
                  className="px-4 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold cursor-pointer self-start sm:self-auto"
                >
                  {currentUser.applicationStatus === 'pending'
                    ? 'View wait page'
                    : 'Apply as artist'}
                </button>
              </div>
            )}
          </div>
        </SettingsGroup>

        {/* 8. SUPPORT & ABOUT */}
        <SettingsGroup
          id="support"
          icon={HelpCircle}
          title={t('support_about')}
          subtitle={
            'Help center, contact support, legal policies, and app info'
          }
          isOpen={openSection === 'support'}
          onToggle={() => setOpenSection(openSection === 'support' ? '' : 'support')}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setIsHelpOpen(true)}
              className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-left hover:border-[var(--border-strong)] transition cursor-pointer flex items-center justify-between"
            >
              <span className="text-xs font-semibold text-[var(--text)] flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-[var(--accent-text)]" />
                {'Help Center'}
              </span>
              <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" />
            </button>

            <button
              type="button"
              onClick={() => setIsSupportOpen(true)}
              className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-left hover:border-[var(--border-strong)] transition cursor-pointer flex items-center justify-between"
            >
              <span className="text-xs font-semibold text-[var(--text)] flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-[var(--accent-text)]" />
                {'Contact support'}
              </span>
              <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" />
            </button>

            <button
              type="button"
              onClick={() => setIsBugOpen(true)}
              className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-left hover:border-[var(--border-strong)] transition cursor-pointer flex items-center justify-between"
            >
              <span className="text-xs font-semibold text-[var(--text)] flex items-center gap-2">
                <Bug className="w-4 h-4 text-[var(--accent-text)]" />
                {'Report a bug'}
              </span>
              <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" />
            </button>

            <button
              type="button"
              onClick={() => setIsRateOpen(true)}
              className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-left hover:border-[var(--border-strong)] transition cursor-pointer flex items-center justify-between"
            >
              <span className="text-xs font-semibold text-[var(--text)] flex items-center gap-2">
                <Star className="w-4 h-4 text-[var(--accent-text)]" />
                {'Rate LOWERVIBE'}
              </span>
              <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" />
            </button>

            <button
              type="button"
              onClick={() => navigate('/terms')}
              className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-left hover:border-[var(--border-strong)] transition cursor-pointer flex items-center justify-between"
            >
              <span className="text-xs font-semibold text-[var(--text)]">{t('footer_terms')}</span>
              <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" />
            </button>

            <button
              type="button"
              onClick={() => navigate('/privacy')}
              className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-left hover:border-[var(--border-strong)] transition cursor-pointer flex items-center justify-between"
            >
              <span className="text-xs font-semibold text-[var(--text)]">{t('footer_privacy')}</span>
              <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" />
            </button>

            <button
              type="button"
              onClick={() => navigate('/copyright')}
              className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-left hover:border-[var(--border-strong)] transition cursor-pointer flex items-center justify-between"
            >
              <span className="text-xs font-semibold text-[var(--text)]">{t('footer_copyright')}</span>
              <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" />
            </button>

            <button
              type="button"
              onClick={() => setIsLicensesOpen(true)}
              className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-left hover:border-[var(--border-strong)] transition cursor-pointer flex items-center justify-between"
            >
              <span className="text-xs font-semibold text-[var(--text)]">
                {'Open-source licenses'}
              </span>
              <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" />
            </button>

            {isRunningInsideNativeAndroidApk() ? (
              <button
                type="button"
                onClick={() => triggerAppUpdateCheckModal()}
                className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-left hover:border-[var(--border-strong)] transition cursor-pointer flex items-center justify-between"
              >
                <span className="text-xs font-semibold text-[var(--text)] flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-[var(--accent-text)]" />
                  {`Check for App Update (v${getInstalledNativeAppVersionName() || CURRENT_WEB_RELEASE_VERSION_NAME})`}
                </span>
                <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openPwaInstallPrompt('main')}
                className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-left hover:border-[var(--border-strong)] transition cursor-pointer flex items-center justify-between"
              >
                <span className="text-xs font-semibold text-[var(--text)] flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-[var(--accent-text)]" />
                  {'Download LOWERVIBE V.2 Android APK'}
                </span>
                <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" />
              </button>
            )}

            <button
              type="button"
              onClick={() => triggerPostUpdateGuideModal()}
              className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-left hover:border-[var(--border-strong)] transition cursor-pointer flex items-center justify-between"
            >
              <span className="text-xs font-semibold text-[var(--text)]">
                {"What's New Guide"}
              </span>
              <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" />
            </button>
          </div>

          <div className="pt-2 text-center text-xs text-[var(--text-muted)]">
            LOWERVIBE App Platform
          </div>
        </SettingsGroup>
      </div>

      {/* LOCATION & OFFLINE REMINDERS */}
      <section className="rounded-[24px] bg-[var(--surface)] border border-[var(--border)] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-extrabold font-heading text-[var(--text)] flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[var(--accent-text)]" />
              <span>{'Location & Offline Reminder'}</span>
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              {'Keep your real region accurate and set offline listening reminders.'}
            </p>
          </div>
          <button
            type="button"
            disabled={locBusy}
            onClick={async () => {
              setLocBusy(true);
              try {
                if (isRunningInsideNativeAndroidApk()) {
                  requestLocationPermission();
                }
                const res = await detectRealDeviceLocation({ forceRefresh: true, timeoutMs: 9000 });
                if (res) {
                  setDetectedLoc(res);
                  if (res.country && res.country !== 'Global') setSelectedCountry(res.country);
                  showNotice(
                    `Location detected: ${res.displayLabel}`,
                    'ok'
                  );
                } else {
                  showNotice(
                    'Enable location permission to detect your city and country.',
                    'ok'
                  );
                }
              } finally {
                setLocBusy(false);
              }
            }}
            className="min-h-[44px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-70 shrink-0"
          >
            <MapPin className={`w-3.5 h-3.5 ${locBusy ? 'animate-pulse' : ''}`} />
            <span>{locBusy ? ('Detecting...') : ('Detect My Location')}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] space-y-2">
            <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
              {'Detected Location'}
            </div>
            <div className="text-sm font-bold text-[var(--text)]">
              {detectedLoc?.displayLabel || editCountry || 'Not detected yet'}
            </div>
            {detectedLoc?.latitude !== undefined && detectedLoc?.longitude !== undefined && (
              <div className="text-[11px] font-mono text-[var(--text-muted)] tabular-nums">
                {detectedLoc.latitude.toFixed(3)}, {detectedLoc.longitude.toFixed(3)} · {detectedLoc.source.replace('_', ' ')}
              </div>
            )}
          </div>

          <div className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                {'Offline Listening Reminder'}
              </div>
              <button
                type="button"
                onClick={() => {
                  const next = !reminderEnabled;
                  setReminderEnabled(next);
                  if (isRunningInsideNativeAndroidApk()) {
                    if (next) scheduleNativeOfflineReminder(reminderHours);
                    else cancelNativeOfflineReminder();
                  }
                  showNotice(
                    next
                      ? `Reminder scheduled every ${reminderHours}h offline.`
                      : 'Offline reminders paused.',
                    'ok'
                  );
                }}
                className={`min-h-[36px] px-3 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                  reminderEnabled
                    ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                    : 'bg-[var(--surface)] border border-[var(--border)] text-[var(--text-muted)]'
                }`}
              >
                {reminderEnabled ? ('On') : ('Off')}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {[4, 6, 12, 24].map((hrs) => (
                <button
                  key={hrs}
                  type="button"
                  onClick={() => {
                    setReminderHours(hrs);
                    setReminderEnabled(true);
                    if (isRunningInsideNativeAndroidApk()) {
                      scheduleNativeOfflineReminder(hrs);
                    }
                    showNotice(
                      `Reminder set for ${hrs} hours of inactivity.`,
                      'ok'
                    );
                  }}
                  className={`min-h-[38px] px-3 rounded-xl text-xs font-mono font-bold transition cursor-pointer ${
                    reminderEnabled && reminderHours === hrs
                      ? 'bg-[var(--accent)]/15 border border-[var(--accent)] text-[var(--accent-text)]'
                      : 'bg-[var(--surface)] border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]'
                  }`}
                >
                  {hrs}h
                </button>
              ))}
            </div>
          </div>
        </div>
        {isRunningInsideNativeAndroidApk() && (
          <div className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                {'Android App Permissions'}
              </div>
              <span className="text-[10px] font-mono text-[var(--text-muted)]">
                {'APK only'}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  requestLocationPermission();
                  showNotice('Opening Android Location permission prompt.', 'ok');
                }}
                className="min-h-[42px] px-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--accent)] text-xs font-bold text-[var(--text)] flex items-center justify-between gap-2 cursor-pointer transition"
              >
                <span>{'Location'}</span>
                <span className="text-[10px] font-mono text-[var(--accent-text)]">
                  {getNativePermissionStatus()?.location ? 'Granted' : 'Allow'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  requestMediaUploadPermissions('all');
                  showNotice('Opening Android Photos, Videos & Audio permission prompt.', 'ok');
                }}
                className="min-h-[42px] px-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--accent)] text-xs font-bold text-[var(--text)] flex items-center justify-between gap-2 cursor-pointer transition"
              >
                <span>{'Photos & Videos'}</span>
                <span className="text-[10px] font-mono text-[var(--accent-text)]">
                  {getNativePermissionStatus()?.images && getNativePermissionStatus()?.video
                    ? 'Granted'
                    : 'Allow'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  requestNativeLockScreenPermissions();
                  showNotice('Allow full-screen / display over lock screen for the LOWERVIBE Lock-Screen Player.', 'ok');
                }}
                className="min-h-[42px] px-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--accent)] text-xs font-bold text-[var(--text)] flex items-center justify-between gap-2 cursor-pointer transition"
              >
                <span>{'Lock-Screen Player'}</span>
                <span className="text-[10px] font-mono text-[var(--accent-text)]">
                  {getNativePermissionStatus()?.lockScreenReady ? 'Granted' : 'Allow'}
                </span>
              </button>
            </div>
          </div>
        )}
      </section>

      {/* PACKED COMPANY & PLATFORM OVERVIEW CARD */}
      <section className="rounded-[24px] bg-[var(--surface)] border border-[var(--border)] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--border)]">
          <div className="space-y-1.5">
            <LowerVibeLogo size="md" />
            <h2 className="text-lg sm:text-xl font-black font-heading text-[var(--text)]">
              LOWERVIBE Media House
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-muted)] max-w-2xl leading-relaxed">
              {'Built in Nsanje Boma, Malawi for independent artists across Africa — verified streaming, offline playback caching, real analytics, and transparent creator payouts.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/about')}
              className="min-h-[44px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>{'About Company'}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/brownjnr')}
              className="min-h-[44px] px-4 rounded-xl bg-[var(--surface-2)] border border-[var(--border-strong)] text-xs font-bold text-[var(--text)] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>@brownjnr</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] flex items-start gap-2.5">
            <MapPin className="w-4 h-4 text-[var(--accent-text)] shrink-0 mt-0.5" />
            <div>
              <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                {'Headquarters'}
              </div>
              <div className="font-semibold text-[var(--text)] mt-0.5">
                {LEGAL_CONFIG.physicalAddress}
              </div>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] flex items-start gap-2.5">
            <Disc3 className="w-4 h-4 text-[var(--violet)] shrink-0 mt-0.5" />
            <div>
              <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                {'Platform Catalog'}
              </div>
              <div className="font-semibold text-[var(--text)] tabular-nums mt-0.5 flex items-center gap-1.5 flex-wrap">
                <CatalogRuntimeBadge
                  variant="inline"
                  totalSeconds={sumTracksDurationSeconds(tracks.filter((tr) => !tr.isDraft))}
                />
                <span aria-hidden="true">·</span>
                <span>{artists.length} {'artists'}</span>
              </div>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] flex items-start gap-2.5">
            <Mail className="w-4 h-4 text-[var(--accent-text)] shrink-0 mt-0.5" />
            <div>
              <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                {'Official Contact'}
              </div>
              <div className="font-mono font-semibold text-[var(--text)] truncate mt-0.5">
                {LEGAL_CONFIG.supportEmail}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* MANAGE DOWNLOADS MODAL */}
      {isManageDownloadsOpen && (
        <ModalShell title={'Offline Downloads'} onClose={() => setIsManageDownloadsOpen(false)}>
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>{`${offlineStats.count} cached file(s)`}</span>
              <span className="font-mono font-bold text-[var(--text)]">{formatBytes(offlineStats.totalBytes)}</span>
            </div>

            {offlineStats.entries.length === 0 ? (
              <div className="py-8 text-center text-xs text-[var(--text-muted)]">
                {'No songs downloaded to device storage yet.'}
              </div>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto">
                {offlineStats.entries.map((entry) => {
                  const trItem = tracks.find((tr) => tr.id === entry.trackId);
                  return (
                    <div
                      key={entry.trackId}
                      className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <SafeImage
                          src={trItem?.coverArt || DEFAULT_ARTWORK_SVG}
                          alt={trItem?.title || 'Track'}
                          fallbackSrc={DEFAULT_ARTWORK_SVG}
                          referrerPolicy="no-referrer"
                          containerClassName="w-9 h-9 rounded-lg shrink-0 border border-[var(--border)]"
                          className="w-full h-full object-cover"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[var(--text)] truncate">
                            {trItem?.title || entry.trackId}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            {formatBytes(entry.sizeBytes)}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await removeTrackOfflineCache(entry.trackId);
                          await refreshCacheStats();
                        }}
                        className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                        title={'Remove from offline cache'}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {offlineStats.entries.length > 0 && (
              <div className="pt-2 border-t border-[var(--border)] flex justify-end">
                {!confirmClearCache ? (
                  <button
                    type="button"
                    onClick={() => setConfirmClearCache(true)}
                    className="px-4 py-2 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs font-semibold text-[var(--danger)] cursor-pointer"
                  >
                    {'Clear all offline files'}
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmClearCache(false)}
                      className="px-3 py-1.5 text-xs text-[var(--text-muted)] cursor-pointer"
                    >
                      {t('cancel')}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await clearOfflineCache();
                        await refreshCacheStats();
                        setConfirmClearCache(false);
                        showNotice('Offline storage cleared.');
                      }}
                      className="px-4 py-1.5 rounded-xl bg-[var(--danger)] text-white text-xs font-bold cursor-pointer"
                    >
                      {'Confirm clear'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </ModalShell>
      )}

      {/* DELETE ACCOUNT CONFIRM MODAL */}
      {isDeleteModalOpen && (
        <ModalShell title={'Delete account'} onClose={() => setIsDeleteModalOpen(false)}>
          <div className="space-y-4">
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              {(
                <>
                  This removes your profile, settings, and playlists permanently. Type{' '}
                  <strong className="text-[var(--text)]">DELETE</strong> below to confirm.
                </>
              )}
            </p>
            <input
              type="text"
              placeholder={'Type DELETE'}
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-sm text-[var(--text)] focus:outline-none focus:border-[var(--danger)]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsDeleteModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-[var(--surface-2)] text-xs font-semibold text-[var(--text)] cursor-pointer"
              >
                {t('cancel')}
              </button>
              <button
                type="button"
                disabled={deleteConfirmText.trim().toUpperCase() !== 'DELETE' || isDeletingAccount}
                onClick={handleDeleteAccountConfirm}
                className="px-4 py-2 rounded-xl bg-[var(--danger)] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {isDeletingAccount
                  ? 'Deleting...'
                  : 'Delete permanently'}
              </button>
            </div>
          </div>
        </ModalShell>
      )}

      {/* HELP CENTER MODAL */}
      {isHelpOpen && (
        <ModalShell title={'Help Center'} onClose={() => setIsHelpOpen(false)}>
          <div className="space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-3" />
              <input
                type="text"
                placeholder={'Search questions...'}
                value={helpQuery}
                onChange={(e) => setHelpQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
              />
            </div>
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {filteredHelpTopics.map((item) => (
                <div key={item.q} className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] space-y-1">
                  <div className="text-xs font-bold text-[var(--text)]">{item.q}</div>
                  <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">{item.a}</p>
                </div>
              ))}
            </div>
          </div>
        </ModalShell>
      )}

      {/* CONTACT SUPPORT MODAL */}
      {isSupportOpen && (
        <ModalShell title={'Contact Support'} onClose={() => setIsSupportOpen(false)}>
          <form onSubmit={handleSendSupport} className="space-y-3">
            <select
              value={supportCategory}
              onChange={(e) => setSupportCategory(e.target.value as typeof supportCategory)}
              className="w-full px-3 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
            >
              <option value="account">{'Account & Sign-in'}</option>
              <option value="playback">{'Playback & Downloads'}</option>
              <option value="uploads">{'Music Uploads'}</option>
              <option value="payouts">{'Payouts & Monetization'}</option>
              <option value="other">{'Other'}</option>
            </select>
            <input
              type="text"
              required
              placeholder={'Subject'}
              value={supportSubject}
              onChange={(e) => setSupportSubject(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
            />
            <textarea
              rows={4}
              required
              placeholder={'Describe how we can help...'}
              value={supportMessage}
              onChange={(e) => setSupportMessage(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsSupportOpen(false)}
                className="px-4 py-2 rounded-xl bg-[var(--surface-2)] text-xs text-[var(--text-muted)] cursor-pointer"
              >
                {t('cancel')}
              </button>
              <button
                type="submit"
                disabled={isSendingSupport}
                className="px-5 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold cursor-pointer"
              >
                {isSendingSupport ? ('Sending...') : ('Send message')}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* REPORT A BUG MODAL */}
      {isBugOpen && (
        <ModalShell title={'Report a Bug'} onClose={() => setIsBugOpen(false)}>
          <form onSubmit={handleSendBugReport} className="space-y-3">
            <input
              type="text"
              required
              placeholder={'What went wrong?'}
              value={bugSummary}
              onChange={(e) => setBugSummary(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
            />
            <textarea
              rows={3}
              placeholder={'Steps to reproduce (optional)'}
              value={bugDetails}
              onChange={(e) => setBugDetails(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
            />
            <p className="text-[11px] text-[var(--text-muted)]">
              {'Includes basic browser and device context so we can investigate faster.'}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsBugOpen(false)}
                className="px-4 py-2 rounded-xl bg-[var(--surface-2)] text-xs text-[var(--text-muted)] cursor-pointer"
              >
                {t('cancel')}
              </button>
              <button
                type="submit"
                disabled={isSendingBug}
                className="px-5 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold cursor-pointer"
              >
                {isSendingBug ? ('Sending...') : ('Submit bug')}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* OPEN-SOURCE LICENSES MODAL */}
      {isLicensesOpen && (
        <ModalShell title={'Open-Source Licenses'} onClose={() => setIsLicensesOpen(false)}>
          <div className="space-y-2 text-xs text-[var(--text-muted)] max-h-72 overflow-y-auto">
            <p className="font-semibold text-[var(--text)]">
              {'LOWERVIBE uses these open-source packages:'}
            </p>
            <ul className="space-y-1.5 list-disc pl-5">
              <li>React &amp; React DOM (MIT License)</li>
              <li>Firebase Web SDK (Apache 2.0 License)</li>
              <li>Lucide Icons (ISC License)</li>
              <li>Recharts (MIT License)</li>
              <li>Tailwind CSS (MIT License)</li>
            </ul>
          </div>
        </ModalShell>
      )}

      {/* RATE LOWERVIBE MODAL */}
      {isRateOpen && (
        <ModalShell title={'Rate LOWERVIBE'} onClose={() => setIsRateOpen(false)}>
          <div className="space-y-4 text-center">
            <p className="text-xs text-[var(--text-muted)]">
              {'How is your experience so far?'}
            </p>
            <div className="flex items-center justify-center gap-2">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setRatingStars(star)}
                  className="p-1.5 cursor-pointer"
                >
                  <Star
                    className={`w-7 h-7 ${
                      star <= ratingStars ? 'text-[var(--accent-text)] fill-current' : 'text-[var(--text-muted)]'
                    }`}
                  />
                </button>
              ))}
            </div>
            <textarea
              rows={2}
              placeholder={'Optional feedback...'}
              value={ratingFeedback}
              onChange={(e) => setRatingFeedback(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
            />
            <button
              type="button"
              onClick={async () => {
                const res = await submitSupportTicket({
                  subject: `App Rating: ${ratingStars}/5 stars`,
                  category: 'other',
                  message: ratingFeedback.trim() || `Rated ${ratingStars} stars`,
                });
                if (!res.success) {
                  showNotice(res.error || ('Could not send feedback.'), 'err');
                  return;
                }
                setRatingFeedback('');
                setIsRateOpen(false);
                showNotice('Thank you for your feedback!');
              }}
              className="w-full py-2.5 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold cursor-pointer"
            >
              {'Send feedback'}
            </button>
          </div>
        </ModalShell>
      )}
    </div>
  );
};

// Helper UI Sub-components
const SettingsGroup: React.FC<{
  id: string;
  domId?: string;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  subtitle: string;
  isOpen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}> = ({ domId, icon: Icon, title, subtitle, isOpen, onToggle, children }) => (
  <section id={domId} className="rounded-[20px] bg-[var(--surface)] border border-[var(--border)] overflow-hidden">
    <button
      type="button"
      onClick={onToggle}
      className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-[var(--surface-2)]/60 transition cursor-pointer"
    >
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-9 h-9 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] flex items-center justify-center text-[var(--accent-text)] shrink-0">
          <Icon className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-[var(--text)]">{title}</h2>
          <p className="text-[11px] text-[var(--text-muted)] truncate">{subtitle}</p>
        </div>
      </div>
      <ChevronDown
        className={`w-4 h-4 text-[var(--text-muted)] shrink-0 transition-transform ${
          isOpen ? 'rotate-180' : ''
        }`}
      />
    </button>
    {isOpen && <div className="px-5 pb-5 pt-2 border-t border-[var(--border)]">{children}</div>}
  </section>
);

const ToggleRow: React.FC<{
  label: string;
  description: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}> = ({ label, description, checked, onChange }) => (
  <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] cursor-pointer">
    <div className="min-w-0">
      <div className="text-xs font-semibold text-[var(--text)]">{label}</div>
      <div className="text-[11px] text-[var(--text-muted)]">{description}</div>
    </div>
    <input
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      className="w-4 h-4 accent-[var(--accent)] shrink-0 cursor-pointer"
    />
  </label>
);

const ModalShell: React.FC<{ title: string; onClose: () => void; children: React.ReactNode }> = ({
  title,
  onClose,
  children,
}) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fadeIn">
    <div className="w-full max-w-md rounded-[24px] bg-[var(--surface)] border border-[var(--border)] p-5 shadow-2xl space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-base font-bold text-[var(--text)]">{title}</h3>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-full bg-[var(--surface-2)] text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      {children}
    </div>
  </div>
);
