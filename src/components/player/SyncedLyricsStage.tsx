import { AlignLeft, Loader2, RefreshCw } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { audioEngine } from '../../services/audioEngine';
import { LyricsSource } from '../../services/lyricsService';
import { triggerHaptic } from '../../utils/haptics';
import { ParsedLyrics } from '../../utils/lrcParser';

interface SyncedLyricsStageProps {
  trackId: string;
  trackTitle?: string;
  trackArtist?: string;
  parsedLyrics: ParsedLyrics;
  lyricsSource: LyricsSource;
  isFetchingLyrics: boolean;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  batterySaverActive: boolean;
  variant: 'tab' | 'expanded';
  onSeekTo: (seconds: number) => void;
  onRetryLyrics: () => void;
}

const BeatSymbolBadge: React.FC<{ isPlaying: boolean; size?: 'sm' | 'md' | 'lg' }> = ({
  isPlaying,
  size = 'md',
}) => {
  const sizeClass =
    size === 'lg' ? 'text-2xl sm:text-3xl leading-none' : size === 'sm' ? 'text-base leading-none' : 'text-xl leading-none';

  return (
    <span
      aria-label="Beat playing"
      className={`inline-flex items-center justify-center select-none ${sizeClass} ${
        isPlaying ? 'lv-beat-notes text-[#0A0B0A]' : 'lv-beat-notes-paused text-[#0A0B0A]/55'
      }`}
    >
      🎶
    </span>
  );
};

