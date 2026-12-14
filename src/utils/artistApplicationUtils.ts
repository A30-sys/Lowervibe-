import { ArtistApplication } from '../types';
import { DEFAULT_AVATAR_SVG } from './artworkFallback';

export const ARTIST_AUTO_APPROVAL_DELAY_MS = 5 * 60 * 60 * 1000; // 5 hours

export type ArtistCompletenessFieldKey =
  | 'stageName'
  | 'legalName'
  | 'country'
  | 'city'
  | 'primaryGenre'
  | 'bio'
  | 'demoUrl'
  | 'avatarUrl'
  | 'rightsConfirmed';

export interface ArtistCompletenessReport {
  completedCount: number;
  totalCount: number;
  completenessPercent: number;
  isComplete: boolean;
  missingFields: ArtistCompletenessFieldKey[];
  checks: Record<ArtistCompletenessFieldKey, boolean>;
}

export function isRealUploadedAvatarUrl(url?: string | null): boolean {
  const trimmed = String(url || '').trim();
  if (!trimmed || trimmed.length < 5) return false;
  if (trimmed === DEFAULT_AVATAR_SVG || trimmed.startsWith('data:image/svg+xml')) {
    return false;
  }
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/api/media/') ||
    /^data:image\/(png|jpeg|jpg|webp|avif|gif);base64,/i.test(trimmed)
  );
}

export function isValidDemoHttpUrl(url?: string | null): boolean {
  const trimmed = String(url || '').trim();
  if (trimmed.length < 8 || trimmed.length > 500) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      Boolean(parsed.hostname && parsed.hostname.includes('.'))
    );
  } catch {
    return false;
  }
}

export function resolveDemoUrlFromApplication(
  input?: Partial<ArtistApplication> & { demoLink?: string }
): string {
  return String(input?.demoUrl || input?.demoLink || input?.sampleTrackUrl || '').trim();
}

export function evaluateArtistApplicationCompleteness(
  input?: (Partial<ArtistApplication> & { demoLink?: string }) | null,
  fallbackAvatarUrl?: string | null
): ArtistCompletenessReport {
  const stageNameOk =
    String(input?.stageName || '').trim().length >= 2 &&
    String(input?.stageName || '').trim().length <= 100;
  const legalNameOk =
    String(input?.legalName || '').trim().length >= 2 &&
    String(input?.legalName || '').trim().length <= 120;
  const countryOk =
    String(input?.country || '').trim().length >= 1 &&
    String(input?.country || '').trim().length <= 60;
  const cityOk =
    String(input?.city || '').trim().length >= 2 &&
    String(input?.city || '').trim().length <= 60;
  const primaryGenreOk =
    String(input?.primaryGenre || '').trim().length >= 1 &&
    String(input?.primaryGenre || '').trim().length <= 80;
  const bioOk =
    String(input?.bio || '').trim().length >= 20 &&
    String(input?.bio || '').trim().length <= 1000;
  const demoOk = isValidDemoHttpUrl(resolveDemoUrlFromApplication(input || undefined));
  const avatarOk = isRealUploadedAvatarUrl(input?.avatarUrl || fallbackAvatarUrl);
  const rightsOk = input?.rightsConfirmed === true;

  const checks: Record<ArtistCompletenessFieldKey, boolean> = {
    stageName: stageNameOk,
    legalName: legalNameOk,
    country: countryOk,
    city: cityOk,
    primaryGenre: primaryGenreOk,
    bio: bioOk,
    demoUrl: demoOk,
    avatarUrl: avatarOk,
    rightsConfirmed: rightsOk,
  };

  const orderedKeys: ArtistCompletenessFieldKey[] = [
    'stageName',
    'legalName',
    'country',
    'city',
    'primaryGenre',
    'bio',
    'demoUrl',
    'avatarUrl',
    'rightsConfirmed',
  ];

  const missingFields = orderedKeys.filter((k) => !checks[k]);
  const completedCount = orderedKeys.length - missingFields.length;
  const completenessPercent = Math.round((completedCount / orderedKeys.length) * 100);

  return {
    completedCount,
    totalCount: orderedKeys.length,
    completenessPercent,
    isComplete: missingFields.length === 0,
    missingFields,
    checks,
  };
}

export function resolveSubmittedAtMillis(app?: Partial<ArtistApplication> | null): number {
  if (!app) return 0;
  const srv = app.submittedServerAt as
    | { toMillis?: () => number; seconds?: number; nanoseconds?: number }
    | string
    | number
    | undefined
    | null;
  if (srv && typeof srv === 'object') {
    if (typeof srv.toMillis === 'function') {
      const ms = srv.toMillis();
      if (Number.isFinite(ms) && ms > 0) return ms;
    }
    if (typeof srv.seconds === 'number' && Number.isFinite(srv.seconds) && srv.seconds > 0) {
      return srv.seconds * 1000;
    }
  }
  if (typeof srv === 'number' && Number.isFinite(srv) && srv > 0) {
    return srv;
  }
  if (typeof srv === 'string') {
    const parsed = Date.parse(srv);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  if (typeof app.submittedAt === 'string') {
    const parsed = Date.parse(app.submittedAt);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return 0;
}

export function resolveAutoApproveAtMillis(app?: Partial<ArtistApplication> | null): number {
  if (!app) return 0;
  const submittedMs = resolveSubmittedAtMillis(app);
  if (submittedMs > 0) {
    return submittedMs + ARTIST_AUTO_APPROVAL_DELAY_MS;
  }
  if (typeof app.autoApproveAt === 'string') {
    const parsed = Date.parse(app.autoApproveAt);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return 0;
}

export function formatRemainingCountdown(remainingMs: number): string {
  const clamped = Math.max(0, Math.floor(remainingMs / 1000));
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;
  return [hours, minutes, seconds].map((n) => String(n).padStart(2, '0')).join(':');
}
