import React from 'react';

interface AnimatedReminderIconProps {
  variant?: 'player' | 'bell' | 'wave';
  active?: boolean;
  isPlaying?: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'w-5 h-5',
  md: 'w-9 h-9',
  lg: 'w-11 h-11',
};

/**
 * Custom animated icon for LOWERVIBE Reminder Player, Notifications drawer, and Flow cards.
 * Uses GPU-composited transform/opacity keyframes and respects reduced-motion preferences.
 */
export const AnimatedReminderIcon: React.FC<AnimatedReminderIconProps> = ({
  variant = 'player',
  active = true,
  isPlaying = false,
  size = 'md',
  className = '',
}) => {
  const uid = React.useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const boxSize = SIZE_CLASSES[size];

  if (variant === 'bell') {
    return (
      <span
        className={`relative inline-flex items-center justify-center ${boxSize} ${className}`}
        aria-hidden="true"
      >
        {active && (
          <span className="lv-rem-halo absolute inset-[-4px] rounded-full border border-[var(--accent)]/60 pointer-events-none" />
        )}
        <svg viewBox="0 0 28 28" className="w-full h-full overflow-visible">
          <defs>
            <linearGradient id={`lv-rem-grad-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="var(--accent)" />
              <stop offset="100%" stopColor="var(--violet)" />
            </linearGradient>
          </defs>
          <g className={active ? 'lv-rem-bell-sway' : ''} style={{ transformOrigin: '14px 5px' }}>
            <path
              d="M14 4.2a1.3 1.3 0 0 1 1.3 1.3v.65a5.5 5.5 0 0 1 4.2 5.35v3.85l1.35 1.8a.9.9 0 0 1-.72 1.45H7.87a.9.9 0 0 1-.72-1.45l1.35-1.8V11.5a5.5 5.5 0 0 1 4.2-5.35V5.5A1.3 1.3 0 0 1 14 4.2Z"
              fill="none"
              stroke={active ? `url(#lv-rem-grad-${uid})` : 'currentColor'}
              strokeWidth="1.85"
              strokeLinejoin="round"
            />
            <path
              d="M11.6 19.8a2.5 2.5 0 0 0 4.8 0"
              fill="none"
              stroke={active ? 'var(--accent)' : 'currentColor'}
              strokeWidth="1.85"
              strokeLinecap="round"
            />
          </g>
          {/* Animated soundwave arcs around the reminder bell */}
          <path
            d="M4.6 9.8a8.6 8.6 0 0 0 0 6.4"
            fill="none"
            stroke="var(--accent)"
            strokeWidth="1.5"
            strokeLinecap="round"
            className={active ? 'lv-rem-wave-arc' : 'opacity-45'}
          />
          <path
            d="M23.4 9.8a8.6 8.6 0 0 1 0 6.4"
            fill="none"
            stroke="var(--violet)"
            strokeWidth="1.5"
            strokeLinecap="round"
            className={active ? 'lv-rem-wave-arc' : 'opacity-45'}
          />
        </svg>
      </span>
    );
  }

  if (variant === 'wave') {
    return (
      <span
        className={`relative inline-flex items-center justify-center ${boxSize} ${className}`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="w-full h-full">
          <rect
            x="2.5"
            y="8"
            width="2.6"
            height="8"
            rx="1.3"
            fill="var(--violet)"
            className={isPlaying || active ? 'lv-rem-bar-1' : ''}
          />
          <rect
            x="7.2"
            y="4.5"
            width="2.6"
            height="15"
            rx="1.3"
            fill="var(--accent)"
            className={isPlaying || active ? 'lv-rem-bar-2' : ''}
          />
          <rect
            x="11.9"
            y="3"
            width="2.6"
            height="18"
            rx="1.3"
            fill="var(--accent)"
            className={isPlaying || active ? 'lv-rem-bar-3' : ''}
          />
          <rect
            x="16.6"
            y="6"
            width="2.6"
            height="12"
            rx="1.3"
            fill="var(--violet)"
            className={isPlaying || active ? 'lv-rem-bar-2' : ''}
          />
        </svg>
      </span>
    );
  }

  // 'player' variant: full luminous badge with orbital halo + play triangle + animated reminder pulse bars
  return (
    <span
      className={`relative inline-flex items-center justify-center rounded-2xl shrink-0 ${boxSize} ${className}`}
      aria-hidden="true"
    >
      <span
        className={`absolute inset-0 rounded-2xl border border-[var(--accent)]/40 bg-gradient-to-br from-[var(--accent)]/20 via-[var(--surface-2)] to-[var(--violet)]/20 ${
          active || isPlaying ? 'lv-rem-badge-glow' : ''
        }`}
      />
      {active && (
        <span className="lv-rem-halo absolute -inset-1 rounded-[18px] border border-[var(--accent)]/45 pointer-events-none" />
      )}
      <svg viewBox="0 0 40 40" className="relative w-[78%] h-[78%] overflow-visible">
        <defs>
          <linearGradient id={`lv-rem-p-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#C6FF3D" />
            <stop offset="100%" stopColor="#8B6EFF" />
          </linearGradient>
        </defs>

        {/* Orbital sonic ring */}
        <circle
          cx="20"
          cy="20"
          r="16.5"
          fill="none"
          stroke={`url(#lv-rem-p-${uid})`}
          strokeWidth="1.8"
          strokeDasharray="24 8 6 8"
          className={active || isPlaying ? 'lv-rem-orbit' : 'opacity-70'}
          style={{ transformOrigin: '20px 20px' }}
        />

        {/* Animated equalizer bars flanking a crisp reminder play core */}
        <rect
          x="8.5"
          y="15"
          width="2.6"
          height="10"
          rx="1.3"
          fill="#8B6EFF"
          className={active || isPlaying ? 'lv-rem-bar-1' : ''}
        />
        <rect
          x="12.5"
          y="11.5"
          width="2.6"
          height="17"
          rx="1.3"
          fill="#C6FF3D"
          className={active || isPlaying ? 'lv-rem-bar-2' : ''}
        />
        <path
          d="M18 13.6c0-.8.88-1.28 1.56-.86l8.6 5.4c.64.4.64 1.32 0 1.72l-8.6 5.4c-.68.42-1.56-.06-1.56-.86V13.6Z"
          fill="#C6FF3D"
          className={active || isPlaying ? 'lv-rem-play-pulse' : ''}
          style={{ transformOrigin: '22px 20px' }}
        />
        {/* Live notification spark dot */}
        <circle
          cx="32"
          cy="8"
          r="3.2"
          fill="#C6FF3D"
          className={active ? 'lv-rem-spark' : 'opacity-75'}
        />
      </svg>
    </span>
  );
};
