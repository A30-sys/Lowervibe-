import 'dotenv/config';
import { GoogleGenAI } from '@google/genai';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import nodemailer from 'nodemailer';
import path from 'path';
import { fileURLToPath } from 'url';
import zlib from 'zlib';
import * as webpush from 'web-push';
import {
  DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS,
  renderLowervibeEmail,
  sanitizeAuthEmailTemplatesConfig,
  type AuthEmailTemplateId,
  type AuthEmailTemplatesConfig,
  type LowervibeEmailTemplateId,
  type LowervibeEmailTemplateInput,
} from './server/emailTemplates.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let sharedGeminiClient: GoogleGenAI | null = null;
let sharedGeminiKey = '';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
  if (!apiKey) return null;
  if (!sharedGeminiClient || sharedGeminiKey !== apiKey) {
    sharedGeminiKey = apiKey;
    sharedGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return sharedGeminiClient;
}

function readCliArg(flagNames: string[]): string | undefined {
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    for (const flag of flagNames) {
      if (token === flag && i + 1 < argv.length) return argv[i + 1];
      if (token.startsWith(`${flag}=`)) return token.slice(flag.length + 1);
    }
  }
  return undefined;
}

const isProduction = process.env.NODE_ENV === 'production';
const parsedPort = parseInt(readCliArg(['--port', '-p']) || process.env.PORT || '3000', 10);
const PORT = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 3000;
const HOST = readCliArg(['--host']) || '0.0.0.0';

const MEDIA_DIR = path.resolve(__dirname, '.lowervibe_media');
const MEDIA_PARTS_DIR = path.resolve(MEDIA_DIR, '.parts');
fs.mkdirSync(MEDIA_PARTS_DIR, { recursive: true });

const LEDGER_DIR = path.resolve(__dirname, '.lowervibe_ledger');
fs.mkdirSync(LEDGER_DIR, { recursive: true });

const APPROVAL_LEDGER_PATH = path.join(LEDGER_DIR, 'approval_tokens.json');
const VERIFICATION_LEDGER_PATH = path.join(LEDGER_DIR, 'verification_tokens.json');
const PAYOUT_LEDGER_PATH = path.join(LEDGER_DIR, 'payout_tokens.json');
const SYNC_LEDGER_PATH = path.join(LEDGER_DIR, 'sync_events.json');
const ANALYTICS_LEDGER_PATH = path.join(LEDGER_DIR, 'analytics_events.json');
const PLAYS_LEDGER_PATH = path.join(LEDGER_DIR, 'plays_ledger.json');
const TRACK_SEO_CACHE_PATH = path.join(LEDGER_DIR, 'public_track_seo_cache.json');
const AUTH_EMAIL_TEMPLATES_PATH = path.join(LEDGER_DIR, 'auth_email_templates.json');
const SMTP_CONFIG_PATH = path.join(LEDGER_DIR, 'smtp_config.enc.json');
const LOGIN_DEVICES_PATH = path.join(LEDGER_DIR, 'login_devices.json');
const REMINDER_USERS_PATH = path.join(LEDGER_DIR, 'reminder_users.json');
const EMAIL_DELIVERY_LOG_PATH = path.join(LEDGER_DIR, 'email_delivery_logs.json');
const VAPID_KEYS_PATH = path.join(LEDGER_DIR, 'vapid_keys.json');
const PUSH_SUBSCRIPTIONS_PATH = path.join(LEDGER_DIR, 'push_subscriptions.json');
const SIGNING_KEY_PATH = path.join(LEDGER_DIR, '.server_signing_key');

const PRIMARY_ADMIN_EMAIL = 'odulamw@gmail.com';

let FIREBASE_API_KEY = '';
let FIREBASE_PROJECT_ID = 'lowervibemusic';
let FIRESTORE_DATABASE_ID = 'ai-studio-lowervibe-b2e45d28-38e1-4e03-bbe9-11eddd11a756';
try {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const parsedCfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    if (parsedCfg.apiKey) FIREBASE_API_KEY = parsedCfg.apiKey;
    if (parsedCfg.projectId) FIREBASE_PROJECT_ID = parsedCfg.projectId;
    if (parsedCfg.firestoreDatabaseId) FIRESTORE_DATABASE_ID = parsedCfg.firestoreDatabaseId;
  }
} catch {}

function getServerSigningSecret(): string {
  const envSecret = process.env.PAYOUT_TOKEN_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) return envSecret;
  try {
    if (fs.existsSync(SIGNING_KEY_PATH)) {
      const existing = fs.readFileSync(SIGNING_KEY_PATH, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SIGNING_KEY_PATH, generated, { mode: 0o600 });
    return generated;
  } catch {
    return crypto.createHash('sha256').update(`${FIREBASE_PROJECT_ID}:${FIRESTORE_DATABASE_ID}`).digest('hex');
  }
}

const SERVER_SIGNING_SECRET = getServerSigningSecret();

function readJsonArray<T>(filePath: string): T[] {
  try {
    if (!fs.existsSync(filePath)) return [];
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeJsonArray<T>(filePath: string, rows: T[]) {
  try {
    const tmpPath = `${filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(rows, null, 2));
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    console.warn('[LOWERVIBE] Failed to persist ledger file:', err);
  }
}

const MAX_SEO_CACHE_ENTRIES = 5000;

function setBoundedMapEntry<K, V>(map: Map<K, V>, key: K, value: V, maxEntries: number = MAX_SEO_CACHE_ENTRIES) {
  if (map.has(key)) {
    map.delete(key);
  } else if (map.size >= maxEntries) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) {
      map.delete(oldestKey);
    }
  }
  map.set(key, value);
}

function createBufferedJsonRingBuffer<T>(filePath: string, maxItems: number, flushIntervalMs: number = 3000) {
  let buffer: T[] = readJsonArray<T>(filePath).slice(0, maxItems);
  let dirty = false;
  let flushing = false;
  let flushTimer: NodeJS.Timeout | null = null;

  const flush = async () => {
    if (!dirty || flushing) return;
    flushing = true;
    dirty = false;
    const snapshot = buffer.slice(0, maxItems);
    const tmpPath = `${filePath}.${process.pid}.tmp`;
    try {
      await fs.promises.writeFile(tmpPath, JSON.stringify(snapshot));
      await fs.promises.rename(tmpPath, filePath);
    } catch (err) {
      console.warn('[LOWERVIBE] Async buffered ledger flush failed:', err);
    } finally {
      flushing = false;
      if (dirty) {
        scheduleFlush();
      }
    }
  };

  const scheduleFlush = () => {
    if (flushTimer) return;
    flushTimer = setTimeout(() => {
      flushTimer = null;
      void flush();
    }, flushIntervalMs);
    if (typeof flushTimer.unref === 'function') {
      flushTimer.unref();
    }
  };

  return {
    push(item: T) {
      buffer.unshift(item);
      if (buffer.length > maxItems) {
        buffer.length = maxItems;
      }
      dirty = true;
      scheduleFlush();
    },
    getAll(): T[] {
      return buffer;
    },
  };
}

const syncEventRing = createBufferedJsonRingBuffer<Record<string, unknown>>(SYNC_LEDGER_PATH, 1500, 3000);
const analyticsEventRing = createBufferedJsonRingBuffer<Record<string, unknown>>(ANALYTICS_LEDGER_PATH, 2000, 3000);

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  isGoogleProvider: boolean;
  idToken: string;
}

function decodeJwtSignInProvider(idToken: string): string {
  try {
    const parts = idToken.split('.');
    if (parts.length < 2) return '';
    const payloadJson = Buffer.from(parts[1], 'base64url').toString('utf8');
    const parsed = JSON.parse(payloadJson) as { firebase?: { sign_in_provider?: string } };
    return String(parsed.firebase?.sign_in_provider || '').toLowerCase();
  } catch {
    return '';
  }
}

async function verifyFirebaseBearerToken(req: express.Request): Promise<VerifiedFirebaseUser | null> {
  const authHeader = req.header('authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match || !FIREBASE_API_KEY) return null;
  const idToken = match[1].trim();
  if (!idToken) return null;

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(FIREBASE_API_KEY)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
        providerUserInfo?: Array<{ providerId?: string }>;
      }>;
    };
    const u = json.users?.[0];
    if (!u?.localId) return null;
    const signInProvider = decodeJwtSignInProvider(idToken);
    const hasGoogleProviderInfo = Boolean(
      u.providerUserInfo?.some((p) => p.providerId === 'google.com')
    );
    return {
      uid: u.localId,
      email: (u.email || '').toLowerCase(),
      emailVerified: Boolean(u.emailVerified),
      isGoogleProvider: signInProvider === 'google.com' && hasGoogleProviderInfo,
      idToken,
    };
  } catch {
    return null;
  }
}

type FirestoreRestValue = {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  nullValue?: null;
  timestampValue?: string;
  arrayValue?: { values?: FirestoreRestValue[] };
  mapValue?: { fields?: Record<string, FirestoreRestValue> };
};

function decodeFirestoreValue(val?: FirestoreRestValue): unknown {
  if (!val) return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('nullValue' in val) return null;
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) {
    return (val.arrayValue?.values || []).map((v) => decodeFirestoreValue(v));
  }
  if ('mapValue' in val) {
    return decodeFirestoreFields(val.mapValue?.fields);
  }
  return undefined;
}

function decodeFirestoreFields(fields?: Record<string, FirestoreRestValue>): Record<string, any> {
  const out: Record<string, any> = {};
  if (!fields) return out;
  for (const [k, v] of Object.entries(fields)) {
    out[k] = decodeFirestoreValue(v);
  }
  return out;
}

function encodeFirestoreValue(val: unknown): FirestoreRestValue {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    if (Number.isInteger(val)) return { integerValue: String(val) };
    return { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((item) => encodeFirestoreValue(item)) } };
  }
  if (typeof val === 'object') {
    return { mapValue: { fields: encodeFirestoreFields(val as Record<string, unknown>) } };
  }
  return { stringValue: String(val) };
}

function encodeFirestoreFields(obj: Record<string, unknown>): Record<string, FirestoreRestValue> {
  const fields: Record<string, FirestoreRestValue> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      fields[k] = encodeFirestoreValue(v);
    }
  }
  return fields;
}

async function firestoreCreateDocRest(
  collectionId: string,
  docId: string,
  data: Record<string, unknown>,
  idToken: string
): Promise<boolean> {
  try {
    const res = await fetch(
      `${getFirestoreBaseUrl()}/${encodeURIComponent(collectionId)}/${encodeURIComponent(docId)}?currentDocument.exists=false`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ fields: encodeFirestoreFields(data) }),
        signal: AbortSignal.timeout(4000),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

async function firestoreSetDocRest(
  docPath: string,
  data: Record<string, unknown>,
  idToken: string
): Promise<boolean> {
  try {
    const res = await fetch(`${getFirestoreBaseUrl()}/${docPath}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ fields: encodeFirestoreFields(data) }),
      signal: AbortSignal.timeout(5000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function firestoreIncrementFieldsRest(
  writes: Array<{ collection: string; docId: string; increments: Record<string, number> }>,
  idToken: string
): Promise<boolean> {
  try {
    const docBase = `projects/${FIREBASE_PROJECT_ID}/databases/${FIRESTORE_DATABASE_ID}/documents`;
    const commitWrites = writes.map((w) => ({
      transform: {
        document: `${docBase}/${w.collection}/${w.docId}`,
        fieldTransforms: Object.entries(w.increments).map(([fieldPath, amount]) => ({
          fieldPath,
          increment: { integerValue: String(Math.round(amount)) },
        })),
      },
    }));
    const res = await fetch(`${getFirestoreBaseUrl()}:commit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ writes: commitWrites }),
      signal: AbortSignal.timeout(4000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

function getFirestoreBaseUrl(): string {
  return `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/${FIRESTORE_DATABASE_ID}/documents`;
}

function withFirestoreApiKey(url: string, idToken?: string): string {
  if (idToken || !FIREBASE_API_KEY) return url;
  const separator = url.includes('?') ? '&' : '?';
  return `${url}${separator}key=${encodeURIComponent(FIREBASE_API_KEY)}`;
}

const DEMO_ARTIST_COMPACT_KEYS = new Set([
  'dontoliver',
  'zezekingston',
  'emkay',
  'artistdontoliver',
  'artistzezekingston',
  'artistemkay',
]);

function isExcludedDemoArtistRecord(artist: Record<string, any> | null | undefined): boolean {
  if (!artist) return false;
  const candidates = [artist.name, artist.slug, artist.id];
  return candidates.some((val) => {
    if (typeof val !== 'string') return false;
    const compact = val.toLowerCase().replace(/[^a-z0-9]/g, '');
    return DEMO_ARTIST_COMPACT_KEYS.has(compact);
  });
}

async function firestoreGetDocRest(docPath: string, idToken?: string): Promise<Record<string, any> | null> {
  try {
    const res = await fetch(withFirestoreApiKey(`${getFirestoreBaseUrl()}/${docPath}`, idToken), {
      headers: idToken ? { Authorization: `Bearer ${idToken}` } : {},
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      name?: string;
      fields?: Record<string, FirestoreRestValue>;
    };
    if (!json.fields) return null;
    const docId = json.name?.split('/').pop() || docPath.split('/').pop() || '';
    return { id: docId, ...decodeFirestoreFields(json.fields) };
  } catch {
    return null;
  }
}

async function firestoreQueryEqualsRest(
  collectionId: string,
  fieldPath: string,
  value: string,
  idToken?: string
): Promise<Array<Record<string, any>>> {
  try {
    const res = await fetch(withFirestoreApiKey(`${getFirestoreBaseUrl()}:runQuery`, idToken), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
      },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId }],
          where: {
            fieldFilter: {
              field: { fieldPath },
              op: 'EQUAL',
              value: { stringValue: value },
            },
          },
          limit: 500,
        },
      }),
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return [];
    const rows = (await res.json()) as Array<{
      document?: { name?: string; fields?: Record<string, FirestoreRestValue> };
    }>;
    return rows
      .filter((r) => Boolean(r.document?.fields))
      .map((r) => {
        const docId = r.document?.name?.split('/').pop() || '';
        return { id: docId, ...decodeFirestoreFields(r.document?.fields) };
      });
  } catch {
    return [];
  }
}

async function firestoreRunListQueryRest(
  collectionId: string,
  limitCount: number = 250
): Promise<Array<Record<string, any>>> {
  try {
    const res = await fetch(withFirestoreApiKey(`${getFirestoreBaseUrl()}:runQuery`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId }],
          limit: limitCount,
        },
      }),
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return [];
    const rows = (await res.json()) as Array<{
      document?: {
        name?: string;
        updateTime?: string;
        fields?: Record<string, FirestoreRestValue>;
      };
    }>;
    return rows
      .filter((r) => Boolean(r.document?.fields))
      .map((r) => {
        const docId = r.document?.name?.split('/').pop() || '';
        return {
          id: docId,
          __updateTime: r.document?.updateTime,
          ...decodeFirestoreFields(r.document?.fields),
        };
      });
  } catch {
    return [];
  }
}

const seoArtistCache = new Map<
  string,
  { expiresAt: number; artist: Record<string, any> | null; tracksCount: number }
>();

async function lookupPublicArtistForSeo(
  slugOrId: string
): Promise<{ artist: Record<string, any> | null; tracksCount: number }> {
  const cleanKey = slugOrId.trim();
  const cacheKey = cleanKey.toLowerCase();
  const cached = seoArtistCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { artist: cached.artist, tracksCount: cached.tracksCount };
  }

  let artist: Record<string, any> | null = await firestoreGetDocRest(`artists/${encodeURIComponent(cleanKey)}`);

  if (!artist) {
    const bySlug = await firestoreQueryEqualsRest('artists', 'slug', cleanKey);
    if (bySlug.length > 0) artist = bySlug[0];
  }

  if (!artist && cleanKey !== cacheKey) {
    const byLowerSlug = await firestoreQueryEqualsRest('artists', 'slug', cacheKey);
    if (byLowerSlug.length > 0) artist = byLowerSlug[0];
  }

  if (!artist) {
    const docs = await firestoreRunListQueryRest('artists', 200);
    artist =
      docs.find(
        (a) =>
          (typeof a.slug === 'string' && a.slug.toLowerCase() === cacheKey) ||
          String(a.id || '').toLowerCase() === cacheKey ||
          (typeof a.name === 'string' &&
            a.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') === cacheKey)
      ) || null;
  }

  if (isExcludedDemoArtistRecord(artist)) {
    artist = null;
  }

  let tracksCount = 0;
  if (artist?.id) {
    try {
      const artistTracks = await firestoreQueryEqualsRest('tracks', 'artistId', String(artist.id));
      tracksCount = artistTracks.filter((t) => !t.isDraft && !t.isDeranked).length;
    } catch {}
  }

  setBoundedMapEntry(seoArtistCache, cacheKey, {
    expiresAt: Date.now() + (artist ? 30_000 : 5_000),
    artist,
    tracksCount,
  });

  return { artist, tracksCount };
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeJsonLd(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

function isInternalOrLocalHost(hostHeader: string): boolean {
  const hostOnly = hostHeader.split(':')[0].trim().toLowerCase();
  return (
    !hostOnly ||
    hostOnly === 'localhost' ||
    hostOnly === '127.0.0.1' ||
    hostOnly === '0.0.0.0' ||
    hostOnly === '::1' ||
    hostOnly.endsWith('.local') ||
    hostOnly.endsWith('.internal')
  );
}

function resolveRequestOrigin(req: express.Request): string {
  const forwardedHost = (req.header('x-forwarded-host') || '').split(',')[0].trim();
  const rawHost = forwardedHost || (req.get('host') || '').trim();
  const protoHeader = (req.header('x-forwarded-proto') || '').split(',')[0].trim();
  const proto = protoHeader || req.protocol || 'https';
  if (rawHost && !isInternalOrLocalHost(rawHost)) {
    return `${proto}://${rawHost}`;
  }
  const configured = process.env.APP_URL?.trim().replace(/\/+$/, '');
  if (configured) return configured;
  return `${proto}://${rawHost || `localhost:${PORT}`}`;
}

function isSafePublicHttpUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      /^fe80:/i.test(host) ||
      /^fc00:/i.test(host) ||
      /^fd00:/i.test(host)
    ) {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

function toShareableSocialImageUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  const cldMatch = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(.+)$/i.exec(trimmed);
  if (!cldMatch) return trimmed;
  const prefix = cldMatch[1];
  let rest = cldMatch[2];
  if (!/^f_(?:jpg|jpeg|png)/i.test(rest)) {
    rest = `f_jpg,q_90,w_1200,h_1200,c_limit/${rest}`;
  }
  rest = rest.replace(/\.(?:webp|avif)(\?.*)?$/i, '.jpg$1');
  return `${prefix}${rest}`;
}

function inferImageMimeType(imageUrl: string, fallback: string = 'image/jpeg'): string {
  const lower = imageUrl.toLowerCase().split('?')[0];
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  return fallback;
}

function resolveSeoPublicImage(
  rawUrl: unknown,
  origin: string,
  coverEndpointPath?: string
): string {
  const fallback = `${origin}/icons/pwa-512x512.png`;
  if (typeof rawUrl !== 'string') return fallback;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith('data:image/svg+xml') || trimmed.startsWith('blob:')) {
    return fallback;
  }
  if (trimmed.startsWith('data:image/') || trimmed.startsWith('/api/media/')) {
    return coverEndpointPath ? `${origin}${coverEndpointPath}` : fallback;
  }
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    const shareable = toShareableSocialImageUrl(trimmed);
    return isSafePublicHttpUrl(shareable) || fallback;
  }
  if (trimmed.startsWith('/')) return `${origin}${trimmed}`;
  return `${origin}/${trimmed}`;
}

function pickFirstValidArtworkCandidate(candidates: unknown[]): string | undefined {
  for (const candidate of candidates) {
    if (typeof candidate !== 'string') continue;
    const trimmed = candidate.trim();
    if (
      !trimmed ||
      trimmed.startsWith('data:image/svg+xml') ||
      trimmed.startsWith('blob:') ||
      trimmed.includes('pwa-512x512.png')
    ) {
      continue;
    }
    return trimmed;
  }
  return undefined;
}

function truncateSeoText(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > 40 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

function formatTrackShareTitle(trackTitle: string, artistName: string): string {
  const safeTrack = String(trackTitle || 'Track').replace(/\s+/g, ' ').trim();
  const safeArtist = String(artistName || 'Independent Artist').replace(/\s+/g, ' ').trim();
  const full = `${safeTrack} by ${safeArtist} – LOWERVIBE`;
  if (full.length <= 70) return full;

  const trimmedTrack = safeTrack.length > 28 ? `${safeTrack.slice(0, 27).trim()}…` : safeTrack;
  const trimmedArtist = safeArtist.length > 22 ? `${safeArtist.slice(0, 21).trim()}…` : safeArtist;
  return `${trimmedTrack} by ${trimmedArtist} – LOWERVIBE`;
}

function resolveSeoPublicAudio(rawUrl: unknown, origin: string): string | undefined {
  if (typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return undefined;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
  if (trimmed.startsWith('/')) return `${origin}${trimmed}`;
  return undefined;
}

function inferAudioMimeType(audioUrl: string): string {
  const lower = audioUrl.toLowerCase().split('?')[0];
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.flac')) return 'audio/flac';
  if (lower.endsWith('.m4a') || lower.endsWith('.mp4')) return 'audio/mp4';
  if (lower.endsWith('.ogg')) return 'audio/ogg';
  return 'audio/mpeg';
}

function formatIsoDuration(secondsValue: unknown): string | undefined {
  const totalSeconds = Math.round(Number(secondsValue || 0));
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return undefined;
  const hours = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  let out = 'PT';
  if (hours > 0) out += `${hours}H`;
  if (mins > 0) out += `${mins}M`;
  if (secs > 0 || (hours === 0 && mins === 0)) out += `${secs}S`;
  return out;
}

function stripExistingSeoTags(html: string): string {
  return html
    .replace(/<title>[\s\S]*?<\/title>/i, '')
    .replace(/<link\s+rel="canonical"[^>]*>/gi, '')
    .replace(/<link\s+rel="alternate"\s+hreflang="[^"]*"[^>]*>/gi, '')
    .replace(/<meta\s+name="description"[^>]*>/gi, '')
    .replace(/<meta\s+name="keywords"[^>]*>/gi, '')
    .replace(/<meta\s+name="author"[^>]*>/gi, '')
    .replace(/<meta\s+name="robots"[^>]*>/gi, '')
    .replace(/<meta\s+property="og:[^"]+"[^>]*>/gi, '')
    .replace(/<meta\s+property="profile:[^"]+"[^>]*>/gi, '')
    .replace(/<meta\s+property="music:[^"]+"[^>]*>/gi, '')
    .replace(/<meta\s+name="twitter:[^"]+"[^>]*>/gi, '')
    .replace(/<script\s+id="lv-structured-data"[\s\S]*?<\/script>/gi, '');
}

function buildHreflangTags(canonicalUrl: string): string[] {
  const safeHref = escapeHtmlAttr(canonicalUrl);
  return [
    `<link rel="alternate" hreflang="en" href="${safeHref}" />`,
    `<link rel="alternate" hreflang="x-default" href="${safeHref}" />`,
  ];
}

function injectCrawlableRootSnapshot(
  html: string,
  snapshot: {
    heading: string;
    summary: string;
    imageUrl?: string;
    imageAlt?: string;
    links?: Array<{ href: string; label: string }>;
  }
): string {
  const navLinks = (snapshot.links || [])
    .filter((item) => item.href && item.label)
    .map(
      (item) =>
        `<li><a href="${escapeHtmlAttr(item.href)}">${escapeHtmlAttr(item.label)}</a></li>`
    )
    .join('');

  let safeSnapshotImageUrl = snapshot.imageUrl;
  if (safeSnapshotImageUrl && /^https?:\/\//i.test(safeSnapshotImageUrl)) {
    try {
      const parsedImg = new URL(safeSnapshotImageUrl);
      if (
        /^ais-(?:dev|pre)-[a-z0-9.-]+\.run\.app$/i.test(parsedImg.hostname) &&
        (parsedImg.pathname.startsWith('/icons/') ||
          parsedImg.pathname.startsWith('/og/') ||
          parsedImg.pathname.startsWith('/api/media/') ||
          parsedImg.pathname.startsWith('/assets/'))
      ) {
        safeSnapshotImageUrl = `${parsedImg.pathname}${parsedImg.search}`;
      }
    } catch {
      // Keep original URL on parse failure
    }
  }

  const imageMarkup = safeSnapshotImageUrl
    ? `<figure><img src="${escapeHtmlAttr(safeSnapshotImageUrl)}" alt="${escapeHtmlAttr(
        snapshot.imageAlt || snapshot.heading
      )}" width="320" height="320" /></figure>`
    : '';

  const semanticBody = [
    `<main style="max-width:760px;margin:48px auto;padding:24px;font-family:system-ui,-apple-system,sans-serif;line-height:1.6">`,
    `<h1>${escapeHtmlAttr(snapshot.heading)}</h1>`,
    `<p>${escapeHtmlAttr(snapshot.summary)}</p>`,
    imageMarkup,
    navLinks ? `<nav aria-label="LOWERVIBE Navigation"><ul>${navLinks}</ul></nav>` : '',
    `</main>`,
  ]
    .filter(Boolean)
    .join('');

  return html.replace(/<div\s+id="root"><\/div>/i, `<div id="root">${semanticBody}</div>`);
}

function extractFounderSocialSameAs(founderDoc: Record<string, any> | null | undefined): string[] {
  const socials = founderDoc?.socials;
  if (!socials || typeof socials !== 'object') return [];
  const out: string[] = [];
  for (const val of Object.values(socials)) {
    if (typeof val !== 'string') continue;
    const trimmed = val.trim();
    if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
      out.push(trimmed);
    }
  }
  return Array.from(new Set(out));
}

function injectFounderOrAboutSeoHtml(
  html: string,
  founderDoc: Record<string, any> | null | undefined,
  req: express.Request,
  pageType: 'founder' | 'about'
): string {
  const origin = resolveRequestOrigin(req);
  const sameAs = extractFounderSocialSameAs(founderDoc);
  const logoImg = `${origin}/icons/pwa-512x512.png`;
  const photoImg = resolveSeoPublicImage(founderDoc?.photoUrl, origin, undefined);
  const bannerImg = founderDoc?.bannerUrl
    ? resolveSeoPublicImage(founderDoc.bannerUrl, origin, undefined)
    : photoImg;
  const personId = `${origin}/brownjnr#person`;
  const orgId = `${origin}/about#organization`;

  const baseBio =
    typeof founderDoc?.bio === 'string' && founderDoc.bio.trim()
      ? founderDoc.bio.trim()
      : 'John Innocent George, widely known as brownjnr, is an 18-year-old Malawian software developer and founder born on February 8, 2008 in Nsanje Boma, TA Ngabu. Educated at Chekerere Community Day Secondary School, he founded LOWERVIBE Media House to empower independent artists in Malawi and across Africa.';
  const missionSuffix =
    typeof founderDoc?.personalMission === 'string' && founderDoc.personalMission.trim()
      ? ` Personal Mission: ${founderDoc.personalMission.trim()}`
      : '';
  const bioText = `${baseBio}${missionSuffix}`;

  const knowsAbout = Array.from(
    new Set(
      [
        ...(Array.isArray(founderDoc?.skills?.technical) ? founderDoc.skills.technical : []),
        ...(Array.isArray(founderDoc?.skills?.professional) ? founderDoc.skills.professional : []),
        'Full-Stack Web Development',
        'Progressive Web Apps',
        'Music Streaming Architecture',
        'React & TypeScript',
        'Malawian Independent Music',
      ].filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    )
  ).slice(0, 18);

  const personNode: Record<string, unknown> = {
    '@type': 'Person',
    '@id': personId,
    name: 'John Innocent George',
    givenName: 'John',
    additionalName: 'Innocent',
    familyName: 'George',
    alternateName: ['brownjnr', '@brownjnr'],
    birthDate: '2008-02-08',
    birthPlace: { '@type': 'Place', name: 'Nsanje Boma, TA Ngabu, Malawi' },
    homeLocation: { '@type': 'Place', name: 'Nsanje Boma, TA Ngabu, Malawi' },
    nationality: 'Malawian',
    alumniOf: {
      '@type': 'EducationalOrganization',
      name: 'Chekerere Community Day Secondary School',
    },
    jobTitle: 'Founder, Owner & Lead Developer',
    email: 'mailto:lowervibe@gmail.com',
    url: `${origin}/brownjnr`,
    image: photoImg,
    description: bioText,
    worksFor: { '@id': orgId },
    knowsAbout,
    ...(sameAs.length > 0 ? { sameAs } : {}),
  };

  const orgNode: Record<string, unknown> = {
    '@type': 'Organization',
    '@id': orgId,
    name: 'LOWERVIBE Media House',
    alternateName: ['LOWERVIBE', 'LOWERVIBE Music'],
    url: `${origin}/`,
    description:
      'LOWERVIBE Media House is an independent African music streaming platform and digital engineering house founded by John Innocent George (brownjnr) in Nsanje Boma, TA Ngabu, Malawi.',
    logo: { '@type': 'ImageObject', url: logoImg, width: 512, height: 512 },
    image: bannerImg || logoImg,
    email: 'lowervibe@gmail.com',
    foundingDate: '2025',
    founder: { '@id': personId },
    foundingLocation: { '@type': 'Place', name: 'Nsanje Boma, TA Ngabu, Malawi' },
    address: {
      '@type': 'PostalAddress',
      streetAddress: 'Nsanje Boma, TA Ngabu, M1 Road',
      addressLocality: 'Nsanje',
      addressRegion: 'Southern Region',
      addressCountry: 'MW',
    },
    contactPoint: {
      '@type': 'ContactPoint',
      email: 'lowervibe@gmail.com',
      contactType: 'Bookings, Press & Creator Support',
      areaServed: 'Worldwide',
      availableLanguage: ['English'],
    },
    areaServed: 'Worldwide',
    ...(sameAs.length > 0 ? { sameAs } : {}),
  };

  const isFounder = pageType === 'founder';
  const canonicalUrl = isFounder ? `${origin}/brownjnr` : `${origin}/about`;
  const title = isFounder
    ? 'John Innocent George (brownjnr) — Founder of LOWERVIBE'
    : 'About LOWERVIBE Media House — Independent African Music';
  const description = truncateSeoText(
    isFounder
      ? '18-year-old founder & developer of LOWERVIBE Media House from Nsanje Boma, TA Ngabu, Malawi. Chekerere CDSS alumnus — book software & music projects.'
      : 'Learn about LOWERVIBE Media House in Nsanje Boma, TA Ngabu, Malawi, founded by John Innocent George (brownjnr) for independent African musicians and listeners.',
    160
  );
  const keywords = isFounder
    ? 'John Innocent George, brownjnr, John George Malawi, LOWERVIBE founder, LOWERVIBE Media House, Nsanje Boma, TA Ngabu, Chekerere Community Day Secondary School, Malawi developer, book brownjnr'
    : 'LOWERVIBE Media House, About LOWERVIBE, John Innocent George, brownjnr, Malawi music platform, Nsanje Boma, TA Ngabu, Chekerere Community Day Secondary School, African independent music';
  const image = isFounder ? photoImg : logoImg;
  const imageAlt = isFounder ? 'John Innocent George (brownjnr) — LOWERVIBE' : 'LOWERVIBE Media House';

  const structuredData = {
    '@context': 'https://schema.org',
    '@graph': [
      isFounder
        ? {
            '@type': 'ProfilePage',
            '@id': `${canonicalUrl}#profile`,
            url: canonicalUrl,
            name: title,
            headline: 'John Innocent George (brownjnr) — Founder & Lead Developer',
            description,
            inLanguage: 'en-US',
            primaryImageOfPage: { '@type': 'ImageObject', url: bannerImg || photoImg },
            isPartOf: { '@id': `${origin}/#website` },
            mainEntity: { '@id': personId },
          }
        : {
            '@type': 'AboutPage',
            '@id': `${canonicalUrl}#webpage`,
            url: canonicalUrl,
            name: title,
            headline: 'About LOWERVIBE Media House',
            description,
            inLanguage: 'en-US',
            primaryImageOfPage: { '@type': 'ImageObject', url: logoImg },
            isPartOf: { '@id': `${origin}/#website` },
            about: { '@id': orgId },
            mainEntity: { '@id': orgId },
          },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'LOWERVIBE', item: `${origin}/` },
          {
            '@type': 'ListItem',
            position: 2,
            name: isFounder ? 'John Innocent George (brownjnr)' : 'About LOWERVIBE Media House',
            item: canonicalUrl,
          },
        ],
      },
      personNode,
      orgNode,
    ],
  };

  const headInject = [
    `<title>${escapeHtmlAttr(title)}</title>`,
    `<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />`,
    ...buildHreflangTags(canonicalUrl),
    `<meta name="author" content="John Innocent George (brownjnr) — LOWERVIBE Media House" />`,
    `<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" />`,
    `<meta name="keywords" content="${escapeHtmlAttr(keywords)}" />`,
    `<meta name="description" content="${escapeHtmlAttr(description)}" />`,
    `<meta property="og:type" content="${isFounder ? 'profile' : 'website'}" />`,
    `<meta property="og:locale" content="en_US" />`,
    `<meta property="og:site_name" content="LOWERVIBE" />`,
    `<meta property="og:title" content="${escapeHtmlAttr(title)}" />`,
    `<meta property="og:description" content="${escapeHtmlAttr(description)}" />`,
    `<meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />`,
    `<meta property="og:image" content="${escapeHtmlAttr(image)}" />`,
    image.startsWith('https://') ? `<meta property="og:image:secure_url" content="${escapeHtmlAttr(image)}" />` : '',
    `<meta property="og:image:width" content="512" />`,
    `<meta property="og:image:height" content="512" />`,
    `<meta property="og:image:alt" content="${escapeHtmlAttr(imageAlt)}" />`,
    isFounder ? `<meta property="profile:first_name" content="John" />` : '',
    isFounder ? `<meta property="profile:last_name" content="George" />` : '',
    isFounder ? `<meta property="profile:username" content="brownjnr" />` : '',
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtmlAttr(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtmlAttr(description)}" />`,
    `<meta name="twitter:image" content="${escapeHtmlAttr(image)}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtmlAttr(imageAlt)}" />`,
    `<script id="lv-structured-data" type="application/ld+json">${escapeJsonLd(structuredData)}</script>`,
  ]
    .filter(Boolean)
    .join('\n    ');

  const stripped = stripExistingSeoTags(html).replace('</head>', `    ${headInject}\n  </head>`);
  return injectCrawlableRootSnapshot(stripped, {
    heading: isFounder ? 'John Innocent George (brownjnr)' : 'About LOWERVIBE Media House',
    summary: bioText,
    imageUrl: image,
    imageAlt,
    links: [
      { href: `${origin}/`, label: 'LOWERVIBE Home' },
      { href: `${origin}/charts`, label: 'Top Charts' },
      { href: `${origin}/discover`, label: 'Discover African Music' },
      { href: `${origin}/artists`, label: 'Independent Artists' },
      { href: `${origin}/about`, label: 'About LOWERVIBE' },
      { href: `${origin}/brownjnr`, label: 'Founder: John Innocent George (brownjnr)' },
    ],
  });
}

