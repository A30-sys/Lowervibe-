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
  isStaticHostOffline?: boolean;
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
  isStaticHostOffline?: boolean;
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
  isStaticHostOffline?: boolean;
  error?: string;
}

const DEVICE_SIG_STORAGE_KEY = 'lowervibe_device_sig_v1';
const LAST_HEARTBEAT_KEY = 'lowervibe_last_heartbeat_at_v1';
const CUSTOM_API_BASE_KEY = 'lowervibe_api_base_url_v1';

export function normalizeBackendApiBase(raw: string | undefined | null): string {
  const clean = String(raw || '').trim().replace(/\/+$/, '');
  if (!clean) return '';
  if (!/^https?:\/\/.+/i.test(clean)) return '';
  return clean;
}

export function getSavedEmailBackendUrl(): string {
  try {
    const saved = normalizeBackendApiBase(localStorage.getItem(CUSTOM_API_BASE_KEY));
    if (saved) return saved;
  } catch {}
  const envApi = normalizeBackendApiBase(import.meta.env.VITE_API_BASE_URL as string | undefined);
  if (envApi) return envApi;
  return normalizeBackendApiBase(import.meta.env.VITE_REMOTE_MEDIA_SERVER_URL as string | undefined);
}

export function setSavedEmailBackendUrl(rawUrl: string): string {
  const normalized = normalizeBackendApiBase(rawUrl);
  try {
    if (normalized) {
      localStorage.setItem(CUSTOM_API_BASE_KEY, normalized);
    } else {
      localStorage.removeItem(CUSTOM_API_BASE_KEY);
    }
  } catch {}
  return normalized;
}

export interface ApiJsonResponse<T> {
  ok: boolean;
  status: number;
  data: T | null;
  isStaticHostOffline?: boolean;
  error?: string;
}

async function fetchEmailApiJson<T>(
  path: string,
  init?: RequestInit
): Promise<ApiJsonResponse<T>> {
  const tryEndpoint = async (url: string): Promise<{
    isHtmlFallback?: boolean;
    status: number;
    ok: boolean;
    data: T | null;
  }> => {
    const res = await fetch(url, init);
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('text/html') || contentType.includes('application/xhtml')) {
      return { isHtmlFallback: true, status: res.status, ok: false, data: null };
    }
    try {
      const data = (await res.json()) as T;
      return { status: res.status, ok: res.ok, data };
    } catch {
      return { status: res.status, ok: false, data: null };
    }
  };

  const remoteBase = getSavedEmailBackendUrl();
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;

  try {
    if (remoteBase) {
      const remoteUrl = `${remoteBase}${normalizedPath}`;
      try {
        const remote = await tryEndpoint(remoteUrl);
        if (!remote.isHtmlFallback && remote.data !== null) {
          return { ok: remote.ok, status: remote.status, data: remote.data };
        }
      } catch {
        // Remote endpoint unreachable or CORS-blocked; try same-origin fallback before returning error
      }
    }

    const primary = await tryEndpoint(normalizedPath);
    if (!primary.isHtmlFallback && primary.data !== null) {
      return { ok: primary.ok, status: primary.status, data: primary.data };
    }

    if (primary.isHtmlFallback) {
      return {
        ok: false,
        status: 503,
        data: null,
        isStaticHostOffline: true,
        error: remoteBase
          ? `Could not reach /api on your saved backend (${remoteBase}). Verify the server is running and allows CORS from this site.`
          : 'Email server (/api) is not active on static Firebase Hosting alone. Run your Node server (npm start) or connect your Backend Server URL in Admin Portal -> Automatic Email Delivery.',
      };
    }

    return {
      ok: false,
      status: primary.status,
      data: null,
      error: 'Server returned an unreadable response.',
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: err instanceof Error ? err.message : 'Unable to reach email server.',
    };
  }
}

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
  backendReachable: boolean;
  source: 'env' | 'saved' | 'none';
}> {
  const result = await fetchEmailApiJson<{
    ok?: boolean;
    smtpConfigured?: boolean;
    source?: 'env' | 'saved' | 'none';
  }>('/api/auth/email-status');
  if (!result.data) {
    return { smtpConfigured: false, backendReachable: false, source: 'none' };
  }
  return {
    smtpConfigured: Boolean(result.data.smtpConfigured),
    backendReachable: Boolean(result.ok && result.data.ok),
    source: result.data.source || 'none',
  };
}

