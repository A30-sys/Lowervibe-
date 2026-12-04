export type NotificationSoundVariant =
  | 'artist'
  | 'admin'
  | 'release'
  | 'reward'
  | 'alert'
  | 'default';

export type NotificationSoundProfileId = 'vibe' | 'marimba' | 'crystal' | 'subtle';

export interface NotificationSoundProfileOption {
  id: NotificationSoundProfileId;
  label: string;
  description: string;
}

export const NOTIFICATION_SOUND_PROFILES: NotificationSoundProfileOption[] = [
  {
    id: 'vibe',
    label: 'LOWERVIBE Signature',
    description: 'Warm dual-harmonic studio chime',
  },
  {
    id: 'marimba',
    label: 'Afro Marimba',
    description: 'Organic percussive wooden bloom',
  },
  {
    id: 'crystal',
    label: 'Crystal Drop',
    description: 'Crisp high bell resonance',
  },
  {
    id: 'subtle',
    label: 'Soft Pulse',
    description: 'Minimal low-volume chime',
  },
];

const SOUND_PROFILE_KEY = 'lowervibe_notif_sound_profile_v1';
const MIN_CHIME_GAP_MS = 1200;

let sharedNotifAudioCtx: AudioContext | null = null;
let sharedCompressor: DynamicsCompressorNode | null = null;
let audioUnlocked = false;
let lastPlayedAtMs = 0;

/**
 * Validates internal route paths and prevents XSS / open-redirect URLs.
 */
export function sanitizeNotificationRoute(rawRoute?: string | null): string | undefined {
  if (!rawRoute || typeof rawRoute !== 'string') return undefined;
  const trimmed = rawRoute.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('//')) return undefined;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return undefined;
  if (!trimmed.startsWith('/')) return undefined;
  return trimmed.slice(0, 320);
}

/**
 * Validates safe notification artwork URLs (blocks inline SVG/script vectors).
 */
export function sanitizeNotificationArtwork(rawUrl?: string | null): string | undefined {
  if (!rawUrl || typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('/')) {
    return trimmed.startsWith('//') ? undefined : trimmed;
  }
  if (/^https:\/\//i.test(trimmed) || /^http:\/\//i.test(trimmed)) {
    return trimmed;
  }
  if (/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

export function getSavedNotificationSoundProfile(): NotificationSoundProfileId {
  try {
    const raw = localStorage.getItem(SOUND_PROFILE_KEY);
    if (raw === 'vibe' || raw === 'marimba' || raw === 'crystal' || raw === 'subtle') {
      return raw;
    }
  } catch {}
  return 'vibe';
}

export function setSavedNotificationSoundProfile(profile: NotificationSoundProfileId): void {
  try {
    localStorage.setItem(SOUND_PROFILE_KEY, profile);
  } catch {}
}

function getNotifAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;

  if (!sharedNotifAudioCtx || sharedNotifAudioCtx.state === 'closed') {
    try {
      sharedNotifAudioCtx = new Ctx();
      sharedCompressor = sharedNotifAudioCtx.createDynamicsCompressor();
      sharedCompressor.threshold.setValueAtTime(-16, sharedNotifAudioCtx.currentTime);
      sharedCompressor.knee.setValueAtTime(18, sharedNotifAudioCtx.currentTime);
      sharedCompressor.ratio.setValueAtTime(6, sharedNotifAudioCtx.currentTime);
      sharedCompressor.attack.setValueAtTime(0.004, sharedNotifAudioCtx.currentTime);
      sharedCompressor.release.setValueAtTime(0.18, sharedNotifAudioCtx.currentTime);
      sharedCompressor.connect(sharedNotifAudioCtx.destination);
    } catch {
      return null;
    }
  }
  return sharedNotifAudioCtx;
}

/**
 * Unlocks Web Audio on first user interaction so future notification chimes can sound reliably.
 */
export function initNotificationAudioUnlock(): () => void {
  if (typeof window === 'undefined') return () => {};

  const unlock = () => {
    if (audioUnlocked && sharedNotifAudioCtx?.state === 'running') return;
    const ctx = getNotifAudioContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      osc.connect(gain);
      gain.connect(sharedCompressor || ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.01);
      audioUnlocked = true;
    } catch {}
  };

  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });
  window.addEventListener('touchstart', unlock, { passive: true });

  return () => {
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
    window.removeEventListener('touchstart', unlock);
  };
}

interface ChimeNote {
  freq: number;
  offset: number;
  duration: number;
  gain: number;
  type: OscillatorType;
  harmonicMultiplier?: number;
}

