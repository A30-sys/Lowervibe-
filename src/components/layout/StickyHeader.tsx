import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Bell,
  Bookmark,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Disc3,
  Download,
  ListMusic,
  Megaphone,
  Music2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UploadCloud,
  User as UserIcon,
  UserPlus,
  Volume2,
  VolumeX,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { useAudio } from '../../context/AudioContext';
import { useAuth } from '../../context/AuthContext';
import { formatLocalizedRelativeTime, useLanguage } from '../../context/LanguageContext';
import { useNotifications } from '../../context/NotificationContext';
import { useRouter } from '../../context/RouterContext';
import { useToast } from '../../context/ToastContext';
import { usePlatformSync } from '../../hooks/usePlatformSync';
import { NotificationItem } from '../../types';
import { DEFAULT_ARTWORK_SVG } from '../../utils/artworkFallback';
import { triggerHaptic } from '../../utils/haptics';
import {
  getSavedNotificationSoundProfile,
  NOTIFICATION_SOUND_PROFILES,
  NotificationSoundProfileId,
  playNotificationSound,
  previewNotificationSound,
  sanitizeNotificationArtwork,
  sanitizeNotificationRoute,
  setSavedNotificationSoundProfile,
  showDeviceNotification,
} from '../../utils/notificationSound';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { isRunningInsideNativeAndroidApk } from '../../services/nativeAndroidBridge';
import { openPwaInstallPrompt } from '../../utils/pwaManifest';
import { LowerVibeLogo } from '../brand/LowerVibeLogo';
import { AnimatedReminderIcon } from '../common/AnimatedReminderIcon';

interface StickyHeaderProps {
  onOpenSearch?: () => void;
  onOpenAccount: () => void;
  onLogoClick: () => void;
}