export const SyncedLyricsStage: React.FC<SyncedLyricsStageProps> = ({
  trackId,
  parsedLyrics,
  isFetchingLyrics,
  isPlaying,
  currentTime,
  duration,
  batterySaverActive,
  variant,
  onSeekTo,
  onRetryLyrics,
}) => {
  const { language, t } = useLanguage();
  const isNy = language === 'ny';

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<Map<number, HTMLElement>>(new Map());
  const beamRef = useRef<HTMLSpanElement | null>(null);
  const manualPauseTimerRef = useRef<number | null>(null);
  const scrollAnimRafRef = useRef<number | null>(null);
  const latestCurrentTimeRef = useRef<number>(currentTime);
  const activeTimingMetaRef = useRef<{ start: number; span: number; isInstrumental: boolean } | null>(null);
  const manualScrollPausedRef = useRef<boolean>(false);

  const [manualScrollPaused, setManualScrollPaused] = useState(false);
  const [smoothTime, setSmoothTime] = useState<number>(currentTime);

  useEffect(() => {
    latestCurrentTimeRef.current = currentTime;
    if (!isPlaying || batterySaverActive) {
      setSmoothTime(currentTime);
    }
  }, [currentTime, isPlaying, batterySaverActive]);

  useEffect(() => {
    manualScrollPausedRef.current = manualScrollPaused;
  }, [manualScrollPaused]);

  const applyOrbTransform = useCallback((pos: number, playing: boolean) => {
    const beam = beamRef.current;
    const meta = activeTimingMetaRef.current;
    if (!beam || !meta || meta.isInstrumental) return;
    const progress = Math.max(0, Math.min(1, (pos - meta.start) / meta.span));
    // Glide smoothly from left edge (-32%) across to right edge (+122%) matched 1:1 to song line
    const xPct = -32 + progress * 154;
    // Gentle song-paced vertical float + scale breathing while playing
    const beatWave = playing ? Math.sin(pos * 4.2) : 0;
    const yPx = beatWave * 3.5;
    const scaleY = 0.94 + Math.abs(beatWave) * 0.14;
    const opacity = playing ? 0.78 + Math.sin(progress * Math.PI) * 0.22 : 0.45;
    beam.style.transform = `translate3d(${xPct.toFixed(2)}%, ${yPx.toFixed(2)}px, 0) scaleY(${scaleY.toFixed(3)})`;
    beam.style.opacity = opacity.toFixed(2);
  }, []);

  // Direct-DOM RAF clock for buttery 60/120fps blue orb movement + throttled React state (~10 Hz)
  useEffect(() => {
    if (!isPlaying || batterySaverActive) {
      setSmoothTime(latestCurrentTimeRef.current);
      applyOrbTransform(latestCurrentTimeRef.current, false);
      return;
    }

    let rafId = 0;
    let mounted = true;
    let lastReactTick = 0;

    const tick = (now: number) => {
      if (!mounted) return;
      const enginePos = audioEngine.getCurrentTime();
      const pos = enginePos > 0 ? enginePos : latestCurrentTimeRef.current;
      applyOrbTransform(pos, true);
      if (now - lastReactTick >= 95) {
        lastReactTick = now;
        setSmoothTime(pos);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      mounted = false;
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isPlaying, batterySaverActive, trackId, applyOrbTransform]);

  const effectiveTime = isPlaying && !batterySaverActive ? smoothTime : currentTime;

  // Reset scroll cleanly on track change
  useEffect(() => {
    setManualScrollPaused(false);
    manualScrollPausedRef.current = false;
    if (scrollAnimRafRef.current !== null) {
      window.cancelAnimationFrame(scrollAnimRafRef.current);
      scrollAnimRafRef.current = null;
    }
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  }, [trackId]);

  // Binary search active synced line index
  const activeLyricIndex = useMemo(() => {
    if (!parsedLyrics.isSynced || parsedLyrics.lines.length === 0) return -1;
    const adjusted = effectiveTime + 0.08;
    const lines = parsedLyrics.lines;
    if (adjusted < lines[0].timeSeconds) return -1;
    let low = 0;
    let high = lines.length - 1;
    let best = 0;
    while (low <= high) {
      const mid = (low + high) >> 1;
      if (lines[mid].timeSeconds <= adjusted) {
        best = mid;
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }
    return best;
  }, [parsedLyrics, effectiveTime]);

  const activeLineTiming = useMemo(() => {
    if (!parsedLyrics.isSynced || activeLyricIndex < 0) return null;
    const lines = parsedLyrics.lines;
    const line = lines[activeLyricIndex];
    if (!line || line.isInstrumental) {
      return {
        lineProgress: 0,
        words: [] as Array<{ text: string; trailingSpace: string; state: 'upcoming' | 'active' | 'sung' }>,
      };
    }
    const nextLine = lines[activeLyricIndex + 1];
    const fallbackEnd = Math.max(duration || line.timeSeconds + 5, line.timeSeconds + 4);
    const rawSpan = nextLine ? nextLine.timeSeconds - line.timeSeconds : fallbackEnd - line.timeSeconds;
    const lineDuration = Math.max(1.2, Math.min(18, rawSpan));
    const lineProgress = Math.max(0, Math.min(1, (effectiveTime - line.timeSeconds) / lineDuration));

    const tokens = line.text.trim().split(/\s+/).filter(Boolean);
    const count = Math.max(1, tokens.length);
    const words = tokens.map((word, idx) => {
      const start = idx / count;
      const end = (idx + 1) / count;
      const state: 'upcoming' | 'active' | 'sung' =
        lineProgress >= end ? 'sung' : lineProgress >= start ? 'active' : 'upcoming';
      return {
        text: word,
        trailingSpace: idx < tokens.length - 1 ? ' ' : '',
        state,
      };
    });

    return { lineProgress, words };
  }, [parsedLyrics, activeLyricIndex, effectiveTime, duration]);

  // Keep active line timing ref synchronized for direct-DOM RAF orb gliding
  useEffect(() => {
    if (!parsedLyrics.isSynced || activeLyricIndex < 0) {
      activeTimingMetaRef.current = null;
      return;
    }
    const lines = parsedLyrics.lines;
    const line = lines[activeLyricIndex];
    if (!line || line.isInstrumental) {
      activeTimingMetaRef.current = { start: 0, span: 1, isInstrumental: true };
      return;
    }
    const nextLine = lines[activeLyricIndex + 1];
    const fallbackEnd = Math.max(duration || line.timeSeconds + 5, line.timeSeconds + 4);
    const rawSpan = nextLine ? nextLine.timeSeconds - line.timeSeconds : fallbackEnd - line.timeSeconds;
    const span = Math.max(1.2, Math.min(18, rawSpan));
    activeTimingMetaRef.current = { start: line.timeSeconds, span, isInstrumental: false };
    applyOrbTransform(audioEngine.getCurrentTime() || latestCurrentTimeRef.current, isPlaying && !batterySaverActive);
  }, [parsedLyrics, activeLyricIndex, duration, isPlaying, batterySaverActive, applyOrbTransform]);

  // Detect beat break inside long instrumental gaps
  const isInBeatBreak = useMemo(() => {
    if (!parsedLyrics.isSynced || activeLyricIndex < 0) return false;
    const lines = parsedLyrics.lines;
    const current = lines[activeLyricIndex];
    const next = lines[activeLyricIndex + 1];
    if (!current || current.isInstrumental) return true;
    if (!next) return false;
    const gap = next.timeSeconds - current.timeSeconds;
    const estimatedSingDuration = Math.min(7.5, Math.max(2.6, current.text.length * 0.085));
    return gap >= 7.5 && effectiveTime - current.timeSeconds > estimatedSingDuration;
  }, [parsedLyrics, activeLyricIndex, effectiveTime]);

  const scrollToActiveLine = useCallback(
    (instant = false) => {
      const container = scrollContainerRef.current;
      if (!container || !parsedLyrics.isSynced || activeLyricIndex < 0) return;

      const targetEl = lineRefs.current.get(activeLyricIndex);
      if (!targetEl) return;

      const containerRect = container.getBoundingClientRect();
      const targetRect = targetEl.getBoundingClientRect();
      const targetCenterInScroll =
        targetRect.top - containerRect.top + container.scrollTop + targetRect.height * 0.5;
      const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
      const focalRatio = variant === 'expanded' ? 0.42 : 0.43;
      const desiredTop = Math.max(
        0,
        Math.min(maxScroll, targetCenterInScroll - container.clientHeight * focalRatio)
      );

      if (scrollAnimRafRef.current !== null) {
        window.cancelAnimationFrame(scrollAnimRafRef.current);
        scrollAnimRafRef.current = null;
      }

      if (instant || batterySaverActive || Math.abs(desiredTop - container.scrollTop) < 1) {
        container.scrollTop = desiredTop;
        return;
      }

      let lastTs = performance.now();
      const animateStep = (now: number) => {
        const el = scrollContainerRef.current;
        if (!el || manualScrollPausedRef.current) {
          scrollAnimRafRef.current = null;
          return;
        }
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
        lastTs = now;

        const curr = el.scrollTop;
        const diff = desiredTop - curr;
        if (Math.abs(diff) <= 0.75) {
          el.scrollTop = desiredTop;
          scrollAnimRafRef.current = null;
          return;
        }

        // Silky exponential glide across 60Hz, 120Hz, and 144Hz screens
        const factor = 1 - Math.exp(-8.5 * dt);
        el.scrollTop = curr + diff * factor;
        scrollAnimRafRef.current = window.requestAnimationFrame(animateStep);
      };

      scrollAnimRafRef.current = window.requestAnimationFrame(animateStep);
    },
    [parsedLyrics.isSynced, activeLyricIndex, batterySaverActive, variant]
  );

  useEffect(() => {
    if (manualScrollPaused) return;
    scrollToActiveLine(false);
  }, [activeLyricIndex, manualScrollPaused, scrollToActiveLine, parsedLyrics.lines.length]);

  // Keep active lyric centered across mobile orientation switches, browser bar resizes, & desktop splits
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    let rafHandle: number | null = null;
    const observer = new ResizeObserver(() => {
      if (manualScrollPausedRef.current) return;
      if (rafHandle !== null) window.cancelAnimationFrame(rafHandle);
      rafHandle = window.requestAnimationFrame(() => {
        scrollToActiveLine(true);
      });
    });
    observer.observe(container);
    return () => {
      observer.disconnect();
      if (rafHandle !== null) window.cancelAnimationFrame(rafHandle);
    };
  }, [scrollToActiveLine]);

  useEffect(() => {
    return () => {
      if (manualPauseTimerRef.current !== null) {
        window.clearTimeout(manualPauseTimerRef.current);
      }
      if (scrollAnimRafRef.current !== null) {
        window.cancelAnimationFrame(scrollAnimRafRef.current);
      }
    };
  }, []);

  const handleManualUserScroll = useCallback(() => {
    if (scrollAnimRafRef.current !== null) {
      window.cancelAnimationFrame(scrollAnimRafRef.current);
      scrollAnimRafRef.current = null;
    }
    manualScrollPausedRef.current = true;
    setManualScrollPaused(true);
    if (manualPauseTimerRef.current !== null) {
      window.clearTimeout(manualPauseTimerRef.current);
    }
    manualPauseTimerRef.current = window.setTimeout(() => {
      manualScrollPausedRef.current = false;
      setManualScrollPaused(false);
    }, 3400);
  }, []);

  const isExpanded = variant === 'expanded';
  const hasSyncedLyrics = parsedLyrics.isSynced && parsedLyrics.lines.length > 0;
  const showBeatIntroCue = hasSyncedLyrics && activeLyricIndex < 0;

  return (
    <div className="relative flex-1 min-h-0 flex flex-col lv-lyrics-stage-enter">
      <div
        ref={scrollContainerRef}
        onWheel={handleManualUserScroll}
        onTouchMove={handleManualUserScroll}
        className={`relative flex-1 min-h-0 overflow-y-auto overflow-x-hidden scrollbar-none overscroll-contain touch-pan-y lv-lyrics-scroll-mask ${
          isExpanded
            ? 'px-1 sm:px-3 md:px-4 space-y-1.5 sm:space-y-2.5'
            : 'px-0.5 sm:px-1.5 space-y-1.5 sm:space-y-2'
        }`}
      >
        {isFetchingLyrics && !hasSyncedLyrics ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3 text-[#0A0B0A]/80 text-xs font-medium">
            <Loader2 className="w-6 h-6 animate-spin text-[#000000]" />
            <span>{t('loading_lyrics', 'Finding synced lyrics...')}</span>
          </div>
        ) : !hasSyncedLyrics ? (
          <div className="py-10 sm:py-12 px-4 text-center space-y-3.5">
            {isPlaying ? (
              <div className="py-2 flex items-center justify-center">
                <BeatSymbolBadge isPlaying={isPlaying} size="lg" />
              </div>
            ) : (
              <AlignLeft className="w-8 h-8 text-[#0A0B0A]/45 mx-auto" />
            )}
            <p className="text-sm font-bold text-[#000000]">
              {t('no_lyrics_yet', 'Lyrics not added yet.')}
            </p>
            <p className="text-xs text-[#0A0B0A]/75 max-w-xs mx-auto leading-relaxed">
              {isNy
                ? 'Mawu enieni ogwirizana ndi nyimboyi akaikidwa ndi woimba kapena kutsimikiziridwa, adzaonekera apa.'
                : 'Only verified time-synced lyrics appear here automatically when available.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={onRetryLyrics}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-black/5 hover:bg-black/10 border border-black/15 text-xs font-bold text-[#000000] cursor-pointer min-h-[44px]"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{t('try_again', 'Try again')}</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Top breathing zone so line 1 rests cleanly inside the reading focal area */}
            <div className="h-6 sm:h-10 shrink-0 pointer-events-none" aria-hidden="true" />

            {showBeatIntroCue && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tap');
                  manualScrollPausedRef.current = false;
                  setManualScrollPaused(false);
                  onSeekTo(parsedLyrics.lines[0].timeSeconds);
                }}
                aria-label="Jump to first sung lyric"
                className="w-full flex items-center justify-center py-3.5 sm:py-4 rounded-[20px] bg-black/[0.04] hover:bg-black/[0.08] border border-black/10 transition-colors duration-200 cursor-pointer min-h-[56px]"
              >
                <BeatSymbolBadge isPlaying={isPlaying} size="lg" />
              </button>
            )}

            {parsedLyrics.lines.map((line, idx) => {
              const isActiveLine = idx === activeLyricIndex;
              const isPast = activeLyricIndex >= 0 && idx < activeLyricIndex;
              const isBeatLine = Boolean(line.isInstrumental);
              const distance = activeLyricIndex >= 0 ? Math.abs(idx - activeLyricIndex) : idx + 1;
              const sweepPercent =
                isActiveLine && activeLineTiming ? Math.round(activeLineTiming.lineProgress * 100) : 0;
              const stateClass =
                activeLyricIndex < 0
                  ? 'lv-lyric-next-1'
                  : isActiveLine
                  ? 'lv-lyric-active lv-lyrics-active-card font-extrabold border border-blue-400/50'
                  : isPast
                  ? distance === 1
                    ? 'lv-lyric-past-1 font-bold border border-transparent'
                    : distance === 2
                    ? 'lv-lyric-past-2 font-bold border border-transparent'
                    : 'lv-lyric-past-far font-bold border border-transparent'
                  : distance === 1
                  ? 'lv-lyric-next-1 font-bold border border-transparent hover:bg-black/[0.045]'
                  : distance === 2
                  ? 'lv-lyric-next-2 font-bold border border-transparent hover:bg-black/[0.04]'
                  : 'lv-lyric-next-far font-bold border border-transparent hover:bg-black/[0.03]';

              return (
                <button
                  key={`${idx}-${line.timeSeconds}`}
                  ref={(node) => {
                    if (node) {
                      lineRefs.current.set(idx, node);
                    } else {
                      lineRefs.current.delete(idx);
                    }
                  }}
                  type="button"
                  onClick={() => {
                    triggerHaptic('tap');
                    manualScrollPausedRef.current = false;
                    setManualScrollPaused(false);
                    onSeekTo(line.timeSeconds);
                  }}
                  className={`lv-lyrics-line group relative overflow-hidden flex flex-col gap-1 w-full text-left cursor-pointer px-3 sm:px-4 md:px-5 py-2.5 sm:py-3.5 rounded-[18px] sm:rounded-[22px] min-h-[46px] break-words ${
                    isExpanded
                      ? 'text-[clamp(1.04rem,4vw,1.42rem)] leading-[1.44]'
                      : 'text-[clamp(0.94rem,3.2vw,1.18rem)] leading-[1.5]'
                  } ${stateClass} ${
                    batterySaverActive ? '!filter-none' : ''
                  }`}
                >
                  {isActiveLine && !isBeatLine && (
                    <span
                      ref={beamRef}
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 left-0 w-[68%] rounded-full lv-lyric-blue-shadow-beam"
                      style={{
                        transform: `translate3d(${(-32 + sweepPercent * 1.54).toFixed(2)}%, 0, 0)`,
                      }}
                    />
                  )}

                  <div
                    key={isActiveLine ? `jump-${idx}-${activeLyricIndex}` : `idle-${idx}`}
                    className={`relative z-10 w-full min-w-0 ${
                      isActiveLine && !batterySaverActive ? 'lv-lyric-line-jump' : ''
                    }`}
                  >
                    {isBeatLine ? (
                      <div className="py-1 flex items-center gap-2">
                        <BeatSymbolBadge isPlaying={isPlaying && isActiveLine} size="md" />
                      </div>
                    ) : isActiveLine && activeLineTiming && activeLineTiming.words.length > 0 ? (
                      <span className="inline-block">
                        {activeLineTiming.words.map((word, wIdx) => (
                          <React.Fragment key={wIdx}>
                            <span
                              className={`lv-lyrics-word ${
                                word.state === 'sung'
                                  ? 'text-[#000000] font-black lv-lyrics-word-sung'
                                  : word.state === 'active'
                                  ? 'text-[#000000] font-black lv-lyrics-word-active'
                                  : 'text-[#0A0B0A]/62'
                              }`}
                            >
                              {word.text}
                            </span>
                            {word.trailingSpace}
                          </React.Fragment>
                        ))}
                        {isInBeatBreak && (
                          <span className="ml-2.5 inline-flex align-middle">
                            <BeatSymbolBadge isPlaying={isPlaying} size="sm" />
                          </span>
                        )}
                      </span>
                    ) : (
                      <span className="text-[#000000]">{line.text}</span>
                    )}
                  </div>

                  {line.translation && (
                    <span
                      className={`relative z-10 lv-lyrics-translation text-xs sm:text-[13px] font-medium leading-relaxed ${
                        isActiveLine ? 'text-[#0A0B0A] opacity-95' : 'text-[#0A0B0A]/70 opacity-85'
                      }`}
                    >
                      {line.translation}
                    </span>
                  )}
                </button>
              );
            })}

            {/* Bottom breathing zone so the final verse centers smoothly on any device */}
            <div className="h-24 sm:h-36 shrink-0 pointer-events-none" aria-hidden="true" />
          </>
        )}
      </div>

      {manualScrollPaused && hasSyncedLyrics && activeLyricIndex >= 0 && (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center z-20 lv-lyrics-stage-enter">
          <button
            type="button"
            onClick={() => {
              manualScrollPausedRef.current = false;
              setManualScrollPaused(false);
              scrollToActiveLine(false);
            }}
            className="pointer-events-auto px-4 py-2 rounded-xl bg-[#C6FF3D] text-[#0A0B0A] text-xs font-bold shadow-[0_8px_24px_rgba(0,0,0,0.45)] cursor-pointer min-h-[42px] transition-transform duration-150 active:scale-95"
          >
            {t('sync_to_playing', 'Sync to current line')}
          </button>
        </div>
      )}
    </div>
  );
};
