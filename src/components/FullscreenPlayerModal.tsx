import {
  AlertCircle,
  AlignLeft,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Clock,
  Download,
  Eye,
  EyeOff,
  Flag,
  Gauge,
  Heart,
  ListMusic,
  ListPlus,
  Loader2,
  Maximize2,
  MessageCircle,
  MessageSquare,
  Minimize2,
  Moon,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  Repeat1,
  Send,
  Share2,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioQualityPreference,
  isTrackLosslessSource,
  useAudio,
  usePlaybackTime,
} from '../context/AudioContext';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useRouter } from '../context/RouterContext';
import { useToast } from '../context/ToastContext';
import { DEFAULT_ARTWORK_SVG, DEFAULT_AVATAR_SVG } from '../utils/artworkFallback';
import { useBatterySaver } from '../utils/batterySaver';
import { ExtractedPalette, extractDominantColor } from '../utils/colorExtract';
import { formatTime, getTrackDurationSeconds, getTrackLikeCount, isLocalOfflineTrack, isTrackLikedByUser } from '../utils/formatters';
import { translateGenreCategory } from '../utils/genreCategories';
import { triggerHaptic } from '../utils/haptics';
import { parseLrc } from '../utils/lrcParser';
import { SafeImage } from './SafeImage';
import { getShortTrackShareUrl } from '../utils/shareLinks';
import { LowervibeCornerWatermark } from './brand/LowerVibeLogo';
import { SyncedLyricsStage } from './player/SyncedLyricsStage';

