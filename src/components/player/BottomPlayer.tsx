import {
  AlertCircle,
  ChevronUp,
  Heart,
  Loader2,
  Maximize2,
  Music2,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  Repeat1,
  Share2,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useAudio, usePlaybackTime } from '../../context/AudioContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { audioEngine } from '../../services/audioEngine';
import { LOWERVIBE_ICON_ARTWORK } from '../../utils/artworkFallback';
import { useBatterySaver } from '../../utils/batterySaver';
import { formatTime, isLocalOfflineTrack, isTrackLikedByUser } from '../../utils/formatters';
import { triggerHaptic } from '../../utils/haptics';
import { getActiveLrcIndex, parseLrc } from '../../utils/lrcParser';
import { usePinnedPlayerSession } from '../../utils/playerSessionStore';
import { SafeImage } from '../SafeImage';

interface DynamicVolumeCanvasProps {
  volume: number;
  isMuted: boolean;
  isPlaying: boolean;
  onChangeVolume: (val: number) => void;
}

const DynamicVolumeCanvas: React.FC<DynamicVolumeCanvasProps> = memo(({
  volume,
  isMuted,
  isPlaying,
  onChangeVolume,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pulseUntilRef = useRef<number>(0);
  const smoothedBarsRef = useRef<number[]>(new Array(10).fill(0));
  const phaseRef = useRef<number>(0);
  const draggingRef = useRef<boolean>(false);
  const lastVolTickStepRef = useRef<number>(-1);
  const lastVolTickAtRef = useRef<number>(0);
  const [showLevelTag, setShowLevelTag] = useState(false);
  const { active: batterySaverActive } = useBatterySaver();

  useEffect(() => {
    pulseUntilRef.current = performance.now() + 1100;
    setShowLevelTag(true);
    const timer = window.setTimeout(() => setShowLevelTag(false), 1200);
    return () => window.clearTimeout(timer);
  }, [volume, isMuted]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const cssWidth = 68;
    const cssHeight = 26;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = cssWidth * dpr;
    canvas.height = cssHeight * dpr;

    let rafId: number | null = null;
    let isMounted = true;

    const drawFrame = (now: number) => {
      if (!isMounted) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssWidth, cssHeight);

      const snapshot = batterySaverActive ? null : audioEngine.getVolumeLevelSnapshot(10);
      const effectiveVol = isMuted ? 0 : volume;
      const isRecentlyAdjusted = now < pulseUntilRef.current;
      phaseRef.current += isPlaying && !batterySaverActive ? 0.14 : 0.05;

      const styles = getComputedStyle(document.documentElement);
      const accentColor = styles.getPropertyValue('--lv-accent').trim() || '#C6FF3D';
      const violetColor = styles.getPropertyValue('--lv-violet').trim() || '#7C5CFF';
      const dangerColor = styles.getPropertyValue('--lv-danger').trim() || '#EF4444';
      const trackBg = 'rgba(148, 163, 184, 0.22)';

      const barCount = 10;
      const gap = 2.5;
      const barWidth = (cssWidth - gap * (barCount - 1)) / barCount;
      const maxBarHeight = cssHeight - 4;

      const drawRoundedBar = (rx: number, ry: number, rw: number, rh: number, r: number) => {
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(rx, ry, rw, rh, r);
        } else {
          const rad = Math.min(r, rw / 2, rh / 2);
          ctx.moveTo(rx + rad, ry);
          ctx.arcTo(rx + rw, ry, rx + rw, ry + rh, rad);
          ctx.arcTo(rx + rw, ry + rh, rx, ry + rh, rad);
          ctx.arcTo(rx, ry + rh, rx, ry, rad);
          ctx.arcTo(rx, ry, rx + rw, ry, rad);
          ctx.closePath();
        }
        ctx.fill();
      };

      for (let i = 0; i < barCount; i++) {
        const threshold = (i + 0.5) / barCount;
        const barInVolume = effectiveVol >= threshold - 0.06;

        let targetLevel = 0;
        if (isMuted || effectiveVol <= 0.005) {
          targetLevel = 0.08;
        } else if (batterySaverActive) {
          // Low-power static proportional staircase (zero continuous animation frame cost)
          targetLevel = barInVolume ? Math.max(0.24, ((i + 1) / barCount) * 0.92) : 0.12;
        } else if (snapshot?.hasAnalyserSignal && isPlaying) {
          // Real Web Audio AnalyserNode energy combined with volume meter envelope
          const audioMod = Math.max(0.18, snapshot.bands[i] ?? snapshot.signalRms);
          targetLevel = barInVolume ? Math.min(1, audioMod * (0.65 + effectiveVol * 0.55)) : 0.12;
        } else if (isPlaying) {
          // Smooth harmonic fallback for streams without CORS analyser access
          const wave = 0.55 + 0.45 * Math.sin(phaseRef.current + i * 0.72);
          targetLevel = barInVolume ? Math.min(1, effectiveVol * (0.45 + 0.55 * wave)) : 0.12;
        } else {
          // Static proportional volume staircase when paused
          targetLevel = barInVolume ? Math.max(0.22, ((i + 1) / barCount) * 0.92) : 0.12;
        }

        const prev = smoothedBarsRef.current[i] || 0;
        const smoothed = batterySaverActive ? targetLevel : prev + (targetLevel - prev) * 0.28;
        smoothedBarsRef.current[i] = smoothed;

        const barH = Math.max(3, smoothed * maxBarHeight);
        const x = i * (barWidth + gap);
        const y = cssHeight - 2 - barH;
        const radius = Math.min(barWidth / 2, 2);

        // Background meter slot
        ctx.fillStyle = trackBg;
        drawRoundedBar(x, 2, barWidth, maxBarHeight, radius);

        // Active dynamic bar
        if (isMuted || effectiveVol <= 0.005) {
          ctx.fillStyle = dangerColor;
          ctx.globalAlpha = 0.45;
        } else if (barInVolume) {
          ctx.fillStyle = i >= 8 ? violetColor : accentColor;
          ctx.globalAlpha = isRecentlyAdjusted || isPlaying ? 1 : 0.82;
        } else {
          ctx.fillStyle = trackBg;
          ctx.globalAlpha = 0.35;
        }

        drawRoundedBar(x, y, barWidth, barH, radius);
        ctx.globalAlpha = 1;
      }

      ctx.restore();

      if (!batterySaverActive && (isPlaying || isRecentlyAdjusted)) {
        rafId = requestAnimationFrame(drawFrame);
      } else {
        rafId = null;
      }
    };

    rafId = requestAnimationFrame(drawFrame);

    return () => {
      isMounted = false;
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [volume, isMuted, isPlaying, batterySaverActive]);

  const applyPointerVolume = (clientX: number, allowTickHaptic = false) => {
    const el = canvasRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const rounded = Number(ratio.toFixed(2));
    if (allowTickHaptic) {
      const step = Math.round(rounded * 10);
      const now = performance.now();
      if (step !== lastVolTickStepRef.current && now - lastVolTickAtRef.current >= 55) {
        lastVolTickStepRef.current = step;
        lastVolTickAtRef.current = now;
        triggerHaptic('tick');
      }
    }
    onChangeVolume(rounded);
  };

  return (
    <div className="relative flex items-center">
      {showLevelTag && (
        <span className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded-md bg-[var(--lv-surface)] border border-[var(--lv-border-strong)] text-[10px] font-mono font-bold text-[var(--lv-text)] shadow-md whitespace-nowrap">
          {isMuted ? 'Muted' : `${Math.round(volume * 100)}%`}
        </span>
      )}
      <canvas
        ref={canvasRef}
        onPointerDown={(e) => {
          e.stopPropagation();
          draggingRef.current = true;
          lastVolTickStepRef.current = Math.round(volume * 10);
          lastVolTickAtRef.current = performance.now();
          triggerHaptic('tap');
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {}
          applyPointerVolume(e.clientX, false);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current) return;
          e.stopPropagation();
          applyPointerVolume(e.clientX, true);
        }}
        onPointerUp={(e) => {
          e.stopPropagation();
          draggingRef.current = false;
          try {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
          } catch {}
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
        }}
        onTouchStart={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        onTouchEnd={(e) => e.stopPropagation()}
        className="w-[46px] sm:w-[68px] h-[24px] sm:h-[26px] touch-none cursor-pointer rounded-md"
        title={`Volume: ${isMuted ? 'Muted' : `${Math.round(volume * 100)}%`} (drag to adjust)`}
        aria-label={`Dynamic volume level meter: ${isMuted ? 'Muted' : `${Math.round(volume * 100)} percent`}`}
      />
    </div>
  );
});

