import React, { useCallback, useEffect, useRef, useState } from 'react';
import { triggerHaptic } from '../utils/haptics';

export interface UseLongPressOptions {
  delay?: number;
  moveThreshold?: number;
  disabled?: boolean;
  onLongPress: () => void;
}

export interface LongPressBind {
  onPointerDown: (e: React.PointerEvent) => void;
  onPointerMove: (e: React.PointerEvent) => void;
  onPointerUp: () => void;
  onPointerCancel: () => void;
  onPointerLeave: () => void;
  onClickCapture: (e: React.MouseEvent) => void;
  onContextMenu: (e: React.MouseEvent) => void;
}

export function useLongPress({
  delay = 450,
  moveThreshold = 10,
  disabled = false,
  onLongPress,
}: UseLongPressOptions): { isPressing: boolean; bind: LongPressBind } {
  const [isPressing, setIsPressing] = useState(false);

  const timerRef = useRef<number | null>(null);
  const resetSuppressTimerRef = useRef<number | null>(null);
  const startPointRef = useRef<{ x: number; y: number } | null>(null);
  const triggeredRef = useRef(false);
  const suppressNextClickRef = useRef(false);
  const callbackRef = useRef(onLongPress);

  useEffect(() => {
    callbackRef.current = onLongPress;
  }, [onLongPress]);

  const clearPressTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    startPointRef.current = null;
    setIsPressing(false);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      if (resetSuppressTimerRef.current !== null) window.clearTimeout(resetSuppressTimerRef.current);
    };
  }, []);

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (disabled) return;
      if (typeof e.button === 'number' && e.button > 0) return;

      const target = e.target as HTMLElement | null;
      if (target && target.closest('input, textarea, select')) return;

      clearPressTimer();
      triggeredRef.current = false;
      suppressNextClickRef.current = false;
      startPointRef.current = { x: e.clientX, y: e.clientY };
      setIsPressing(true);

      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        startPointRef.current = null;
        triggeredRef.current = true;
        suppressNextClickRef.current = true;
        setIsPressing(false);
        triggerHaptic('confirm');
        callbackRef.current();

        if (resetSuppressTimerRef.current !== null) {
          window.clearTimeout(resetSuppressTimerRef.current);
        }
        resetSuppressTimerRef.current = window.setTimeout(() => {
          suppressNextClickRef.current = false;
          triggeredRef.current = false;
          resetSuppressTimerRef.current = null;
        }, 700);
      }, delay);
    },
    [clearPressTimer, delay, disabled]
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      const start = startPointRef.current;
      if (!start) return;
      const dist = Math.hypot(e.clientX - start.x, e.clientY - start.y);
      if (dist > moveThreshold) {
        clearPressTimer();
      }
    },
    [clearPressTimer, moveThreshold]
  );

  const onPointerUp = useCallback(() => {
    clearPressTimer();
  }, [clearPressTimer]);

  const onPointerCancel = useCallback(() => {
    clearPressTimer();
  }, [clearPressTimer]);

  const onPointerLeave = useCallback(() => {
    clearPressTimer();
  }, [clearPressTimer]);

  const onClickCapture = useCallback((e: React.MouseEvent) => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      triggeredRef.current = false;
      e.preventDefault();
      e.stopPropagation();
    }
  }, []);

  const onContextMenu = useCallback((e: React.MouseEvent) => {
    if (triggeredRef.current || suppressNextClickRef.current) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, []);

  return {
    isPressing,
    bind: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      onPointerLeave,
      onClickCapture,
      onContextMenu,
    },
  };
}
