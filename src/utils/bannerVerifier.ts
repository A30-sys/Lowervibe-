import {
  BannerVerificationCheck,
  BannerVerificationRecord,
  NotificationCategory,
  NotificationType,
  PlatformBanner,
} from '../types';

export interface BannerVerificationInput {
  bannerId?: string;
  type: NotificationType;
  category: NotificationCategory;
  title: string;
  message: string;
  audience: 'all' | 'listeners' | 'artists';
  actionLabel?: string;
  actionRoute?: string;
  artworkUrl?: string;
  dismissible?: boolean;
  tone?: 'light' | 'dark';
  active?: boolean;
}

const ALLOWED_INTERNAL_PREFIXES = [
  '/',
  '/discover',
  '/charts',
  '/artists',
  '/studio',
  '/artistcreator',
  '/account',
  '/about',
  '/brownjnr',
  '/search',
  '/library',
  '/albums',
  '/tracks',
  '/admin',
];

const PHISHING_PATTERNS = [
  /\benter\s+(your\s+)?password\b/i,
  /\bsend\s+(your\s+)?(pin|otp|passcode)\b/i,
  /\bshare\s+(your\s+)?(otp|code|password|seed)\b/i,
  /\bseed\s+phrase\b/i,
  /\bbank\s+pin\b/i,
  /\burgent\s+wire\s+transfer\b/i,
];

function srgbToLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrastRatio(bgHex: string, fgHex: string): number {
  const l1 = srgbToLuminance(bgHex);
  const l2 = srgbToLuminance(fgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function isSafeArtworkUrl(raw?: string): boolean {
  if (!raw || !raw.trim()) return true;
  const trimmed = raw.trim();
  if (trimmed.startsWith('/assets/') || trimmed.startsWith('/favicon') || trimmed.startsWith('/logo')) {
    return true;
  }
  if (/^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,/i.test(trimmed)) {
    return trimmed.length <= 350000;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function validateDestinationRoute(raw?: string): {
  status: BannerVerificationCheck['status'];
  detail: string;
} {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return {
      status: 'warning',
      detail: 'No destination route configured; banner renders as read-only notice.',
    };
  }
  if (/^(javascript|data|vbscript):/i.test(trimmed)) {
    return {
      status: 'failed',
      detail: 'Blocked unsafe executable script/data URI in banner action route.',
    };
  }
  if (trimmed.startsWith('http://')) {
    return {
      status: 'failed',
      detail: 'Insecure http:// links are blocked; use an internal /route or https:// destination.',
    };
  }
  if (trimmed.startsWith('https://')) {
    try {
      const url = new URL(trimmed);
      return {
        status: 'passed',
        detail: `Verified HTTPS destination (${url.hostname}).`,
      };
    } catch {
      return {
        status: 'failed',
        detail: 'Destination URL syntax is malformed.',
      };
    }
  }
  if (trimmed.startsWith('/')) {
    const base = '/' + (trimmed.split('?')[0].split('/')[1] || '');
    const isKnown = ALLOWED_INTERNAL_PREFIXES.includes(base);
    return isKnown
      ? {
          status: 'passed',
          detail: `Verified internal route "${trimmed.slice(0, 64)}".`,
        }
      : {
          status: 'failed',
          detail: `Unknown internal route "${base}". Use a valid app route like /discover, /charts, or /studio.`,
        };
  }
  return {
    status: 'failed',
    detail: 'Destination route must begin with "/" or "https://".',
  };
}

export function runBannerSystemCheckup(
  input: BannerVerificationInput,
  existingBanners: PlatformBanner[] = [],
  actorEmail: string = 'admin'
): BannerVerificationRecord {
  const checks: BannerVerificationCheck[] = [];
  const cleanTitle = (input.title || '').trim();
  const cleanMessage = (input.message || '').trim();
  const cleanRoute = (input.actionRoute || '').trim();
  const cleanArtwork = (input.artworkUrl || '').trim();

  // Gate 1: Headline Integrity
  const letters = cleanTitle.replace(/[^a-zA-Z]/g, '');
  const upperCount = cleanTitle.replace(/[^A-Z]/g, '').length;
  const upperRatio = letters.length >= 10 ? upperCount / letters.length : 0;
  const hasHeadlineUrl = /https?:\/\/|www\./i.test(cleanTitle);

  if (cleanTitle.length < 4 || cleanTitle.length > 120) {
    checks.push({
      key: 'headline_integrity',
      label: 'Headline Integrity & Length',
      status: 'failed',
      detail: `Headline must be between 4 and 120 characters (currently ${cleanTitle.length}).`,
    });
  } else if (hasHeadlineUrl) {
    checks.push({
      key: 'headline_integrity',
      label: 'Headline Integrity & Length',
      status: 'failed',
      detail: 'Do not embed raw web URLs inside banner headlines; place links in the Action Route field.',
    });
  } else if (upperRatio >= 0.8) {
    checks.push({
      key: 'headline_integrity',
      label: 'Headline Integrity & Length',
      status: 'warning',
      detail: 'Headline uses heavy uppercase text. Mixed case reads cleaner on mobile feeds.',
    });
  } else {
    checks.push({
      key: 'headline_integrity',
      label: 'Headline Integrity & Length',
      status: 'passed',
      detail: `Headline passed (${cleanTitle.length}/120 chars, clean typography).`,
    });
  }

  // Gate 2: Message Copy & Phishing Safety
  const matchedPhishing = PHISHING_PATTERNS.some((rx) => rx.test(`${cleanTitle} ${cleanMessage}`));
  if (cleanMessage.length < 12 || cleanMessage.length > 360) {
    checks.push({
      key: 'message_readability',
      label: 'Message Clarity & Safety',
      status: 'failed',
      detail: `Banner message must be 12–360 characters (currently ${cleanMessage.length}).`,
    });
  } else if (matchedPhishing) {
    checks.push({
      key: 'message_readability',
      label: 'Message Clarity & Safety',
      status: 'failed',
      detail: 'Blocked phrasing requesting passwords, OTP codes, PINs, or private wallet secrets.',
    });
  } else {
    checks.push({
      key: 'message_readability',
      label: 'Message Clarity & Safety',
      status: 'passed',
      detail: `Copy safety & length verified (${cleanMessage.length}/360 chars).`,
    });
  }

  // Gate 3: Destination & CTA Route Safety
  const routeCheck = validateDestinationRoute(cleanRoute);
  checks.push({
    key: 'destination_safety',
    label: 'Destination Route & Link Check',
    status: routeCheck.status,
    detail: routeCheck.detail,
  });

  // Gate 4: WCAG Contrast & Artwork Security
  const bgHex = input.tone === 'light' ? '#ffffff' : '#131513';
  const fgHex = input.tone === 'light' ? '#0a0b0a' : '#f4f5f3';
  const ratio = contrastRatio(bgHex, fgHex);
  const artworkOk = isSafeArtworkUrl(cleanArtwork);

  if (!artworkOk) {
    checks.push({
      key: 'visual_contrast_wcag',
      label: 'Visual Contrast & Media Asset',
      status: 'failed',
      detail: 'Artwork URL must be a trusted https:// image URL, /assets/ path, or PNG/JPEG data image.',
    });
  } else if (ratio < 4.5) {
    checks.push({
      key: 'visual_contrast_wcag',
      label: 'Visual Contrast & Media Asset',
      status: 'failed',
      detail: `Contrast ratio ${ratio.toFixed(1)}:1 falls below WCAG AA 4.5:1 requirement.`,
    });
  } else {
    checks.push({
      key: 'visual_contrast_wcag',
      label: 'Visual Contrast & Media Asset',
      status: 'passed',
      detail: `Contrast ${ratio.toFixed(1)}:1 (WCAG AAA)${cleanArtwork ? ' + verified artwork asset.' : '.'}`,
    });
  }

  // Gate 5: Policy Alignment & Duplicate Active Collision Check
  const isSecurityOrMaintenance =
    input.type === 'maintenance' || input.type === 'account_security';
  const normalizedTitle = cleanTitle.toLowerCase();
  const conflictingActive = existingBanners.find(
    (b) =>
      b.active &&
      b.id !== input.bannerId &&
      b.title.trim().toLowerCase() === normalizedTitle
  );

  if (conflictingActive) {
    checks.push({
      key: 'policy_and_collision',
      label: 'Policy & Duplicate Collision',
      status: 'failed',
      detail: `An active banner titled "${conflictingActive.title}" is already live (ID: ${conflictingActive.id}). Pause or rename it first.`,
    });
  } else if (isSecurityOrMaintenance && input.category !== 'essential') {
    checks.push({
      key: 'policy_and_collision',
      label: 'Policy & Duplicate Collision',
      status: 'failed',
      detail: 'Maintenance and Security banners must use the "essential" delivery category.',
    });
  } else if (input.category === 'promotional' && input.dismissible === false) {
    checks.push({
      key: 'policy_and_collision',
      label: 'Policy & Duplicate Collision',
      status: 'warning',
      detail: 'Promotional banners should remain dismissible for listener comfort.',
    });
  } else {
    checks.push({
      key: 'policy_and_collision',
      label: 'Policy & Duplicate Collision',
      status: 'passed',
      detail: 'Category rules, dismissibility policy, and uniqueness confirmed.',
    });
  }

  const failedChecks = checks.filter((c) => c.status === 'failed');
  const passed = failedChecks.length === 0;
  const passedCount = checks.filter((c) => c.status !== 'failed').length;
  const nowIso = new Date().toISOString();
  const verificationId = `bver-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  const summary = passed
    ? `Passed ${passedCount}/${checks.length} automated system checks · Ready for auto-publish.`
    : `Blocked (${failedChecks.length} failed): ${failedChecks[0].detail}`;

  return {
    id: verificationId,
    bannerId: (input.bannerId || `pending-${Date.now()}`).slice(0, 128),
    bannerTitle: (cleanTitle || 'Untitled Banner').slice(0, 140),
    bannerType: input.type,
    category: input.category,
    audience: input.audience,
    ...(cleanRoute ? { actionRoute: cleanRoute.slice(0, 200) } : {}),
    passed,
    autoPublished: passed && input.active !== false,
    score: passedCount,
    totalChecks: checks.length,
    summary: summary.slice(0, 300),
    checkedAt: nowIso,
    checkedBy: (actorEmail || 'admin').slice(0, 120),
    checks,
  };
}