export const FullscreenPlayerModal: React.FC = () => {
  const {
    tracks,
    offlineDeviceTracks,
    artists,
    currentTrack,
    activeTrackLyrics,
    isLyricsLoading,
    reloadActiveTrackLyrics,
    isPlaying,
    isBuffering,
    volume,
    isMuted,
    isFullscreenPlayerOpen,
    fullscreenPlayerTab,
    setIsFullscreenPlayerOpen,
    setFullscreenPlayerTab,
    togglePlayPause,
    seekTo,
    playNextTrack,
    playPrevTrack,
    repeatMode,
    cycleRepeatMode,
    isShuffling,
    toggleShuffle,
    setVolume,
    toggleMute,
    downloadTrack,
    setActiveShareTrack,
    openPlaylistModal,
    playTrack,
    queue,
    playHistory,
    reorderQueue,
    removeFromQueue,
    clearQueue,
    crossfadeSeconds,
    setCrossfadeSeconds,
    playbackRate,
    setPlaybackRate,
    audioQuality,
    effectiveAudioQuality,
    effectiveBitrateKbps,
    estimatedMbPerMinute,
    setAudioQuality,
    playbackError,
    retryPlayback,
    sleepTimerMinutes,
    sleepAtEndOfTrack,
    sleepTimerRemainingSeconds,
    setSleepTimer,
    setSleepAtEndOfTrack,
    cancelSleepTimer,
    addCommentToTrack,
    deleteTrackComment,
    moderateTrackComment,
    submitContentReportRecord,
  } = useAudio();

  const { currentTime, duration } = usePlaybackTime();
  const { currentUser, isAdmin, toggleLikeTrack } = useAuth();
  const { language, t } = useLanguage();
  const { navigate } = useRouter();
  const { showToast } = useToast();
  const isNy = language === 'ny';

  const activeTab = fullscreenPlayerTab;
  const setActiveTab = setFullscreenPlayerTab;
  const [commentText, setCommentText] = useState('');
  const [isClosing, setIsClosing] = useState(false);
  const [closingFromDrag, setClosingFromDrag] = useState(false);
  const [isDraggingSheet, setIsDraggingSheet] = useState(false);
  const [dragOffset, setDragOffset] = useState<number>(0);
  const modalScrollRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const closeRafRef = useRef<number | null>(null);
  const sheetDragRef = useRef<{
    pointerId: number;
    startY: number;
    startX: number;
    lastY: number;
    lastTime: number;
    velocityY: number;
    startTime: number;
    active: boolean;
    fromHandle: boolean;
    latched: boolean;
  } | null>(null);
  const [artSwipeX, setArtSwipeX] = useState<number>(0);
  const [isArtDragging, setIsArtDragging] = useState<boolean>(false);
  const [artSlideDir, setArtSlideDir] = useState<'next' | 'prev' | null>(null);
  const artTouchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const artGestureAxisRef = useRef<'horizontal' | 'vertical' | null>(null);
  const artCommitTimerRef = useRef<number | null>(null);
  const pendingSlideDirRef = useRef<'next' | 'prev' | null>(null);
  const prevTrackIdRef = useRef<string | null>(null);
  const [likePopping, setLikePopping] = useState(false);
  const [palette, setPalette] = useState<ExtractedPalette>({
    primary: 'rgba(124, 92, 255, 0.34)',
    secondary: 'rgba(198, 255, 61, 0.14)',
  });
  const [openDrawer, setOpenDrawer] = useState<'sleep' | 'speed' | 'quality' | null>(null);
  const [isLyricsExpanded, setIsLyricsExpanded] = useState(false);
  const [expandedColumn, setExpandedColumn] = useState<'lyrics' | 'queue' | 'comments' | null>(null);
  const { active: batterySaverActive } = useBatterySaver();
  const [scrubPercent, setScrubPercent] = useState<number | null>(null);
  const isRangeScrubbingRef = useRef<boolean>(false);

  const safeCurrentTime = Number.isFinite(currentTime) && currentTime >= 0 ? currentTime : 0;
  const rawDur = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const fallbackTrackDur = Number(currentTrack?.durationSeconds || 0);
  const safeFallbackDur = Number.isFinite(fallbackTrackDur) && fallbackTrackDur > 0 ? fallbackTrackDur : 0;
  const effectiveDuration = Math.max(rawDur, safeFallbackDur);

  const emptySyncedLyrics = useMemo(() => parseLrc(''), []);
  const localParsedLyrics = useMemo(() => parseLrc(currentTrack?.lyrics), [currentTrack?.lyrics]);
  const resolvedLyrics =
    activeTrackLyrics && activeTrackLyrics.trackId === currentTrack?.id ? activeTrackLyrics : null;
  const parsedLyrics = resolvedLyrics
    ? resolvedLyrics.parsed
    : localParsedLyrics.isSynced
    ? localParsedLyrics
    : emptySyncedLyrics;
  const lyricsSource = resolvedLyrics
    ? resolvedLyrics.source
    : localParsedLyrics.isSynced
    ? 'track'
    : 'none';

  // Extract dominant color from album cover for background tint
  useEffect(() => {
    let active = true;
    if (!currentTrack?.coverArt) {
      setPalette({
        primary: 'rgba(124, 92, 255, 0.34)',
        secondary: 'rgba(198, 255, 61, 0.14)',
      });
      return;
    }
    extractDominantColor(currentTrack.coverArt).then((result) => {
      if (active) setPalette(result);
    });
    return () => {
      active = false;
    };
  }, [currentTrack?.coverArt]);

  useEffect(() => {
    if (isFullscreenPlayerOpen) {
      if (closeRafRef.current !== null) {
        window.cancelAnimationFrame(closeRafRef.current);
        closeRafRef.current = null;
      }
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      setIsClosing(false);
      setClosingFromDrag(false);
      setDragOffset(0);
      setIsDraggingSheet(false);
    }
  }, [isFullscreenPlayerOpen]);

  const requestClose = (fromDrag = false) => {
    if (isClosing) return;
    triggerHaptic('dismiss');
    const shouldGlideFromDrag = fromDrag === true && dragOffset > 8;
    setIsDraggingSheet(false);
    setClosingFromDrag(shouldGlideFromDrag);
    setIsClosing(true);

    if (shouldGlideFromDrag) {
      const targetY = typeof window !== 'undefined' ? window.innerHeight + 36 : 940;
      if (closeRafRef.current !== null) {
        window.cancelAnimationFrame(closeRafRef.current);
      }
      closeRafRef.current = window.requestAnimationFrame(() => {
        closeRafRef.current = null;
        setDragOffset(targetY);
      });
    } else {
      setDragOffset(0);
    }

    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setIsClosing(false);
      setClosingFromDrag(false);
      setDragOffset(0);
      setIsFullscreenPlayerOpen(false);
    }, 250);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreenPlayerOpen) {
        requestClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFullscreenPlayerOpen]);

  const playableTracks = useMemo(() => {
    if (currentTrack && isLocalOfflineTrack(currentTrack)) {
      return offlineDeviceTracks.filter((t) => !t.isDraft && !t.isDeranked);
    }
    return tracks.filter((t) => !t.isDraft && !t.isDeranked && !isLocalOfflineTrack(t));
  }, [currentTrack, offlineDeviceTracks, tracks]);

  const nextTrackCandidate = useMemo(() => {
    if (!currentTrack) return null;
    const queued = queue.find((t) => !t.isDraft && !t.isDeranked && t.id !== currentTrack.id);
    if (queued) return queued;
    if (playableTracks.length <= 1) return null;
    const idx = playableTracks.findIndex((t) => t.id === currentTrack.id);
    if (idx >= 0) {
      const candidate = playableTracks[(idx + 1) % playableTracks.length];
      return candidate && candidate.id !== currentTrack.id ? candidate : null;
    }
    return playableTracks[0]?.id !== currentTrack.id ? playableTracks[0] || null : null;
  }, [currentTrack, queue, playableTracks]);

  const prevTrackCandidate = useMemo(() => {
    if (!currentTrack) return null;
    const recentPrev = playHistory.find(
      (item) => item.trackId !== currentTrack.id && !item.track.isDraft && !item.track.isDeranked
    )?.track;
    if (playableTracks.length <= 1) return recentPrev || null;
    const idx = playableTracks.findIndex((t) => t.id === currentTrack.id);
    if (idx >= 0) {
      const candidate = playableTracks[(idx - 1 + playableTracks.length) % playableTracks.length];
      if (candidate && candidate.id !== currentTrack.id) return candidate;
    }
    return recentPrev || null;
  }, [currentTrack, playableTracks, playHistory]);

  useEffect(() => {
    const nextId = currentTrack?.id || null;
    if (prevTrackIdRef.current && nextId && prevTrackIdRef.current !== nextId) {
      const dir = pendingSlideDirRef.current || 'next';
      pendingSlideDirRef.current = null;
      setArtSlideDir(dir);
      const timer = window.setTimeout(() => setArtSlideDir(null), 300);
      prevTrackIdRef.current = nextId;
      return () => window.clearTimeout(timer);
    }
    prevTrackIdRef.current = nextId;
  }, [currentTrack?.id]);

  useEffect(() => {
    return () => {
      if (artCommitTimerRef.current !== null) {
        window.clearTimeout(artCommitTimerRef.current);
      }
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
      if (closeRafRef.current !== null) {
        window.cancelAnimationFrame(closeRafRef.current);
      }
    };
  }, []);

  if (!isFullscreenPlayerOpen || !currentTrack) return null;

  const isLiked = isTrackLikedByUser(currentTrack, currentUser);
  const likeCount = getTrackLikeCount(currentTrack);
  const liveProgressPercent =
    effectiveDuration > 0 && Number.isFinite(effectiveDuration)
      ? Math.min(100, Math.max(0, (safeCurrentTime / effectiveDuration) * 100))
      : 0;
  const progressPercent = scrubPercent !== null ? scrubPercent : liveProgressPercent;
  const displayedTime =
    scrubPercent !== null && effectiveDuration > 0
      ? (scrubPercent / 100) * effectiveDuration
      : safeCurrentTime;
  const losslessAvailable = isTrackLosslessSource(currentTrack);

  const handleSheetPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isClosing || isLyricsExpanded) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const target = e.target as HTMLElement | null;
    if (target && target.closest('input, textarea, select')) return;

    const isPullZone = Boolean(target?.closest('[data-sheet-pull-handle]'));
    if (!isPullZone && target?.closest('button, a')) return;

    const scrollTop = modalScrollRef.current?.scrollTop || 0;
    if (!isPullZone && scrollTop > 4) return;

    const now = performance.now();
    sheetDragRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startX: e.clientX,
      lastY: e.clientY,
      lastTime: now,
      velocityY: 0,
      startTime: now,
      active: false,
      fromHandle: isPullZone,
      latched: false,
    };
  };

  const handleSheetPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = sheetDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId || isClosing) return;
    if (artGestureAxisRef.current === 'horizontal') {
      sheetDragRef.current = null;
      setIsDraggingSheet(false);
      setDragOffset(0);
      return;
    }

    const now = performance.now();
    const dt = Math.max(8, now - drag.lastTime);
    const instantVel = (e.clientY - drag.lastY) / dt;
    drag.velocityY = drag.velocityY * 0.45 + instantVel * 0.55;
    drag.lastY = e.clientY;
    drag.lastTime = now;

    const dy = e.clientY - drag.startY;
    const dx = e.clientX - drag.startX;

    if (!drag.active) {
      if (drag.fromHandle) {
        if (Math.abs(dy) < 5) return;
      } else {
        if (dy < 8) return;
        if (Math.abs(dx) > Math.abs(dy) * 0.95) {
          sheetDragRef.current = null;
          return;
        }
        const scrollTop = modalScrollRef.current?.scrollTop || 0;
        if (scrollTop > 4) {
          sheetDragRef.current = null;
          return;
        }
      }
      drag.active = true;
      setIsDraggingSheet(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {}
    }

    // Natural 1:1 downward slide with soft upward elastic feedback
    const nextOffset = dy < 0 ? Math.max(-32, dy * 0.16) : dy;
    if (nextOffset >= 84 && !drag.latched) {
      drag.latched = true;
      triggerHaptic('tick');
    } else if (nextOffset < 72 && drag.latched) {
      drag.latched = false;
    }
    setDragOffset(nextOffset);
  };

  const handleSheetPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = sheetDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {}

    const dy = e.clientY - drag.startY;
    if (drag.active && (dy >= 84 || (dy >= 28 && drag.velocityY >= 0.35))) {
      sheetDragRef.current = null;
      requestClose(true);
      return;
    }

    sheetDragRef.current = null;
    setIsDraggingSheet(false);
    setDragOffset(0);
  };

  const handleSheetPointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = sheetDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dy = e.clientY - drag.startY;
    sheetDragRef.current = null;
    if (drag.active && dy >= 110) {
      requestClose(true);
      return;
    }
    setIsDraggingSheet(false);
    setDragOffset(0);
  };

  const resetArtSwipe = () => {
    artTouchStartRef.current = null;
    artGestureAxisRef.current = null;
    setIsArtDragging(false);
    setArtSwipeX(0);
  };

  const triggerSlideSkip = (direction: 'next' | 'prev') => {
    pendingSlideDirRef.current = direction;
    triggerHaptic('tap');
    if (direction === 'next') {
      playNextTrack();
    } else if (prevTrackCandidate) {
      playTrack(prevTrackCandidate, { crossfade: true });
    } else {
      playPrevTrack();
    }
  };

  const finishArtSwipe = (deltaX: number, startTime: number) => {
    const elapsed = Math.max(1, Date.now() - startTime);
    const velocity = Math.abs(deltaX) / elapsed;
    const triggered = Math.abs(deltaX) > 52 || (Math.abs(deltaX) > 26 && velocity > 0.32);
    const canGoNext = deltaX < 0 && Boolean(nextTrackCandidate);
    const canGoPrev = deltaX > 0 && Boolean(prevTrackCandidate);

    if (triggered && (canGoNext || canGoPrev)) {
      const direction: 'next' | 'prev' = deltaX < 0 ? 'next' : 'prev';
      artTouchStartRef.current = null;
      artGestureAxisRef.current = null;
      setIsArtDragging(false);
      // Slide card smoothly across the stage before switching track so transition has zero snap
      setArtSwipeX(direction === 'next' ? -290 : 290);
      if (artCommitTimerRef.current !== null) {
        window.clearTimeout(artCommitTimerRef.current);
      }
      artCommitTimerRef.current = window.setTimeout(() => {
        artCommitTimerRef.current = null;
        setArtSwipeX(0);
        triggerSlideSkip(direction);
      }, 150);
      return;
    }
    resetArtSwipe();
  };

  const handleArtworkTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    if (artCommitTimerRef.current !== null) {
      window.clearTimeout(artCommitTimerRef.current);
      artCommitTimerRef.current = null;
    }
    artTouchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      time: Date.now(),
    };
    artGestureAxisRef.current = null;
  };

  const handleArtworkTouchMove = (e: React.TouchEvent) => {
    const start = artTouchStartRef.current;
    if (!start || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - start.x;
    const dy = e.touches[0].clientY - start.y;

    if (artGestureAxisRef.current === null) {
      if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
        if (Math.abs(dx) > Math.abs(dy) * 1.1) {
          artGestureAxisRef.current = 'horizontal';
          setIsArtDragging(true);
          sheetDragRef.current = null;
          setIsDraggingSheet(false);
          setDragOffset(0);
        } else {
          artGestureAxisRef.current = 'vertical';
        }
      }
    }

    if (artGestureAxisRef.current === 'horizontal') {
      e.stopPropagation();
      const maxLeft = nextTrackCandidate ? -260 : -45;
      const maxRight = prevTrackCandidate ? 260 : 45;
      const clamped = Math.max(maxLeft, Math.min(maxRight, dx));
      setArtSwipeX(clamped);
    }
  };

  const handleArtworkTouchEnd = (e: React.TouchEvent) => {
    const start = artTouchStartRef.current;
    if (artGestureAxisRef.current === 'horizontal' && start) {
      e.stopPropagation();
      finishArtSwipe(artSwipeX, start.time);
    } else {
      resetArtSwipe();
    }
  };

  const handleArtworkMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    if (artCommitTimerRef.current !== null) {
      window.clearTimeout(artCommitTimerRef.current);
      artCommitTimerRef.current = null;
    }
    artTouchStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      time: Date.now(),
    };
    artGestureAxisRef.current = 'horizontal';
    setIsArtDragging(true);
  };

  const handleArtworkMouseMove = (e: React.MouseEvent) => {
    const start = artTouchStartRef.current;
    if (!start || !isArtDragging) return;
    const dx = e.clientX - start.x;
    const maxLeft = nextTrackCandidate ? -260 : -45;
    const maxRight = prevTrackCandidate ? 260 : 45;
    setArtSwipeX(Math.max(maxLeft, Math.min(maxRight, dx)));
  };

  const handleArtworkMouseUp = () => {
    const start = artTouchStartRef.current;
    if (start && isArtDragging) {
      finishArtSwipe(artSwipeX, start.time);
    } else {
      resetArtSwipe();
    }
  };

  const handleLike = () => {
    setLikePopping(true);
    setTimeout(() => setLikePopping(false), 240);
    toggleLikeTrack(currentTrack.id);
    showToast(isLiked ? t('removed_from_liked') : t('added_to_liked'));
  };

  const handleOpenArtist = () => {
    if (isLocalOfflineTrack(currentTrack)) return;
    const artist = artists.find((a) => a.id === currentTrack.artistId);
    setIsFullscreenPlayerOpen(false);
    navigate(`/artists/${artist?.slug || currentTrack.artistId}`);
  };

  const handleWhatsAppShare = () => {
    const shareUrl = getShortTrackShareUrl(currentTrack.id);
    const text = isNy
      ? `Mverani "${currentTrack.title}" ya ${currentTrack.artistName} pa LOWERVIBE: ${shareUrl}`
      : `Listen to "${currentTrack.title}" by ${currentTrack.artistName} on LOWERVIBE: ${shareUrl}`;
    const waUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
    window.location.href = waUrl;
  };

  const handlePostComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;

    addCommentToTrack(currentTrack.id, {
      userId: currentUser?.id || 'guest',
      userName: currentUser?.name || t('listener'),
      userAvatar: currentUser?.avatar || DEFAULT_AVATAR_SVG,
      timestampSeconds: Math.floor(currentTime),
      content: commentText.trim(),
    });
    setCommentText('');
    showToast(isNy ? 'Ndemanga yawonjezedwa' : 'Comment added');
  };

  const isTrackOwnerOrAdmin = Boolean(
    isAdmin ||
      (currentUser &&
        (currentTrack.uploadedByUserId === currentUser.id ||
          (currentUser.artistId && currentUser.artistId === currentTrack.artistId)))
  );
  const visibleComments = (currentTrack.comments || []).filter(
    (c) => !c.hiddenByModeration || isTrackOwnerOrAdmin
  );
  const commentsAllowed = currentTrack.allowComments !== false;

  const queueDisplayList = queue.length > 0 ? queue : playableTracks.filter((t) => t.id !== currentTrack.id);
  const queuePlaybackSeconds = queue.reduce(
    (sum, item) => sum + getTrackDurationSeconds(item),
    0
  );
  const displayQueueTotalSeconds = queueDisplayList.reduce(
    (sum, item) => sum + getTrackDurationSeconds(item),
    0
  );
  const formatQueueDuration = (totalSecs: number) => {
    const safe = Math.max(0, Math.round(totalSecs));
    const hrs = Math.floor(safe / 3600);
    const mins = Math.floor((safe % 3600) / 60);
    const secs = safe % 60;
    if (hrs > 0) {
      return `${hrs}:${mins < 10 ? '0' : ''}${mins}:${secs < 10 ? '0' : ''}${secs}`;
    }
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  const tabs: { id: 'playing' | 'lyrics' | 'queue' | 'comments'; label: string }[] = [
    { id: 'playing', label: isNy ? 'Ikulira' : 'Playing' },
    { id: 'lyrics', label: t('lyrics') },
    {
      id: 'queue',
      label:
        queue.length > 0 && queuePlaybackSeconds > 0
          ? isNy
            ? `Mndandanda · ${formatQueueDuration(queuePlaybackSeconds)}`
            : `Queue · ${formatQueueDuration(queuePlaybackSeconds)}`
          : isNy
          ? 'Mndandanda'
          : 'Queue',
    },
    {
      id: 'comments',
      label: isNy
        ? `Ndemanga (${visibleComments.length})`
        : `Comments (${visibleComments.length})`,
    },
  ];

  const handleSelectTab = (tabId: 'playing' | 'lyrics' | 'queue' | 'comments') => {
    triggerHaptic('tap');
    if (tabId === 'playing') {
      setExpandedColumn(null);
      setActiveTab('playing');
      return;
    }
    if (activeTab === tabId) {
      setExpandedColumn((prev) => (prev === tabId ? null : tabId));
    } else {
      setExpandedColumn(null);
      setActiveTab(tabId);
    }
  };

  const handleToggleExpandColumn = (col: 'lyrics' | 'queue' | 'comments') => {
    triggerHaptic('tap');
    setExpandedColumn((prev) => (prev === col ? null : col));
  };

  const handleToggleExpandLyrics = () => {
    triggerHaptic('tap');
    setIsLyricsExpanded((prev) => {
      const next = !prev;
      if (next && activeTab !== 'playing') {
        setExpandedColumn(null);
        setActiveTab('playing');
      }
      return next;
    });
  };

  const hasUploadedArtwork = Boolean(
    currentTrack.coverArt &&
      currentTrack.coverArt !== DEFAULT_ARTWORK_SVG &&
      !currentTrack.coverArt.startsWith('data:image/svg+xml')
  );

  const qualityOptions: { id: AudioQualityPreference; label: string; desc: string }[] = [
    {
      id: 'auto',
      label: isNy ? 'Yokha (Auto)' : 'Auto',
      desc: isNy
        ? `Imasintha · ${effectiveAudioQuality === 'saver' ? '96 kbps' : '320 kbps'}`
        : `Adapts 96–320 kbps (${effectiveAudioQuality === 'saver' ? '96 kbps' : '320 kbps'} now)`,
    },
    { id: 'saver', label: isNy ? 'Sungani Deta · 96 kbps' : 'Data Saver · 96 kbps', desc: '~0.6 MB/min' },
    { id: 'high', label: isNy ? 'Wapamwamba · 320 kbps' : 'High · 320 kbps', desc: '~1.8 MB/min' },
    ...(losslessAvailable
      ? [
          {
            id: 'lossless' as const,
            label: isNy ? 'Lossless (Woyamba)' : 'Lossless',
            desc: isNy ? '~6.5 MB/min · Fayilo yoyambirira' : '~6.5 MB/min · Original file',
          },
        ]
      : []),
  ];

  const viewportHeight = typeof window !== 'undefined' ? window.innerHeight || 800 : 800;
  const backdropOpacity = isClosing && !closingFromDrag
    ? 0
    : Math.max(0, Math.min(1, 1 - Math.max(0, dragOffset) / (viewportHeight * 0.78)));

  return (
    <div className="fixed inset-0 z-50 pointer-events-none">
      {/* Live fading backdrop scrim behind pulled player */}
      <div
        aria-hidden="true"
        className={`fixed inset-0 bg-black/80 backdrop-blur-sm pointer-events-none ${
          isDraggingSheet ? 'transition-none' : 'transition-opacity duration-250 ease-out'
        }`}
        style={{ opacity: backdropOpacity }}
      />

      <div
        ref={modalScrollRef}
        role="dialog"
        aria-modal="true"
        aria-label="Full screen music player"
        className={`fixed inset-0 bg-[#0A0B0A] text-[#F4F5F3] flex flex-col justify-between p-4 sm:p-6 pb-[calc(16px+env(safe-area-inset-bottom,0px))] select-none overflow-y-auto overscroll-y-contain ${
          isClosing && !closingFromDrag
            ? 'animate-sheet-slide-down pointer-events-none'
            : !isDraggingSheet && dragOffset === 0 && !closingFromDrag
            ? 'animate-sheet-slide-up pointer-events-auto'
            : closingFromDrag
            ? 'pointer-events-none'
            : 'pointer-events-auto'
        } ${dragOffset > 10 ? 'rounded-t-[28px] shadow-[0_-20px_60px_rgba(0,0,0,0.75)]' : ''}`}
        style={{
          transform:
            dragOffset !== 0
              ? `translate3d(0, ${dragOffset}px, 0) scale(${
                  dragOffset > 0 ? Math.max(0.955, 1 - dragOffset / 2800) : 1
                })`
              : undefined,
          opacity: closingFromDrag
            ? 0
            : dragOffset > 0
            ? Math.max(0.45, 1 - dragOffset / (viewportHeight * 1.1))
            : undefined,
          transition: isDraggingSheet
            ? 'none'
            : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 230ms ease, border-radius 180ms ease',
          willChange: 'transform, opacity',
        }}
        onPointerDown={handleSheetPointerDown}
        onPointerMove={handleSheetPointerMove}
        onPointerUp={handleSheetPointerUp}
        onPointerCancel={handleSheetPointerCancel}
      >
        {/* Dynamic cover tint + high-contrast dark scrim */}
        <div
          className="fixed inset-0 pointer-events-none transition-all duration-500"
          style={{
            background: `radial-gradient(circle at 50% 18%, ${palette.primary} 0%, ${palette.secondary} 36%, rgba(10, 11, 10, 0.94) 72%, #0A0B0A 100%)`,
          }}
        />

        {/* Top Pull-Down Grab Zone & Header */}
        <div
          data-sheet-pull-handle="true"
          className="relative z-10 w-full max-w-lg mx-auto space-y-2.5 touch-none cursor-grab active:cursor-grabbing"
        >
          <div className="flex justify-center pt-0.5 pb-1">
            <button
              type="button"
              data-sheet-pull-handle="true"
              onClick={() => requestClose(false)}
              aria-label={t('close_player', 'Minimize player')}
              title={isNy ? 'Kokani pansi kapena dinani' : 'Pull down or click to minimize'}
              className="lv-no-press px-10 py-2 rounded-full cursor-grab active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C6FF3D]"
            >
              <span
                className={`block h-1.5 rounded-full transition-all duration-200 ${
                  dragOffset >= 84
                    ? 'w-14 bg-[#C6FF3D]'
                    : isDraggingSheet
                    ? 'w-14 bg-white/60'
                    : 'w-12 bg-white/30 hover:bg-white/55'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => requestClose(false)}
              className="rounded-2xl bg-white/10 hover:bg-white/15 text-white border border-white/10 transition cursor-pointer min-h-[48px] min-w-[48px] flex items-center justify-center"
              title={isNy ? 'Chepetsani choleretsa' : 'Minimize player'}
              aria-label={t('close_player')}
            >
              <ChevronDown className="w-5 h-5" />
            </button>

          {/* Clean Tab Switcher with smooth animated active scale */}
          <div className="flex items-center gap-1 bg-white/10 p-1 rounded-2xl border border-white/10 overflow-x-auto scrollbar-none max-w-full">
            {tabs.map((tab) => {
              const isTabActive = activeTab === tab.id;
              const isColumnTab = tab.id !== 'playing';
              const isTabExpanded = isColumnTab && expandedColumn === tab.id && isTabActive;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleSelectTab(tab.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer min-h-[36px] active:scale-95 ${
                    isTabActive
                      ? `bg-[#C6FF3D] text-[#0A0B0A] font-bold shadow-[0_4px_14px_rgba(198,255,61,0.28)] ${
                          isTabExpanded ? 'scale-[1.06] px-3.5' : 'scale-[1.02]'
                        }`
                      : 'text-white/75 hover:text-white hover:bg-white/[0.06] scale-100'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setActiveShareTrack(currentTrack)}
            className="rounded-2xl bg-white/10 hover:bg-white/15 text-white border border-white/10 transition active:scale-95 cursor-pointer min-h-[48px] min-w-[48px] flex items-center justify-center"
            title={t('share')}
            aria-label={t('share')}
          >
            <Share2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div
        className={`relative z-10 w-full mx-auto transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          activeTab !== 'playing' && expandedColumn === activeTab
            ? 'max-w-2xl my-2 flex-1 flex flex-col py-1'
            : 'max-w-lg my-auto py-4'
        }`}
      >
        {activeTab === 'playing' && (
          <div className="space-y-5">
            {/* Interactive 3-Card Cover Carousel (shows previous & next song artwork on swipe) */}
            <div
              className="relative w-full overflow-hidden py-1 touch-pan-y cursor-grab active:cursor-grabbing select-none"
              onTouchStart={handleArtworkTouchStart}
              onTouchMove={handleArtworkTouchMove}
              onTouchEnd={handleArtworkTouchEnd}
              onTouchCancel={resetArtSwipe}
              onMouseDown={handleArtworkMouseDown}
              onMouseMove={handleArtworkMouseMove}
              onMouseUp={handleArtworkMouseUp}
              onMouseLeave={() => {
                if (isArtDragging) handleArtworkMouseUp();
              }}
              aria-label={
                isNy
                  ? 'Chithunzi cha nyimbo — kwezani kumanzere kapena kumanja kuona ndi kusintha nyimbo'
                  : 'Album artwork — swipe left or right to preview and switch tracks'
              }
            >
              <div className="relative w-64 h-64 sm:w-80 sm:h-80 mx-auto">
                {/* Previous Song Artwork Slide (slides in from left when swiping right) */}
                {prevTrackCandidate && (
                  <div
                    aria-hidden={artSwipeX <= 8}
                    className={`absolute inset-0 rounded-[28px] overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.65)] border border-white/10 bg-[#131513] pointer-events-none ${
                      isArtDragging ? 'transition-none' : 'transition-all duration-200 ease-out'
                    }`}
                    style={{
                      transform: `translate3d(calc(-100% - 20px + ${artSwipeX}px), 0, 0) scale(${
                        0.9 + Math.min(0.1, Math.max(0, artSwipeX) / 2600)
                      })`,
                      opacity: artSwipeX > 4 ? Math.min(1, 0.35 + artSwipeX / 220) : 0,
                    }}
                  >
                    <SafeImage
                      src={prevTrackCandidate.coverArt || DEFAULT_ARTWORK_SVG}
                      alt={prevTrackCandidate.title}
                      fallbackSrc={DEFAULT_ARTWORK_SVG}
                      draggable={false}
                      referrerPolicy="no-referrer"
                      containerClassName="w-full h-full"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-x-0 bottom-0 z-20 p-4 bg-gradient-to-t from-black/90 via-black/55 to-transparent">
                      <p className="text-[11px] font-semibold text-[#C6FF3D] flex items-center gap-1.5">
                        <SkipBack className="w-3.5 h-3.5 shrink-0" />
                        <span>{isNy ? "Yam'mbuyo" : 'Previous'}</span>
                      </p>
                      <p className="text-sm font-bold text-white truncate mt-0.5">
                        {prevTrackCandidate.title}
                      </p>
                      <p className="text-xs text-white/75 truncate">
                        {prevTrackCandidate.artistName}
                      </p>
                    </div>
                  </div>
                )}

                {/* Active Song Artwork Slide */}
                <div
                  key={currentTrack.id}
                  className={`relative w-full h-full rounded-[28px] overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.7)] border border-white/10 bg-[#131513] ${
                    isArtDragging
                      ? 'transition-none'
                      : artSlideDir === 'next'
                      ? 'animate-art-slide-next'
                      : artSlideDir === 'prev'
                      ? 'animate-art-slide-prev'
                      : 'transition-all duration-200 ease-out'
                  }`}
                  style={{
                    transform:
                      artSwipeX !== 0
                        ? `translate3d(${artSwipeX}px, 0, 0) scale(${Math.max(
                            0.91,
                            1 - Math.abs(artSwipeX) / 2200
                          )})`
                        : undefined,
                    opacity:
                      artSwipeX !== 0
                        ? Math.max(0.45, 1 - Math.abs(artSwipeX) / 360)
                        : 1,
                  }}
                >
                  <SafeImage
                    src={currentTrack.coverArt || DEFAULT_ARTWORK_SVG}
                    alt={currentTrack.title}
                    fallbackSrc={DEFAULT_ARTWORK_SVG}
                    draggable={false}
                    referrerPolicy="no-referrer"
                    containerClassName="w-full h-full"
                    className={`w-full h-full object-cover pointer-events-none transition-transform duration-500 ease-out ${
                      isPlaying ? 'scale-[1.02]' : 'scale-100'
                    }`}
                  />
                  {hasUploadedArtwork && (
                    <LowervibeCornerWatermark position="bottom-right" compact={false} />
                  )}
                </div>

                {/* Next Song Artwork Slide (slides in from right when swiping left) */}
                {nextTrackCandidate && (
                  <div
                    aria-hidden={artSwipeX >= -8}
                    className={`absolute inset-0 rounded-[28px] overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.65)] border border-white/10 bg-[#131513] pointer-events-none ${
                      isArtDragging ? 'transition-none' : 'transition-all duration-200 ease-out'
                    }`}
                    style={{
                      transform: `translate3d(calc(100% + 20px + ${artSwipeX}px), 0, 0) scale(${
                        0.9 + Math.min(0.1, Math.max(0, -artSwipeX) / 2600)
                      })`,
                      opacity: artSwipeX < -4 ? Math.min(1, 0.35 + Math.abs(artSwipeX) / 220) : 0,
                    }}
                  >
                    <SafeImage
                      src={nextTrackCandidate.coverArt || DEFAULT_ARTWORK_SVG}
                      alt={nextTrackCandidate.title}
                      fallbackSrc={DEFAULT_ARTWORK_SVG}
                      draggable={false}
                      referrerPolicy="no-referrer"
                      containerClassName="w-full h-full"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-x-0 bottom-0 z-20 p-4 bg-gradient-to-t from-black/90 via-black/55 to-transparent">
                      <p className="text-[11px] font-semibold text-[#C6FF3D] flex items-center gap-1.5">
                        <SkipForward className="w-3.5 h-3.5 shrink-0" />
                        <span>{isNy ? 'Yotsatira' : 'Up Next'}</span>
                      </p>
                      <p className="text-sm font-bold text-white truncate mt-0.5">
                        {nextTrackCandidate.title}
                      </p>
                      <p className="text-xs text-white/75 truncate">
                        {nextTrackCandidate.artistName}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Playback error alert */}
            {playbackError && (
              <div className="p-3 rounded-2xl bg-[#FF5C6C]/15 border border-[#FF5C6C]/35 flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 text-[#FF5C6C] font-medium">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{playbackError}</span>
                </div>
                <button
                  type="button"
                  onClick={retryPlayback}
                  className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold shrink-0 cursor-pointer flex items-center gap-1"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{t('try_again')}</span>
                </button>
              </div>
            )}

            {/* Full 2-line Title + Artist + Single Like + Playlist */}
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h1 className="text-xl sm:text-2xl font-extrabold font-heading text-white leading-snug line-clamp-2">
                  {currentTrack.title}
                </h1>
                {isLocalOfflineTrack(currentTrack) ? (
                  <p className="text-sm font-medium text-white/75 mt-1 text-left truncate max-w-full block">
                    {currentTrack.artistName}
                    {currentTrack.genre
                      ? ` · ${translateGenreCategory(currentTrack.genre, language)}`
                      : ''}
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={handleOpenArtist}
                    className="text-sm font-medium text-white/75 hover:text-white mt-1 cursor-pointer text-left truncate max-w-full block"
                  >
                    {currentTrack.artistName}
                    {currentTrack.genre
                      ? ` · ${translateGenreCategory(currentTrack.genre, language)}`
                      : ''}
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={handleLike}
                  className={`flex items-center gap-1.5 px-3 rounded-2xl border transition active:scale-95 cursor-pointer min-h-[48px] ${
                    isLiked
                      ? 'bg-rose-500/20 border-rose-500/40 text-rose-400'
                      : 'bg-white/10 border-white/10 text-white/80 hover:text-white'
                  }`}
                  aria-label={isLiked ? t('unlike') : t('like')}
                >
                  <Heart
                    className={`w-5 h-5 ${isLiked ? 'fill-rose-400' : ''} ${
                      likePopping ? 'animate-heart-pop' : ''
                    }`}
                  />
                  <span className="font-mono text-xs font-bold tabular-nums">{likeCount}</span>
                </button>

                <button
                  type="button"
                  onClick={() => openPlaylistModal(currentTrack)}
                  className="rounded-2xl bg-white/10 border border-white/10 text-white/80 hover:text-white transition active:scale-95 cursor-pointer min-h-[48px] min-w-[48px] flex items-center justify-center"
                  title={t('add_to_playlist')}
                  aria-label={t('add_to_playlist')}
                >
                  <ListPlus className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Real Seek Scrubber + Time Labels */}
            <div className="space-y-2">
              <div
                className="relative h-7 flex items-center group touch-none"
                onPointerDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
              >
                <div className="w-full h-1.5 group-hover:h-2 rounded-full bg-white/15 overflow-hidden transition-[height] duration-150">
                  <div
                    className={`h-full bg-gradient-to-r from-[#C6FF3D] via-[#dcff78] to-[#C6FF3D] rounded-full ${
                      scrubPercent !== null ? 'transition-none' : 'transition-[width] duration-150 ease-linear'
                    }`}
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
                {effectiveDuration > 0 && (
                  <div
                    className={`pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full bg-[#C6FF3D] shadow-[0_0_12px_rgba(198,255,61,0.75)] ring-2 ring-[#0A0B0A] transition-all duration-150 ${
                      scrubPercent !== null ? 'w-4 h-4 scale-100' : 'w-3 h-3 opacity-90 group-hover:scale-110'
                    }`}
                    style={{ left: `${progressPercent}%` }}
                  />
                )}
                <input
                  type="range"
                  min="0"
                  max="100"
                  step="0.2"
                  disabled={effectiveDuration <= 0}
                  value={progressPercent}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    isRangeScrubbingRef.current = true;
                    if (effectiveDuration > 0) setScrubPercent(progressPercent);
                  }}
                  onPointerUp={(e) => {
                    e.stopPropagation();
                    isRangeScrubbingRef.current = false;
                    const pct = parseFloat(e.currentTarget.value);
                    const finalPct = Number.isFinite(pct) ? pct : scrubPercent;
                    if (finalPct !== null && effectiveDuration > 0) {
                      triggerHaptic('confirm');
                      seekTo((finalPct / 100) * effectiveDuration);
                    }
                    setScrubPercent(null);
                  }}
                  onPointerCancel={() => {
                    isRangeScrubbingRef.current = false;
                    setScrubPercent(null);
                  }}
                  onTouchStart={(e) => {
                    e.stopPropagation();
                    isRangeScrubbingRef.current = true;
                    if (effectiveDuration > 0) setScrubPercent(progressPercent);
                  }}
                  onTouchEnd={(e) => {
                    e.stopPropagation();
                    isRangeScrubbingRef.current = false;
                    const pct = parseFloat(e.currentTarget.value);
                    const finalPct = Number.isFinite(pct) ? pct : scrubPercent;
                    if (finalPct !== null && effectiveDuration > 0) {
                      triggerHaptic('confirm');
                      seekTo((finalPct / 100) * effectiveDuration);
                    }
                    setScrubPercent(null);
                  }}
                  onTouchCancel={() => {
                    isRangeScrubbingRef.current = false;
                    setScrubPercent(null);
                  }}
                  onChange={(e) => {
                    const pct = parseFloat(e.target.value);
                    if (!Number.isFinite(pct) || effectiveDuration <= 0) return;
                    setScrubPercent(pct);
                    if (!isRangeScrubbingRef.current) {
                      seekTo((pct / 100) * effectiveDuration);
                    }
                  }}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  aria-label="Seek audio timeline"
                />
              </div>
              <div className="flex items-center justify-between text-xs font-mono text-white/75 tabular-nums">
                <span>{formatTime(displayedTime)}</span>
                <span>-{formatTime(Math.max(0, effectiveDuration - displayedTime))}</span>
              </div>
            </div>

            {/* Primary Transport Controls */}
            <div className="flex items-center justify-between px-2">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tap');
                  toggleShuffle();
                }}
                aria-pressed={isShuffling}
                className={`relative rounded-2xl border transition-all duration-200 active:scale-90 cursor-pointer min-h-[48px] min-w-[48px] flex items-center justify-center ${
                  isShuffling
                    ? 'bg-[#C6FF3D]/15 border-[#C6FF3D]/50 text-[#C6FF3D] shadow-[0_0_16px_rgba(198,255,61,0.2)]'
                    : 'bg-transparent border-transparent text-white/70 hover:text-white hover:bg-white/10'
                }`}
                title={isShuffling ? 'Shuffle on (turns Repeat off)' : 'Shuffle'}
                aria-label={isShuffling ? 'Shuffle on' : 'Toggle shuffle'}
              >
                <Shuffle className="w-5 h-5" />
                {isShuffling && (
                  <span className="absolute bottom-1.5 w-1 h-1 rounded-full bg-[#C6FF3D]" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  pendingSlideDirRef.current = 'prev';
                  playPrevTrack();
                }}
                className="text-white/85 hover:text-white hover:bg-white/10 rounded-2xl transition active:scale-90 cursor-pointer min-h-[48px] min-w-[48px] flex items-center justify-center"
                title={t('previous')}
                aria-label={t('previous')}
              >
                <SkipBack className="w-7 h-7 fill-current" />
              </button>

              <button
                type="button"
                onClick={togglePlayPause}
                className={`relative w-16 h-16 rounded-full bg-[#C6FF3D] text-[#0A0B0A] flex items-center justify-center hover:brightness-105 active:scale-90 transition-all duration-200 cursor-pointer ${
                  isBuffering
                    ? 'ring-2 ring-[#C6FF3D]/45 shadow-xl'
                    : isPlaying
                    ? 'ring-4 ring-[#C6FF3D]/25 shadow-[0_0_32px_rgba(198,255,61,0.38)]'
                    : 'shadow-xl'
                }`}
                title={isBuffering ? (isNy ? 'Ikutsegula nyimbo ndi mawu...' : 'Loading song & lyrics...') : isPlaying ? t('pause') : t('play')}
                aria-label={isBuffering ? (isNy ? 'Ikutsegula nyimbo ndi mawu...' : 'Loading song & lyrics...') : isPlaying ? t('pause') : t('play')}
              >
                {isBuffering ? (
                  <>
                    <span
                      aria-hidden="true"
                      className="absolute -inset-1 rounded-full border-2 border-[#0A0B0A]/20 border-t-[#C6FF3D] animate-lv-spin pointer-events-none"
                    />
                    <Loader2 className="w-7 h-7 animate-lv-spin text-[#0A0B0A]" />
                  </>
                ) : isPlaying ? (
                  <Pause className="w-7 h-7 fill-[#0A0B0A]" />
                ) : (
                  <Play className="w-7 h-7 fill-[#0A0B0A] ml-1" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  pendingSlideDirRef.current = 'next';
                  playNextTrack();
                }}
                className="text-white/85 hover:text-white transition active:scale-95 cursor-pointer min-h-[48px] min-w-[48px] flex items-center justify-center"
                title={t('next_track')}
                aria-label={t('next_track')}
              >
                <SkipForward className="w-7 h-7 fill-current" />
              </button>

              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tap');
                  cycleRepeatMode();
                }}
                aria-pressed={repeatMode !== 'off'}
                className={`rounded-2xl border transition duration-150 active:scale-95 cursor-pointer min-h-[48px] min-w-[48px] flex items-center justify-center relative ${
                  repeatMode !== 'off'
                    ? 'bg-[#C6FF3D]/15 border-[#C6FF3D]/50 text-[#C6FF3D]'
                    : 'bg-transparent border-transparent text-white/70 hover:text-white hover:bg-white/10'
                }`}
                title={`${t('repeat')}: ${repeatMode}`}
                aria-label={`${t('repeat')}: ${repeatMode}`}
              >
                {repeatMode === 'one' ? (
                  <Repeat1 className="w-5 h-5" />
                ) : (
                  <Repeat className="w-5 h-5" />
                )}
              </button>
            </div>

            {/* Volume + Quick Utility Row (Sleep Timer, Speed, Quality, WhatsApp Share, Save Offline) */}
            <div className="space-y-3 pt-1">
              <div className="flex items-center gap-3 px-1">
                <button
                  type="button"
                  onClick={toggleMute}
                  className="text-white/70 hover:text-white cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center"
                  aria-label={isMuted ? (isNy ? 'Yatsani phokoso' : 'Unmute') : (isNy ? 'Zimitsani phokoso' : 'Mute')}
                >
                  {isMuted || volume === 0 ? (
                    <VolumeX className="w-4 h-4 text-[#FF5C6C]" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.02"
                  value={isMuted ? 0 : volume}
                  onChange={(e) => setVolume(parseFloat(e.target.value))}
                  className="flex-1 h-1.5 rounded-full bg-white/15 accent-[#7C5CFF] cursor-pointer"
                  aria-label={isNy ? 'Phokoso' : 'Volume'}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setOpenDrawer(openDrawer === 'sleep' ? null : 'sleep')}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-2xl text-xs font-semibold border transition cursor-pointer min-h-[44px] ${
                    sleepTimerRemainingSeconds !== null || sleepAtEndOfTrack
                      ? 'bg-[#C6FF3D]/15 border-[#C6FF3D]/40 text-[#C6FF3D]'
                      : 'bg-white/10 border-white/10 text-white/80 hover:text-white'
                  }`}
                >
                  <Moon className="w-4 h-4" />
                  <span>
                    {sleepAtEndOfTrack
                      ? t('timer_end_of_track')
                      : sleepTimerRemainingSeconds !== null
                      ? formatTime(sleepTimerRemainingSeconds)
                      : t('sleep_timer')}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setOpenDrawer(openDrawer === 'speed' ? null : 'speed')}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-2xl text-xs font-semibold border transition cursor-pointer min-h-[44px] ${
                    playbackRate !== 1
                      ? 'bg-[#7C5CFF]/25 border-[#7C5CFF]/50 text-white'
                      : 'bg-white/10 border-white/10 text-white/80 hover:text-white'
                  }`}
                >
                  <Gauge className="w-4 h-4" />
                  <span className="font-mono">{playbackRate}x</span>
                </button>

                <button
                  type="button"
                  onClick={() => setOpenDrawer(openDrawer === 'quality' ? null : 'quality')}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-2xl text-xs font-semibold border transition cursor-pointer min-h-[44px] whitespace-nowrap shrink-0 ${
                    effectiveAudioQuality === 'saver'
                      ? 'bg-[#C6FF3D]/15 border-[#C6FF3D]/60 text-[#C6FF3D]'
                      : 'bg-white/10 border-white/10 text-white/85 hover:text-white'
                  }`}
                >
                  <SlidersHorizontal className="w-4 h-4 shrink-0" />
                  <span className="tabular-nums">
                    {effectiveAudioQuality === 'saver'
                      ? isNy ? 'Sungani Deta · 96k' : 'Data Saver · 96k'
                      : effectiveAudioQuality === 'lossless'
                      ? 'Lossless'
                      : audioQuality === 'auto'
                      ? isNy ? 'Yokha · 320k' : 'Auto · 320k'
                      : isNy ? 'Wapamwamba · 320k' : 'High · 320k'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleWhatsAppShare}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-2xl text-xs font-semibold bg-white/10 border border-white/10 text-white/80 hover:text-white transition cursor-pointer min-h-[44px]"
                  title={isNy ? 'Gawani pa WhatsApp' : 'Share on WhatsApp'}
                >
                  <MessageCircle className="w-4 h-4 text-[#C6FF3D]" />
                  <span>WhatsApp</span>
                </button>

                {currentTrack.downloadable !== false && Boolean(currentTrack.audioUrl) && (
                  <button
                    type="button"
                    onClick={() => {
                      downloadTrack(currentTrack);
                      showToast(isNy ? 'Ikusunga kuti muzimvera popanda intaneti' : 'Saving for offline playback');
                    }}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-2xl text-xs font-semibold bg-white/10 border border-white/10 text-white/80 hover:text-white transition cursor-pointer min-h-[44px]"
                    title={isNy ? 'Sungani popanda intaneti' : 'Save offline'}
                  >
                    <Download className="w-4 h-4" />
                    <span>{t('save')}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleToggleExpandLyrics}
                  aria-pressed={isLyricsExpanded}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-2xl text-xs font-semibold border transition cursor-pointer min-h-[44px] ${
                    isLyricsExpanded
                      ? 'bg-[#C6FF3D] border-[#C6FF3D] text-[#0A0B0A] font-bold'
                      : 'bg-white/10 border-white/10 text-white/85 hover:text-white'
                  }`}
                >
                  {isLyricsExpanded ? (
                    <Minimize2 className="w-4 h-4" />
                  ) : (
                    <Maximize2 className="w-4 h-4" />
                  )}
                  <span>
                    {isLyricsExpanded
                      ? t('collapse_lyrics', 'Collapse Lyrics')
                      : t('expand_lyrics', 'Expand Lyrics')}
                  </span>
                </button>
              </div>

              {/* Contextual Option Drawer (Sleep / Speed / Quality) */}
              {openDrawer === 'sleep' && (
                <div className="p-3.5 rounded-2xl bg-[#131513] border border-white/15 space-y-2.5 animate-slideUp">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white">
                      {isNy ? 'Imitsani nyimbo yokha' : 'Stop audio automatically'}
                    </span>
                    {(sleepTimerRemainingSeconds !== null || sleepAtEndOfTrack) && (
                      <button
                        type="button"
                        onClick={() => {
                          cancelSleepTimer();
                          setOpenDrawer(null);
                          showToast(isNy ? 'Nthawi yoimitsa yazimitsidwa' : 'Sleep timer turned off');
                        }}
                        className="text-xs font-semibold text-[#FF5C6C] cursor-pointer"
                      >
                        {isNy ? 'Zimitsani' : 'Turn off'}
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {[15, 30, 45, 60].map((mins) => (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => {
                          setSleepTimer(mins);
                          setOpenDrawer(null);
                          showToast(
                            isNy
                              ? `Nyimbo iima pakatha mphindi ${mins}`
                              : `Sleep timer set for ${mins} min`
                          );
                        }}
                        className={`py-2 rounded-xl text-xs font-mono font-bold cursor-pointer min-h-[44px] ${
                          sleepTimerMinutes === mins
                            ? 'bg-[#C6FF3D] text-[#0A0B0A]'
                            : 'bg-white/10 text-white hover:bg-white/15'
                        }`}
                      >
                        {mins}m
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        setSleepAtEndOfTrack(true);
                        setOpenDrawer(null);
                        showToast(
                          isNy ? 'Nyimbo iima ikatha iyi' : 'Playback will stop after this song'
                        );
                      }}
                      className={`col-span-2 py-2 rounded-xl text-xs font-semibold cursor-pointer min-h-[44px] ${
                        sleepAtEndOfTrack
                          ? 'bg-[#C6FF3D] text-[#0A0B0A]'
                          : 'bg-white/10 text-white hover:bg-white/15'
                      }`}
                    >
                      {t('timer_end_of_track')}
                    </button>
                  </div>
                </div>
              )}

              {openDrawer === 'speed' && (
                <div className="p-3.5 rounded-2xl bg-[#131513] border border-white/15 space-y-2.5 animate-slideUp">
                  <span className="text-xs font-bold text-white block">
                    {isNy ? 'Liwiro la nyimbo' : 'Playback speed'}
                  </span>
                  <div className="grid grid-cols-4 gap-2">
                    {[0.85, 1, 1.25, 1.5].map((rate) => (
                      <button
                        key={rate}
                        type="button"
                        onClick={() => {
                          setPlaybackRate(rate);
                          setOpenDrawer(null);
                        }}
                        className={`py-2 rounded-xl text-xs font-mono font-bold cursor-pointer min-h-[44px] ${
                          playbackRate === rate
                            ? 'bg-[#C6FF3D] text-[#0A0B0A]'
                            : 'bg-white/10 text-white hover:bg-white/15'
                        }`}
                      >
                        {rate}x
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {openDrawer === 'quality' && (
                <div className="p-3.5 rounded-2xl bg-[#131513] border border-white/15 space-y-2.5 animate-slideUp">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white">{t('audio_quality')}</span>
                    <span className="text-[11px] font-mono text-white/70 tabular-nums">
                      {effectiveBitrateKbps} · ~{estimatedMbPerMinute.toFixed(1)} MB/min
                    </span>
                  </div>

                  {/* Quick Mobile Data Saver Switch */}
                  <button
                    type="button"
                    onClick={() => {
                      const nextMode = effectiveAudioQuality === 'saver' ? 'auto' : 'saver';
                      setAudioQuality(nextMode);
                      showToast(
                        nextMode === 'saver'
                          ? isNy ? 'Kusunga Deta (96 kbps) kwayatsidwa' : 'Data Saver enabled (96 kbps)'
                          : isNy ? 'Kusunga Deta kwazimitsidwa (Yokha)' : 'Data Saver turned off (Auto)'
                      );
                    }}
                    aria-pressed={effectiveAudioQuality === 'saver'}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl border text-xs transition cursor-pointer min-h-[44px] ${
                      effectiveAudioQuality === 'saver'
                        ? 'bg-[#C6FF3D]/15 border-[#C6FF3D]/60 text-[#C6FF3D] font-bold'
                        : 'bg-white/5 border-white/10 text-white/85 hover:bg-white/10'
                    }`}
                  >
                    <span>{t('data_saver_toggle', 'Mobile Data Saver (96 kbps)')}</span>
                    <span className="font-mono text-[11px] uppercase">
                      {effectiveAudioQuality === 'saver' ? (isNy ? 'Yayatsidwa' : 'On') : (isNy ? 'Yazimitsidwa' : 'Off')}
                    </span>
                  </button>

                  <div className="space-y-1.5">
                    {qualityOptions.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setAudioQuality(opt.id);
                          setOpenDrawer(null);
                          showToast(`${t('audio_quality')}: ${opt.label}`);
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-left text-xs transition cursor-pointer min-h-[44px] ${
                          audioQuality === opt.id
                            ? 'bg-[#C6FF3D] text-[#0A0B0A] font-bold'
                            : 'bg-white/10 text-white hover:bg-white/15'
                        }`}
                      >
                        <span>{opt.label}</span>
                        <span
                          className={`font-mono text-[11px] tabular-nums ${
                            audioQuality === opt.id ? 'text-[#0A0B0A]/80' : 'text-white/65'
                          }`}
                        >
                          {opt.desc}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* SYNCED LYRICS TAB (Exchanged position with Queue — grows smoothly on tap) */}
        {activeTab === 'lyrics' && (
          <div
            key={`lyrics-col-${expandedColumn === 'lyrics' ? 'expanded' : 'compact'}`}
            className={`rounded-[24px] bg-[#F4F5F3] text-[#0A0B0A] border flex flex-col gap-2.5 sm:gap-3 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              expandedColumn === 'lyrics'
                ? 'lv-column-expand flex-1 h-[calc(100dvh-148px)] p-4 sm:p-6 border-black/20 shadow-[0_24px_60px_rgba(0,0,0,0.45)]'
                : 'lv-column-grow p-3.5 sm:p-5 h-[clamp(260px,58dvh,620px)] sm:h-[clamp(320px,65dvh,680px)] border-black/15'
            }`}
          >
            <div
              role="button"
              tabIndex={0}
              onClick={() => handleToggleExpandColumn('lyrics')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleToggleExpandColumn('lyrics');
                }
              }}
              className="flex items-center justify-between gap-2 pb-2.5 border-b border-black/10 shrink-0 cursor-pointer group/colheader"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-[#000000] min-w-0">
                <AlignLeft className="w-4 h-4 text-[#0A0B0A] shrink-0 transition-transform duration-300 group-hover/colheader:scale-110" />
                <span className="truncate">
                  {parsedLyrics.isSynced
                    ? t('synced_lyrics', 'Synced Lyrics')
                    : t('lyrics', 'Lyrics')}
                </span>
                {parsedLyrics.isSynced && (
                  <span className="text-[11px] font-mono text-[#0A0B0A]/65 tabular-nums shrink-0">
                    · {parsedLyrics.lines.length}
                  </span>
                )}
                {lyricsSource === 'lrclib' && (
                  <span className="text-[10px] font-mono text-[#0A0B0A]/55 shrink-0">· LRCLIB</span>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => handleToggleExpandColumn('lyrics')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-black/5 hover:bg-black/10 text-xs font-semibold text-[#000000] transition cursor-pointer min-h-[38px]"
                  title={expandedColumn === 'lyrics' ? (isNy ? 'Chepetsani' : 'Shrink column') : (isNy ? 'Kuzani' : 'Grow column')}
                  aria-label={expandedColumn === 'lyrics' ? 'Shrink lyrics column' : 'Grow lyrics column'}
                >
                  {expandedColumn === 'lyrics' ? (
                    <Minimize2 className="w-3.5 h-3.5 text-[#000000]" />
                  ) : (
                    <Maximize2 className="w-3.5 h-3.5 text-[#000000]" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleToggleExpandLyrics}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#C6FF3D] hover:brightness-95 border border-black/15 text-xs font-bold text-[#0A0B0A] cursor-pointer min-h-[38px]"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>{t('expand_lyrics', 'Expand Lyrics')}</span>
                </button>
              </div>
            </div>

            <SyncedLyricsStage
              trackId={currentTrack.id}
              trackTitle={currentTrack.title}
              trackArtist={currentTrack.artistName}
              parsedLyrics={parsedLyrics}
              lyricsSource={lyricsSource}
              isFetchingLyrics={isLyricsLoading}
              isPlaying={isPlaying}
              currentTime={currentTime}
              duration={effectiveDuration}
              batterySaverActive={batterySaverActive}
              variant={expandedColumn === 'lyrics' ? 'expanded' : 'tab'}
              onSeekTo={seekTo}
              onRetryLyrics={reloadActiveTrackLyrics}
            />
          </div>
        )}

        {/* QUEUE & CROSSFADE TAB (Time-only, grows smoothly on tap) */}
        {activeTab === 'queue' && (
          <div
            key={`queue-col-${expandedColumn === 'queue' ? 'expanded' : 'compact'}`}
            className={`rounded-[24px] bg-[#131513] border flex flex-col gap-4 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              expandedColumn === 'queue'
                ? 'lv-column-expand flex-1 h-[calc(100dvh-148px)] p-4 sm:p-6 border-[#C6FF3D]/35 shadow-[0_24px_60px_rgba(0,0,0,0.65)]'
                : 'lv-column-grow p-4 max-h-[68vh] border-white/10'
            }`}
          >
            {/* Real Crossfade Control (0-12s, default Off) */}
            <div className="p-3 rounded-2xl bg-white/5 border border-white/10 space-y-2 shrink-0">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-white">
                  {isNy ? 'Kusakaniza pakati pa nyimbo' : 'Crossfade'}
                </span>
                <span className="font-mono font-bold text-[#C6FF3D]">
                  {crossfadeSeconds === 0 ? t('timer_off') : `${crossfadeSeconds}s`}
                </span>
              </div>
              <input
                type="range"
                min="0"
                max="12"
                step="1"
                value={crossfadeSeconds}
                onChange={(e) => setCrossfadeSeconds(Number(e.target.value))}
                className="w-full h-1.5 rounded-full bg-white/15 accent-[#C6FF3D] cursor-pointer"
                aria-label={isNy ? 'Masekondi okonza kusakaniza' : 'Crossfade duration in seconds'}
              />
              <p className="text-[11px] text-white/60">
                {isNy
                  ? 'Nyimbo za m\'chimbale chimodzi zimalira mosaduka.'
                  : 'Tracks from the same release always play gapless.'}
              </p>
            </div>

            <div
              role="button"
              tabIndex={0}
              onClick={() => handleToggleExpandColumn('queue')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleToggleExpandColumn('queue');
                }
              }}
              className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/10 shrink-0 cursor-pointer group/colheader"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <ListMusic className="w-4 h-4 text-[#C6FF3D] transition-transform duration-300 group-hover/colheader:scale-110" />
                <span>{t('up_next')}</span>
                {displayQueueTotalSeconds > 0 && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#C6FF3D] tabular-nums">
                    <Clock className="w-3 h-3" />
                    <span>{formatQueueDuration(displayQueueTotalSeconds)}</span>
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                {queue.length > 0 && (
                  <button
                    type="button"
                    onClick={clearQueue}
                    className="text-xs font-semibold text-white/65 hover:text-white cursor-pointer"
                  >
                    {isNy ? 'Fufutani mndandanda' : 'Clear queue'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleToggleExpandColumn('queue')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-[#C6FF3D] transition cursor-pointer min-h-[36px]"
                  title={expandedColumn === 'queue' ? (isNy ? 'Chepetsani' : 'Shrink queue') : (isNy ? 'Kuzani' : 'Grow queue')}
                  aria-label={expandedColumn === 'queue' ? 'Shrink queue column' : 'Grow queue column'}
                >
                  {expandedColumn === 'queue' ? (
                    <Minimize2 className="w-3.5 h-3.5" />
                  ) : (
                    <Maximize2 className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
              {queueDisplayList.length === 0 ? (
                <div className="py-10 text-center text-xs text-white/60">
                  {t('queue_empty')}
                </div>
              ) : (
                queueDisplayList.map((t, idx, arr) => {
                  const isCustomQueue = queue.length > 0;
                  const trackSeconds = getTrackDurationSeconds(t);
                  return (
                    <div
                      key={t.id}
                      className="flex items-center justify-between gap-2 p-2 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/5 transition"
                    >
                      <button
                        type="button"
                        onClick={() => playTrack(t)}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <SafeImage
                          src={t.coverArt || DEFAULT_ARTWORK_SVG}
                          alt={t.title}
                          fallbackSrc={DEFAULT_ARTWORK_SVG}
                          referrerPolicy="no-referrer"
                          containerClassName="w-10 h-10 rounded-xl shrink-0 border border-white/10"
                          className="w-full h-full object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-white line-clamp-1">{t.title}</p>
                          <p className="text-[11px] text-white/60 truncate">{t.artistName}</p>
                        </div>
                      </button>

                      <span className="font-mono text-[11px] text-white/75 tabular-nums shrink-0 px-1.5">
                        {formatTime(trackSeconds)}
                      </span>

                      {isCustomQueue && (
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => reorderQueue(idx, idx - 1)}
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-white/60 hover:text-white disabled:opacity-25 cursor-pointer"
                            aria-label="Move up"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === arr.length - 1}
                            onClick={() => reorderQueue(idx, idx + 1)}
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-white/60 hover:text-white disabled:opacity-25 cursor-pointer"
                            aria-label="Move down"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeFromQueue(idx)}
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-white/60 hover:text-[#FF5C6C] cursor-pointer"
                            aria-label="Remove from queue"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* EXPANDED TIME-SYNCED LYRICS OVERLAY IN PLAYING VIEW */}
        {activeTab === 'playing' && isLyricsExpanded && (
          <div className="fixed inset-0 z-30 bg-[#0A0B0A] flex flex-col p-4 sm:p-6 pt-[calc(16px+env(safe-area-inset-top,0px))] pb-[calc(18px+env(safe-area-inset-bottom,0px))] animate-fadeIn">
            <div
              className="fixed inset-0 pointer-events-none"
              style={{
                background: `radial-gradient(circle at 50% 12%, ${palette.primary} 0%, rgba(10, 11, 10, 0.96) 68%, #0A0B0A 100%)`,
              }}
            />

            <div className="relative z-10 w-full max-w-lg md:max-w-2xl lg:max-w-3xl mx-auto flex flex-col flex-1 min-h-0 gap-3 sm:gap-4">
              {/* Top Mini Header */}
              <div className="flex items-center justify-between gap-3 shrink-0 pb-3 border-b border-white/10">
                <div className="flex items-center gap-3 min-w-0">
                  <SafeImage
                    src={currentTrack.coverArt || DEFAULT_ARTWORK_SVG}
                    alt={currentTrack.title}
                    fallbackSrc={DEFAULT_ARTWORK_SVG}
                    referrerPolicy="no-referrer"
                    containerClassName="w-11 h-11 rounded-xl border border-white/10 shrink-0"
                    className="w-full h-full object-cover"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-white truncate">{currentTrack.title}</p>
                    <p className="text-xs text-white/70 truncate">
                      {currentTrack.artistName}
                      {parsedLyrics.isSynced
                        ? ` · ${t('synced_lyrics', 'Synced Lyrics')}`
                        : parsedLyrics.hasLyrics
                        ? ` · ${t('lyrics', 'Lyrics')}`
                        : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleToggleExpandLyrics}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white cursor-pointer min-h-[44px] shrink-0"
                  >
                    <Minimize2 className="w-4 h-4 text-[#C6FF3D]" />
                    <span>{t('collapse_lyrics', 'Collapse Lyrics')}</span>
                  </button>
                </div>
              </div>

              <div className="flex-1 min-h-0 flex flex-col rounded-[26px] bg-[#F4F5F3] text-[#0A0B0A] border border-black/15 p-2.5 sm:p-4 shadow-2xl">
                <SyncedLyricsStage
                  trackId={currentTrack.id}
                  trackTitle={currentTrack.title}
                  trackArtist={currentTrack.artistName}
                  parsedLyrics={parsedLyrics}
                  lyricsSource={lyricsSource}
                  isFetchingLyrics={isLyricsLoading}
                  isPlaying={isPlaying}
                  currentTime={currentTime}
                  duration={effectiveDuration}
                  batterySaverActive={batterySaverActive}
                  variant="expanded"
                  onSeekTo={seekTo}
                  onRetryLyrics={reloadActiveTrackLyrics}
                />
              </div>

              {/* Compact Bottom Scrubber & Play Control */}
              <div className="shrink-0 pt-3 border-t border-white/10 space-y-2.5">
                <div
                  className="relative h-6 flex items-center group touch-none"
                  onPointerDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                >
                  <div className="w-full h-1.5 group-hover:h-2 rounded-full bg-white/15 overflow-hidden transition-[height] duration-150">
                    <div
                      className={`h-full bg-gradient-to-r from-[#C6FF3D] via-[#dcff78] to-[#C6FF3D] rounded-full ${
                        scrubPercent !== null ? 'transition-none' : 'transition-[width] duration-150 ease-linear'
                      }`}
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                  {effectiveDuration > 0 && (
                    <div
                      className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-[#C6FF3D] shadow-[0_0_10px_rgba(198,255,61,0.7)] ring-2 ring-[#0A0B0A]"
                      style={{ left: `${progressPercent}%` }}
                    />
                  )}
                  <input
                    type="range"
                    min="0"
                    max="100"
                    step="0.2"
                    disabled={effectiveDuration <= 0}
                    value={progressPercent}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      if (effectiveDuration > 0) setScrubPercent(progressPercent);
                    }}
                    onPointerUp={(e) => {
                      e.stopPropagation();
                      const pct = parseFloat(e.currentTarget.value);
                      const finalPct = Number.isFinite(pct) ? pct : scrubPercent;
                      if (finalPct !== null && effectiveDuration > 0) {
                        seekTo((finalPct / 100) * effectiveDuration);
                      }
                      setScrubPercent(null);
                    }}
                    onPointerCancel={() => setScrubPercent(null)}
                    onTouchStart={(e) => e.stopPropagation()}
                    onTouchEnd={(e) => {
                      const pct = parseFloat(e.currentTarget.value);
                      const finalPct = Number.isFinite(pct) ? pct : scrubPercent;
                      if (finalPct !== null && effectiveDuration > 0) {
                        seekTo((finalPct / 100) * effectiveDuration);
                      }
                      setScrubPercent(null);
                    }}
                    onChange={(e) => {
                      const pct = parseFloat(e.target.value);
                      if (!Number.isFinite(pct) || effectiveDuration <= 0) return;
                      setScrubPercent(pct);
                      seekTo((pct / 100) * effectiveDuration);
                    }}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    aria-label="Seek audio timeline"
                  />
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-xs font-mono text-white/75 tabular-nums">
                    {formatTime(displayedTime)}
                  </span>
                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      onClick={() => {
                        pendingSlideDirRef.current = 'prev';
                        playPrevTrack();
                      }}
                      className="text-white/85 hover:text-white min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer active:scale-90 transition"
                      aria-label={t('previous')}
                    >
                      <SkipBack className="w-5 h-5 fill-current" />
                    </button>
                    <button
                      type="button"
                      onClick={togglePlayPause}
                      className={`relative w-12 h-12 rounded-full bg-[#C6FF3D] text-[#0A0B0A] flex items-center justify-center cursor-pointer active:scale-90 transition-all ${
                        isBuffering
                          ? 'ring-2 ring-[#C6FF3D]/40 shadow-lg'
                          : isPlaying
                          ? 'ring-2 ring-[#C6FF3D]/30 shadow-[0_0_20px_rgba(198,255,61,0.35)]'
                          : 'shadow-lg'
                      }`}
                      aria-label={isBuffering ? (isNy ? 'Ikutsegula nyimbo ndi mawu...' : 'Loading song & lyrics...') : isPlaying ? t('pause') : t('play')}
                    >
                      {isBuffering ? (
                        <>
                          <span
                            aria-hidden="true"
                            className="absolute -inset-1 rounded-full border-2 border-[#0A0B0A]/20 border-t-[#C6FF3D] animate-lv-spin pointer-events-none"
                          />
                          <Loader2 className="w-5 h-5 animate-lv-spin text-[#0A0B0A]" />
                        </>
                      ) : isPlaying ? (
                        <Pause className="w-5 h-5 fill-[#0A0B0A]" />
                      ) : (
                        <Play className="w-5 h-5 fill-[#0A0B0A] ml-0.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        pendingSlideDirRef.current = 'next';
                        playNextTrack();
                      }}
                      className="text-white/85 hover:text-white min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer active:scale-90 transition"
                      aria-label={t('next_track')}
                    >
                      <SkipForward className="w-5 h-5 fill-current" />
                    </button>
                  </div>
                  <span className="text-xs font-mono text-white/75 tabular-nums">
                    -{formatTime(Math.max(0, effectiveDuration - displayedTime))}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* COMMENTS TAB (Grows smoothly on tap) */}
        {activeTab === 'comments' && (
          <div
            key={`comments-col-${expandedColumn === 'comments' ? 'expanded' : 'compact'}`}
            className={`rounded-[24px] bg-[#131513] border flex flex-col gap-3 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              expandedColumn === 'comments'
                ? 'lv-column-expand flex-1 h-[calc(100dvh-148px)] p-4 sm:p-6 border-[#7C5CFF]/45 shadow-[0_24px_60px_rgba(0,0,0,0.65)]'
                : 'lv-column-grow p-4 max-h-[68vh] border-white/10'
            }`}
          >
            <div
              role="button"
              tabIndex={0}
              onClick={() => handleToggleExpandColumn('comments')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleToggleExpandColumn('comments');
                }
              }}
              className="flex items-center justify-between gap-2 pb-2 border-b border-white/10 shrink-0 cursor-pointer group/colheader"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <MessageSquare className="w-4 h-4 text-[#7C5CFF] transition-transform duration-300 group-hover/colheader:scale-110" />
                <span>{isNy ? 'Ndemanga za omvera' : 'Listener notes'}</span>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleToggleExpandColumn('comments');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-[#C6FF3D] transition cursor-pointer min-h-[36px]"
                title={expandedColumn === 'comments' ? (isNy ? 'Chepetsani' : 'Shrink comments') : (isNy ? 'Kuzani' : 'Grow comments')}
                aria-label={expandedColumn === 'comments' ? 'Shrink comments column' : 'Grow comments column'}
              >
                {expandedColumn === 'comments' ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2.5 min-h-[180px]">
              {visibleComments.length === 0 ? (
                <div className="py-10 text-center text-xs text-white/60">
                  {commentsAllowed
                    ? isNy
                      ? 'Khalani woyamba kulemba ndemanga pa nyimboyi.'
                      : 'Be the first to leave a note on this track.'
                    : t('comments_disabled', 'Comments are turned off for this track.')}
                </div>
              ) : (
                visibleComments.map((c) => {
                  const canDelete = Boolean(
                    isTrackOwnerOrAdmin || (currentUser && c.userId === currentUser.id)
                  );
                  return (
                    <div
                      key={c.id}
                      className={`p-3 rounded-2xl bg-white/[0.04] border space-y-1.5 ${
                        c.hiddenByModeration ? 'border-amber-500/40 opacity-75' : 'border-white/10'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <SafeImage
                            src={c.userAvatar || DEFAULT_AVATAR_SVG}
                            alt={c.userName}
                            fallbackSrc={DEFAULT_AVATAR_SVG}
                            referrerPolicy="no-referrer"
                            containerClassName="w-5 h-5 rounded-full shrink-0 border border-white/10"
                            className="w-full h-full object-cover"
                          />
                          <span className="font-bold text-white truncate">{c.userName}</span>
                          {c.hiddenByModeration && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-mono">
                              {isNy ? 'Yobisika' : 'Hidden'}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => seekTo(c.timestampSeconds)}
                          className="font-mono text-[11px] font-bold text-[#C6FF3D] cursor-pointer shrink-0"
                        >
                          {formatTime(c.timestampSeconds)}
                        </button>
                      </div>
                      <p className="text-xs text-white/85 leading-relaxed">{c.content}</p>
                      <div className="flex items-center justify-end gap-1.5 pt-1 text-[11px]">
                        {isTrackOwnerOrAdmin && (
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await moderateTrackComment(
                                currentTrack.id,
                                c.id,
                                !c.hiddenByModeration
                              );
                              if (res.success) {
                                showToast(
                                  c.hiddenByModeration
                                    ? isNy ? 'Ndemanga ikuwonekeranso' : 'Comment restored'
                                    : isNy ? 'Ndemanga yabisika' : 'Comment hidden'
                                );
                              }
                            }}
                            className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-white/70 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                            title={c.hiddenByModeration ? 'Unhide' : 'Hide'}
                          >
                            {c.hiddenByModeration ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                            <span>{c.hiddenByModeration ? (isNy ? 'Onetsani' : 'Show') : (isNy ? 'Bisani' : 'Hide')}</span>
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await deleteTrackComment(currentTrack.id, c.id);
                              if (res.success) {
                                showToast(isNy ? 'Ndemanga yafufutidwa' : 'Comment deleted');
                              }
                            }}
                            className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-white/70 hover:text-[#FF5C6C] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>{t('delete_comment', 'Delete')}</span>
                          </button>
                        )}
                        {currentUser && !canDelete && (
                          <button
                            type="button"
                            onClick={async () => {
                              await submitContentReportRecord({
                                type: 'comment',
                                trackId: currentTrack.id,
                                trackTitle: currentTrack.title,
                                commentId: c.id,
                                reason: 'Flagged listener comment',
                                details: `Comment by ${c.userName}: "${c.content}"`,
                              });
                              showToast(isNy ? 'Ndemanga yanenedwa kwa oyang\'anira' : 'Comment reported for review');
                            }}
                            className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-white/60 hover:text-amber-300 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Flag className="w-3 h-3" />
                            <span>{t('report_comment', 'Report')}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {commentsAllowed ? (
              <form onSubmit={handlePostComment} className="flex items-center gap-2 pt-2 border-t border-white/10">
                <input
                  type="text"
                  placeholder={
                    isNy
                      ? `Lembani ndemanga pa ${formatTime(currentTime)}...`
                      : `Write a comment at ${formatTime(currentTime)}...`
                  }
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  className="flex-1 px-3.5 py-2.5 rounded-2xl bg-white/10 border border-white/15 text-xs text-white placeholder:text-white/50 focus:outline-none focus:border-[#C6FF3D] min-h-[44px]"
                />
                <button
                  type="submit"
                  className="w-11 h-11 rounded-2xl bg-[#C6FF3D] text-[#0A0B0A] flex items-center justify-center shrink-0 cursor-pointer"
                  aria-label={isNy ? 'Tumizani ndemanga' : 'Send comment'}
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            ) : (
              <div className="pt-2 border-t border-white/10 text-center text-xs text-white/55">
                {t('comments_disabled', 'Comments are turned off for this track.')}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom spacer for thumb comfort */}
      <div className="h-2 shrink-0" />
      </div>
    </div>
  );
};
