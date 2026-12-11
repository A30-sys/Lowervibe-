import { auth } from './firebase';
import type {
  AuthEmailTemplatesConfig,
  LowervibeEmailTemplateId,
  LowervibeEmailTemplateInput,
  RenderedLowervibeEmail,
} from '../utils/emailTemplates';
import {
  DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS,
  renderLowervibeEmail,
} from '../utils/emailTemplates';

export interface EmailDispatchResult {
  ok: boolean;
  mode?: 'smtp' | 'ethereal_free' | 'smtp_error' | 'not_configured' | 'mailto_fallback';
  deliveredToInbox?: boolean;
  previewUrl?: string | null;
  rendered?: RenderedLowervibeEmail;
  error?: string;
}

export interface EmailDeliveryLogItem {
  id: string;
  templateId: string;
  recipientMasked: string;
  mode: string;
  ok: boolean;
  messageId?: string;
  error?: string;
  createdAt: string;
}

export interface AdminSmtpSettingsStatus {
  ok: boolean;
  configured: boolean;
  source: 'env' | 'saved' | 'none';
  host: string;
  port: number;
  userMasked: string;
  fromAddress: string;
  verifiedAt?: string | null;
  lastError?: string | null;
  lastSuccessAt?: string | null;
  recentDeliveryLogs?: EmailDeliveryLogItem[];
  error?: string;
}

export interface ReminderEmailsAdminStatus {
  ok: boolean;
  smtpConfigured: boolean;
  trackedUsers: number;
  optedInCount: number;
  eligibleNow: number;
  inactivityHours: number;
  cooldownHours: number;
  lastRunAt: string | null;
  lastRunSentCount: number;
  totalSentCount: number;
  error?: string;
}

const DEVICE_SIG_STORAGE_KEY = 'lowervibe_device_sig_v1';
const LAST_HEARTBEAT_KEY = 'lowervibe_last_heartbeat_at_v1';

async function getBearerHeader(): Promise<Record<string, string>> {
  try {
    const token = await auth.currentUser?.getIdToken();
    if (token) {
      return { Authorization: `Bearer ${token}` };
    }
  } catch {}
  return {};
}

export function getDeviceDetectorInfo(): {
  deviceId: string;
  deviceLabel: string;
  browserName: string;
} {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { deviceId: 'ssr_session', deviceLabel: 'Web Session', browserName: 'Browser' };
  }

  let deviceId = '';
  try {
    deviceId = localStorage.getItem(DEVICE_SIG_STORAGE_KEY) || '';
    if (!deviceId || deviceId.length < 10) {
      const rand =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID().replace(/-/g, '').slice(0, 20)
          : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
      deviceId = `lvdev_${rand}`;
      localStorage.setItem(DEVICE_SIG_STORAGE_KEY, deviceId);
    }
  } catch {
    deviceId = 'lvdev_ephemeral_browser';
  }

  const ua = navigator.userAgent || '';
  const os = /Android/i.test(ua)
    ? 'Android'
    : /iPhone/i.test(ua)
    ? 'iPhone'
    : /iPad/i.test(ua)
    ? 'iPad'
    : /Windows/i.test(ua)
    ? 'Windows'
    : /Macintosh|Mac OS X/i.test(ua)
    ? 'macOS'
    : /Linux/i.test(ua)
    ? 'Linux'
    : 'Device';

  const browserName = /Edg\//i.test(ua)
    ? 'Microsoft Edge'
    : /OPR\//i.test(ua) || /Opera/i.test(ua)
    ? 'Opera'
    : /Firefox\//i.test(ua)
    ? 'Firefox'
    : /Chrome\//i.test(ua) && !/Edg\//i.test(ua)
    ? 'Chrome'
    : /Safari\//i.test(ua) && !/Chrome\//i.test(ua)
    ? 'Safari'
    : 'Web Browser';

  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true;

  const deviceLabel = isStandalone
    ? `${os} App (${browserName})`
    : `${browserName} on ${os}`;

  return { deviceId, deviceLabel, browserName };
}

export async function fetchPublicEmailStatus(): Promise<{
  smtpConfigured: boolean;
  source: 'env' | 'saved' | 'none';
}> {
  try {
    const res = await fetch('/api/auth/email-status');
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      smtpConfigured?: boolean;
      source?: 'env' | 'saved' | 'none';
    };
    return {
      smtpConfigured: Boolean(json.smtpConfigured),
      source: json.source || 'none',
    };
  } catch {
    return { smtpConfigured: false, source: 'none' };
  }
}

