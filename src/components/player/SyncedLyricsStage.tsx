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
    size === 'lg' ? 'text-3xl leading-none' : size === 'sm' ? 'text-base leading-none' : 'text-xl leading-none';

  return (
    <span
      aria-label="Beat playing"
      className={`inline-flex items-center justify-center select-none ${sizeClass} ${
        isPlaying ? 'lv-beat-notes text-[#C6FF3D]' : 'lv-beat-notes-paused text-white/55'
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
  const manualPauseTimerRef = useRef<number | null>(null);
  const scrollAnimRafRef = useRef<number | null>(null);

  const [manualScrollPaused, setManualScrollPaused] = useState(false);
  const [smoothTime, setSmoothTime] = useState<number>(currentTime);

  // Sync smoothTime at 60fps strictly inside this isolated stage when playing
  useEffect(() => {
    if (!isPlaying || batterySaverActive) {
      setSmoothTime(currentTime);
      return;
    }

    let rafId = 0;
    let mounted = true;

    const tick = () => {
      if (!mounted) return;
      const enginePos = audioEngine.getCurrentTime();
      setSmoothTime(enginePos > 0 ? enginePos : currentTime);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      mounted = false;
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isPlaying, batterySaverActive, currentTime, trackId]);

  const effectiveTime = isPlaying && !batterySaverActive ? smoothTime : currentTime;

  // Reset scroll cleanly on track change
  useEffect(() => {
    setManualScrollPaused(false);
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  }, [trackId]);

  // Compute active line index without extra allocations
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

  const plainActiveIndex = useMemo(() => {
    if (parsedLyrics.isSynced || !parsedLyrics.hasLyrics || parsedLyrics.plainLines.length === 0) {
      return -1;
    }
    const total = parsedLyrics.plainLines.length;
    const safeDur = Math.max(1, duration || 180);
    const ratio = Math.max(0, Math.min(0.999, effectiveTime / safeDur));
    return Math.min(total - 1, Math.floor(ratio * total));
  }, [parsedLyrics, effectiveTime, duration]);

  const registerLineRef = useCallback(
    (idx: number) => (node: HTMLElement | null) => {
      if (node) {
        lineRefs.current.set(idx, node);
      } else {
        lineRefs.current.delete(idx);
      }
    },
    []
  );

  // Silky RAF-eased center glide keeping upcoming verses clearly visible below active line
  const scrollToActiveLine = useCallback(
    (instant = false) => {
      const container = scrollContainerRef.current;
      const targetIdx = parsedLyrics.isSynced ? activeLyricIndex : plainActiveIndex;
      if (!container || targetIdx < 0) return;

      const targetEl = lineRefs.current.get(targetIdx);
      if (!targetEl) return;

      const desiredTop = Math.max(
        0,
        targetEl.offsetTop - container.clientHeight * 0.44 + targetEl.offsetHeight * 0.5
      );

      if (scrollAnimRafRef.current !== null) {
        window.cancelAnimationFrame(scrollAnimRafRef.current);
        scrollAnimRafRef.current = null;
      }

      if (instant || batterySaverActive) {
        container.scrollTop = desiredTop;
        return;
      }

      const animateStep = () => {
        if (!scrollContainerRef.current) return;
        const curr = scrollContainerRef.current.scrollTop;
        const diff = desiredTop - curr;
        if (Math.abs(diff) <= 0.65) {
          scrollContainerRef.current.scrollTop = desiredTop;
          scrollAnimRafRef.current = null;
          return;
        }
        scrollContainerRef.current.scrollTop = curr + diff * 0.125;
        scrollAnimRafRef.current = window.requestAnimationFrame(animateStep);
      };

      scrollAnimRafRef.current = window.requestAnimationFrame(animateStep);
    },
    [parsedLyrics.isSynced, activeLyricIndex, plainActiveIndex, batterySaverActive]
  );

  useEffect(() => {
    if (manualScrollPaused) return;
    scrollToActiveLine(false);
  }, [activeLyricIndex, plainActiveIndex, manualScrollPaused, scrollToActiveLine]);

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

  const handleManualUserScroll = () => {
    if (scrollAnimRafRef.current !== null) {
      window.cancelAnimationFrame(scrollAnimRafRef.current);
      scrollAnimRafRef.current = null;
    }
    setManualScrollPaused(true);
    if (manualPauseTimerRef.current !== null) {
      window.clearTimeout(manualPauseTimerRef.current);
    }
    manualPauseTimerRef.current = window.setTimeout(() => {
      setManualScrollPaused(false);
    }, 3600);
  };

  const isExpanded = variant === 'expanded';
  const showBeatIntroCue = parsedLyrics.isSynced && activeLyricIndex < 0 && parsedLyrics.lines.length > 0;

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2.5 lv-lyrics-stage-enter">
      <div
        ref={scrollContainerRef}
        onWheel={handleManualUserScroll}
        onTouchMove={handleManualUserScroll}
        className={`relative flex-1 min-h-0 overflow-y-auto scrollbar-none scroll-smooth overscroll-contain ${
          isExpanded ? 'px-1.5 py-5 space-y-2.5' : 'pr-1 py-3 space-y-2'
        }`}
      >
        {isFetchingLyrics && !parsedLyrics.hasLyrics ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3 text-white/75 text-xs">
            <Loader2 className="w-6 h-6 animate-spin text-[#C6FF3D]" />
            <span>{t('loading_lyrics', 'Finding synced lyrics...')}</span>
          </div>
        ) : !parsedLyrics.hasLyrics ? (
          <div className="py-12 px-4 text-center space-y-3.5">
            {isPlaying ? (
              <div className="py-2 flex items-center justify-center">
                <BeatSymbolBadge isPlaying={isPlaying} size="lg" />
              </div>
            ) : (
              <AlignLeft className="w-8 h-8 text-white/35 mx-auto" />
            )}
            <p className="text-sm font-bold text-white">
              {t('no_lyrics_yet', 'Lyrics not added yet.')}
            </p>
            <p className="text-xs text-white/60 max-w-xs mx-auto leading-relaxed">
              {isNy
                ? 'Mawu enieni a nyimboyi akaikidwa ndi woimba, nsanja idzawayanjanitsa ndi beat ndi kuwaonetsa apa.'
                : 'When the artist submits real lyrics, they sync automatically with the beat and appear here.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={onRetryLyrics}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white cursor-pointer min-h-[44px]"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{t('try_again', 'Try again')}</span>
              </button>
            </div>
          </div>
        ) : parsedLyrics.isSynced ? (
          <>
            {showBeatIntroCue && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tap');
                  setManualScrollPaused(false);
                  onSeekTo(parsedLyrics.lines[0].timeSeconds);
                }}
                aria-label="Jump to first sung lyric"
                className="w-full flex items-center justify-center py-4 rounded-[20px] bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 transition-colors duration-200 cursor-pointer min-h-[56px]"
              >
                <BeatSymbolBadge isPlaying={isPlaying} size="lg" />
              </button>
            )}

            {parsedLyrics.lines.map((line, idx) => {
              const isActiveLine = idx === activeLyricIndex;
              const isPast = activeLyricIndex >= 0 && idx < activeLyricIndex;
              const isBeatLine = Boolean(line.isInstrumental);
              const distance = activeLyricIndex >= 0 ? Math.abs(idx - activeLyricIndex) : idx + 1;
              const passiveOpacityClass =
                activeLyricIndex < 0
                  ? 'opacity-80'
                  : isActiveLine
                  ? 'opacity-100'
                  : distance === 1
                  ? isPast
                    ? 'opacity-65'
                    : 'opacity-85'
                  : distance === 2
                  ? 'opacity-50'
                  : 'opacity-35';

              return (
                <button
                  key={`${idx}-${line.timeSeconds}`}
                  ref={registerLineRef(idx) as React.RefCallback<HTMLButtonElement>}
                  type="button"
                  onClick={() => {
                    triggerHaptic('tap');
                    setManualScrollPaused(false);
                    onSeekTo(line.timeSeconds);
                  }}
                  className={`lv-lyrics-line group flex flex-col gap-1.5 w-full text-left cursor-pointer px-4 py-3.5 rounded-[20px] min-h-[52px] origin-left ${
                    isExpanded ? 'text-lg sm:text-[21px] leading-[1.45]' : 'text-base sm:text-[18px] leading-[1.55]'
                  } ${
                    isActiveLine
                      ? 'lv-lyrics-active-card font-extrabold text-white border border-[#C6FF3D]/35 translate-x-1 scale-[1.016]'
                      : `font-bold border border-transparent hover:opacity-95 hover:bg-white/[0.045] ${passiveOpacityClass} ${
                          isPast ? 'text-white/60' : 'text-white/90'
                        }`
                  }`}
                >
                  <div className="w-full">
                    {isBeatLine ? (
                      <div className="py-1 flex items-center gap-2">
                        <BeatSymbolBadge isPlaying={isPlaying && isActiveLine} size="md" />
                      </div>
                    ) : isActiveLine && activeLineTiming && activeLineTiming.words.length > 0 ? (
                      <span>
                        {activeLineTiming.words.map((word, wIdx) => (
                          <React.Fragment key={wIdx}>
                            <span
                              className={`lv-lyrics-word ${
                                word.state === 'sung'
                                  ? 'text-[#C6FF3D]'
                                  : word.state === 'active'
                                  ? 'text-white drop-shadow-[0_0_10px_rgba(198,255,61,0.45)]'
                                  : 'text-white/55'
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
                      <span>{line.text}</span>
                    )}
                  </div>

                  {line.translation && (
                    <span
                      className={`lv-lyrics-translation text-xs sm:text-[13px] font-medium leading-relaxed ${
                        isActiveLine ? 'text-[#C6FF3D]/95 opacity-100' : 'text-white/60 opacity-85'
                      }`}
                    >
                      {line.translation}
                    </span>
                  )}

                  {/* Smooth bottom progress sweep reserved for all lines to eliminate height shift */}
                  <div
                    className={`w-full h-[2.5px] rounded-full bg-white/12 overflow-hidden transition-opacity duration-300 mt-0.5 ${
                      isActiveLine && activeLineTiming && !isBeatLine ? 'opacity-100' : 'opacity-0'
                    }`}
                  >
                    <div
                      className="h-full w-full bg-gradient-to-r from-[#8B6EFF] via-[#C6FF3D] to-[#C6FF3D] rounded-full origin-left"
                      style={{
                        transform: `scaleX(${
                          isActiveLine && activeLineTiming ? activeLineTiming.lineProgress : 0
                        })`,
                      }}
                    />
                  </div>
                </button>
              );
            })}
          </>
        ) : (
          parsedLyrics.plainLines.map((line, idx) => {
            const isActivePlain = idx === plainActiveIndex;
            const isPastPlain = plainActiveIndex >= 0 && idx < plainActiveIndex;
            const isBeatToken = line.trim() === '🎶';
            const distPlain = plainActiveIndex >= 0 ? Math.abs(idx - plainActiveIndex) : 0;
            const plainOpacity =
              plainActiveIndex < 0
                ? 'opacity-85'
                : isActivePlain
                ? 'opacity-100'
                : distPlain === 1
                ? 'opacity-78'
                : 'opacity-55';

            return (
              <div
                key={`${idx}-${line.slice(0, 12)}`}
                ref={registerLineRef(idx) as React.RefCallback<HTMLDivElement>}
                className={`lv-lyrics-line leading-[1.55] px-4 py-3 rounded-[20px] flex flex-col gap-1 ${
                  isExpanded ? 'text-lg sm:text-[21px]' : 'text-base sm:text-[18px]'
                } ${plainOpacity} ${
                  isActivePlain
                    ? 'lv-lyrics-active-card font-extrabold text-white border border-[#C6FF3D]/30 translate-x-1 scale-[1.015]'
                    : isPastPlain
                    ? 'font-semibold text-white/60 border border-transparent'
                    : 'font-semibold text-white/90 border border-transparent'
                }`}
              >
                <div className={isActivePlain ? 'text-[#C6FF3D]' : ''}>
                  {isBeatToken ? <BeatSymbolBadge isPlaying={isPlaying && isActivePlain} size="md" /> : line}
                </div>
              </div>
            );
          })
        )}
      </div>

      {manualScrollPaused && parsedLyrics.isSynced && activeLyricIndex >= 0 && (
        <div className="flex justify-center pt-1 shrink-0 lv-lyrics-stage-enter">
          <button
            type="button"
            onClick={() => {
              setManualScrollPaused(false);
              scrollToActiveLine(false);
            }}
            className="px-4 py-2 rounded-xl bg-[#C6FF3D] text-[#0A0B0A] text-xs font-bold shadow-lg cursor-pointer min-h-[44px] transition-transform duration-150 active:scale-95"
          >
            {t('sync_to_playing', 'Sync to current line')}
          </button>
        </div>
      )}
    </div>
  );
};
