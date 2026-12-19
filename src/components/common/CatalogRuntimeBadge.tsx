import React from 'react';
import { formatTotalDuration } from '../../utils/formatters';

interface CatalogRuntimeBadgeProps {
  totalSeconds: number;
  variant?: 'inline' | 'card' | 'artist';
  label?: string;
  className?: string;
}

/**
 * Sleek musical-time emblem representing catalog duration instead of raw song counts.
 * Uses a custom minimal waveform + dial symbol with tabular numerals for strong visual identity.
 */
export const CatalogRuntimeBadge: React.FC<CatalogRuntimeBadgeProps> = ({
  totalSeconds,
  variant = 'inline',
  label,
  className = '',
}) => {
  const formatted = formatTotalDuration(totalSeconds, variant !== 'card');

  const waveDialSymbol = (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={variant === 'card' ? 'w-5 h-5 shrink-0' : 'w-4 h-4 shrink-0'}
    >
      <circle cx="12" cy="12" r="9.25" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.5" />
      <rect x="7" y="10.2" width="2" height="3.6" rx="1" fill="currentColor" fillOpacity="0.72" />
      <rect x="10.9" y="7" width="2.2" height="10" rx="1.1" fill="currentColor" />
      <rect x="15" y="9.2" width="2" height="5.6" rx="1" fill="currentColor" fillOpacity="0.86" />
    </svg>
  );

  if (variant === 'card') {
    return (
      <div className={`flex items-center gap-2.5 ${className}`}>
        <span className="w-10 h-10 rounded-xl bg-[var(--accent)]/12 border border-[var(--accent)]/30 text-[var(--accent-text)] flex items-center justify-center shrink-0">
          {waveDialSymbol}
        </span>
        <div className="min-w-0">
          <div className="text-xl sm:text-2xl font-extrabold font-heading text-[var(--text)] tabular-nums leading-tight truncate">
            {formatted}
          </div>
          {label && (
            <div className="text-[11px] font-medium text-[var(--text-muted)] truncate">
              {label}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (variant === 'artist') {
    return (
      <span
        className={`inline-flex items-center gap-1.5 text-[var(--accent-text)] font-semibold tabular-nums whitespace-nowrap ${className}`}
        title={label || 'Total music runtime'}
      >
        {waveDialSymbol}
        <span className="font-mono text-xs sm:text-[13px] tracking-tight text-[var(--text)]">
          {formatted}
        </span>
        {label && (
          <span className="text-xs font-medium text-[var(--text-muted)]">
            {label}
          </span>
        )}
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1 text-[var(--text-muted)] tabular-nums whitespace-nowrap ${className}`}
      title={label || 'Listening time'}
    >
      <span className="text-[var(--accent-text)] inline-flex items-center">{waveDialSymbol}</span>
      <span className="font-mono font-semibold text-[var(--text)]">{formatted}</span>
      {label && <span className="text-[var(--text-muted)]">{label}</span>}
    </span>
  );
};
