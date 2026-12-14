export type HapticPreset = 'tap' | 'tick' | 'confirm' | 'double' | 'dismiss';

const HAPTIC_PATTERNS: Record<HapticPreset, number | number[]> = {
  tap: 10,
  tick: 6,
  confirm: 15,
  double: [10, 26, 14],
  dismiss: [8, 18, 8],
};

let observedUserGesture = false;
let gestureListenerAttached = false;

export function ensureUserActivationTracker(): void {
  if (typeof window === 'undefined' || gestureListenerAttached) return;
  gestureListenerAttached = true;

  const markActivated = () => {
    observedUserGesture = true;
  };

  window.addEventListener('pointerdown', markActivated, { capture: true, passive: true, once: true });
  window.addEventListener('touchstart', markActivated, { capture: true, passive: true, once: true });
  window.addEventListener('keydown', markActivated, { capture: true, passive: true, once: true });
}

if (typeof window !== 'undefined') {
  ensureUserActivationTracker();
}

export function hasUserActivated(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  ensureUserActivationTracker();
  const ua = (navigator as Navigator & {
    userActivation?: { hasBeenActive?: boolean; isActive?: boolean };
  }).userActivation;
  if (ua && typeof ua.hasBeenActive === 'boolean') {
    return ua.hasBeenActive || Boolean(ua.isActive) || observedUserGesture;
  }
  return observedUserGesture;
}

export function supportsHaptics(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.vibrate === 'function'
  );
}

export function triggerHaptic(preset: HapticPreset = 'tap'): boolean {
  if (!supportsHaptics() || !hasUserActivated()) return false;
  try {
    return navigator.vibrate(HAPTIC_PATTERNS[preset]);
  } catch {
    return false;
  }
}