function injectArtistSeoHtml(
  html: string,
  artist: Record<string, any> | null,
  tracksCount: number,
  req: express.Request
): string {
  const origin = resolveRequestOrigin(req);
  const cleanPath = req.path || '/';
  const canonicalUrl = `${origin}${cleanPath}`;

  if (!artist) {
    const defaultImg = `${origin}/icons/pwa-512x512.png`;
    const withoutCanonical = html
      .replace(/<link\s+rel="canonical"[^>]*>/gi, '')
      .replace(/<link\s+rel="alternate"\s+hreflang="[^"]*"[^>]*>/gi, '')
      .replace(/<meta\s+property="og:url"[^>]*>/gi, '')
      .replace(/<meta\s+property="og:image"[^>]*>/i, `<meta property="og:image" content="${escapeHtmlAttr(defaultImg)}" />`)
      .replace(/<meta\s+name="twitter:image"[^>]*>/i, `<meta name="twitter:image" content="${escapeHtmlAttr(defaultImg)}" />`);
    const withHead = withoutCanonical.replace(
      '</head>',
      `    <link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />\n    ${buildHreflangTags(
        canonicalUrl
      ).join('\n    ')}\n    <meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />\n  </head>`
    );
    return injectCrawlableRootSnapshot(withHead, {
      heading: 'LOWERVIBE Independent Music',
      summary: 'Explore independent artists, songs, and albums streaming on LOWERVIBE Media House.',
      imageUrl: defaultImg,
      imageAlt: 'LOWERVIBE Music',
      links: [
        { href: `${origin}/`, label: 'Home' },
        { href: `${origin}/charts`, label: 'Charts' },
        { href: `${origin}/artists`, label: 'Artists Directory' },
        { href: `${origin}/discover`, label: 'Discover' },
      ],
    });
  }

  const safeName = String(artist.name || 'Independent Artist').trim();
  const locationText =
    [artist.city, artist.country].filter(Boolean).join(', ') || String(artist.location || '');

  let title = `${safeName} – Listen on LOWERVIBE`;
  if (title.length < 30) {
    title = `${safeName} – Stream Music on LOWERVIBE`;
  }
  if (title.length > 60) {
    const shortName = safeName.length > 42 ? `${safeName.slice(0, 41).trim()}…` : safeName;
    title = `${shortName} – LOWERVIBE`;
  }

  const rawBio = typeof artist.bio === 'string' ? artist.bio.replace(/\s+/g, ' ').trim() : '';
  const trackLabel =
    tracksCount > 0 ? `${tracksCount} track${tracksCount === 1 ? '' : 's'}` : 'original releases';
  const locClause = locationText ? ` from ${locationText}` : '';
  const rawDescription = rawBio
    ? `${rawBio} Stream ${trackLabel} by ${safeName}${locClause} on LOWERVIBE.`
    : `Listen to ${safeName}${locClause} on LOWERVIBE. Stream ${trackLabel}, explore top songs, and support independent African music creators directly.`;
  const description = truncateSeoText(rawDescription, 160);

  const artistCoverPath = artist.id || artist.slug
    ? `/og/artist/${encodeURIComponent(String(artist.slug || artist.id))}/cover`
    : undefined;
  const rawArtistImg = pickFirstValidArtworkCandidate([artist.avatar, artist.banner]);
  const image = resolveSeoPublicImage(rawArtistImg, origin, artistCoverPath);
  const imageMime = inferImageMimeType(image, image.includes('/og/') ? 'image/jpeg' : 'image/png');
  const genres = Array.isArray(artist.genres)
    ? artist.genres.filter((g): g is string => typeof g === 'string' && g.trim().length > 0)
    : [];
  const socialsMap = (artist.socials && typeof artist.socials === 'object' ? artist.socials : {}) as Record<
    string,
    unknown
  >;
  const sameAs = Object.values(socialsMap)
    .map((v) => (typeof v === 'string' ? v.trim() : ''))
    .filter((v) => v.startsWith('https://') || v.startsWith('http://'));

  const structuredData: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'MusicGroup',
    name: safeName,
    description,
    image,
    url: canonicalUrl,
    ...(genres.length > 0 ? { genre: genres } : {}),
    ...(locationText ? { foundingLocation: { '@type': 'Place', name: locationText } } : {}),
    ...(sameAs.length > 0 ? { sameAs } : {}),
    ...(typeof artist.followersCount === 'number' && artist.followersCount > 0
      ? {
          interactionStatistic: {
            '@type': 'InteractionCounter',
            interactionType: 'https://schema.org/FollowAction',
            userInteractionCount: artist.followersCount,
          },
        }
      : {}),
  };

  const imageAlt = `${safeName} on LOWERVIBE`;
  const headInject = [
    `<title>${escapeHtmlAttr(title)}</title>`,
    `<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />`,
    ...buildHreflangTags(canonicalUrl),
    `<meta name="description" content="${escapeHtmlAttr(description)}" />`,
    `<meta property="og:type" content="profile" />`,
    `<meta property="og:locale" content="en_US" />`,
    `<meta property="og:site_name" content="LOWERVIBE" />`,
    `<meta property="og:title" content="${escapeHtmlAttr(title)}" />`,
    `<meta property="og:description" content="${escapeHtmlAttr(description)}" />`,
    `<meta property="og:image" content="${escapeHtmlAttr(image)}" />`,
    `<meta property="og:image:secure_url" content="${escapeHtmlAttr(image)}" />`,
    `<meta property="og:image:type" content="${escapeHtmlAttr(imageMime)}" />`,
    `<meta property="og:image:width" content="512" />`,
    `<meta property="og:image:height" content="512" />`,
    `<meta property="og:image:alt" content="${escapeHtmlAttr(imageAlt)}" />`,
    `<meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />`,
    `<meta property="profile:username" content="${escapeHtmlAttr(String(artist.slug || artist.id || safeName))}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtmlAttr(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtmlAttr(description)}" />`,
    `<meta name="twitter:image" content="${escapeHtmlAttr(image)}" />`,
    `<meta name="twitter:image:src" content="${escapeHtmlAttr(image)}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtmlAttr(imageAlt)}" />`,
    `<script id="lv-structured-data" type="application/ld+json">${escapeJsonLd(structuredData)}</script>`,
  ].join('\n    ');

  const stripped = stripExistingSeoTags(html).replace('</head>', `    ${headInject}\n  </head>`);
  return injectCrawlableRootSnapshot(stripped, {
    heading: safeName,
    summary: description,
    imageUrl: image,
    imageAlt,
    links: [
      { href: `${origin}/`, label: 'LOWERVIBE Home' },
      { href: `${origin}/artists`, label: 'All Artists' },
      { href: `${origin}/charts`, label: 'Top Charts' },
      { href: `${origin}/discover`, label: 'Discover' },
    ],
  });
}

const seoTrackCache = new Map<
  string,
  { expiresAt: number; track: Record<string, any> | null; artist: Record<string, any> | null }
>();

const SERVER_GENRE_ALIAS_MAP: Record<string, string> = {
  'afro pop': 'Afro-Pop',
  afropop: 'Afro-Pop',
  'afro-pop': 'Afro-Pop',
  'malawi afro pop': 'Afro-Pop',
  'afro fusion': 'Afro-Fusion',
  'afro-fusion': 'Afro-Fusion',
  afrofusion: 'Afro-Fusion',
  afrobeats: 'Afrobeats',
  'afro beats': 'Afrobeats',
  afrobeat: 'Afrobeats',
  danceall: 'Dancehall',
  dancehall: 'Dancehall',
  'dance hall': 'Dancehall',
  zimdancehall: 'Dancehall',
  'trap music': 'Trap',
  trap: 'Trap',
  'hip hop': 'Hip-Hop',
  'hip-hop': 'Hip-Hop',
  hiphop: 'Hip-Hop',
  rap: 'Hip-Hop',
  amapiano: 'Amapiano',
  'ama piano': 'Amapiano',
  gospel: 'Gospel',
  'r&b': 'R&B',
  rnb: 'R&B',
  'r & b': 'R&B',
  'afro-soul': 'Afro-Soul',
  'afro soul': 'Afro-Soul',
  afrosoul: 'Afro-Soul',
  soul: 'Afro-Soul',
  reggae: 'Reggae',
  acoustic: 'Acoustic',
  'lo-fi': 'Lo-Fi',
  lofi: 'Lo-Fi',
  'lo fi': 'Lo-Fi',
  chillout: 'Chill & Ambient',
  'afro chillout': 'Chill & Ambient',
  ambient: 'Chill & Ambient',
  chill: 'Chill & Ambient',
};

function normalizeServerGenreCategory(raw?: unknown): string {
  const cleaned = String(raw || '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return 'Other';
  const key = cleaned.toLowerCase();
  if (SERVER_GENRE_ALIAS_MAP[key]) return SERVER_GENRE_ALIAS_MAP[key];
  return cleaned
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

function getServerTrackEngagementScore(track: Record<string, any>): number {
  const plays = Number(track.plays || 0);
  const likes = Number(track.likes || (Array.isArray(track.likedByUserIds) ? track.likedByUserIds.length : 0) || 0);
  const downloads = Number(track.downloads || 0);
  const comments = Array.isArray(track.comments) ? track.comments.length : 0;
  return plays + likes * 4 + downloads * 3 + comments * 5;
}

const persistentTrackSeoIndex = new Map<
  string,
  { track: Record<string, any>; artist: Record<string, any> | null; cachedAt: number }
>();

try {
  const savedRows = readJsonArray<{
    id: string;
    track: Record<string, any>;
    artist?: Record<string, any> | null;
    cachedAt?: number;
  }>(TRACK_SEO_CACHE_PATH);
  for (const row of savedRows) {
    if (row?.id && row.track) {
      setBoundedMapEntry(
        persistentTrackSeoIndex,
        String(row.id).toLowerCase(),
        {
          track: row.track,
          artist: row.artist || null,
          cachedAt: Number(row.cachedAt || Date.now()),
        },
        1500
      );
    }
  }
} catch {}

let trackSeoFlushTimer: NodeJS.Timeout | null = null;
function persistTrackSeoSummary(track: Record<string, any> | null, artist: Record<string, any> | null) {
  if (!track?.id || track.isDraft || track.isDeranked || track.moderationStatus === 'rejected') return;
  if (isExcludedDemoArtistRecord({ id: track.artistId, name: track.artistName })) return;

  const cleanTrack: Record<string, any> = {
    id: String(track.id).trim(),
    title: String(track.title || 'Track').trim().slice(0, 160),
    artistId: String(track.artistId || '').trim().slice(0, 128),
    artistName: String(track.artistName || artist?.name || 'Independent Artist').trim().slice(0, 120),
    artistAvatar: typeof track.artistAvatar === 'string' && !track.artistAvatar.startsWith('data:') ? track.artistAvatar : undefined,
    coverArt:
      typeof track.coverArt === 'string' && track.coverArt.length <= 2048
        ? track.coverArt
        : undefined,
    audioUrl: typeof track.audioUrl === 'string' ? track.audioUrl : undefined,
    genre: String(track.genre || 'Independent').trim().slice(0, 80),
    story: typeof track.story === 'string' ? track.story.slice(0, 1000) : undefined,
    durationSeconds: Number(track.durationSeconds || track.metadata?.duration || 0) || 0,
    releaseDate: typeof track.releaseDate === 'string' ? track.releaseDate.slice(0, 40) : undefined,
    plays: Number(track.plays || 0) || 0,
  };
  const cleanArtist: Record<string, any> | null = artist?.id
    ? {
        id: String(artist.id).trim(),
        slug: typeof artist.slug === 'string' ? artist.slug.trim() : undefined,
        name: String(artist.name || cleanTrack.artistName).trim().slice(0, 120),
        avatar: typeof artist.avatar === 'string' && artist.avatar.length <= 2048 ? artist.avatar : undefined,
        banner: typeof artist.banner === 'string' && artist.banner.length <= 2048 ? artist.banner : undefined,
      }
    : null;

  setBoundedMapEntry(
    persistentTrackSeoIndex,
    cleanTrack.id.toLowerCase(),
    { track: cleanTrack, artist: cleanArtist, cachedAt: Date.now() },
    1500
  );

  if (!trackSeoFlushTimer) {
    trackSeoFlushTimer = setTimeout(() => {
      trackSeoFlushTimer = null;
      try {
        const snapshot = Array.from(persistentTrackSeoIndex.entries()).map(([id, entry]) => ({
          id,
          track: entry.track,
          artist: entry.artist,
          cachedAt: entry.cachedAt,
        }));
        writeJsonArray(TRACK_SEO_CACHE_PATH, snapshot.slice(-1500));
      } catch {}
    }, 1500);
    if (typeof trackSeoFlushTimer.unref === 'function') {
      trackSeoFlushTimer.unref();
    }
  }
}

function normalizeLookupTrackId(rawId: string): string {
  let clean = String(rawId || '').trim();
  try {
    clean = decodeURIComponent(clean);
  } catch {}
  return clean.replace(/[.,)\]]+$/, '').trim();
}

async function lookupPublicTrackForSeo(
  trackId: string,
  options?: { includeDrafts?: boolean }
): Promise<{ track: Record<string, any> | null; artist: Record<string, any> | null }> {
  const cleanId = normalizeLookupTrackId(trackId);
  if (!cleanId) {
    return { track: null, artist: null };
  }
  const includeDrafts = Boolean(options?.includeDrafts);
  const cacheKey = `${includeDrafts ? 'draft:' : 'pub:'}${cleanId}`;
  const cached = seoTrackCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { track: cached.track, artist: cached.artist };
  }

  let track = await firestoreGetDocRest(`tracks/${encodeURIComponent(cleanId)}`);
  if (!track) {
    const allTracks = await firestoreRunListQueryRest('tracks', 500);
    const lowerTarget = cleanId.toLowerCase();
    track =
      allTracks.find(
        (t) =>
          String(t.id || '').trim() === cleanId ||
          String(t.id || '').trim().toLowerCase() === lowerTarget
      ) || null;
  }

  if (
    track &&
    ((!includeDrafts && (track.isDraft || track.moderationStatus === 'rejected')) ||
      track.isDeranked ||
      isExcludedDemoArtistRecord({ id: track.artistId, name: track.artistName }))
  ) {
    track = null;
  }

  let artist: Record<string, any> | null = null;
  if (track?.artistId) {
    artist = await firestoreGetDocRest(`artists/${encodeURIComponent(String(track.artistId))}`);
    if (isExcludedDemoArtistRecord(artist)) {
      artist = null;
      track = null;
    }
  }
  if (track && !artist && track.uploadedByUserId) {
    const byOwner = await firestoreQueryEqualsRest('artists', 'ownerId', String(track.uploadedByUserId));
    if (byOwner.length > 0 && !isExcludedDemoArtistRecord(byOwner[0])) {
      artist = byOwner[0];
    }
  }

  if (!track && !includeDrafts) {
    const diskFallback = persistentTrackSeoIndex.get(cleanId.toLowerCase());
    if (diskFallback?.track) {
      track = diskFallback.track;
      artist = diskFallback.artist || null;
    }
  } else if (track && !includeDrafts) {
    persistTrackSeoSummary(track, artist);
  }

  setBoundedMapEntry(seoTrackCache, cacheKey, {
    expiresAt: Date.now() + (track ? 30_000 : 5_000),
    track,
    artist,
  });
  return { track, artist };
}

interface ChartSeoLookupOptions {
  tab?: string;
  genre?: string;
  trackId?: string;
}

const seoChartsCache = new Map<
  string,
  {
    expiresAt: number;
    topTrack: Record<string, any> | null;
    artist: Record<string, any> | null;
    totalCount: number;
    resolvedGenre?: string;
  }
>();

async function lookupTopChartsForSeo(options?: ChartSeoLookupOptions): Promise<{
  topTrack: Record<string, any> | null;
  artist: Record<string, any> | null;
  totalCount: number;
  resolvedGenre?: string;
}> {
  const tab = options?.tab === 'trending' || options?.tab === 'genres' ? options.tab : 'most-played';
  const rawGenre = String(options?.genre || '').trim();
  const normalizedGenre = rawGenre ? normalizeServerGenreCategory(rawGenre) : '';
  const requestedTrackId = String(options?.trackId || '').trim();
  const cacheKey = `${tab}|${normalizedGenre.toLowerCase()}|${requestedTrackId}`;

  const cached = seoChartsCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      topTrack: cached.topTrack,
      artist: cached.artist,
      totalCount: cached.totalCount,
      resolvedGenre: cached.resolvedGenre,
    };
  }

  let topTrack: Record<string, any> | null = null;
  let artist: Record<string, any> | null = null;
  let totalCount = 0;

  try {
    const docs = await firestoreRunListQueryRest('tracks', 300);
    let valid = docs.filter(
      (t) =>
        !t.isDraft &&
        !t.isDeranked &&
        t.moderationStatus !== 'rejected' &&
        !isExcludedDemoArtistRecord({ id: t.artistId, name: t.artistName })
    );

    if (normalizedGenre) {
      const genreMatches = valid.filter(
        (t) => normalizeServerGenreCategory(t.genre).toLowerCase() === normalizedGenre.toLowerCase()
      );
      if (genreMatches.length > 0) {
        valid = genreMatches;
      }
    }

    if (tab === 'trending') {
      valid.sort((a, b) => {
        const diff = getServerTrackEngagementScore(b) - getServerTrackEngagementScore(a);
        if (diff !== 0) return diff;
        return Number(b.plays || 0) - Number(a.plays || 0);
      });
    } else {
      valid.sort((a, b) => {
        const playDiff = Number(b.plays || 0) - Number(a.plays || 0);
        if (playDiff !== 0) return playDiff;
        return Number(b.likes || 0) - Number(a.likes || 0);
      });
    }

    totalCount = valid.length;
    topTrack =
      (requestedTrackId
        ? valid.find((t) => String(t.id || '').trim() === requestedTrackId)
        : undefined) ||
      valid[0] ||
      null;

    if (topTrack?.artistId) {
      artist = await firestoreGetDocRest(`artists/${encodeURIComponent(String(topTrack.artistId))}`);
      if (isExcludedDemoArtistRecord(artist)) {
        artist = null;
      }
    }
  } catch {}

  const entry = {
    expiresAt: Date.now() + 30_000,
    topTrack,
    artist,
    totalCount,
    resolvedGenre: normalizedGenre || undefined,
  };
  setBoundedMapEntry(seoChartsCache, cacheKey, entry, 200);

  return {
    topTrack,
    artist,
    totalCount,
    resolvedGenre: normalizedGenre || undefined,
  };
}

function buildChartQueryString(options?: ChartSeoLookupOptions): string {
  const params = new URLSearchParams();
  if (options?.tab && options.tab !== 'most-played') {
    params.set('tab', options.tab);
  }
  if (options?.genre && options.genre.trim()) {
    params.set('genre', options.genre.trim());
  }
  if (options?.trackId && options.trackId.trim()) {
    params.set('track', options.trackId.trim());
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

function injectChartsSeoHtml(
  html: string,
  topTrack: Record<string, any> | null,
  artist: Record<string, any> | null,
  totalCount: number,
  req: express.Request,
  options?: ChartSeoLookupOptions
): string {
  const origin = resolveRequestOrigin(req);
  const qs = buildChartQueryString(options);
  const canonicalUrl = `${origin}/charts${qs}`;
  const safeTrack = String(topTrack?.title || '').trim();
  const safeArtist = String(topTrack?.artistName || artist?.name || '').trim();
  const activeGenre = String(options?.genre || '').trim();
  const activeTab = options?.tab || 'most-played';

  const chartLabel = activeGenre
    ? `Top ${normalizeServerGenreCategory(activeGenre)} Chart`
    : activeTab === 'trending'
    ? 'Most Trending Chart'
    : 'Most Played & Trending Charts';

  let title = safeTrack
    ? `${chartLabel} (#1: ${safeTrack} by ${safeArtist || 'Artist'}) – LOWERVIBE`
    : `${chartLabel} – LOWERVIBE`;
  if (title.length > 60) {
    title = `${chartLabel} – LOWERVIBE`;
  }
  const description = truncateSeoText(
    safeTrack
      ? `Explore ${totalCount || 'all'} tracks on LOWERVIBE ${chartLabel}. #1 right now: "${safeTrack}" by ${safeArtist || 'Independent Artist'}. Stream free offline & online.`
      : 'Explore the most played songs, fastest-rising trending tracks, and top genres across LOWERVIBE Media House. Stream independent African music.',
    160
  );

  const rawImg = topTrack
    ? pickFirstValidArtworkCandidate([
        topTrack.coverArt,
        artist?.avatar,
        topTrack.artistAvatar,
        artist?.banner,
      ])
    : undefined;
  const coverPath = `/og/charts/cover${qs}`;
  const image = rawImg ? `${origin}${coverPath}` : `${origin}/icons/pwa-512x512.png`;
  const imageMime = inferImageMimeType(
    rawImg ? toShareableSocialImageUrl(rawImg) : image,
    rawImg ? 'image/jpeg' : 'image/png'
  );
  const imageAlt = safeTrack ? `#1 Charting: ${safeTrack} by ${safeArtist}` : 'LOWERVIBE Top Charts';
  const structuredData = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        name: title,
        url: canonicalUrl,
        description,
        image,
        isPartOf: { '@id': `${origin}/#website` },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'LOWERVIBE', item: `${origin}/` },
          { '@type': 'ListItem', position: 2, name: chartLabel, item: canonicalUrl },
        ],
      },
    ],
  };

  const headInject = [
    `<title>${escapeHtmlAttr(title)}</title>`,
    `<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />`,
    ...buildHreflangTags(canonicalUrl),
    `<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" />`,
    `<meta name="description" content="${escapeHtmlAttr(description)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:locale" content="en_US" />`,
    `<meta property="og:site_name" content="LOWERVIBE" />`,
    `<meta property="og:title" content="${escapeHtmlAttr(title)}" />`,
    `<meta property="og:description" content="${escapeHtmlAttr(description)}" />`,
    `<meta property="og:image" content="${escapeHtmlAttr(image)}" />`,
    `<meta property="og:image:secure_url" content="${escapeHtmlAttr(image)}" />`,
    `<meta property="og:image:type" content="${escapeHtmlAttr(imageMime)}" />`,
    `<meta property="og:image:width" content="512" />`,
    `<meta property="og:image:height" content="512" />`,
    `<meta property="og:image:alt" content="${escapeHtmlAttr(imageAlt)}" />`,
    `<meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtmlAttr(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtmlAttr(description)}" />`,
    `<meta name="twitter:image" content="${escapeHtmlAttr(image)}" />`,
    `<meta name="twitter:image:src" content="${escapeHtmlAttr(image)}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtmlAttr(imageAlt)}" />`,
    `<script id="lv-structured-data" type="application/ld+json">${escapeJsonLd(structuredData)}</script>`,
  ].join('\n    ');

  const stripped = stripExistingSeoTags(html).replace('</head>', `    ${headInject}\n  </head>`);
  return injectCrawlableRootSnapshot(stripped, {
    heading: `LOWERVIBE — ${chartLabel}`,
    summary: description,
    imageUrl: image,
    imageAlt,
    links: [
      { href: `${origin}/`, label: 'LOWERVIBE Home' },
      { href: `${origin}/discover`, label: 'Discover' },
      { href: `${origin}/artists`, label: 'Artists' },
      ...(topTrack?.id
        ? [{ href: `${origin}/tracks/${encodeURIComponent(String(topTrack.id))}`, label: `#1: ${safeTrack}` }]
        : []),
    ],
  });
}

function injectTrackSeoHtml(
  html: string,
  track: Record<string, any> | null,
  artist: Record<string, any> | null,
  req: express.Request
): string {
  const origin = resolveRequestOrigin(req);
  const cleanPath = req.path || '/';
  const rawTrackParam =
    typeof req.params?.id === 'string'
      ? req.params.id
      : typeof req.query?.track === 'string'
      ? req.query.track
      : typeof req.query?.song === 'string'
      ? req.query.song
      : typeof req.query?.s === 'string'
      ? req.query.s
      : '';
  const cleanId = normalizeLookupTrackId(rawTrackParam);
  const canonicalUrl = cleanId
    ? `${origin}/tracks/${encodeURIComponent(cleanId)}`
    : `${origin}${cleanPath}`;

  if (!track) {
    const fallbackTitle = 'Song Details – Listen on LOWERVIBE';
    const fallbackDesc =
      'Open this song page on LOWERVIBE to listen, read synced lyrics, and view track details.';
    const fallbackImg = cleanId
      ? `${origin}/og/track/${encodeURIComponent(cleanId)}/cover`
      : `${origin}/icons/pwa-512x512.png`;
    const fallbackStructured = {
      '@context': 'https://schema.org',
      '@type': 'MusicRecording',
      name: 'Song Details',
      url: canonicalUrl,
      image: fallbackImg,
      description: fallbackDesc,
      publisher: {
        '@type': 'Organization',
        name: 'LOWERVIBE Media House',
        url: `${origin}/`,
      },
    };
    const fallbackTags = [
      `<title>${escapeHtmlAttr(fallbackTitle)}</title>`,
      `<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />`,
      ...buildHreflangTags(canonicalUrl),
      `<meta name="description" content="${escapeHtmlAttr(fallbackDesc)}" />`,
      `<meta property="og:type" content="music.song" />`,
      `<meta property="og:locale" content="en_US" />`,
      `<meta property="og:site_name" content="LOWERVIBE" />`,
      `<meta property="og:title" content="${escapeHtmlAttr(fallbackTitle)}" />`,
      `<meta property="og:description" content="${escapeHtmlAttr(fallbackDesc)}" />`,
      `<meta property="og:image" content="${escapeHtmlAttr(fallbackImg)}" />`,
      `<meta property="og:image:secure_url" content="${escapeHtmlAttr(fallbackImg)}" />`,
      `<meta property="og:image:width" content="512" />`,
      `<meta property="og:image:height" content="512" />`,
      `<meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />`,
      `<meta name="twitter:card" content="summary_large_image" />`,
      `<meta name="twitter:title" content="${escapeHtmlAttr(fallbackTitle)}" />`,
      `<meta name="twitter:description" content="${escapeHtmlAttr(fallbackDesc)}" />`,
      `<meta name="twitter:image" content="${escapeHtmlAttr(fallbackImg)}" />`,
      `<script id="lv-structured-data" type="application/ld+json">${escapeJsonLd(fallbackStructured)}</script>`,
    ].join('\n    ');
    const withHead = stripExistingSeoTags(html).replace('</head>', `    ${fallbackTags}\n  </head>`);
    return injectCrawlableRootSnapshot(withHead, {
      heading: 'Song Details on LOWERVIBE',
      summary: fallbackDesc,
      imageUrl: fallbackImg,
      imageAlt: 'LOWERVIBE Song Artwork',
      links: [
        { href: `${origin}/`, label: 'LOWERVIBE Home' },
        { href: `${origin}/charts`, label: 'Top Charts' },
        { href: `${origin}/discover`, label: 'Discover' },
      ],
    });
  }

  const safeTrack = String(track.title || 'Track').trim();
  const safeArtist = String(track.artistName || artist?.name || 'Independent Artist').trim();
  const title = formatTrackShareTitle(safeTrack, safeArtist);

  const rawStory = typeof track.story === 'string' ? track.story.replace(/\s+/g, ' ').trim() : '';
  const description = truncateSeoText(
    rawStory ||
      `Stream "${safeTrack}" by ${safeArtist} (${track.genre || 'Independent Music'}) on LOWERVIBE. Listen offline, share, and support creators directly.`,
    160
  );
  const trackCoverPath = track.id
    ? `/og/track/${encodeURIComponent(String(track.id))}/cover`
    : undefined;
  const rawTrackImg = pickFirstValidArtworkCandidate([
    track.coverArt,
    artist?.avatar,
    track.artistAvatar,
    artist?.banner,
  ]);
  const image = resolveSeoPublicImage(rawTrackImg, origin, trackCoverPath);
  const imageMime = inferImageMimeType(image, image.includes('/og/') ? 'image/jpeg' : 'image/png');
  const durationSeconds = Math.round(
    Number(track.durationSeconds || track.metadata?.duration || track.metadata?.Duration || 0)
  );
  const isoDuration = formatIsoDuration(durationSeconds);
  const artistSlugOrId = String(artist?.slug || track.artistId || '').trim();
  const artistUrl = artistSlugOrId ? `${origin}/artists/${encodeURIComponent(artistSlugOrId)}` : '';
  const audioUrl = resolveSeoPublicAudio(track.audioUrl, origin);
  const datePublished =
    typeof track.releaseDate === 'string' && track.releaseDate.trim()
      ? track.releaseDate.trim().slice(0, 10)
      : undefined;

  const structuredData: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'MusicRecording',
    name: safeTrack,
    byArtist: {
      '@type': 'MusicGroup',
      name: safeArtist,
      ...(artistUrl ? { url: artistUrl } : {}),
    },
    genre: track.genre || 'Independent',
    url: canonicalUrl,
    image,
    description,
    ...(isoDuration ? { duration: isoDuration } : {}),
    ...(datePublished ? { datePublished } : {}),
    ...(typeof track.plays === 'number' && track.plays > 0
      ? {
          interactionStatistic: {
            '@type': 'InteractionCounter',
            interactionType: 'https://schema.org/ListenAction',
            userInteractionCount: track.plays,
          },
        }
      : {}),
  };

  const imageAlt = `${safeTrack} cover artwork`;
  const headTags: string[] = [
    `<title>${escapeHtmlAttr(title)}</title>`,
    `<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />`,
    ...buildHreflangTags(canonicalUrl),
    `<meta name="description" content="${escapeHtmlAttr(description)}" />`,
    `<meta property="og:type" content="music.song" />`,
    `<meta property="og:locale" content="en_US" />`,
    `<meta property="og:site_name" content="LOWERVIBE" />`,
    `<meta property="og:title" content="${escapeHtmlAttr(title)}" />`,
    `<meta property="og:description" content="${escapeHtmlAttr(description)}" />`,
    `<meta property="og:image" content="${escapeHtmlAttr(image)}" />`,
    `<meta property="og:image:secure_url" content="${escapeHtmlAttr(image)}" />`,
    `<meta property="og:image:type" content="${escapeHtmlAttr(imageMime)}" />`,
    `<meta property="og:image:width" content="512" />`,
    `<meta property="og:image:height" content="512" />`,
    `<meta property="og:image:alt" content="${escapeHtmlAttr(imageAlt)}" />`,
    `<meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />`,
  ];

  if (artistUrl) {
    headTags.push(`<meta property="music:musician" content="${escapeHtmlAttr(artistUrl)}" />`);
  }
  if (durationSeconds > 0) {
    headTags.push(`<meta property="music:duration" content="${durationSeconds}" />`);
  }
  if (audioUrl) {
    headTags.push(`<meta property="og:audio" content="${escapeHtmlAttr(audioUrl)}" />`);
    headTags.push(`<meta property="og:audio:type" content="${inferAudioMimeType(audioUrl)}" />`);
  }

  headTags.push(
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtmlAttr(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtmlAttr(description)}" />`,
    `<meta name="twitter:image" content="${escapeHtmlAttr(image)}" />`,
    `<meta name="twitter:image:src" content="${escapeHtmlAttr(image)}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtmlAttr(imageAlt)}" />`,
    `<script id="lv-structured-data" type="application/ld+json">${escapeJsonLd(structuredData)}</script>`
  );

  const stripped = stripExistingSeoTags(html).replace('</head>', `    ${headTags.join('\n    ')}\n  </head>`);
  return injectCrawlableRootSnapshot(stripped, {
    heading: `${safeTrack} — ${safeArtist}`,
    summary: description,
    imageUrl: image,
    imageAlt,
    links: [
      { href: `${origin}/`, label: 'LOWERVIBE Home' },
      ...(artistUrl ? [{ href: artistUrl, label: `More from ${safeArtist}` }] : []),
      { href: `${origin}/charts`, label: 'Top Charts' },
      { href: `${origin}/discover`, label: 'Discover African Music' },
    ],
  });
}

const seoAlbumCache = new Map<
  string,
  {
    expiresAt: number;
    album: Record<string, any> | null;
    artist: Record<string, any> | null;
    tracks: Array<Record<string, any>>;
  }
>();

async function lookupPublicAlbumForSeo(albumId: string): Promise<{
  album: Record<string, any> | null;
  artist: Record<string, any> | null;
  tracks: Array<Record<string, any>>;
}> {
  const cleanId = albumId.trim();
  const cached = seoAlbumCache.get(cleanId);
  if (cached && cached.expiresAt > Date.now()) {
    return { album: cached.album, artist: cached.artist, tracks: cached.tracks };
  }

  let album = await firestoreGetDocRest(`albums/${encodeURIComponent(cleanId)}`);
  if (!album) {
    const allAlbums = await firestoreRunListQueryRest('albums', 200);
    const lowerTarget = cleanId.toLowerCase();
    album =
      allAlbums.find(
        (a) =>
          String(a.id || '').trim() === cleanId ||
          String(a.id || '').trim().toLowerCase() === lowerTarget
      ) || null;
  }

  if (
    album &&
    (album.isDraft || isExcludedDemoArtistRecord({ id: album.artistId, name: album.artistName }))
  ) {
    album = null;
  }

  let artist: Record<string, any> | null = null;
  const albumTracks: Array<Record<string, any>> = [];
  if (album) {
    if (album.artistId) {
      artist = await firestoreGetDocRest(`artists/${encodeURIComponent(String(album.artistId))}`);
      if (isExcludedDemoArtistRecord(artist)) {
        artist = null;
      }
    }
    const allTracks = await firestoreRunListQueryRest('tracks', 300);
    const validMap = new Map<string, Record<string, any>>();
    for (const tr of allTracks) {
      if (
        tr?.id &&
        !tr.isDraft &&
        !tr.isDeranked &&
        tr.moderationStatus !== 'rejected' &&
        !isExcludedDemoArtistRecord({ id: tr.artistId, name: tr.artistName })
      ) {
        validMap.set(String(tr.id), tr);
      }
    }
    const seenIds = new Set<string>();
    const rawIds = Array.isArray(album.trackIds) ? album.trackIds : [];
    for (const tid of rawIds) {
      const matched = validMap.get(String(tid));
      if (matched && !seenIds.has(String(matched.id))) {
        seenIds.add(String(matched.id));
        albumTracks.push(matched);
      }
    }
    for (const tr of validMap.values()) {
      if (tr.albumId === album.id && !seenIds.has(String(tr.id))) {
        seenIds.add(String(tr.id));
        albumTracks.push(tr);
      }
    }
  }

  setBoundedMapEntry(seoAlbumCache, cleanId, {
    expiresAt: Date.now() + (album ? 30_000 : 5_000),
    album,
    artist,
    tracks: albumTracks,
  });
  return { album, artist, tracks: albumTracks };
}