export async function triggerLoginDetector(params?: {
  recipientName?: string;
  loginMethod?: string;
  language?: 'en';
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
  isStaticHostOffline?: boolean;
}> {
  try {
    const headers = await getBearerHeader();
    if (!headers.Authorization) return { ok: false };
    const device = getDeviceDetectorInfo();
    const res = await fetchEmailApiJson<{
      ok?: boolean;
      isNewDevice?: boolean;
      deviceLabel?: string;
      locationLabel?: string;
      emailSent?: boolean;
      emailMode?: string;
      emailError?: string | null;
      previewUrl?: string | null;
    }>('/api/auth/login-alert', {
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
        language: 'en',
        forceTest: Boolean(params?.forceTest),
      }),
    });
    const json = res.data || {};
    return {
      ok: Boolean(res.ok && json.ok),
      isNewDevice: json.isNewDevice,
      deviceLabel: json.deviceLabel || device.deviceLabel,
      locationLabel: json.locationLabel,
      emailSent: json.emailSent,
      emailMode: json.emailMode,
      emailError: json.emailError || res.error || null,
      previewUrl: json.previewUrl || null,
      isStaticHostOffline: res.isStaticHostOffline,
    };
  } catch {
    return { ok: false };
  }
}

export async function sendActivityHeartbeat(params: {
  displayName?: string;
  language?: 'en';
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
    await fetchEmailApiJson('/api/user/activity-heartbeat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      body: JSON.stringify({
        displayName: params.displayName,
        language: 'en',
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
    const res = await fetchEmailApiJson<{ ok?: boolean; rendered?: RenderedLowervibeEmail }>(
      '/api/email/preview',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(await getBearerHeader()),
        },
        body: JSON.stringify({ origin: localOrigin, ...payload }),
      }
    );
    if (res.ok && res.data?.ok && res.data.rendered?.html) {
      return res.data.rendered;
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

    const res = await fetchEmailApiJson<{
      ok?: boolean;
      mode?: 'smtp' | 'ethereal_free' | 'smtp_error' | 'not_configured';
      deliveredToInbox?: boolean;
      previewUrl?: string | null;
      rendered?: RenderedLowervibeEmail;
      error?: string;
    }>('/api/email/send-template', {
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

    const json = res.data || {};
    if (!res.ok || !json.ok) {
      return {
        ok: false,
        mode: json.mode,
        isStaticHostOffline: res.isStaticHostOffline,
        error: json.error || res.error || 'Could not dispatch service email.',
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
  language?: 'en';
}): Promise<{
  ok: boolean;
  mode?: 'smtp' | 'ethereal_free' | 'smtp_error' | 'not_configured';
  deliveredToInbox?: boolean;
  previewUrl?: string | null;
  isStaticHostOffline?: boolean;
  error?: string;
}> {
  try {
    const res = await fetchEmailApiJson<{
      ok?: boolean;
      mode?: 'smtp' | 'ethereal_free' | 'smtp_error' | 'not_configured';
      deliveredToInbox?: boolean;
      previewUrl?: string | null;
      error?: string;
    }>('/api/auth/send-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: params.email.trim(),
        recipientName: params.recipientName?.trim(),
        language: 'en',
      }),
    });
    const json = res.data || {};
    if (!res.ok || !json.ok) {
      return {
        ok: false,
        mode: json.mode,
        isStaticHostOffline: res.isStaticHostOffline,
        error: json.error || res.error || 'Could not send verification code email.',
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
}): Promise<{ ok: boolean; verified: boolean; isStaticHostOffline?: boolean; error?: string }> {
  try {
    const res = await fetchEmailApiJson<{
      ok?: boolean;
      verified?: boolean;
      error?: string;
    }>('/api/auth/verify-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: params.email.trim(),
        code: params.code.trim(),
      }),
    });
    const json = res.data || {};
    if (!res.ok || !json.ok || !json.verified) {
      return {
        ok: false,
        verified: false,
        isStaticHostOffline: res.isStaticHostOffline,
        error: json.error || res.error || 'Invalid or expired verification code.',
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
  language?: 'en';
}): Promise<{
  ok: boolean;
  mode?: 'smtp' | 'ethereal_free' | 'smtp_error' | 'not_configured';
  deliveredToInbox?: boolean;
  previewUrl?: string | null;
}> {
  try {
    const headers = await getBearerHeader();
    if (!headers.Authorization) return { ok: false };
    const res = await fetchEmailApiJson<{
      ok?: boolean;
      mode?: 'smtp' | 'ethereal_free' | 'smtp_error' | 'not_configured';
      deliveredToInbox?: boolean;
      previewUrl?: string | null;
    }>('/api/auth/send-welcome', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      body: JSON.stringify({
        recipientName: params?.recipientName,
        language: 'en',
      }),
    });
    const json = res.data || {};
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

export async function sendPasswordResetNoticeEmail(params: {
  email: string;
  language?: 'en';
}): Promise<void> {
  try {
    await fetchEmailApiJson('/api/auth/send-password-reset-notice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: params.email.trim().toLowerCase(),
        language: 'en',
      }),
    });
  } catch {}
}

