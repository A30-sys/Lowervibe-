import React, { useEffect, useRef, useState } from 'react';
import { Disc3 } from 'lucide-react';
import {
  DEFAULT_ARTWORK_SVG,
  DEFAULT_AVATAR_SVG,
  DEFAULT_BANNER_SVG,
  LOWERVIBE_ICON_ARTWORK,
  normalizeAppAssetUrl,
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

const appendRetryHint = (url: string, attempt: number): string => {
  if (!url || url.startsWith('data:') || url.startsWith('blob:')) return url;
  try {
    const parsed = new URL(url, typeof window !== 'undefined' ? window.location.origin : 'https://lowervibe.app');
    parsed.searchParams.set('lv_r', String(attempt));
    return url.startsWith('/') ? `${parsed.pathname}${parsed.search}${parsed.hash}` : parsed.toString();
  } catch {
    const sep = url.includes('?') ? '&' : '?';
    return `${url}${sep}lv_r=${attempt}`;
  }
};

export const SafeImage: React.FC<SafeImageProps> = ({
  src: rawSrc,
  alt = 'Image',
  className = '',
  containerClassName = '',
  fallbackSrc: rawFallbackSrc = LOWERVIBE_ICON_ARTWORK,
  showMissingSkeleton = true,
  decoding = 'async',
  loading = 'lazy',
  ...props
}) => {
  const src = normalizeAppAssetUrl(rawSrc) || undefined;
  const fallbackSrc = normalizeAppAssetUrl(rawFallbackSrc) || LOWERVIBE_ICON_ARTWORK;
  const imgRef = useRef<HTMLImageElement | null>(null);
  const resolvedInitial = src || fallbackSrc;
  const [imgSrc, setImgSrc] = useState(resolvedInitial);
  const [hasError, setHasError] = useState(false);
  const [triedMediaRecovery, setTriedMediaRecovery] = useState(false);
  const [retryAttempt, setRetryAttempt] = useState(0);
  const [isLoading, setIsLoading] = useState(
    Boolean(src && !isPlaceholderSource(src, fallbackSrc))
  );

  useEffect(() => {
    const nextSrc = src || fallbackSrc;
    setImgSrc(nextSrc);
    setHasError(false);
    setTriedMediaRecovery(false);
    setRetryAttempt(0);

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

  // Weak-network stall guard: keep skeleton alive and trigger one quiet recovery retry on slow connections
  useEffect(() => {
    if (!isLoading || !src || isPlaceholderSource(src, fallbackSrc)) return;
    const stallMs = retryAttempt === 0 ? 8500 : 9500;
    const timer = window.setTimeout(async () => {
      if (typeof imgSrc === 'string' && imgSrc.startsWith('/api/media/') && !triedMediaRecovery) {
        setTriedMediaRecovery(true);
        const recovered = await resolveMediaAssetFallbackUrl(imgSrc);
        if (recovered) {
          setImgSrc(recovered);
          return;
        }
      }

      if (retryAttempt < 1 && !src.startsWith('data:') && !src.startsWith('blob:')) {
        const nextAttempt = retryAttempt + 1;
        setRetryAttempt(nextAttempt);
        setImgSrc(appendRetryHint(src, nextAttempt));
        return;
      }

      // Settle on clean skeleton state rather than spinning indefinitely
      setHasError(true);
      setImgSrc(fallbackSrc);
      setIsLoading(false);
    }, stallMs);

    return () => window.clearTimeout(timer);
  }, [isLoading, src, imgSrc, fallbackSrc, retryAttempt, triedMediaRecovery]);

  // Automatically recover failed artwork once device regains connectivity
  useEffect(() => {
    if (!hasError || !src || isPlaceholderSource(src, fallbackSrc)) return;
    if (src.startsWith('data:') || src.startsWith('blob:')) return;

    const handleOnline = () => {
      const nextAttempt = retryAttempt + 1;
      setHasError(false);
      setTriedMediaRecovery(false);
      setRetryAttempt(nextAttempt);
      setIsLoading(true);
      setImgSrc(appendRetryHint(src, nextAttempt));
    };

    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [hasError, src, fallbackSrc, retryAttempt]);

  const handleError = async () => {
    if (!triedMediaRecovery && typeof imgSrc === 'string' && imgSrc.startsWith('/api/media/')) {
      setTriedMediaRecovery(true);
      const recovered = await resolveMediaAssetFallbackUrl(imgSrc);
      if (recovered) {
        setImgSrc(recovered);
        return;
      }
    }

    if (
      retryAttempt < 1 &&
      src &&
      !isPlaceholderSource(src, fallbackSrc) &&
      !src.startsWith('data:') &&
      !src.startsWith('blob:') &&
      (typeof navigator === 'undefined' || navigator.onLine)
    ) {
      const nextAttempt = retryAttempt + 1;
      setRetryAttempt(nextAttempt);
      setImgSrc(appendRetryHint(src, nextAttempt));
      return;
    }

    if (!hasError) {
      setHasError(true);
      setImgSrc(fallbackSrc);
      setIsLoading(false);
    }
  };

  const handleLoad = () => {
    setIsLoading(false);
    setHasError(false);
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
          <div className="w-8 h-8 max-w-[52%] max-h-[52%] rounded-full bg-[var(--surface)]/80 border border-[var(--border)] flex items-center justify-center shadow-sm">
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
        decoding={decoding}
        loading={loading}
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