function injectAlbumSeoHtml(
  html: string,
  album: Record<string, any> | null,
  albumTracks: Array<Record<string, any>>,
  artist: Record<string, any> | null,
  req: express.Request
): string {
  const origin = resolveRequestOrigin(req);
  if (!album) {
    return injectArtistSeoHtml(html, null, 0, req);
  }

  const canonicalUrl = `${origin}/albums/${encodeURIComponent(String(album.id))}`;
  const safeTitle = String(album.title || 'Album').replace(/\s+/g, ' ').trim();
  const safeArtist = String(album.artistName || artist?.name || 'Independent Artist').replace(/\s+/g, ' ').trim();
  const typeLabel =
    album.albumType === 'ep'
      ? 'EP'
      : album.albumType === 'mixtape'
      ? 'Mixtape'
      : album.albumType === 'single_collection'
      ? 'Compilation'
      : 'Album';

  let title = `${safeTitle} (${typeLabel}) by ${safeArtist} – LOWERVIBE`;
  if (title.length < 30) {
    title = `${safeTitle} ${typeLabel} by ${safeArtist} — Stream on LOWERVIBE`;
  }
  if (title.length > 60) {
    const compact = `${safeTitle} by ${safeArtist} – LOWERVIBE`;
    if (compact.length <= 60) {
      title = compact;
    } else {
      const trimmedTitle = safeTitle.length > 26 ? `${safeTitle.slice(0, 25).trim()}…` : safeTitle;
      const trimmedArtist = safeArtist.length > 18 ? `${safeArtist.slice(0, 17).trim()}…` : safeArtist;
      title = `${trimmedTitle} (${trimmedArtist}) – LOWERVIBE`;
    }
  }

  const trackCount = albumTracks.length || (Array.isArray(album.trackIds) ? album.trackIds.length : 0);
  const genreText = String(album.genre || 'Independent African Music').trim();
  const yearText =
    typeof album.releaseDate === 'string' && album.releaseDate.trim()
      ? ` (${album.releaseDate.trim().slice(0, 4)})`
      : '';
  const rawDesc =
    typeof album.description === 'string' ? album.description.replace(/\s+/g, ' ').trim() : '';
  const description = truncateSeoText(
    rawDesc
      ? `${rawDesc} Listen to ${safeTitle} by ${safeArtist} on LOWERVIBE (${trackCount || 'full'} tracks, ${genreText}).`
      : `Stream the ${typeLabel.toLowerCase()} "${safeTitle}"${yearText} by ${safeArtist} on LOWERVIBE. ${
          trackCount > 0 ? `${trackCount} tracks in ` : ''
        }${genreText}. Listen free or save offline.`,
    160
  );

  const albumCoverPath = album.id ? `/og/album/${encodeURIComponent(String(album.id))}/cover` : undefined;
  const rawAlbumImg = pickFirstValidArtworkCandidate([
    album.coverArt,
    albumTracks[0]?.coverArt,
    artist?.avatar,
    artist?.banner,
  ]);
  const image = resolveSeoPublicImage(rawAlbumImg, origin, albumCoverPath);
  const imageMime = inferImageMimeType(image, image.includes('/og/') ? 'image/jpeg' : 'image/png');
  const artistSlugOrId = String(artist?.slug || album.artistId || '').trim();
  const artistUrl = artistSlugOrId ? `${origin}/artists/${encodeURIComponent(artistSlugOrId)}` : '';
  const datePublished =
    typeof album.releaseDate === 'string' && album.releaseDate.trim()
      ? album.releaseDate.trim().slice(0, 10)
      : undefined;

  const trackNodes = albumTracks.slice(0, 30).map((tr, idx) => {
    const secs = Math.round(Number(tr.durationSeconds || tr.metadata?.duration || 0));
    const iso = formatIsoDuration(secs);
    return {
      '@type': 'MusicRecording',
      position: idx + 1,
      name: String(tr.title || `Track ${idx + 1}`),
      url: `${origin}/tracks/${encodeURIComponent(String(tr.id))}`,
      ...(iso ? { duration: iso } : {}),
    };
  });

  const structuredData: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'MusicAlbum',
    name: safeTitle,
    byArtist: {
      '@type': 'MusicGroup',
      name: safeArtist,
      ...(artistUrl ? { url: artistUrl } : {}),
    },
    ...(album.genre ? { genre: album.genre } : {}),
    ...(datePublished ? { datePublished } : {}),
    ...(trackCount > 0 ? { numTracks: trackCount } : {}),
    ...(trackNodes.length > 0 ? { track: trackNodes } : {}),
    url: canonicalUrl,
    image,
    description,
  };

  const keywords = [
    safeTitle,
    safeArtist,
    `${safeTitle} ${typeLabel}`,
    `${safeTitle} stream download`,
    genreText,
    String(album.region || 'Malawi'),
    'LOWERVIBE',
  ]
    .filter(Boolean)
    .join(', ');

  const imageAlt = `${safeTitle} ${typeLabel} artwork`;
  const headTags: string[] = [
    `<title>${escapeHtmlAttr(title)}</title>`,
    `<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />`,
    ...buildHreflangTags(canonicalUrl),
    `<meta name="description" content="${escapeHtmlAttr(description)}" />`,
    `<meta name="keywords" content="${escapeHtmlAttr(keywords)}" />`,
    `<meta property="og:type" content="music.album" />`,
    `<meta property="og:locale" content="en_US" />`,
    `<meta property="og:site_name" content="LOWERVIBE" />`,
    `<meta property="og:title" content="${escapeHtmlAttr(title)}" />`,
    `<meta property="og:description" content="${escapeHtmlAttr(description)}" />`,
    `<meta property="og:image" content="${escapeHtmlAttr(image)}" />`,
    `<meta property="og:image:secure_url" content="${escapeHtmlAttr(image)}" />`,
    `<meta property="og:image:type" content="${escapeHtmlAttr(imageMime)}" />`,
    `<meta property="og:image:width" content="512" />`,
    `<meta property="og:image:height" content="512" />`,
    `<meta property="og:image:alt" content="${escapeHtmlAttr(imageAlt)}" />`,
    `<meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />`,
  ];

  if (artistUrl) {
    headTags.push(`<meta property="music:musician" content="${escapeHtmlAttr(artistUrl)}" />`);
  }
  if (datePublished) {
    headTags.push(`<meta property="music:release_date" content="${escapeHtmlAttr(datePublished)}" />`);
  }

  headTags.push(
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtmlAttr(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtmlAttr(description)}" />`,
    `<meta name="twitter:image" content="${escapeHtmlAttr(image)}" />`,
    `<meta name="twitter:image:src" content="${escapeHtmlAttr(image)}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtmlAttr(imageAlt)}" />`,
    `<script id="lv-structured-data" type="application/ld+json">${escapeJsonLd(structuredData)}</script>`
  );

  const stripped = stripExistingSeoTags(html).replace('</head>', `    ${headTags.join('\n    ')}\n  </head>`);
  return injectCrawlableRootSnapshot(stripped, {
    heading: `${safeTitle} (${typeLabel}) by ${safeArtist}`,
    summary: description,
    imageUrl: image,
    imageAlt,
    links: [
      { href: `${origin}/`, label: 'LOWERVIBE Home' },
      ...(artistUrl ? [{ href: artistUrl, label: safeArtist }] : []),
      ...albumTracks.slice(0, 8).map((tr) => ({
        href: `${origin}/tracks/${encodeURIComponent(String(tr.id))}`,
        label: String(tr.title || 'Track'),
      })),
    ],
  });
}

type PublicSeoRouteKey =
  | 'home'
  | 'discover'
  | 'artists'
  | 'search'
  | 'studio'
  | 'download'
  | 'terms'
  | 'privacy'
  | 'copyright';

function injectGeneralRouteSeoHtml(
  html: string,
  req: express.Request,
  routeKey: PublicSeoRouteKey
): string {
  const origin = resolveRequestOrigin(req);
  const logoImg = `${origin}/icons/pwa-512x512.png`;

  const routeMap: Record<
    PublicSeoRouteKey,
    { path: string; label: string; title: string; description: string; keywords: string }
  > = {
    home: {
      path: '/',
      label: 'Home',
      title: 'LOWERVIBE — Stream Trending African Independent Music',
      description:
        'Stream trending independent music from Malawi, Nigeria, South Africa, and across Africa. Discover rising artists and save tracks offline on LOWERVIBE.',
      keywords:
        'LOWERVIBE, LOWERVIBE Media House, Malawi music, African independent music, Afro-Fusion, Amapiano, John Innocent George, brownjnr, offline music app',
    },
    discover: {
      path: '/discover',
      label: 'Discover Music',
      title: 'Discover Charts & Genres — LOWERVIBE Music',
      description:
        'Explore Top 10 charts, Afro-Fusion, Amapiano, Chillout, and rising independent artists across Malawi, Nigeria, and the African diaspora on LOWERVIBE.',
      keywords:
        'Discover African music, Malawi top charts, Afro-Fusion, Amapiano, LOWERVIBE charts, trending independent songs',
    },
    artists: {
      path: '/artists',
      label: 'Artists Directory',
      title: 'Independent Artists Directory — LOWERVIBE',
      description:
        'Browse verified African musicians, follow creators directly, and explore original songs, albums, and regional playlists on LOWERVIBE Media House.',
      keywords:
        'African independent artists, Malawi musicians, LOWERVIBE artists directory, follow African creators',
    },
    search: {
      path: '/search',
      label: 'Search Music',
      title: 'Search Songs, Artists & Genres — LOWERVIBE',
      description:
        'Search across independent African tracks, artists, albums, genres, and curated playlists on LOWERVIBE for instant high-quality streaming.',
      keywords:
        'Search African music, search Malawi songs, find independent artists, LOWERVIBE search',
    },
    studio: {
      path: '/artistcreator',
      label: 'Creator Studio',
      title: 'Creator Studio & Payouts — LOWERVIBE',
      description:
        'Upload lossless tracks and albums, monitor real-time song earnings and play analytics, manage monetization, and request payouts in LOWERVIBE Studio.',
      keywords:
        'LOWERVIBE Studio, upload music Malawi, African artist monetization, stream payouts, upload album online',
    },
    download: {
      path: '/download',
      label: 'Download Android APK',
      title: 'Download LOWERVIBE V.2 Android APK — Offline Music Player',
      description:
        'Get the official standalone LOWERVIBE V.2 Android APK with offline music playback, lock-screen lyrics, Repeat & Play/Pause notification controls, real location detection, and seamless Google Sign-In.',
      keywords:
        'Download LOWERVIBE APK, LOWERVIBE V.2 Android, African music app, Malawi music APK, offline music player',
    },
    terms: {
      path: '/terms',
      label: 'Terms of Service',
      title: 'Terms of Service & Creator Rules — LOWERVIBE',
      description:
        'Review LOWERVIBE Terms of Service, creator distribution rights, monetization eligibility rules, and acceptable platform usage policies.',
      keywords: 'LOWERVIBE terms of service, music creator rights, Malawi streaming rules',
    },
    privacy: {
      path: '/privacy',
      label: 'Privacy Policy',
      title: 'Privacy Policy & Data Controls — LOWERVIBE',
      description:
        'Learn how LOWERVIBE protects your personal data, listening history, offline storage, cookie preferences, and account deletion rights.',
      keywords: 'LOWERVIBE privacy policy, listener data controls, Malawi digital media privacy',
    },
    copyright: {
      path: '/copyright',
      label: 'Copyright & DMCA',
      title: 'Copyright & Takedown Policy — LOWERVIBE',
      description:
        'Understand LOWERVIBE original audio rules, rights-holder verification, and how to submit a copyright infringement or DMCA takedown notice.',
      keywords: 'LOWERVIBE copyright, DMCA takedown music, independent artist rights Malawi',
    },
  };

  const entry = routeMap[routeKey];
  const searchQueryParam =
    routeKey === 'search' && typeof req.query?.q === 'string' ? req.query.q.trim() : '';
  const canonicalUrl = `${origin}${entry.path}`;
  const robotsContent =
    routeKey === 'search' && searchQueryParam
      ? 'noindex, follow'
      : 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';

  const graphNodes: Array<Record<string, unknown>> = [
    {
      '@type': 'WebSite',
      '@id': `${origin}/#website`,
      name: 'LOWERVIBE',
      alternateName: 'LOWERVIBE Media House',
      url: `${origin}/`,
      potentialAction: {
        '@type': 'SearchAction',
        target: `${origin}/search?q={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
    },
    {
      '@type': 'Organization',
      '@id': `${origin}/about#organization`,
      name: 'LOWERVIBE Media House',
      alternateName: 'LOWERVIBE',
      url: `${origin}/`,
      logo: { '@type': 'ImageObject', url: logoImg, width: 512, height: 512 },
      email: 'lowervibe@gmail.com',
      founder: {
        '@type': 'Person',
        '@id': `${origin}/brownjnr#person`,
        name: 'John Innocent George',
        alternateName: 'brownjnr',
        url: `${origin}/brownjnr`,
      },
      foundingLocation: { '@type': 'Place', name: 'Nsanje Boma, TA Ngabu, Malawi' },
      address: {
        '@type': 'PostalAddress',
        streetAddress: 'Nsanje Boma, TA Ngabu, M1 Road',
        addressLocality: 'Nsanje',
        addressCountry: 'MW',
      },
    },
    {
      '@type': 'WebApplication',
      name: 'LOWERVIBE',
      applicationCategory: 'MusicApplication',
      operatingSystem: 'All',
      url: canonicalUrl,
      description: entry.description,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    },
  ];

  if (routeKey === 'home') {
    graphNodes.push({
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: 'What is LOWERVIBE Music?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'LOWERVIBE is an independent African music streaming and creator platform connecting listeners to Malawian, Afro-Fusion, Amapiano, Hip-Hop, and diaspora releases with offline saving and synced lyrics.',
          },
        },
        {
          '@type': 'Question',
          name: 'How can independent artists upload music on LOWERVIBE?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Musicians can apply in LOWERVIBE Creator Studio to publish singles, EPs, and full albums, sync LRC lyrics, view listener analytics, and receive monetization payouts.',
          },
        },
        {
          '@type': 'Question',
          name: 'Can I listen to LOWERVIBE songs offline?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Yes. Listeners can save tracks, albums, and playlists for offline playback directly inside the LOWERVIBE web app and installable PWA on mobile or desktop.',
          },
        },
      ],
    });
  } else {
    graphNodes.push({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'LOWERVIBE', item: `${origin}/` },
        { '@type': 'ListItem', position: 2, name: entry.label, item: canonicalUrl },
      ],
    });
  }

  const headInject = [
    `<title>${escapeHtmlAttr(entry.title)}</title>`,
    `<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />`,
    ...buildHreflangTags(canonicalUrl),
    `<meta name="author" content="John Innocent George (brownjnr) — LOWERVIBE Media House" />`,
    `<meta name="robots" content="${robotsContent}" />`,
    `<meta name="keywords" content="${escapeHtmlAttr(entry.keywords)}" />`,
    `<meta name="description" content="${escapeHtmlAttr(entry.description)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:locale" content="en_US" />`,
    `<meta property="og:site_name" content="LOWERVIBE" />`,
    `<meta property="og:title" content="${escapeHtmlAttr(entry.title)}" />`,
    `<meta property="og:description" content="${escapeHtmlAttr(entry.description)}" />`,
    `<meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />`,
    `<meta property="og:image" content="${escapeHtmlAttr(logoImg)}" />`,
    logoImg.startsWith('https://') ? `<meta property="og:image:secure_url" content="${escapeHtmlAttr(logoImg)}" />` : '',
    `<meta property="og:image:width" content="512" />`,
    `<meta property="og:image:height" content="512" />`,
    `<meta property="og:image:alt" content="${escapeHtmlAttr(entry.title)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtmlAttr(entry.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtmlAttr(entry.description)}" />`,
    `<meta name="twitter:image" content="${escapeHtmlAttr(logoImg)}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtmlAttr(entry.title)}" />`,
    `<script id="lv-structured-data" type="application/ld+json">${escapeJsonLd({
      '@context': 'https://schema.org',
      '@graph': graphNodes,
    })}</script>`,
  ]
    .filter(Boolean)
    .join('\n    ');

  const stripped = stripExistingSeoTags(html).replace('</head>', `    ${headInject}\n  </head>`);
  return injectCrawlableRootSnapshot(stripped, {
    heading: routeKey === 'home' ? 'LOWERVIBE — Stream Trending African Independent Music' : entry.title,
    summary: entry.description,
    imageUrl: logoImg,
    imageAlt: 'LOWERVIBE Logo',
    links: [
      { href: `${origin}/`, label: 'Home' },
      { href: `${origin}/charts`, label: 'Top Charts' },
      { href: `${origin}/discover`, label: 'Discover Genres' },
      { href: `${origin}/artists`, label: 'Artists Directory' },
      { href: `${origin}/search`, label: 'Search Music' },
      { href: `${origin}/artistcreator`, label: 'Creator Studio' },
      { href: `${origin}/about`, label: 'About LOWERVIBE' },
      { href: `${origin}/brownjnr`, label: 'Founder: John Innocent George (brownjnr)' },
    ],
  });
}

let sitemapCache: { expiresAt: number; xml: string; origin: string } | null = null;

async function buildDynamicSitemapXml(origin: string): Promise<string> {
  if (sitemapCache && sitemapCache.expiresAt > Date.now() && sitemapCache.origin === origin) {
    return sitemapCache.xml;
  }

  const today = new Date().toISOString().split('T')[0];
  const seenLocs = new Set<string>();
  const urls: Array<{
    loc: string;
    changefreq: string;
    priority: string;
    lastmod?: string;
    imageUrl?: string;
    imageTitle?: string;
  }> = [];

  const pushUrl = (entry: {
    loc: string;
    changefreq: string;
    priority: string;
    lastmod?: string;
    imageUrl?: string;
    imageTitle?: string;
  }) => {
    if (seenLocs.has(entry.loc)) return;
    seenLocs.add(entry.loc);
    urls.push(entry);
  };

  const defaultLogoUrl = `${origin}/icons/pwa-512x512.png`;
  [
    { loc: `${origin}/`, changefreq: 'daily', priority: '1.0', lastmod: today, imageUrl: defaultLogoUrl, imageTitle: 'LOWERVIBE — Independent African Music' },
    { loc: `${origin}/charts`, changefreq: 'daily', priority: '0.95', lastmod: today, imageUrl: `${origin}/og/charts/cover`, imageTitle: 'LOWERVIBE Top Charts' },
    { loc: `${origin}/discover`, changefreq: 'daily', priority: '0.9', lastmod: today, imageUrl: defaultLogoUrl, imageTitle: 'Discover African Music on LOWERVIBE' },
    { loc: `${origin}/artists`, changefreq: 'daily', priority: '0.9', lastmod: today, imageUrl: defaultLogoUrl, imageTitle: 'LOWERVIBE Independent Artists Directory' },
    { loc: `${origin}/search`, changefreq: 'daily', priority: '0.8', lastmod: today },
    { loc: `${origin}/brownjnr`, changefreq: 'weekly', priority: '0.9', lastmod: today },
    { loc: `${origin}/about`, changefreq: 'weekly', priority: '0.9', lastmod: today, imageUrl: defaultLogoUrl, imageTitle: 'About LOWERVIBE Media House' },
    { loc: `${origin}/artistcreator`, changefreq: 'weekly', priority: '0.75', lastmod: today },
    { loc: `${origin}/terms`, changefreq: 'monthly', priority: '0.4', lastmod: today },
    { loc: `${origin}/privacy`, changefreq: 'monthly', priority: '0.4', lastmod: today },
    { loc: `${origin}/copyright`, changefreq: 'monthly', priority: '0.4', lastmod: today },
  ].forEach(pushUrl);

  try {
    const [artistDocs, albumDocs, trackDocs] = await Promise.all([
      firestoreRunListQueryRest('artists', 200),
      firestoreRunListQueryRest('albums', 200),
      firestoreRunListQueryRest('tracks', 300),
    ]);

    for (const artist of artistDocs) {
      if (isExcludedDemoArtistRecord(artist)) continue;
      const slugOrId = String(artist.slug || artist.id || '').trim();
      if (!slugOrId) continue;
      const rawImg = pickFirstValidArtworkCandidate([artist.avatar, artist.banner]);
      const imgUrl = resolveSeoPublicImage(
        rawImg,
        origin,
        `/og/artist/${encodeURIComponent(slugOrId)}/cover`
      );
      pushUrl({
        loc: `${origin}/artists/${encodeURIComponent(slugOrId)}`,
        changefreq: 'weekly',
        priority: '0.8',
        lastmod: String(artist.__updateTime || today).slice(0, 10),
        imageUrl: imgUrl,
        imageTitle: String(artist.name || 'Artist on LOWERVIBE'),
      });
    }

    for (const album of albumDocs) {
      if (album.isDraft) continue;
      if (isExcludedDemoArtistRecord({ id: album.artistId, name: album.artistName })) continue;
      const docId = String(album.id || '').trim();
      if (!docId) continue;
      const rawImg = pickFirstValidArtworkCandidate([album.coverArt]);
      const imgUrl = resolveSeoPublicImage(
        rawImg,
        origin,
        `/og/album/${encodeURIComponent(docId)}/cover`
      );
      pushUrl({
        loc: `${origin}/albums/${encodeURIComponent(docId)}`,
        changefreq: 'weekly',
        priority: '0.85',
        lastmod: String(album.__updateTime || today).slice(0, 10),
        imageUrl: imgUrl,
        imageTitle: `${String(album.title || 'Album')} by ${String(album.artistName || 'Artist')}`,
      });
    }

    for (const track of trackDocs) {
      if (track.isDraft || track.isDeranked) continue;
      if (isExcludedDemoArtistRecord({ id: track.artistId, name: track.artistName })) continue;
      const docId = String(track.id || '').trim();
      if (!docId) continue;
      const rawImg = pickFirstValidArtworkCandidate([track.coverArt, track.artistAvatar]);
      const imgUrl = resolveSeoPublicImage(
        rawImg,
        origin,
        `/og/track/${encodeURIComponent(docId)}/cover`
      );
      pushUrl({
        loc: `${origin}/tracks/${encodeURIComponent(docId)}`,
        changefreq: 'weekly',
        priority: '0.7',
        lastmod: String(track.__updateTime || today).slice(0, 10),
        imageUrl: imgUrl,
        imageTitle: `${String(track.title || 'Song')} by ${String(track.artistName || 'Artist')}`,
      });
    }
  } catch {}

  const entries = urls
    .map((u) => {
      const imageNode =
        u.imageUrl && (u.imageUrl.startsWith('https://') || u.imageUrl.startsWith('http://'))
          ? `    <image:image>\n      <image:loc>${escapeHtmlAttr(u.imageUrl)}</image:loc>\n${
              u.imageTitle
                ? `      <image:title>${escapeHtmlAttr(u.imageTitle)}</image:title>\n`
                : ''
            }    </image:image>\n`
          : '';
      return `  <url>\n    <loc>${escapeHtmlAttr(u.loc)}</loc>\n${
        u.lastmod ? `    <lastmod>${u.lastmod}</lastmod>\n` : ''
      }    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n${imageNode}  </url>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${entries}\n</urlset>\n`;
  sitemapCache = {
    expiresAt: Date.now() + 60_000,
    xml,
    origin,
  };
  return xml;
}

function signTokenPayload(payload: Record<string, unknown>): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SERVER_SIGNING_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyTokenSignature(tokenSignature: string): { valid: boolean; payload?: Record<string, unknown> } {
  if (!tokenSignature || !tokenSignature.includes('.')) return { valid: false };
  const [encoded, sig] = tokenSignature.split('.');
  if (!encoded || !sig) return { valid: false };
  const expectedSig = crypto
    .createHmac('sha256', SERVER_SIGNING_SECRET)
    .update(encoded)
    .digest('base64url');
  if (sig.length !== expectedSig.length) return { valid: false };
  const matches = crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig));
  if (!matches) return { valid: false };
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Record<string, unknown>;
    return { valid: true, payload };
  } catch {
    return { valid: false };
  }
}

function isSafeMediaId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{4,128}$/.test(id);
}

interface MediaMeta {
  id: string;
  contentType: string;
  sizeBytes: number;
  ownerId?: string;
  createdAt: string;
}

async function fetchMediaFromFirestoreRest(assetId: string): Promise<{ buffer: Buffer; meta: MediaMeta } | null> {
  try {
    const baseUrl = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/${FIRESTORE_DATABASE_ID}/documents`;
    const docRes = await fetch(`${baseUrl}/mediaAssets/${encodeURIComponent(assetId)}`);
    if (!docRes.ok) return null;
    const docJson = (await docRes.json()) as {
      fields?: {
        contentType?: { stringValue?: string };
        dataBase64?: { stringValue?: string };
        chunkCount?: { integerValue?: string; doubleValue?: number };
        sizeBytes?: { integerValue?: string; doubleValue?: number };
        ownerId?: { stringValue?: string };
        createdAt?: { stringValue?: string };
      };
    };
    const fields = docJson.fields;
    if (!fields) return null;

    const contentType = fields.contentType?.stringValue || 'application/octet-stream';
    const createdAt = fields.createdAt?.stringValue || new Date().toISOString();
    const ownerId = fields.ownerId?.stringValue;

    let buffer: Buffer | null = null;
    if (fields.dataBase64?.stringValue) {
      buffer = Buffer.from(fields.dataBase64.stringValue, 'base64');
    } else {
      const chunkCountRaw = fields.chunkCount?.integerValue ?? fields.chunkCount?.doubleValue ?? 0;
      const chunkCount = Number(chunkCountRaw);
      if (chunkCount > 0) {
        const parts: Buffer[] = [];
        const batchSize = 6;
        for (let start = 0; start < chunkCount; start += batchSize) {
          const end = Math.min(chunkCount, start + batchSize);
          const indices = Array.from({ length: end - start }, (_, k) => start + k);
          const batchBuffers = await Promise.all(
            indices.map(async (idx) => {
              const cRes = await fetch(
                `${baseUrl}/mediaAssets/${encodeURIComponent(assetId)}/chunks/${idx}`
              );
              if (!cRes.ok) {
                throw new Error(`Missing chunk ${idx}`);
              }
              const cJson = (await cRes.json()) as {
                fields?: { dataBase64?: { stringValue?: string } };
              };
              const b64 = cJson.fields?.dataBase64?.stringValue;
              if (!b64) throw new Error(`Empty chunk ${idx}`);
              return Buffer.from(b64, 'base64');
            })
          );
          parts.push(...batchBuffers);
        }
        buffer = Buffer.concat(parts);
      }
    }

    if (!buffer || buffer.length === 0) return null;

    const meta: MediaMeta = {
      id: assetId,
      contentType,
      sizeBytes: buffer.length,
      ownerId,
      createdAt,
    };

    try {
      fs.writeFileSync(path.join(MEDIA_DIR, `${assetId}.bin`), buffer);
      fs.writeFileSync(path.join(MEDIA_DIR, `${assetId}.meta.json`), JSON.stringify(meta));
    } catch {}

    return { buffer, meta };
  } catch {
    return null;
  }
}

interface OtpRecord {
  hash: string;
  expiresAt: number;
  attempts: number;
  lastSentAt: number;
}

const otpStore = new Map<string, OtpRecord>();
const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_VERIFY_ATTEMPTS = 5;

type EmailTransporter = ReturnType<typeof nodemailer.createTransport>;

let cachedTransporter: EmailTransporter | null = null;
let cachedMode: 'smtp' | 'ethereal' = 'ethereal';

const PLACEHOLDER_ENV_TOKENS = new Set([
  'brownjnr',
  'placeholder',
  'changeme',
  'your_smtp_host',
  'your-smtp-host',
  'smtp.example.com',
  'example.com',
  'localhost',
  'none',
  'null',
  'undefined',
  'test',
]);

interface ResolvedSmtpConfig {
  source: 'env' | 'saved';
  host: string;
  port: number;
  user: string;
  pass: string;
  fromAddress: string;
  verifiedAt?: string;
}

interface EncryptedSmtpDiskRecord {
  iv: string;
  tag: string;
  data: string;
  fromAddress?: string;
  host?: string;
  port?: number;
  verifiedAt?: string;
}

interface EmailDeliveryLogEntry {
  id: string;
  templateId: string;
  recipientMasked: string;
  mode: 'smtp' | 'ethereal_free' | 'smtp_error' | 'not_configured';
  ok: boolean;
  messageId?: string;
  error?: string;
  createdAt: string;
}

const emailDeliveryRing = createBufferedJsonRingBuffer<EmailDeliveryLogEntry>(EMAIL_DELIVERY_LOG_PATH, 120, 2000);
let lastSmtpStatusError: string | null = null;
let lastSmtpSuccessAt: string | null = null;

function maskEmailAddressServer(email: string): string {
  const parts = String(email || '').trim().split('@');
  if (parts.length !== 2) return '***';
  const [local, domain] = parts;
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${'*'.repeat(Math.max(2, Math.min(6, local.length - visible.length)))}@${domain}`;
}

function getSmtpEncryptionKey(): Buffer {
  return crypto.createHash('sha256').update(`lv-smtp-v1:${SERVER_SIGNING_SECRET}`).digest();
}

function encryptSmtpSecretPayload(payload: Record<string, unknown>): EncryptedSmtpDiskRecord {
  const iv = crypto.randomBytes(12);
  const key = getSmtpEncryptionKey();
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    data: enc.toString('base64'),
    fromAddress: typeof payload.fromAddress === 'string' ? payload.fromAddress : undefined,
    host: typeof payload.host === 'string' ? payload.host : undefined,
    port: typeof payload.port === 'number' ? payload.port : undefined,
    verifiedAt: typeof payload.verifiedAt === 'string' ? payload.verifiedAt : undefined,
  };
}