export async function fetchAdminAuthEmailTemplates(): Promise<{
  ok: boolean;
  templates: AuthEmailTemplatesConfig;
  smtpConfigured: boolean;
  fromAddress: string;
  isStaticHostOffline?: boolean;
  error?: string;
}> {
  try {
    const headers = await getBearerHeader();
    if (!headers.Authorization) {
      return {
        ok: false,
        templates: { ...DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS },
        smtpConfigured: false,
        fromAddress: 'LOWERVIBE <no-reply@lowervibemusic.web.app>',
        error: 'Admin sign-in required.',
      };
    }
    const res = await fetchEmailApiJson<{
      ok?: boolean;
      templates?: AuthEmailTemplatesConfig;
      smtpConfigured?: boolean;
      fromAddress?: string;
      error?: string;
    }>('/api/admin/auth-email-templates', {
      headers,
    });
    const json = res.data || {};
    if (!res.ok || !json.ok || !json.templates) {
      return {
        ok: false,
        templates: { ...DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS },
        smtpConfigured: false,
        fromAddress: 'LOWERVIBE <no-reply@lowervibemusic.web.app>',
        isStaticHostOffline: res.isStaticHostOffline,
        error: json.error || res.error || 'Could not load auth email templates.',
      };
    }
    return {
      ok: true,
      templates: json.templates,
      smtpConfigured: Boolean(json.smtpConfigured),
      fromAddress: json.fromAddress || 'LOWERVIBE <no-reply@lowervibemusic.web.app>',
    };
  } catch (err) {
    return {
      ok: false,
      templates: { ...DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS },
      smtpConfigured: false,
      fromAddress: 'LOWERVIBE <no-reply@lowervibemusic.web.app>',
      error: err instanceof Error ? err.message : 'Unable to reach email template endpoint.',
    };
  }
}

