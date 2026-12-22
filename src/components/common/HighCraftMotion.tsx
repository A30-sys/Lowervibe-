import { ArrowRight, Plus } from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';

function isMotionDisabled(): boolean {
  if (typeof window === 'undefined') return true;
  const root = document.documentElement;
  if (root.classList.contains('reduced-motion') || root.classList.contains('battery-saver')) {
    return true;
  }
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

/* 1. 3D Tilt */
interface TiltCardProps extends React.HTMLAttributes<HTMLDivElement> {
  maxTilt?: number;
  children: React.ReactNode;
}

export const TiltCard: React.FC<TiltCardProps> = ({
  maxTilt = 6,
  className = '',
  children,
  onPointerMove,
  onPointerLeave,
  ...rest
}) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const [tilting, setTilting] = useState(false);

  const handleMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      onPointerMove?.(e);
      if (e.pointerType === 'touch' || isMotionDisabled()) return;
      const el = ref.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const px = (e.clientX - rect.left) / rect.width - 0.5;
      const py = (e.clientY - rect.top) / rect.height - 0.5;
      const rx = (-py * maxTilt * 2).toFixed(2);
      const ry = (px * maxTilt * 2).toFixed(2);
      setTilting(true);
      el.style.transform = `perspective(900px) rotateX(${rx}deg) rotateY(${ry}deg) scale3d(1.015, 1.015, 1)`;
    },
    [maxTilt, onPointerMove]
  );

  const handleLeave = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      onPointerLeave?.(e);
      const el = ref.current;
      setTilting(false);
      if (el) {
        el.style.transform = '';
      }
    },
    [onPointerLeave]
  );

  return (
    <div
      ref={ref}
      data-tilting={tilting ? 'true' : 'false'}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      className={`lv-tilt-3d ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
};

/* 2. Number Pop-In */
export const PopNumber: React.FC<{
  value: number | string;
  className?: string;
}> = ({ value, className = '' }) => (
  <span key={String(value)} className={`lv-num-pop ${className}`}>
    {value}
  </span>
);

/* 3. Text State Swaps */
export const StateSwapText: React.FC<{
  text: string;
  className?: string;
}> = ({ text, className = '' }) => (
  <span key={text} className={`lv-text-swap ${className}`}>
    {text}
  </span>
);

/* 4. Confetti Burst (zero-dependency micro particle celebration) */
const CONFETTI_COLORS = ['#c6ff3d', '#a855f7', '#ffffff', '#f43f5e', '#38bdf8'];

export function triggerConfettiBurst(
  origin?: HTMLElement | { x: number; y: number } | null,
  count = 16
): void {
  if (typeof document === 'undefined' || isMotionDisabled()) return;

  let cx = window.innerWidth * 0.5;
  let cy = window.innerHeight * 0.4;

  if (origin && 'getBoundingClientRect' in origin) {
    const rect = origin.getBoundingClientRect();
    cx = rect.left + rect.width / 2;
    cy = rect.top + rect.height / 2;
  } else if (origin && 'x' in origin && 'y' in origin) {
    cx = origin.x;
    cy = origin.y;
  }

  const fragment = document.createDocumentFragment();
  const created: HTMLDivElement[] = [];

  for (let i = 0; i < count; i++) {
    const el = document.createElement('div');
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
    const distance = 44 + Math.random() * 58;
    const dx = Math.cos(angle) * distance;
    const dy = Math.sin(angle) * distance - 24;
    const rotation = (Math.random() > 0.5 ? 1 : -1) * (160 + Math.random() * 240);
    const size = 5 + Math.round(Math.random() * 4);

    el.className = 'lv-confetti-particle';
    el.style.left = `${cx}px`;
    el.style.top = `${cy}px`;
    el.style.width = `${size}px`;
    el.style.height = `${i % 3 === 0 ? Math.max(4, size - 2) : size}px`;
    el.style.borderRadius = i % 2 === 0 ? '9999px' : '2px';
    el.style.backgroundColor = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
    el.style.setProperty('--lv-cf-x', `${dx.toFixed(1)}px`);
    el.style.setProperty('--lv-cf-y', `${dy.toFixed(1)}px`);
    el.style.setProperty('--lv-cf-r', `${rotation.toFixed(0)}deg`);
    el.style.animationDelay = `${(i % 4) * 18}ms`;

    created.push(el);
    fragment.appendChild(el);
  }

  document.body.appendChild(fragment);
  window.setTimeout(() => {
    for (const node of created) {
      node.remove();
    }
  }, 920);
}

/* 5. Gooey Plus Reveal */
export interface GooeyActionItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
}

export const GooeyPlusButton: React.FC<{
  actions: GooeyActionItem[];
  ariaLabel?: string;
  className?: string;
}> = ({ actions, ariaLabel = 'Quick actions', className = '' }) => {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  return (
    <div
      ref={wrapperRef}
      data-open={open ? 'true' : 'false'}
      className={`lv-gooey-menu gap-2 ${className}`}
    >
      {open && (
        <div
          role="menu"
          className="lv-gooey-panel flex items-center gap-1.5 flex-wrap"
        >
          {actions.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                item.onClick();
              }}
              className="lv-gooey-item min-h-[42px] px-3 rounded-2xl bg-[var(--surface)] hover:bg-[var(--surface-2)] border border-[var(--border-strong)] text-[var(--text)] text-xs font-bold inline-flex items-center gap-1.5 shadow-lg cursor-pointer whitespace-nowrap transition active:scale-95"
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      )}
      <button
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="lv-gooey-trigger w-11 h-11 min-h-[44px] min-w-[44px] rounded-2xl bg-[var(--surface)] hover:bg-[var(--surface-2)] border border-[var(--border-strong)] text-[var(--accent-text)] flex items-center justify-center shadow-md cursor-pointer shrink-0"
      >
        <Plus className="w-5 h-5" />
      </button>
    </div>
  );
};

/* 19. Learn More Hover */
export const LearnMoreLink: React.FC<{
  children: React.ReactNode;
  onClick: () => void;
  className?: string;
}> = ({ children, onClick, className = '' }) => (
  <button
    type="button"
    onClick={onClick}
    className={`lv-learn-more cursor-pointer ${className}`}
  >
    <span>{children}</span>
    <span className="lv-learn-more-arrow" aria-hidden="true">
      <ArrowRight className="w-3.5 h-3.5" />
    </span>
  </button>
);

/* 20. Checkbox Check */
export const CraftCheckbox: React.FC<{
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: React.ReactNode;
  className?: string;
}> = ({ checked, onChange, label, className = '' }) => (
  <label
    className={`inline-flex items-center gap-2.5 text-xs text-[var(--text-muted)] cursor-pointer select-none ${className}`}
  >
    <input
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      className="sr-only peer"
    />
    <span
      data-checked={checked ? 'true' : 'false'}
      aria-hidden="true"
      className={`lv-checkbox-box w-[18px] h-[18px] rounded-[6px] border flex items-center justify-center shrink-0 peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--focus-ring)] ${
        checked
          ? 'bg-[var(--accent)] border-[var(--accent)] text-[#0A0B0A]'
          : 'bg-[var(--surface-2)] border-[var(--border-strong)] text-transparent'
      }`}
    >
      <svg
        viewBox="0 0 16 16"
        className="lv-checkbox-mark w-3 h-3"
        fill="none"
        stroke="currentColor"
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M3.2 8.4L6.5 11.6L12.8 4.8" />
      </svg>
    </span>
    <span>{label}</span>
  </label>
);
