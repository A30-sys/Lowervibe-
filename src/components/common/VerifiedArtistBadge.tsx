import React from 'react';
import { useLanguage } from '../../context/LanguageContext';

interface VerifiedArtistBadgeProps {
  variant?: 'chip' | 'icon';
  size?: 'xs' | 'sm' | 'md';
  animated?: boolean;
  label?: string;
  className?: string;
}

/**
 * Sleek obsidian black Verified badge with crisp checkmark seal and
 * occasional metallic sheen animation when visiting an artist profile.
 */
export const VerifiedArtistBadge: React.FC<VerifiedArtistBadgeProps> = ({
  variant = 'chip',
  size = 'md',
  animated = false,
  label,
  className = '',
}) => {
  const { language } = useLanguage();
  const isNy = language === 'ny';
  const resolvedLabel = label || (isNy ? 'Wotsimikizika' : 'Verified');

  if (variant === 'icon') {
    const iconBox =
      size === 'xs'
        ? 'w-4 h-4'
        : size === 'sm'
        ? 'w-[18px] h-[18px]'
        : 'w-5 h-5';
    const checkSize =
      size === 'xs'
        ? 'w-2.5 h-2.5'
        : size === 'sm'
        ? 'w-2.5 h-2.5'
        : 'w-3 h-3';

    return (
      <span
        className={`relative inline-flex items-center justify-center rounded-full bg-[#090A09] text-white border border-white/25 shadow-[0_3px_10px_rgba(0,0,0,0.38)] ring-1 ring-black/15 overflow-hidden shrink-0 ${iconBox} ${
          animated ? 'lv-verified-badge-pop' : ''
        } ${className}`}
        title={resolvedLabel}
        aria-label={resolvedLabel}
      >
        {animated && (
          <span
            aria-hidden="true"
            className="lv-verified-sheen pointer-events-none absolute inset-0"
          />
        )}
        <svg
          viewBox="0 0 16 16"
          fill="none"
          aria-hidden="true"
          className={`relative z-10 ${checkSize}`}
        >
          <path
            d="M3.5 8.3L6.6 11.4L12.7 4.9"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    );
  }

  const chipSizing =
    size === 'xs'
      ? 'px-2 py-0.5 text-[10px] gap-1'
      : size === 'sm'
      ? 'px-2.5 py-1 text-[11px] gap-1.5'
      : 'px-3 py-1 text-[11.5px] gap-1.5';

  const sealSizing =
    size === 'xs'
      ? 'w-3.5 h-3.5'
      : size === 'sm'
      ? 'w-4 h-4'
      : 'w-[18px] h-[18px]';

  return (
    <span
      className={`relative inline-flex items-center rounded-full bg-[#090A09] text-white border border-white/20 ring-1 ring-black/15 shadow-[0_6px_18px_rgba(0,0,0,0.34)] font-bold tracking-[0.04em] overflow-hidden shrink-0 select-none ${chipSizing} ${
        animated ? 'lv-verified-badge-pop' : ''
      } ${className}`}
      title={resolvedLabel}
      aria-label={resolvedLabel}
    >
      {animated && (
        <span
          aria-hidden="true"
          className="lv-verified-sheen pointer-events-none absolute inset-0"
        />
      )}
      <span
        className={`relative z-10 inline-flex items-center justify-center rounded-full bg-white text-[#090A09] shrink-0 ${sealSizing}`}
      >
        <svg
          viewBox="0 0 16 16"
          fill="none"
          aria-hidden="true"
          className="w-2.5 h-2.5"
        >
          <path
            d="M3.5 8.3L6.6 11.4L12.7 4.9"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <span className="relative z-10 leading-none">{resolvedLabel}</span>
    </span>
  );
};
