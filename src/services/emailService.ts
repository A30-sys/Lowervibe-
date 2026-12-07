import { auth } from './firebase';
import type {
  AuthEmailTemplatesConfig,
  LowervibeEmailTemplateInput,
  RenderedLowervibeEmail,
} from '../utils/emailTemplates';
import {
  DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS,
  renderLowervibeEmail,
} from '../utils/emailTemplates';

export interface EmailDispatchResult {
  ok: boolean;
  mode?: 'smtp' | 'ethereal_free' | 'mailto_fallback';
  previewUrl?: string | null;
  rendered?: RenderedLowervibeEmail;
  error?: string;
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
      mode?: 'smtp' | 'ethereal_free';
      previewUrl?: string | null;
      rendered?: RenderedLowervibeEmail;
      error?: string;
    };

    if (!res.ok || !json.ok) {
      return {
        ok: false,
        error: json.error || 'Could not dispatch service email.',
        rendered: json.rendered || localRendered,
      };
    }

    return {
      ok: true,
      mode: json.mode || 'ethereal_free',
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
  mode?: 'smtp' | 'ethereal_free';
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
      mode?: 'smtp' | 'ethereal_free';
      previewUrl?: string | null;
      error?: string;
    };
    if (!res.ok || !json.ok) {
      return { ok: false, error: json.error || 'Could not send verification code email.' };
    }
    return {
      ok: true,
      mode: json.mode || 'ethereal_free',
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
}): Promise<{ ok: boolean; mode?: 'smtp' | 'ethereal_free'; previewUrl?: string | null }> {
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
      mode?: 'smtp' | 'ethereal_free';
      previewUrl?: string | null;
    };
    return {
      ok: Boolean(res.ok && json.ok),
      mode: json.mode,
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