export async function triggerLoginDetector(params?: {
  recipientName?: string;
  loginMethod?: string;
  language?: 'en' | 'ny';
  forceTest?: boolean;
}): Promise<{
  ok: boolean;
  isNewDevice?: boolean;
  deviceLabel?: string;
  locationLabel?: string;
  emailSent?: boolean;
  emailMode?: string;
  emailError?: string | null;
  previewUrl?: string | null;
}> {
  try {
    const headers = await getBearerHeader();
    if (!headers.Authorization) return { ok: false };
    const device = getDeviceDetectorInfo();
    const res = await fetch('/api/auth/login-alert', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      body: JSON.stringify({
        deviceId: device.deviceId,
        deviceLabel: device.deviceLabel,
        browserName: device.browserName,
        loginMethod: params?.loginMethod,
        recipientName: params?.recipientName,
        language: params?.language === 'ny' ? 'ny' : 'en',
        forceTest: Boolean(params?.forceTest),
      }),
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      isNewDevice?: boolean;
      deviceLabel?: string;
      locationLabel?: string;
      emailSent?: boolean;
      emailMode?: string;
      emailError?: string | null;
      previewUrl?: string | null;
    };
    return {
      ok: Boolean(res.ok && json.ok),
      isNewDevice: json.isNewDevice,
      deviceLabel: json.deviceLabel || device.deviceLabel,
      locationLabel: json.locationLabel,
      emailSent: json.emailSent,
      emailMode: json.emailMode,
      emailError: json.emailError || null,
      previewUrl: json.previewUrl || null,
    };
  } catch {
    return { ok: false };
  }
}

export async function sendActivityHeartbeat(params: {
  displayName?: string;
  language?: 'en' | 'ny';
  followingArtistIds?: string[];
  optedInEmailReminders?: boolean;
  force?: boolean;
}): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const prev = Number(sessionStorage.getItem(LAST_HEARTBEAT_KEY) || '0');
    if (!params.force && Date.now() - prev < 15 * 60 * 1000) {
      return;
    }
    const headers = await getBearerHeader();
    if (!headers.Authorization) return;
    sessionStorage.setItem(LAST_HEARTBEAT_KEY, String(Date.now()));
    await fetch('/api/user/activity-heartbeat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      body: JSON.stringify({
        displayName: params.displayName,
        language: params.language === 'ny' ? 'ny' : 'en',
        timezoneOffsetMinutes: new Date().getTimezoneOffset(),
        followingArtistIds: params.followingArtistIds || [],
        optedInEmailReminders: params.optedInEmailReminders !== false,
      }),
    }).catch(() => {});
  } catch {}
}

export async function previewLowervibeEmailTemplate(
  payload: LowervibeEmailTemplateInput
): Promise<RenderedLowervibeEmail> {
  const localOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://lowervibemusic.web.app';
  const localRendered = renderLowervibeEmail({ origin: localOrigin, ...payload });
  try {
    const res = await fetch('/api/email/preview', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(await getBearerHeader()),
      },
      body: JSON.stringify({ origin: localOrigin, ...payload }),
    });
    if (res.ok) {
      const json = (await res.json()) as { ok?: boolean; rendered?: RenderedLowervibeEmail };
      if (json.ok && json.rendered?.html) {
        return json.rendered;
      }
    }
  } catch {}
  return localRendered;
}

export async function sendLowervibeServiceEmail(params: {
  toEmail: string;
  template: LowervibeEmailTemplateInput;
  allowMailtoFallback?: boolean;
}): Promise<EmailDispatchResult> {
  const cleanTo = (params.toEmail || '').trim();
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://lowervibemusic.web.app';
  const localRendered = renderLowervibeEmail({ origin, recipientEmail: cleanTo, ...params.template });

  if (!cleanTo || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanTo)) {
    return { ok: false, error: 'Valid recipient email is required.', rendered: localRendered };
  }

  try {
    const headers = await getBearerHeader();
    if (!headers.Authorization) {
      if (params.allowMailtoFallback && typeof window !== 'undefined') {
        const mailtoHref = `mailto:${encodeURIComponent(cleanTo)}?subject=${encodeURIComponent(
          localRendered.subject
        )}&body=${encodeURIComponent(localRendered.text)}`;
        window.location.href = mailtoHref;
        return { ok: true, mode: 'mailto_fallback', rendered: localRendered };
      }
      return {
        ok: false,
        error: 'Sign in required to send server email.',
        rendered: localRendered,
      };
    }

    const res = await fetch('/api/email/send-template', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      body: JSON.stringify({
        to: cleanTo,
        origin,
        ...params.template,
      }),
    });

    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      mode?: 'smtp' | 'ethereal_free' | 'smtp_error' | 'not_configured';
      deliveredToInbox?: boolean;
      previewUrl?: string | null;
      rendered?: RenderedLowervibeEmail;
      error?: string;
    };

    if (!res.ok || !json.ok) {
      return {
        ok: false,
        mode: json.mode,
        error: json.error || 'Could not dispatch service email.',
        rendered: json.rendered || localRendered,
      };
    }

    return {
      ok: true,
      mode: json.mode || 'ethereal_free',
      deliveredToInbox: Boolean(json.deliveredToInbox),
      previewUrl: json.previewUrl || null,
      rendered: json.rendered || localRendered,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Email request failed.',
      rendered: localRendered,
    };
  }
}

