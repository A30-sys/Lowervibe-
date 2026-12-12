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
    <div className={`relative ${hasStack ? 'pt-2' : ''}`}>
      {/* Layered stacked card depth edges showing added song artworks underneath */}
      {hasStack && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-3 right-3 h-3 rounded-t-xl bg-[var(--surface-2)] border border-[var(--border)] opacity-60 overflow-hidden"
          >
            {artworks[1] && (
              <img
                src={artworks[1]}
                alt=""
                aria-hidden="true"
                className="w-full h-full object-cover opacity-50 blur-[1px]"
              />
            )}
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1 left-1.5 right-1.5 h-3 rounded-t-xl bg-[var(--surface)] border border-[var(--border)] opacity-85 overflow-hidden"
          >
            {artworks[2] && (
              <img
                src={artworks[2]}
                alt=""
                aria-hidden="true"
                className="w-full h-full object-cover opacity-65 blur-[0.5px]"
              />
            )}
          </div>
        </>
      )}

      <div
        className={`relative overflow-hidden bg-[var(--surface-2)] border border-[var(--border)] ${className}`}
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
    <div className="flex items-center -space-x-2" aria-hidden="true">
      {chips.map((item) => (
        <SafeImage
          key={item.id}
          src={item.cover}
          alt={item.title}
          fallbackSrc={DEFAULT_ARTWORK_SVG}
          referrerPolicy="no-referrer"
          containerClassName="w-5 h-5 rounded-full border-2 border-[var(--surface)] shadow-sm shrink-0"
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
}> = ({ tracks, alt, isPlaying = false }) => {
  const covers = useMemo(() => {
    const out: { id: string; src: string; title: string }[] = [];
    const seen = new Set<string>();
    for (const tr of tracks) {
      const src = tr.coverArt || DEFAULT_ARTWORK_SVG;
      if (!seen.has(src)) {
        seen.add(src);
        out.push({ id: tr.id, src, title: tr.title });
        if (out.length >= 3) break;
      }
    }
    if (out.length === 0 && tracks[0]) {
      out.push({
        id: tracks[0].id,
        src: tracks[0].coverArt || DEFAULT_ARTWORK_SVG,
        title: tracks[0].title,
      });
    }
    return out;
  }, [tracks]);

  const lead = covers[0];
  const mid = covers[1];
  const topBack = covers[2];

  if (!lead) return null;

  return (
    <div className="relative w-24 h-24 sm:w-[104px] sm:h-[104px] shrink-0 select-none">
      {/* Third song climbing highest in back */}
      {topBack && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute -top-2.5 right-[-10px] w-[74px] h-[74px] sm:w-[82px] sm:h-[82px] rounded-2xl overflow-hidden border border-[var(--border-strong)] bg-[var(--surface-2)] shadow-md transition-transform duration-300 ${
            isPlaying
              ? 'translate-x-1 -translate-y-1 rotate-[6deg]'
              : 'rotate-[5deg] group-hover:translate-x-1 group-hover:-translate-y-1'
          }`}
        >
          <SafeImage
            src={topBack.src}
            alt=""
            fallbackSrc={DEFAULT_ARTWORK_SVG}
            referrerPolicy="no-referrer"
            containerClassName="w-full h-full"
            className="w-full h-full object-cover opacity-85"
          />
          <div className="absolute inset-0 bg-black/20" />
        </div>
      )}

      {/* Second song climbing right behind lead */}
      {mid && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute -top-1.5 right-[-5px] w-[80px] h-[80px] sm:w-[88px] sm:h-[88px] rounded-2xl overflow-hidden border border-[var(--border-strong)] bg-[var(--surface-2)] shadow-lg transition-transform duration-300 ${
            isPlaying
              ? 'translate-x-0.5 -translate-y-0.5 rotate-[3deg]'
              : 'rotate-[2.5deg] group-hover:translate-x-0.5 group-hover:-translate-y-0.5'
          }`}
        >
          <SafeImage
            src={mid.src}
            alt=""
            fallbackSrc={DEFAULT_ARTWORK_SVG}
            referrerPolicy="no-referrer"
            containerClassName="w-full h-full"
            className="w-full h-full object-cover opacity-95"
          />
          <div className="absolute inset-0 bg-black/10" />
        </div>
      )}

      {/* Lead song card in foreground */}
      <div
        className={`relative z-10 mt-1.5 w-[84px] h-[84px] sm:w-[92px] sm:h-[92px] rounded-2xl overflow-hidden border-2 border-[var(--surface)] bg-[var(--surface-2)] shadow-[0_12px_26px_rgba(0,0,0,0.34)] transition-transform duration-300 ${
          isPlaying
            ? 'scale-[1.03] -translate-y-0.5'
            : 'group-hover:scale-[1.03] group-hover:-translate-y-0.5'
        }`}
      >
        <SafeImage
          src={lead.src}
          alt={alt}
          fallbackSrc={DEFAULT_ARTWORK_SVG}
          referrerPolicy="no-referrer"
          containerClassName="w-full h-full"
          className="w-full h-full object-cover"
        />
      </div>
    </div>
  );
};
