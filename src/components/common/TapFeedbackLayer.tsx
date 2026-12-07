import React, { useEffect, useRef, useState } from 'react';
import { useBatterySaver } from '../../utils/batterySaver';

interface TapBurst {
  id: number;
  x: number;
  y: number;
}

/**
 * Lightweight GPU-composited tap ring feedback layer mounted at the viewport root.
 * Fires on interactive buttons & cards while ignoring disabled controls and reduced motion.
 */
export const TapFeedbackLayer: React.FC = () => {
  const batterySaver = useBatterySaver();
  const [bursts, setBursts] = useState<TapBurst[]>([]);
  const nextIdRef = useRef(1);

  useEffect(() => {
    if (batterySaver.active) return;
    if (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;
      if (document.documentElement.classList.contains('reduced-motion')) return;

      const interactive = target.closest(
        'button:not(:disabled):not(.lv-no-press), a[role="button"]:not(.lv-no-press), [role="button"]:not(.lv-no-press), .lv-card-interactive'
      );
      if (!interactive) return;

      const id = nextIdRef.current++;
      const burst: TapBurst = { id, x: e.clientX, y: e.clientY };

      setBursts((prev) => [...prev.slice(-2), burst]);
      window.setTimeout(() => {
        setBursts((prev) => prev.filter((item) => item.id !== id));
      }, 380);
    };

    document.addEventListener('pointerdown', handlePointerDown, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [batterySaver.active]);

  if (bursts.length === 0) return null;

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[9998] overflow-hidden">
      {bursts.map((burst) => (
        <span
          key={burst.id}
          className="lv-tap-burst"
          style={{ left: `${burst.x}px`, top: `${burst.y}px` }}
        />
      ))}
    </div>
  );
};
