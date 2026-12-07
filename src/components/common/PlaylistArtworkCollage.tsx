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