function resolveNotesForVariant(
  variant: NotificationSoundVariant,
  profile: NotificationSoundProfileId
): ChimeNote[] {
  const volumeScale = profile === 'subtle' ? 0.58 : 1;

  if (profile === 'marimba') {
    if (variant === 'alert') {
      return [
        { freq: 392.0, offset: 0, duration: 0.24, gain: 0.12 * volumeScale, type: 'triangle', harmonicMultiplier: 2 },
        { freq: 523.25, offset: 0.11, duration: 0.28, gain: 0.12 * volumeScale, type: 'sine', harmonicMultiplier: 2 },
      ];
    }
    if (variant === 'reward') {
      return [
        { freq: 523.25, offset: 0, duration: 0.2, gain: 0.13 * volumeScale, type: 'triangle', harmonicMultiplier: 2 },
        { freq: 659.25, offset: 0.08, duration: 0.2, gain: 0.13 * volumeScale, type: 'triangle', harmonicMultiplier: 2 },
        { freq: 783.99, offset: 0.16, duration: 0.24, gain: 0.13 * volumeScale, type: 'sine', harmonicMultiplier: 2 },
        { freq: 1046.5, offset: 0.24, duration: 0.36, gain: 0.11 * volumeScale, type: 'sine', harmonicMultiplier: 2 },
      ];
    }
    return [
      { freq: 440.0, offset: 0, duration: 0.22, gain: 0.13 * volumeScale, type: 'triangle', harmonicMultiplier: 2 },
      { freq: 587.33, offset: 0.09, duration: 0.26, gain: 0.13 * volumeScale, type: 'triangle', harmonicMultiplier: 2 },
      { freq: 880.0, offset: 0.18, duration: 0.34, gain: 0.11 * volumeScale, type: 'sine' },
    ];
  }

  if (profile === 'crystal') {
    return [
      { freq: 783.99, offset: 0, duration: 0.22, gain: 0.11 * volumeScale, type: 'sine', harmonicMultiplier: 2 },
      { freq: 1174.66, offset: 0.09, duration: 0.34, gain: 0.1 * volumeScale, type: 'sine', harmonicMultiplier: 1.5 },
      { freq: 1567.98, offset: 0.18, duration: 0.38, gain: 0.08 * volumeScale, type: 'sine' },
    ];
  }

  switch (variant) {
    case 'artist':
      // Uplifting Rhodes triad bloom: D5 -> F#5 -> A5 -> D6
      return [
        { freq: 587.33, offset: 0, duration: 0.24, gain: 0.11 * volumeScale, type: 'sine', harmonicMultiplier: 2 },
        { freq: 739.99, offset: 0.075, duration: 0.24, gain: 0.11 * volumeScale, type: 'triangle', harmonicMultiplier: 2 },
        { freq: 880.0, offset: 0.15, duration: 0.32, gain: 0.11 * volumeScale, type: 'sine' },
        { freq: 1174.66, offset: 0.22, duration: 0.4, gain: 0.085 * volumeScale, type: 'sine' },
      ];
    case 'release':
      // Fresh drop cadence: G4 -> B4 -> D5 -> G5
      return [
        { freq: 392.0, offset: 0, duration: 0.2, gain: 0.11 * volumeScale, type: 'triangle', harmonicMultiplier: 2 },
        { freq: 493.88, offset: 0.075, duration: 0.22, gain: 0.11 * volumeScale, type: 'sine', harmonicMultiplier: 2 },
        { freq: 587.33, offset: 0.15, duration: 0.28, gain: 0.12 * volumeScale, type: 'sine' },
        { freq: 783.99, offset: 0.22, duration: 0.42, gain: 0.095 * volumeScale, type: 'sine' },
      ];
    case 'reward':
      // Crisp payout/milestone chime: C5 -> E5 -> G5 -> C6
      return [
        { freq: 523.25, offset: 0, duration: 0.2, gain: 0.12 * volumeScale, type: 'sine', harmonicMultiplier: 2 },
        { freq: 659.25, offset: 0.07, duration: 0.22, gain: 0.12 * volumeScale, type: 'sine', harmonicMultiplier: 2 },
        { freq: 783.99, offset: 0.14, duration: 0.26, gain: 0.12 * volumeScale, type: 'sine' },
        { freq: 1046.5, offset: 0.21, duration: 0.42, gain: 0.1 * volumeScale, type: 'sine' },
      ];
    case 'alert':
      // Calm authoritative studio alert: A4 -> E5
      return [
        { freq: 440.0, offset: 0, duration: 0.22, gain: 0.11 * volumeScale, type: 'triangle' },
        { freq: 659.25, offset: 0.12, duration: 0.34, gain: 0.1 * volumeScale, type: 'sine' },
      ];
    case 'admin':
      // Bright trustworthy platform update: F5 -> A5 -> C6
      return [
        { freq: 698.46, offset: 0, duration: 0.22, gain: 0.11 * volumeScale, type: 'sine', harmonicMultiplier: 2 },
        { freq: 880.0, offset: 0.085, duration: 0.24, gain: 0.11 * volumeScale, type: 'sine' },
        { freq: 1046.5, offset: 0.17, duration: 0.38, gain: 0.09 * volumeScale, type: 'sine' },
      ];
    case 'default':
    default:
      // Signature balanced 3-note LOWERVIBE chime: A4 -> E5 -> A5
      return [
        { freq: 440.0, offset: 0, duration: 0.2, gain: 0.1 * volumeScale, type: 'sine', harmonicMultiplier: 2 },
        { freq: 659.25, offset: 0.09, duration: 0.24, gain: 0.11 * volumeScale, type: 'sine' },
        { freq: 880.0, offset: 0.18, duration: 0.34, gain: 0.085 * volumeScale, type: 'sine' },
      ];
  }
}

