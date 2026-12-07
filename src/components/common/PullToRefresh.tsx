import { Check } from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { usePlatformSync } from '../../hooks/usePlatformSync';
import { triggerHaptic } from '../../utils/haptics';

interface PullToRefreshProps {
  children: React.ReactNode;
  disabled?: boolean;
}

const PULL_THRESHOLD = 72;
const MAX_PULL_DISTANCE = 118;
const SETTLED_HOLD_PX = 68;
const REFRESH_TIMEOUT_MS = 8000;

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (
    target.closest(
      'input, textarea, select, option, button, a, label, [role="slider"], [role="dialog"], [contenteditable="true"], [data-no-pull-refresh]'
    )
  ) {
    return true;
  }

  let el: HTMLElement | null = target;
  while (el && el !== document.body) {
    const style = window.getComputedStyle(el);
    if ((style.overflowY === 'auto' || style.overflowY === 'scroll') && el.scrollTop > 2) {
      return true;
    }
    if (
      (style.overflowX === 'auto' || style.overflowX === 'scroll') &&
      el.scrollWidth > el.clientWidth + 4
    ) {
      return true;
    }
    el = el.parentElement;
  }
  return false;
}

function getWindowScrollTop(): number {
  if (typeof window === 'undefined') return 0;
  return window.scrollY || document.documentElement.scrollTop || 0;
}

function rubberBandPull(rawDeltaY: number): number {
  if (rawDeltaY <= 0) return 0;
  return Math.round(MAX_PULL_DISTANCE * (1 - Math.exp(-rawDeltaY / 210)));
}