export const StickyHeader: React.FC<StickyHeaderProps> = ({
  onOpenAccount,
  onLogoClick,
}) => {
  const { isPlaying } = useAudio();
  const { currentUser, isArtist, isAdmin, userSettings, updateUserSettings } = useAuth();
  const { language, t } = useLanguage();
  const {
    notifications,
    unreadCount,
    isNotificationPinned,
    togglePinNotification,
    dismissNotification,
    isNotificationRead,
    markAsRead,
    markAllAsRead,
    activePlatformBanners,
    refreshBanners,
    fcmStatus,
    hasVapidKey,
    enablePushNotifications,
  } = useNotifications();
  const { showToast } = useToast();
  const { currentRoute, navigate } = useRouter();
  const { syncWholePlatform, isSyncing } = usePlatformSync();

  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [notifFilter, setNotifFilter] = useState<'all' | 'unread' | 'saved' | 'news'>('all');
  const [soundPanelOpen, setSoundPanelOpen] = useState(false);
  const [soundProfile, setSoundProfile] = useState<NotificationSoundProfileId>(() =>
    getSavedNotificationSoundProfile()
  );
  const {
    isInstallable: hasNativeInstallPrompt,
    isMainInstalled,
    isStandalone: isPwaStandalone,
    isCreatorInstalled: isCreatorPwaInstalled,
    isCreatorStandalone,
    isAndroid,
    install: triggerDirectInstall,
  } = usePWAInstall();
  const [notifPermission, setNotifPermission] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );
  const notifContainerRef = useRef<HTMLDivElement>(null);

  const isNativeApk = isRunningInsideNativeAndroidApk();

  const canInstallArtistApp = Boolean(
    currentUser &&
      (isArtist ||
        isAdmin ||
        currentUser.role === 'artist' ||
        currentUser.applicationStatus === 'approved')
  );

  const handleHeaderInstallTap = async (target: 'main' | 'creator') => {
    triggerHaptic('tap');
    if (isAndroid && target === 'main') {
      openPwaInstallPrompt(target);
      return;
    }
    if (hasNativeInstallPrompt) {
      const outcome = await triggerDirectInstall(target);
      if (outcome === 'accepted') {
        triggerHaptic('confirm');
        showToast(
          language === 'ny'
            ? 'Pulogalamu ya LOWERVIBE ikuikidwa!'
            : `Installing ${target === 'creator' ? 'LOWERVIBE Creator' : 'LOWERVIBE'}...`,
          'success'
        );
        return;
      }
    }
    openPwaInstallPrompt(target);
  };

  useEffect(() => {
    if (!isNotifOpen) return;
    void refreshBanners();
    const handleClickOutside = (e: MouseEvent) => {
      if (notifContainerRef.current && !notifContainerRef.current.contains(e.target as Node)) {
        setIsNotifOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isNotifOpen, refreshBanners]);

  const isUpdateType = (type: NotificationItem['type']) =>
    type === 'new_release' ||
    type === 'news' ||
    type === 'system' ||
    type === 'withdrawal_status' ||
    type === 'platform_announcement' ||
    type === 'maintenance' ||
    type === 'new_feature' ||
    type === 'playlist_update' ||
    type === 'account_security' ||
    type === 'upload_completed' ||
    type === 'upload_failed';

  const updatesCount = notifications.filter((item) => isUpdateType(item.type)).length;
  const savedCount = notifications.filter((item) => isNotificationPinned(item.id)).length;

  const filteredNotifications = notifications.filter((item) => {
    if (notifFilter === 'unread') return !isNotificationRead(item);
    if (notifFilter === 'saved') return isNotificationPinned(item.id);
    if (notifFilter === 'news') return isUpdateType(item.type);
    return true;
  });

  const handleNotificationClick = async (item: NotificationItem) => {
    if (!isNotificationRead(item)) {
      await markAsRead(item.id);
    }
    const safeRoute = sanitizeNotificationRoute(item.actionRoute);
    if (safeRoute) {
      navigate(safeRoute);
      setIsNotifOpen(false);
    }
  };

  const getNotificationTypeLabel = (type: NotificationItem['type']): string => {
    switch (type) {
      case 'new_release':
        return 'New Release';
      case 'new_feature':
        return 'Platform Feature';
      case 'platform_announcement':
        return 'Platform Update';
      case 'playlist_update':
        return 'Mix & Charts';
      case 'account_security':
        return 'Security';
      case 'maintenance':
        return 'Maintenance';
      case 'withdrawal_status':
        return 'Payout';
      case 'artist_approved':
        return 'Creator Verified';
      case 'upload_completed':
        return 'Upload Complete';
      case 'news':
        return 'News';
      default:
        return 'Notice';
    }
  };

  const getNotificationActionLabel = (item: NotificationItem): string => {
    if (item.actionLabel && item.actionLabel.trim()) return item.actionLabel;
    const safeRoute = sanitizeNotificationRoute(item.actionRoute);
    if (safeRoute?.startsWith('/artistcreator') || safeRoute?.startsWith('/studio')) {
      return t('open_artist_creator', 'Open Artist Creator →').replace(/\s*→$/, '');
    }
    if (safeRoute?.startsWith('/albums/')) {
      return 'Open Album';
    }
    if (safeRoute?.startsWith('/tracks/')) {
      return 'Play Track';
    }
    if (safeRoute?.startsWith('/artists')) {
      return t('view_artist', 'View Artist →').replace(/\s*→$/, '');
    }
    return t('open_arrow', 'Open →').replace(/\s*→$/, '');
  };

  const renderNotifIcon = (item: NotificationItem) => {
    const safeArt = sanitizeNotificationArtwork(item.artworkUrl);
    if (safeArt) {
      return (
        <img
          src={safeArt}
          alt={item.title}
          referrerPolicy="no-referrer"
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).src = DEFAULT_ARTWORK_SVG;
          }}
          className="w-10 h-10 rounded-xl object-cover border border-[var(--border)] shrink-0 shadow-xs"
        />
      );
    }
    switch (item.type) {
      case 'new_release':
        return (
          <div className="w-10 h-10 rounded-xl bg-[var(--accent)]/15 text-[var(--accent-text)] border border-[var(--accent)]/35 flex items-center justify-center shrink-0">
            <Disc3 className="w-4 h-4" />
          </div>
        );
      case 'artist_approved':
        return (
          <div className="w-10 h-10 rounded-xl bg-[var(--accent)]/15 text-[var(--accent-text)] border border-[var(--accent)]/35 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-4 h-4" />
          </div>
        );
      case 'artist_pending':
        return (
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/35 flex items-center justify-center shrink-0">
            <Clock className="w-4 h-4" />
          </div>
        );
      case 'artist_rejected':
        return (
          <div className="w-10 h-10 rounded-xl bg-[var(--danger)]/15 text-[var(--danger)] border border-[var(--danger)]/35 flex items-center justify-center shrink-0">
            <AlertCircle className="w-4 h-4" />
          </div>
        );
      case 'new_follower':
        return (
          <div className="w-10 h-10 rounded-xl bg-[var(--violet)]/15 text-[var(--violet)] border border-[var(--violet)]/35 flex items-center justify-center shrink-0">
            <UserPlus className="w-4 h-4" />
          </div>
        );
      case 'playlist_update':
        return (
          <div className="w-10 h-10 rounded-xl bg-[var(--violet)]/15 text-[var(--violet)] border border-[var(--violet)]/35 flex items-center justify-center shrink-0">
            <ListMusic className="w-4 h-4" />
          </div>
        );
      case 'upload_completed':
        return (
          <div className="w-10 h-10 rounded-xl bg-[var(--accent)]/15 text-[var(--accent-text)] border border-[var(--accent)]/35 flex items-center justify-center shrink-0">
            <UploadCloud className="w-4 h-4" />
          </div>
        );
      case 'upload_failed':
        return (
          <div className="w-10 h-10 rounded-xl bg-[var(--danger)]/15 text-[var(--danger)] border border-[var(--danger)]/35 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-4 h-4" />
          </div>
        );
      case 'account_security':
        return (
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/35 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-4 h-4" />
          </div>
        );
      case 'maintenance':
        return (
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/35 flex items-center justify-center shrink-0">
            <Wrench className="w-4 h-4" />
          </div>
        );
      case 'new_feature':
        return (
          <div className="w-10 h-10 rounded-xl bg-[var(--violet)]/15 text-[var(--violet)] border border-[var(--violet)]/35 flex items-center justify-center shrink-0">
            <Music2 className="w-4 h-4" />
          </div>
        );
      case 'withdrawal_status':
        return (
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-500 border border-emerald-500/35 flex items-center justify-center shrink-0">
            <Wallet className="w-4 h-4" />
          </div>
        );
      case 'system':
        return (
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
        );
      case 'platform_announcement':
      case 'news':
      default:
        return (
          <div className="w-10 h-10 rounded-xl bg-[var(--violet)]/15 text-[var(--violet)] border border-[var(--violet)]/35 flex items-center justify-center shrink-0">
            <Megaphone className="w-4 h-4" />
          </div>
        );
    }
  };

  const desktopLinks = [
    { label: t('home', 'Home'), path: '/', active: currentRoute.route === 'home' },
    {
      label: t('charts', language === 'ny' ? 'Tchati' : 'Charts'),
      path: '/charts',
      active: currentRoute.route === 'charts',
    },
    {
      label: t('search', 'Search'),
      path: '/search',
      active: currentRoute.route === 'search' || currentRoute.route === 'discover',
    },
    { label: t('library', 'Library'), path: '/library', active: currentRoute.route === 'library' },
    {
      label: t('artist_creator', 'Artist Creator'),
      path: '/artistcreator',
      active: currentRoute.route === 'studio',
    },
  ];

  const totalBadgeCount = unreadCount;

  return (
    <header className="sticky top-0 z-40 w-full bg-[var(--bg)]/[0.97] pt-[env(safe-area-inset-top,0px)] lv-wco-header border-b border-[var(--border)] transition-colors duration-200">
      <div className="max-w-6xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4">
        {/* Left: Brand Logo only */}
        <div className="flex items-center gap-4 shrink-0">
          <LowerVibeLogo size="md" isPlaying={isPlaying} showTagline={false} onClick={onLogoClick} />
        </div>

        {/* Center (Desktop md+): Clean navigation links */}
        <nav
          className="hidden md:flex items-center gap-1 bg-[var(--surface)] p-1 rounded-2xl border border-[var(--border)]"
          aria-label="Main navigation"
        >
          {desktopLinks.map((link) => (
            <button
              key={link.path}
              type="button"
              onClick={() => {
                triggerHaptic('tap');
                navigate(link.path);
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all duration-150 cursor-pointer min-h-[40px] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                link.active
                  ? 'bg-[var(--accent)] text-[var(--accent-contrast)] font-bold shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-2)]'
              }`}
              aria-current={link.active ? 'page' : undefined}
            >
              {link.label}
            </button>
          ))}
        </nav>

        {/* Right: Install App / Creator App + Notification Bell + Avatar */}
        <div className="flex items-center gap-2">
          {canInstallArtistApp &&
          !isPwaStandalone &&
          !isNativeApk &&
          !isCreatorStandalone &&
          !isCreatorPwaInstalled &&
          (!isMainInstalled || currentRoute.route === 'studio') ? (
            <button
              type="button"
              onClick={() => void handleHeaderInstallTap('creator')}
              className="flex items-center gap-1.5 px-2.5 sm:px-3.5 rounded-2xl bg-[var(--accent)] text-[var(--accent-contrast)] hover:brightness-95 transition-all active:scale-95 min-h-[44px] sm:min-h-[48px] cursor-pointer text-xs font-extrabold whitespace-nowrap shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              title={t('creator_app', 'Creator App')}
              aria-label={t('creator_app', 'Creator App')}
            >
              <Download className="w-4 h-4 shrink-0" />
              <span className="sm:hidden">{language === 'ny' ? 'App' : 'App'}</span>
              <span className="hidden sm:inline">{t('creator_app', 'Creator App')}</span>
            </button>
          ) : (
            !isPwaStandalone &&
            !isNativeApk &&
            !isMainInstalled && (
              <button
                type="button"
                onClick={() => void handleHeaderInstallTap('main')}
                className="flex items-center gap-1.5 px-2.5 sm:px-3.5 rounded-2xl bg-[var(--accent)] text-[var(--accent-contrast)] hover:brightness-95 transition-all active:scale-95 min-h-[44px] sm:min-h-[48px] cursor-pointer text-xs font-extrabold whitespace-nowrap shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                title={t('install_app', 'Install App')}
                aria-label={t('install_app', 'Install App')}
              >
                <Download className="w-4 h-4 shrink-0" />
                <span className="sm:hidden">{language === 'ny' ? 'Ikani' : 'Get App'}</span>
                <span className="hidden sm:inline">{t('install_app', 'Install App')}</span>
              </button>
            )
          )}

          {/* Notifications Bell + Adaptive Responsive Notification Drawer */}
          <div className="relative" ref={notifContainerRef}>
            <button
              type="button"
              onClick={() => setIsNotifOpen((prev) => !prev)}
              className={`relative rounded-2xl border transition-all active:scale-95 min-h-[46px] min-w-[46px] sm:min-h-[48px] sm:min-w-[48px] flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                isNotifOpen
                  ? 'bg-[var(--surface-2)] text-[var(--text)] border-[var(--violet)] shadow-sm'
                  : 'bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)] border-[var(--border)] hover:border-[var(--border-strong)]'
              }`}
              title={t('notifications', 'Notifications')}
              aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
              aria-expanded={isNotifOpen}
              aria-haspopup="dialog"
            >
              <AnimatedReminderIcon
                variant="bell"
                active={totalBadgeCount > 0 || isPlaying}
                isPlaying={isPlaying}
                size="sm"
              />
              {totalBadgeCount > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] text-[10px] font-bold font-mono tabular-nums flex items-center justify-center shadow-xs">
                  {totalBadgeCount > 99 ? '99+' : totalBadgeCount}
                </span>
              )}
            </button>

            {isNotifOpen && (
              <>
                {/* Backdrop scrim on mobile */}
                <div
                  className="fixed inset-0 bg-black/55 backdrop-blur-[2px] sm:hidden z-40 animate-fadeIn"
                  onClick={() => setIsNotifOpen(false)}
                  aria-hidden="true"
                />

                <div
                  role="dialog"
                  aria-label={t('notifications', 'Notifications')}
                  className="fixed inset-x-0 bottom-0 sm:inset-x-auto sm:bottom-auto sm:absolute sm:right-0 sm:top-14 sm:w-[432px] rounded-t-[28px] sm:rounded-[24px] bg-[var(--surface)] border-t sm:border border-[var(--border-strong)] shadow-[0_24px_60px_rgba(0,0,0,0.42)] overflow-hidden z-50 animate-player-pop-up sm:animate-slide-up flex flex-col max-h-[84dvh] sm:max-h-[580px] pb-[env(safe-area-inset-bottom,0px)] sm:pb-0"
                >
                  <div className="sm:hidden pt-2 pb-0.5 flex justify-center shrink-0">
                    <span className="w-10 h-1 rounded-full bg-[var(--border-strong)]" />
                  </div>

                  {/* Panel Header */}
                  <div className="px-4 py-3 sm:py-3.5 border-b border-[var(--border)] flex items-center justify-between gap-2 shrink-0">
                    <div className="min-w-0 flex items-center gap-2.5">
                      <AnimatedReminderIcon
                        variant="player"
                        active={unreadCount > 0 || isPlaying}
                        isPlaying={isPlaying}
                        size="md"
                      />
                      <div className="min-w-0">
                        <h3 className="text-[15px] font-extrabold text-[var(--text)] font-heading tracking-tight">
                          {t('notifications', 'Notifications')}
                        </h3>
                        <p className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] mt-0.5">
                          {unreadCount > 0
                            ? t('unread_count', '{count} unread', { count: unreadCount })
                            : t('all_caught_up', 'All caught up')}{' '}
                          · {t('total_count', '{count} total', { count: notifications.length })}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={isSyncing}
                        onClick={async () => {
                          triggerHaptic('tap');
                          const result = await syncWholePlatform({ reason: 'button' });
                          if (result.offline) {
                            showToast(
                              language === 'ny'
                                ? 'Muli popanda intaneti — mndandanda wanu wakonzedwa.'
                                : 'Offline — local library refreshed.',
                              'info'
                            );
                          } else {
                            triggerHaptic('confirm');
                            showToast(
                              language === 'ny'
                                ? `Pulatifomu yakonzedwa · nyimbo ${result.trackCount}`
                                : `Platform synced · ${result.trackCount} songs ready`,
                              'success'
                            );
                          }
                        }}
                        className="min-w-[40px] min-h-[40px] px-2.5 rounded-xl border bg-[var(--surface-2)] hover:border-[var(--border-strong)] border-[var(--border)] text-[var(--text)] flex items-center justify-center gap-1.5 transition cursor-pointer text-[11px] font-semibold disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                        title={language === 'ny' ? 'Konzerani pulatifomu yonse' : 'Sync whole platform'}
                        aria-label={language === 'ny' ? 'Konzerani pulatifomu' : 'Sync platform'}
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 text-[var(--accent-text)] ${
                            isSyncing ? 'animate-spin' : ''
                          }`}
                        />
                        <span className="hidden sm:inline">
                          {isSyncing
                            ? language === 'ny'
                              ? 'Ikugwira...'
                              : 'Syncing'
                            : language === 'ny'
                            ? 'Konza'
                            : 'Sync'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setSoundPanelOpen((prev) => !prev)}
                        className={`min-w-[40px] min-h-[40px] px-2.5 rounded-xl border flex items-center justify-center gap-1 transition cursor-pointer text-[11px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                          soundPanelOpen
                            ? 'bg-[var(--accent)]/15 border-[var(--accent)] text-[var(--accent-text)]'
                            : 'bg-[var(--surface-2)] hover:border-[var(--border-strong)] border-[var(--border)] text-[var(--text)]'
                        }`}
                        title="Sound settings & chime profile"
                        aria-label="Notification sound settings"
                        aria-expanded={soundPanelOpen}
                      >
                        {userSettings.notifications.soundEnabled === false ? (
                          <VolumeX className="w-4 h-4 text-[var(--text-muted)]" />
                        ) : (
                          <Volume2 className="w-4 h-4 text-[var(--accent-text)]" />
                        )}
                        <span className="hidden sm:inline">Sound</span>
                      </button>

                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={markAllAsRead}
                          className="inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-xl bg-[var(--surface-2)] hover:border-[var(--border-strong)] border border-[var(--border)] text-[11px] font-semibold text-[var(--text)] transition cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                        >
                          <CheckCheck className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                          <span>{t('mark_all_read', 'Mark all read')}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setIsNotifOpen(false)}
                        className="min-w-[40px] min-h-[40px] rounded-xl text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-2)] flex items-center justify-center transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                        aria-label={t('close', 'Close')}
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Sound & Memorized Chime Controls Strip */}
                  {soundPanelOpen && (
                    <div className="px-4 py-3 bg-[var(--surface-2)]/70 border-b border-[var(--border)] space-y-2.5 shrink-0">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-bold text-[var(--text)]">
                          <Music2 className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                          <span>Chime Tone &amp; Audio Alerts</span>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            const next = userSettings.notifications.soundEnabled === false;
                            await updateUserSettings({ notifications: { soundEnabled: next } });
                            if (next) void previewNotificationSound(soundProfile, 'artist');
                          }}
                          className={`px-3 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition ${
                            userSettings.notifications.soundEnabled === false
                              ? 'bg-[var(--surface)] border-[var(--border)] text-[var(--text-muted)]'
                              : 'bg-[var(--accent)] text-[var(--accent-contrast)] border-[var(--accent)]'
                          }`}
                        >
                          {userSettings.notifications.soundEnabled === false ? 'Muted' : 'Active'}
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5">
                        {NOTIFICATION_SOUND_PROFILES.map((opt) => {
                          const selected = soundProfile === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => {
                                setSoundProfile(opt.id);
                                setSavedNotificationSoundProfile(opt.id);
                                void previewNotificationSound(opt.id, 'release');
                              }}
                              className={`p-2 rounded-xl border text-left transition cursor-pointer ${
                                selected
                                  ? 'bg-[var(--surface)] border-[var(--accent)] text-[var(--text)]'
                                  : 'bg-[var(--surface)]/50 border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]'
                              }`}
                            >
                              <div className="text-[11px] font-bold flex items-center justify-between gap-1">
                                <span className="truncate">{opt.label}</span>
                                {selected && <Check className="w-3 h-3 text-[var(--accent-text)] shrink-0" />}
                              </div>
                              <div className="text-[10px] opacity-80 truncate">{opt.description}</div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* OS & Background Lock-Screen Push Prompt Bar */}
                  {(notifPermission === 'default' ||
                    (notifPermission === 'granted' &&
                      hasVapidKey &&
                      fcmStatus !== 'registered')) && (
                    <div className="px-4 py-2.5 bg-[var(--accent)]/10 border-b border-[var(--border)] flex items-center justify-between gap-2.5 text-xs shrink-0">
                      <span className="text-[var(--text)] font-medium leading-snug">
                        {notifPermission === 'granted'
                          ? t('fcm_push_title', 'Connect background reminders even when Chrome is closed')
                          : t(
                              'enable_alerts_banner',
                              'Enable background notifications for music reminders & releases even when Chrome is closed'
                            )}
                      </span>
                      <button
                        type="button"
                        disabled={fcmStatus === 'registering'}
                        onClick={async () => {
                          try {
                            const perm =
                              notifPermission === 'granted'
                                ? 'granted'
                                : await Notification.requestPermission();
                            setNotifPermission(perm);
                            if (perm === 'granted') {
                              await updateUserSettings({
                                notifications: {
                                  newReleasesPush: true,
                                  payoutUpdatesPush: true,
                                  productNewsPush: true,
                                  playlistUpdatesPush: true,
                                  soundEnabled: true,
                                },
                              });
                              if (hasVapidKey) {
                                const res = await enablePushNotifications();
                                if (res.ok) {
                                  showToast(t('fcm_push_active', 'Background lock-screen reminders active'), 'success');
                                } else if (res.error) {
                                  showToast(res.error, 'info');
                                }
                              }
                              void playNotificationSound('artist', { bypassCooldown: true });
                              void showDeviceNotification({
                                title: 'LOWERVIBE reminders enabled',
                                body: 'You will receive morning-to-night music reminders and new releases whenever you have internet — even when Chrome is closed.',
                                url: '/discover',
                                tag: 'lv-alerts-enabled',
                                actionLabel: 'Listen',
                                renotify: true,
                              });
                            }
                          } catch {}
                        }}
                        className="px-3.5 py-1.5 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] font-bold cursor-pointer shrink-0 min-h-[38px] text-xs whitespace-nowrap disabled:opacity-60"
                      >
                        {fcmStatus === 'registering'
                          ? t('fcm_push_syncing', 'Connecting...')
                          : t('enable', 'Enable')}
                      </button>
                    </div>
                  )}

                  {/* Interactive Filter Bar */}
                  <div
                    role="tablist"
                    aria-label="Notification filter"
                    className="px-3 py-2 border-b border-[var(--border)] bg-[var(--surface-2)]/45 grid grid-cols-4 gap-1 shrink-0"
                  >
                    {[
                      {
                        id: 'all' as const,
                        label: t('notif_tab_all', 'All'),
                        count: notifications.length,
                      },
                      {
                        id: 'unread' as const,
                        label: t('notif_tab_unread', 'Unread'),
                        count: unreadCount,
                      },
                      {
                        id: 'saved' as const,
                        label: 'Saved',
                        count: savedCount,
                      },
                      {
                        id: 'news' as const,
                        label: t('notif_tab_updates', 'Updates'),
                        count: updatesCount,
                      },
                    ].map((tab) => {
                      const active = notifFilter === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setNotifFilter(tab.id)}
                          className={`min-h-[38px] px-2 rounded-xl text-[11px] font-semibold transition cursor-pointer flex items-center justify-center gap-1 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                            active
                              ? 'bg-[var(--accent)] text-[var(--accent-contrast)] font-bold shadow-xs'
                              : 'text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-2)]'
                          }`}
                        >
                          <span>{tab.label}</span>
                          {tab.count > 0 && (
                            <span className="font-mono text-[10px] tabular-nums opacity-85">
                              {tab.count}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Scrollable Notification & Active Platform Alerts Body */}
                  <div className="flex-1 overflow-y-auto overscroll-contain">
                    {/* Active Platform Alert Banners Section (syncs seamlessly across Browser & installed WebApp) */}
                    {activePlatformBanners.length > 0 && notifFilter !== 'saved' && (
                      <div className="px-3.5 pt-3 pb-2.5 border-b border-[var(--border)] bg-[var(--surface-2)]/25 space-y-2">
                        <div className="flex items-center justify-between px-0.5">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                            {t('active_alerts', 'Active platform alerts')}
                          </span>
                          <span className="text-[11px] font-mono tabular-nums text-[var(--accent-text)] font-bold">
                            {activePlatformBanners.length}
                          </span>
                        </div>
                        <div className="space-y-2">
                          {activePlatformBanners.slice(0, 3).map((banner) => {
                            const safeBannerArt = sanitizeNotificationArtwork(banner.artworkUrl);
                            const safeBannerRoute = sanitizeNotificationRoute(banner.actionRoute);
                            return (
                              <div
                                key={banner.id}
                                className="p-3 rounded-2xl bg-[var(--surface)] border border-[var(--border-strong)] flex items-start gap-2.5 shadow-xs"
                              >
                                {safeBannerArt ? (
                                  <img
                                    src={safeBannerArt}
                                    alt={banner.title}
                                    referrerPolicy="no-referrer"
                                    onError={(e) => {
                                      (e.currentTarget as HTMLImageElement).src = DEFAULT_ARTWORK_SVG;
                                    }}
                                    className="w-9 h-9 rounded-xl object-cover border border-[var(--border)] shrink-0"
                                  />
                                ) : (
                                  <div className="w-9 h-9 rounded-xl bg-[var(--accent)]/15 text-[var(--accent-text)] border border-[var(--accent)]/30 flex items-center justify-center shrink-0">
                                    <Megaphone className="w-4 h-4" />
                                  </div>
                                )}
                                <div className="min-w-0 flex-1">
                                  <p className="text-xs font-bold text-[var(--text)] leading-snug line-clamp-1">
                                    {banner.title}
                                  </p>
                                  <p className="text-[11.5px] text-[var(--text-muted)] leading-snug line-clamp-2 mt-0.5">
                                    {banner.message}
                                  </p>
                                  {(safeBannerRoute || banner.onAction) && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (banner.onAction) {
                                          banner.onAction();
                                        } else if (safeBannerRoute) {
                                          navigate(safeBannerRoute);
                                        }
                                        setIsNotifOpen(false);
                                      }}
                                      className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-bold text-[var(--accent-text)] hover:underline cursor-pointer"
                                    >
                                      <span>{banner.actionLabel || t('open_arrow', 'Open →').replace(/\s*→$/, '')}</span>
                                      <ArrowRight className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Personal & Broadcast Notification Feed */}
                    {filteredNotifications.length === 0 ? (
                      <div className="px-6 py-10 text-center space-y-2.5">
                        <div className="w-12 h-12 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] flex items-center justify-center mx-auto text-[var(--text-muted)]">
                          {notifFilter === 'saved' ? <Bookmark className="w-5 h-5" /> : <Bell className="w-5 h-5" />}
                        </div>
                        <p className="text-sm font-bold text-[var(--text)]">
                          {notifFilter === 'unread'
                            ? t('no_unread_notifs', 'No unread notifications')
                            : notifFilter === 'saved'
                            ? 'No saved notifications yet'
                            : notifFilter === 'news'
                            ? t('no_updates_yet', 'No updates yet')
                            : t('no_notifs_yet', 'No notifications yet')}
                        </p>
                        <p className="text-xs text-[var(--text-muted)] max-w-xs mx-auto leading-relaxed">
                          {notifFilter === 'saved'
                            ? 'Tap the bookmark icon on any release, chart alert, or update to keep it memorized here.'
                            : notifFilter === 'unread'
                            ? t(
                                'no_unread_desc',
                                'You have read all incoming creator and account activity.'
                              )
                            : t(
                                'no_notifs_desc',
                                'Studio approvals, upload updates, and releases appear here.'
                              )}
                        </p>
                      </div>
                    ) : (
                      <div className="p-2.5 space-y-1.5">
                        {filteredNotifications.map((item) => {
                          const read = isNotificationRead(item);
                          const pinned = isNotificationPinned(item.id);
                          const safeRoute = sanitizeNotificationRoute(item.actionRoute);
                          return (
                            <div
                              key={item.id}
                              className={`group rounded-2xl border transition-all duration-150 ${
                                pinned
                                  ? 'bg-[var(--surface-2)]/85 border-[var(--accent)]/40 shadow-xs'
                                  : !read
                                  ? 'bg-[var(--surface-2)]/65 border-[var(--border-strong)] shadow-xs'
                                  : 'bg-transparent border-[var(--border)]/50 hover:bg-[var(--surface-2)]/40 hover:border-[var(--border)]'
                              }`}
                            >
                              <div className="p-3 flex items-start gap-2.5">
                                <button
                                  type="button"
                                  onClick={() => handleNotificationClick(item)}
                                  className="flex-1 min-w-0 flex items-start gap-3 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] rounded-xl"
                                >
                                  {renderNotifIcon(item)}
                                  <div className="flex-1 min-w-0 space-y-1">
                                    <div className="flex items-start justify-between gap-2">
                                      <span
                                        className={`text-[13px] leading-snug line-clamp-1 ${
                                          read && !pinned
                                            ? 'font-semibold text-[var(--text-dim)]'
                                            : 'font-bold text-[var(--text)]'
                                        }`}
                                      >
                                        {item.title}
                                      </span>
                                      <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                                        <span className="text-[10px] font-mono tabular-nums text-[var(--text-muted)]">
                                          {formatLocalizedRelativeTime(item.createdAt, language)}
                                        </span>
                                        {!read && (
                                          <span
                                            className="w-2 h-2 rounded-full bg-[var(--accent)]"
                                            aria-label={t('notif_tab_unread', 'Unread')}
                                          />
                                        )}
                                      </div>
                                    </div>
                                    <div className="text-[10.5px] font-semibold text-[var(--accent-text)]">
                                      {getNotificationTypeLabel(item.type)}
                                      {pinned ? ' · Saved' : ''}
                                    </div>
                                    <p className="text-xs text-[var(--text-muted)] leading-relaxed line-clamp-3">
                                      {item.message}
                                    </p>
                                  </div>
                                </button>

                                <div className="flex flex-col gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      togglePinNotification(item.id);
                                      showToast(
                                        pinned ? 'Removed from saved' : 'Notification saved for later'
                                      );
                                    }}
                                    className={`w-8 h-8 rounded-lg border flex items-center justify-center transition cursor-pointer ${
                                      pinned
                                        ? 'bg-[var(--accent)]/15 border-[var(--accent)]/40 text-[var(--accent-text)]'
                                        : 'bg-[var(--surface)]/70 border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]'
                                    }`}
                                    title={pinned ? 'Unsave notification' : 'Save notification'}
                                    aria-label={pinned ? 'Unsave notification' : 'Save notification'}
                                  >
                                    <Bookmark className={`w-3.5 h-3.5 ${pinned ? 'fill-current' : ''}`} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      dismissNotification(item.id);
                                    }}
                                    className="w-8 h-8 rounded-lg bg-[var(--surface)]/70 border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--danger)] flex items-center justify-center transition cursor-pointer"
                                    title="Hide notification"
                                    aria-label="Hide notification"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>

                              {(safeRoute || !read) && (
                                <div className="px-3 pb-2.5 pl-[64px] flex items-center justify-between gap-2">
                                  {safeRoute ? (
                                    <button
                                      type="button"
                                      onClick={() => handleNotificationClick(item)}
                                      className="inline-flex items-center gap-1 text-[11.5px] font-bold text-[var(--accent-text)] hover:underline cursor-pointer min-h-[30px]"
                                    >
                                      <span>{getNotificationActionLabel(item)}</span>
                                      <ArrowRight className="w-3 h-3" />
                                    </button>
                                  ) : (
                                    <span />
                                  )}

                                  {!read && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        void markAsRead(item.id);
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--surface)] hover:bg-[var(--bg)] border border-[var(--border)] text-[10.5px] font-semibold text-[var(--text-muted)] hover:text-[var(--text)] transition cursor-pointer"
                                    >
                                      <Check className="w-3 h-3 text-[var(--accent-text)]" />
                                      <span>{t('mark_read', 'Mark read')}</span>
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Profile Avatar Button */}
          <button
            type="button"
            onClick={onOpenAccount}
            className="flex items-center gap-2 p-1.5 pr-2 sm:pr-3 rounded-2xl bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--border-strong)] transition-all active:scale-95 min-h-[46px] sm:min-h-[48px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            title={currentUser ? `${currentUser.name}` : t('sign_in', 'Sign in')}
            aria-label={t('profile', 'Profile')}
          >
            {currentUser?.avatar ? (
              <img
                src={currentUser.avatar}
                alt={currentUser.name}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-cover border border-[var(--border)]"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-[var(--violet)]/15 text-[var(--violet)] flex items-center justify-center">
                <UserIcon className="w-4 h-4" />
              </div>
            )}
            <span className="hidden sm:inline text-xs font-semibold text-[var(--text)] max-w-[100px] truncate">
              {currentUser ? currentUser.name : t('sign_in', 'Sign in')}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
};
