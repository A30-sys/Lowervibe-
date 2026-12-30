import React, { useMemo } from 'react';
import { Track } from '../../types';
import { DEFAULT_ARTWORK_SVG, LOWERVIBE_ICON_ARTWORK } from '../../utils/artworkFallback';
import { SafeImage } from '../SafeImage';

interface PlaylistArtworkCollageProps {
  tracks: Track[];
  fallbackCover?: string;
  alt: string;
  className?: string;
  showStackedDepth?: boolean;
  children?: React.ReactNode;
}

const isUsableArt = (url?: string): url is string =>
  Boolean(url && url !== DEFAULT_ARTWORK_SVG && url !== LOWERVIBE_ICON_ARTWORK);

export const PlaylistArtworkCollage: React.FC<PlaylistArtworkCollageProps> = ({
  tracks,
  fallbackCover,
  alt,
  className = 'aspect-square w-full rounded-2xl',
  showStackedDepth = true,
  children,
}) => {
  const artworks = useMemo(() => {
    const unique: string[] = [];
    const seen = new Set<string>();

    for (const tr of tracks) {
      if (isUsableArt(tr.coverArt) && !seen.has(tr.coverArt)) {
        seen.add(tr.coverArt);
        unique.push(tr.coverArt);
        if (unique.length >= 4) break;
      }
    }

    if (unique.length === 0 && isUsableArt(fallbackCover)) {
      unique.push(fallbackCover);
    }

    // If playlist has custom cover AND songs, keep custom cover only if tracks lack unique art
    if (unique.length === 1 && isUsableArt(fallbackCover) && fallbackCover !== unique[0]) {
      unique.push(fallbackCover);
    }

    return unique;
  }, [tracks, fallbackCover]);

  const hasStack = showStackedDepth && (tracks.length > 1 || artworks.length > 1);

  return (
    <div className={`relative ${hasStack ? 'pt-2 lv-card-stack' : ''}`}>
      {/* Layered stacked card depth edges showing added song artworks underneath */}
      {hasStack && (
        <>
          <div
            aria-hidden="true"
            className="lv-stack-layer lv-stack-layer-back pointer-events-none absolute top-0 left-3 right-3 h-3 rounded-t-xl bg-[var(--surface-2)] border border-[var(--border)] opacity-60 overflow-hidden"
          >
            {artworks[1] && (
              <img
                src={artworks[1]}
                alt=""
                aria-hidden="true"
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover opacity-50 blur-[1px]"
              />
            )}
          </div>
          <div
            aria-hidden="true"
            className="lv-stack-layer lv-stack-layer-mid pointer-events-none absolute top-1 left-1.5 right-1.5 h-3 rounded-t-xl bg-[var(--surface)] border border-[var(--border)] opacity-85 overflow-hidden"
          >
            {artworks[2] && (
              <img
                src={artworks[2]}
                alt=""
                aria-hidden="true"
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover opacity-65 blur-[0.5px]"
              />
            )}
          </div>
        </>
      )}

      <div
        className={`lv-stack-layer lv-stack-layer-front relative overflow-hidden bg-[var(--surface-2)] border border-[var(--border)] ${className}`}
      >
        {artworks.length >= 4 ? (
          <div className="grid grid-cols-2 grid-rows-2 w-full h-full gap-[1.5px] bg-[var(--border)]">
            {artworks.slice(0, 4).map((src, idx) => (
              <SafeImage
                key={`${src}-${idx}`}
                src={src}
                alt={`${alt} cover ${idx + 1}`}
                fallbackSrc={DEFAULT_ARTWORK_SVG}
                referrerPolicy="no-referrer"
                containerClassName="w-full h-full"
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
            ))}
          </div>
        ) : artworks.length === 3 ? (
          <div className="grid grid-cols-2 grid-rows-2 w-full h-full gap-[1.5px] bg-[var(--border)]">
            <SafeImage
              src={artworks[0]}
              alt={`${alt} lead cover`}
              fallbackSrc={DEFAULT_ARTWORK_SVG}
              referrerPolicy="no-referrer"
              containerClassName="row-span-2 w-full h-full"
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
            />
            <SafeImage
              src={artworks[1]}
              alt={`${alt} cover 2`}
              fallbackSrc={DEFAULT_ARTWORK_SVG}
              referrerPolicy="no-referrer"
              containerClassName="w-full h-full"
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
            />
            <SafeImage
              src={artworks[2]}
              alt={`${alt} cover 3`}
              fallbackSrc={DEFAULT_ARTWORK_SVG}
              referrerPolicy="no-referrer"
              containerClassName="w-full h-full"
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
            />
          </div>
        ) : artworks.length === 2 ? (
          <div className="grid grid-cols-2 w-full h-full gap-[1.5px] bg-[var(--border)]">
            <SafeImage
              src={artworks[0]}
              alt={`${alt} cover 1`}
              fallbackSrc={DEFAULT_ARTWORK_SVG}
              referrerPolicy="no-referrer"
              containerClassName="w-full h-full"
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
            />
            <SafeImage
              src={artworks[1]}
              alt={`${alt} cover 2`}
              fallbackSrc={DEFAULT_ARTWORK_SVG}
              referrerPolicy="no-referrer"
              containerClassName="w-full h-full"
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
            />
          </div>
        ) : (
          <SafeImage
            src={artworks[0] || fallbackCover || DEFAULT_ARTWORK_SVG}
            alt={alt}
            fallbackSrc={DEFAULT_ARTWORK_SVG}
            referrerPolicy="no-referrer"
            containerClassName="w-full h-full"
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          />
        )}

        {children}
      </div>
    </div>
  );
};