function decryptSmtpSecretPayload(record: EncryptedSmtpDiskRecord): ResolvedSmtpConfig | null {
  try {
    const iv = Buffer.from(record.iv, 'base64');
    const tag = Buffer.from(record.tag, 'base64');
    const encrypted = Buffer.from(record.data, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', getSmtpEncryptionKey(), iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(decrypted) as Partial<ResolvedSmtpConfig>;
    if (!parsed.host || !parsed.user || !parsed.pass) return null;
    const port = Number(parsed.port || 465);
    return {
      source: 'saved',
      host: String(parsed.host).trim(),
      port: Number.isInteger(port) && port >= 1 && port <= 65535 ? port : 465,
      user: String(parsed.user).trim(),
      pass: String(parsed.pass),
      fromAddress: String(parsed.fromAddress || `LOWERVIBE <${parsed.user}>`).trim(),
      verifiedAt: parsed.verifiedAt,
    };
  } catch {
    return null;
  }
}

let cachedSavedSmtpConfig: ResolvedSmtpConfig | null | undefined = undefined;

function readSavedSmtpConfig(): ResolvedSmtpConfig | null {
  if (cachedSavedSmtpConfig !== undefined) {
    return cachedSavedSmtpConfig;
  }
  try {
    if (!fs.existsSync(SMTP_CONFIG_PATH)) {
      cachedSavedSmtpConfig = null;
      return null;
    }
    const parsed = JSON.parse(fs.readFileSync(SMTP_CONFIG_PATH, 'utf8')) as EncryptedSmtpDiskRecord;
    const decrypted = decryptSmtpSecretPayload(parsed);
    cachedSavedSmtpConfig = decrypted;
    return decrypted;
  } catch {
    cachedSavedSmtpConfig = null;
    return null;
  }
}

function writeSavedSmtpConfig(cfg: {
  host: string;
  port: number;
  user: string;
  pass: string;
  fromAddress: string;
  verifiedAt?: string;
}): ResolvedSmtpConfig {
  const cleanHost = cfg.host.trim();
  const cleanUser = cfg.user.trim();
  const normalizedPass = cleanHost.toLowerCase().includes('gmail')
    ? cfg.pass.replace(/\s+/g, '')
    : cfg.pass;
  const fullRecord: ResolvedSmtpConfig = {
    source: 'saved',
    host: cleanHost,
    port: cfg.port,
    user: cleanUser,
    pass: normalizedPass,
    fromAddress: cfg.fromAddress.trim() || `LOWERVIBE <${cleanUser}>`,
    verifiedAt: cfg.verifiedAt || new Date().toISOString(),
  };
  const encrypted = encryptSmtpSecretPayload(fullRecord as unknown as Record<string, unknown>);
  const tmpPath = `${SMTP_CONFIG_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(encrypted, null, 2), { mode: 0o600 });
  fs.renameSync(tmpPath, SMTP_CONFIG_PATH);
  cachedSavedSmtpConfig = fullRecord;
  cachedTransporter = null;
  lastSmtpStatusError = null;
  return fullRecord;
}

function clearSavedSmtpConfig() {
  try {
    if (fs.existsSync(SMTP_CONFIG_PATH)) {
      fs.rmSync(SMTP_CONFIG_PATH, { force: true });
    }
  } catch {}
  cachedSavedSmtpConfig = null;
  cachedTransporter = null;
}

function isPlaceholderToken(val: string | undefined): boolean {
  const clean = (val || '').trim().toLowerCase();
  return !clean || PLACEHOLDER_ENV_TOKENS.has(clean);
}

function hasValidSmtpEnv(): boolean {
  const host = (process.env.SMTP_HOST || '').trim();
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  const rawPort = (process.env.SMTP_PORT || '587').trim();
  if (isPlaceholderToken(host) || isPlaceholderToken(user) || isPlaceholderToken(pass)) {
    return false;
  }
  if (!host.includes('.') || !/^[a-z0-9.-]+$/i.test(host)) {
    return false;
  }
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return false;
  }
  return true;
}

function resolveEffectiveSmtpConfig(): ResolvedSmtpConfig | null {
  if (hasValidSmtpEnv()) {
    const host = (process.env.SMTP_HOST || '').trim();
    const user = (process.env.SMTP_USER || '').trim();
    const rawPass = (process.env.SMTP_PASS || '').trim();
    const pass = host.toLowerCase().includes('gmail') ? rawPass.replace(/\s+/g, '') : rawPass;
    const port = parseInt((process.env.SMTP_PORT || '587').trim(), 10) || 587;
    const rawFrom = (process.env.SMTP_FROM || '').trim();
    const fromAddress =
      rawFrom && !isPlaceholderToken(rawFrom) && /[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+/.test(rawFrom)
        ? rawFrom
        : user.includes('@')
        ? `LOWERVIBE <${user}>`
        : 'LOWERVIBE <no-reply@lowervibemusic.web.app>';
    return {
      source: 'env',
      host,
      port,
      user,
      pass,
      fromAddress,
    };
  }
  return readSavedSmtpConfig();
}

function hasValidSmtpConfig(): boolean {
  return Boolean(resolveEffectiveSmtpConfig());
}

function resolveEmailFromAddress(): string {
  const active = resolveEffectiveSmtpConfig();
  if (active?.fromAddress) {
    return active.fromAddress;
  }
  const rawFrom = (process.env.SMTP_FROM || '').trim();
  if (rawFrom && !isPlaceholderToken(rawFrom) && /[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+/.test(rawFrom)) {
    return rawFrom;
  }
  return 'LOWERVIBE <no-reply@lowervibemusic.web.app>';
}

function diagnoseSmtpError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || 'Unknown SMTP error');
  const lower = raw.toLowerCase();
  if (lower.includes('535') || lower.includes('username and password not accepted') || lower.includes('invalid login')) {
    return 'Gmail/SMTP rejected the login (535). For Gmail, enable 2-Step Verification and use a 16-character Google App Password (normal Gmail passwords fail).';
  }
  if (lower.includes('econnrefused') || lower.includes('enotfound')) {
    return 'Could not reach SMTP host/port. Verify SMTP Host (e.g. smtp.gmail.com) and Port (465 SSL or 587 TLS).';
  }
  if (lower.includes('etimedout') || lower.includes('timeout')) {
    return 'SMTP connection timed out. Try switching between Port 465 (SSL) and Port 587 (STARTTLS).';
  }
  if (lower.includes('550') || lower.includes('553') || lower.includes('sender')) {
    return 'SMTP sender address rejected. Set From Address to match your verified Gmail/SMTP email.';
  }
  return raw;
}

async function createEtherealTransporter(): Promise<{
  transporter: EmailTransporter;
  mode: 'ethereal';
} | null> {
  try {
    const testAccount = await Promise.race([
      nodemailer.createTestAccount(),
      new Promise<never>((_resolve, reject) =>
        setTimeout(() => reject(new Error('Ethereal test sandbox timed out')), 6000)
      ),
    ]);
    const transporter = nodemailer.createTransport({
      host: testAccount.smtp.host,
      port: testAccount.smtp.port,
      secure: testAccount.smtp.secure,
      connectionTimeout: 7000,
      greetingTimeout: 7000,
      socketTimeout: 10000,
      auth: {
        user: testAccount.user,
        pass: testAccount.pass,
      },
    });
    return { transporter, mode: 'ethereal' };
  } catch (err) {
    console.warn('[LOWERVIBE EMAIL] Ethereal test sandbox unavailable:', err);
    return null;
  }
}

async function getEmailTransporter(forceEthereal: boolean = false): Promise<{
  transporter: EmailTransporter | null;
  mode: 'smtp' | 'ethereal' | 'none';
}> {
  if (!forceEthereal && cachedTransporter && cachedMode === 'smtp') {
    return { transporter: cachedTransporter, mode: 'smtp' };
  }

  const smtpCfg = !forceEthereal ? resolveEffectiveSmtpConfig() : null;
  if (smtpCfg) {
    cachedTransporter = nodemailer.createTransport({
      host: smtpCfg.host,
      port: smtpCfg.port,
      secure: smtpCfg.port === 465,
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 12000,
      auth: { user: smtpCfg.user, pass: smtpCfg.pass },
    });
    cachedMode = 'smtp';
    return { transporter: cachedTransporter, mode: 'smtp' };
  }

  if (!forceEthereal && cachedTransporter && cachedMode === 'ethereal') {
    return { transporter: cachedTransporter, mode: 'ethereal' };
  }

  const eth = await createEtherealTransporter();
  if (!eth) {
    return { transporter: null, mode: 'none' };
  }
  cachedTransporter = eth.transporter;
  cachedMode = 'ethereal';
  return { transporter: cachedTransporter, mode: 'ethereal' };
}

function hashOtp(email: string, code: string): string {
  return crypto.createHash('sha256').update(`${email.toLowerCase()}:${code}`).digest('hex');
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    const cleanPath = (req.path || '/').toLowerCase();
    if (
      cleanPath.startsWith('/api') ||
      cleanPath.startsWith('/admin') ||
      cleanPath.startsWith('/administration') ||
      cleanPath.startsWith('/administrationside') ||
      cleanPath.startsWith('/account') ||
      cleanPath === '/login' ||
      cleanPath === '/register' ||
      cleanPath === '/forgot-password'
    ) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    } else if (
      cleanPath === '/' ||
      cleanPath === '/charts' ||
      cleanPath === '/discover' ||
      cleanPath === '/artists' ||
      cleanPath.startsWith('/artists/') ||
      cleanPath.startsWith('/a/') ||
      cleanPath.startsWith('/albums/') ||
      cleanPath.startsWith('/tracks/') ||
      cleanPath.startsWith('/s/') ||
      cleanPath === '/about' ||
      cleanPath === '/brownjnr' ||
      cleanPath === '/search' ||
      cleanPath === '/terms' ||
      cleanPath === '/privacy' ||
      cleanPath === '/copyright' ||
      cleanPath === '/artistcreator' ||
      cleanPath === '/studio'
    ) {
      res.setHeader('X-Robots-Tag', 'index, follow, max-image-preview:large, max-snippet:-1');
    }
    next();
  });

  app.use(express.json({ limit: '1mb' }));

  // Sliding-window bounded per-IP rate limiter for API routes
  const rateBuckets = new Map<string, { count: number; resetAt: number }>();
  const MAX_RATE_BUCKETS = 25000;
  const bucketCleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of rateBuckets.entries()) {
      if (entry.resetAt <= now) {
        rateBuckets.delete(key);
      }
    }
  }, 60_000);
  if (typeof bucketCleanupTimer.unref === 'function') {
    bucketCleanupTimer.unref();
  }

  app.use('/api', (req, res, next) => {
    const reqOrigin = String(req.headers.origin || '').trim();
    const isAllowedOrigin =
      !reqOrigin ||
      reqOrigin === 'https://lowervibemusic.web.app' ||
      reqOrigin === 'https://lowervibemusic.firebaseapp.com' ||
      /^https:\/\/ais-(?:dev|pre)-[a-z0-9-]+\.[a-z0-9.-]+\.run\.app$/i.test(reqOrigin) ||
      /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(reqOrigin);

    if (reqOrigin && isAllowedOrigin) {
      res.setHeader('Access-Control-Allow-Origin', reqOrigin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, Range, X-Asset-Id, X-Chunk-Index, X-Total-Chunks, X-Media-Content-Type, X-Owner-Id'
      );
      res.setHeader('Access-Control-Max-Age', '86400');
    }

    if (req.method === 'OPTIONS') {
      res.status(isAllowedOrigin ? 204 : 403).end();
      return;
    }

    // Allow media chunk streaming / GET fetches high throughput while bounding abuse
    const isStrictSensitive =
      req.path.startsWith('/auth/') || req.path.startsWith('/payouts/') || req.path.startsWith('/monetization/');
    const windowMs = 60_000;
    const maxReq = isStrictSensitive ? 30 : req.method === 'GET' ? 240 : 120;
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const bucketKey = `${isStrictSensitive ? 'strict' : 'std'}:${clientIp}`;
    const now = Date.now();

    let bucket = rateBuckets.get(bucketKey);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 1, resetAt: now + windowMs };
      setBoundedMapEntry(rateBuckets, bucketKey, bucket, MAX_RATE_BUCKETS);
      return next();
    }

    bucket.count += 1;
    if (bucket.count > maxReq) {
      const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        ok: false,
        error: 'Too many requests. Please wait a moment and try again.',
      });
      return;
    }
    return next();
  });

  // 1. Health check endpoint
  app.get('/health', (_req, res) => {
    const mem = process.memoryUsage();
    res.status(200).json({
      ok: true,
      status: 'healthy',
      db: 'firestore',
      auth: 'firebase+otp',
      uptimeSeconds: Math.round(process.uptime()),
      memoryRssMb: Math.round((mem.rss / (1024 * 1024)) * 10) / 10,
      cacheEntries: {
        seoArtists: seoArtistCache.size,
        seoTracks: seoTrackCache.size,
        rateBuckets: rateBuckets.size,
      },
      timestamp: new Date().toISOString(),
    });
  });

  // 2. API Status endpoint (clean runtime metadata — zero demo data)
  app.get('/api/status', (_req, res) => {
    res.status(200).json({
      ok: true,
      service: 'LOWERVIBE Audio Engine',
      version: '2026.5.0',
      environment: isProduction ? 'production' : 'development',
      catalog: {
        bitDepth: '24-bit / 96kHz Lossless FLAC',
        storage: 'firestore+media',
      },
      timestamp: new Date().toISOString(),
    });
  });

  // 2b. Fast Chunked Resumable Media Upload Endpoint (+ Cross-Origin support for Termux / Free Cloudflare Tunnel Media Nodes)
  app.use(['/api/media', '/api/media-stats'], (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Range, X-Asset-Id, X-Chunk-Index, X-Total-Chunks, X-Media-Content-Type, X-Owner-Id'
    );
    res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length, Accept-Ranges');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/media-stats', (_req, res) => {
    try {
      const files = fs.readdirSync(MEDIA_DIR).filter((name) => name.endsWith('.bin'));
      let totalBytes = 0;
      for (const file of files) {
        try {
          totalBytes += fs.statSync(path.join(MEDIA_DIR, file)).size;
        } catch {}
      }
      res.status(200).json({
        ok: true,
        storageMode: 'local_disk_node',
        filesCount: files.length,
        totalBytes,
        totalMb: Math.round((totalBytes / (1024 * 1024)) * 100) / 100,
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Stats failed.' });
    }
  });

  app.post(
    '/api/media/upload-chunk',
    express.raw({ type: 'application/octet-stream', limit: '4mb' }),
    (req, res) => {
      try {
        const assetId = String(req.query.assetId || req.header('x-asset-id') || '').trim();
        const chunkIndex = parseInt(String(req.query.chunkIndex ?? req.header('x-chunk-index') ?? '0'), 10);
        const totalChunks = parseInt(String(req.query.totalChunks ?? req.header('x-total-chunks') ?? '1'), 10);
        const contentType = String(
          req.query.contentType || req.header('x-media-content-type') || 'application/octet-stream'
        ).slice(0, 120);
        const ownerId = String(req.query.ownerId || req.header('x-owner-id') || '').slice(0, 128);

        if (!isSafeMediaId(assetId)) {
          res.status(400).json({ ok: false, error: 'Invalid media asset identifier.' });
          return;
        }
        if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || !Number.isInteger(totalChunks) || totalChunks < 1 || chunkIndex >= totalChunks) {
          res.status(400).json({ ok: false, error: 'Invalid chunk index or count.' });
          return;
        }

        const chunkBuffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        if (chunkBuffer.length === 0) {
          res.status(400).json({ ok: false, error: 'Empty upload chunk received.' });
          return;
        }

        const finalFilePath = path.join(MEDIA_DIR, `${assetId}.bin`);
        const metaPath = path.join(MEDIA_DIR, `${assetId}.meta.json`);

        if (totalChunks === 1) {
          fs.writeFileSync(finalFilePath, chunkBuffer);
          const meta: MediaMeta = {
            id: assetId,
            contentType,
            sizeBytes: chunkBuffer.length,
            ownerId,
            createdAt: new Date().toISOString(),
          };
          fs.writeFileSync(metaPath, JSON.stringify(meta));
          res.status(200).json({
            ok: true,
            completed: true,
            assetId,
            url: `/api/media/${assetId}`,
            bytes: chunkBuffer.length,
            contentType,
          });
          return;
        }

        const partDir = path.join(MEDIA_PARTS_DIR, assetId);
        fs.mkdirSync(partDir, { recursive: true });
        fs.writeFileSync(path.join(partDir, `${chunkIndex}.part`), chunkBuffer);

        const parts = fs.readdirSync(partDir);
        if (parts.length < totalChunks) {
          res.status(200).json({
            ok: true,
            completed: false,
            assetId,
            chunkIndex,
            receivedParts: parts.length,
            totalChunks,
          });
          return;
        }

        // Assemble all chunks cleanly in order into a temp file then atomically rename
        const tmpFinalPath = path.join(MEDIA_DIR, `.assembling_${assetId}.bin`);
        const fd = fs.openSync(tmpFinalPath, 'w');
        let totalSize = 0;
        try {
          for (let i = 0; i < totalChunks; i++) {
            const partFile = path.join(partDir, `${i}.part`);
            const data = fs.readFileSync(partFile);
            fs.writeSync(fd, data, 0, data.length, totalSize);
            totalSize += data.length;
          }
        } finally {
          fs.closeSync(fd);
        }
        fs.renameSync(tmpFinalPath, finalFilePath);

        const meta: MediaMeta = {
          id: assetId,
          contentType,
          sizeBytes: totalSize,
          ownerId,
          createdAt: new Date().toISOString(),
        };
        try {
          fs.writeFileSync(metaPath, JSON.stringify(meta));
          fs.rmSync(partDir, { recursive: true, force: true });
        } catch {}

        res.status(200).json({
          ok: true,
          completed: true,
          assetId,
          url: `/api/media/${assetId}`,
          bytes: totalSize,
          contentType,
        });
      } catch (err) {
        console.error('[LOWERVIBE] Media chunk upload error:', err);
        res.status(500).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Media upload failed on server.',
        });
      }
    }
  );

  // 2c. Serve Media with HTTP Range (206 Partial Content) + HEAD + Firestore REST Fallback
  app.head('/api/media/:assetId', async (req, res) => {
    const assetId = String(req.params.assetId || '').trim();
    if (!isSafeMediaId(assetId)) {
      res.status(400).end();
      return;
    }
    const filePath = path.join(MEDIA_DIR, `${assetId}.bin`);
    const metaPath = path.join(MEDIA_DIR, `${assetId}.meta.json`);
    let meta: MediaMeta | null = null;
    if (fs.existsSync(filePath) && fs.existsSync(metaPath)) {
      try {
        meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as MediaMeta;
      } catch {}
    }
    if (!meta || !fs.existsSync(filePath)) {
      const recovered = await fetchMediaFromFirestoreRest(assetId);
      if (!recovered) {
        res.status(404).end();
        return;
      }
      meta = recovered.meta;
    }
    const stat = fs.statSync(filePath);
    res.setHeader('Content-Type', meta.contentType || 'application/octet-stream');
    res.setHeader('Content-Length', String(stat.size));
    res.setHeader('Accept-Ranges', 'bytes');
    res.status(200).end();
  });

  app.get('/api/media/:assetId', async (req, res) => {
    const assetId = String(req.params.assetId || '').trim();
    if (!isSafeMediaId(assetId)) {
      res.status(400).send('Invalid media identifier.');
      return;
    }

    const filePath = path.join(MEDIA_DIR, `${assetId}.bin`);
    const metaPath = path.join(MEDIA_DIR, `${assetId}.meta.json`);

    let meta: MediaMeta | null = null;
    if (fs.existsSync(filePath) && fs.existsSync(metaPath)) {
      try {
        meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as MediaMeta;
      } catch {}
    }

    if (!meta || !fs.existsSync(filePath)) {
      const recovered = await fetchMediaFromFirestoreRest(assetId);
      if (!recovered) {
        res.status(404).send('Media asset not found.');
        return;
      }
      meta = recovered.meta;
    }

    const stat = fs.statSync(filePath);
    const totalSize = stat.size;
    const contentType = meta.contentType || 'application/octet-stream';

    res.setHeader('Content-Type', contentType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Access-Control-Allow-Origin', '*');

    const rangeHeader = req.headers.range;
    if (rangeHeader) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
      if (match) {
        const start = match[1] ? parseInt(match[1], 10) : 0;
        const end = match[2] ? Math.min(totalSize - 1, parseInt(match[2], 10)) : totalSize - 1;
        if (start >= totalSize || start > end) {
          res.status(416).setHeader('Content-Range', `bytes */${totalSize}`).end();
          return;
        }
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
        res.setHeader('Content-Length', String(end - start + 1));
        fs.createReadStream(filePath, { start, end }).pipe(res);
        return;
      }
    }

    res.status(200);
    res.setHeader('Content-Length', String(totalSize));
    fs.createReadStream(filePath).pipe(res);
  });

  app.delete('/api/media/:assetId', (req, res) => {
    const assetId = String(req.params.assetId || '').trim();
    if (!isSafeMediaId(assetId)) {
      res.status(400).json({ ok: false });
      return;
    }
    try {
      fs.rmSync(path.join(MEDIA_DIR, `${assetId}.bin`), { force: true });
      fs.rmSync(path.join(MEDIA_DIR, `${assetId}.meta.json`), { force: true });
      fs.rmSync(path.join(MEDIA_PARTS_DIR, assetId), { recursive: true, force: true });
    } catch {}
    res.status(200).json({ ok: true });
  });

  function getRequestOrigin(req: express.Request): string {
    const rawProto = req.get('x-forwarded-proto') || req.protocol || 'https';
    const proto = rawProto.split(',')[0].trim() === 'http' ? 'http' : 'https';
    const host = (req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim();
    if (host && /^[a-z0-9.-]+(?::\d+)?$/i.test(host)) {
      return `${proto}://${host}`;
    }
    return process.env.APP_URL || 'https://lowervibemusic.web.app';
  }

  const ALLOWED_EMAIL_TEMPLATE_IDS = new Set<LowervibeEmailTemplateId>([
    'otp_verification',
    'welcome_listener',
    'password_reset',
    'login_alert',
    'artist_status',
    'artist_verified',
    'monetization_status',
    'payout_update',
    'new_release_alert',
    'comeback_digest',
    'playlist_shared',
    'support_contact',
    'platform_announcement',
  ]);

  const AUTH_EMAIL_TEMPLATE_IDS = new Set<AuthEmailTemplateId>([
    'otp_verification',
    'welcome_listener',
    'password_reset',
    'login_alert',
  ]);

  let cachedAuthEmailTemplates: AuthEmailTemplatesConfig | null = null;
  let cachedAuthTemplatesSyncedAt = 0;

  function readAuthEmailTemplatesConfig(): AuthEmailTemplatesConfig {
    if (cachedAuthEmailTemplates) {
      return cachedAuthEmailTemplates;
    }
    try {
      if (!fs.existsSync(AUTH_EMAIL_TEMPLATES_PATH)) {
        return { ...DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS };
      }
      const parsed = JSON.parse(fs.readFileSync(AUTH_EMAIL_TEMPLATES_PATH, 'utf8'));
      const clean = sanitizeAuthEmailTemplatesConfig(parsed);
      cachedAuthEmailTemplates = clean;
      return clean;
    } catch {
      return { ...DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS };
    }
  }

  function writeAuthEmailTemplatesConfig(nextConfig: AuthEmailTemplatesConfig): AuthEmailTemplatesConfig {
    const clean = sanitizeAuthEmailTemplatesConfig(nextConfig);
    cachedAuthEmailTemplates = clean;
    cachedAuthTemplatesSyncedAt = Date.now();
    try {
      const tmpPath = `${AUTH_EMAIL_TEMPLATES_PATH}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(clean, null, 2));
      fs.renameSync(tmpPath, AUTH_EMAIL_TEMPLATES_PATH);
    } catch (err) {
      console.warn('[LOWERVIBE] Failed to persist auth email templates:', err);
    }
    return clean;
  }

  async function ensureAuthEmailTemplatesLoaded(idToken?: string): Promise<AuthEmailTemplatesConfig> {
    if (cachedAuthEmailTemplates && !idToken && Date.now() - cachedAuthTemplatesSyncedAt < 60_000) {
      return cachedAuthEmailTemplates;
    }
    if (fs.existsSync(AUTH_EMAIL_TEMPLATES_PATH) && !idToken) {
      const diskConfig = readAuthEmailTemplatesConfig();
      cachedAuthTemplatesSyncedAt = Date.now();
      return diskConfig;
    }
    const remoteDoc = await firestoreGetDocRest('config/auth_email_templates', idToken);
    cachedAuthTemplatesSyncedAt = Date.now();
    if (
      remoteDoc &&
      (remoteDoc.otp_verification ||
        remoteDoc.welcome_listener ||
        remoteDoc.password_reset ||
        remoteDoc.login_alert)
    ) {
      return writeAuthEmailTemplatesConfig({
        otp_verification: remoteDoc.otp_verification,
        welcome_listener: remoteDoc.welcome_listener,
        password_reset: remoteDoc.password_reset,
        login_alert: remoteDoc.login_alert || DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.login_alert,
      });
    }
    return readAuthEmailTemplatesConfig();
  }

  function mergeSavedAuthTemplate(input: LowervibeEmailTemplateInput): LowervibeEmailTemplateInput {
    if (!AUTH_EMAIL_TEMPLATE_IDS.has(input.templateId as AuthEmailTemplateId)) {
      return input;
    }
    const authId = input.templateId as AuthEmailTemplateId;
    const saved = readAuthEmailTemplatesConfig()[authId];
    const defaults = DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS[authId];

    const customBodyParagraphs =
      Array.isArray(input.bodyParagraphs) && input.bodyParagraphs.length > 0
        ? input.bodyParagraphs
        : input.messageBody
        ? [input.messageBody]
        : saved.introText !== defaults.introText
        ? [saved.introText]
        : undefined;

    return {
      ...input,
      eyebrow: input.eyebrow || (saved.eyebrow !== defaults.eyebrow ? saved.eyebrow : undefined),
      subject: input.subject || input.subjectLine || (saved.subject !== defaults.subject ? saved.subject : undefined),
      headline: input.headline || (saved.headline !== defaults.headline ? saved.headline : undefined),
      ...(customBodyParagraphs ? { bodyParagraphs: customBodyParagraphs } : {}),
      ctaLabel: input.ctaLabel || (saved.ctaLabel !== defaults.ctaLabel ? saved.ctaLabel : undefined),
      securityNote: input.securityNote || (saved.securityNote !== defaults.securityNote ? saved.securityNote : undefined),
      footerNote: input.footerNote || (saved.footerNote !== defaults.footerNote ? saved.footerNote : undefined),
      accentHex: input.accentHex || saved.accentHex,
    };
  }

  const emailDispatchThrottle = new Map<string, number>();

  async function dispatchLowervibeEmail(params: {
    to: string;
    template: LowervibeEmailTemplateInput;
    requireRealSmtp?: boolean;
    allowEtherealFallback?: boolean;
  }): Promise<{
    ok: boolean;
    mode: 'smtp' | 'ethereal_free' | 'smtp_error' | 'not_configured';
    previewUrl: string | null;
    messageId?: string;
    error?: string;
    rendered: ReturnType<typeof renderLowervibeEmail>;
  }> {
    await ensureAuthEmailTemplatesLoaded().catch(() => {});
    const mergedTemplate = mergeSavedAuthTemplate(params.template);
    const rendered = renderLowervibeEmail(mergedTemplate);
    const fromAddress = resolveEmailFromAddress();
    const mailPayload = {
      from: fromAddress,
      to: params.to,
      subject: rendered.subject,
      text: rendered.text,
      html: rendered.html,
    };

    const smtpActive = hasValidSmtpConfig();
    if (params.requireRealSmtp && !smtpActive) {
      const error =
        'Gmail/SMTP sender credentials are not configured yet. Connect Gmail App Password in Admin Portal -> Automatic Email Delivery (or set SMTP_HOST, SMTP_USER, SMTP_PASS in Secrets).';
      emailDeliveryRing.push({
        id: `elog_${Date.now()}`,
        templateId: rendered.templateId,
        recipientMasked: maskEmailAddressServer(params.to),
        mode: 'not_configured',
        ok: false,
        error,
        createdAt: new Date().toISOString(),
      });
      return { ok: false, mode: 'not_configured', previewUrl: null, error, rendered };
    }

    const { transporter, mode } = await getEmailTransporter(false);
    if (!transporter || mode === 'none') {
      const error =
        'No active SMTP credentials or sandbox transport available. Connect Gmail App Password in Admin Portal -> Automatic Email Delivery.';
      emailDeliveryRing.push({
        id: `elog_${Date.now()}`,
        templateId: rendered.templateId,
        recipientMasked: maskEmailAddressServer(params.to),
        mode: 'not_configured',
        ok: false,
        error,
        createdAt: new Date().toISOString(),
      });
      return { ok: false, mode: 'not_configured', previewUrl: null, error, rendered };
    }

    type SentInfo = Parameters<typeof nodemailer.getTestMessageUrl>[0] & { messageId?: string };

    if (mode === 'smtp') {
      try {
        const info = (await transporter.sendMail(mailPayload)) as SentInfo;
        lastSmtpStatusError = null;
        lastSmtpSuccessAt = new Date().toISOString();
        emailDeliveryRing.push({
          id: `elog_${Date.now()}`,
          templateId: rendered.templateId,
          recipientMasked: maskEmailAddressServer(params.to),
          mode: 'smtp',
          ok: true,
          messageId: info?.messageId,
          createdAt: lastSmtpSuccessAt,
        });
        return {
          ok: true,
          mode: 'smtp',
          previewUrl: null,
          messageId: info?.messageId,
          rendered,
        };
      } catch (err) {
        const diagnostic = diagnoseSmtpError(err);
        lastSmtpStatusError = diagnostic;
        cachedTransporter = null;
        console.error(`[LOWERVIBE EMAIL:${rendered.templateId}] Real SMTP delivery failed:`, err);
        emailDeliveryRing.push({
          id: `elog_${Date.now()}`,
          templateId: rendered.templateId,
          recipientMasked: maskEmailAddressServer(params.to),
          mode: 'smtp_error',
          ok: false,
          error: diagnostic,
          createdAt: new Date().toISOString(),
        });
        // Do NOT silently swallow real SMTP failures when requireRealSmtp is requested or credentials were configured
        if (params.requireRealSmtp || !params.allowEtherealFallback) {
          return {
            ok: false,
            mode: 'smtp_error',
            previewUrl: null,
            error: diagnostic,
            rendered,
          };
        }
      }
    }

    // Ethereal test sandbox preview ONLY (never pretends to reach real Gmail inbox)
    try {
      const fallback = mode === 'ethereal' ? { transporter, mode } : await getEmailTransporter(true);
      if (!fallback.transporter) {
        const error = 'Email sandbox preview unavailable and real Gmail SMTP is not connected yet.';
        return { ok: false, mode: 'not_configured', previewUrl: null, error, rendered };
      }
      const info = (await fallback.transporter.sendMail({
        ...mailPayload,
        from: 'LOWERVIBE <no-reply@lowervibemusic.web.app>',
      })) as SentInfo;
      const rawPreviewUrl = nodemailer.getTestMessageUrl(info);
      const previewUrl = typeof rawPreviewUrl === 'string' ? rawPreviewUrl : null;
      if (!previewUrl) {
        const error = 'Real Gmail SMTP is not connected yet and test preview inbox did not generate a URL.';
        return { ok: false, mode: 'not_configured', previewUrl: null, error, rendered };
      }
      emailDeliveryRing.push({
        id: `elog_${Date.now()}`,
        templateId: rendered.templateId,
        recipientMasked: maskEmailAddressServer(params.to),
        mode: 'ethereal_free',
        ok: true,
        messageId: info?.messageId,
        createdAt: new Date().toISOString(),
      });
      return { ok: true, mode: 'ethereal_free', previewUrl, messageId: info?.messageId, rendered };
    } catch (ethErr) {
      const error =
        ethErr instanceof Error
          ? ethErr.message
          : 'Email delivery failed and no Gmail SMTP credentials are configured.';
      cachedTransporter = null;
      emailDeliveryRing.push({
        id: `elog_${Date.now()}`,
        templateId: rendered.templateId,
        recipientMasked: maskEmailAddressServer(params.to),
        mode: 'not_configured',
        ok: false,
        error,
        createdAt: new Date().toISOString(),
      });
      return { ok: false, mode: 'not_configured', previewUrl: null, error, rendered };
    }
  }

  // Lightweight public status check so client Auth knows whether custom SMTP is active
  app.get('/api/auth/email-status', (_req, res) => {
    const cfg = resolveEffectiveSmtpConfig();
    res.status(200).json({
      ok: true,
      smtpConfigured: Boolean(cfg),
      source: cfg?.source || 'none',
      host: cfg?.host || null,
      customOtpReady: true,
    });
  });

  // 3. Real Email OTP Dispatch (uses customized LOWERVIBE signup template; never exposes raw OTP in JSON)
  app.post('/api/auth/send-otp', async (req, res) => {
    try {
      const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
      const cleanEmail = rawEmail.toLowerCase();
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        res.status(400).json({ ok: false, error: 'Please provide a valid email address.' });
        return;
      }

      const existing = otpStore.get(cleanEmail);
      const now = Date.now();
      if (existing && now - existing.lastSentAt < 10_000) {
        res.status(429).json({
          ok: false,
          error: 'Please wait a few seconds before requesting another verification email.',
        });
        return;
      }

      const code = crypto.randomInt(100000, 1000000).toString();
      setBoundedMapEntry(
        otpStore,
        cleanEmail,
        {
          hash: hashOtp(cleanEmail, code),
          expiresAt: now + OTP_TTL_MS,
          attempts: 0,
          lastSentAt: now,
        },
        10000
      );

      const language = 'en' as const;
      const recipientName =
        typeof req.body?.recipientName === 'string'
          ? req.body.recipientName.trim().slice(0, 80)
          : undefined;
      const origin = getRequestOrigin(req);
      const result = await dispatchLowervibeEmail({
        to: rawEmail,
        allowEtherealFallback: !hasValidSmtpConfig(),
        template: {
          templateId: 'otp_verification',
          recipientEmail: rawEmail,
          recipientName,
          language,
          origin,
          code,
          codeExpiresMinutes: Math.floor(OTP_TTL_MS / 60000),
          ctaUrl: '/',
        },
      });

      if (!result.ok) {
        res.status(502).json({
          ok: false,
          mode: result.mode,
          error: result.error || 'Unable to deliver verification email right now.',
        });
        return;
      }

      res.status(200).json({
        ok: true,
        mode: result.mode,
        deliveredToInbox: result.mode === 'smtp',
        previewUrl: result.previewUrl,
        expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
      });
    } catch (err) {
      console.error('[LOWERVIBE] Failed to send OTP email:', err);
      res.status(500).json({
        ok: false,
        error: 'Unable to dispatch verification email right now. Please try again.',
      });
    }
  });

  // 3a. Authenticated Signup Welcome Email Dispatch (sends custom welcome_listener to caller's verified Firebase email)
  app.post('/api/auth/send-welcome', async (req, res) => {
    try {
      const authUser = await verifyFirebaseBearerToken(req);
      if (!authUser || !authUser.email) {
        res.status(401).json({ ok: false, error: 'Unauthorized: sign in required.' });
        return;
      }

      const throttleKey = `welcome:${authUser.uid}`;
      const lastSent = emailDispatchThrottle.get(throttleKey) || 0;
      if (Date.now() - lastSent < 60_000) {
        res.status(200).json({ ok: true, skipped: true });
        return;
      }
      setBoundedMapEntry(emailDispatchThrottle, throttleKey, Date.now(), 2000);

      const language = 'en' as const;
      const recipientName =
        typeof req.body?.recipientName === 'string'
          ? req.body.recipientName.trim().slice(0, 80)
          : undefined;
      const origin = getRequestOrigin(req);

      const result = await dispatchLowervibeEmail({
        to: authUser.email,
        allowEtherealFallback: !hasValidSmtpConfig(),
        template: {
          templateId: 'welcome_listener',
          recipientEmail: authUser.email,
          recipientName,
          language,
          origin,
          ctaUrl: '/discover',
        },
      });

      res.status(result.ok ? 200 : 502).json({
        ok: result.ok,
        mode: result.mode,
        deliveredToInbox: result.mode === 'smtp',
        previewUrl: result.previewUrl,
        error: result.error,
      });
    } catch (err) {
      console.error('[LOWERVIBE] Welcome email dispatch failed:', err);
      res.status(500).json({
        ok: false,
        error: 'Unable to send welcome email right now.',
      });
    }
  });

  // 3a-1. Automatic Branded Password Reset Security Email
  app.post('/api/auth/send-password-reset-notice', async (req, res) => {
    try {
      const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
      const cleanEmail = rawEmail.toLowerCase();
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        res.status(200).json({ ok: true, skipped: true });
        return;
      }

      if (!hasValidSmtpConfig()) {
        res.status(200).json({
          ok: true,
          mode: 'firebase_auth',
          smtpConfigured: false,
          previewUrl: null,
        });
        return;
      }

      const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
      const throttleKey = `pwdreset:${clientIp}:${cleanEmail}`;
      const lastSent = emailDispatchThrottle.get(throttleKey) || 0;
      if (Date.now() - lastSent < 20_000) {
        res.status(200).json({ ok: true, skipped: true });
        return;
      }
      setBoundedMapEntry(emailDispatchThrottle, throttleKey, Date.now(), 2000);

      const language = 'en' as const;
      const origin = getRequestOrigin(req);

      const result = await dispatchLowervibeEmail({
        to: rawEmail,
        requireRealSmtp: true,
        template: {
          templateId: 'password_reset',
          recipientEmail: rawEmail,
          language,
          origin,
          subject: 'Password reset requested for your LOWERVIBE account',
          headline: 'Check your inbox for the reset link',
          bodyParagraphs: [
            'We received a password reset request for your LOWERVIBE account. Open the separate secure reset link email sent to this inbox to choose a new password.',
          ],
          ctaLabel: 'Return to Sign In',
          ctaUrl: '/login',
        },
      });

      res.status(200).json({
        ok: result.ok,
        mode: result.mode,
        smtpConfigured: true,
        error: result.error,
        previewUrl: null,
      });
    } catch (err) {
      console.warn('[LOWERVIBE] Password reset branded notice error:', err);
      res.status(200).json({ ok: true, skipped: true });
    }
  });

  // 3a-1b. Automatic Login Detector (Tracks known devices per UID; emails security alert & logs in-app alert on new device)
  interface UserKnownDeviceRecord {
    deviceId: string;
    deviceLabel: string;
    browserName: string;
    lastIp: string;
    locationLabel: string;
    firstSeenAt: string;
    lastSeenAt: string;
  }

  const loginDevicesMap = new Map<string, UserKnownDeviceRecord[]>();
  try {
    const savedDeviceRows = readJsonArray<{ uid: string; devices: UserKnownDeviceRecord[] }>(LOGIN_DEVICES_PATH);
    for (const row of savedDeviceRows) {
      if (row?.uid && Array.isArray(row.devices)) {
        setBoundedMapEntry(loginDevicesMap, row.uid, row.devices.slice(0, 15), 5000);
      }
    }
  } catch {}

  let loginDevicesFlushTimer: NodeJS.Timeout | null = null;
  function scheduleLoginDevicesFlush() {
    if (loginDevicesFlushTimer) return;
    loginDevicesFlushTimer = setTimeout(() => {
      loginDevicesFlushTimer = null;
      const serialized = Array.from(loginDevicesMap.entries()).map(([uid, devices]) => ({ uid, devices }));
      writeJsonArray(LOGIN_DEVICES_PATH, serialized);
    }, 800);
    if (typeof loginDevicesFlushTimer.unref === 'function') {
      loginDevicesFlushTimer.unref();
    }
  }

  function extractClientLocationSummary(req: express.Request): { ip: string; locationLabel: string } {
    const forwarded = (req.header('x-forwarded-for') || '').split(',')[0].trim();
    const rawIp = forwarded || req.ip || req.socket.remoteAddress || 'Unknown';
    const ip = rawIp.replace(/^::ffff:/, '').slice(0, 64);
    const country =
      req.header('cf-ipcountry') ||
      req.header('x-appengine-country') ||
      req.header('x-vercel-ip-country') ||
      '';
    const city = req.header('x-appengine-city') || req.header('x-vercel-ip-city') || '';
    const geoParts = [city, country].filter((p) => p && p.toUpperCase() !== 'ZZ').map((p) => p.trim());
    const locationLabel = geoParts.length > 0 ? `${geoParts.join(', ')} (${ip})` : `IP ${ip}`;
    return { ip, locationLabel };
  }

  app.post('/api/auth/login-alert', async (req, res) => {
    try {
      const authUser = await verifyFirebaseBearerToken(req);
      if (!authUser) {
        res.status(401).json({ ok: false, error: 'Unauthorized: sign in required.' });
        return;
      }

      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const rawDeviceId = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';
      const deviceId = /^[a-zA-Z0-9_-]{8,80}$/.test(rawDeviceId)
        ? rawDeviceId
        : crypto
            .createHash('sha256')
            .update(`${authUser.uid}:${req.header('user-agent') || 'unknown'}`)
            .digest('hex')
            .slice(0, 24);
      const deviceLabel =
        typeof body.deviceLabel === 'string' && body.deviceLabel.trim()
          ? body.deviceLabel.trim().slice(0, 80)
          : 'Web Browser';
      const browserName =
        typeof body.browserName === 'string' && body.browserName.trim()
          ? body.browserName.trim().slice(0, 60)
          : String(req.header('user-agent') || 'Browser').slice(0, 60);
      const loginMethod =
        typeof body.loginMethod === 'string' && body.loginMethod.trim()
          ? body.loginMethod.trim().slice(0, 40)
          : authUser.isGoogleProvider
          ? 'Google Sign-In'
          : 'Email & Password';
      const recipientName =
        typeof body.recipientName === 'string' && body.recipientName.trim()
          ? body.recipientName.trim().slice(0, 80)
          : authUser.email.split('@')[0] || 'Listener';
      const language = 'en' as const;
      const forceTest = Boolean(body.forceTest);

      const { ip, locationLabel } = extractClientLocationSummary(req);
      const nowIso = new Date().toISOString();
      const nowDisplay = new Date().toUTCString().replace(' GMT', ' UTC');

      const existingDevices = loginDevicesMap.get(authUser.uid) || [];
      const knownMatch = existingDevices.find((d) => d.deviceId === deviceId);
      const isNewDevice = forceTest || !knownMatch;

      const updatedRecord: UserKnownDeviceRecord = {
        deviceId,
        deviceLabel,
        browserName,
        lastIp: ip,
        locationLabel,
        firstSeenAt: knownMatch?.firstSeenAt || nowIso,
        lastSeenAt: nowIso,
      };
      const nextDevices = [
        updatedRecord,
        ...existingDevices.filter((d) => d.deviceId !== deviceId),
      ].slice(0, 15);
      setBoundedMapEntry(loginDevicesMap, authUser.uid, nextDevices, 5000);
      scheduleLoginDevicesFlush();

      if (!isNewDevice) {
        res.status(200).json({
          ok: true,
          isNewDevice: false,
          deviceLabel,
          locationLabel,
          emailSent: false,
        });
        return;
      }

      // Throttle alert emails slightly so rapid reload clicks don't spam within 2 minutes
      const alertKey = `login_alert:${authUser.uid}:${forceTest ? 'test' : deviceId}`;
      const prevAlert = emailDispatchThrottle.get(alertKey) || 0;
      const shouldSendEmail = Boolean(authUser.email) && (forceTest || Date.now() - prevAlert > 120_000);

      let emailResult: Awaited<ReturnType<typeof dispatchLowervibeEmail>> | null = null;
      if (shouldSendEmail && authUser.email) {
        setBoundedMapEntry(emailDispatchThrottle, alertKey, Date.now(), 2000);
        emailResult = await dispatchLowervibeEmail({
          to: authUser.email,
          requireRealSmtp: forceTest || hasValidSmtpConfig(),
          allowEtherealFallback: !hasValidSmtpConfig() && !forceTest,
          template: {
            templateId: 'login_alert',
            recipientEmail: authUser.email,
            recipientName,
            language,
            origin: getRequestOrigin(req),
            loginDevice: deviceLabel,
            loginBrowser: browserName,
            loginLocation: locationLabel,
            loginMethod,
            loginTime: nowDisplay,
            ctaUrl: '/account',
            secondaryCtaUrl: '/forgot-password',
          },
        });
      }

      // Also write an in-app security notification to Firestore scoped to this user
      const notifId = `sec_login_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      await firestoreCreateDocRest(
        'notifications',
        notifId,
        {
          id: notifId,
          userId: authUser.uid,
          ...(authUser.email ? { userEmail: authUser.email } : {}),
          type: 'account_security',
          category: 'essential',
          title: `New sign-in detected on ${deviceLabel}`,
          message: `Signed in via ${loginMethod} from ${locationLabel}. If this was not you, secure your account.`,
          actionLabel: 'Review Sessions',
          actionRoute: '/account',
          readBy: [],
          createdAt: nowIso,
        },
        authUser.idToken
      ).catch(() => false);

      res.status(200).json({
        ok: true,
        isNewDevice: true,
        deviceLabel,
        locationLabel,
        knownDevicesCount: nextDevices.length,
        emailSent: Boolean(emailResult?.ok),
        emailMode: emailResult?.mode || (hasValidSmtpConfig() ? 'skipped' : 'not_configured'),
        emailError: emailResult?.error || null,
        previewUrl: emailResult?.previewUrl || null,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Login detector error.',
      });
    }
  });

  // 3a-2. Admin Auth Email Templates (Signup, Welcome, Password Reset, Login Detector) Persistence Endpoints
  app.get('/api/admin/auth-email-templates', async (req, res) => {
    try {
      const authUser = await verifyFirebaseBearerToken(req);
      if (!authUser) {
        res.status(401).json({ ok: false, error: 'Unauthorized: admin sign-in required.' });
        return;
      }
      const isAdmin =
        authUser.email === PRIMARY_ADMIN_EMAIL &&
        authUser.emailVerified &&
        authUser.isGoogleProvider;
      if (!isAdmin) {
        res.status(403).json({ ok: false, error: 'Forbidden: verified administrator required.' });
        return;
      }

      const templates = await ensureAuthEmailTemplatesLoaded(authUser.idToken);
      const effectiveSmtp = resolveEffectiveSmtpConfig();
      res.status(200).json({
        ok: true,
        templates,
        smtpConfigured: Boolean(effectiveSmtp),
        smtpSource: effectiveSmtp?.source || 'none',
        deliveryMode: effectiveSmtp ? 'smtp' : 'not_configured',
        fromAddress: resolveEmailFromAddress(),
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to load auth email templates.',
      });
    }
  });

  app.put('/api/admin/auth-email-templates', async (req, res) => {
    try {
      const authUser = await verifyFirebaseBearerToken(req);
      if (!authUser) {
        res.status(401).json({ ok: false, error: 'Unauthorized: admin sign-in required.' });
        return;
      }
      const isAdmin =
        authUser.email === PRIMARY_ADMIN_EMAIL &&
        authUser.emailVerified &&
        authUser.isGoogleProvider;
      if (!isAdmin) {
        res.status(403).json({ ok: false, error: 'Forbidden: verified administrator required.' });
        return;
      }

      const rawTemplates =
        req.body && typeof req.body === 'object' && 'templates' in req.body
          ? (req.body as Record<string, unknown>).templates
          : req.body;
      const saved = writeAuthEmailTemplatesConfig(sanitizeAuthEmailTemplatesConfig(rawTemplates));
      const syncedFirestore = await firestoreSetDocRest(
        'config/auth_email_templates',
        {
          ...saved,
          updatedAt: new Date().toISOString(),
          updatedBy: authUser.email,
        },
        authUser.idToken
      );
      res.status(200).json({ ok: true, templates: saved, syncedFirestore });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to save auth email templates.',
      });
    }
  });

  // 3a-3. Admin Live Gmail / Free SMTP Connection & Diagnostics Endpoints (Secrets stay AES-256-GCM encrypted server-side)
  app.get('/api/admin/smtp-settings', async (req, res) => {
    try {
      const authUser = await verifyFirebaseBearerToken(req);
      if (!authUser) {
        res.status(401).json({ ok: false, error: 'Unauthorized: admin sign-in required.' });
        return;
      }
      const isAdmin =
        authUser.email === PRIMARY_ADMIN_EMAIL &&
        authUser.emailVerified &&
        authUser.isGoogleProvider;
      if (!isAdmin) {
        res.status(403).json({ ok: false, error: 'Forbidden: verified administrator required.' });
        return;
      }

      const active = resolveEffectiveSmtpConfig();
      res.status(200).json({
        ok: true,
        configured: Boolean(active),
        source: active?.source || 'none',
        host: active?.host || '',
        port: active?.port || 465,
        userMasked: active?.user ? maskEmailAddressServer(active.user) : '',
        fromAddress: resolveEmailFromAddress(),
        verifiedAt: active?.verifiedAt || null,
        lastError: lastSmtpStatusError,
        lastSuccessAt: lastSmtpSuccessAt,
        recentDeliveryLogs: emailDeliveryRing.getAll().slice(0, 20),
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to load SMTP configuration.',
      });
    }
  });

  app.put('/api/admin/smtp-settings', async (req, res) => {
    try {
      const authUser = await verifyFirebaseBearerToken(req);
      if (!authUser) {
        res.status(401).json({ ok: false, error: 'Unauthorized: admin sign-in required.' });
        return;
      }
      const isAdmin =
        authUser.email === PRIMARY_ADMIN_EMAIL &&
        authUser.emailVerified &&
        authUser.isGoogleProvider;
      if (!isAdmin) {
        res.status(403).json({ ok: false, error: 'Forbidden: verified administrator required.' });
        return;
      }

      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const host = String(body.host || '').trim().toLowerCase();
      const port = parseInt(String(body.port || '465').trim(), 10);
      const user = String(body.user || '').trim();
      const existingSaved = readSavedSmtpConfig();
      const rawPass = String(body.pass || '');
      const pass = rawPass === '__KEEP__' && existingSaved ? existingSaved.pass : rawPass;
      const fromAddress =
        String(body.fromAddress || '').trim() ||
        (user.includes('@') ? `LOWERVIBE <${user}>` : 'LOWERVIBE <no-reply@lowervibemusic.web.app>');

      if (!host || !host.includes('.') || !/^[a-z0-9.-]+$/i.test(host)) {
        res.status(400).json({ ok: false, error: 'Enter a valid SMTP host (e.g. smtp.gmail.com).' });
        return;
      }
      if (!Number.isInteger(port) || port < 1 || port > 65535) {
        res.status(400).json({ ok: false, error: 'Enter a valid SMTP port (465 for SSL or 587 for STARTTLS).' });
        return;
      }
      if (!user || !pass) {
        res.status(400).json({ ok: false, error: 'SMTP username/email and password/App Password are required.' });
        return;
      }

      const normalizedPass = host.includes('gmail') ? pass.replace(/\s+/g, '') : pass;
      const testTransporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        connectionTimeout: 9000,
        greetingTimeout: 9000,
        socketTimeout: 12000,
        auth: { user, pass: normalizedPass },
      });

      try {
        await testTransporter.verify();
      } catch (verifyErr) {
        const diagnostic = diagnoseSmtpError(verifyErr);
        lastSmtpStatusError = diagnostic;
        res.status(400).json({
          ok: false,
          verified: false,
          error: diagnostic,
        });
        return;
      }

      const saved = writeSavedSmtpConfig({
        host,
        port,
        user,
        pass: normalizedPass,
        fromAddress,
        verifiedAt: new Date().toISOString(),
      });

      res.status(200).json({
        ok: true,
        verified: true,
        source: saved.source,
        host: saved.host,
        port: saved.port,
        userMasked: maskEmailAddressServer(saved.user),
        fromAddress: saved.fromAddress,
        verifiedAt: saved.verifiedAt,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to save SMTP configuration.',
      });
    }
  });

  app.delete('/api/admin/smtp-settings', async (req, res) => {
    try {
      const authUser = await verifyFirebaseBearerToken(req);
      if (!authUser) {
        res.status(401).json({ ok: false, error: 'Unauthorized: admin sign-in required.' });
        return;
      }
      const isAdmin =
        authUser.email === PRIMARY_ADMIN_EMAIL &&
        authUser.emailVerified &&
        authUser.isGoogleProvider;
      if (!isAdmin) {
        res.status(403).json({ ok: false, error: 'Forbidden: verified administrator required.' });
        return;
      }
      clearSavedSmtpConfig();
      lastSmtpStatusError = null;
      res.status(200).json({ ok: true });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to clear saved SMTP settings.',
      });
    }
  });

  app.post('/api/admin/smtp-test', async (req, res) => {
    try {
      const authUser = await verifyFirebaseBearerToken(req);
      if (!authUser) {
        res.status(401).json({ ok: false, error: 'Unauthorized: admin sign-in required.' });
        return;
      }
      const isAdmin =
        authUser.email === PRIMARY_ADMIN_EMAIL &&
        authUser.emailVerified &&
        authUser.isGoogleProvider;
      if (!isAdmin) {
        res.status(403).json({ ok: false, error: 'Forbidden: verified administrator required.' });
        return;
      }

      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const toEmail = String(body.to || authUser.email || '').trim();
      const rawTemplateId = String(body.templateId || 'otp_verification') as LowervibeEmailTemplateId;
      if (!toEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
        res.status(400).json({ ok: false, error: 'Enter a valid Gmail/recipient address.' });
        return;
      }
      if (!ALLOWED_EMAIL_TEMPLATE_IDS.has(rawTemplateId)) {
        res.status(400).json({ ok: false, error: 'Invalid templateId.' });
        return;
      }

      const origin = getRequestOrigin(req);
      const { ip, locationLabel } = extractClientLocationSummary(req);
      const sampleInput: LowervibeEmailTemplateInput = {
        templateId: rawTemplateId,
        recipientEmail: toEmail,
        recipientName: String(body.recipientName || 'LOWERVIBE Member').trim(),
        language: 'en',
        origin,
        ...(rawTemplateId === 'otp_verification' ? { code: '482910', codeExpiresMinutes: 10 } : {}),
        ...(rawTemplateId === 'login_alert'
          ? {
              loginDevice: 'Chrome · Desktop Session',
              loginBrowser: 'Chrome Browser',
              loginLocation: `${locationLabel} (${ip})`,
              loginMethod: 'Google Sign-In',
              loginTime: new Date().toUTCString().replace(' GMT', ' UTC'),
            }
          : {}),
        ...(rawTemplateId === 'comeback_digest'
          ? {
              slotLabel: 'Your Daily Mix',
              trackTitle: 'Midnight In Nsanje',
              artistName: 'LOWERVIBE Artist',
              genre: 'Afro-Fusion',
              durationText: '3:28',
              ctaUrl: '/discover',
            }
          : {}),
      };

      const result = await dispatchLowervibeEmail({
        to: toEmail,
        requireRealSmtp: true,
        template: sampleInput,
      });

      res.status(result.ok ? 200 : 502).json({
        ok: result.ok,
        deliveredToGmail: result.ok && result.mode === 'smtp',
        mode: result.mode,
        messageId: result.messageId || null,
        error: result.error || null,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'SMTP test failed.',
      });
    }
  });

  // 3b. Unified Reusable Free Email Template Preview Endpoint
  app.post('/api/email/preview', async (req, res) => {
    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const rawTemplateId = String(body.templateId || 'platform_announcement') as LowervibeEmailTemplateId;
      if (!ALLOWED_EMAIL_TEMPLATE_IDS.has(rawTemplateId)) {
        res.status(400).json({ ok: false, error: 'Unsupported email templateId.' });
        return;
      }
      await ensureAuthEmailTemplatesLoaded().catch(() => {});
      const rendered = renderLowervibeEmail(
        mergeSavedAuthTemplate({
          ...(body as unknown as LowervibeEmailTemplateInput),
          templateId: rawTemplateId,
          origin: typeof body.origin === 'string' && body.origin ? body.origin : getRequestOrigin(req),
        })
      );
      res.status(200).json({ ok: true, rendered });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to preview email template.',
      });
    }
  });

  // 3c. Unified Authenticated Service Email Dispatch Endpoint (free SMTP / Ethereal across all LOWERVIBE services)
  app.post('/api/email/send-template', async (req, res) => {
    try {
      const authUser = await verifyFirebaseBearerToken(req);
      if (!authUser) {
        res.status(401).json({ ok: false, error: 'Unauthorized: sign in required to dispatch emails.' });
        return;
      }

      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const rawTo = String(body.to || body.recipientEmail || authUser.email || '').trim();
      const cleanTo = rawTo.toLowerCase();
      if (!cleanTo || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanTo)) {
        res.status(400).json({ ok: false, error: 'Provide a valid recipient email address.' });
        return;
      }

      const rawTemplateId = String(body.templateId || 'platform_announcement') as LowervibeEmailTemplateId;
      if (!ALLOWED_EMAIL_TEMPLATE_IDS.has(rawTemplateId)) {
        res.status(400).json({ ok: false, error: 'Unsupported email templateId.' });
        return;
      }

      const isAdmin =
        authUser.email === PRIMARY_ADMIN_EMAIL &&
        authUser.emailVerified &&
        authUser.isGoogleProvider;

      // Non-admin users may only send to their own verified email, or support contact inquiries to admin
      const isSelfTarget = Boolean(authUser.email) && cleanTo === authUser.email.toLowerCase();
      const isSupportInquiry = rawTemplateId === 'support_contact' && cleanTo === PRIMARY_ADMIN_EMAIL;
      if (!isAdmin && !isSelfTarget && !isSupportInquiry) {
        res.status(403).json({
          ok: false,
          error: 'Forbidden: only verified administrators can send emails to other addresses.',
        });
        return;
      }

      const throttleKey = `${authUser.uid}:${rawTemplateId}:${cleanTo}`;
      const lastSent = emailDispatchThrottle.get(throttleKey) || 0;
      if (!isAdmin && Date.now() - lastSent < 8_000) {
        res.status(429).json({
          ok: false,
          error: 'Please wait a few seconds before sending another email of this type.',
        });
        return;
      }
      setBoundedMapEntry(emailDispatchThrottle, throttleKey, Date.now(), 2000);

      const result = await dispatchLowervibeEmail({
        to: rawTo,
        requireRealSmtp: hasValidSmtpConfig(),
        allowEtherealFallback: !hasValidSmtpConfig(),
        template: {
          ...(body as unknown as LowervibeEmailTemplateInput),
          templateId: rawTemplateId,
          recipientEmail: rawTo,
          origin: typeof body.origin === 'string' && body.origin ? body.origin : getRequestOrigin(req),
        },
      });

      if (!result.ok) {
        res.status(502).json({
          ok: false,
          mode: result.mode,
          error: result.error || 'Unable to send email.',
          rendered: result.rendered,
        });
        return;
      }

      res.status(200).json({
        ok: true,
        mode: result.mode,
        deliveredToInbox: result.mode === 'smtp',
        previewUrl: result.previewUrl,
        rendered: result.rendered,
      });
    } catch (err) {
      console.error('[LOWERVIBE] Service email send failed:', err);
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to send email right now.',
      });
    }
  });

  // 4. Server-Side OTP Verification
  app.post('/api/auth/verify-otp', (req, res) => {
    const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim() : '';

    if (!rawEmail || !/^\d{6}$/.test(rawCode)) {
      res.status(400).json({ ok: false, verified: false, error: 'Enter the 6-digit code from your email.' });
      return;
    }

    const record = otpStore.get(rawEmail);
    if (!record) {
      res.status(400).json({ ok: false, verified: false, error: 'No active verification code found. Request a new email.' });
      return;
    }

    if (Date.now() > record.expiresAt) {
      otpStore.delete(rawEmail);
      res.status(400).json({ ok: false, verified: false, error: 'Verification code expired. Request a new code.' });
      return;
    }

    if (record.attempts >= MAX_VERIFY_ATTEMPTS) {
      otpStore.delete(rawEmail);
      res.status(429).json({ ok: false, verified: false, error: 'Too many incorrect attempts. Request a new email.' });
      return;
    }

    const candidateHash = hashOtp(rawEmail, rawCode);
    const matches = crypto.timingSafeEqual(Buffer.from(candidateHash), Buffer.from(record.hash));
    if (!matches) {
      record.attempts += 1;
      otpStore.set(rawEmail, record);
      res.status(401).json({
        ok: false,
        verified: false,
        error: `Invalid code. ${MAX_VERIFY_ATTEMPTS - record.attempts} attempt(s) remaining.`,
      });
      return;
    }

    otpStore.delete(rawEmail);
    res.status(200).json({ ok: true, verified: true });
  });

  // 4b. Real Backend Monetization Approval Token Generator
  app.post('/api/monetization/approve-token', async (req, res) => {
    try {
      const authUser = await verifyFirebaseBearerToken(req);
      if (!authUser) {
        res.status(401).json({ ok: false, error: 'Unauthorized: valid Firebase sign-in token required.' });
        return;
      }

      const artistId = String(req.body?.artistId || '').trim();
      if (!isSafeMediaId(artistId)) {
        res.status(400).json({ ok: false, error: 'Invalid artistId.' });
        return;
      }

      const [artistDoc, configDoc, artistTracks] = await Promise.all([
        firestoreGetDocRest(`artists/${encodeURIComponent(artistId)}`, authUser.idToken),
        firestoreGetDocRest('config/platform', authUser.idToken),
        firestoreQueryEqualsRest('tracks', 'artistId', artistId, authUser.idToken),
      ]);

      if (!artistDoc) {
        res.status(404).json({ ok: false, error: 'Artist record not found in Firestore.' });
        return;
      }

      const isAdmin =
        authUser.email === PRIMARY_ADMIN_EMAIL &&
        authUser.emailVerified &&
        authUser.isGoogleProvider;
      const isArtistOwner =
        artistDoc.ownerId === authUser.uid ||
        artistDoc.ownerUserId === authUser.uid ||
        artistDoc.claimedByUserId === authUser.uid;

      if (!isAdmin && !isArtistOwner) {
        res.status(403).json({
          ok: false,
          error: 'Forbidden: only the artist owner or verified administrator can request an approval token.',
        });
        return;
      }

      if (artistDoc.monetizationStatus === 'suspended' && !isAdmin) {
        res.status(403).json({
          ok: false,
          error: artistDoc.monetizationRevokedReason || 'Monetization is suspended.',
        });
        return;
      }

      const reqPublishedTracks = Number(configDoc?.requiredPublishedTracks ?? 3);
      const reqPlays30d = Number(configDoc?.requiredPlays30d ?? 500);
      const reqFollowers = Number(configDoc?.requiredFollowers ?? 50);
      const maxStrikes = Number(configDoc?.maxActiveStrikes ?? 0);

      const publishedTracks = artistTracks.filter((t) => !t.isDraft && !t.isDeranked);
      const totalPlays = publishedTracks.reduce((sum, t) => sum + Number(t.plays || 0), 0);
      const followersCount = Number(artistDoc.followersCount || 0);
      const copyrightStrikes = Number(artistDoc.copyrightStrikes || 0);

      if (!isAdmin) {
        if (
          publishedTracks.length < reqPublishedTracks ||
          totalPlays < reqPlays30d ||
          followersCount < reqFollowers ||
          copyrightStrikes > maxStrikes
        ) {
          res.status(403).json({
            ok: false,
            error: `Eligibility criteria not met yet (${publishedTracks.length}/${reqPublishedTracks} tracks, ${totalPlays}/${reqPlays30d} plays, ${followersCount}/${reqFollowers} followers, ${copyrightStrikes} strikes).`,
          });
          return;
        }
      }

      const issuedAt = new Date().toISOString();
      const shortHex = crypto.randomBytes(4).toString('hex').toUpperCase();
      const artistTag = artistId.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase() || 'LV';
      const approvalToken = `LV-APP-${artistTag}-${shortHex}`;
      const approvedBy = isAdmin ? authUser.email : 'auto-eligibility';

      const payload = {
        v: 1,
        kind: 'LV_MON_APPROVAL',
        jti: approvalToken,
        artistId,
        uid: authUser.uid,
        approvedBy,
        issuedAt,
        criteriaSnapshot: {
          publishedTracks: publishedTracks.length,
          totalPlays,
          followersCount,
          copyrightStrikes,
        },
      };
      const tokenSignature = signTokenPayload(payload);

      const existingLedger = readJsonArray<Record<string, unknown>>(APPROVAL_LEDGER_PATH).filter(
        (row) => row.artistId !== artistId
      );
      existingLedger.unshift({
        approvalToken,
        tokenSignature,
        ...payload,
      });
      writeJsonArray(APPROVAL_LEDGER_PATH, existingLedger.slice(0, 1000));

      const recipientTarget = String(artistDoc.contactEmail || authUser.email || '').trim();
      if (recipientTarget && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientTarget)) {
        void dispatchLowervibeEmail({
          to: recipientTarget,
          template: {
            templateId: 'monetization_status',
            recipientName: String(artistDoc.name || ''),
            recipientEmail: recipientTarget,
            artistName: String(artistDoc.name || ''),
            status: 'approved',
            origin: getRequestOrigin(req),
            metaRows: [
              { label: 'Approval Token', value: approvalToken },
              { label: 'Published Tracks', value: String(publishedTracks.length) },
              { label: 'Followers', value: String(followersCount) },
            ],
          },
        }).catch(() => {});
      }

      res.status(200).json({
        ok: true,
        approvalToken,
        tokenSignature,
        issuedAt,
        approvedBy,
        criteriaSnapshot: payload.criteriaSnapshot,
      });
    } catch (err) {
      console.error('[LOWERVIBE] Approve token error:', err);
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Approval token generation failed.',
      });
    }
  });

  // 4c. Real Backend Administration Artist Verification Evaluator & Token Generator
  app.post('/api/verification/evaluate', async (req, res) => {
    try {
      const authUser = await verifyFirebaseBearerToken(req);
      if (!authUser) {
        res.status(401).json({ ok: false, error: 'Unauthorized: valid Firebase sign-in token required.' });
        return;
      }

      const artistId = String(req.body?.artistId || '').trim();
      if (!isSafeMediaId(artistId)) {
        res.status(400).json({ ok: false, error: 'Invalid artistId.' });
        return;
      }

      const [artistDoc, configDoc, artistTracks] = await Promise.all([
        firestoreGetDocRest(`artists/${encodeURIComponent(artistId)}`, authUser.idToken),
        firestoreGetDocRest('config/platform', authUser.idToken),
        firestoreQueryEqualsRest('tracks', 'artistId', artistId, authUser.idToken),
      ]);

      if (!artistDoc) {
        res.status(404).json({ ok: false, error: 'Artist record not found in Firestore.' });
        return;
      }

      const isAdmin =
        authUser.email === PRIMARY_ADMIN_EMAIL &&
        authUser.emailVerified &&
        authUser.isGoogleProvider;
      const isArtistOwner =
        artistDoc.ownerId === authUser.uid ||
        artistDoc.ownerUserId === authUser.uid ||
        artistDoc.claimedByUserId === authUser.uid;

      if (!isAdmin && !isArtistOwner) {
        res.status(403).json({
          ok: false,
          error: 'Forbidden: only the artist owner or verified administrator can request verification.',
        });
        return;
      }

      if (!isAdmin && configDoc?.autoVerifyArtists === false) {
        res.status(403).json({
          ok: false,
          error: 'Automatic artist verification is currently paused by Administration.',
        });
        return;
      }

      if (artistDoc.monetizationStatus === 'suspended' && !isAdmin) {
        res.status(403).json({
          ok: false,
          error: artistDoc.monetizationRevokedReason || 'Account is suspended and cannot receive verification.',
        });
        return;
      }

      const reqPublishedTracks = Number(configDoc?.requiredPublishedTracks ?? 3);
      const reqPlays30d = Number(configDoc?.requiredPlays30d ?? 500);
      const reqFollowers = Number(configDoc?.requiredFollowers ?? 50);
      const maxStrikes = Number(configDoc?.maxActiveStrikes ?? 0);

      const publishedTracks = artistTracks.filter((t) => !t.isDraft && !t.isDeranked);
      const totalPlays = publishedTracks.reduce((sum, t) => sum + Number(t.plays || 0), 0);
      const followersCount = Number(artistDoc.followersCount || 0);
      const copyrightStrikes = Number(artistDoc.copyrightStrikes || 0);

      if (!isAdmin) {
        if (
          publishedTracks.length < reqPublishedTracks ||
          totalPlays < reqPlays30d ||
          followersCount < reqFollowers ||
          copyrightStrikes > maxStrikes
        ) {
          res.status(403).json({
            ok: false,
            error: `Verification requirements not met yet (${publishedTracks.length}/${reqPublishedTracks} tracks, ${totalPlays}/${reqPlays30d} plays, ${followersCount}/${reqFollowers} followers, ${copyrightStrikes}/${maxStrikes} strikes).`,
          });
          return;
        }
      }

      const issuedAt = new Date().toISOString();
      const shortHex = crypto.randomBytes(4).toString('hex').toUpperCase();
      const artistTag = artistId.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase() || 'LV';
      const verificationToken = `LV-VER-${artistTag}-${shortHex}`;
      const verifiedBy = isAdmin ? authUser.email : 'administration-auto';

      const payload = {
        v: 1,
        kind: 'LV_ARTIST_VERIFICATION',
        jti: verificationToken,
        artistId,
        uid: authUser.uid,
        verifiedBy,
        issuedAt,
        criteriaSnapshot: {
          publishedTracks: publishedTracks.length,
          totalPlays,
          followersCount,
          copyrightStrikes,
        },
      };
      const tokenSignature = signTokenPayload(payload);

      const existingLedger = readJsonArray<Record<string, unknown>>(VERIFICATION_LEDGER_PATH).filter(
        (row) => row.artistId !== artistId
      );
      existingLedger.unshift({
        verificationToken,
        tokenSignature,
        ...payload,
      });
      writeJsonArray(VERIFICATION_LEDGER_PATH, existingLedger.slice(0, 1000));

      const verifyEmailTarget = String(artistDoc.contactEmail || authUser.email || '').trim();
      if (verifyEmailTarget && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(verifyEmailTarget)) {
        void dispatchLowervibeEmail({
          to: verifyEmailTarget,
          template: {
            templateId: 'artist_verified',
            recipientName: String(artistDoc.name || ''),
            recipientEmail: verifyEmailTarget,
            artistName: String(artistDoc.name || ''),
            origin: getRequestOrigin(req),
            ctaUrl: `/artists/${encodeURIComponent(String(artistDoc.slug || artistId))}`,
            metaRows: [
              { label: 'Verification Token', value: verificationToken },
              { label: 'Tracks Published', value: String(publishedTracks.length) },
              { label: 'Total Plays', value: totalPlays.toLocaleString() },
            ],
          },
        }).catch(() => {});
      }

      res.status(200).json({
        ok: true,
        verificationToken,
        tokenSignature,
        issuedAt,
        verifiedBy,
        criteriaSnapshot: payload.criteriaSnapshot,
      });
    } catch (err) {
      console.error('[LOWERVIBE] Verification evaluation error:', err);
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Verification evaluation failed.',
      });
    }
  });

  // 4c. Real Backend Payout Settlement Token Generator (Server-Verified Balance & Eligibility)
  app.post('/api/payouts/generate-token', async (req, res) => {
    try {
      const authUser = await verifyFirebaseBearerToken(req);
      if (!authUser) {
        res.status(401).json({ ok: false, error: 'Unauthorized: valid Firebase sign-in token required.' });
        return;
      }

      const artistId = String(req.body?.artistId || '').trim();
      const payoutMethodId = String(req.body?.payoutMethodId || '').trim();
      const grossAmountMwk = Math.round(Number(req.body?.grossAmountMwk || 0));

      if (!isSafeMediaId(artistId) || !isSafeMediaId(payoutMethodId)) {
        res.status(400).json({ ok: false, error: 'Invalid artist or payout method identifier.' });
        return;
      }
      if (!Number.isFinite(grossAmountMwk) || grossAmountMwk <= 0) {
        res.status(400).json({ ok: false, error: 'Enter a valid positive withdrawal amount.' });
        return;
      }

      const [artistDoc, methodDoc, configDoc, artistTracks, priorRequests] = await Promise.all([
        firestoreGetDocRest(`artists/${encodeURIComponent(artistId)}`, authUser.idToken),
        firestoreGetDocRest(`payoutMethods/${encodeURIComponent(payoutMethodId)}`, authUser.idToken),
        firestoreGetDocRest('config/platform', authUser.idToken),
        firestoreQueryEqualsRest('tracks', 'artistId', artistId, authUser.idToken),
        firestoreQueryEqualsRest('payoutRequests', 'artistId', artistId, authUser.idToken),
      ]);

      if (!artistDoc) {
        res.status(404).json({ ok: false, error: 'Artist profile not found.' });
        return;
      }
      if (!methodDoc) {
        res.status(404).json({ ok: false, error: 'Payout method not found.' });
        return;
      }

      const isAdmin =
        authUser.email === PRIMARY_ADMIN_EMAIL &&
        authUser.emailVerified &&
        authUser.isGoogleProvider;
      const isArtistOwner =
        artistDoc.ownerId === authUser.uid ||
        artistDoc.ownerUserId === authUser.uid ||
        artistDoc.claimedByUserId === authUser.uid;
      if ((!isArtistOwner && !isAdmin) || (methodDoc.userId !== authUser.uid && !isAdmin)) {
        res.status(403).json({ ok: false, error: 'Forbidden: ownership check failed.' });
        return;
      }

      if (!artistDoc.isMonetized && artistDoc.monetizationStatus !== 'approved') {
        res.status(403).json({ ok: false, error: 'Artist monetization is not approved yet.' });
        return;
      }

      if (
        methodDoc.status !== 'accepted' &&
        methodDoc.payoutHoldUntil &&
        new Date(String(methodDoc.payoutHoldUntil)).getTime() > Date.now()
      ) {
        res.status(403).json({ ok: false, error: 'Selected payout method is still in security hold.' });
        return;
      }

      const ratePerPlayMwk = Number(configDoc?.ratePerPlayMwk ?? 4.5);
      const minWithdrawalMwk = Number(configDoc?.minWithdrawalMwk ?? 20000);
      const payoutFeePercent = Number(configDoc?.payoutFeePercent ?? 2.5);
      const providerConfigured = Boolean(
        configDoc?.payoutProviderConfigured || process.env.PAYOUT_WEBHOOK_URL?.trim()
      );

      if (grossAmountMwk < minWithdrawalMwk) {
        res.status(400).json({
          ok: false,
          error: `Minimum withdrawal is ${minWithdrawalMwk.toLocaleString()} MWK.`,
        });
        return;
      }

      // Compute verified server-side balance from non-draft track plays and prior withdrawals
      const verifiedPlays = artistTracks
        .filter((t) => !t.isDraft && !t.isDeranked)
        .reduce((sum, t) => sum + Number(t.plays || 0), 0);
      const computedGrossLifetime = Math.round(verifiedPlays * ratePerPlayMwk);
      const storedLifetime = Number(artistDoc.lifetimeEarningsMwk ?? artistDoc.earningsBalanceMwk ?? 0);
      const effectiveLifetime = Math.max(computedGrossLifetime, storedLifetime);

      const priorCommittedMwk = priorRequests
        .filter((r) => r.status !== 'failed')
        .reduce((sum, r) => sum + Number(r.grossAmountMwk || 0), 0);

      const availableBalanceBeforeMwk = Math.max(0, Math.round(effectiveLifetime - priorCommittedMwk));
      if (grossAmountMwk > availableBalanceBeforeMwk) {
        res.status(400).json({
          ok: false,
          error: `Insufficient verified balance. Available to withdraw: ${availableBalanceBeforeMwk.toLocaleString()} MWK.`,
        });
        return;
      }

      const feeMwk = Math.round((grossAmountMwk * payoutFeePercent) / 100);
      const netAmountMwk = Math.max(0, grossAmountMwk - feeMwk);
      const issuedAt = new Date().toISOString();
      const requestId = `po-${Date.now()}`;
      const payHex = crypto.randomBytes(4).toString('hex').toUpperCase();
      const payoutToken = `LV-PAY-${payHex}`;
      const txRef = `TXN-LV-${Date.now().toString().slice(-6)}-${payHex.slice(0, 4)}`;

      let finalStatus: 'awaiting_review' | 'processing' = providerConfigured
        ? 'processing'
        : 'awaiting_review';
      let settlementVerified = false;

      const payload = {
        v: 1,
        kind: 'LV_PAYOUT_SETTLEMENT',
        jti: payoutToken,
        requestId,
        txRef,
        artistId,
        uid: authUser.uid,
        payoutMethodId,
        payoutProvider: methodDoc.type || 'mobile_money',
        grossAmountMwk,
        feeMwk,
        netAmountMwk,
        issuedAt,
      };
      const tokenSignature = signTokenPayload(payload);

      // Optional real disbursement webhook dispatch if configured via environment secret
      const webhookUrl = process.env.PAYOUT_WEBHOOK_URL?.trim();
      if (webhookUrl) {
        try {
          const hookRes = await fetch(webhookUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Lowervibe-Signature': tokenSignature,
            },
            body: JSON.stringify({
              ...payload,
              destination: methodDoc.rawDestination || methodDoc.maskedIdentifier,
              accountHolderName: methodDoc.accountHolderName,
            }),
          });
          if (hookRes.ok) {
            finalStatus = 'processing';
            settlementVerified = true;
          }
        } catch (hookErr) {
          console.warn('[LOWERVIBE] External disbursement webhook warning:', hookErr);
        }
      }

      const payoutLedger = readJsonArray<Record<string, unknown>>(PAYOUT_LEDGER_PATH);
      payoutLedger.unshift({
        ...payload,
        tokenSignature,
        status: finalStatus,
        settlementVerified,
        providerConfigured,
        availableBalanceBeforeMwk,
      });
      writeJsonArray(PAYOUT_LEDGER_PATH, payoutLedger.slice(0, 2000));

      const payoutEmailTarget = String(authUser.email || artistDoc.contactEmail || '').trim();
      if (payoutEmailTarget && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payoutEmailTarget)) {
        void dispatchLowervibeEmail({
          to: payoutEmailTarget,
          template: {
            templateId: 'payout_update',
            recipientName: String(artistDoc.name || ''),
            recipientEmail: payoutEmailTarget,
            artistName: String(artistDoc.name || ''),
            status: finalStatus,
            amountMwk: grossAmountMwk,
            netAmountMwk,
            payoutToken,
            txRef,
            payoutMethodLabel: String(methodDoc.label || methodDoc.type || 'Mobile Money / USDT'),
            origin: getRequestOrigin(req),
          },
        }).catch(() => {});
      }

      res.status(200).json({
        ok: true,
        requestId,
        payoutToken,
        tokenSignature,
        txRef,
        grossAmountMwk,
        feeMwk,
        netAmountMwk,
        availableBalanceBeforeMwk,
        status: finalStatus,
        settlementVerified,
        providerConfigured,
        issuedAt,
      });
    } catch (err) {
      console.error('[LOWERVIBE] Payout token generator error:', err);
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to generate payout token.',
      });
    }
  });

  // 4d. Cryptographic Token Verification Endpoint (verifies LV-APP & LV-PAY HMAC signatures)
  app.post('/api/payouts/verify-token', (req, res) => {
    const tokenSignature = String(req.body?.tokenSignature || '').trim();
    if (!tokenSignature) {
      res.status(400).json({ ok: false, valid: false, error: 'Missing tokenSignature.' });
      return;
    }

    const result = verifyTokenSignature(tokenSignature);
    if (!result.valid || !result.payload) {
      res.status(200).json({ ok: true, valid: false, error: 'Invalid or tampered token signature.' });
      return;
    }

    res.status(200).json({
      ok: true,
      valid: true,
      payload: result.payload,
    });
  });

  // 4e. Durable Write-Ahead Sync Event Mirror (async buffered for zero event-loop blocking)
  app.post('/api/sync/record', (req, res) => {
    try {
      const collection = String(req.body?.collection || '').slice(0, 64);
      const docId = String(req.body?.docId || '').slice(0, 128);
      const mode = String(req.body?.mode || 'set').slice(0, 16);
      const timestamp = String(req.body?.timestamp || new Date().toISOString()).slice(0, 40);

      if (!collection || !docId) {
        res.status(400).json({ ok: false });
        return;
      }

      syncEventRing.push({
        collection,
        docId,
        mode,
        timestamp,
        summary: req.body?.summary || null,
      });
      res.status(200).json({ ok: true });
    } catch {
      res.status(200).json({ ok: true });
    }
  });

  // 4e-2. Server-Validated Real Plays Recording (30s or 50% rule + 1-hour per-user dedupe)
  const playsLedgerCache = readJsonArray<Record<string, unknown>>(PLAYS_LEDGER_PATH);
  const recordedPlayDedupeKeys = new Map<string, number>();
  for (const row of playsLedgerCache) {
    if (typeof row.dedupeKey === 'string' && typeof row.windowKey === 'number') {
      recordedPlayDedupeKeys.set(row.dedupeKey, row.windowKey);
    }
  }

  app.post('/api/plays/record', async (req, res) => {
    try {
      const authUser = await verifyFirebaseBearerToken(req);
      if (!authUser) {
        res.status(401).json({ ok: false, error: 'Unauthorized: sign in required to count real plays.' });
        return;
      }

      const trackId = String(req.body?.trackId || '').trim();
      const listenedSecondsRaw = Number(req.body?.listenedSeconds ?? 0);
      const durationSecondsRaw = Number(req.body?.durationSeconds ?? 0);
      const requestedCountry = String(req.body?.country || '').trim().slice(0, 64);

      if (!isSafeMediaId(trackId)) {
        res.status(400).json({ ok: false, error: 'Invalid trackId.' });
        return;
      }
      if (!Number.isFinite(listenedSecondsRaw) || listenedSecondsRaw < 0 || listenedSecondsRaw > 86400) {
        res.status(400).json({ ok: false, error: 'Invalid listenedSeconds.' });
        return;
      }

      const trackDoc = await firestoreGetDocRest(`tracks/${encodeURIComponent(trackId)}`, authUser.idToken);
      if (!trackDoc) {
        res.status(404).json({ ok: false, error: 'Track not found.' });
        return;
      }
      if (trackDoc.isDraft || trackDoc.isDeranked) {
        res.status(403).json({ ok: false, error: 'Unpublished tracks cannot accrue real plays.' });
        return;
      }

      const authoritativeDuration =
        Number(trackDoc.durationSeconds || 0) > 0
          ? Number(trackDoc.durationSeconds)
          : Number.isFinite(durationSecondsRaw) && durationSecondsRaw > 0
          ? durationSecondsRaw
          : 0;

      const minRequiredSeconds =
        authoritativeDuration > 0
          ? Math.min(30, Math.max(1, Math.floor(authoritativeDuration * 0.5)))
          : 30;

      const listenedSeconds = Math.round(listenedSecondsRaw);
      if (listenedSeconds < minRequiredSeconds) {
        res.status(200).json({
          ok: true,
          counted: false,
          reason: 'threshold_not_met',
          minRequiredSeconds,
        });
        return;
      }

      const currentHourWindow = Math.floor(Date.now() / (60 * 60 * 1000));
      const dedupeKey = `${authUser.uid}_${trackId}_${currentHourWindow}`;
      if (recordedPlayDedupeKeys.has(dedupeKey)) {
        res.status(200).json({
          ok: true,
          counted: false,
          reason: 'rate_limited_1h',
          windowKey: currentHourWindow,
        });
        return;
      }

      const artistId = String(trackDoc.artistId || '').trim();
      let isArtistSelfPlay = trackDoc.uploadedByUserId === authUser.uid;
      if (!isArtistSelfPlay && artistId && isSafeMediaId(artistId)) {
        const artistDoc = await firestoreGetDocRest(`artists/${encodeURIComponent(artistId)}`, authUser.idToken);
        if (
          artistDoc &&
          (artistDoc.ownerId === authUser.uid ||
            artistDoc.ownerUserId === authUser.uid ||
            artistDoc.claimedByUserId === authUser.uid)
        ) {
          isArtistSelfPlay = true;
        }
      }

      const regionKey =
        requestedCountry && requestedCountry !== 'Global'
          ? requestedCountry
          : String(trackDoc.region || 'Malawi');
      const safeRegionField = regionKey.replace(/[^a-zA-Z0-9_]/g, '_') || 'Malawi';
      const playId = `play-${dedupeKey}-${Date.now()}`;
      const playedAt = new Date().toISOString();

      const playPayload = {
        id: playId,
        trackId,
        artistId,
        userId: authUser.uid,
        country: regionKey,
        listenedSeconds: Math.max(minRequiredSeconds, listenedSeconds),
        windowKey: currentHourWindow,
        isArtistSelfPlay,
        qualifiesForPayout: !isArtistSelfPlay,
        playedAt,
      };

      const incrementWrites: Array<{ collection: string; docId: string; increments: Record<string, number> }> = [
        {
          collection: 'tracks',
          docId: trackId,
          increments: {
            plays: 1,
            [`regionStats.${safeRegionField}`]: 1,
          },
        },
      ];
      if (artistId && isSafeMediaId(artistId)) {
        incrementWrites.push({
          collection: 'artists',
          docId: artistId,
          increments: {
            totalStreams: 1,
            [`regionStats.${safeRegionField}`]: 1,
          },
        });
      }

      const [playCreated, countersUpdated] = await Promise.all([
        firestoreCreateDocRest('plays', playId, playPayload, authUser.idToken),
        firestoreIncrementFieldsRest(incrementWrites, authUser.idToken),
      ]);

      // Prune stale window keys > 2 hours old from memory
      for (const [k, win] of recordedPlayDedupeKeys.entries()) {
        if (win < currentHourWindow - 1) {
          recordedPlayDedupeKeys.delete(k);
        }
      }
      setBoundedMapEntry(recordedPlayDedupeKeys, dedupeKey, currentHourWindow, 10000);

      const ledgerRows = readJsonArray<Record<string, unknown>>(PLAYS_LEDGER_PATH);
      ledgerRows.unshift({ ...playPayload, dedupeKey });
      writeJsonArray(PLAYS_LEDGER_PATH, ledgerRows.slice(0, 5000));

      res.status(200).json({
        ok: true,
        counted: true,
        playId,
        windowKey: currentHourWindow,
        minRequiredSeconds,
        isArtistSelfPlay,
        firestorePersisted: playCreated && countersUpdated,
      });
    } catch (err) {
      console.error('[LOWERVIBE] Play record error:', err);
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to record play.',
      });
    }
  });

  // 4f. First-Party Analytics Event Ingestion & Summary (async buffered)
  app.post('/api/analytics/event', (req, res) => {
    try {
      const eventName = String(req.body?.event || '').trim().slice(0, 64);
      if (!eventName) {
        res.status(400).json({ ok: false, error: 'Missing event name' });
        return;
      }
      analyticsEventRing.push({
        event: eventName,
        path: String(req.body?.path || '/').slice(0, 160),
        title: String(req.body?.title || '').slice(0, 140),
        sessionId: String(req.body?.sessionId || 'anon').slice(0, 64),
        params:
          req.body?.params && typeof req.body.params === 'object' ? req.body.params : {},
        timestamp: String(req.body?.timestamp || new Date().toISOString()).slice(0, 40),
      });
      res.status(200).json({ ok: true });
    } catch {
      res.status(200).json({ ok: true });
    }
  });

  app.get('/api/analytics/summary', (_req, res) => {
    const events = analyticsEventRing.getAll() as Array<{
      event?: string;
      path?: string;
      sessionId?: string;
    }>;
    const sessions = new Set<string>();
    const byEvent: Record<string, number> = {};
    const byPath: Record<string, number> = {};
    for (const row of events) {
      if (row.sessionId) sessions.add(row.sessionId);
      if (row.event) byEvent[row.event] = (byEvent[row.event] || 0) + 1;
      if (row.path) byPath[row.path] = (byPath[row.path] || 0) + 1;
    }
    res.status(200).json({
      ok: true,
      totalEvents: events.length,
      uniqueSessions: sessions.size,
      byEvent,
      topPaths: Object.entries(byPath)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 15),
    });
  });

  // 4f-2. Automatic Multilingual Vocal Lyrics Recognition & Resolution
  const lyricsResolveServerCache = new Map<
    string,
    {
      expiresAt: number;
      rawLyrics: string;
      detectedLanguage?: string;
      source: 'lrclib' | 'transcribe' | 'none';
    }
  >();
  let lrclibServerCooldownUntil = 0;
  const LRCLIB_SERVER_COOLDOWN_MS = 2 * 60 * 1000;

  async function loadServerAudioBuffer(
    audioUrl: string
  ): Promise<{ buffer: Buffer; mimeType: string } | null> {
    if (!audioUrl) return null;
    const MAX_AUDIO_BYTES = 20 * 1024 * 1024;
    let mimeType = inferAudioMimeType(audioUrl);

    const mediaMatch = /^\/api\/media\/([a-zA-Z0-9_-]+)$/.exec(audioUrl);
    if (mediaMatch && isSafeMediaId(mediaMatch[1])) {
      const assetId = mediaMatch[1];
      const filePath = path.join(MEDIA_DIR, `${assetId}.bin`);
      const metaPath = path.join(MEDIA_DIR, `${assetId}.meta.json`);
      if (fs.existsSync(filePath)) {
        const stat = fs.statSync(filePath);
        if (stat.size > 0 && stat.size <= MAX_AUDIO_BYTES) {
          const buffer = fs.readFileSync(filePath);
          if (fs.existsSync(metaPath)) {
            try {
              const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as MediaMeta;
              if (meta.contentType?.startsWith('audio/')) mimeType = meta.contentType;
            } catch {}
          }
          return { buffer, mimeType };
        }
      }
      return null;
    }

    if (/^https?:\/\//i.test(audioUrl)) {
      const safeUrl = isSafePublicHttpUrl(audioUrl);
      if (!safeUrl) return null;
      const audioRes = await fetch(safeUrl, { signal: AbortSignal.timeout(15_000) });
      if (!audioRes.ok) return null;
      const cl = Number(audioRes.headers.get('content-length') || '0');
      if (cl && cl > MAX_AUDIO_BYTES) return null;
      const arrBuf = await audioRes.arrayBuffer();
      if (arrBuf.byteLength > 0 && arrBuf.byteLength <= MAX_AUDIO_BYTES) {
        const respCt = (audioRes.headers.get('content-type') || '').split(';')[0].trim();
        if (respCt.startsWith('audio/')) mimeType = respCt;
        return { buffer: Buffer.from(arrBuf), mimeType };
      }
    }

    return null;
  }

  function formatServerLrcTimestamp(seconds: number): string {
    const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
    const mins = Math.floor(safe / 60);
    const secsFloat = safe - mins * 60;
    let wholeSecs = Math.floor(secsFloat);
    let hundredths = Math.round((secsFloat - wholeSecs) * 100);
    if (hundredths >= 100) {
      wholeSecs += 1;
      hundredths = 0;
    }
    const adjustedMins = mins + Math.floor(wholeSecs / 60);
    const finalSecs = wholeSecs % 60;
    return `${String(adjustedMins).padStart(2, '0')}:${String(finalSecs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
  }

  function extractVerbatimServerLines(rawLyrics: string): string[] {
    if (!rawLyrics || !rawLyrics.trim()) return [];
    const lines: string[] = [];
    for (const raw of rawLyrics.split(/\r?\n/)) {
      const trimmed = raw.trim();
      if (!trimmed) continue;
      if (/^\[(ti|ar|al|by|au|length|re|ve|offset):.*\]$/i.test(trimmed)) continue;
      const stripped = trimmed
        .replace(/\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/g, '')
        .replace(/<\d{1,3}:\d{2}(?:[.:]\d{1,3})?>/g, '')
        .trim();
      if (stripped) {
        lines.push(stripped);
      }
    }
    return lines;
  }

  function detectArtistLyricsLanguage(_artistLines: string[]): {
    detectedLanguage: string;
  } {
    return {
      detectedLanguage: 'Original',
    };
  }

  function buildFallbackBeatAlignedLrc(
    artistLines: string[],
    durationSeconds: number,
    beatStartSeconds: number,
    vocalStartSeconds: number,
    outroStartSeconds?: number
  ): string {
    if (artistLines.length === 0) return '';
    const safeDuration = Math.max(12, durationSeconds || artistLines.length * 4 + 12);
    const safeBeat = Math.max(0, Math.min(safeDuration * 0.2, beatStartSeconds || 0));
    const safeVocal = Math.max(
      safeBeat,
      Math.min(safeDuration * 0.35, vocalStartSeconds > 0 ? vocalStartSeconds : Math.min(5, safeDuration * 0.04))
    );
    const safeOutro = Math.max(
      safeVocal + Math.min(8, safeDuration * 0.25),
      Math.min(safeDuration - 0.8, outroStartSeconds && outroStartSeconds > safeVocal ? outroStartSeconds : safeDuration - 3)
    );

    const out: string[] = [];
    const firstIsBeat = /^(?:🎶|🎵|♪)+$/.test(artistLines[0]);
    if (safeVocal >= 1.8 && !firstIsBeat) {
      out.push(`[${formatServerLrcTimestamp(safeBeat >= 0.4 ? safeBeat : 0)}] 🎶`);
    }

    const weights = artistLines.map((line) =>
      /^(?:🎶|🎵|♪)+$/.test(line) ? 18 : Math.max(12, Math.min(72, line.length + line.split(/\s+/).length * 2))
    );
    const totalWeight = weights.reduce((a, b) => a + b, 0) || artistLines.length;
    const span = Math.max(artistLines.length * 1.1, safeOutro - safeVocal);

    let cursor = safeVocal;
    let lastSec = safeVocal >= 1.8 && !firstIsBeat ? safeBeat : -1;
    for (let i = 0; i < artistLines.length; i++) {
      const t = Math.max(lastSec + 0.65, Math.min(safeDuration - 0.6, cursor));
      lastSec = t;
      out.push(`[${formatServerLrcTimestamp(t)}] ${artistLines[i]}`);
      cursor += Math.max(0.7, (weights[i] / totalWeight) * span);
    }
    return out.join('\n');
  }

  async function alignArtistLyricsToAudioBeat(params: {
    audioBuffer: Buffer;
    mimeType: string;
    artistLines: string[];
    title?: string;
    artistName?: string;
    durationSeconds?: number;
    clientBeatStartSeconds?: number;
    clientVocalStartSeconds?: number;
    clientOutroStartSeconds?: number;
  }): Promise<{
    rawLyrics: string;
    beatStartSeconds: number;
    vocalStartSeconds: number;
    detectedLanguage: string;
    method: 'audio_beat_ai' | 'audio_beat_envelope';
  }> {
    const { artistLines } = params;
    const langMeta = detectArtistLyricsLanguage(artistLines);
    const durationSeconds = Math.max(0, Number(params.durationSeconds || 0));
    const clientBeat = Math.max(0, Number(params.clientBeatStartSeconds || 0));
    const clientVocal = Math.max(clientBeat, Number(params.clientVocalStartSeconds || 0));
    const clientOutro = Number(params.clientOutroStartSeconds || 0) || undefined;

    const ai = getGeminiClient();
    if (!ai) {
      const fallback = buildFallbackBeatAlignedLrc(
        artistLines,
        durationSeconds,
        clientBeat,
        clientVocal,
        clientOutro
      );
      return {
        rawLyrics: fallback,
        beatStartSeconds: clientBeat,
        vocalStartSeconds: clientVocal,
        ...langMeta,
        method: 'audio_beat_envelope',
      };
    }

    const numberedLines = artistLines.map((line, i) => `${i + 1}. ${line}`).join('\n');
    const title = (params.title || '').trim();
    const artistName = (params.artistName || '').trim();

    const prompt = [
      `You are an audio beat-onset and lyric-line timestamp aligner for LOWERVIBE${title ? ` on "${title}"` : ''}${artistName ? ` by "${artistName}"` : ''}.`,
      `The artist has ALREADY written the exact verbatim lyrics below (do NOT guess, rewrite, translate, correct spelling, or drop any line).`,
      `Listen carefully to the audio to find:`,
      `- BEAT_START: exact timestamp [mm:ss.xx] when the instrumental beat/music starts.`,
      `- VOCAL_START: exact timestamp [mm:ss.xx] when the singer begins line 1.`,
      `- The exact timestamp [mm:ss.xx] when each numbered line begins in the song.`,
      durationSeconds > 0
        ? `Track total length is ${Math.round(durationSeconds)} seconds.`
        : '',
      `Output format (STRICT — return ONLY these lines, no commentary, no lyric text repetition):`,
      `BEAT_START: [mm:ss.xx]`,
      `VOCAL_START: [mm:ss.xx]`,
      `[mm:ss.xx] 1`,
      `[mm:ss.xx] 2`,
      `...all the way through ${artistLines.length}.`,
      `Artist's exact verbatim lines:`,
      numberedLines,
    ]
      .filter(Boolean)
      .join('\n');

    const alignRes = await ai.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: params.mimeType || 'audio/mpeg',
              data: params.audioBuffer.toString('base64'),
            },
          },
          { text: prompt },
        ],
      },
    });

    const rawOutput = (alignRes.text || '').trim();
    const parseTs = (mmStr: string, ssStr: string, fracStr?: string): number => {
      const m = parseInt(mmStr, 10);
      const s = parseInt(ssStr, 10);
      const fRaw = fracStr || '0';
      const f =
        fRaw.length === 3
          ? parseInt(fRaw, 10) / 1000
          : fRaw.length === 2
          ? parseInt(fRaw, 10) / 100
          : parseInt(fRaw, 10) / 10;
      return Math.max(0, m * 60 + s + f);
    };

    let beatStartSeconds = clientBeat;
    let vocalStartSeconds = clientVocal;
    const lineTimes = new Map<number, number>();

    for (const rawLine of rawOutput.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;

      const beatMatch = /^BEAT_START:\s*\[?(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]?/i.exec(line);
      if (beatMatch) {
        beatStartSeconds = parseTs(beatMatch[1], beatMatch[2], beatMatch[3]);
        continue;
      }

      const vocalMatch = /^VOCAL_START:\s*\[?(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]?/i.exec(line);
      if (vocalMatch) {
        vocalStartSeconds = parseTs(vocalMatch[1], vocalMatch[2], vocalMatch[3]);
        continue;
      }

      const pairMatch = /^\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]\s*(?:#?\s*)?(\d+)\b/.exec(line);
      if (pairMatch) {
        const lineNum = parseInt(pairMatch[4], 10);
        if (lineNum >= 1 && lineNum <= artistLines.length && !lineTimes.has(lineNum)) {
          let sec = parseTs(pairMatch[1], pairMatch[2], pairMatch[3]);
          if (durationSeconds > 6 && sec > durationSeconds - 0.5) {
            sec = Math.max(0, durationSeconds - 0.6);
          }
          lineTimes.set(lineNum, sec);
        }
      }
    }

    // Reconstruct output EXCLUSIVELY from artistLines[i] verbatim!
    if (lineTimes.size < Math.max(1, Math.floor(artistLines.length * 0.45))) {
      const fallback = buildFallbackBeatAlignedLrc(
        artistLines,
        durationSeconds,
        beatStartSeconds,
        vocalStartSeconds || lineTimes.get(1) || clientVocal,
        clientOutro
      );
      return {
        rawLyrics: fallback,
        beatStartSeconds,
        vocalStartSeconds: vocalStartSeconds || lineTimes.get(1) || clientVocal,
        ...langMeta,
        method: 'audio_beat_envelope',
      };
    }

    // Interpolate any missing timestamps cleanly while keeping exact artist words and strict monotonic timestamps
    const effectiveDur = Math.max(12, durationSeconds || (lineTimes.get(artistLines.length) || 120) + 6);
    const resolvedTimes: number[] = new Array(artistLines.length).fill(0);

    for (let i = 0; i < artistLines.length; i++) {
      const hit = lineTimes.get(i + 1);
      if (typeof hit === 'number') {
        resolvedTimes[i] = hit;
      } else {
        const prevHitIdx = (() => {
          for (let k = i - 1; k >= 0; k--) if (lineTimes.has(k + 1)) return k;
          return -1;
        })();
        const nextHitIdx = (() => {
          for (let k = i + 1; k < artistLines.length; k++) if (lineTimes.has(k + 1)) return k;
          return -1;
        })();

        if (prevHitIdx >= 0 && nextHitIdx > prevHitIdx) {
          const prevT = lineTimes.get(prevHitIdx + 1)!;
          const nextT = lineTimes.get(nextHitIdx + 1)!;
          const frac = (i - prevHitIdx) / (nextHitIdx - prevHitIdx);
          resolvedTimes[i] = prevT + frac * (nextT - prevT);
        } else if (prevHitIdx >= 0) {
          resolvedTimes[i] = lineTimes.get(prevHitIdx + 1)! + (i - prevHitIdx) * 2.4;
        } else if (nextHitIdx >= 0) {
          const nextT = lineTimes.get(nextHitIdx + 1)!;
          const startAnchor = Math.max(beatStartSeconds, vocalStartSeconds || 0);
          const frac = (i + 1) / (nextHitIdx + 1);
          resolvedTimes[i] = startAnchor + frac * Math.max(1, nextT - startAnchor);
        } else {
          resolvedTimes[i] = Math.max(beatStartSeconds, vocalStartSeconds) + i * 2.5;
        }
      }
    }

    // Enforce monotonic timestamps & inject intro 🎶 marker if vocals enter after beat intro
    const effectiveVocalStart = Math.max(beatStartSeconds, resolvedTimes[0] ?? vocalStartSeconds);
    const out: string[] = [];
    const firstIsBeat = /^(?:🎶|🎵|♪)+$/.test(artistLines[0]);
    if (effectiveVocalStart >= 1.8 && !firstIsBeat) {
      out.push(`[${formatServerLrcTimestamp(beatStartSeconds >= 0.4 ? beatStartSeconds : 0)}] 🎶`);
    }

    let lastSec = effectiveVocalStart >= 1.8 && !firstIsBeat ? beatStartSeconds : -1;
    for (let i = 0; i < artistLines.length; i++) {
      let t = Math.max(lastSec + 0.55, resolvedTimes[i]);
      if (effectiveDur > 4 && t > effectiveDur - 0.6) {
        t = Math.max(lastSec + 0.3, effectiveDur - 0.6);
      }
      lastSec = t;
      out.push(`[${formatServerLrcTimestamp(t)}] ${artistLines[i]}`);
    }

    return {
      rawLyrics: out.join('\n'),
      beatStartSeconds,
      vocalStartSeconds: effectiveVocalStart,
      ...langMeta,
      method: 'audio_beat_ai',
    };
  }

  // Beat-start detection & verbatim artist-written lyrics synchronization endpoint (preserves exact words in any language)
  app.post(
    '/api/lyrics/sync-beat',
    express.raw({ type: 'application/octet-stream', limit: '16mb' }),
    async (req, res) => {
      try {
        let audioBuffer: Buffer | null = null;
        let mimeType = 'audio/mpeg';
        let rawLyrics = '';
        let title = '';
        let artistName = '';
        let durationSeconds = 0;
        let beatStartSeconds = 0;
        let vocalStartSeconds = 0;
        let outroStartSeconds: number | undefined;

        if (Buffer.isBuffer(req.body) && req.body.length > 4) {
          const headerLen = req.body.readUInt32BE(0);
          if (headerLen <= 0 || headerLen > 512 * 1024 || 4 + headerLen > req.body.length) {
            res.status(400).json({ ok: false, error: 'Invalid binary beat-sync payload.' });
            return;
          }
          const metaJson = req.body.subarray(4, 4 + headerLen).toString('utf8');
          const meta = JSON.parse(metaJson) as {
            mimeType?: string;
            lyrics?: string;
            title?: string;
            artistName?: string;
            durationSeconds?: number;
            beatStartSeconds?: number;
            vocalStartSeconds?: number;
            outroStartSeconds?: number;
          };
          mimeType = meta.mimeType && meta.mimeType.startsWith('audio/') ? meta.mimeType : 'audio/mpeg';
          rawLyrics = String(meta.lyrics || '').slice(0, 64_000);
          title = String(meta.title || '').trim().slice(0, 160);
          artistName = String(meta.artistName || '').trim().slice(0, 160);
          durationSeconds = Number(meta.durationSeconds || 0);
          beatStartSeconds = Number(meta.beatStartSeconds || 0);
          vocalStartSeconds = Number(meta.vocalStartSeconds || 0);
          outroStartSeconds = meta.outroStartSeconds ? Number(meta.outroStartSeconds) : undefined;
          audioBuffer = req.body.subarray(4 + headerLen);
        } else if (req.body && typeof req.body === 'object') {
          const bodyObj = req.body as Record<string, unknown>;
          const audioUrl = String(bodyObj.audioUrl || '').trim();
          rawLyrics = String(bodyObj.lyrics || '').slice(0, 64_000);
          title = String(bodyObj.title || '').trim().slice(0, 160);
          artistName = String(bodyObj.artistName || '').trim().slice(0, 160);
          durationSeconds = Number(bodyObj.durationSeconds || 0);
          beatStartSeconds = Number(bodyObj.beatStartSeconds || 0);
          vocalStartSeconds = Number(bodyObj.vocalStartSeconds || 0);
          outroStartSeconds = bodyObj.outroStartSeconds ? Number(bodyObj.outroStartSeconds) : undefined;
          if (audioUrl) {
            const loaded = await loadServerAudioBuffer(audioUrl);
            if (loaded) {
              audioBuffer = loaded.buffer;
              mimeType = loaded.mimeType;
            }
          }
        }

        const artistLines = extractVerbatimServerLines(rawLyrics);
        if (artistLines.length === 0) {
          res.status(400).json({ ok: false, error: 'Artist lyrics lines are required to sync with beat.' });
          return;
        }

        if (!audioBuffer || audioBuffer.length === 0) {
          const langMeta = detectArtistLyricsLanguage(artistLines);
          const aligned = buildFallbackBeatAlignedLrc(
            artistLines,
            durationSeconds,
            beatStartSeconds,
            vocalStartSeconds,
            outroStartSeconds
          );
          res.status(200).json({
            ok: true,
            synced: true,
            rawLyrics: aligned,
            beatStartSeconds,
            vocalStartSeconds,
            ...langMeta,
            method: 'audio_beat_envelope',
          });
          return;
        }

        const audioHash = crypto.createHash('sha1').update(audioBuffer).digest('hex');
        const lyricsHash = crypto.createHash('sha1').update(artistLines.join('\n')).digest('hex');
        const cacheKey = `sync:${audioHash}:${lyricsHash}`;
        const cached = lyricsResolveServerCache.get(cacheKey);
        if (cached && cached.expiresAt > Date.now() && cached.rawLyrics) {
          res.status(200).json({
            ok: true,
            synced: true,
            rawLyrics: cached.rawLyrics,
            detectedLanguage: cached.detectedLanguage || 'Original',
            cached: true,
          });
          return;
        }

        const result = await alignArtistLyricsToAudioBeat({
          audioBuffer,
          mimeType,
          artistLines,
          title,
          artistName,
          durationSeconds,
          clientBeatStartSeconds: beatStartSeconds,
          clientVocalStartSeconds: vocalStartSeconds,
          clientOutroStartSeconds: outroStartSeconds,
        });

        setBoundedMapEntry(
          lyricsResolveServerCache,
          cacheKey,
          {
            expiresAt: Date.now() + 24 * 60 * 60 * 1000,
            rawLyrics: result.rawLyrics,
            detectedLanguage: result.detectedLanguage,
            source: 'transcribe',
          },
          500
        );

        res.status(200).json({
          ok: true,
          synced: true,
          rawLyrics: result.rawLyrics,
          beatStartSeconds: result.beatStartSeconds,
          vocalStartSeconds: result.vocalStartSeconds,
          detectedLanguage: result.detectedLanguage,
          method: result.method,
        });
      } catch (err) {
        console.warn('[LOWERVIBE] Beat sync error:', err);
        res.status(502).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Unable to align lyrics to beat right now.',
        });
      }
    }
  );

  app.post('/api/lyrics/resolve', async (req, res) => {
    try {
      const trackId = String(req.body?.trackId || '').trim().slice(0, 120);
      const title = String(req.body?.title || '').trim().slice(0, 160);
      const artistName = String(req.body?.artistName || '').trim().slice(0, 160);
      const durationSeconds = Number(req.body?.durationSeconds || 0);

      if (!title) {
        res.status(400).json({ ok: false, error: 'Missing track metadata.' });
        return;
      }

      const cacheKey = `v3|${trackId || `${artistName}::${title}`}|lrclib`;
      const cached = lyricsResolveServerCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        res.status(200).json({
          ok: true,
          found: Boolean(cached.rawLyrics),
          source: cached.source,
          rawLyrics: cached.rawLyrics,
          cached: true,
        });
        return;
      }

      const normalizeCleanTitle = (raw: string) =>
        raw
          .replace(/\((?:official\s*(?:audio|video|music\s*video|lyric\s*video|visualizer)|lyrics?|audio|explicit|clean|prod\.?[^)]*)\)/gi, '')
          .replace(/\[(?:official\s*(?:audio|video|visualizer)|lyrics?|prod\.?[^\]]*)\]/gi, '')
          .replace(/\s+(?:feat\.?|ft\.?|x)\s+.*$/i, '')
          .replace(/\s{2,}/g, ' ')
          .trim();

      const normalizeCleanArtist = (raw: string) =>
        raw.split(/\s*(?:,|&|feat\.?|ft\.?|x)\s+/i)[0].trim();

      const cleanTitle = normalizeCleanTitle(title);
      const cleanArtist = normalizeCleanArtist(artistName);

      // Server-side LRCLIB exact + search lookup (no blind AI audio guessing for unwritten songs)
      if (cleanTitle && Date.now() >= lrclibServerCooldownUntil) {
        try {
          if (cleanArtist) {
            const getParams = new URLSearchParams({
              artist_name: cleanArtist,
              track_name: cleanTitle,
            });
            if (durationSeconds > 0) {
              getParams.set('duration', String(Math.round(durationSeconds)));
            }
            const directRes = await fetch(`https://lrclib.net/api/get?${getParams.toString()}`, {
              headers: { Accept: 'application/json', 'User-Agent': 'LOWERVIBE/2.0 (https://lowervibemusic.web.app)' },
              signal: AbortSignal.timeout(4500),
            });
            if (directRes.status === 429) {
              lrclibServerCooldownUntil = Date.now() + LRCLIB_SERVER_COOLDOWN_MS;
              res.status(200).json({ ok: true, found: false, source: 'none', rawLyrics: '', rateLimited: true });
              return;
            }
            if (directRes.ok) {
              const directJson = (await directRes.json()) as {
                syncedLyrics?: string | null;
              };
              const lrcHit = directJson.syncedLyrics?.trim() || '';
              if (lrcHit && /\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/.test(lrcHit)) {
                setBoundedMapEntry(
                  lyricsResolveServerCache,
                  cacheKey,
                  { expiresAt: Date.now() + 12 * 60 * 60 * 1000, rawLyrics: lrcHit, source: 'lrclib' },
                  500
                );
                res.status(200).json({ ok: true, found: true, source: 'lrclib', rawLyrics: lrcHit });
                return;
              }
            }
          }

          const queries = cleanArtist ? [`${cleanArtist} ${cleanTitle}`, cleanTitle] : [cleanTitle];
          for (const qText of queries) {
            if (Date.now() < lrclibServerCooldownUntil) break;
            const searchRes = await fetch(
              `https://lrclib.net/api/search?${new URLSearchParams({ q: qText }).toString()}`,
              {
                headers: { Accept: 'application/json', 'User-Agent': 'LOWERVIBE/2.0 (https://lowervibemusic.web.app)' },
                signal: AbortSignal.timeout(4500),
              }
            );
            if (searchRes.status === 429) {
              lrclibServerCooldownUntil = Date.now() + LRCLIB_SERVER_COOLDOWN_MS;
              break;
            }
            if (!searchRes.ok) continue;
            const list = (await searchRes.json()) as Array<{
              trackName?: string;
              artistName?: string;
              duration?: number;
              syncedLyrics?: string | null;
            }>;
            if (!Array.isArray(list) || list.length === 0) continue;

            const tLower = cleanTitle.toLowerCase();
            const aLower = cleanArtist.toLowerCase();
            const best = list
              .filter((item) => Boolean(item.syncedLyrics?.trim()))
              .map((item) => {
                const it = (item.trackName || '').toLowerCase();
                const ia = (item.artistName || '').toLowerCase();
                let score = 40;
                if (it === tLower) score += 35;
                else if (it.includes(tLower) || tLower.includes(it)) score += 16;
                if (aLower) {
                  if (ia.includes(aLower) || aLower.includes(ia)) score += 28;
                  else score -= 25;
                }
                if (durationSeconds > 0 && typeof item.duration === 'number' && Math.abs(item.duration - durationSeconds) <= 6) {
                  score += 15;
                }
                return { item, score };
              })
              .sort((a, b) => b.score - a.score)[0];

            const minScore = cleanArtist ? 68 : 75;
            if (best && best.score >= minScore) {
              const lrcMatch = best.item.syncedLyrics?.trim() || '';
              if (lrcMatch && /\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/.test(lrcMatch)) {
                setBoundedMapEntry(
                  lyricsResolveServerCache,
                  cacheKey,
                  { expiresAt: Date.now() + 12 * 60 * 60 * 1000, rawLyrics: lrcMatch, source: 'lrclib' },
                  500
                );
                res.status(200).json({ ok: true, found: true, source: 'lrclib', rawLyrics: lrcMatch });
                return;
              }
            }
          }
        } catch {
          // Continue cleanly
        }
      }

      setBoundedMapEntry(
        lyricsResolveServerCache,
        cacheKey,
        { expiresAt: Date.now() + 10 * 60 * 1000, rawLyrics: '', source: 'none' },
        500
      );
      res.status(200).json({ ok: true, found: false, source: 'none', rawLyrics: '' });
    } catch (err) {
      console.warn('[LOWERVIBE] Lyrics resolve error:', err);
      res.status(500).json({ ok: false, error: 'Unable to resolve song lyrics right now.' });
    }
  });

  // 4g. Dynamic robots.txt and sitemap.xml for Search Indexing
  app.get('/robots.txt', (req, res) => {
    const origin = resolveRequestOrigin(req);
    const body = [
      'User-agent: *',
      'Allow: /',
      'Allow: /discover',
      'Allow: /charts',
      'Allow: /artists',
      'Allow: /albums',
      'Allow: /tracks',
      'Allow: /s/',
      'Allow: /a/',
      'Allow: /search',
      'Allow: /about',
      'Allow: /brownjnr',
      'Allow: /terms',
      'Allow: /privacy',
      'Allow: /copyright',
      '',
      'Disallow: /administrationside',
      'Disallow: /administrationside/',
      'Disallow: /administration',
      'Disallow: /administration/',
      'Disallow: /admin',
      'Disallow: /admin/',
      'Disallow: /api/',
      'Disallow: /account',
      '',
      `Sitemap: ${origin}/sitemap.xml`,
      '',
    ].join('\n');
    res.status(200).set({ 'Content-Type': 'text/plain; charset=utf-8' }).send(body);
  });

  app.get('/sitemap.xml', async (req, res) => {
    try {
      const origin = resolveRequestOrigin(req);
      const xml = await buildDynamicSitemapXml(origin);
      res
        .status(200)
        .set({
          'Content-Type': 'application/xml; charset=utf-8',
          'Cache-Control': 'public, max-age=60, stale-while-revalidate=300',
        })
        .send(xml);
    } catch {
      const fallbackPath = path.resolve(__dirname, 'public', 'sitemap.xml');
      if (fs.existsSync(fallbackPath)) {
        res.status(200).set({ 'Content-Type': 'application/xml; charset=utf-8' }).sendFile(fallbackPath);
      } else {
        res.status(500).send('Unable to generate sitemap');
      }
    }
  });

  // 4h. Binary Social OG Cover Artwork Endpoints (serves exact song/artist cover for WhatsApp, Facebook, X crawlers)
  async function serveCoverFromCandidates(res: express.Response, candidates: unknown[]) {
    const raw = pickFirstValidArtworkCandidate(candidates);

    if (raw) {
      const dataMatch = /^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i.exec(raw);
      if (dataMatch) {
        const mimeType = dataMatch[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : dataMatch[1].toLowerCase();
        const buffer = Buffer.from(dataMatch[2].replace(/\s+/g, ''), 'base64');
        if (buffer.length > 0) {
          res
            .status(200)
            .set({
              'Content-Type': mimeType,
              'Content-Length': String(buffer.length),
              'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
              'Access-Control-Allow-Origin': '*',
            })
            .send(buffer);
          return;
        }
      }

      const mediaMatch = /\/api\/media\/([a-zA-Z0-9_-]{4,128})(?:\?.*)?$/.exec(raw);
      if (mediaMatch && isSafeMediaId(mediaMatch[1])) {
        const assetId = mediaMatch[1];
        const filePath = path.join(MEDIA_DIR, `${assetId}.bin`);
        const metaPath = path.join(MEDIA_DIR, `${assetId}.meta.json`);
        let meta: MediaMeta | null = null;
        if (fs.existsSync(filePath) && fs.existsSync(metaPath)) {
          try {
            meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as MediaMeta;
          } catch {}
        }
        if (!meta || !fs.existsSync(filePath)) {
          const recovered = await fetchMediaFromFirestoreRest(assetId);
          if (recovered) meta = recovered.meta;
        }
        if (meta && fs.existsSync(filePath) && String(meta.contentType || '').startsWith('image/')) {
          res.setHeader('Content-Type', meta.contentType);
          res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
          res.setHeader('Access-Control-Allow-Origin', '*');
          fs.createReadStream(filePath).pipe(res);
          return;
        }
      }

      if (raw.startsWith('http://') || raw.startsWith('https://')) {
        const safeExternal = isSafePublicHttpUrl(toShareableSocialImageUrl(raw));
        if (safeExternal) {
          try {
            const upstream = await fetch(safeExternal, {
              headers: { Accept: 'image/jpeg,image/png,image/*;q=0.8' },
              signal: AbortSignal.timeout(4000),
            });
            if (upstream.ok) {
              const contentType = upstream.headers.get('content-type') || inferImageMimeType(safeExternal);
              if (contentType.startsWith('image/')) {
                const arrayBuf = await upstream.arrayBuffer();
                const buffer = Buffer.from(arrayBuf);
                if (buffer.length > 0 && buffer.length <= 10 * 1024 * 1024) {
                  res
                    .status(200)
                    .set({
                      'Content-Type': contentType,
                      'Content-Length': String(buffer.length),
                      'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
                      'Access-Control-Allow-Origin': '*',
                    })
                    .send(buffer);
                  return;
                }
              }
            }
          } catch {}
          res.redirect(302, safeExternal);
          return;
        }
      }
    }

    const fallbackPaths = [
      path.resolve(__dirname, 'dist', 'icons', 'pwa-512x512.png'),
      path.resolve(__dirname, 'public', 'icons', 'pwa-512x512.png'),
    ];
    for (const p of fallbackPaths) {
      if (fs.existsSync(p)) {
        res.status(200).set({ 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=3600' }).sendFile(p);
        return;
      }
    }
    res.status(404).send('Cover artwork not found.');
  }

  app.get(['/og/track/:id/cover', '/api/og/track/:id/cover'], async (req, res) => {
    try {
      const trackId = String(req.params.id || '').trim();
      const includeDrafts = req.query.preview === '1';
      const { track, artist } = await lookupPublicTrackForSeo(trackId, { includeDrafts });
      await serveCoverFromCandidates(res, [
        track?.coverArt,
        artist?.avatar,
        track?.artistAvatar,
        artist?.banner,
      ]);
    } catch {
      await serveCoverFromCandidates(res, []);
    }
  });

  app.get(['/og/artist/:slug/cover', '/api/og/artist/:slug/cover'], async (req, res) => {
    try {
      const slug = String(req.params.slug || '').trim();
      const { artist } = await lookupPublicArtistForSeo(slug);
      await serveCoverFromCandidates(res, [artist?.avatar, artist?.banner]);
    } catch {
      await serveCoverFromCandidates(res, []);
    }
  });

  app.get(['/og/album/:id/cover', '/api/og/album/:id/cover'], async (req, res) => {
    try {
      const albumId = String(req.params.id || '').trim();
      const { album, artist, tracks } = await lookupPublicAlbumForSeo(albumId);
      await serveCoverFromCandidates(res, [
        album?.coverArt,
        tracks[0]?.coverArt,
        artist?.avatar,
        artist?.banner,
      ]);
    } catch {
      await serveCoverFromCandidates(res, []);
    }
  });

  app.get(['/og/charts/cover', '/api/og/charts/cover'], async (req, res) => {
    try {
      const tab = typeof req.query.tab === 'string' ? req.query.tab : undefined;
      const genre = typeof req.query.genre === 'string' ? req.query.genre : undefined;
      const trackId = typeof req.query.track === 'string' ? req.query.track : undefined;
      const { topTrack, artist } = await lookupTopChartsForSeo({ tab, genre, trackId });
      await serveCoverFromCandidates(res, [
        topTrack?.coverArt,
        artist?.avatar,
        topTrack?.artistAvatar,
        artist?.banner,
      ]);
    } catch {
      await serveCoverFromCandidates(res, []);
    }
  });

  // Live Share Preview Inspection Endpoint (lets ShareModal verify exact OG artwork, title, artist & link status)
  app.get('/api/share-preview', async (req, res) => {
    try {
      const origin = resolveRequestOrigin(req);
      const type = String(req.query.type || 'track').trim();
      const id = String(req.query.id || '').trim();
      const includeDrafts = req.query.includeDraft === '1';

      if (type === 'track') {
        if (!id) {
          res.status(400).json({ ok: false, error: 'Missing track id' });
          return;
        }
        const { track, artist } = await lookupPublicTrackForSeo(id, { includeDrafts });
        if (!track) {
          res.status(200).json({ ok: false, found: false, error: 'Track not found or unpublished' });
          return;
        }
        const safeTrack = String(track.title || 'Track').trim();
        const safeArtist = String(track.artistName || artist?.name || 'Independent Artist').trim();
        const rawImg = pickFirstValidArtworkCandidate([
          track.coverArt,
          artist?.avatar,
          track.artistAvatar,
          artist?.banner,
        ]);
        const coverEndpoint = `${origin}/og/track/${encodeURIComponent(track.id)}/cover${
          track.isDraft ? '?preview=1' : ''
        }`;
        const imageUrl = resolveSeoPublicImage(rawImg, origin, `/og/track/${encodeURIComponent(track.id)}/cover`);
        const publicAudioUrl = resolveSeoPublicAudio(track.audioUrl, origin);
        res.status(200).json({
          ok: true,
          found: true,
          type: 'track',
          id: track.id,
          artistId: String(track.artistId || ''),
          isDraft: Boolean(track.isDraft),
          title: safeTrack,
          artistName: safeArtist,
          genre: String(track.genre || 'Independent'),
          durationSeconds: Math.round(
            Number(track.durationSeconds || track.metadata?.duration || track.metadata?.Duration || 0)
          ),
          releaseDate: typeof track.releaseDate === 'string' ? track.releaseDate : undefined,
          audioUrl: publicAudioUrl || '',
          coverArt: imageUrl,
          story: typeof track.story === 'string' ? track.story : undefined,
          shareTitle: formatTrackShareTitle(safeTrack, safeArtist),
          description: truncateSeoText(
            typeof track.story === 'string' && track.story.trim()
              ? track.story
              : `Stream "${safeTrack}" by ${safeArtist} (${track.genre || 'Independent Music'}) on LOWERVIBE.`,
            160
          ),
          imageUrl,
          coverEndpointUrl: coverEndpoint,
          shortUrl: `${origin}/s/${encodeURIComponent(track.id)}`,
          canonicalUrl: `${origin}/tracks/${encodeURIComponent(track.id)}`,
        });
        return;
      }

      if (type === 'artist') {
        if (!id) {
          res.status(400).json({ ok: false, error: 'Missing artist id' });
          return;
        }
        const { artist, tracksCount } = await lookupPublicArtistForSeo(id);
        if (!artist) {
          res.status(200).json({ ok: false, found: false, error: 'Artist not found' });
          return;
        }
        const safeName = String(artist.name || 'Independent Artist').trim();
        const slugOrId = String(artist.slug || artist.id || id).trim();
        const rawImg = pickFirstValidArtworkCandidate([artist.avatar, artist.banner]);
        const coverEndpoint = `${origin}/og/artist/${encodeURIComponent(slugOrId)}/cover`;
        const imageUrl = resolveSeoPublicImage(rawImg, origin, `/og/artist/${encodeURIComponent(slugOrId)}/cover`);
        res.status(200).json({
          ok: true,
          found: true,
          type: 'artist',
          id: artist.id,
          isDraft: false,
          title: safeName,
          artistName: safeName,
          shareTitle: `${safeName} – Listen on LOWERVIBE`,
          description: truncateSeoText(
            typeof artist.bio === 'string' && artist.bio.trim()
              ? artist.bio
              : `Listen to ${safeName} (${tracksCount} tracks) on LOWERVIBE.`,
            160
          ),
          imageUrl,
          coverEndpointUrl: coverEndpoint,
          shortUrl: `${origin}/a/${encodeURIComponent(slugOrId)}`,
          canonicalUrl: `${origin}/artists/${encodeURIComponent(slugOrId)}`,
        });
        return;
      }

      if (type === 'album') {
        if (!id) {
          res.status(400).json({ ok: false, error: 'Missing album id' });
          return;
        }
        const { album, artist, tracks } = await lookupPublicAlbumForSeo(id);
        if (!album) {
          res.status(200).json({ ok: false, found: false, error: 'Album not found' });
          return;
        }
        const safeTitle = String(album.title || 'Album').trim();
        const safeArtist = String(album.artistName || artist?.name || 'Independent Artist').trim();
        const rawImg = pickFirstValidArtworkCandidate([
          album.coverArt,
          tracks[0]?.coverArt,
          artist?.avatar,
          artist?.banner,
        ]);
        const coverEndpoint = `${origin}/og/album/${encodeURIComponent(album.id)}/cover`;
        const imageUrl = resolveSeoPublicImage(rawImg, origin, `/og/album/${encodeURIComponent(album.id)}/cover`);
        res.status(200).json({
          ok: true,
          found: true,
          type: 'album',
          id: album.id,
          isDraft: false,
          title: safeTitle,
          artistName: safeArtist,
          shareTitle: `${safeTitle} by ${safeArtist} – LOWERVIBE`,
          description: truncateSeoText(
            typeof album.description === 'string' && album.description.trim()
              ? album.description
              : `Stream "${safeTitle}" by ${safeArtist} (${tracks.length} tracks) on LOWERVIBE.`,
            160
          ),
          imageUrl,
          coverEndpointUrl: coverEndpoint,
          shortUrl: `${origin}/album/${encodeURIComponent(album.id)}`,
          canonicalUrl: `${origin}/albums/${encodeURIComponent(album.id)}`,
        });
        return;
      }

      const tab = typeof req.query.tab === 'string' ? req.query.tab : undefined;
      const genre = typeof req.query.genre === 'string' ? req.query.genre : undefined;
      const trackId = typeof req.query.track === 'string' ? req.query.track : undefined;
      const { topTrack, artist, totalCount, resolvedGenre } = await lookupTopChartsForSeo({
        tab,
        genre,
        trackId,
      });
      const qs = buildChartQueryString({ tab, genre: resolvedGenre || genre, trackId });
      const safeTrack = String(topTrack?.title || '').trim();
      const safeArtist = String(topTrack?.artistName || artist?.name || '').trim();
      const rawImg = topTrack
        ? pickFirstValidArtworkCandidate([
            topTrack.coverArt,
            artist?.avatar,
            topTrack.artistAvatar,
            artist?.banner,
          ])
        : undefined;
      const coverEndpoint = `${origin}/og/charts/cover${qs}`;
      const imageUrl = rawImg ? resolveSeoPublicImage(rawImg, origin, `/og/charts/cover${qs}`) : coverEndpoint;

      res.status(200).json({
        ok: true,
        found: Boolean(topTrack),
        type: 'charts',
        id: topTrack?.id || 'charts',
        isDraft: false,
        title: safeTrack || 'LOWERVIBE Top Charts',
        artistName: safeArtist || 'LOWERVIBE',
        shareTitle: safeTrack
          ? `${resolvedGenre ? `Top ${resolvedGenre} Chart` : tab === 'trending' ? 'Most Trending Chart' : 'Most Played & Trending Charts'} (#1: ${safeTrack} by ${safeArtist || 'Artist'}) – LOWERVIBE`
          : 'Most Played & Trending Charts – LOWERVIBE',
        description: safeTrack
          ? `Explore ${totalCount} tracks on LOWERVIBE Charts. #1 right now: "${safeTrack}" by ${safeArtist}.`
          : 'Explore the most played songs and trending charts on LOWERVIBE.',
        imageUrl,
        coverEndpointUrl: coverEndpoint,
        shortUrl: `${origin}/charts${qs}`,
        canonicalUrl: `${origin}/charts${qs}`,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to resolve share preview',
      });
    }
  });

  // 4d. Background Web Push (VAPID) Subscriptions & Automatic Closed-App Comeback Reminder Scheduler
  interface StoredPushSubscription {
    id: string;
    endpoint: string;
    keys: { p256dh: string; auth: string };
    userId: string;
    language: 'en';
    timezoneOffsetMinutes: number;
    platform: 'web' | 'pwa-main' | 'pwa-creator';
    followingArtistIds: string[];
    notifications: {
      newReleasesPush: boolean;
      payoutUpdatesPush: boolean;
      productNewsPush: boolean;
      likesFollowsPush: boolean;
      playlistUpdatesPush: boolean;
    };
    enabled: boolean;
    lastSentSlots: Record<string, number>;
    lastPushedAt?: number;
    createdAt: string;
    updatedAt: string;
  }

  function getOrCreateVapidKeys(): { publicKey: string; privateKey: string } {
    const envPub = (process.env.VAPID_PUBLIC_KEY || '').trim();
    const envPriv = (process.env.VAPID_PRIVATE_KEY || '').trim();
    if (envPub.length >= 20 && envPriv.length >= 20) {
      return { publicKey: envPub, privateKey: envPriv };
    }
    try {
      if (fs.existsSync(VAPID_KEYS_PATH)) {
        const parsed = JSON.parse(fs.readFileSync(VAPID_KEYS_PATH, 'utf8')) as {
          publicKey?: string;
          privateKey?: string;
        };
        if (
          typeof parsed.publicKey === 'string' &&
          parsed.publicKey.length >= 20 &&
          typeof parsed.privateKey === 'string' &&
          parsed.privateKey.length >= 20
        ) {
          return { publicKey: parsed.publicKey, privateKey: parsed.privateKey };
        }
      }
    } catch {}
    const generated = webpush.generateVAPIDKeys();
    try {
      fs.writeFileSync(VAPID_KEYS_PATH, JSON.stringify(generated, null, 2), { mode: 0o600 });
    } catch (err) {
      console.warn('[LOWERVIBE] Failed to persist VAPID keys:', err);
    }
    return generated;
  }

  const serverVapidKeys = getOrCreateVapidKeys();
  try {
    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT?.trim() || 'mailto:lowervibe@gmail.com',
      serverVapidKeys.publicKey,
      serverVapidKeys.privateKey
    );
  } catch (err) {
    console.warn('[LOWERVIBE] Web Push VAPID initialization warning:', err);
  }

  function hashPushSubscriptionId(endpoint: string): string {
    return crypto.createHash('sha256').update(endpoint).digest('hex').slice(0, 32);
  }

  function isValidPushEndpoint(raw: string): boolean {
    try {
      const parsed = new URL(raw);
      return parsed.protocol === 'https:' || (parsed.protocol === 'http:' && parsed.hostname === 'localhost');
    } catch {
      return false;
    }
  }

  const pushSubscriptionsMap = new Map<string, StoredPushSubscription>();
  try {
    const savedSubs = readJsonArray<StoredPushSubscription>(PUSH_SUBSCRIPTIONS_PATH);
    for (const s of savedSubs) {
      if (s?.id && s?.endpoint && s?.keys?.p256dh && s?.keys?.auth) {
        setBoundedMapEntry(pushSubscriptionsMap, s.id, s, 5000);
      }
    }
  } catch {}

  let pushSubsFlushTimer: NodeJS.Timeout | null = null;
  function schedulePushSubscriptionsFlush() {
    if (pushSubsFlushTimer) return;
    pushSubsFlushTimer = setTimeout(() => {
      pushSubsFlushTimer = null;
      writeJsonArray(PUSH_SUBSCRIPTIONS_PATH, Array.from(pushSubscriptionsMap.values()));
    }, 1000);
    if (typeof pushSubsFlushTimer.unref === 'function') {
      pushSubsFlushTimer.unref();
    }
  }

  function pickPushReminderSlot(localDate: Date):
    | 'morning_wake'
    | 'launch_hours'
    | 'afternoon_groove'
    | 'evening_unwind'
    | 'night_session'
    | null {
    const hm = localDate.getUTCHours() * 60 + localDate.getUTCMinutes();
    if (hm >= 360 && hm < 570) return 'morning_wake'; // 06:00 - 09:29
    if (hm >= 570 && hm < 780) return 'launch_hours'; // 09:30 - 12:59
    if (hm >= 780 && hm < 1050) return 'afternoon_groove'; // 13:00 - 17:29
    if (hm >= 1050 && hm < 1200) return 'evening_unwind'; // 17:30 - 19:59
    if (hm >= 1200 && hm <= 1365) return 'night_session'; // 20:00 - 22:45
    return null;
  }

  function buildScheduledReminderPayload(
    slotId: 'morning_wake' | 'launch_hours' | 'afternoon_groove' | 'evening_unwind' | 'night_session',
    sub: StoredPushSubscription
  ) {
    const allIndexed = Array.from(persistentTrackSeoIndex.values()).map((entry) => entry.track);
    const followedSet = new Set(sub.followingArtistIds || []);
    const followedPool = allIndexed.filter((t) => t?.artistId && followedSet.has(String(t.artistId)));
    const sourcePool = followedPool.length > 0 ? followedPool : allIndexed;
    let featured: Record<string, any> | null = null;
    if (sourcePool.length > 0) {
      const seed = Math.abs(
        Math.floor(Date.now() / (3600 * 1000)) +
          sub.id.charCodeAt(0) +
          sub.id.charCodeAt(sub.id.length - 1)
      );
      featured = sourcePool[seed % sourcePool.length] || null;
    }

    const songText = featured?.title
      ? `"${String(featured.title)}"${featured.artistName ? ` by ${String(featured.artistName)}` : ''}`
      : '';
    const artworkUrl =
      typeof featured?.coverArt === 'string' &&
      featured.coverArt.startsWith('http') &&
      !featured.coverArt.startsWith('data:')
        ? featured.coverArt
        : undefined;
    const actionUrl = featured?.id ? `/?track=${encodeURIComponent(String(featured.id))}` : '/discover';

    switch (slotId) {
      case 'morning_wake':
        return {
          notification: {
            title: 'Good Morning · Fresh Sounds Ready',
            body: songText
              ? `Start your morning with ${songText} and fresh releases waiting for you.`
              : 'Your morning mix and fresh releases are synced and ready to press play.',
            icon: '/icons/pwa-192x192.png',
            ...(artworkUrl ? { image: artworkUrl } : {}),
          },
          data: {
            url: actionUrl,
            tag: 'lv-reminder-morning',
            type: 'comeback_reminder',
            ...(artworkUrl ? { artworkUrl } : {}),
          },
        };
      case 'launch_hours':
        return {
          notification: {
            title: 'Midday Drops · LOWERVIBE',
            body: songText
              ? `Trending now: ${songText} — open LOWERVIBE to listen live.`
              : 'New tracks and rising artists are climbing the charts right now.',
            icon: '/icons/pwa-192x192.png',
            ...(artworkUrl ? { image: artworkUrl } : {}),
          },
          data: {
            url: actionUrl,
            tag: 'lv-reminder-launch',
            type: 'comeback_reminder',
            ...(artworkUrl ? { artworkUrl } : {}),
          },
        };
      case 'afternoon_groove':
        return {
          notification: {
            title: 'Afternoon Reset · Press Play',
            body: songText
              ? `Take a break with ${songText} and fresh playlists waiting in LOWERVIBE.`
              : 'Fresh playlists and smooth afternoon grooves are synced for your break.',
            icon: '/icons/pwa-192x192.png',
            ...(artworkUrl ? { image: artworkUrl } : {}),
          },
          data: {
            url: actionUrl,
            tag: 'lv-reminder-afternoon',
            type: 'comeback_reminder',
            ...(artworkUrl ? { artworkUrl } : {}),
          },
        };
      case 'evening_unwind':
        return {
          notification: {
            title: 'Evening Unwind on LOWERVIBE',
            body: songText
              ? `Wind down tonight with ${songText} and curated community picks.`
              : 'Unwind this evening with calm soul, global sounds, and new artist drops.',
            icon: '/icons/pwa-192x192.png',
            ...(artworkUrl ? { image: artworkUrl } : {}),
          },
          data: {
            url: actionUrl,
            tag: 'lv-reminder-evening',
            type: 'comeback_reminder',
            ...(artworkUrl ? { artworkUrl } : {}),
          },
        };
      case 'night_session':
      default:
        return {
          notification: {
            title: 'Night Session Synced · LOWERVIBE',
            body: songText
              ? `Late-night chill waiting: ${songText} is queued for your night session.`
              : 'Calm late-night mixes are synced whenever you are ready to unwind.',
            icon: '/icons/pwa-192x192.png',
            ...(artworkUrl ? { image: artworkUrl } : {}),
          },
          data: {
            url: actionUrl,
            tag: 'lv-reminder-night',
            type: 'comeback_reminder',
            ...(artworkUrl ? { artworkUrl } : {}),
          },
        };
    }
  }

  let pushDispatchInFlight = false;
  async function dispatchScheduledPushReminders(): Promise<void> {
    if (pushDispatchInFlight || pushSubscriptionsMap.size === 0) return;
    pushDispatchInFlight = true;
    try {
      const now = Date.now();
      let modified = false;

      for (const [subId, sub] of pushSubscriptionsMap.entries()) {
        if (!sub.enabled) continue;
        const allowsReminders =
          sub.notifications.newReleasesPush !== false ||
          sub.notifications.productNewsPush !== false ||
          sub.notifications.playlistUpdatesPush !== false;
        if (!allowsReminders) continue;

        if (sub.lastPushedAt && now - sub.lastPushedAt < 3 * 60 * 60 * 1000) {
          continue;
        }

        const tzOffsetMin = Number.isFinite(sub.timezoneOffsetMinutes) ? sub.timezoneOffsetMinutes : -120;
        const localDate = new Date(now - tzOffsetMin * 60 * 1000);
        const slotId = pickPushReminderSlot(localDate);
        if (!slotId) continue;

        const yyyy = localDate.getUTCFullYear();
        const mm = String(localDate.getUTCMonth() + 1).padStart(2, '0');
        const dd = String(localDate.getUTCDate()).padStart(2, '0');
        const deliveryKey = `${yyyy}-${mm}-${dd}:${slotId}`;
        if (sub.lastSentSlots?.[deliveryKey]) continue;

        const payload = buildScheduledReminderPayload(slotId, sub);
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: sub.keys,
            },
            JSON.stringify(payload),
            { TTL: 4 * 3600 }
          );
          const nextSlots: Record<string, number> = {};
          for (const [k, v] of Object.entries(sub.lastSentSlots || {}).slice(-10)) {
            nextSlots[k] = v;
          }
          nextSlots[deliveryKey] = now;
          sub.lastSentSlots = nextSlots;
          sub.lastPushedAt = now;
          sub.updatedAt = new Date().toISOString();
          modified = true;
        } catch (err: any) {
          const statusCode = Number(err?.statusCode || 0);
          if (statusCode === 404 || statusCode === 410) {
            pushSubscriptionsMap.delete(subId);
            modified = true;
          }
        }
      }

      if (modified) {
        schedulePushSubscriptionsFlush();
      }
    } finally {
      pushDispatchInFlight = false;
    }
  }

  const bootPushTimer = setTimeout(() => {
    void dispatchScheduledPushReminders();
  }, 45_000);
  if (typeof bootPushTimer.unref === 'function') {
    bootPushTimer.unref();
  }
  const periodicPushTimer = setInterval(() => {
    void dispatchScheduledPushReminders();
  }, 10 * 60 * 1000);
  if (typeof periodicPushTimer.unref === 'function') {
    periodicPushTimer.unref();
  }

  // 4e. Automatic User Comeback Reminder Email Engine (brings away listeners back automatically when real SMTP is connected)
  interface StoredReminderUser {
    uid: string;
    email: string;
    displayName: string;
    language: 'en';
    timezoneOffsetMinutes: number;
    followingArtistIds: string[];
    optedInEmailReminders: boolean;
    lastSeenAt: number;
    lastReminderEmailSentAt?: number;
    reminderCount: number;
    updatedAt: string;
  }

  const reminderUsersMap = new Map<string, StoredReminderUser>();
  try {
    const savedUsers = readJsonArray<StoredReminderUser>(REMINDER_USERS_PATH);
    for (const u of savedUsers) {
      if (u?.uid && u?.email) {
        setBoundedMapEntry(reminderUsersMap, u.uid, u, 10000);
      }
    }
  } catch {}

  let reminderUsersFlushTimer: NodeJS.Timeout | null = null;
  function scheduleReminderUsersFlush() {
    if (reminderUsersFlushTimer) return;
    reminderUsersFlushTimer = setTimeout(() => {
      reminderUsersFlushTimer = null;
      writeJsonArray(REMINDER_USERS_PATH, Array.from(reminderUsersMap.values()));
    }, 1000);
    if (typeof reminderUsersFlushTimer.unref === 'function') {
      reminderUsersFlushTimer.unref();
    }
  }

  function pickComebackTrackForUser(user: StoredReminderUser): Record<string, any> | null {
    const allIndexed = Array.from(persistentTrackSeoIndex.values())
      .map((entry) => entry.track)
      .filter((t) => t && !t.isDraft && !t.isDeranked);
    if (allIndexed.length === 0) return null;
    const followedSet = new Set(user.followingArtistIds || []);
    const followedPool = allIndexed.filter((t) => t?.artistId && followedSet.has(String(t.artistId)));
    const sourcePool = followedPool.length > 0 ? followedPool : allIndexed;
    const seed = Math.abs(
      Math.floor(Date.now() / (3600 * 1000)) +
        user.uid.charCodeAt(0) +
        (user.reminderCount || 0)
    );
    return sourcePool[seed % sourcePool.length] || null;
  }

  const COMEBACK_INACTIVITY_MS = 72 * 60 * 60 * 1000; // 3 days inactive
  const COMEBACK_COOLDOWN_MS = 120 * 60 * 60 * 1000; // max 1 reminder email per 5 days
  let emailReminderDispatchInFlight = false;
  let lastComebackEmailRunAt: string | null = null;
  let lastComebackEmailSentCount = 0;
  let totalComebackEmailSentCount = 0;

  async function dispatchScheduledComebackEmails(options?: { force?: boolean; limit?: number }): Promise<{
    ran: boolean;
    smtpConfigured: boolean;
    checked: number;
    sent: number;
    errors: number;
    reason?: string;
  }> {
    if (emailReminderDispatchInFlight) {
      return {
        ran: false,
        smtpConfigured: hasValidSmtpConfig(),
        checked: 0,
        sent: 0,
        errors: 0,
        reason: 'Reminder batch already running.',
      };
    }
    if (!hasValidSmtpConfig()) {
      return {
        ran: false,
        smtpConfigured: false,
        checked: reminderUsersMap.size,
        sent: 0,
        errors: 0,
        reason: 'Real Gmail/SMTP credentials not configured yet.',
      };
    }

    emailReminderDispatchInFlight = true;
    const now = Date.now();
    const batchLimit = options?.limit ?? 25;
    let checked = 0;
    let sent = 0;
    let errors = 0;
    let modified = false;

    try {
      const origin = process.env.APP_URL?.trim() || 'https://lowervibemusic.web.app';
      for (const user of reminderUsersMap.values()) {
        if (sent >= batchLimit) break;
        if (!user.optedInEmailReminders || !user.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email)) {
          continue;
        }
        checked += 1;
        const inactiveLongEnough = options?.force || now - (user.lastSeenAt || 0) >= COMEBACK_INACTIVITY_MS;
        const cooldownOk =
          options?.force ||
          !user.lastReminderEmailSentAt ||
          now - user.lastReminderEmailSentAt >= COMEBACK_COOLDOWN_MS;
        if (!inactiveLongEnough || !cooldownOk) continue;

        const tzOffset = Number.isFinite(user.timezoneOffsetMinutes) ? user.timezoneOffsetMinutes : -120;
        const localHour = new Date(now - tzOffset * 60 * 1000).getUTCHours();
        if (!options?.force && (localHour < 8 || localHour > 21)) continue;

        const featured = pickComebackTrackForUser(user);
        const artworkUrl =
          typeof featured?.coverArt === 'string' &&
          featured.coverArt.startsWith('http') &&
          !featured.coverArt.startsWith('data:')
            ? featured.coverArt
            : undefined;
        const trackRoute = featured?.id ? `/tracks/${encodeURIComponent(String(featured.id))}` : '/discover';
        const durationSec = Number(featured?.durationSeconds || 0);
        const durationText =
          durationSec > 0
            ? `${Math.floor(durationSec / 60)}:${String(Math.round(durationSec % 60)).padStart(2, '0')}`
            : undefined;

        const res = await dispatchLowervibeEmail({
          to: user.email,
          requireRealSmtp: true,
          template: {
            templateId: 'comeback_digest',
            recipientName: user.displayName || 'Listener',
            recipientEmail: user.email,
            language: 'en',
            origin,
            slotLabel: 'Waiting For You',
            trackTitle: featured?.title ? String(featured.title) : undefined,
            artistName: featured?.artistName ? String(featured.artistName) : undefined,
            genre: featured?.genre ? String(featured.genre) : undefined,
            durationText,
            artworkUrl,
            ctaUrl: trackRoute,
          },
        });

        if (res.ok) {
          user.lastReminderEmailSentAt = now;
          user.reminderCount = (user.reminderCount || 0) + 1;
          user.updatedAt = new Date().toISOString();
          sent += 1;
          totalComebackEmailSentCount += 1;
          modified = true;
        } else {
          errors += 1;
        }
      }

      if (modified) {
        scheduleReminderUsersFlush();
      }
      lastComebackEmailRunAt = new Date().toISOString();
      lastComebackEmailSentCount = sent;
      return {
        ran: true,
        smtpConfigured: true,
        checked,
        sent,
        errors,
      };
    } finally {
      emailReminderDispatchInFlight = false;
    }
  }

  const bootComebackEmailTimer = setTimeout(() => {
    void dispatchScheduledComebackEmails();
  }, 90_000);
  if (typeof bootComebackEmailTimer.unref === 'function') {
    bootComebackEmailTimer.unref();
  }
  const periodicComebackEmailTimer = setInterval(() => {
    void dispatchScheduledComebackEmails();
  }, 30 * 60 * 1000);
  if (typeof periodicComebackEmailTimer.unref === 'function') {
    periodicComebackEmailTimer.unref();
  }

  app.post('/api/user/activity-heartbeat', async (req, res) => {
    try {
      const authUser = await verifyFirebaseBearerToken(req);
      if (!authUser || !authUser.email) {
        res.status(401).json({ ok: false, error: 'Unauthorized: sign in required.' });
        return;
      }

      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const existing = reminderUsersMap.get(authUser.uid);
      const now = Date.now();
      const tzRaw = Number(body.timezoneOffsetMinutes);

      const nextUser: StoredReminderUser = {
        uid: authUser.uid,
        email: authUser.email,
        displayName:
          typeof body.displayName === 'string' && body.displayName.trim()
            ? body.displayName.trim().slice(0, 80)
            : existing?.displayName || authUser.email.split('@')[0] || 'Listener',
        language: 'en',
        timezoneOffsetMinutes: Number.isFinite(tzRaw)
          ? Math.max(-840, Math.min(840, Math.round(tzRaw)))
          : existing?.timezoneOffsetMinutes ?? -120,
        followingArtistIds: Array.isArray(body.followingArtistIds)
          ? Array.from(
              new Set(
                body.followingArtistIds
                  .filter((id: unknown): id is string => typeof id === 'string' && Boolean(id.trim()))
                  .map((id) => id.trim())
              )
            ).slice(0, 500)
          : existing?.followingArtistIds || [],
        optedInEmailReminders:
          typeof body.optedInEmailReminders === 'boolean'
            ? body.optedInEmailReminders
            : existing?.optedInEmailReminders ?? true,
        lastSeenAt: now,
        lastReminderEmailSentAt: existing?.lastReminderEmailSentAt,
        reminderCount: existing?.reminderCount || 0,
        updatedAt: new Date().toISOString(),
      };

      setBoundedMapEntry(reminderUsersMap, authUser.uid, nextUser, 10000);
      scheduleReminderUsersFlush();

      res.status(200).json({ ok: true, tracked: true });
    } catch {
      res.status(200).json({ ok: true, tracked: false });
    }
  });

  app.get('/api/admin/reminder-emails', async (req, res) => {
    try {
      const authUser = await verifyFirebaseBearerToken(req);
      if (!authUser) {
        res.status(401).json({ ok: false, error: 'Unauthorized: admin sign-in required.' });
        return;
      }
      const isAdmin =
        authUser.email === PRIMARY_ADMIN_EMAIL &&
        authUser.emailVerified &&
        authUser.isGoogleProvider;
      if (!isAdmin) {
        res.status(403).json({ ok: false, error: 'Forbidden: verified administrator required.' });
        return;
      }

      const now = Date.now();
      let optedInCount = 0;
      let eligibleNow = 0;
      for (const u of reminderUsersMap.values()) {
        if (!u.optedInEmailReminders) continue;
        optedInCount += 1;
        if (
          now - (u.lastSeenAt || 0) >= COMEBACK_INACTIVITY_MS &&
          (!u.lastReminderEmailSentAt || now - u.lastReminderEmailSentAt >= COMEBACK_COOLDOWN_MS)
        ) {
          eligibleNow += 1;
        }
      }

      res.status(200).json({
        ok: true,
        smtpConfigured: hasValidSmtpConfig(),
        trackedUsers: reminderUsersMap.size,
        optedInCount,
        eligibleNow,
        inactivityHours: Math.round(COMEBACK_INACTIVITY_MS / 3_600_000),
        cooldownHours: Math.round(COMEBACK_COOLDOWN_MS / 3_600_000),
        lastRunAt: lastComebackEmailRunAt,
        lastRunSentCount: lastComebackEmailSentCount,
        totalSentCount: totalComebackEmailSentCount,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to load reminder status.',
      });
    }
  });

  app.post('/api/admin/reminder-emails/run', async (req, res) => {
    try {
      const authUser = await verifyFirebaseBearerToken(req);
      if (!authUser) {
        res.status(401).json({ ok: false, error: 'Unauthorized: admin sign-in required.' });
        return;
      }
      const isAdmin =
        authUser.email === PRIMARY_ADMIN_EMAIL &&
        authUser.emailVerified &&
        authUser.isGoogleProvider;
      if (!isAdmin) {
        res.status(403).json({ ok: false, error: 'Forbidden: verified administrator required.' });
        return;
      }

      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const testTo = typeof body.testTo === 'string' ? body.testTo.trim() : '';

      if (testTo) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(testTo)) {
          res.status(400).json({ ok: false, error: 'Enter a valid email address.' });
          return;
        }
        const featured = Array.from(persistentTrackSeoIndex.values())
          .map((e) => e.track)
          .find((t) => t && !t.isDraft && !t.isDeranked);
        const artworkUrl =
          typeof featured?.coverArt === 'string' &&
          featured.coverArt.startsWith('http') &&
          !featured.coverArt.startsWith('data:')
            ? featured.coverArt
            : undefined;
        const result = await dispatchLowervibeEmail({
          to: testTo,
          requireRealSmtp: true,
          template: {
            templateId: 'comeback_digest',
            recipientEmail: testTo,
            recipientName: 'LOWERVIBE Member',
            language: 'en',
            origin: getRequestOrigin(req),
            slotLabel: 'Your Daily Mix',
            trackTitle: featured?.title ? String(featured.title) : 'Fresh Independent Pick',
            artistName: featured?.artistName ? String(featured.artistName) : 'LOWERVIBE Artist',
            genre: featured?.genre ? String(featured.genre) : 'Afro-Fusion',
            artworkUrl,
            ctaUrl: featured?.id ? `/tracks/${encodeURIComponent(String(featured.id))}` : '/discover',
          },
        });
        res.status(result.ok ? 200 : 502).json({
          ok: result.ok,
          mode: result.mode,
          error: result.error || null,
        });
        return;
      }

      const batchResult = await dispatchScheduledComebackEmails({
        force: Boolean(body.force),
        limit: 25,
      });
      res.status(batchResult.smtpConfigured ? 200 : 400).json({
        ok: batchResult.smtpConfigured,
        ...batchResult,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to execute reminder email run.',
      });
    }
  });

  app.get('/api/push/vapid-public-key', (_req, res) => {
    res.status(200).json({
      ok: true,
      publicKey: serverVapidKeys.publicKey,
    });
  });

  app.post('/api/push/subscribe', async (req, res) => {
    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, any>;
      const subObj = body.subscription;
      const endpoint = typeof subObj?.endpoint === 'string' ? subObj.endpoint.trim() : '';
      const p256dh = typeof subObj?.keys?.p256dh === 'string' ? subObj.keys.p256dh.trim() : '';
      const authSecret = typeof subObj?.keys?.auth === 'string' ? subObj.keys.auth.trim() : '';

      if (!isValidPushEndpoint(endpoint) || !p256dh || !authSecret) {
        res.status(400).json({ ok: false, error: 'Valid Web Push subscription object required.' });
        return;
      }

      const authUser = await verifyFirebaseBearerToken(req);
      const userId = authUser?.uid || (typeof body.userId === 'string' && body.userId.trim() ? body.userId.trim().slice(0, 128) : 'guest');
      const subId = hashPushSubscriptionId(endpoint);
      const existing = pushSubscriptionsMap.get(subId);
      const nowIso = new Date().toISOString();
      const rawNotifs = (body.notifications && typeof body.notifications === 'object' ? body.notifications : {}) as Record<string, unknown>;
      const tzRaw = Number(body.timezoneOffsetMinutes);

      const nextRecord: StoredPushSubscription = {
        id: subId,
        endpoint,
        keys: { p256dh, auth: authSecret },
        userId,
        language: 'en',
        timezoneOffsetMinutes: Number.isFinite(tzRaw) ? Math.max(-840, Math.min(840, Math.round(tzRaw))) : -120,
        platform:
          body.platform === 'pwa-main' || body.platform === 'pwa-creator' ? body.platform : 'web',
        followingArtistIds: Array.isArray(body.followingArtistIds)
          ? Array.from(
              new Set(
                body.followingArtistIds
                  .filter((id: unknown): id is string => typeof id === 'string' && Boolean(id.trim()))
                  .map((id) => id.trim())
              )
            ).slice(0, 500)
          : existing?.followingArtistIds || [],
        notifications: {
          newReleasesPush: rawNotifs.newReleasesPush !== false,
          payoutUpdatesPush: rawNotifs.payoutUpdatesPush !== false,
          productNewsPush: rawNotifs.productNewsPush !== false,
          likesFollowsPush: Boolean(rawNotifs.likesFollowsPush),
          playlistUpdatesPush: rawNotifs.playlistUpdatesPush !== false,
        },
        enabled: true,
        lastSentSlots: existing?.lastSentSlots || {},
        lastPushedAt: existing?.lastPushedAt,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      setBoundedMapEntry(pushSubscriptionsMap, subId, nextRecord, 5000);
      schedulePushSubscriptionsFlush();

      res.status(200).json({ ok: true, subscriptionId: subId, active: true });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to register background push subscription.',
      });
    }
  });

  app.post('/api/push/sync-preferences', async (req, res) => {
    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, any>;
      const endpoint = typeof body.endpoint === 'string' ? body.endpoint.trim() : '';
      const subId = endpoint ? hashPushSubscriptionId(endpoint) : String(body.subscriptionId || '').trim();
      const existing = subId ? pushSubscriptionsMap.get(subId) : undefined;
      if (!existing) {
        res.status(200).json({ ok: true, found: false });
        return;
      }

      const authUser = await verifyFirebaseBearerToken(req);
      if (authUser?.uid) {
        existing.userId = authUser.uid;
      }
      if (body.language === 'en') {
        existing.language = 'en';
      }
      if (Number.isFinite(Number(body.timezoneOffsetMinutes))) {
        existing.timezoneOffsetMinutes = Math.max(
          -840,
          Math.min(840, Math.round(Number(body.timezoneOffsetMinutes)))
        );
      }
      if (Array.isArray(body.followingArtistIds)) {
        existing.followingArtistIds = Array.from(
          new Set(
            body.followingArtistIds
              .filter((id: unknown): id is string => typeof id === 'string' && Boolean(id.trim()))
              .map((id) => id.trim())
          )
        ).slice(0, 500);
      }
      if (body.notifications && typeof body.notifications === 'object') {
        const rawNotifs = body.notifications as Record<string, unknown>;
        existing.notifications = {
          newReleasesPush: rawNotifs.newReleasesPush !== false,
          payoutUpdatesPush: rawNotifs.payoutUpdatesPush !== false,
          productNewsPush: rawNotifs.productNewsPush !== false,
          likesFollowsPush: Boolean(rawNotifs.likesFollowsPush),
          playlistUpdatesPush: rawNotifs.playlistUpdatesPush !== false,
        };
      }
      if (typeof body.enabled === 'boolean') {
        existing.enabled = body.enabled;
      }
      existing.updatedAt = new Date().toISOString();
      schedulePushSubscriptionsFlush();

      res.status(200).json({ ok: true, found: true });
    } catch {
      res.status(500).json({ ok: false });
    }
  });

  app.post('/api/push/unsubscribe', (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, any>;
    const endpoint = typeof body.endpoint === 'string' ? body.endpoint.trim() : '';
    const subId = endpoint ? hashPushSubscriptionId(endpoint) : String(body.subscriptionId || '').trim();
    if (subId && pushSubscriptionsMap.has(subId)) {
      pushSubscriptionsMap.delete(subId);
      schedulePushSubscriptionsFlush();
    }
    res.status(200).json({ ok: true });
  });

  app.post('/api/push/send-broadcast', async (req, res) => {
    try {
      const authUser = await verifyFirebaseBearerToken(req);
      if (
        !authUser ||
        authUser.email !== PRIMARY_ADMIN_EMAIL ||
        !authUser.emailVerified ||
        !authUser.isGoogleProvider
      ) {
        res.status(403).json({ ok: false, error: 'Verified administrator token required.' });
        return;
      }

      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const title = typeof body.title === 'string' ? body.title.trim().slice(0, 140) : '';
      const message = typeof body.message === 'string' ? body.message.trim().slice(0, 600) : '';
      const rawRoute = typeof body.actionRoute === 'string' ? body.actionRoute.trim() : '/';
      const actionRoute = rawRoute.startsWith('/') ? rawRoute.slice(0, 200) : '/discover';
      const artworkUrl =
        typeof body.artworkUrl === 'string' && body.artworkUrl.startsWith('https://')
          ? body.artworkUrl.slice(0, 500)
          : undefined;
      const notifType = typeof body.type === 'string' ? body.type.trim() : 'platform_announcement';

      if (!title || !message) {
        res.status(400).json({ ok: false, error: 'Title and message are required.' });
        return;
      }

      const payloadJson = JSON.stringify({
        notification: {
          title,
          body: message,
          icon: '/icons/pwa-192x192.png',
          ...(artworkUrl ? { image: artworkUrl } : {}),
        },
        data: {
          url: actionRoute,
          tag: `lv-admin-${Date.now()}`,
          type: notifType,
          ...(artworkUrl ? { artworkUrl } : {}),
        },
      });

      let sent = 0;
      let failed = 0;
      let modified = false;
      for (const [subId, sub] of pushSubscriptionsMap.entries()) {
        if (!sub.enabled) continue;
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: sub.keys },
            payloadJson,
            { TTL: 24 * 3600 }
          );
          sent += 1;
        } catch (err: any) {
          failed += 1;
          const statusCode = Number(err?.statusCode || 0);
          if (statusCode === 404 || statusCode === 410) {
            pushSubscriptionsMap.delete(subId);
            modified = true;
          }
        }
      }

      if (modified) {
        schedulePushSubscriptionsFlush();
      }

      res.status(200).json({ ok: true, sent, failed, total: pushSubscriptionsMap.size });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to send Web Push broadcast.',
      });
    }
  });

  // 4b. Android Native APK V.2 status & real downloadable binary endpoint
  const apkMetaCache = new Map<
    string,
    { mtimeMs: number; sizeBytes: number; versionName: string | null; versionCode: number | null; packageName: string | null }
  >();

  const readApkManifestMeta = (
    filePath: string,
    stat: fs.Stats
  ): { versionName: string | null; versionCode: number | null; packageName: string | null } => {
    const cached = apkMetaCache.get(filePath);
    if (cached && cached.mtimeMs === stat.mtimeMs && cached.sizeBytes === stat.size) {
      return {
        versionName: cached.versionName,
        versionCode: cached.versionCode,
        packageName: cached.packageName,
      };
    }

    let versionName: string | null = null;
    let versionCode: number | null = null;
    let packageName: string | null = null;
    try {
      const buf = fs.readFileSync(filePath);
      // Locate End of Central Directory (EOCD)
      let eocdOffset = -1;
      for (let i = Math.max(0, buf.length - 65558); i <= buf.length - 22; i += 1) {
        if (buf.readUInt32LE(i) === 0x06054b50) {
          eocdOffset = i;
        }
      }
      if (eocdOffset >= 0) {
        const cdSize = buf.readUInt32LE(eocdOffset + 12);
        const cdOffset = buf.readUInt32LE(eocdOffset + 16);
        let pos = cdOffset;
        let manifestBuf: Buffer | null = null;
        while (pos + 46 <= cdOffset + cdSize && pos + 46 <= buf.length) {
          if (buf.readUInt32LE(pos) !== 0x02014b50) break;
          const method = buf.readUInt16LE(pos + 10);
          const compSize = buf.readUInt32LE(pos + 20);
          const nameLen = buf.readUInt16LE(pos + 28);
          const extraLen = buf.readUInt16LE(pos + 30);
          const commentLen = buf.readUInt16LE(pos + 32);
          const localOff = buf.readUInt32LE(pos + 42);
          const entryName = buf.toString('utf8', pos + 46, pos + 46 + nameLen);
          if (entryName === 'AndroidManifest.xml' && localOff + 30 <= buf.length) {
            const lNameLen = buf.readUInt16LE(localOff + 26);
            const lExtraLen = buf.readUInt16LE(localOff + 28);
            const dataStart = localOff + 30 + lNameLen + lExtraLen;
            const rawSlice = buf.subarray(dataStart, dataStart + compSize);
            manifestBuf = method === 0 ? rawSlice : zlib.inflateRawSync(rawSlice);
            break;
          }
          pos += 46 + nameLen + extraLen + commentLen;
        }

        if (manifestBuf && manifestBuf.length >= 16) {
          const headerSize = manifestBuf.readUInt16LE(2);
          let axPos = headerSize;
          const strings: string[] = [];
          while (axPos + 8 <= manifestBuf.length) {
            const chunkType = manifestBuf.readUInt16LE(axPos);
            const chunkSize = manifestBuf.readUInt32LE(axPos + 4);
            if (chunkSize < 8 || axPos + chunkSize > manifestBuf.length) break;
            if (chunkType === 0x0001) {
              const strCount = manifestBuf.readUInt32LE(axPos + 8);
              const flags = manifestBuf.readUInt32LE(axPos + 16);
              const strsStart = manifestBuf.readUInt32LE(axPos + 20);
              const isUtf8 = Boolean(flags & (1 << 8));
              const base = axPos + strsStart;
              for (let s = 0; s < strCount; s += 1) {
                const strOff = manifestBuf.readUInt32LE(axPos + 28 + s * 4);
                let p = base + strOff;
                if (isUtf8) {
                  const l1 = manifestBuf[p];
                  p += l1 & 0x80 ? 2 : 1;
                  let l2 = manifestBuf[p];
                  if (l2 & 0x80) {
                    l2 = ((l2 & 0x7f) << 8) | manifestBuf[p + 1];
                    p += 2;
                  } else {
                    p += 1;
                  }
                  strings.push(manifestBuf.toString('utf8', p, p + l2));
                } else {
                  const charLen = manifestBuf.readUInt16LE(p);
                  strings.push(manifestBuf.toString('utf16le', p + 2, p + 2 + charLen * 2));
                }
              }
            } else if (chunkType === 0x0102) {
              const elemNameIdx = manifestBuf.readUInt32LE(axPos + 20);
              const attrStart = manifestBuf.readUInt16LE(axPos + 24);
              const attrSize = manifestBuf.readUInt16LE(axPos + 26);
              const attrCount = manifestBuf.readUInt16LE(axPos + 28);
              if (strings[elemNameIdx] === 'manifest') {
                for (let a = 0; a < attrCount; a += 1) {
                  const aOff = axPos + 16 + attrStart + a * attrSize;
                  const aNameIdx = manifestBuf.readUInt32LE(aOff + 4);
                  const aRawIdx = manifestBuf.readUInt32LE(aOff + 8);
                  const aType = manifestBuf[aOff + 15];
                  const aData = manifestBuf.readUInt32LE(aOff + 16);
                  const aName = strings[aNameIdx];
                  if (aName === 'versionCode') {
                    versionCode = aData;
                  } else if (aName === 'versionName') {
                    versionName =
                      aRawIdx !== 0xffffffff ? strings[aRawIdx] || null : aType === 3 ? strings[aData] || null : null;
                  } else if (aName === 'package') {
                    packageName =
                      aRawIdx !== 0xffffffff ? strings[aRawIdx] || null : aType === 3 ? strings[aData] || null : null;
                  }
                }
                break;
              }
            }
            axPos += chunkSize;
          }
        }
      }
    } catch {}

    apkMetaCache.set(filePath, {
      mtimeMs: stat.mtimeMs,
      sizeBytes: stat.size,
      versionName,
      versionCode,
      packageName,
    });
    return { versionName, versionCode, packageName };
  };

  const resolveBuiltAndroidApk = (): {
    filePath: string;
    sizeBytes: number;
    versionName: string | null;
    versionCode: number | null;
    packageName: string | null;
  } | null => {
    const candidates = [
      path.resolve(__dirname, 'public', 'downloads', 'lowervibe-v2.apk'),
      path.resolve(__dirname, 'dist', 'downloads', 'lowervibe-v2.apk'),
    ];
    for (const candidate of candidates) {
      try {
        if (fs.existsSync(candidate)) {
          const stat = fs.statSync(candidate);
          if (stat.isFile() && stat.size > 1024) {
            const meta = readApkManifestMeta(candidate, stat);
            return { filePath: candidate, sizeBytes: stat.size, ...meta };
          }
        }
      } catch {}
    }
    return null;
  };

  app.get('/api/apk/status', (_req, res) => {
    const builtApk = resolveBuiltAndroidApk();
    const externalUrl = process.env.ANDROID_APK_URL?.trim() || '';
    const hasExternal = Boolean(externalUrl && /^https?:\/\//i.test(externalUrl));
    const targetVersion = '2.4.1';
    const targetVersionCode = 8;
    const actualVersion = builtApk?.versionName || targetVersion;
    const actualVersionCode = builtApk?.versionCode || targetVersionCode;
    const needsRebuild = Boolean(builtApk && builtApk.versionCode && builtApk.versionCode < targetVersionCode);

    res.status(200).json({
      ok: true,
      available: Boolean(builtApk || hasExternal),
      downloadUrl: builtApk ? '/downloads/lowervibe-v2.apk' : hasExternal ? externalUrl : null,
      manifestUrl: '/downloads/lowervibe-v2.manifest.json',
      filename: 'LOWERVIBE-v2.apk',
      version: actualVersion,
      versionCode: actualVersionCode,
      targetVersion,
      targetVersionCode,
      needsRebuild,
      packageName: builtApk?.packageName || 'app.web.lowervibemusic.app',
      sizeBytes: builtApk ? builtApk.sizeBytes : null,
      releaseNotes: needsRebuild
        ? [
            `The bundled APK on disk is still v${actualVersion} (versionCode ${actualVersionCode}). Rebuild via .github/workflows/build-android-apk.yml or Android Studio to publish v${targetVersion} (versionCode ${targetVersionCode}).`,
          ]
        : [
            'Real lock-screen player that launches automatically when the screen locks while playing and closes cleanly on unlock.',
            'One-time update prompt per release with accurate APK binary version detection.',
            'Fixed native Android Google Sign-In Chrome Custom Tabs handoff.',
            'Full offline blur guard, search protection, and Creator standalone APK support.',
          ],
      source: builtApk ? 'local' : hasExternal ? 'external' : 'unbuilt',
      buildWorkflowPath: '.github/workflows/build-android-apk.yml',
      reason:
        builtApk || hasExternal
          ? needsRebuild
            ? `APK binary on disk is still v${actualVersion} (code ${actualVersionCode}); rebuild in GitHub Actions or Android Studio to produce v${targetVersion} (code ${targetVersionCode}).`
            : null
          : 'APK binary requires Java 17 + Android SDK build via .github/workflows/build-android-apk.yml (or Android Studio / gradle assembleRelease).',
    });
  });

  const recentApkDownloadHits = new Map<string, number>();
  const recordServerApkDownloadEvent = (req: express.Request, downloadUrl: string) => {
    try {
      const ua = String(req.headers['user-agent'] || '').slice(0, 200);
      const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
      const dedupeKey = `${ip}|${ua.slice(0, 80)}`;
      const now = Date.now();
      const prev = recentApkDownloadHits.get(dedupeKey) || 0;
      if (now - prev < 60_000) return;
      recentApkDownloadHits.set(dedupeKey, now);
      if (recentApkDownloadHits.size > 2000) {
        for (const [k, ts] of recentApkDownloadHits.entries()) {
          if (now - ts > 120_000) recentApkDownloadHits.delete(k);
        }
      }

      const projectId = String(process.env.FIREBASE_PROJECT_ID || 'lowervibemusic');
      const databaseId = String(
        process.env.FIREBASE_DATABASE_ID || 'ai-studio-lowervibe-b2e45d28-38e1-4e03-bbe9-11eddd11a756'
      );
      const eventId = `evt_srv_${now}_${Math.random().toString(36).slice(2, 8)}`;
      const safeUrl = /^https?:\/\//i.test(downloadUrl)
        ? downloadUrl.slice(0, 500)
        : `https://lowervibemusic.web.app${downloadUrl.startsWith('/') ? downloadUrl : `/${downloadUrl}`}`.slice(0, 500);
      const uaLower = ua.toLowerCase();
      const platform = /android/.test(uaLower)
        ? 'Android Browser'
        : /iphone|ipad|ipod/.test(uaLower)
        ? 'iOS Browser'
        : /windows/.test(uaLower)
        ? 'Windows Browser'
        : /macintosh|mac os/.test(uaLower)
        ? 'macOS Browser'
        : 'Direct Link';

      const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        projectId
      )}/databases/${encodeURIComponent(databaseId)}/documents/platformEvents?documentId=${encodeURIComponent(eventId)}`;
      void fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fields: {
            id: { stringValue: eventId },
            type: { stringValue: 'download' },
            channel: { stringValue: 'apk_download' },
            targetType: { stringValue: 'app' },
            targetId: { stringValue: 'lowervibe-v2-apk' },
            targetTitle: { stringValue: 'LOWERVIBE-v2.apk (Direct Link)' },
            platform: { stringValue: platform },
            url: { stringValue: safeUrl },
            isNativeApk: { booleanValue: false },
            userAgent: { stringValue: ua || 'direct' },
            createdAt: { stringValue: new Date(now).toISOString() },
          },
        }),
      }).catch(() => {});
    } catch {}
  };

  app.get('/downloads/lowervibe-v2.apk', (req, res) => {
    const builtApk = resolveBuiltAndroidApk();
    if (builtApk) {
      recordServerApkDownloadEvent(req, '/downloads/lowervibe-v2.apk');
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('Content-Disposition', 'attachment; filename="LOWERVIBE-v2.apk"');
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(builtApk.filePath);
      return;
    }

    const externalUrl = process.env.ANDROID_APK_URL?.trim() || '';
    if (externalUrl && /^https?:\/\//i.test(externalUrl)) {
      recordServerApkDownloadEvent(req, externalUrl);
      res.redirect(302, externalUrl);
      return;
    }

    res.status(404).json({
      ok: false,
      available: false,
      error:
        'LOWERVIBE-v2.apk has not been compiled yet in this environment. Run .github/workflows/build-android-apk.yml or cd android && gradle assembleListenerRelease.',
    });
  });

  // 4c. Standalone LOWERVIBE Creator APK (Verified Artists Only)
  const resolveBuiltCreatorApk = (): { filePath: string; sizeBytes: number } | null => {
    const candidates = [
      path.resolve(__dirname, 'public', 'downloads', 'lowervibe-creator.apk'),
      path.resolve(__dirname, 'dist', 'downloads', 'lowervibe-creator.apk'),
    ];
    for (const candidate of candidates) {
      try {
        if (fs.existsSync(candidate)) {
          const stat = fs.statSync(candidate);
          if (stat.isFile() && stat.size > 1024) {
            return { filePath: candidate, sizeBytes: stat.size };
          }
        }
      } catch {}
    }
    return null;
  };

  app.get('/api/creator-apk/status', (_req, res) => {
    const builtApk = resolveBuiltCreatorApk();
    const externalUrl = process.env.ANDROID_CREATOR_APK_URL?.trim() || '';
    const hasExternal = Boolean(externalUrl && /^https?:\/\//i.test(externalUrl));

    res.status(200).json({
      ok: true,
      available: Boolean(builtApk || hasExternal),
      downloadUrl: builtApk ? '/downloads/lowervibe-creator.apk' : hasExternal ? externalUrl : null,
      filename: 'LOWERVIBE-Creator.apk',
      version: '2.4.1',
      versionCode: 8,
      packageName: 'app.web.lowervibemusic.creator',
      sizeBytes: builtApk ? builtApk.sizeBytes : null,
      source: builtApk ? 'local' : hasExternal ? 'external' : 'unbuilt',
      buildWorkflowPath: '.github/workflows/build-android-apk.yml',
      reason:
        builtApk || hasExternal
          ? null
          : 'Creator standalone APK binary requires Gradle build (gradle assembleCreatorRelease) via .github/workflows/build-android-apk.yml.',
    });
  });

  app.get('/downloads/lowervibe-creator.apk', (req, res) => {
    const builtApk = resolveBuiltCreatorApk();
    if (builtApk) {
      recordServerApkDownloadEvent(req, '/downloads/lowervibe-creator.apk');
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('Content-Disposition', 'attachment; filename="LOWERVIBE-Creator.apk"');
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(builtApk.filePath);
      return;
    }

    const externalUrl = process.env.ANDROID_CREATOR_APK_URL?.trim() || '';
    if (externalUrl && /^https?:\/\//i.test(externalUrl)) {
      recordServerApkDownloadEvent(req, externalUrl);
      res.redirect(302, externalUrl);
      return;
    }

    res.status(404).json({
      ok: false,
      available: false,
      error:
        'LOWERVIBE-Creator.apk has not been compiled yet in this environment. Run .github/workflows/build-android-apk.yml or cd android && gradle assembleCreatorRelease.',
    });
  });

  app.get('/downloads/lowervibe-v2.json', (_req, res) => {
    const distJson = path.resolve(__dirname, 'dist', 'downloads', 'lowervibe-v2.json');
    if (fs.existsSync(distJson)) {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.sendFile(distJson);
      return;
    }
    const builtApk = resolveBuiltAndroidApk();
    if (!builtApk) {
      res.status(404).json({ ok: false, available: false });
      return;
    }
    const apkBytes = fs.readFileSync(builtApk.filePath);
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.status(200).json({
      filename: 'LOWERVIBE-v2.apk',
      version: builtApk.versionName || '2.4.1',
      versionCode: builtApk.versionCode || 8,
      packageName: builtApk.packageName || 'app.web.lowervibemusic.app',
      mimeType: 'application/vnd.android.package-archive',
      sizeBytes: apkBytes.length,
      base64: apkBytes.toString('base64'),
    });
  });

  app.get('/downloads/lowervibe-v2.manifest.json', (_req, res) => {
    const manifestPath = path.resolve(__dirname, 'dist', 'downloads', 'lowervibe-v2.manifest.json');
    if (fs.existsSync(manifestPath)) {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(manifestPath);
      return;
    }
    const builtApk = resolveBuiltAndroidApk();
    if (builtApk) {
      const targetVersionCode = 8;
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'no-cache');
      res.status(200).json({
        fileName: 'LOWERVIBE-v2.apk',
        filename: 'LOWERVIBE-v2.apk',
        versionName: builtApk.versionName || '2.4.1',
        versionCode: builtApk.versionCode || targetVersionCode,
        targetVersionName: '2.4.1',
        targetVersionCode,
        needsRebuild: Boolean(builtApk.versionCode && builtApk.versionCode < targetVersionCode),
        packageName: builtApk.packageName || 'app.web.lowervibemusic.app',
        sizeBytes: builtApk.sizeBytes,
        chunks: [],
      });
      return;
    }
    res.status(404).json({ ok: false, available: false });
  });

  app.get('/downloads/chunks/:part', (req, res) => {
    const safePart = path.basename(String(req.params.part || ''));
    if (!/^part-\d+\.json$/.test(safePart)) {
      res.status(400).json({ ok: false, error: 'Invalid chunk name' });
      return;
    }
    const chunkPath = path.resolve(__dirname, 'dist', 'downloads', 'chunks', safePart);
    if (fs.existsSync(chunkPath)) {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.sendFile(chunkPath);
      return;
    }
    res.status(404).json({ ok: false, available: false });
  });

  // 5. Dynamic SEO / OpenGraph SSR pre-injection for Track, Artist, Charts, Short & Legacy Query Pages + Vite / Production serving
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        host: '0.0.0.0',
        port: PORT,
      },
      appType: 'spa',
    });

    app.get(['/charts', '/trending', '/promo'], async (req, res, next) => {
      try {
        const indexPath = path.resolve(__dirname, 'index.html');
        const rawTemplate = fs.readFileSync(indexPath, 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawTemplate);
        const tab = typeof req.query.tab === 'string' ? req.query.tab : undefined;
        const genre = typeof req.query.genre === 'string' ? req.query.genre : undefined;
        const trackId = typeof req.query.track === 'string' ? req.query.track : undefined;
        const { topTrack, artist, totalCount, resolvedGenre } = await lookupTopChartsForSeo({
          tab,
          genre,
          trackId,
        });
        const seoHtml = injectChartsSeoHtml(transformed, topTrack, artist, totalCount, req, {
          tab,
          genre: resolvedGenre || genre,
          trackId,
        });
        res.status(200).set({ 'Content-Type': 'text/html' }).end(seoHtml);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });

    app.get(['/brownjnr', '/founder', '/developer'], async (req, res, next) => {
      try {
        const indexPath = path.resolve(__dirname, 'index.html');
        const rawTemplate = fs.readFileSync(indexPath, 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawTemplate);
        const founderDoc = await firestoreGetDocRest('config/founderProfile');
        const seoHtml = injectFounderOrAboutSeoHtml(transformed, founderDoc, req, 'founder');
        res.status(200).set({ 'Content-Type': 'text/html' }).end(seoHtml);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });

    app.get('/about', async (req, res, next) => {
      try {
        const indexPath = path.resolve(__dirname, 'index.html');
        const rawTemplate = fs.readFileSync(indexPath, 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawTemplate);
        const founderDoc = await firestoreGetDocRest('config/founderProfile');
        const seoHtml = injectFounderOrAboutSeoHtml(transformed, founderDoc, req, 'about');
        res.status(200).set({ 'Content-Type': 'text/html' }).end(seoHtml);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });

    app.get(['/artists/:slug', '/a/:slug', '/artist/:slug'], async (req, res, next) => {
      try {
        const slug = String(req.params.slug || '').trim();
        if (!slug || slug.includes('.')) {
          return next();
        }
        const indexPath = path.resolve(__dirname, 'index.html');
        const rawTemplate = fs.readFileSync(indexPath, 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawTemplate);
        const { artist, tracksCount } = await lookupPublicArtistForSeo(slug);
        const seoHtml = injectArtistSeoHtml(transformed, artist, tracksCount, req);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(seoHtml);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });

    app.get(['/albums/:id', '/album/:id'], async (req, res, next) => {
      try {
        const albumId = String(req.params.id || '').trim();
        if (!albumId || albumId.includes('.')) {
          return next();
        }
        const indexPath = path.resolve(__dirname, 'index.html');
        const rawTemplate = fs.readFileSync(indexPath, 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawTemplate);
        const { album, artist, tracks } = await lookupPublicAlbumForSeo(albumId);
        const seoHtml = injectAlbumSeoHtml(transformed, album, tracks, artist, req);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(seoHtml);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });

    app.get(['/tracks/:id', '/track/:id', '/s/:id', '/song/:id'], async (req, res, next) => {
      try {
        const trackId = String(req.params.id || '').trim();
        if (!trackId || trackId.includes('.')) {
          return next();
        }
        const indexPath = path.resolve(__dirname, 'index.html');
        const rawTemplate = fs.readFileSync(indexPath, 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawTemplate);
        const { track, artist } = await lookupPublicTrackForSeo(trackId);
        const seoHtml = injectTrackSeoHtml(transformed, track, artist, req);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(seoHtml);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });

    app.get('/', async (req, res, next) => {
      const legacyTrack = String(req.query.track || req.query.song || req.query.s || '').trim();
      const legacyArtist = typeof req.query.artist === 'string' ? req.query.artist.trim() : '';
      try {
        const indexPath = path.resolve(__dirname, 'index.html');
        const rawTemplate = fs.readFileSync(indexPath, 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawTemplate);
        if (legacyTrack) {
          const { track, artist } = await lookupPublicTrackForSeo(legacyTrack);
          const seoHtml = injectTrackSeoHtml(transformed, track, artist, req);
          res.status(200).set({ 'Content-Type': 'text/html' }).end(seoHtml);
          return;
        }
        if (legacyArtist) {
          const { artist, tracksCount } = await lookupPublicArtistForSeo(legacyArtist);
          const seoHtml = injectArtistSeoHtml(transformed, artist, tracksCount, req);
          res.status(200).set({ 'Content-Type': 'text/html' }).end(seoHtml);
          return;
        }
        const seoHtml = injectGeneralRouteSeoHtml(transformed, req, 'home');
        res.status(200).set({ 'Content-Type': 'text/html' }).end(seoHtml);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });

    const devPublicRoutes: Array<[string | string[], PublicSeoRouteKey]> = [
      ['/discover', 'discover'],
      ['/artists', 'artists'],
      ['/search', 'search'],
      [['/artistcreator', '/studio'], 'studio'],
      [['/download', '/get-app', '/app'], 'download'],
      ['/terms', 'terms'],
      ['/privacy', 'privacy'],
      ['/copyright', 'copyright'],
    ];
    for (const [routePath, routeKey] of devPublicRoutes) {
      app.get(routePath, async (req, res, next) => {
        try {
          const indexPath = path.resolve(__dirname, 'index.html');
          const rawTemplate = fs.readFileSync(indexPath, 'utf8');
          const transformed = await vite.transformIndexHtml(req.originalUrl, rawTemplate);
          const seoHtml = injectGeneralRouteSeoHtml(transformed, req, routeKey);
          res.status(200).set({ 'Content-Type': 'text/html' }).end(seoHtml);
        } catch (err) {
          vite.ssrFixStacktrace(err as Error);
          next(err);
        }
      });
    }

    app.all('/api/*', (req, res) => {
      res.status(404).json({
        ok: false,
        error: `API endpoint not found: ${req.method} ${req.path}`,
      });
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    const distIndexPath = path.resolve(distPath, 'index.html');
    if (fs.existsSync(distPath)) {
      app.use(
        express.static(distPath, {
          index: false,
          setHeaders(res, filePath) {
            if (filePath.includes(`${path.sep}assets${path.sep}`)) {
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            } else if (
              filePath.endsWith(`${path.sep}manifest.json`) ||
              filePath.endsWith(`${path.sep}sw.js`)
            ) {
              res.setHeader('Cache-Control', 'no-cache');
            } else {
              res.setHeader('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
            }
          },
        })
      );

      app.get(['/charts', '/trending', '/promo'], async (req, res) => {
        try {
          const rawHtml = fs.readFileSync(distIndexPath, 'utf8');
          const tab = typeof req.query.tab === 'string' ? req.query.tab : undefined;
          const genre = typeof req.query.genre === 'string' ? req.query.genre : undefined;
          const trackId = typeof req.query.track === 'string' ? req.query.track : undefined;
          const { topTrack, artist, totalCount, resolvedGenre } = await lookupTopChartsForSeo({
            tab,
            genre,
            trackId,
          });
          const seoHtml = injectChartsSeoHtml(rawHtml, topTrack, artist, totalCount, req, {
            tab,
            genre: resolvedGenre || genre,
            trackId,
          });
          res
            .status(200)
            .set({
              'Content-Type': 'text/html',
              'Cache-Control': 'public, max-age=30, stale-while-revalidate=120',
            })
            .end(seoHtml);
        } catch {
          res.sendFile(distIndexPath);
        }
      });

      app.get(['/brownjnr', '/founder', '/developer'], async (req, res) => {
        try {
          const rawHtml = fs.readFileSync(distIndexPath, 'utf8');
          const founderDoc = await firestoreGetDocRest('config/founderProfile');
          const seoHtml = injectFounderOrAboutSeoHtml(rawHtml, founderDoc, req, 'founder');
          res
            .status(200)
            .set({
              'Content-Type': 'text/html',
              'Cache-Control': 'public, max-age=30, stale-while-revalidate=120',
            })
            .end(seoHtml);
        } catch {
          res.sendFile(distIndexPath);
        }
      });

      app.get('/about', async (req, res) => {
        try {
          const rawHtml = fs.readFileSync(distIndexPath, 'utf8');
          const founderDoc = await firestoreGetDocRest('config/founderProfile');
          const seoHtml = injectFounderOrAboutSeoHtml(rawHtml, founderDoc, req, 'about');
          res
            .status(200)
            .set({
              'Content-Type': 'text/html',
              'Cache-Control': 'public, max-age=30, stale-while-revalidate=120',
            })
            .end(seoHtml);
        } catch {
          res.sendFile(distIndexPath);
        }
      });

      app.get(['/artists/:slug', '/a/:slug', '/artist/:slug'], async (req, res) => {
        try {
          const rawHtml = fs.readFileSync(distIndexPath, 'utf8');
          const slug = String(req.params.slug || '').trim();
          const { artist, tracksCount } = await lookupPublicArtistForSeo(slug);
          const seoHtml = injectArtistSeoHtml(rawHtml, artist, tracksCount, req);
          res
            .status(200)
            .set({
              'Content-Type': 'text/html',
              'Cache-Control': 'public, max-age=30, stale-while-revalidate=120',
            })
            .end(seoHtml);
        } catch {
          res.sendFile(distIndexPath);
        }
      });

      app.get(['/albums/:id', '/album/:id'], async (req, res) => {
        try {
          const rawHtml = fs.readFileSync(distIndexPath, 'utf8');
          const albumId = String(req.params.id || '').trim();
          const { album, artist, tracks } = await lookupPublicAlbumForSeo(albumId);
          const seoHtml = injectAlbumSeoHtml(rawHtml, album, tracks, artist, req);
          res
            .status(200)
            .set({
              'Content-Type': 'text/html',
              'Cache-Control': 'public, max-age=30, stale-while-revalidate=120',
            })
            .end(seoHtml);
        } catch {
          res.sendFile(distIndexPath);
        }
      });

      app.get(['/tracks/:id', '/track/:id', '/s/:id', '/song/:id'], async (req, res) => {
        try {
          const rawHtml = fs.readFileSync(distIndexPath, 'utf8');
          const trackId = String(req.params.id || '').trim();
          const { track, artist } = await lookupPublicTrackForSeo(trackId);
          const seoHtml = injectTrackSeoHtml(rawHtml, track, artist, req);
          res
            .status(200)
            .set({
              'Content-Type': 'text/html',
              'Cache-Control': 'public, max-age=30, stale-while-revalidate=120',
            })
            .end(seoHtml);
        } catch {
          res.sendFile(distIndexPath);
        }
      });

      const prodPublicRoutes: Array<[string | string[], PublicSeoRouteKey]> = [
        ['/discover', 'discover'],
        ['/artists', 'artists'],
        ['/search', 'search'],
        [['/artistcreator', '/studio'], 'studio'],
        [['/download', '/get-app', '/app'], 'download'],
        ['/terms', 'terms'],
        ['/privacy', 'privacy'],
        ['/copyright', 'copyright'],
      ];
      for (const [routePath, routeKey] of prodPublicRoutes) {
        app.get(routePath, (req, res) => {
          try {
            const rawHtml = fs.readFileSync(distIndexPath, 'utf8');
            const seoHtml = injectGeneralRouteSeoHtml(rawHtml, req, routeKey);
            res
              .status(200)
              .set({
                'Content-Type': 'text/html',
                'Cache-Control': 'public, max-age=30, stale-while-revalidate=120',
              })
              .end(seoHtml);
          } catch {
            res.sendFile(distIndexPath);
          }
        });
      }

      app.get('/', async (req, res) => {
        const legacyTrack = String(req.query.track || req.query.song || req.query.s || '').trim();
        const legacyArtist = typeof req.query.artist === 'string' ? req.query.artist.trim() : '';
        try {
          const rawHtml = fs.readFileSync(distIndexPath, 'utf8');
          if (legacyTrack) {
            const { track, artist } = await lookupPublicTrackForSeo(legacyTrack);
            const seoHtml = injectTrackSeoHtml(rawHtml, track, artist, req);
            res
              .status(200)
              .set({
                'Content-Type': 'text/html',
                'Cache-Control': 'public, max-age=30, stale-while-revalidate=120',
              })
              .end(seoHtml);
            return;
          }
          if (legacyArtist) {
            const { artist, tracksCount } = await lookupPublicArtistForSeo(legacyArtist);
            const seoHtml = injectArtistSeoHtml(rawHtml, artist, tracksCount, req);
            res
              .status(200)
              .set({
                'Content-Type': 'text/html',
                'Cache-Control': 'public, max-age=30, stale-while-revalidate=120',
              })
              .end(seoHtml);
            return;
          }
          const seoHtml = injectGeneralRouteSeoHtml(rawHtml, req, 'home');
          res
            .status(200)
            .set({
              'Content-Type': 'text/html',
              'Cache-Control': 'public, max-age=30, stale-while-revalidate=120',
            })
            .end(seoHtml);
        } catch {
          res.sendFile(distIndexPath);
        }
      });

      app.all('/api/*', (req, res) => {
        res.status(404).json({
          ok: false,
          error: `API endpoint not found: ${req.method} ${req.path}`,
        });
      });

      app.get('*', async (req, res) => {
        const queryTrack = String(req.query.track || req.query.song || req.query.s || '').trim();
        const pathTrackMatch = /^\/(?:tracks?|s|song)\/([^/?#]+)\/?$/i.exec(req.path || '');
        const resolvedTrackId = queryTrack || (pathTrackMatch ? pathTrackMatch[1] : '');
        if (resolvedTrackId) {
          try {
            const rawHtml = fs.readFileSync(distIndexPath, 'utf8');
            const { track, artist } = await lookupPublicTrackForSeo(resolvedTrackId);
            const seoHtml = injectTrackSeoHtml(rawHtml, track, artist, req);
            res.status(200).set({ 'Content-Type': 'text/html' }).end(seoHtml);
            return;
          } catch {}
        }
        res.sendFile(distIndexPath);
      });
    } else {
      app.get('*', (_req, res) => {
        res.status(404).send('LOWERVIBE Build output not found. Please run npm run build.');
      });
    }
  }

  app.listen(PORT, HOST, () => {
    console.log(`[LOWERVIBE] Audio platform server running on http://${HOST}:${PORT}`);
    console.log(`[LOWERVIBE] Health check available at http://${HOST}:${PORT}/health`);
    console.log(`[LOWERVIBE] System status available at http://${HOST}:${PORT}/api/status`);
  });
}

process.on('unhandledRejection', (reason) => {
  console.warn('[LOWERVIBE] Unhandled rejection captured safely:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('[LOWERVIBE] Uncaught exception captured:', err);
});

startServer().catch(err => {
  console.error('[LOWERVIBE] Failed to start server:', err);
  process.exit(1);
});