export async function sendSignupOtpEmail(params: {
  email: string;
  recipientName?: string;
  language?: 'en' | 'ny';
}): Promise<{
  ok: boolean;
  mode?: 'smtp' | 'ethereal_free' | 'smtp_error' | 'not_configured';
  deliveredToInbox?: boolean;
  previewUrl?: string | null;
  error?: string;
}> {
  try {
    const res = await fetch('/api/auth/send-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: params.email.trim(),
        recipientName: params.recipientName?.trim(),
        language: params.language === 'ny' ? 'ny' : 'en',
      }),
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      mode?: 'smtp' | 'ethereal_free' | 'smtp_error' | 'not_configured';
      deliveredToInbox?: boolean;
      previewUrl?: string | null;
      error?: string;
    };
    if (!res.ok || !json.ok) {
      return {
        ok: false,
        mode: json.mode,
        error: json.error || 'Could not send verification code email.',
      };
    }
    return {
      ok: true,
      mode: json.mode || 'ethereal_free',
      deliveredToInbox: Boolean(json.deliveredToInbox),
      previewUrl: json.previewUrl || null,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error sending verification code.',
    };
  }
}

export async function verifySignupOtpCode(params: {
  email: string;
  code: string;
}): Promise<{ ok: boolean; verified: boolean; error?: string }> {
  try {
    const res = await fetch('/api/auth/verify-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: params.email.trim(),
        code: params.code.trim(),
      }),
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      verified?: boolean;
      error?: string;
    };
    if (!res.ok || !json.ok || !json.verified) {
      return {
        ok: false,
        verified: false,
        error: json.error || 'Invalid or expired verification code.',
      };
    }
    return { ok: true, verified: true };
  } catch (err) {
    return {
      ok: false,
      verified: false,
      error: err instanceof Error ? err.message : 'Unable to verify code right now.',
    };
  }
}

export async function sendSignupWelcomeEmail(params?: {
  recipientName?: string;
  language?: 'en' | 'ny';
}): Promise<{
  ok: boolean;
  mode?: 'smtp' | 'ethereal_free' | 'smtp_error' | 'not_configured';
  deliveredToInbox?: boolean;
  previewUrl?: string | null;
}> {
  try {
    const headers = await getBearerHeader();
    if (!headers.Authorization) return { ok: false };
    const res = await fetch('/api/auth/send-welcome', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      body: JSON.stringify({
        recipientName: params?.recipientName,
        language: params?.language === 'ny' ? 'ny' : 'en',
      }),
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      mode?: 'smtp' | 'ethereal_free' | 'smtp_error' | 'not_configured';
      deliveredToInbox?: boolean;
      previewUrl?: string | null;
    };
    return {
      ok: Boolean(res.ok && json.ok),
      mode: json.mode,
      deliveredToInbox: Boolean(json.deliveredToInbox),
      previewUrl: json.previewUrl || null,
    };
  } catch {
    return { ok: false };
  }
}