DynamicVolumeCanvas.displayName = 'DynamicVolumeCanvas';

interface BottomPlayerProps {
  onOpenDetails: () => void;
  onOpenArtist: (artistId: string) => void;
  onOpenFullscreen: () => void;
  onClosePlayer?: () => void;
  isExiting?: boolean;
  fallbackTrack?: import('../../types').Track | null;
}

const BottomPlayerInner: React.FC<BottomPlayerProps> = ({
  onOpenArtist,
  onOpenFullscreen,
  onClosePlayer,
  isExiting = false,
  fallbackTrack = null,
}) => {
  const {
    currentTrack,
    activeTrackLyrics,
    isPlaying,
    isBuffering,
    playbackState,
    isMiniPlayerVisible,
    volume,
    isMuted,
    repeatMode,
    isShuffling,
    playbackError,
    togglePlayPause,
    seekTo,
    setVolume,
    toggleMute,
    cycleRepeatMode,
    toggleShuffle,
    playNextTrack,
    playPrevTrack,
    retryPlayback,
    clearPlaybackError,
    clearActiveTrack,
    setActiveShareTrack,
    audioQuality,
    effectiveAudioQuality,
    setAudioQuality,
    openFullscreenPlayer,
  } = useAudio();

  const { currentTime, duration } = usePlaybackTime();
  const pinnedSession = usePinnedPlayerSession();
  const { currentUser, toggleLikeTrack } = useAuth();
  const { language, t } = useLanguage();
  const { showToast } = useToast();
  const isNy = language === 'ny';
  const [likePopping, setLikePopping] = useState(false);

  // Smooth pull-up / swipe gesture state (mouse, touch & stylus via Pointer Events)
  const cardDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    lastY: number;
    lastTime: number;
    velocityY: number;
    startTime: number;
    axis: 'vertical' | 'horizontal' | null;
    dragOffset: number;
    dragX: number;
    latched: boolean;
  } | null>(null);
  const suppressClickRef = useRef<boolean>(false);
  const handoffTimerRef = useRef<number | null>(null);
  const [cardPullY, setCardPullY] = useState<number>(0);
  const [cardSwipeX, setCardSwipeX] = useState<number>(0);
  const [isCardDragging, setIsCardDragging] = useState<boolean>(false);
  const [isHandoffExpanding, setIsHandoffExpanding] = useState<boolean>(false);

  // Touch & pointer scrubbing state
  const scrubTrackRef = useRef<HTMLDivElement | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const lastScrubTickPercentRef = useRef<number>(0);
  const lastScrubTickAtRef = useRef<number>(0);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubTime, setScrubTime] = useState<number | null>(null);

  const displayTrack =
    currentTrack ||
    (isExiting ? fallbackTrack : null) ||
    (pinnedSession.pinned ? pinnedSession.track : null);

  const rawTime = currentTrack ? currentTime : pinnedSession.currentTime;
  const effectiveTime = Number.isFinite(rawTime) && rawTime >= 0 ? rawTime : 0;
  const rawDur =
    Number.isFinite(duration) && duration > 0
      ? duration
      : Number(pinnedSession.duration || displayTrack?.durationSeconds || 0);
  const effectiveDuration = Number.isFinite(rawDur) && rawDur > 0 ? rawDur : 0;
  const effectiveVolume = currentTrack ? volume : pinnedSession.volume;
  const effectiveMuted = currentTrack ? isMuted : pinnedSession.isMuted;
  const effectiveRepeatMode = currentTrack ? repeatMode : pinnedSession.repeatMode;
  const effectiveShuffling = currentTrack ? isShuffling : pinnedSession.isShuffling;

  const isPlayerActive = Boolean(
    displayTrack &&
      (isExiting ||
        isPlaying ||
        isMiniPlayerVisible ||
        pinnedSession.pinned ||
        playbackState !== 'idle')
  );

  useEffect(() => {
    if (handoffTimerRef.current !== null) {
      window.clearTimeout(handoffTimerRef.current);
      handoffTimerRef.current = null;
    }
    setIsScrubbing(false);
    setScrubTime(null);
    activePointerIdRef.current = null;
    cardDragRef.current = null;
    setIsCardDragging(false);
    setIsHandoffExpanding(false);
    setCardPullY(0);
    setCardSwipeX(0);
  }, [displayTrack?.id]);

  useEffect(() => {
    return () => {
      if (handoffTimerRef.current !== null) {
        window.clearTimeout(handoffTimerRef.current);
      }
    };
  }, []);

  const localParsedLyrics = useMemo(() => parseLrc(displayTrack?.lyrics), [displayTrack?.lyrics]);
  const parsedDisplayLyrics =
    activeTrackLyrics && activeTrackLyrics.trackId === displayTrack?.id
      ? activeTrackLyrics.parsed
      : localParsedLyrics;

  const hasMiniLyrics = Boolean(
    parsedDisplayLyrics.isSynced && parsedDisplayLyrics.lines.length > 0
  );
  const [miniLyricsPhase, setMiniLyricsPhase] = useState<'details' | 'lyrics' | 'details_after'>('details');
  const trackStartedAtRef = useRef<number>(0);
  const miniLyricsShownForTrackRef = useRef<string | null>(null);
  const miniLyricsIntroTimerRef = useRef<number | null>(null);
  const miniLyricsWindowTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (miniLyricsIntroTimerRef.current !== null) {
      window.clearTimeout(miniLyricsIntroTimerRef.current);
      miniLyricsIntroTimerRef.current = null;
    }
    if (miniLyricsWindowTimerRef.current !== null) {
      window.clearTimeout(miniLyricsWindowTimerRef.current);
      miniLyricsWindowTimerRef.current = null;
    }
    miniLyricsShownForTrackRef.current = null;
    trackStartedAtRef.current = 0;
    setMiniLyricsPhase('details');
  }, [displayTrack?.id]);

  useEffect(() => {
    if (displayTrack?.id && isPlaying && trackStartedAtRef.current === 0) {
      trackStartedAtRef.current = Date.now();
    }
  }, [displayTrack?.id, isPlaying]);

  useEffect(() => {
    if (!displayTrack?.id || !hasMiniLyrics || !isPlaying) return;
    if (miniLyricsShownForTrackRef.current === displayTrack.id) return;

    if (trackStartedAtRef.current === 0) {
      trackStartedAtRef.current = Date.now();
    }
    const elapsedMs = Date.now() - trackStartedAtRef.current;
    const introWaitMs = Math.max(0, 2_000 - elapsedMs);

    if (miniLyricsIntroTimerRef.current !== null) {
      window.clearTimeout(miniLyricsIntroTimerRef.current);
      miniLyricsIntroTimerRef.current = null;
    }
    if (miniLyricsWindowTimerRef.current !== null) {
      window.clearTimeout(miniLyricsWindowTimerRef.current);
      miniLyricsWindowTimerRef.current = null;
    }

    const activeTrackId = displayTrack.id;
    miniLyricsIntroTimerRef.current = window.setTimeout(() => {
      miniLyricsIntroTimerRef.current = null;
      miniLyricsShownForTrackRef.current = activeTrackId;
      setMiniLyricsPhase('lyrics');

      miniLyricsWindowTimerRef.current = window.setTimeout(() => {
        miniLyricsWindowTimerRef.current = null;
        setMiniLyricsPhase('details_after');
      }, 35_000);
    }, introWaitMs);

    return () => {
      if (miniLyricsIntroTimerRef.current !== null) {
        window.clearTimeout(miniLyricsIntroTimerRef.current);
        miniLyricsIntroTimerRef.current = null;
      }
    };
  }, [displayTrack?.id, hasMiniLyrics, isPlaying]);

  useEffect(() => {
    return () => {
      if (miniLyricsIntroTimerRef.current !== null) {
        window.clearTimeout(miniLyricsIntroTimerRef.current);
      }
      if (miniLyricsWindowTimerRef.current !== null) {
        window.clearTimeout(miniLyricsWindowTimerRef.current);
      }
    };
  }, []);

  const miniLyricsLines = useMemo(() => {
    if (!hasMiniLyrics || miniLyricsPhase !== 'lyrics') return null;

    const lines = parsedDisplayLyrics.lines;
    const idx = getActiveLrcIndex(lines, effectiveTime, 0.15);

    if (idx < 0) {
      const firstNonInstIdx = lines.findIndex((l) => !l.isInstrumental && l.text.trim());
      if (firstNonInstIdx < 0) return null;
      const line1 = lines[firstNonInstIdx].text.trim();
      const nextNonInst = lines
        .slice(firstNonInstIdx + 1)
        .find((l) => !l.isInstrumental && l.text.trim());
      return {
        animKey: 'intro',
        line1,
        line2: nextNonInst ? nextNonInst.text.trim() : '',
      };
    }

    const current = lines[idx];
    const next = lines[idx + 1];
    const line1 = current?.isInstrumental ? '🎶' : (current?.text || '').trim();
    const line2 = next ? (next.isInstrumental ? '🎶' : (next.text || '').trim()) : '';

    if (!line1 && !line2) return null;
    return {
      animKey: `line-${idx}`,
      line1: line1 || line2,
      line2: line1 ? line2 : '',
    };
  }, [
    hasMiniLyrics,
    miniLyricsPhase,
    parsedDisplayLyrics.lines,
    effectiveTime,
  ]);

  if (!isPlayerActive || !displayTrack) return null;

  const isLiked = isTrackLikedByUser(displayTrack, currentUser);
  const rawActiveTime = isScrubbing && scrubTime !== null ? scrubTime : effectiveTime;
  const activeTime = Number.isFinite(rawActiveTime) ? Math.max(0, rawActiveTime) : 0;
  const progressPercent =
    effectiveDuration > 0 && Number.isFinite(effectiveDuration)
      ? Math.min(100, Math.max(0, (activeTime / effectiveDuration) * 100))
      : 0;

  const qualityCycleOrder: Array<'auto' | 'saver' | 'high'> = ['auto', 'saver', 'high'];
  const currentCycleMode: 'auto' | 'saver' | 'high' =
    effectiveAudioQuality === 'saver'
      ? 'saver'
      : audioQuality === 'high' || audioQuality === 'lossless'
      ? 'high'
      : 'auto';

  const handleCycleQuickQuality = () => {
    triggerHaptic('tap');
    const idx = qualityCycleOrder.indexOf(currentCycleMode);
    const next = qualityCycleOrder[(idx + 1) % qualityCycleOrder.length];
    setAudioQuality(next);
    const label =
      next === 'saver'
        ? t('quality_saver_96', 'Data Saver · 96 kbps')
        : next === 'high'
        ? t('quality_high_320', 'High · 320 kbps')
        : isNy
        ? 'Yokha (Auto 96–320 kbps)'
        : 'Auto (96–320 kbps)';
    showToast(t('switched_quality_toast', 'Audio quality set to {quality}', { quality: label }));
  };

  const quickQualityShortLabel =
    effectiveAudioQuality === 'saver'
      ? '96k'
      : audioQuality === 'auto'
      ? 'Auto'
      : effectiveAudioQuality === 'lossless'
      ? 'FLAC'
      : '320k';

  const quickQualityDesktopLabel =
    effectiveAudioQuality === 'saver'
      ? isNy ? '96k Deta' : '96k Saver'
      : audioQuality === 'auto'
      ? 'Auto'
      : effectiveAudioQuality === 'lossless'
      ? 'Lossless'
      : '320k High';

  const computeTimeFromClientX = (clientX: number): number => {
    const el = scrubTrackRef.current;
    if (!el || effectiveDuration <= 0) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return ratio * effectiveDuration;
  };

  const handleScrubPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (effectiveDuration <= 0 || isExiting) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    activePointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}

    const nextTime = computeTimeFromClientX(e.clientX);
    lastScrubTickPercentRef.current = (nextTime / effectiveDuration) * 100;
    lastScrubTickAtRef.current = performance.now();
    triggerHaptic('tap');
    setIsScrubbing(true);
    setScrubTime(nextTime);
  };

  const handleScrubPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isScrubbing || activePointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    const nextTime = computeTimeFromClientX(e.clientX);
    if (effectiveDuration > 0) {
      const nextPercent = (nextTime / effectiveDuration) * 100;
      const now = performance.now();
      if (
        Math.abs(nextPercent - lastScrubTickPercentRef.current) >= 2 &&
        now - lastScrubTickAtRef.current >= 55
      ) {
        lastScrubTickPercentRef.current = nextPercent;
        lastScrubTickAtRef.current = now;
        triggerHaptic('tick');
      }
    }
    setScrubTime(nextTime);
  };

  const finishScrub = (clientX: number | null, pointerId: number, shouldCommit: boolean) => {
    if (activePointerIdRef.current !== pointerId) return;
    activePointerIdRef.current = null;

    if (shouldCommit && effectiveDuration > 0) {
      const targetTime = clientX !== null ? computeTimeFromClientX(clientX) : scrubTime;
      if (targetTime !== null) {
        triggerHaptic('confirm');
        seekTo(targetTime);
      }
    }

    setIsScrubbing(false);
    setScrubTime(null);
  };

  const handleScrubPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {}
    finishScrub(e.clientX, e.pointerId, true);
  };

  const handleScrubPointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    finishScrub(null, e.pointerId, false);
  };

  useEffect(() => {
    const clearStuckScrub = () => {
      if (activePointerIdRef.current !== null) {
        activePointerIdRef.current = null;
        setIsScrubbing(false);
        setScrubTime(null);
      }
    };
    window.addEventListener('blur', clearStuckScrub);
    return () => window.removeEventListener('blur', clearStuckScrub);
  }, []);

  const handleScrubKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (effectiveDuration <= 0) return;
    const step = 5;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      triggerHaptic('tick');
      seekTo(Math.min(effectiveDuration, effectiveTime + step));
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      triggerHaptic('tick');
      seekTo(Math.max(0, effectiveTime - step));
    } else if (e.key === 'Home') {
      e.preventDefault();
      triggerHaptic('confirm');
      seekTo(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      triggerHaptic('confirm');
      seekTo(effectiveDuration);
    }
  };

  const handleClose = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (isExiting) return;
    triggerHaptic('dismiss');
    if (onClosePlayer) {
      onClosePlayer();
    } else {
      clearActiveTrack();
    }
  };

  const resetCardDrag = () => {
    cardDragRef.current = null;
    setIsCardDragging(false);
    setCardPullY(0);
    setCardSwipeX(0);
  };

  const handleCardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isScrubbing || isExiting || isHandoffExpanding) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const target = e.target as HTMLElement | null;
    if (
      target &&
      target.closest('[data-no-player-drag], input, canvas, [role="slider"]')
    ) {
      return;
    }

    // Allow vertical grab from top handle pill even if inside drag container,
    // while ignoring interactive action buttons inside the transport bar.
    if (target && target.closest('button:not([data-pull-handle])')) {
      return;
    }

    suppressClickRef.current = false;
    const now = performance.now();
    cardDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastY: e.clientY,
      lastTime: now,
      velocityY: 0,
      startTime: now,
      axis: null,
      dragOffset: 0,
      dragX: 0,
      latched: false,
    };
  };

  const handleCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = cardDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId || isScrubbing) return;

    const now = performance.now();
    const dt = Math.max(8, now - drag.lastTime);
    const instantVelY = (e.clientY - drag.lastY) / dt;
    drag.velocityY = drag.velocityY * 0.45 + instantVelY * 0.55;
    drag.lastY = e.clientY;
    drag.lastTime = now;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;

    if (!drag.axis) {
      if (Math.abs(dy) < 6 && Math.abs(dx) < 6) return;
      if (Math.abs(dy) >= Math.abs(dx)) {
        drag.axis = 'vertical';
        suppressClickRef.current = true;
        setIsCardDragging(true);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {}
      } else {
        drag.axis = 'horizontal';
        suppressClickRef.current = true;
        setIsCardDragging(true);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {}
      }
    }

    if (drag.axis === 'vertical') {
      // Smooth 1:1 upward travel up to 160px with elastic resistance beyond 96px
      const nextY =
        dy < 0
          ? -Math.min(168, Math.abs(dy) <= 96 ? Math.abs(dy) * 0.94 : 90 + (Math.abs(dy) - 96) * 0.42)
          : Math.min(82, dy * 0.78);
      if (nextY <= -34 && !drag.latched) {
        drag.latched = true;
        triggerHaptic('tick');
      } else if (nextY > -28 && drag.latched) {
        drag.latched = false;
      }
      drag.dragOffset = nextY;
      setCardPullY(nextY);
    } else if (drag.axis === 'horizontal') {
      const clampedX = Math.max(-110, Math.min(110, dx * 0.72));
      drag.dragX = clampedX;
      setCardSwipeX(clampedX);
    }
  };

  const handleCardPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = cardDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {}

    const elapsed = Math.max(1, performance.now() - drag.startTime);

    if (drag.axis === 'vertical') {
      const dy = e.clientY - drag.startY;
      // velocityY is negative when flicking upward
      if (drag.dragOffset <= -34 || (dy < -16 && drag.velocityY < -0.26)) {
        triggerHaptic('tap');
        cardDragRef.current = null;
        setIsCardDragging(false);
        setIsHandoffExpanding(true);
        setCardPullY(-136);
        setCardSwipeX(0);
        onOpenFullscreen();
        if (handoffTimerRef.current !== null) {
          window.clearTimeout(handoffTimerRef.current);
        }
        handoffTimerRef.current = window.setTimeout(() => {
          handoffTimerRef.current = null;
          setIsHandoffExpanding(false);
          setCardPullY(0);
          suppressClickRef.current = false;
        }, 280);
        return;
      }
      if (drag.dragOffset >= 44 || (dy > 26 && drag.velocityY > 0.3)) {
        resetCardDrag();
        handleClose();
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 120);
        return;
      }
    } else if (drag.axis === 'horizontal') {
      const dx = e.clientX - drag.startX;
      const velocityX = Math.abs(dx) / elapsed;
      if (dx < -45 || (dx < -24 && velocityX > 0.3)) {
        triggerHaptic('tap');
        playNextTrack();
      } else if (dx > 45 || (dx > 24 && velocityX > 0.3)) {
        triggerHaptic('tap');
        playPrevTrack();
      }
    }

    resetCardDrag();
    if (suppressClickRef.current) {
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 120);
    }
  };

  const handleCardPointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = cardDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (drag.axis === 'vertical' && drag.dragOffset <= -48) {
      cardDragRef.current = null;
      setIsCardDragging(false);
      setIsHandoffExpanding(true);
      setCardPullY(-136);
      onOpenFullscreen();
      handoffTimerRef.current = window.setTimeout(() => {
        handoffTimerRef.current = null;
        setIsHandoffExpanding(false);
        setCardPullY(0);
      }, 280);
      suppressClickRef.current = false;
      return;
    }
    resetCardDrag();
    suppressClickRef.current = false;
  };

  const handleLike = (e: React.MouseEvent) => {
    e.stopPropagation();
    triggerHaptic(isLiked ? 'tap' : 'double');
    setLikePopping(true);
    setTimeout(() => setLikePopping(false), 240);
    toggleLikeTrack(displayTrack.id);
    showToast(isLiked ? t('removed_from_liked') : t('added_to_liked'));
  };

  const pullProgress = cardPullY < 0 ? Math.min(1, Math.abs(cardPullY) / 72) : 0;

  return (
    <div
      className="fixed bottom-[calc(64px+env(safe-area-inset-bottom,0px))] md:bottom-3 left-0 right-0 z-30 px-2 sm:px-4 pointer-events-none"
      aria-label={isNy ? 'Choleretsa nyimbo' : 'Main audio player'}
    >
      <div className="relative max-w-5xl mx-auto">
        {/* Pull-up hint toast pill when user drags player upward */}
        {isCardDragging && cardPullY < -14 && (
          <div
            className="pointer-events-none absolute -top-8 left-1/2 -translate-x-1/2 z-40 px-3 py-1 rounded-full bg-[var(--lv-surface)] border border-[var(--lv-accent)]/45 shadow-lg text-[10px] font-bold tracking-wide text-[var(--lv-accent-text)] inline-flex items-center gap-1 whitespace-nowrap"
            style={{ opacity: Math.min(1, 0.45 + pullProgress * 0.55) }}
          >
            <ChevronUp className="w-3 h-3" />
            <span>
              {cardPullY <= -36
                ? isNy
                  ? 'Masulani kuti mutsegule choleretsa chonse'
                  : 'Release for full player'
                : isNy
                ? 'Kokani mmwamba'
                : 'Pull up for full player'}
            </span>
          </div>
        )}

        {/* Live floating scrub timestamp preview */}
        {isScrubbing && scrubTime !== null && effectiveDuration > 0 && (
          <div
            className="pointer-events-none absolute -top-9 z-40 -translate-x-1/2 px-2.5 py-1 rounded-lg bg-[var(--lv-surface)] border border-[var(--lv-border-strong)] shadow-xl text-[11px] font-mono font-bold text-[var(--lv-text)] whitespace-nowrap tabular-nums"
            style={{
              left: `clamp(48px, ${progressPercent}%, calc(100% - 48px))`,
            }}
          >
            <span className="text-[var(--lv-accent-text)]">{formatTime(scrubTime)}</span>
            <span className="text-[var(--lv-muted)]"> / {formatTime(effectiveDuration)}</span>
          </div>
        )}

        <div
          onPointerDown={handleCardPointerDown}
          onPointerMove={handleCardPointerMove}
          onPointerUp={handleCardPointerUp}
          onPointerCancel={handleCardPointerCancel}
          style={{
            transform:
              cardPullY !== 0 || cardSwipeX !== 0
                ? `translate3d(${cardSwipeX}px, ${cardPullY}px, 0) scale(${
                    cardPullY < 0
                      ? (1 + pullProgress * 0.024).toFixed(4)
                      : cardPullY > 0
                      ? Math.max(0.96, 1 - cardPullY / 900).toFixed(4)
                      : 1
                  })`
                : undefined,
            transition: isCardDragging
              ? 'none'
              : 'transform 250ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease, border-color 180ms ease, box-shadow 200ms ease',
            opacity: isHandoffExpanding
              ? 0
              : cardPullY > 0
              ? Math.max(0.55, 1 - cardPullY / 160)
              : 1,
            willChange: 'transform, opacity',
          }}
          className={`lv-player-surface rounded-2xl bg-[var(--lv-surface)] border shadow-2xl touch-none select-none ${
            cardPullY <= -34
              ? 'border-[var(--lv-accent)]/75 shadow-[0_20px_50px_rgba(198,255,61,0.2)]'
              : 'border-[var(--lv-border-strong)]'
          } ${
            isExiting
              ? 'animate-player-slide-down pointer-events-none'
              : !isCardDragging && !isHandoffExpanding && cardPullY === 0 && cardSwipeX === 0
              ? 'animate-player-pop-up pointer-events-auto'
              : 'pointer-events-auto'
          }`}
        >
          {/* Touch & pointer-enabled progress scrubber */}
          <div
            ref={scrubTrackRef}
            role="slider"
            tabIndex={0}
            aria-label="Seek track position"
            aria-valuemin={0}
            aria-valuemax={Math.round(effectiveDuration)}
            aria-valuenow={Math.round(activeTime)}
            aria-valuetext={`${formatTime(activeTime)} of ${formatTime(effectiveDuration)}`}
            onPointerDown={handleScrubPointerDown}
            onPointerMove={handleScrubPointerMove}
            onPointerUp={handleScrubPointerUp}
            onPointerCancel={handleScrubPointerCancel}
            onKeyDown={handleScrubKeyDown}
            onTouchStart={(e) => e.stopPropagation()}
            onTouchMove={(e) => e.stopPropagation()}
            onTouchEnd={(e) => e.stopPropagation()}
            className="relative w-full pt-1.5 pb-3 -mb-2.5 touch-none select-none cursor-pointer group focus:outline-none"
          >
            <div
              className={`relative w-full rounded-t-2xl bg-[var(--lv-elevated)] transition-[height] duration-150 ${
                isScrubbing ? 'h-2' : 'h-[4px] group-hover:h-1.5'
              }`}
            >
              <div className="w-full h-full rounded-t-2xl overflow-hidden">
                <div
                  className={`h-full bg-gradient-to-r from-[var(--lv-accent)] via-[#d9ff70] to-[var(--lv-accent)] ${
                    isScrubbing ? 'transition-none' : 'transition-[width] duration-150 ease-linear'
                  }`}
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              {effectiveDuration > 0 && (
                <div
                  className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full bg-[var(--lv-accent)] shadow-[0_0_10px_rgba(198,255,61,0.65)] ring-2 ring-[var(--lv-surface)] transition-all duration-150 pointer-events-none ${
                    isScrubbing
                      ? 'w-3.5 h-3.5 opacity-100 scale-100'
                      : 'w-2.5 h-2.5 opacity-75 group-hover:opacity-100 group-hover:scale-110'
                  }`}
                  style={{ left: `${progressPercent}%` }}
                />
              )}
            </div>
          </div>

          {/* Playback error alert bar */}
          {playbackError && (
            <div className="px-3 py-2 bg-[var(--lv-danger)]/10 border-b border-[var(--lv-danger)]/25 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0 text-[var(--lv-danger)] font-medium">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span className="truncate">{playbackError}</span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={retryPlayback}
                  className="px-2.5 py-1 rounded-lg bg-[var(--lv-elevated)] text-[var(--lv-text)] font-semibold hover:opacity-90 cursor-pointer flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>{t('try_again')}</span>
                </button>
                <button
                  type="button"
                  onClick={clearPlaybackError}
                  className="p-1 text-[var(--lv-muted)] hover:text-[var(--lv-text)] cursor-pointer"
                  aria-label={isNy ? 'Chotsani uthenga' : 'Dismiss error'}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Grab-up handle strip (tap or pull up cleanly into full player) */}
          <div className="flex justify-center pt-1.5 -mb-0.5">
            <button
              type="button"
              data-pull-handle="true"
              onClick={() => {
                if (suppressClickRef.current) return;
                triggerHaptic('tap');
                onOpenFullscreen();
              }}
              aria-label={isNy ? 'Kokani mmwamba kuti mutsegule choleretsa chonse' : 'Pull up or tap to expand full player'}
              title={isNy ? 'Kokani mmwamba kapena dinani' : 'Pull up or click to expand'}
              className="group/handle px-6 py-1 rounded-full cursor-grab active:cursor-grabbing flex items-center justify-center touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            >
              <span className="w-9 h-1 rounded-full bg-white/25 group-hover/handle:bg-[var(--lv-accent)] transition-colors" />
            </button>
          </div>

          {/* Primary sticky controls row */}
          <div className="flex items-center justify-between gap-2 sm:gap-4 px-2.5 sm:px-3.5 py-1.5 sm:py-2">
            {/* Cover + Title + Artist (tapping or pulling up expands Fullscreen Player) */}
            <div
              onClick={() => {
                if (suppressClickRef.current) return;
                onOpenFullscreen();
              }}
              className={`flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 cursor-pointer group touch-none ${
                isCardDragging ? 'lv-no-press' : ''
              }`}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onOpenFullscreen();
                }
              }}
              aria-label={`Open full player for ${displayTrack.title}`}
            >
              <div className="relative shrink-0">
                <SafeImage
                  src={displayTrack.coverArt || LOWERVIBE_ICON_ARTWORK}
                  alt={displayTrack.title}
                  fallbackSrc={LOWERVIBE_ICON_ARTWORK}
                  loading="eager"
                  referrerPolicy="no-referrer"
                  containerClassName="w-11 h-11 sm:w-12 sm:h-12 rounded-xl border border-[var(--lv-border)] shadow-sm"
                  className="w-full h-full object-cover"
                />
                {isPlaying && (
                  <span
                    aria-hidden="true"
                    className="absolute -bottom-1 -right-1 flex items-end gap-[2px] px-1 py-0.5 rounded-md bg-[#0A0B0A]/90 border border-[#C6FF3D]/60 shadow-sm"
                  >
                    <span className="w-[2px] h-2 bg-[#C6FF3D] rounded-full animate-pulse" />
                    <span className="w-[2px] h-3 bg-[#C6FF3D] rounded-full animate-pulse" style={{ animationDelay: '140ms' }} />
                    <span className="w-[2px] h-1.5 bg-[#C6FF3D] rounded-full animate-pulse" style={{ animationDelay: '280ms' }} />
                  </span>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-xs sm:text-sm font-bold text-[var(--lv-text)] line-clamp-1">
                  {displayTrack.title}
                </p>
                {miniLyricsLines ? (
                  <button
                    key={`mini-lyrics-card-${displayTrack.id}`}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      triggerHaptic('tap');
                      openFullscreenPlayer('lyrics');
                    }}
                    className="lv-lyrics-swipe-in mt-0.5 flex items-center justify-between gap-2 w-full max-w-full rounded-xl bg-[#F4F5F3] border border-black/15 px-2.5 py-1 shadow-xs cursor-pointer text-left overflow-hidden group/lyrics"
                    title={t('synced_lyrics', 'Synced Lyrics')}
                  >
                    <div
                      key={miniLyricsLines.animKey}
                      className="lv-lyrics-rise-in min-w-0 flex-1 space-y-0.5"
                    >
                      <p className="text-[11px] leading-[1.2] font-bold text-[#000000] truncate">
                        {miniLyricsLines.line1}
                      </p>
                      {miniLyricsLines.line2 && (
                        <p className="text-[10px] leading-[1.15] font-medium text-[#0A0B0A]/80 truncate">
                          {miniLyricsLines.line2}
                        </p>
                      )}
                    </div>
                    <span
                      aria-hidden="true"
                      className="lv-lyrics-symbol-float shrink-0 text-[#000000] pr-0.5"
                    >
                      <Music2 className="w-3.5 h-3.5" />
                    </span>
                  </button>
                ) : (
                  <div
                    key={
                      miniLyricsPhase === 'details_after'
                        ? `details-after-${displayTrack.id}`
                        : `details-${displayTrack.id}`
                    }
                    className={`${
                      miniLyricsPhase === 'details_after' ? 'lv-lyrics-swipe-back' : 'lv-lyrics-rise-in'
                    } flex items-center gap-1.5 text-[11px] text-[var(--lv-muted)] mt-0.5`}
                  >
                    {isLocalOfflineTrack(displayTrack) ? (
                      <span className="truncate font-medium text-left">
                        {displayTrack.artistName}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenArtist(displayTrack.artistId);
                        }}
                        className="hover:text-[var(--lv-text)] truncate font-medium cursor-pointer text-left"
                      >
                        {displayTrack.artistName}
                      </button>
                    )}
                    <span className="font-mono text-[10px] tabular-nums shrink-0 opacity-85">
                      · {formatTime(activeTime)} / {formatTime(effectiveDuration)}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Primary Transport Controls */}
            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tap');
                  toggleShuffle();
                }}
                aria-pressed={effectiveShuffling}
                className={`relative hidden sm:flex items-center justify-center rounded-xl border min-h-[42px] min-w-[40px] transition duration-150 active:scale-90 cursor-pointer ${
                  effectiveShuffling
                    ? 'text-[var(--lv-accent-text)] bg-[var(--lv-accent)]/15 border-[var(--lv-accent)]/45 shadow-[0_0_12px_rgba(198,255,61,0.18)]'
                    : 'border-transparent text-[var(--lv-muted)] hover:text-[var(--lv-text)] hover:bg-[var(--lv-elevated)]/65'
                }`}
                title={
                  effectiveShuffling
                    ? isNy
                      ? 'Kusakaniza kwayatsidwa (repeat yazimitsidwa)'
                      : 'Shuffle on (Repeat off)'
                    : isNy
                    ? 'Kusakaniza kwazimitsidwa'
                    : 'Shuffle off'
                }
                aria-label={t('shuffle')}
              >
                <Shuffle className="w-4 h-4 transition-transform duration-200" />
                {effectiveShuffling && (
                  <span className="absolute bottom-1 w-1 h-1 rounded-full bg-[var(--lv-accent)]" />
                )}
              </button>

              <button
                type="button"
                onClick={handleLike}
                className={`flex items-center justify-center rounded-xl border transition-all duration-200 active:scale-90 min-h-[38px] min-w-[38px] sm:min-h-[42px] sm:min-w-[42px] cursor-pointer ${
                  isLiked
                    ? 'bg-rose-500/18 border-rose-500/45 text-rose-500 shadow-[0_0_14px_rgba(244,63,94,0.2)]'
                    : 'bg-[var(--lv-elevated)]/65 border-[var(--lv-border)] text-[var(--lv-muted)] hover:text-rose-400'
                }`}
                title={isLiked ? t('unlike') : t('like')}
                aria-label={isLiked ? t('unlike') : t('like')}
                aria-pressed={isLiked}
              >
                <Heart
                  className={`w-4 h-4 sm:w-[18px] sm:h-[18px] transition-transform duration-200 ${isLiked ? 'fill-rose-500 scale-105' : ''} ${
                    likePopping ? 'animate-heart-pop' : ''
                  }`}
                />
              </button>

              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tap');
                  playPrevTrack();
                }}
                className="hidden sm:flex items-center justify-center rounded-xl text-[var(--lv-muted)] hover:text-[var(--lv-text)] hover:bg-[var(--lv-elevated)]/65 transition active:scale-90 min-h-[42px] min-w-[40px] cursor-pointer"
                title={t('previous')}
                aria-label={t('previous')}
              >
                <SkipBack className="w-4 h-4 sm:w-5 sm:h-5 fill-current" />
              </button>

              <button
                type="button"
                onClick={() => {
                  triggerHaptic('confirm');
                  togglePlayPause();
                }}
                className={`relative w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] flex items-center justify-center hover:brightness-105 active:scale-90 transition-all duration-200 cursor-pointer shrink-0 ${
                  isBuffering
                    ? 'ring-2 ring-[var(--accent)]/45 shadow-lg'
                    : isPlaying
                    ? 'ring-2 ring-[var(--accent)]/35 shadow-[0_0_20px_rgba(198,255,61,0.35)]'
                    : 'shadow-md'
                }`}
                title={isBuffering ? (isNy ? 'Ikutsegula nyimbo...' : 'Loading audio...') : isPlaying ? t('pause') : t('play')}
                aria-label={isBuffering ? (isNy ? 'Ikutsegula nyimbo...' : 'Loading audio...') : isPlaying ? t('pause') : t('play')}
              >
                {isBuffering ? (
                  <>
                    <span
                      aria-hidden="true"
                      className="absolute -inset-0.5 rounded-full border-2 border-[var(--accent-contrast)]/20 border-t-[var(--accent)] animate-lv-spin pointer-events-none"
                    />
                    <Loader2 className="w-4 h-4 sm:w-5 sm:h-5 animate-lv-spin" />
                  </>
                ) : isPlaying ? (
                  <Pause className="w-4 h-4 sm:w-5 sm:h-5 fill-current" />
                ) : (
                  <Play className="w-4 h-4 sm:w-5 sm:h-5 fill-current ml-0.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tap');
                  playNextTrack();
                }}
                className="flex items-center justify-center rounded-xl text-[var(--lv-muted)] hover:text-[var(--lv-text)] hover:bg-[var(--lv-elevated)]/65 transition active:scale-90 min-h-[38px] min-w-[34px] sm:min-h-[42px] sm:min-w-[40px] cursor-pointer"
                title={t('next_track')}
                aria-label={t('next_track')}
              >
                <SkipForward className="w-4 h-4 sm:w-5 sm:h-5 fill-current" />
              </button>

              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tap');
                  cycleRepeatMode();
                }}
                className={`relative flex items-center justify-center rounded-xl border transition-all duration-200 active:scale-90 min-h-[38px] min-w-[38px] sm:min-h-[42px] sm:min-w-[42px] cursor-pointer ${
                  effectiveRepeatMode !== 'off'
                    ? 'bg-[var(--lv-accent)]/15 border-[var(--lv-accent)]/45 text-[var(--lv-accent-text)] shadow-[0_0_12px_rgba(198,255,61,0.18)]'
                    : 'bg-[var(--lv-elevated)]/65 border-[var(--lv-border)] text-[var(--lv-muted)] hover:text-[var(--lv-text)]'
                }`}
                title={`${t('repeat')}: ${effectiveRepeatMode}`}
                aria-label={`${t('repeat')}: ${effectiveRepeatMode}`}
                aria-pressed={effectiveRepeatMode !== 'off'}
              >
                {effectiveRepeatMode === 'one' ? (
                  <Repeat1 className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                ) : (
                  <Repeat className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                )}
                {effectiveRepeatMode !== 'off' && (
                  <span className="absolute bottom-1 w-1 h-1 rounded-full bg-[var(--lv-accent)]" />
                )}
              </button>

              {/* Volume meter & mute on sm+ */}
              <div className="hidden md:flex items-center gap-1 px-1">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('tap');
                    toggleMute();
                  }}
                  className="flex p-2 text-[var(--lv-muted)] hover:text-[var(--lv-text)] transition cursor-pointer min-h-[44px] min-w-[38px] items-center justify-center"
                  title={effectiveMuted ? (isNy ? 'Yatsani phokoso' : 'Unmute') : (isNy ? 'Zimitsani phokoso' : 'Mute')}
                  aria-label={effectiveMuted ? (isNy ? 'Yatsani phokoso' : 'Unmute') : (isNy ? 'Zimitsani phokoso' : 'Mute')}
                >
                  {effectiveMuted || effectiveVolume === 0 ? (
                    <VolumeX className="w-4 h-4 text-[var(--lv-danger)]" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>
                <DynamicVolumeCanvas
                  volume={effectiveVolume}
                  isMuted={effectiveMuted}
                  isPlaying={isPlaying}
                  onChangeVolume={setVolume}
                />
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.02"
                  value={effectiveMuted ? 0 : effectiveVolume}
                  onChange={(e) => setVolume(parseFloat(e.target.value))}
                  className="hidden lg:block w-16 h-1 bg-[var(--lv-elevated)] rounded-full appearance-none cursor-pointer accent-[var(--lv-violet)]"
                  aria-label={isNy ? 'Phokoso' : 'Volume'}
                />
              </div>

              <button
                type="button"
                onClick={handleCycleQuickQuality}
                className={`hidden sm:flex items-center justify-center rounded-xl border px-2.5 min-h-[42px] text-[11px] font-mono font-bold transition active:scale-95 cursor-pointer whitespace-nowrap shrink-0 ${
                  effectiveAudioQuality === 'saver'
                    ? 'bg-[var(--lv-accent)]/15 border-[var(--lv-accent)]/50 text-[var(--lv-accent-text)]'
                    : 'bg-[var(--lv-elevated)]/65 border-[var(--lv-border)] text-[var(--lv-muted)] hover:text-[var(--lv-text)]'
                }`}
                title={`${t('audio_quality')}: ${quickQualityDesktopLabel} (tap to switch Auto / 96k / 320k)`}
                aria-label={`${t('audio_quality')}: ${quickQualityDesktopLabel}`}
              >
                {quickQualityDesktopLabel}
              </button>

              {hasMiniLyrics && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('tap');
                    openFullscreenPlayer('lyrics');
                  }}
                  className="hidden sm:flex items-center justify-center rounded-xl border transition active:scale-95 min-h-[42px] min-w-[40px] cursor-pointer bg-[var(--lv-accent)]/15 border-[var(--lv-accent)]/45 text-[var(--lv-accent-text)]"
                  title={t('synced_lyrics', 'Synced Lyrics')}
                  aria-label={t('synced_lyrics', 'Synced Lyrics')}
                >
                  <span className="lv-lyrics-symbol-float">
                    <Music2 className="w-4 h-4" />
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tap');
                  openFullscreenPlayer('playing');
                }}
                className="hidden sm:flex items-center justify-center rounded-xl text-[var(--lv-muted)] hover:text-[var(--lv-text)] transition active:scale-95 min-h-[42px] min-w-[40px] cursor-pointer"
                title={t('expand_player')}
                aria-label={t('expand_player')}
              >
                <Maximize2 className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={handleClose}
                className="hidden sm:flex items-center justify-center rounded-xl text-[var(--lv-muted)] hover:text-[var(--lv-text)] transition active:scale-95 min-h-[42px] min-w-[40px] cursor-pointer"
                title={t('close_player')}
                aria-label={t('close_player')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Mobile secondary control bar for Previous, Shuffle, Mute, Full Player/Queue, and Close */}
          <div className="flex sm:hidden items-center justify-between px-2.5 py-1 border-t border-[var(--lv-border)]/70">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap');
                playPrevTrack();
              }}
              className="min-h-[40px] min-w-[44px] rounded-lg flex items-center justify-center text-[var(--lv-muted)] hover:text-[var(--lv-text)] transition cursor-pointer"
              title={t('previous')}
              aria-label={t('previous')}
            >
              <SkipBack className="w-4 h-4 fill-current" />
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap');
                toggleShuffle();
              }}
              aria-pressed={effectiveShuffling}
              className={`min-h-[40px] min-w-[44px] rounded-lg border flex items-center justify-center transition duration-150 active:scale-95 cursor-pointer ${
                effectiveShuffling
                  ? 'text-[var(--lv-accent-text)] bg-[var(--lv-accent)]/15 border-[var(--lv-accent)]/40'
                  : 'border-transparent text-[var(--lv-muted)] hover:text-[var(--lv-text)]'
              }`}
              title={t('shuffle')}
              aria-label={t('shuffle')}
            >
              <Shuffle className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap');
                toggleMute();
              }}
              className="min-h-[40px] min-w-[44px] rounded-lg flex items-center justify-center text-[var(--lv-muted)] transition cursor-pointer"
              title={effectiveMuted ? (isNy ? 'Yatsani phokoso' : 'Unmute') : (isNy ? 'Zimitsani phokoso' : 'Mute')}
              aria-label={effectiveMuted ? (isNy ? 'Yatsani phokoso' : 'Unmute') : (isNy ? 'Zimitsani phokoso' : 'Mute')}
            >
              {effectiveMuted || effectiveVolume === 0 ? (
                <VolumeX className="w-4 h-4 text-[var(--lv-danger)]" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              onClick={handleCycleQuickQuality}
              className={`min-h-[40px] min-w-[44px] px-1.5 rounded-lg flex items-center justify-center text-[10px] font-mono font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                effectiveAudioQuality === 'saver'
                  ? 'text-[var(--lv-accent-text)] bg-[var(--lv-accent)]/15'
                  : 'text-[var(--lv-muted)] hover:text-[var(--lv-text)]'
              }`}
              title={`${t('audio_quality')}: ${quickQualityDesktopLabel}`}
              aria-label={`${t('audio_quality')}: ${quickQualityDesktopLabel}`}
            >
              {quickQualityShortLabel}
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap');
                setActiveShareTrack(displayTrack);
              }}
              className="min-h-[40px] min-w-[44px] rounded-lg flex items-center justify-center text-[var(--lv-muted)] hover:text-[var(--lv-text)] transition cursor-pointer"
              title={t('share', 'Share')}
              aria-label={t('share', 'Share')}
            >
              <Share2 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap');
                onOpenFullscreen();
              }}
              className="min-h-[40px] min-w-[44px] rounded-lg flex items-center justify-center text-[var(--lv-muted)] hover:text-[var(--lv-text)] transition cursor-pointer"
              title={t('expand_player')}
              aria-label={t('expand_player')}
            >
              <Maximize2 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleClose}
              className="min-h-[40px] min-w-[44px] rounded-lg flex items-center justify-center text-[var(--lv-muted)] transition cursor-pointer"
              title={t('close_player')}
              aria-label={t('close_player')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const BottomPlayer = memo(BottomPlayerInner);
BottomPlayer.displayName = 'BottomPlayer';
