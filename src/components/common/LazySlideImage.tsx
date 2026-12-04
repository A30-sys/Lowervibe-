import React, { useEffect, useRef, useState } from 'react';
import { Disc3 } from 'lucide-react';
import { DEFAULT_ARTWORK_SVG, LOWERVIBE_ICON_ARTWORK } from '../../utils/artworkFallback';
import { resolveMediaAssetFallbackUrl } from '../../utils/mediaRecovery';
import { LowervibeCornerWatermark } from '../brand/LowerVibeLogo';

interface LazySlideImageProps {
  src: string;
  alt: string;
  className?: string;
  containerClassName?: string;
  aspectRatio?: 'square' | 'video' | 'portrait' | 'auto';
  watermark?: boolean;
  watermarkPosition?: 'bottom-right' | 'bottom-left';
  watermarkCompact?: boolean;
}

const isMissingArtSrc = (url: string | undefined): boolean =>
  !url || url === LOWERVIBE_ICON_ARTWORK || url === DEFAULT_ARTWORK_SVG;

export const LazySlideImage: React.FC<LazySlideImageProps> = ({
  src,
  alt,
  className = '',
  containerClassName = '',
  aspectRatio = 'square',
  watermark = false,
  watermarkPosition = 'bottom-right',
  watermarkCompact = true,
}) => {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [resolvedSrc, setResolvedSrc] = useState(src || LOWERVIBE_ICON_ARTWORK);
  const [isLoaded, setIsLoaded] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [triedMediaRecovery, setTriedMediaRecovery] = useState(false);

  useEffect(() => {
    const nextSrc = src || LOWERVIBE_ICON_ARTWORK;
    setResolvedSrc(nextSrc);
    setHasError(false);
    setTriedMediaRecovery(false);

    if (isMissingArtSrc(src)) {
      setIsLoaded(false);
      return;
    }

    const node = imgRef.current;
    if (node && node.complete && node.naturalWidth > 0 && node.getAttribute('src') === nextSrc) {
      setIsLoaded(true);
    } else {
      setIsLoaded(false);
    }
  }, [src]);

  const aspectClass =
    aspectRatio === 'square'
      ? 'aspect-square'
      : aspectRatio === 'video'
      ? 'aspect-video'
      : aspectRatio === 'portrait'
      ? 'aspect-[3/4]'
      : '';

  const isFallback = hasError || isMissingArtSrc(resolvedSrc);
  const showSkeleton = !isLoaded || isFallback;

  const showWatermarkOverlay =
    watermark &&
    isLoaded &&
    !isFallback &&
    Boolean(resolvedSrc) &&
    !resolvedSrc.startsWith('data:image/svg+xml');

  const handleImageError = async () => {
    if (!triedMediaRecovery && resolvedSrc.startsWith('/api/media/')) {
      setTriedMediaRecovery(true);
      const recovered = await resolveMediaAssetFallbackUrl(resolvedSrc);
      if (recovered) {
        setResolvedSrc(recovered);
        return;
      }
    }
    setHasError(true);
    if (resolvedSrc !== LOWERVIBE_ICON_ARTWORK) {
      setResolvedSrc(LOWERVIBE_ICON_ARTWORK);
    } else {
      setIsLoaded(true);
    }
  };

  return (
    <div
      className={`relative overflow-hidden bg-[var(--surface-2)] ${aspectClass} ${containerClassName}`}
    >
      {showSkeleton && (
        <div
          aria-hidden="true"
          className="absolute inset-0 z-10 lv-artwork-skeleton flex items-center justify-center pointer-events-none"
        >
          <div className="w-10 h-10 max-w-[46%] max-h-[46%] rounded-full bg-[var(--surface)]/80 border border-[var(--border)] flex items-center justify-center shadow-sm">
            <Disc3
              className={`w-5 h-5 text-[var(--text-muted)] ${
                !isFallback ? 'animate-spin [animation-duration:2.8s]' : 'opacity-70'
              }`}
            />
          </div>
        </div>
      )}
      <img
        ref={imgRef}
        src={resolvedSrc}
        alt={alt}
        loading="lazy"
        referrerPolicy="no-referrer"
        onLoad={() => setIsLoaded(true)}
        onError={() => {
          void handleImageError();
        }}
        className={`w-full h-full object-cover transform-gpu transition-[opacity,transform] duration-300 ease-out ${
          showSkeleton ? 'opacity-0 scale-[1.02]' : 'opacity-100 scale-100'
        } ${className}`}
      />
      {showWatermarkOverlay && (
        <LowervibeCornerWatermark position={watermarkPosition} compact={watermarkCompact} />
      )}
    </div>
  );
};