export async function fetchAdminAuthEmailTemplates(): Promise<{
  ok: boolean;
  templates: AuthEmailTemplatesConfig;
  smtpConfigured: boolean;
  fromAddress: string;
  error?: string;
}> {
  try {
    const headers = await getBearerHeader();
    if (!headers.Authorization) {
      return {
        ok: false,
        templates: { ...DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS },
        smtpConfigured: false,
        fromAddress: 'LOWERVIBE <no-reply@lowervibe.fm>',
        error: 'Admin sign-in required.',
      };
    }
    const res = await fetch('/api/admin/auth-email-templates', {
      headers,
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      templates?: AuthEmailTemplatesConfig;
      smtpConfigured?: boolean;
      fromAddress?: string;
      error?: string;
    };
    if (!res.ok || !json.ok || !json.templates) {
      return {
        ok: false,
        templates: { ...DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS },
        smtpConfigured: false,
        fromAddress: 'LOWERVIBE <no-reply@lowervibe.fm>',
        error: json.error || 'Could not load auth email templates.',
      };
    }
    return {
      ok: true,
      templates: json.templates,
      smtpConfigured: Boolean(json.smtpConfigured),
      fromAddress: json.fromAddress || 'LOWERVIBE <no-reply@lowervibe.fm>',
    };
  } catch (err) {
    return {
      ok: false,
      templates: { ...DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS },
      smtpConfigured: false,
      fromAddress: 'LOWERVIBE <no-reply@lowervibe.fm>',
      error: err instanceof Error ? err.message : 'Unable to reach email template endpoint.',
    };
  }
}

export async function saveAdminAuthEmailTemplates(
  templates: AuthEmailTemplatesConfig
): Promise<{ ok: boolean; templates?: AuthEmailTemplatesConfig; error?: string }> {
  try {
    const headers = await getBearerHeader();
    if (!headers.Authorization) {
      return { ok: false, error: 'Admin sign-in required.' };
    }
    const res = await fetch('/api/admin/auth-email-templates', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      body: JSON.stringify({ templates }),
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      templates?: AuthEmailTemplatesConfig;
      error?: string;
    };
    if (!res.ok || !json.ok || !json.templates) {
      return { ok: false, error: json.error || 'Could not save auth email templates.' };
    }
    return { ok: true, templates: json.templates };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to save auth email templates.',
    };
  }
}

export async function fetchAdminSmtpSettings(): Promise<AdminSmtpSettingsStatus> {
  try {
    const headers = await getBearerHeader();
    if (!headers.Authorization) {
      return {
        ok: false,
        configured: false,
        source: 'none',
        host: '',
        port: 465,
        userMasked: '',
        fromAddress: 'LOWERVIBE <no-reply@lowervibe.fm>',
        error: 'Admin sign-in required.',
      };
    }
    const res = await fetch('/api/admin/smtp-settings', { headers });
    const json = (await res.json().catch(() => ({}))) as Partial<AdminSmtpSettingsStatus>;
    if (!res.ok || !json.ok) {
      return {
        ok: false,
        configured: false,
        source: 'none',
        host: '',
        port: 465,
        userMasked: '',
        fromAddress: 'LOWERVIBE <no-reply@lowervibe.fm>',
        error: json.error || 'Unable to load SMTP settings.',
      };
    }
    return {
      ok: true,
      configured: Boolean(json.configured),
      source: json.source || 'none',
      host: json.host || '',
      port: json.port || 465,
      userMasked: json.userMasked || '',
      fromAddress: json.fromAddress || 'LOWERVIBE <no-reply@lowervibe.fm>',
      verifiedAt: json.verifiedAt || null,
      lastError: json.lastError || null,
      lastSuccessAt: json.lastSuccessAt || null,
      recentDeliveryLogs: Array.isArray(json.recentDeliveryLogs) ? json.recentDeliveryLogs : [],
    };
  } catch (err) {
    return {
      ok: false,
      configured: false,
      source: 'none',
      host: '',
      port: 465,
      userMasked: '',
      fromAddress: 'LOWERVIBE <no-reply@lowervibe.fm>',
      error: err instanceof Error ? err.message : 'Failed to fetch SMTP settings.',
    };
  }
}

export async function saveAdminSmtpSettings(params: {
  host: string;
  port: number;
  user: string;
  pass: string;
  fromAddress?: string;
}): Promise<{
  ok: boolean;
  verified?: boolean;
  userMasked?: string;
  fromAddress?: string;
  error?: string;
}> {
  try {
    const headers = await getBearerHeader();
    if (!headers.Authorization) {
      return { ok: false, error: 'Admin sign-in required.' };
    }
    const res = await fetch('/api/admin/smtp-settings', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      body: JSON.stringify(params),
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      verified?: boolean;
      userMasked?: string;
      fromAddress?: string;
      error?: string;
    };
    if (!res.ok || !json.ok) {
      return { ok: false, verified: false, error: json.error || 'SMTP verification failed.' };
    }
    return {
      ok: true,
      verified: Boolean(json.verified),
      userMasked: json.userMasked,
      fromAddress: json.fromAddress,
    };
  } catch (err) {
    return {
      ok: false,
      verified: false,
      error: err instanceof Error ? err.message : 'Unable to save SMTP credentials.',
    };
  }
}