export const ContributingArtworkStrip: React.FC<{
  tracks: Track[];
  max?: number;
}> = ({ tracks, max = 4 }) => {
  const chips = useMemo(() => {
    const out: { id: string; cover: string; title: string }[] = [];
    const seen = new Set<string>();
    for (const tr of tracks) {
      const cover = tr.coverArt || DEFAULT_ARTWORK_SVG;
      if (!seen.has(cover) || out.length < tracks.length) {
        seen.add(cover);
        out.push({ id: tr.id, cover, title: tr.title });
        if (out.length >= max) break;
      }
    }
    return out;
  }, [tracks, max]);

  if (chips.length === 0) return null;

  return (
    <div className="lv-avatar-group flex items-center -space-x-2" aria-hidden="true">
      {chips.map((item) => (
        <SafeImage
          key={item.id}
          src={item.cover}
          alt={item.title}
          fallbackSrc={DEFAULT_ARTWORK_SVG}
          referrerPolicy="no-referrer"
          containerClassName="lv-avatar-item w-5 h-5 rounded-full border-2 border-[var(--surface)] shadow-sm shrink-0"
          className="w-full h-full object-cover"
        />
      ))}
    </div>
  );
};

export const ClimbingArtworkStack: React.FC<{
  tracks: Track[];
  alt: string;
  isPlaying?: boolean;
  selectedIndex?: number;
  onSelectIndex?: (nextIndex: number) => void;
  onPlaySelected?: (track: Track, index: number) => void;
}> = ({
  tracks,
  alt,
  isPlaying = false,
  selectedIndex = 0,
  onSelectIndex,
  onPlaySelected,
}) => {
  const [dragX, setDragX] = React.useState(0);
  const [isDragging, setIsDragging] = React.useState(false);
  const pointerStateRef = React.useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const suppressNextTapRef = React.useRef(false);

  const total = tracks.length;
  const safeIndex = total > 0 ? ((selectedIndex % total) + total) % total : 0;

  const visibleCards = useMemo(() => {
    if (total === 0) return [];
    const leadTrack = tracks[safeIndex];
    const midTrack = total > 1 ? tracks[(safeIndex + 1) % total] : null;
    const backTrack = total > 2 ? tracks[(safeIndex + 2) % total] : null;
    return [
      { slot: 'lead' as const, track: leadTrack, index: safeIndex },
      ...(midTrack ? [{ slot: 'mid' as const, track: midTrack, index: (safeIndex + 1) % total }] : []),
      ...(backTrack
        ? [{ slot: 'back' as const, track: backTrack, index: (safeIndex + 2) % total }]
        : []),
    ];
  }, [tracks, total, safeIndex]);

  const lead = visibleCards[0];
  const mid = visibleCards[1];
  const topBack = visibleCards[2];

  if (!lead) return null;

  const commitIndexChange = (nextIdx: number) => {
    if (total <= 1 || !onSelectIndex) return;
    const normalized = ((nextIdx % total) + total) % total;
    onSelectIndex(normalized);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    pointerStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
    };
    setIsDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = pointerStateRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    const dx = e.clientX - state.startX;
    const dy = e.clientY - state.startY;
    if (Math.abs(dx) > 6 && Math.abs(dx) >= Math.abs(dy) * 0.7) {
      state.moved = true;
      e.stopPropagation();
      const clamped = Math.max(-72, Math.min(72, dx));
      setDragX(clamped);
    }
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>, isCancel = false) => {
    const state = pointerStateRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    pointerStateRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {}

    const dx = e.clientX - state.startX;
    setIsDragging(false);
    setDragX(0);

    if (!isCancel && state.moved && Math.abs(dx) >= 24 && total > 1) {
      e.stopPropagation();
      suppressNextTapRef.current = true;
      window.setTimeout(() => {
        suppressNextTapRef.current = false;
      }, 240);
      if (dx < 0) {
        commitIndexChange(safeIndex + 1);
      } else {
        commitIndexChange(safeIndex - 1);
      }
    } else if (state.moved) {
      suppressNextTapRef.current = true;
      window.setTimeout(() => {
        suppressNextTapRef.current = false;
      }, 180);
    }
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="relative w-[108px] h-[104px] sm:w-[116px] sm:h-[112px] shrink-0 select-none touch-pan-y"
    >
      {/* Third song climbing highest in back (tappable) */}
      {topBack && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            commitIndexChange(topBack.index);
          }}
          aria-label={`Choose ${topBack.track.title}`}
          title={topBack.track.title}
          className={`absolute -top-2.5 right-[-4px] w-[74px] h-[74px] sm:w-[82px] sm:h-[82px] rounded-2xl overflow-hidden border border-[var(--border-strong)] bg-[var(--surface-2)] shadow-md transition-transform duration-300 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
            isPlaying
              ? 'translate-x-1 -translate-y-1 rotate-[6deg]'
              : 'rotate-[5deg] hover:translate-x-1.5 hover:-translate-y-1.5'
          }`}
        >
          <SafeImage
            src={topBack.track.coverArt || DEFAULT_ARTWORK_SVG}
            alt={topBack.track.title}
            fallbackSrc={DEFAULT_ARTWORK_SVG}
            referrerPolicy="no-referrer"
            containerClassName="w-full h-full"
            className="w-full h-full object-cover opacity-85"
          />
          <div className="pointer-events-none absolute inset-0 bg-black/20" />
        </button>
      )}

      {/* Second song climbing right behind lead (tappable) */}
      {mid && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            commitIndexChange(mid.index);
          }}
          aria-label={`Choose ${mid.track.title}`}
          title={mid.track.title}
          className={`absolute -top-1 right-[4px] w-[80px] h-[80px] sm:w-[88px] sm:h-[88px] rounded-2xl overflow-hidden border border-[var(--border-strong)] bg-[var(--surface-2)] shadow-lg transition-transform duration-300 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
            isPlaying
              ? 'translate-x-0.5 -translate-y-0.5 rotate-[3deg]'
              : 'rotate-[2.5deg] hover:translate-x-1 hover:-translate-y-1'
          }`}
        >
          <SafeImage
            src={mid.track.coverArt || DEFAULT_ARTWORK_SVG}
            alt={mid.track.title}
            fallbackSrc={DEFAULT_ARTWORK_SVG}
            referrerPolicy="no-referrer"
            containerClassName="w-full h-full"
            className="w-full h-full object-cover opacity-95"
          />
          <div className="pointer-events-none absolute inset-0 bg-black/10" />
        </button>
      )}

      {/* Lead draggable song card in foreground */}
      <div
        role="button"
        tabIndex={0}
        aria-label={`Play selected song ${lead.track.title} by ${lead.track.artistName}. Swipe left or right to switch songs.`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => handlePointerUpOrCancel(e, false)}
        onPointerCancel={(e) => handlePointerUpOrCancel(e, true)}
        onClick={(e) => {
          e.stopPropagation();
          if (suppressNextTapRef.current) return;
          onPlaySelected?.(lead.track, lead.index);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            e.stopPropagation();
            commitIndexChange(safeIndex + 1);
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            e.stopPropagation();
            commitIndexChange(safeIndex - 1);
          } else if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            onPlaySelected?.(lead.track, lead.index);
          }
        }}
        style={{
          transform: isDragging
            ? `translate3d(${dragX}px, ${-Math.abs(dragX) * 0.08}px, 0) rotate(${dragX * 0.14}deg)`
            : undefined,
        }}
        className={`relative z-10 mt-2.5 w-[86px] h-[86px] sm:w-[94px] sm:h-[94px] rounded-2xl overflow-hidden border-2 border-[var(--surface)] bg-[var(--surface-2)] shadow-[0_12px_26px_rgba(0,0,0,0.34)] cursor-grab active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
          isDragging
            ? 'transition-none'
            : `transition-transform duration-300 ${
                isPlaying
                  ? 'scale-[1.03] -translate-y-0.5'
                  : 'group-hover:scale-[1.03] group-hover:-translate-y-0.5'
              }`
        }`}
      >
        <SafeImage
          src={lead.track.coverArt || DEFAULT_ARTWORK_SVG}
          alt={lead.track.title || alt}
          fallbackSrc={DEFAULT_ARTWORK_SVG}
          referrerPolicy="no-referrer"
          containerClassName="w-full h-full pointer-events-none"
          className="w-full h-full object-cover pointer-events-none"
        />
      </div>
    </div>
  );
};