/**
 * Plays a crisp, non-clipping Web Audio chime with cooldown guard and mobile haptic tap.
 */
export async function playNotificationSound(
  variant: NotificationSoundVariant = 'default',
  options?: { profileOverride?: NotificationSoundProfileId; bypassCooldown?: boolean }
): Promise<boolean> {
  const nowMs = Date.now();
  if (!options?.bypassCooldown && nowMs - lastPlayedAtMs < MIN_CHIME_GAP_MS) {
    return false;
  }
  lastPlayedAtMs = nowMs;

  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate(variant === 'alert' ? [18, 45, 22] : [12, 30, 16]);
    } catch {}
  }

  const ctx = getNotifAudioContext();
  if (!ctx) return false;

  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (ctx.state !== 'running') {
      return false;
    }

    const profile = options?.profileOverride || getSavedNotificationSoundProfile();
    const notes = resolveNotesForVariant(variant, profile);
    const baseTime = ctx.currentTime + 0.015;
    const targetNode = sharedCompressor || ctx.destination;

    notes.forEach(({ freq, offset, duration, gain, type, harmonicMultiplier }) => {
      const start = baseTime + offset;
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);

      gainNode.gain.setValueAtTime(0.0001, start);
      gainNode.gain.exponentialRampToValueAtTime(Math.max(0.001, gain), start + 0.016);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, start + duration);

      osc.connect(gainNode);
      gainNode.connect(targetNode);
      osc.start(start);
      osc.stop(start + duration + 0.04);

      if (harmonicMultiplier) {
        const overtone = ctx.createOscillator();
        const overtoneGain = ctx.createGain();
        overtone.type = 'sine';
        overtone.frequency.setValueAtTime(freq * harmonicMultiplier, start);
        overtoneGain.gain.setValueAtTime(0.0001, start);
        overtoneGain.gain.exponentialRampToValueAtTime(Math.max(0.001, gain * 0.25), start + 0.012);
        overtoneGain.gain.exponentialRampToValueAtTime(0.0001, start + duration * 0.65);
        overtone.connect(overtoneGain);
        overtoneGain.connect(targetNode);
        overtone.start(start);
        overtone.stop(start + duration * 0.7);
      }
    });
    return true;
  } catch {
    // Non-fatal if browser blocks autoplay audio before first user gesture
    return false;
  }
}

export async function previewNotificationSound(
  profile: NotificationSoundProfileId,
  variant: NotificationSoundVariant = 'artist'
): Promise<boolean> {
  return playNotificationSound(variant, { profileOverride: profile, bypassCooldown: true });
}

export interface DeviceNotificationOptions {
  title: string;
  body: string;
  url?: string;
  image?: string;
  tag?: string;
}

/**
 * Fires an OS / mobile lock-screen notification via Service Worker, Web Notification API,
 * or Capacitor LocalNotifications when running inside a native shell.
 */
export async function showDeviceNotification(options: DeviceNotificationOptions): Promise<void> {
  if (typeof window === 'undefined') return;
  const safeUrl = sanitizeNotificationRoute(options.url) || '/';
  const safeImage = sanitizeNotificationArtwork(options.image);

  try {
    const cap = (
      window as unknown as {
        Capacitor?: {
          isNativePlatform?: () => boolean;
          Plugins?: {
            LocalNotifications?: {
              checkPermissions?: () => Promise<{ display?: string }>;
              schedule?: (opts: unknown) => Promise<unknown>;
            };
          };
        };
      }
    ).Capacitor;
    if (cap?.isNativePlatform?.() && cap.Plugins?.LocalNotifications) {
      const localNotifs = cap.Plugins.LocalNotifications;
      const perm = await localNotifs.checkPermissions?.();
      if (perm?.display === 'granted') {
        await localNotifs.schedule?.({
          notifications: [
            {
              id: Math.floor(Date.now() % 2147483000),
              title: options.title,
              body: options.body,
              extra: { url: safeUrl },
            },
          ],
        });
      }
      return;
    }
  } catch {}

  if (!('Notification' in window) || Notification.permission !== 'granted') return;

  const icon = '/icons/pwa-192x192.png';
  const badge = '/icons/pwa-192x192.png';

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        const swOptions: NotificationOptions & { image?: string } = {
          body: options.body,
          icon,
          badge,
          tag: options.tag || `lv-${Date.now()}`,
          data: { url: safeUrl },
        };
        if (safeImage) {
          swOptions.image = safeImage;
        }
        await reg.showNotification(options.title, swOptions);
        return;
      }
    }
  } catch {}

  try {
    const n = new Notification(options.title, {
      body: options.body,
      icon,
      tag: options.tag,
    });
    n.onclick = () => {
      try {
        window.focus();
        if (safeUrl) {
          window.history.pushState({}, '', safeUrl);
          window.dispatchEvent(new PopStateEvent('popstate'));
        }
      } catch {}
      n.close();
    };
  } catch {}
}
