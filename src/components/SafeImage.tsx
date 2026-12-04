import React, { useEffect, useRef, useState } from 'react';
import { Disc3 } from 'lucide-react';
import {
  DEFAULT_ARTWORK_SVG,
  DEFAULT_AVATAR_SVG,
  DEFAULT_BANNER_SVG,
  LOWERVIBE_ICON_ARTWORK,
} from '../utils/artworkFallback';
import { resolveMediaAssetFallbackUrl } from '../utils/mediaRecovery';

interface SafeImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  fallbackSrc?: string;
  containerClassName?: string;
  showMissingSkeleton?: boolean;
}

const isPlaceholderSource = (url: string | undefined, fallbackSrc: string): boolean => {
  if (!url) return true;
  return (
    url === LOWERVIBE_ICON_ARTWORK ||
    url === DEFAULT_ARTWORK_SVG ||
    url === DEFAULT_AVATAR_SVG ||
    url === DEFAULT_BANNER_SVG ||
    url === fallbackSrc
  );
};

export const SafeImage: React.FC<SafeImageProps> = ({
  src,
  alt = 'Image',
  className = '',
  containerClassName = '',
  fallbackSrc = LOWERVIBE_ICON_ARTWORK,
  showMissingSkeleton = true,
  ...props
}) => {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const resolvedInitial = src || fallbackSrc;
  const [imgSrc, setImgSrc] = useState(resolvedInitial);
  const [hasError, setHasError] = useState(false);
  const [triedMediaRecovery, setTriedMediaRecovery] = useState(false);
  const [isLoading, setIsLoading] = useState(
    Boolean(src && !isPlaceholderSource(src, fallbackSrc))
  );

  useEffect(() => {
    const nextSrc = src || fallbackSrc;
    setImgSrc(nextSrc);
    setHasError(false);
    setTriedMediaRecovery(false);

    if (!src || isPlaceholderSource(src, fallbackSrc)) {
      setIsLoading(false);
      return;
    }

    // Immediate cached check so already-decoded artwork doesn't flash skeleton
    const node = imgRef.current;
    if (node && node.complete && node.naturalWidth > 0 && node.getAttribute('src') === nextSrc) {
      setIsLoading(false);
    } else {
      setIsLoading(true);
    }
  }, [src, fallbackSrc]);

  const handleError = async () => {
    if (!triedMediaRecovery && typeof imgSrc === 'string' && imgSrc.startsWith('/api/media/')) {
      setTriedMediaRecovery(true);
      const recovered = await resolveMediaAssetFallbackUrl(imgSrc);
      if (recovered) {
        setImgSrc(recovered);
        return;
      }
    }
    if (!hasError) {
      setHasError(true);
      setImgSrc(fallbackSrc);
      setIsLoading(false);
    }
  };

  const handleLoad = () => {
    setIsLoading(false);
  };

  const isMissingArtwork =
    showMissingSkeleton &&
    (hasError || !src || isPlaceholderSource(imgSrc, fallbackSrc));
  const showSkeletonOverlay = isLoading || isMissingArtwork;

  return (
    <div className={`relative overflow-hidden bg-[var(--surface-2)] ${containerClassName}`}>
      {showSkeletonOverlay && (
        <div
          aria-hidden="true"
          className="absolute inset-0 z-10 lv-artwork-skeleton flex items-center justify-center pointer-events-none"
        >
          <div className="w-8 h-8 max-w-[52%] max-h-[52%] rounded-full bg-[var(--surface)]/75 border border-[var(--border)] flex items-center justify-center shadow-sm">
            <Disc3
              className={`w-4 h-4 text-[var(--text-muted)] ${
                isLoading ? 'animate-spin [animation-duration:2.8s]' : 'opacity-70'
              }`}
            />
          </div>
        </div>
      )}
      <img
        ref={imgRef}
        {...props}
        src={imgSrc}
        alt={alt}
        onError={() => {
          void handleError();
        }}
        onLoad={handleLoad}
        className={`${className} ${
          showSkeletonOverlay ? 'opacity-0 scale-[1.01]' : 'opacity-100 scale-100'
        } transition-[opacity,transform] duration-300 ease-out`}
      />
    </div>
  );
};