export async function saveAdminAuthEmailTemplates(
  templates: AuthEmailTemplatesConfig
): Promise<{
  ok: boolean;
  templates?: AuthEmailTemplatesConfig;
  isStaticHostOffline?: boolean;
  error?: string;
}> {
  try {
    const headers = await getBearerHeader();
    if (!headers.Authorization) {
      return { ok: false, error: 'Admin sign-in required.' };
    }
    const res = await fetchEmailApiJson<{
      ok?: boolean;
      templates?: AuthEmailTemplatesConfig;
      error?: string;
    }>('/api/admin/auth-email-templates', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      body: JSON.stringify({ templates }),
    });
    const json = res.data || {};
    if (!res.ok || !json.ok || !json.templates) {
      return {
        ok: false,
        isStaticHostOffline: res.isStaticHostOffline,
        error: json.error || res.error || 'Could not save auth email templates.',
      };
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
        fromAddress: 'LOWERVIBE <no-reply@lowervibemusic.web.app>',
        error: 'Admin sign-in required.',
      };
    }
    const res = await fetchEmailApiJson<Partial<AdminSmtpSettingsStatus>>(
      '/api/admin/smtp-settings',
      { headers }
    );
    const json = res.data || {};
    if (!res.ok || !json.ok) {
      return {
        ok: false,
        configured: false,
        source: 'none',
        host: '',
        port: 465,
        userMasked: '',
        fromAddress: 'LOWERVIBE <no-reply@lowervibemusic.web.app>',
        isStaticHostOffline: res.isStaticHostOffline,
        error: json.error || res.error || 'Unable to load SMTP settings.',
      };
    }
    return {
      ok: true,
      configured: Boolean(json.configured),
      source: json.source || 'none',
      host: json.host || '',
      port: json.port || 465,
      userMasked: json.userMasked || '',
      fromAddress: json.fromAddress || 'LOWERVIBE <no-reply@lowervibemusic.web.app>',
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
      fromAddress: 'LOWERVIBE <no-reply@lowervibemusic.web.app>',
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
  isStaticHostOffline?: boolean;
  error?: string;
}> {
  try {
    const headers = await getBearerHeader();
    if (!headers.Authorization) {
      return { ok: false, error: 'Admin sign-in required.' };
    }
    const res = await fetchEmailApiJson<{
      ok?: boolean;
      verified?: boolean;
      userMasked?: string;
      fromAddress?: string;
      error?: string;
    }>('/api/admin/smtp-settings', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      body: JSON.stringify(params),
    });
    const json = res.data || {};
    if (!res.ok || !json.ok) {
      return {
        ok: false,
        verified: false,
        isStaticHostOffline: res.isStaticHostOffline,
        error: json.error || res.error || 'SMTP verification failed.',
      };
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
    const res = await fetchEmailApiJson<{ ok?: boolean; error?: string }>(
      '/api/admin/smtp-settings',
      { method: 'DELETE', headers }
    );
    const json = res.data || {};
    return { ok: Boolean(res.ok && json.ok), error: json.error || res.error };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to clear SMTP settings.' };
  }
}

export async function sendAdminSmtpTest(params: {
  to: string;
  templateId: LowervibeEmailTemplateId;
  language?: 'en';
}): Promise<{
  ok: boolean;
  deliveredToGmail?: boolean;
  mode?: string;
  messageId?: string | null;
  isStaticHostOffline?: boolean;
  error?: string | null;
}> {
  try {
    const headers = await getBearerHeader();
    if (!headers.Authorization) {
      return { ok: false, error: 'Admin sign-in required.' };
    }
    const res = await fetchEmailApiJson<{
      ok?: boolean;
      deliveredToGmail?: boolean;
      mode?: string;
      messageId?: string | null;
      error?: string | null;
    }>('/api/admin/smtp-test', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      body: JSON.stringify(params),
    });
    const json = res.data || {};
    return {
      ok: Boolean(res.ok && json.ok),
      deliveredToGmail: Boolean(json.deliveredToGmail),
      mode: json.mode,
      messageId: json.messageId || null,
      isStaticHostOffline: res.isStaticHostOffline,
      error: json.error || res.error || (res.ok ? null : 'Real SMTP test failed.'),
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
    const res = await fetchEmailApiJson<Partial<ReminderEmailsAdminStatus>>(
      '/api/admin/reminder-emails',
      { headers }
    );
    const json = res.data || {};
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
        isStaticHostOffline: res.isStaticHostOffline,
        error: json.error || res.error || 'Unable to load reminder status.',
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
  language?: 'en';
}): Promise<{
  ok: boolean;
  sent?: number;
  checked?: number;
  errors?: number;
  isStaticHostOffline?: boolean;
  error?: string | null;
}> {
  try {
    const headers = await getBearerHeader();
    if (!headers.Authorization) {
      return { ok: false, error: 'Admin sign-in required.' };
    }
    const res = await fetchEmailApiJson<{
      ok?: boolean;
      sent?: number;
      checked?: number;
      errors?: number;
      error?: string | null;
      reason?: string;
    }>('/api/admin/reminder-emails/run', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      body: JSON.stringify(params || {}),
    });
    const json = res.data || {};
    return {
      ok: Boolean(res.ok && json.ok),
      sent: json.sent,
      checked: json.checked,
      errors: json.errors,
      isStaticHostOffline: res.isStaticHostOffline,
      error: json.error || json.reason || res.error || null,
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