export async function clearAdminSmtpSettings(): Promise<{ ok: boolean; error?: string }> {
  try {
    const headers = await getBearerHeader();
    if (!headers.Authorization) return { ok: false, error: 'Admin sign-in required.' };
    const res = await fetch('/api/admin/smtp-settings', { method: 'DELETE', headers });
    const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    return { ok: Boolean(res.ok && json.ok), error: json.error };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to clear SMTP settings.' };
  }
}

export async function sendAdminSmtpTest(params: {
  to: string;
  templateId: LowervibeEmailTemplateId;
  language?: 'en' | 'ny';
}): Promise<{
  ok: boolean;
  deliveredToGmail?: boolean;
  mode?: string;
  messageId?: string | null;
  error?: string | null;
}> {
  try {
    const headers = await getBearerHeader();
    if (!headers.Authorization) {
      return { ok: false, error: 'Admin sign-in required.' };
    }
    const res = await fetch('/api/admin/smtp-test', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      body: JSON.stringify(params),
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      deliveredToGmail?: boolean;
      mode?: string;
      messageId?: string | null;
      error?: string | null;
    };
    return {
      ok: Boolean(res.ok && json.ok),
      deliveredToGmail: Boolean(json.deliveredToGmail),
      mode: json.mode,
      messageId: json.messageId || null,
      error: json.error || (res.ok ? null : 'Real SMTP test failed.'),
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'SMTP test failed.' };
  }
}

export async function fetchAdminReminderEmailStatus(): Promise<ReminderEmailsAdminStatus> {
  try {
    const headers = await getBearerHeader();
    if (!headers.Authorization) {
      return {
        ok: false,
        smtpConfigured: false,
        trackedUsers: 0,
        optedInCount: 0,
        eligibleNow: 0,
        inactivityHours: 72,
        cooldownHours: 120,
        lastRunAt: null,
        lastRunSentCount: 0,
        totalSentCount: 0,
        error: 'Admin sign-in required.',
      };
    }
    const res = await fetch('/api/admin/reminder-emails', { headers });
    const json = (await res.json().catch(() => ({}))) as Partial<ReminderEmailsAdminStatus>;
    if (!res.ok || !json.ok) {
      return {
        ok: false,
        smtpConfigured: false,
        trackedUsers: 0,
        optedInCount: 0,
        eligibleNow: 0,
        inactivityHours: 72,
        cooldownHours: 120,
        lastRunAt: null,
        lastRunSentCount: 0,
        totalSentCount: 0,
        error: json.error || 'Unable to load reminder status.',
      };
    }
    return json as ReminderEmailsAdminStatus;
  } catch (err) {
    return {
      ok: false,
      smtpConfigured: false,
      trackedUsers: 0,
      optedInCount: 0,
      eligibleNow: 0,
      inactivityHours: 72,
      cooldownHours: 120,
      lastRunAt: null,
      lastRunSentCount: 0,
      totalSentCount: 0,
      error: err instanceof Error ? err.message : 'Unable to load reminder status.',
    };
  }
}

export async function runAdminReminderEmails(params?: {
  force?: boolean;
  testTo?: string;
  language?: 'en' | 'ny';
}): Promise<{ ok: boolean; sent?: number; checked?: number; errors?: number; error?: string | null }> {
  try {
    const headers = await getBearerHeader();
    if (!headers.Authorization) {
      return { ok: false, error: 'Admin sign-in required.' };
    }
    const res = await fetch('/api/admin/reminder-emails/run', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      body: JSON.stringify(params || {}),
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      sent?: number;
      checked?: number;
      errors?: number;
      error?: string | null;
      reason?: string;
    };
    return {
      ok: Boolean(res.ok && json.ok),
      sent: json.sent,
      checked: json.checked,
      errors: json.errors,
      error: json.error || json.reason || null,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Reminder dispatch failed.' };
  }
}

export function buildGmailComposeLink(toEmail: string, rendered: RenderedLowervibeEmail): string {
  const params = new URLSearchParams({
    view: 'cm',
    fs: '1',
    to: toEmail || '',
    su: rendered.subject,
    body: rendered.text.slice(0, 1800),
  });
  return `https://mail.google.com/mail/?${params.toString()}`;
}