export const PullToRefresh: React.FC<PullToRefreshProps> = ({ children, disabled = false }) => {
  const { language } = useLanguage();
  const isNy = language === 'ny';
  const { syncWholePlatform, syncStage } = usePlatformSync();

  const [pullDistance, setPullDistance] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [status, setStatus] = useState<'idle' | 'pulling' | 'ready' | 'refreshing' | 'done'>('idle');
  const [lastResultSummary, setLastResultSummary] = useState<{
    trackCount: number;
    offline: boolean;
  } | null>(null);

  const startYRef = useRef<number | null>(null);
  const startXRef = useRef<number | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const pointerModeRef = useRef<'touch' | 'mouse' | null>(null);
  const pullingRef = useRef(false);
  const thresholdTriggeredRef = useRef(false);
  const statusRef = useRef(status);
  statusRef.current = status;

  const resetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current) {
        window.clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  const triggerRefresh = useCallback(async () => {
    if (statusRef.current === 'refreshing') return;
    if (resetTimerRef.current) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }

    setIsDragging(false);
    setStatus('refreshing');
    setPullDistance(SETTLED_HOLD_PX);
    triggerHaptic('tap');

    const timeoutPromise = new Promise<null>((resolve) => {
      window.setTimeout(() => resolve(null), REFRESH_TIMEOUT_MS);
    });

    try {
      const result = await Promise.race([
        syncWholePlatform({ reason: 'pull' }),
        timeoutPromise,
      ]);
      if (result) {
        setLastResultSummary({ trackCount: result.trackCount, offline: result.offline });
        if (!result.offline) {
          triggerHaptic('confirm');
        }
      }
    } catch {
      // Keep UI responsive even if sync fails
    }

    setStatus('done');
    resetTimerRef.current = window.setTimeout(() => {
      setPullDistance(0);
      setStatus('idle');
      resetTimerRef.current = null;
    }, 820);
  }, [syncWholePlatform]);

  // Keyboard shortcut: Shift+R triggers clean platform refresh & warmup when not typing
  useEffect(() => {
    if (disabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key !== 'R' && e.key !== 'r') return;
      const active = document.activeElement as HTMLElement | null;
      if (
        active &&
        (['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName) || active.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      void triggerRefresh();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [disabled, triggerRefresh]);

  const applyDragDelta = useCallback((deltaY: number, deltaX: number) => {
    if (getWindowScrollTop() > 2) {
      startYRef.current = null;
      pointerIdRef.current = null;
      pointerModeRef.current = null;
      if (pullingRef.current) {
        pullingRef.current = false;
        setIsDragging(false);
        setPullDistance(0);
        setStatus('idle');
      }
      return;
    }

    if (!pullingRef.current) {
      if (deltaY <= 8 || deltaX > deltaY * 0.85) return;
      pullingRef.current = true;
      setIsDragging(true);
    }

    const damped = rubberBandPull(deltaY);
    setPullDistance(damped);

    if (damped >= PULL_THRESHOLD) {
      if (!thresholdTriggeredRef.current) {
        thresholdTriggeredRef.current = true;
        triggerHaptic('tap');
      }
      setStatus('ready');
    } else {
      thresholdTriggeredRef.current = false;
      setStatus('pulling');
    }
  }, []);

  const finishPull = useCallback(() => {
    startYRef.current = null;
    startXRef.current = null;
    pointerIdRef.current = null;
    pointerModeRef.current = null;

    if (!pullingRef.current) {
      setIsDragging(false);
      return;
    }

    pullingRef.current = false;
    setIsDragging(false);

    if (statusRef.current === 'ready') {
      void triggerRefresh();
    } else if (statusRef.current !== 'refreshing') {
      setPullDistance(0);
      setStatus('idle');
    }
  }, [triggerRefresh]);

  // Touch handlers
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (disabled || statusRef.current === 'refreshing') return;
    if (e.touches.length !== 1) return;
    if (getWindowScrollTop() > 2) return;
    if (isInteractiveTarget(e.target)) return;

    startYRef.current = e.touches[0].clientY;
    startXRef.current = e.touches[0].clientX;
    pointerModeRef.current = 'touch';
    pullingRef.current = false;
    thresholdTriggeredRef.current = false;
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (disabled || statusRef.current === 'refreshing') return;
    if (pointerModeRef.current !== 'touch') return;
    if (startYRef.current === null || startXRef.current === null || e.touches.length !== 1) return;

    const deltaY = e.touches[0].clientY - startYRef.current;
    const deltaX = Math.abs(e.touches[0].clientX - startXRef.current);
    applyDragDelta(deltaY, deltaX);
  };

  const handleTouchEnd = () => {
    if (pointerModeRef.current !== 'touch') return;
    finishPull();
  };

  // Mouse / Pen top pull-down drag handlers (desktop & tablet parity)
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || statusRef.current === 'refreshing') return;
    if (e.pointerType === 'touch') return;
    if (e.button !== 0) return;
    if (getWindowScrollTop() > 2) return;
    if (isInteractiveTarget(e.target)) return;

    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) return;

    startYRef.current = e.clientY;
    startXRef.current = e.clientX;
    pointerIdRef.current = e.pointerId;
    pointerModeRef.current = 'mouse';
    pullingRef.current = false;
    thresholdTriggeredRef.current = false;
  };

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (disabled || statusRef.current === 'refreshing') return;
      if (pointerModeRef.current !== 'mouse' || pointerIdRef.current !== e.pointerId) return;
      if (startYRef.current === null || startXRef.current === null) return;

      const deltaY = e.clientY - startYRef.current;
      const deltaX = Math.abs(e.clientX - startXRef.current);
      if (deltaY > 12 && pullingRef.current) {
        window.getSelection()?.removeAllRanges();
      }
      applyDragDelta(deltaY, deltaX);
    };

    const onPointerUp = (e: PointerEvent) => {
      if (pointerModeRef.current !== 'mouse' || pointerIdRef.current !== e.pointerId) return;
      finishPull();
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    window.addEventListener('pointercancel', onPointerUp, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [applyDragDelta, disabled, finishPull]);

  const isVisible = status !== 'idle' || pullDistance > 0;
  const progress = Math.min(1, pullDistance / PULL_THRESHOLD);
  const ringCircumference = 2 * Math.PI * 20;
  const ringOffset =
    ringCircumference * (1 - (status === 'refreshing' || status === 'done' ? 1 : progress));
  const dragRotation = Math.round(pullDistance * 3.1);

  const stageTitle = (() => {
    if (status === 'refreshing') {
      if (syncStage === 'connecting') {
        return isNy ? 'Kulumikiza LOWERVIBE...' : 'Connecting & flushing...';
      }
      if (syncStage === 'warming') {
        return isNy ? 'Kukonzekeretsa nyimbo...' : 'Warming artwork & feed...';
      }
      return isNy ? 'Kusintha pulatifomu...' : 'Syncing whole platform...';
    }
    if (status === 'done') {
      if (lastResultSummary?.offline) {
        return isNy ? 'Nyimbo zosungidwa zakonzedwa' : 'Offline library refreshed';
      }
      return isNy ? 'Pulatifomu yakonzeka' : 'Platform warmed & synced';
    }
    if (status === 'ready') {
      return isNy ? 'Lekani kuti mukonze' : 'Release to sync platform';
    }
    return isNy ? 'Kokani pansi kuti mukonze' : 'Pull down to refresh';
  })();

  const stageSub = (() => {
    if (status === 'refreshing') {
      if (syncStage === 'warming') {
        return isNy
          ? 'Zithunzi ndi mawu a nyimbo zikuikidwa'
          : 'Pre-decoding covers & trending lyrics';
      }
      return isNy
        ? 'Nyimbo, ojambula, mbiri ndi zatsopano'
        : 'Catalog, profile, banners & library';
    }
    if (status === 'done') {
      if (lastResultSummary?.offline) {
        return isNy ? 'Mukugwiritsa ntchito cache ya chipangizo' : 'Ready from local cache';
      }
      const count = lastResultSummary?.trackCount ?? 0;
      if (count > 0) {
        return isNy
          ? `Nyimbo ${count} · nyimbo ikupitilira`
          : `${count} songs synced · audio unbroken`;
      }
      return isNy ? 'Zonse zasinthidwa bwino' : 'Everything up to date';
    }
    if (status === 'ready') {
      return isNy
        ? 'Idzakonza zonse ndi zithunzi'
        : 'Syncs songs, profile & warms artwork';
    }
    return isNy ? 'Nyimbo ikupitilira kusewera' : 'Audio keeps playing cleanly';
  })();

  // Indicator rides smoothly inside the revealed top gap via compositor transform only
  const indicatorTranslateY = isVisible
    ? Math.max(-6, Math.min(18, pullDistance * 0.24 - 4))
    : -52;
  const indicatorScale = isVisible ? 0.88 + progress * 0.12 : 0.86;
  const indicatorOpacity = isVisible
    ? status === 'refreshing' || status === 'done'
      ? 1
      : Math.max(0.25, Math.min(1, progress * 1.25))
    : 0;

  const contentTransform =
    pullDistance > 0 ? `translate3d(0, ${pullDistance}px, 0)` : undefined;

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      onPointerDown={handlePointerDown}
      className="relative flex-1 flex flex-col w-full"
    >
      {/* GPU-composited Floating Sync Capsule revealed when user pulls down */}
      <div
        aria-live="polite"
        aria-hidden={!isVisible}
        className="fixed left-1/2 top-[calc(4.35rem+env(safe-area-inset-top,0px))] z-30 pointer-events-none select-none will-change-transform"
        style={{
          transform: `translate3d(-50%, ${indicatorTranslateY}px, 0) scale(${indicatorScale})`,
          opacity: indicatorOpacity,
          transition: isDragging
            ? 'none'
            : 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease',
        }}
      >
        <div
          className={`flex items-center gap-3 px-4 py-2 rounded-2xl border shadow-2xl backdrop-blur-md transition-colors duration-200 ${
            status === 'ready' || status === 'done'
              ? 'bg-[var(--surface)] border-[var(--accent)]/60'
              : 'bg-[var(--surface)]/95 border-[var(--border-strong)]'
          }`}
        >
          <div className="relative w-10 h-10 flex items-center justify-center shrink-0">
            <svg
              className="absolute inset-0 w-full h-full -rotate-90"
              viewBox="0 0 46 46"
              aria-hidden="true"
            >
              <circle
                cx="23"
                cy="23"
                r="20"
                fill="none"
                stroke="var(--border)"
                strokeWidth="2.5"
              />
              <circle
                cx="23"
                cy="23"
                r="20"
                fill="none"
                stroke="var(--accent)"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                className="transition-[stroke-dashoffset] duration-150 ease-out"
              />
            </svg>

            {status === 'done' ? (
              <div className="w-7 h-7 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] flex items-center justify-center shadow-sm lv-page-enter">
                <Check className="w-4 h-4 stroke-[3]" />
              </div>
            ) : (
              <img
                src="/icons/icon-192.svg"
                alt="LOWERVIBE sync emblem"
                className={`w-7 h-7 rounded-full object-cover shadow-xs ${
                  status === 'refreshing' ? 'animate-lv-spin' : ''
                }`}
                style={
                  status === 'refreshing'
                    ? undefined
                    : { transform: `rotate(${dragRotation}deg)` }
                }
              />
            )}
          </div>

          <div className="text-left pr-1 min-w-0 max-w-[230px]">
            <p className="text-xs font-extrabold text-[var(--text)] leading-tight truncate">
              {stageTitle}
            </p>
            <p className="text-[11px] text-[var(--text-muted)] leading-tight truncate mt-0.5">
              {stageSub}
            </p>
          </div>
        </div>
      </div>

      {/* Displaced Content Wrapper (transform omitted at rest so sticky headers/toolbars remain native) */}
      <div
        className="flex-1 flex flex-col w-full"
        style={{
          transform: contentTransform,
          willChange: isDragging || pullDistance > 0 ? 'transform' : undefined,
          transition: isDragging ? 'none' : 'transform 360ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {children}
      </div>
    </div>
  );
};
