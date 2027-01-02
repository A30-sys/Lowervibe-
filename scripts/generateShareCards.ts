import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import zlib from 'zlib';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.resolve(ROOT_DIR, 'dist');
const DIST_INDEX = path.join(DIST_DIR, 'index.html');
const CONFIG_PATH = path.join(ROOT_DIR, 'firebase-applet-config.json');

const PRODUCTION_ORIGIN = (
  process.env.VITE_PUBLIC_SITE_URL ||
  'https://lowervibemusic.web.app'
)
  .trim()
  .replace(/\/+$/, '');

interface FirebaseConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId: string;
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

function decodeFirestoreFields(
  fields?: Record<string, FirestoreRestValue>
): Record<string, any> {
  const out: Record<string, any> = {};
  if (!fields) return out;
  for (const [k, v] of Object.entries(fields)) {
    out[k] = decodeFirestoreValue(v);
  }
  return out;
}

function readFirebaseConfig(): FirebaseConfig {
  const fallback: FirebaseConfig = {
    projectId: 'lowervibemusic',
    apiKey: '',
    firestoreDatabaseId: 'ai-studio-lowervibe-b2e45d28-38e1-4e03-bbe9-11eddd11a756',
  };
  try {
    if (!fs.existsSync(CONFIG_PATH)) return fallback;
    const parsed = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
    return {
      projectId: parsed.projectId || fallback.projectId,
      apiKey: parsed.apiKey || '',
      firestoreDatabaseId: parsed.firestoreDatabaseId || fallback.firestoreDatabaseId,
    };
  } catch {
    return fallback;
  }
}

async function listFirestoreCollection(
  cfg: FirebaseConfig,
  collectionId: string,
  limitCount: number = 500
): Promise<Array<Record<string, any>>> {
  const base = `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/${cfg.firestoreDatabaseId}/documents`;
  const url = `${base}:runQuery${cfg.apiKey ? `?key=${encodeURIComponent(cfg.apiKey)}` : ''}`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId }],
          limit: limitCount,
        },
      }),
      signal: AbortSignal.timeout(8000),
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

async function getFirestoreDoc(
  cfg: FirebaseConfig,
  docPath: string
): Promise<Record<string, any> | null> {
  const base = `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/${cfg.firestoreDatabaseId}/documents`;
  const url = `${base}/${docPath}${cfg.apiKey ? `?key=${encodeURIComponent(cfg.apiKey)}` : ''}`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      name?: string;
      fields?: Record<string, FirestoreRestValue>;
    };
    if (!json.fields) return null;
    const docId = json.name?.split('/').pop() || '';
    return { id: docId, ...decodeFirestoreFields(json.fields) };
  } catch {
    return null;
  }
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

function truncateSeoText(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > 40 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

function sanitizePathSegment(value: string): string {
  const cleaned = value.trim().replace(/[\\/:*?"<>|\0]/g, '_');
  if (!cleaned || cleaned === '.' || cleaned === '..') return '';
  return cleaned;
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

function inferImageMime(url: string): string {
  const lower = url.toLowerCase().split('?')[0];
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  return 'image/jpeg';
}

function pickFirstValidArtwork(candidates: unknown[]): string | undefined {
  for (const c of candidates) {
    if (typeof c !== 'string') continue;
    const trimmed = c.trim();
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

function writeStaticImageFromDataUri(
  dataUri: string,
  slugPrefix: string
): string | null {
  const match = /^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i.exec(
    dataUri.trim()
  );
  if (!match) return null;
  const mime = match[1].toLowerCase();
  const ext =
    mime === 'image/png'
      ? 'png'
      : mime === 'image/webp'
      ? 'webp'
      : mime === 'image/gif'
      ? 'gif'
      : 'jpg';
  const safeName = `${sanitizePathSegment(slugPrefix)}.${ext}`;
  const outDir = path.join(DIST_DIR, 'og-static');
  fs.mkdirSync(outDir, { recursive: true });
  const buf = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  fs.writeFileSync(path.join(outDir, safeName), buf);
  return `${PRODUCTION_ORIGIN}/og-static/${encodeURIComponent(safeName)}`;
}

async function resolveStaticShareImage(
  cfg: FirebaseConfig,
  candidates: unknown[],
  slugPrefix: string
): Promise<string> {
  const fallback = `${PRODUCTION_ORIGIN}/icons/pwa-512x512.png`;
  const raw = pickFirstValidArtwork(candidates);
  if (!raw) return fallback;

  if (raw.startsWith('data:image/')) {
    return writeStaticImageFromDataUri(raw, slugPrefix) || fallback;
  }

  if (raw.startsWith('/api/media/')) {
    const assetId = raw.slice('/api/media/'.length).split('?')[0].trim();
    if (assetId && !assetId.includes('/')) {
      const assetDoc = await getFirestoreDoc(cfg, `mediaAssets/${encodeURIComponent(assetId)}`);
      if (assetDoc && typeof assetDoc.dataBase64 === 'string' && assetDoc.dataBase64.trim()) {
        const mime =
          typeof assetDoc.contentType === 'string' && assetDoc.contentType.startsWith('image/')
            ? assetDoc.contentType
            : 'image/jpeg';
        const dataUri = `data:${mime};base64,${assetDoc.dataBase64.trim()}`;
        return writeStaticImageFromDataUri(dataUri, slugPrefix) || fallback;
      }
    }
    return fallback;
  }

  if (raw.startsWith('https://') || raw.startsWith('http://')) {
    return toShareableSocialImageUrl(raw);
  }

  if (raw.startsWith('/')) {
    return `${PRODUCTION_ORIGIN}${raw}`;
  }

  return `${PRODUCTION_ORIGIN}/${raw}`;
}

function stripExistingSeoTags(html: string): string {
  return html
    .replace(/<title>[\s\S]*?<\/title>/i, '')
    .replace(/<link\s+rel="canonical"[^>]*>/gi, '')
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

interface StaticSeoPageOptions {
  title: string;
  description: string;
  canonicalUrl: string;
  imageUrl: string;
  ogType: string;
  robots?: string;
  extraMeta?: string[];
  structuredData: Record<string, unknown>;
  noscriptHtml?: string;
}

function toIsoDuration(secondsVal: unknown): string | undefined {
  const sec = Number(secondsVal);
  if (!Number.isFinite(sec) || sec <= 0) return undefined;
  const rounded = Math.round(sec);
  const mins = Math.floor(rounded / 60);
  const rem = rounded % 60;
  return mins > 0 ? `PT${mins}M${rem}S` : `PT${rem}S`;
}

function isSafeHttpUrl(url: unknown): url is string {
  return typeof url === 'string' && /^https?:\/\//i.test(url.trim());
}

function buildInjectedHtml(templateHtml: string, opts: StaticSeoPageOptions): string {
  const mime = inferImageMime(opts.imageUrl);
  const headTags = [
    `    <title>${escapeHtmlAttr(opts.title)}</title>`,
    `    <meta name="description" content="${escapeHtmlAttr(opts.description)}" />`,
    opts.robots ? `    <meta name="robots" content="${escapeHtmlAttr(opts.robots)}" />` : '',
    `    <link rel="canonical" href="${escapeHtmlAttr(opts.canonicalUrl)}" />`,
    `    <meta property="og:type" content="${escapeHtmlAttr(opts.ogType)}" />`,
    `    <meta property="og:site_name" content="LOWERVIBE" />`,
    `    <meta property="og:locale" content="en_US" />`,
    `    <meta property="og:title" content="${escapeHtmlAttr(opts.title)}" />`,
    `    <meta property="og:description" content="${escapeHtmlAttr(opts.description)}" />`,
    `    <meta property="og:url" content="${escapeHtmlAttr(opts.canonicalUrl)}" />`,
    `    <meta property="og:image" content="${escapeHtmlAttr(opts.imageUrl)}" />`,
    opts.imageUrl.startsWith('https://')
      ? `    <meta property="og:image:secure_url" content="${escapeHtmlAttr(opts.imageUrl)}" />`
      : '',
    `    <meta property="og:image:type" content="${escapeHtmlAttr(mime)}" />`,
    `    <meta property="og:image:width" content="1200" />`,
    `    <meta property="og:image:height" content="1200" />`,
    `    <meta property="og:image:alt" content="${escapeHtmlAttr(opts.title)}" />`,
    ...(opts.extraMeta || []),
    `    <meta name="twitter:card" content="summary_large_image" />`,
    `    <meta name="twitter:title" content="${escapeHtmlAttr(opts.title)}" />`,
    `    <meta name="twitter:description" content="${escapeHtmlAttr(opts.description)}" />`,
    `    <meta name="twitter:image" content="${escapeHtmlAttr(opts.imageUrl)}" />`,
    `    <meta name="twitter:image:alt" content="${escapeHtmlAttr(opts.title)}" />`,
    `    <script id="lv-structured-data" type="application/ld+json">${escapeJsonLd(
      opts.structuredData
    )}</script>`,
  ]
    .filter(Boolean)
    .join('\n');

  const stripped = stripExistingSeoTags(templateHtml);
  let out = stripped.replace('</head>', `${headTags}\n  </head>`);
  if (opts.noscriptHtml) {
    out = out.replace(
      '</body>',
      `    <noscript>\n${opts.noscriptHtml}\n    </noscript>\n  </body>`
    );
  }
  return out;
}

function writeRouteHtml(relativeRoutePath: string, html: string) {
  const cleanRel = relativeRoutePath.replace(/^\/+|\/+$/g, '');
  if (!cleanRel) return;
  const targetDir = path.join(DIST_DIR, cleanRel);
  fs.mkdirSync(targetDir, { recursive: true });
  fs.writeFileSync(path.join(targetDir, 'index.html'), html, 'utf8');
}

function writeShareMetaJson(relativeJsonPath: string, payload: Record<string, unknown>) {
  const cleanRel = relativeJsonPath.replace(/^\/+/, '');
  const fullPath = path.join(DIST_DIR, 'share-meta', cleanRel);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, JSON.stringify(payload), 'utf8');
}

const EXCLUDED_DEMO_KEYS = new Set([
  'dontoliver',
  'zezekingston',
  'emkay',
  'artistdontoliver',
  'artistzezekingston',
  'artistemkay',
]);

function isExcludedDemo(item: Record<string, any>): boolean {
  return [item.name, item.slug, item.id, item.artistName].some((v) => {
    if (typeof v !== 'string') return false;
    return EXCLUDED_DEMO_KEYS.has(v.toLowerCase().replace(/[^a-z0-9]/g, ''));
  });
}

async function main() {
  if (!fs.existsSync(DIST_INDEX)) {
    console.warn('[generateShareCards] dist/index.html not found; skipping.');
    return;
  }

  const templateHtml = fs.readFileSync(DIST_INDEX, 'utf8');
  const cfg = readFirebaseConfig();

  const [rawTracks, rawArtists, rawAlbums, founderDoc] = await Promise.all([
    listFirestoreCollection(cfg, 'tracks', 600),
    listFirestoreCollection(cfg, 'artists', 400),
    listFirestoreCollection(cfg, 'albums', 400),
    getFirestoreDoc(cfg, 'config/founderProfile'),
  ]);

  const artistById = new Map<string, Record<string, any>>();
  const validArtists: Array<Record<string, any>> = [];
  for (const artist of rawArtists) {
    if (!artist?.id || isExcludedDemo(artist)) continue;
    artistById.set(artist.id, artist);
    validArtists.push(artist);
  }

  const validTracks = rawTracks
    .filter((t) => {
      if (!t?.id || isExcludedDemo(t)) return false;
      if (t.isDraft) return false;
      if (t.isDeranked) return false;
      const status = typeof t.moderationStatus === 'string' ? t.moderationStatus : '';
      return !status || status === 'approved' || status === 'published';
    })
    .sort((a, b) => Number(b.plays || 0) - Number(a.plays || 0));

  const validAlbums = rawAlbums.filter(
    (a) => Boolean(a?.id) && !a.isDraft && !isExcludedDemo(a)
  );

  let trackCardsGenerated = 0;
  let artistCardsGenerated = 0;
  let albumCardsGenerated = 0;

  const trackImageById = new Map<string, string>();
  const artistImageById = new Map<string, string>();
  const albumImageById = new Map<string, string>();
  const albumById = new Map(validAlbums.map((a) => [String(a.id), a]));

  // 1. Track Share Cards (/s/:id, /tracks/:id, /song/:id + /share-meta/track/:id.json)
  for (const track of validTracks) {
    const safeId = sanitizePathSegment(String(track.id));
    if (!safeId) continue;
    const artist = artistById.get(String(track.artistId || ''));
    const album = track.albumId ? albumById.get(String(track.albumId)) : undefined;
    const safeTitle = String(track.title || 'Track').trim();
    const safeArtist = String(track.artistName || artist?.name || 'Independent Artist').trim();
    const rawShareTitle = `${safeTitle} by ${safeArtist} – LOWERVIBE`;
    const shareTitle =
      rawShareTitle.length <= 60
        ? rawShareTitle
        : `${safeTitle.slice(0, 24).trim()} by ${safeArtist.slice(0, 18).trim()} – LOWERVIBE`;
    const genreLabel = String(track.genre || 'Independent Music').trim();
    const regionLabel = String(track.region || 'Global').trim();
    const rawDesc =
      typeof track.story === 'string' && track.story.trim()
        ? track.story.trim()
        : `Stream "${safeTitle}" by ${safeArtist} (${genreLabel}, ${regionLabel}) free on LOWERVIBE.`;
    const description = truncateSeoText(rawDesc, 160);
    const imageUrl = await resolveStaticShareImage(
      cfg,
      [track.coverArt, album?.coverArt, artist?.avatar, track.artistAvatar, artist?.banner],
      `track-${safeId}`
    );
    trackImageById.set(String(track.id), imageUrl);
    const canonicalUrl = `${PRODUCTION_ORIGIN}/tracks/${encodeURIComponent(safeId)}`;
    const shortUrl = `${PRODUCTION_ORIGIN}/s/${encodeURIComponent(safeId)}`;
    const artistHandle = String(artist?.slug || track.artistId || '').trim();
    const artistUrl = artistHandle ? `${PRODUCTION_ORIGIN}/artists/${encodeURIComponent(artistHandle)}` : undefined;
    const albumUrl = album?.id ? `${PRODUCTION_ORIGIN}/albums/${encodeURIComponent(String(album.id))}` : undefined;
    const isoDuration = toIsoDuration(track.durationSeconds);

    const relatedTracks = validTracks
      .filter((t) => t.id !== track.id && (t.artistId === track.artistId || t.genre === track.genre))
      .slice(0, 6);

    const musicRecordingNode: Record<string, unknown> = {
      '@type': 'MusicRecording',
      '@id': `${canonicalUrl}#recording`,
      name: safeTitle,
      url: canonicalUrl,
      image: imageUrl,
      description,
      genre: genreLabel,
      ...(isoDuration ? { duration: isoDuration } : {}),
      ...(track.releaseDate ? { datePublished: String(track.releaseDate) } : {}),
      byArtist: {
        '@type': 'MusicGroup',
        name: safeArtist,
        ...(artistUrl ? { url: artistUrl } : {}),
      },
      ...(album && albumUrl
        ? {
            inAlbum: {
              '@type': 'MusicAlbum',
              name: String(album.title || 'Album'),
              url: albumUrl,
            },
          }
        : {}),
      ...(isSafeHttpUrl(track.audioUrl)
        ? {
            audio: {
              '@type': 'AudioObject',
              contentUrl: track.audioUrl.trim(),
              name: `${safeTitle} — ${safeArtist}`,
              ...(isoDuration ? { duration: isoDuration } : {}),
            },
          }
        : {}),
      potentialAction: {
        '@type': 'ListenAction',
        target: [
          {
            '@type': 'EntryPoint',
            urlTemplate: canonicalUrl,
            actionPlatform: [
              'http://schema.org/DesktopWebPlatform',
              'http://schema.org/MobileWebPlatform',
              'http://schema.org/AndroidPlatform',
            ],
          },
        ],
        expectsAcceptanceOf: {
          '@type': 'Offer',
          category: 'free',
          price: '0',
          priceCurrency: 'USD',
        },
      },
    };

    const breadcrumbItems: Array<Record<string, unknown>> = [
      { '@type': 'ListItem', position: 1, name: 'LOWERVIBE', item: `${PRODUCTION_ORIGIN}/` },
      { '@type': 'ListItem', position: 2, name: 'Top Charts', item: `${PRODUCTION_ORIGIN}/charts` },
    ];
    if (artistUrl) {
      breadcrumbItems.push({ '@type': 'ListItem', position: 3, name: safeArtist, item: artistUrl });
    }
    breadcrumbItems.push({
      '@type': 'ListItem',
      position: breadcrumbItems.length + 1,
      name: safeTitle,
      item: canonicalUrl,
    });

    const noscriptHtml = [
      `      <main>`,
      `        <h1>${escapeHtmlAttr(safeTitle)} — ${escapeHtmlAttr(safeArtist)}</h1>`,
      `        <p>${escapeHtmlAttr(description)}</p>`,
      `        <img src="${escapeHtmlAttr(imageUrl)}" alt="${escapeHtmlAttr(safeTitle)}" />`,
      artistUrl ? `        <p>Artist: <a href="${escapeHtmlAttr(artistUrl)}">${escapeHtmlAttr(safeArtist)}</a></p>` : '',
      album && albumUrl ? `        <p>Album: <a href="${escapeHtmlAttr(albumUrl)}">${escapeHtmlAttr(String(album.title || 'Album'))}</a></p>` : '',
      relatedTracks.length > 0
        ? `        <nav aria-label="Related songs"><ul>${relatedTracks
            .map(
              (rt) =>
                `<li><a href="${escapeHtmlAttr(`${PRODUCTION_ORIGIN}/tracks/${encodeURIComponent(String(rt.id))}`)}">${escapeHtmlAttr(String(rt.title || 'Track'))} by ${escapeHtmlAttr(String(rt.artistName || 'Artist'))}</a></li>`
            )
            .join('')}</ul></nav>`
        : '',
      `      </main>`,
    ]
      .filter(Boolean)
      .join('\n');

    const html = buildInjectedHtml(templateHtml, {
      title: shareTitle,
      description,
      canonicalUrl,
      imageUrl,
      ogType: 'music.song',
      robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
      extraMeta: [
        artistUrl ? `    <meta property="music:musician" content="${escapeHtmlAttr(artistUrl)}" />` : '',
        albumUrl ? `    <meta property="music:album" content="${escapeHtmlAttr(albumUrl)}" />` : '',
        track.releaseDate
          ? `    <meta property="music:release_date" content="${escapeHtmlAttr(String(track.releaseDate))}" />`
          : '',
        Number.isFinite(Number(track.durationSeconds)) && Number(track.durationSeconds) > 0
          ? `    <meta property="music:duration" content="${Math.round(Number(track.durationSeconds))}" />`
          : '',
      ].filter(Boolean),
      structuredData: {
        '@context': 'https://schema.org',
        '@graph': [
          musicRecordingNode,
          { '@type': 'BreadcrumbList', itemListElement: breadcrumbItems },
        ],
      },
      noscriptHtml,
    });

    writeRouteHtml(`s/${safeId}`, html);
    writeRouteHtml(`tracks/${safeId}`, html);
    writeRouteHtml(`song/${safeId}`, html);
    writeShareMetaJson(`track/${safeId}.json`, {
      ok: true,
      found: true,
      staticGenerated: true,
      type: 'track',
      id: safeId,
      isDraft: false,
      title: safeTitle,
      artistName: safeArtist,
      shareTitle,
      description,
      imageUrl,
      coverEndpointUrl: imageUrl,
      shortUrl,
      canonicalUrl,
    });
    trackCardsGenerated++;
  }

  // 2. Artist Share Cards (/a/:slug, /artists/:slug, /artist/:slug + /share-meta/artist/:slug.json)
  for (const artist of validArtists) {
    const safeId = sanitizePathSegment(String(artist.id));
    const safeSlug = sanitizePathSegment(String(artist.slug || artist.id));
    if (!safeId) continue;

    const safeName = String(artist.name || 'Independent Artist').trim();
    const shareTitle = `${safeName} – Listen on LOWERVIBE`;
    const artistTracks = validTracks.filter((t) => t.artistId === artist.id);
    const locationLabel =
      [artist.city, artist.country].filter(Boolean).join(', ') ||
      String(artist.location || 'Global');
    const rawBio =
      typeof artist.bio === 'string' && artist.bio.trim()
        ? artist.bio.trim()
        : `Listen to ${safeName} from ${locationLabel} on LOWERVIBE (${artistTracks.length} track${
            artistTracks.length === 1 ? '' : 's'
          }).`;
    const description = truncateSeoText(rawBio, 160);
    const imageUrl = await resolveStaticShareImage(
      cfg,
      [artist.avatar, artist.banner, artistTracks[0]?.coverArt],
      `artist-${safeId}`
    );
    artistImageById.set(String(artist.id), imageUrl);
    const primaryHandle = safeSlug || safeId;
    const canonicalUrl = `${PRODUCTION_ORIGIN}/artists/${encodeURIComponent(primaryHandle)}`;
    const shortUrl = `${PRODUCTION_ORIGIN}/a/${encodeURIComponent(primaryHandle)}`;
    const artistAlbums = validAlbums.filter((a) => a.artistId === artist.id);

    const html = buildInjectedHtml(templateHtml, {
      title: shareTitle,
      description,
      canonicalUrl,
      imageUrl,
      ogType: 'profile',
      robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
      structuredData: {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'MusicGroup',
            '@id': `${canonicalUrl}#artist`,
            name: safeName,
            url: canonicalUrl,
            image: imageUrl,
            description,
            ...(artistTracks.length > 0
              ? {
                  track: artistTracks.slice(0, 20).map((t) => ({
                    '@type': 'MusicRecording',
                    name: String(t.title || 'Track'),
                    url: `${PRODUCTION_ORIGIN}/tracks/${encodeURIComponent(String(t.id))}`,
                    ...(toIsoDuration(t.durationSeconds) ? { duration: toIsoDuration(t.durationSeconds) } : {}),
                  })),
                }
              : {}),
            ...(artistAlbums.length > 0
              ? {
                  album: artistAlbums.slice(0, 12).map((a) => ({
                    '@type': 'MusicAlbum',
                    name: String(a.title || 'Album'),
                    url: `${PRODUCTION_ORIGIN}/albums/${encodeURIComponent(String(a.id))}`,
                  })),
                }
              : {}),
          },
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'LOWERVIBE', item: `${PRODUCTION_ORIGIN}/` },
              { '@type': 'ListItem', position: 2, name: 'Artists', item: `${PRODUCTION_ORIGIN}/artists` },
              { '@type': 'ListItem', position: 3, name: safeName, item: canonicalUrl },
            ],
          },
        ],
      },
      noscriptHtml: [
        `      <main>`,
        `        <h1>${escapeHtmlAttr(safeName)} — LOWERVIBE</h1>`,
        `        <p>${escapeHtmlAttr(description)}</p>`,
        artistAlbums.length > 0
          ? `        <section><h2>Albums</h2><ul>${artistAlbums
              .map((a) => `<li><a href="${escapeHtmlAttr(`${PRODUCTION_ORIGIN}/albums/${encodeURIComponent(String(a.id))}`)}">${escapeHtmlAttr(String(a.title || 'Album'))}</a></li>`)
              .join('')}</ul></section>`
          : '',
        artistTracks.length > 0
          ? `        <section><h2>Songs</h2><ul>${artistTracks
              .slice(0, 30)
              .map((t) => `<li><a href="${escapeHtmlAttr(`${PRODUCTION_ORIGIN}/tracks/${encodeURIComponent(String(t.id))}`)}">${escapeHtmlAttr(String(t.title || 'Track'))}</a></li>`)
              .join('')}</ul></section>`
          : '',
        `      </main>`,
      ]
        .filter(Boolean)
        .join('\n'),
    });

    const routeKeys = Array.from(new Set([primaryHandle, safeId].filter(Boolean)));
    for (const key of routeKeys) {
      writeRouteHtml(`a/${key}`, html);
      writeRouteHtml(`artists/${key}`, html);
      writeRouteHtml(`artist/${key}`, html);
      writeShareMetaJson(`artist/${key}.json`, {
        ok: true,
        found: true,
        staticGenerated: true,
        type: 'artist',
        id: safeId,
        isDraft: false,
        title: safeName,
        artistName: safeName,
        shareTitle,
        description,
        imageUrl,
        coverEndpointUrl: imageUrl,
        shortUrl,
        canonicalUrl,
      });
    }
    artistCardsGenerated++;
  }

  // 2b. Album & EP Share Cards (/albums/:id, /album/:id + /share-meta/album/:id.json)
  const validTrackMap = new Map(validTracks.map((t) => [String(t.id), t]));
  for (const album of validAlbums) {
    const safeId = sanitizePathSegment(String(album.id));
    if (!safeId) continue;

    const artist = artistById.get(String(album.artistId || ''));
    const safeTitle = String(album.title || 'Album').trim();
    const safeArtist = String(album.artistName || artist?.name || 'Independent Artist').trim();
    const typeLabel =
      album.albumType === 'ep'
        ? 'EP'
        : album.albumType === 'mixtape'
        ? 'Mixtape'
        : album.albumType === 'single_collection'
        ? 'Compilation'
        : 'Album';
    const shareTitle = `${safeTitle} (${typeLabel}) by ${safeArtist} – LOWERVIBE`;

    const orderedTracks: Array<Record<string, any>> = [];
    const seen = new Set<string>();
    const ids = Array.isArray(album.trackIds) ? album.trackIds : [];
    for (const tid of ids) {
      const matched = validTrackMap.get(String(tid));
      if (matched && !seen.has(String(matched.id))) {
        seen.add(String(matched.id));
        orderedTracks.push(matched);
      }
    }
    for (const tr of validTracks) {
      if (tr.albumId === album.id && !seen.has(String(tr.id))) {
        seen.add(String(tr.id));
        orderedTracks.push(tr);
      }
    }

    const genreLabel = String(album.genre || 'Independent Music').trim();
    const rawDesc =
      typeof album.description === 'string' && album.description.trim()
        ? `${album.description.trim()} Stream "${safeTitle}" by ${safeArtist} (${orderedTracks.length} tracks) on LOWERVIBE.`
        : `Stream the ${typeLabel.toLowerCase()} "${safeTitle}" by ${safeArtist} (${orderedTracks.length} tracks, ${genreLabel}) free on LOWERVIBE.`;
    const description = truncateSeoText(rawDesc, 160);
    const imageUrl = await resolveStaticShareImage(
      cfg,
      [album.coverArt, orderedTracks[0]?.coverArt, artist?.avatar, artist?.banner],
      `album-${safeId}`
    );
    albumImageById.set(String(album.id), imageUrl);
    const canonicalUrl = `${PRODUCTION_ORIGIN}/albums/${encodeURIComponent(safeId)}`;
    const shortUrl = `${PRODUCTION_ORIGIN}/album/${encodeURIComponent(safeId)}`;
    const artistHandle = String(artist?.slug || album.artistId || '').trim();
    const artistUrl = artistHandle ? `${PRODUCTION_ORIGIN}/artists/${encodeURIComponent(artistHandle)}` : undefined;

    const albumBreadcrumbs: Array<Record<string, unknown>> = [
      { '@type': 'ListItem', position: 1, name: 'LOWERVIBE', item: `${PRODUCTION_ORIGIN}/` },
      { '@type': 'ListItem', position: 2, name: 'Albums', item: `${PRODUCTION_ORIGIN}/albums` },
    ];
    if (artistUrl) {
      albumBreadcrumbs.push({ '@type': 'ListItem', position: 3, name: safeArtist, item: artistUrl });
    }
    albumBreadcrumbs.push({
      '@type': 'ListItem',
      position: albumBreadcrumbs.length + 1,
      name: safeTitle,
      item: canonicalUrl,
    });

    const html = buildInjectedHtml(templateHtml, {
      title: shareTitle,
      description,
      canonicalUrl,
      imageUrl,
      ogType: 'music.album',
      robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
      extraMeta: [
        artistUrl ? `    <meta property="music:musician" content="${escapeHtmlAttr(artistUrl)}" />` : '',
        album.releaseDate
          ? `    <meta property="music:release_date" content="${escapeHtmlAttr(String(album.releaseDate))}" />`
          : '',
      ].filter(Boolean),
      structuredData: {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'MusicAlbum',
            '@id': `${canonicalUrl}#album`,
            name: safeTitle,
            url: canonicalUrl,
            image: imageUrl,
            description,
            genre: genreLabel,
            numTracks: orderedTracks.length || ids.length,
            ...(album.releaseDate ? { datePublished: String(album.releaseDate) } : {}),
            byArtist: {
              '@type': 'MusicGroup',
              name: safeArtist,
              ...(artistUrl ? { url: artistUrl } : {}),
            },
            track: orderedTracks.slice(0, 30).map((tr, idx) => ({
              '@type': 'MusicRecording',
              position: idx + 1,
              name: String(tr.title || `Track ${idx + 1}`),
              url: `${PRODUCTION_ORIGIN}/tracks/${encodeURIComponent(String(tr.id))}`,
              ...(toIsoDuration(tr.durationSeconds) ? { duration: toIsoDuration(tr.durationSeconds) } : {}),
            })),
            potentialAction: {
              '@type': 'ListenAction',
              target: canonicalUrl,
            },
          },
          { '@type': 'BreadcrumbList', itemListElement: albumBreadcrumbs },
        ],
      },
      noscriptHtml: [
        `      <main>`,
        `        <h1>${escapeHtmlAttr(safeTitle)} (${escapeHtmlAttr(typeLabel)}) — ${escapeHtmlAttr(safeArtist)}</h1>`,
        `        <p>${escapeHtmlAttr(description)}</p>`,
        `        <img src="${escapeHtmlAttr(imageUrl)}" alt="${escapeHtmlAttr(safeTitle)}" />`,
        orderedTracks.length > 0
          ? `        <ol>${orderedTracks
              .map(
                (tr) =>
                  `<li><a href="${escapeHtmlAttr(`${PRODUCTION_ORIGIN}/tracks/${encodeURIComponent(String(tr.id))}`)}">${escapeHtmlAttr(String(tr.title || 'Track'))}</a></li>`
              )
              .join('')}</ol>`
          : '',
        `      </main>`,
      ]
        .filter(Boolean)
        .join('\n'),
    });

    writeRouteHtml(`albums/${safeId}`, html);
    writeRouteHtml(`album/${safeId}`, html);
    writeShareMetaJson(`album/${safeId}.json`, {
      ok: true,
      found: true,
      staticGenerated: true,
      type: 'album',
      id: safeId,
      isDraft: false,
      title: safeTitle,
      artistName: safeArtist,
      shareTitle,
      description,
      imageUrl,
      coverEndpointUrl: imageUrl,
      shortUrl,
      canonicalUrl,
    });
    albumCardsGenerated++;
  }

  // 3. Charts & Promo Card (/charts, /trending, /promo + /share-meta/charts.json)
  const topTrack = validTracks[0] || null;
  const topArtist = topTrack ? artistById.get(String(topTrack.artistId || '')) : undefined;
  const chartsRawTitle = topTrack
    ? `Top Charts (#1: ${topTrack.title} by ${topTrack.artistName || topArtist?.name || 'Artist'}) – LOWERVIBE`
    : 'Most Played & Trending Charts – LOWERVIBE';
  const chartsTitle =
    chartsRawTitle.length <= 60 ? chartsRawTitle : 'Most Played & Trending Charts – LOWERVIBE';
  const chartsDesc = topTrack
    ? truncateSeoText(
        `Explore ${validTracks.length} independent songs worldwide on LOWERVIBE Charts. #1 right now: "${topTrack.title}" by ${
          topTrack.artistName || topArtist?.name || 'Independent Artist'
        }. Stream free.`,
        160
      )
    : 'Explore the most played songs and fastest-trending independent tracks worldwide on LOWERVIBE Media House.';
  const chartsImg = topTrack
    ? await resolveStaticShareImage(
        cfg,
        [topTrack.coverArt, topArtist?.avatar, topTrack.artistAvatar],
        'charts-cover'
      )
    : `${PRODUCTION_ORIGIN}/icons/pwa-512x512.png`;

  const chartsHtml = buildInjectedHtml(templateHtml, {
    title: chartsTitle,
    description: chartsDesc,
    canonicalUrl: `${PRODUCTION_ORIGIN}/charts`,
    imageUrl: chartsImg,
    ogType: 'website',
    robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
    structuredData: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'CollectionPage',
          name: chartsTitle,
          url: `${PRODUCTION_ORIGIN}/charts`,
          description: chartsDesc,
          image: chartsImg,
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'LOWERVIBE', item: `${PRODUCTION_ORIGIN}/` },
            { '@type': 'ListItem', position: 2, name: 'Top Charts', item: `${PRODUCTION_ORIGIN}/charts` },
          ],
        },
      ],
    },
  });
  writeRouteHtml('charts', chartsHtml);
  writeRouteHtml('trending', chartsHtml);
  writeRouteHtml('promo', chartsHtml);
  writeShareMetaJson('charts.json', {
    ok: true,
    found: true,
    staticGenerated: true,
    type: 'charts',
    id: topTrack?.id || 'charts',
    title: topTrack?.title || 'LOWERVIBE Top Charts',
    artistName: topTrack?.artistName || topArtist?.name || 'LOWERVIBE',
    shareTitle: chartsTitle,
    description: chartsDesc,
    imageUrl: chartsImg,
    coverEndpointUrl: chartsImg,
    shortUrl: `${PRODUCTION_ORIGIN}/charts`,
    canonicalUrl: `${PRODUCTION_ORIGIN}/charts`,
  });

  // 4. Founder / Owner / Developer Personal Page (/brownjnr, /founder, /developer) & Company About (/about)
  const founderPhotoUrl = founderDoc?.photoUrl
    ? await resolveStaticShareImage(cfg, [founderDoc.photoUrl], 'founder-brownjnr')
    : `${PRODUCTION_ORIGIN}/icons/pwa-512x512.png`;
  const logoUrl = `${PRODUCTION_ORIGIN}/icons/pwa-512x512.png`;
  const founderSocials = Object.values(
    (founderDoc?.socials && typeof founderDoc.socials === 'object' ? founderDoc.socials : {}) as Record<
      string,
      unknown
    >
  )
    .map((v) => (typeof v === 'string' ? v.trim() : ''))
    .filter((v) => v.startsWith('https://') || v.startsWith('http://'));
  const founderSameAs = Array.from(new Set(founderSocials));
  const personId = `${PRODUCTION_ORIGIN}/brownjnr#person`;
  const companyId = `${PRODUCTION_ORIGIN}/about#organization`;

  const founderBannerUrl = founderDoc?.bannerUrl
    ? await resolveStaticShareImage(cfg, [founderDoc.bannerUrl], 'founder-banner')
    : founderPhotoUrl;

  const founderPersonNode: Record<string, unknown> = {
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
    url: `${PRODUCTION_ORIGIN}/brownjnr`,
    image: founderPhotoUrl,
    description:
      typeof founderDoc?.bio === 'string' && founderDoc.bio.trim()
        ? founderDoc.bio.trim()
        : 'John Innocent George (brownjnr) is an 18-year-old Malawian software developer born in Nsanje Boma, TA Ngabu and Founder of LOWERVIBE Media House.',
    worksFor: { '@id': companyId },
    knowsAbout: Array.from(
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
    ).slice(0, 18),
    ...(founderSameAs.length > 0 ? { sameAs: founderSameAs } : {}),
  };

  const companyOrgNode: Record<string, unknown> = {
    '@type': 'Organization',
    '@id': companyId,
    name: 'LOWERVIBE Media House',
    alternateName: ['LOWERVIBE', 'LOWERVIBE Music'],
    url: `${PRODUCTION_ORIGIN}/`,
    description:
      'LOWERVIBE Media House is a global independent music streaming platform and digital engineering house founded by John Innocent George (brownjnr) in Nsanje Boma, TA Ngabu, Malawi.',
    logo: { '@type': 'ImageObject', url: logoUrl, width: 512, height: 512 },
    image: founderBannerUrl || logoUrl,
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
    ...(founderSameAs.length > 0 ? { sameAs: founderSameAs } : {}),
  };

  const founderTitle = 'John Innocent George (brownjnr) — Founder of LOWERVIBE';
  const founderDesc =
    '18-year-old founder & developer of LOWERVIBE Media House from Nsanje Boma, TA Ngabu, Malawi. Chekerere CDSS alumnus — book software & music projects.';
  const founderHtml = buildInjectedHtml(templateHtml, {
    title: founderTitle,
    description: founderDesc,
    canonicalUrl: `${PRODUCTION_ORIGIN}/brownjnr`,
    imageUrl: founderPhotoUrl,
    ogType: 'profile',
    robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
    extraMeta: [
      `    <meta name="author" content="John Innocent George (brownjnr)" />`,
      `    <meta name="keywords" content="John Innocent George, brownjnr, John George Malawi, LOWERVIBE founder, LOWERVIBE Media House, Nsanje Boma, TA Ngabu, Chekerere Community Day Secondary School, Malawi software developer, book brownjnr" />`,
      `    <meta property="profile:first_name" content="John" />`,
      `    <meta property="profile:last_name" content="George" />`,
      `    <meta property="profile:username" content="brownjnr" />`,
    ],
    structuredData: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'ProfilePage',
          '@id': `${PRODUCTION_ORIGIN}/brownjnr#profile`,
          url: `${PRODUCTION_ORIGIN}/brownjnr`,
          name: founderTitle,
          headline: 'John Innocent George (brownjnr) — Founder & Lead Developer',
          description: founderDesc,
          primaryImageOfPage: { '@type': 'ImageObject', url: founderBannerUrl || founderPhotoUrl },
          mainEntity: { '@id': personId },
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'LOWERVIBE', item: `${PRODUCTION_ORIGIN}/` },
            {
              '@type': 'ListItem',
              position: 2,
              name: 'John Innocent George (brownjnr)',
              item: `${PRODUCTION_ORIGIN}/brownjnr`,
            },
          ],
        },
        founderPersonNode,
        companyOrgNode,
      ],
    },
  });
  writeRouteHtml('brownjnr', founderHtml);
  writeRouteHtml('founder', founderHtml);
  writeRouteHtml('developer', founderHtml);

  const aboutTitle = 'About LOWERVIBE Media House — Global Independent Music';
  const aboutDesc =
    'Learn about LOWERVIBE Media House headquartered in Nsanje Boma, TA Ngabu, Malawi, founded by John Innocent George (brownjnr) for independent musicians and listeners worldwide.';
  const aboutHtml = buildInjectedHtml(templateHtml, {
    title: aboutTitle,
    description: aboutDesc,
    canonicalUrl: `${PRODUCTION_ORIGIN}/about`,
    imageUrl: logoUrl,
    ogType: 'website',
    robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
    extraMeta: [
      `    <meta name="author" content="John Innocent George (brownjnr) — LOWERVIBE Media House" />`,
      `    <meta name="keywords" content="LOWERVIBE Media House, About LOWERVIBE, John Innocent George, brownjnr, global independent music platform, Nsanje Boma, TA Ngabu, Chekerere Community Day Secondary School" />`,
    ],
    structuredData: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'AboutPage',
          '@id': `${PRODUCTION_ORIGIN}/about#webpage`,
          url: `${PRODUCTION_ORIGIN}/about`,
          name: aboutTitle,
          headline: 'About LOWERVIBE Media House',
          description: aboutDesc,
          about: { '@id': companyId },
          mainEntity: { '@id': companyId },
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'LOWERVIBE', item: `${PRODUCTION_ORIGIN}/` },
            {
              '@type': 'ListItem',
              position: 2,
              name: 'About LOWERVIBE Media House',
              item: `${PRODUCTION_ORIGIN}/about`,
            },
          ],
        },
        companyOrgNode,
        founderPersonNode,
      ],
    },
  });
  writeRouteHtml('about', aboutHtml);

  const downloadTitle = 'Download LOWERVIBE V.2 APK — Offline Global Music App';
  const downloadDesc =
    'Download the official LOWERVIBE V.2 Android APK for free. Stream independent music worldwide offline with synced lyrics and lock-screen controls.';
  const downloadHtml = buildInjectedHtml(templateHtml, {
    title: downloadTitle,
    description: downloadDesc,
    canonicalUrl: `${PRODUCTION_ORIGIN}/download`,
    imageUrl: logoUrl,
    ogType: 'website',
    robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
    extraMeta: [
      `    <meta name="keywords" content="Download LOWERVIBE APK, LOWERVIBE V.2 Android, global music app, independent music APK, offline music player, free music streaming worldwide" />`,
      `    <meta property="og:site_name" content="LOWERVIBE" />`,
      `    <meta name="application-name" content="LOWERVIBE V.2" />`,
      `    <meta name="mobile-web-app-capable" content="yes" />`,
    ],
    structuredData: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'SoftwareApplication',
          '@id': `${PRODUCTION_ORIGIN}/download#software`,
          name: 'LOWERVIBE V.2',
          alternateName: 'LOWERVIBE Android App',
          operatingSystem: 'Android 7.0+',
          applicationCategory: 'MusicApplication',
          applicationSubCategory: 'Music Streaming & Offline Audio Player',
          url: `${PRODUCTION_ORIGIN}/download`,
          downloadUrl: `${PRODUCTION_ORIGIN}/download`,
          installUrl: `${PRODUCTION_ORIGIN}/download`,
          softwareVersion: '2.4.4',
          fileFormat: 'application/vnd.android.package-archive',
          description: downloadDesc,
          image: logoUrl,
          screenshot: logoUrl,
          publisher: {
            '@type': 'Organization',
            name: 'LOWERVIBE Media House',
            url: `${PRODUCTION_ORIGIN}/`,
            email: 'lowervibe@gmail.com',
          },
          featureList: [
            'Offline music playback for saved songs and device audio library',
            'Synchronized lock-screen lyrics and notification player controls',
            'Repeat, Play/Pause, and Next controls right on your lock screen',
            'Seamless Google Sign-In across web and Android app',
            'Fast background alerts for new releases and artist updates',
          ],
          offers: {
            '@type': 'Offer',
            price: '0',
            priceCurrency: 'USD',
            availability: 'https://schema.org/InStock',
          },
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            {
              '@type': 'ListItem',
              position: 1,
              name: 'LOWERVIBE',
              item: `${PRODUCTION_ORIGIN}/`,
            },
            {
              '@type': 'ListItem',
              position: 2,
              name: 'Download Android APK',
              item: `${PRODUCTION_ORIGIN}/download`,
            },
          ],
        },
        {
          '@type': 'FAQPage',
          mainEntity: [
            {
              '@type': 'Question',
              name: 'Is the LOWERVIBE V.2 Android APK free and official?',
              acceptedAnswer: {
                '@type': 'Answer',
                text: 'Yes. LOWERVIBE V.2 is free to download directly from lowervibemusic.web.app and published by LOWERVIBE Media House in Nsanje, Malawi.',
              },
            },
            {
              '@type': 'Question',
              name: 'Can I play music offline with the LOWERVIBE Android app?',
              acceptedAnswer: {
                '@type': 'Answer',
                text: 'Yes. You can save songs for offline listening and scan audio files already stored on your device inside the dedicated Offline Playing panel.',
              },
            },
            {
              '@type': 'Question',
              name: 'What should I do if Android shows a package conflict when updating?',
              acceptedAnswer: {
                '@type': 'Answer',
                text: 'Uninstall your older test LOWERVIBE app once before installing LOWERVIBE-v2.apk. Your cloud account, likes, and playlists remain safe.',
              },
            },
          ],
        },
      ],
    },
  });
  writeRouteHtml('download', downloadHtml);
  writeRouteHtml('get-app', downloadHtml);
  writeRouteHtml('app', downloadHtml);

  const shareMetaDir = path.join(DIST_DIR, 'share-meta');
  fs.mkdirSync(shareMetaDir, { recursive: true });
  fs.writeFileSync(
    path.join(shareMetaDir, 'download.json'),
    JSON.stringify(
      {
        ok: true,
        found: true,
        title: 'LOWERVIBE V.2 Android APK',
        artistName: 'LOWERVIBE Media House',
        shareTitle: downloadTitle,
        description: downloadDesc,
        imageUrl: logoUrl,
        shortUrl: `${PRODUCTION_ORIGIN}/download`,
        canonicalUrl: `${PRODUCTION_ORIGIN}/download`,
      },
      null,
      2
    ),
    'utf8'
  );

  // 4b. Static hub pages (/albums, /artists, /discover) and enriched dist/index.html for Google sitelinks & music discovery
  const albumsHubHtml = buildInjectedHtml(templateHtml, {
    title: 'Albums & EPs – Stream Full Projects on LOWERVIBE',
    description: `Browse ${validAlbums.length} independent albums, EPs, and mixtapes on LOWERVIBE. Stream full tracklists free and save music offline.`,
    canonicalUrl: `${PRODUCTION_ORIGIN}/albums`,
    imageUrl: logoUrl,
    ogType: 'website',
    robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
    structuredData: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'CollectionPage',
          name: 'LOWERVIBE Albums & EPs',
          url: `${PRODUCTION_ORIGIN}/albums`,
          mainEntity: {
            '@type': 'ItemList',
            itemListElement: validAlbums.slice(0, 50).map((a, idx) => ({
              '@type': 'ListItem',
              position: idx + 1,
              url: `${PRODUCTION_ORIGIN}/albums/${encodeURIComponent(String(a.id))}`,
              name: `${String(a.title || 'Album')} by ${String(a.artistName || 'Artist')}`,
            })),
          },
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'LOWERVIBE', item: `${PRODUCTION_ORIGIN}/` },
            { '@type': 'ListItem', position: 2, name: 'Albums', item: `${PRODUCTION_ORIGIN}/albums` },
          ],
        },
      ],
    },
    noscriptHtml: `      <main><h1>Albums &amp; EPs on LOWERVIBE</h1><ul>${validAlbums
      .map(
        (a) =>
          `<li><a href="${escapeHtmlAttr(`${PRODUCTION_ORIGIN}/albums/${encodeURIComponent(String(a.id))}`)}">${escapeHtmlAttr(String(a.title || 'Album'))} — ${escapeHtmlAttr(String(a.artistName || 'Independent Artist'))}</a></li>`
      )
      .join('')}</ul></main>`,
  });
  writeRouteHtml('albums', albumsHubHtml);

  const artistsHubHtml = buildInjectedHtml(templateHtml, {
    title: 'Independent Artists – Listen on LOWERVIBE',
    description: `Discover ${validArtists.length} independent artists on LOWERVIBE. Stream singles, EPs, and albums free with synced lyrics.`,
    canonicalUrl: `${PRODUCTION_ORIGIN}/artists`,
    imageUrl: logoUrl,
    ogType: 'website',
    robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
    structuredData: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'CollectionPage',
          name: 'LOWERVIBE Independent Artists',
          url: `${PRODUCTION_ORIGIN}/artists`,
          mainEntity: {
            '@type': 'ItemList',
            itemListElement: validArtists.slice(0, 60).map((a, idx) => {
              const handle = String(a.slug || a.id);
              return {
                '@type': 'ListItem',
                position: idx + 1,
                url: `${PRODUCTION_ORIGIN}/artists/${encodeURIComponent(handle)}`,
                name: String(a.name || 'Independent Artist'),
              };
            }),
          },
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'LOWERVIBE', item: `${PRODUCTION_ORIGIN}/` },
            { '@type': 'ListItem', position: 2, name: 'Artists', item: `${PRODUCTION_ORIGIN}/artists` },
          ],
        },
      ],
    },
    noscriptHtml: `      <main><h1>Artists on LOWERVIBE</h1><ul>${validArtists
      .slice(0, 120)
      .map(
        (a) =>
          `<li><a href="${escapeHtmlAttr(`${PRODUCTION_ORIGIN}/artists/${encodeURIComponent(String(a.slug || a.id))}`)}">${escapeHtmlAttr(String(a.name || 'Independent Artist'))}</a></li>`
      )
      .join('')}</ul></main>`,
  });
  writeRouteHtml('artists', artistsHubHtml);

  const discoverHtml = buildInjectedHtml(templateHtml, {
    title: 'Discover Music – Songs, Albums & Artists on LOWERVIBE',
    description: `Explore ${validTracks.length} songs, ${validAlbums.length} albums, and ${validArtists.length} independent artists on LOWERVIBE.`,
    canonicalUrl: `${PRODUCTION_ORIGIN}/discover`,
    imageUrl: chartsImg,
    ogType: 'website',
    robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
    structuredData: {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: 'Discover Music on LOWERVIBE',
      url: `${PRODUCTION_ORIGIN}/discover`,
      mainEntity: {
        '@type': 'ItemList',
        itemListElement: validTracks.slice(0, 40).map((t, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          url: `${PRODUCTION_ORIGIN}/tracks/${encodeURIComponent(String(t.id))}`,
          name: `${String(t.title || 'Track')} by ${String(t.artistName || 'Artist')}`,
        })),
      },
    },
    noscriptHtml: `      <main><h1>Discover Music on LOWERVIBE</h1><ul>${validTracks
      .slice(0, 50)
      .map(
        (t) =>
          `<li><a href="${escapeHtmlAttr(`${PRODUCTION_ORIGIN}/tracks/${encodeURIComponent(String(t.id))}`)}">${escapeHtmlAttr(String(t.title || 'Track'))} by ${escapeHtmlAttr(String(t.artistName || 'Artist'))}</a></li>`
      )
      .join('')}</ul></main>`,
  });
  writeRouteHtml('discover', discoverHtml);

  // 4c. Static legal & policy pages (/terms, /privacy, /copyright) with self-referencing canonicals
  const legalPages: Array<{
    route: 'terms' | 'privacy' | 'copyright';
    name: string;
    title: string;
    description: string;
    summary: string;
  }> = [
    {
      route: 'terms',
      name: 'Terms of Service',
      title: 'Terms of Service — LOWERVIBE Music Platform',
      description:
        'Read the LOWERVIBE Terms of Service governing music streaming, artist submissions, accounts, playlists, and platform usage worldwide.',
      summary:
        'Terms governing listener accounts, artist uploads, playlist sharing, and acceptable use across LOWERVIBE web and Android apps.',
    },
    {
      route: 'privacy',
      name: 'Privacy Policy',
      title: 'Privacy Policy — LOWERVIBE Music Platform',
      description:
        'Learn how LOWERVIBE collects, protects, and handles listener profiles, playlists, authentication, and device storage across web and Android.',
      summary:
        'How LOWERVIBE protects your account data, email preferences, listening history, saved playlists, and offline device storage.',
    },
    {
      route: 'copyright',
      name: 'Copyright & DMCA',
      title: 'Copyright & DMCA Policy — LOWERVIBE Music',
      description:
        'Review LOWERVIBE copyright protection, artist ownership rights, and how to submit a takedown notice or rights dispute quickly.',
      summary:
        'Information on independent artist ownership, copyright verification, and submitting DMCA takedown or licensing inquiries.',
    },
  ];
  for (const page of legalPages) {
    const canonical = `${PRODUCTION_ORIGIN}/${page.route}`;
    const pageHtml = buildInjectedHtml(templateHtml, {
      title: page.title,
      description: page.description,
      canonicalUrl: canonical,
      imageUrl: logoUrl,
      ogType: 'website',
      robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
      structuredData: {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'WebPage',
            '@id': `${canonical}#webpage`,
            url: canonical,
            name: page.title,
            description: page.description,
            isPartOf: { '@id': `${PRODUCTION_ORIGIN}/#website` },
          },
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'LOWERVIBE', item: `${PRODUCTION_ORIGIN}/` },
              { '@type': 'ListItem', position: 2, name: page.name, item: canonical },
            ],
          },
        ],
      },
      noscriptHtml: `      <main><h1>${escapeHtmlAttr(page.name)} — LOWERVIBE</h1><p>${escapeHtmlAttr(page.summary)}</p><p><a href="${PRODUCTION_ORIGIN}/">Return to LOWERVIBE</a></p></main>`,
    });
    writeRouteHtml(page.route, pageHtml);
  }

  // Enrich root dist/index.html with site-name WebSite schema + featured music ItemList & crawlable noscript catalog links
  const homeTitle = 'LOWERVIBE — Stream Independent Music Worldwide';
  const homeDesc = `Stream ${validTracks.length} independent songs, ${validAlbums.length} albums, and ${validArtists.length} rising artists free on LOWERVIBE with synced lyrics & offline play.`;
  const homeHtml = buildInjectedHtml(templateHtml, {
    title: homeTitle,
    description: truncateSeoText(homeDesc, 160),
    canonicalUrl: `${PRODUCTION_ORIGIN}/`,
    imageUrl: logoUrl,
    ogType: 'website',
    robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
    structuredData: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebSite',
          '@id': `${PRODUCTION_ORIGIN}/#website`,
          name: 'LOWERVIBE',
          alternateName: ['LOWERVIBE Music', 'Lowervibe', 'lowervibemusic'],
          inLanguage: 'en',
          url: `${PRODUCTION_ORIGIN}/`,
          potentialAction: {
            '@type': 'SearchAction',
            target: `${PRODUCTION_ORIGIN}/search?q={search_term_string}`,
            'query-input': 'required name=search_term_string',
          },
        },
        companyOrgNode,
        founderPersonNode,
        {
          '@type': 'ItemList',
          name: 'Featured Songs & Albums on LOWERVIBE',
          itemListElement: [
            ...validAlbums.slice(0, 10).map((a, idx) => ({
              '@type': 'ListItem',
              position: idx + 1,
              url: `${PRODUCTION_ORIGIN}/albums/${encodeURIComponent(String(a.id))}`,
              name: `${String(a.title || 'Album')} (Album) by ${String(a.artistName || 'Artist')}`,
            })),
            ...validTracks.slice(0, 20).map((t, idx) => ({
              '@type': 'ListItem',
              position: Math.min(10, validAlbums.length) + idx + 1,
              url: `${PRODUCTION_ORIGIN}/tracks/${encodeURIComponent(String(t.id))}`,
              name: `${String(t.title || 'Track')} by ${String(t.artistName || 'Artist')}`,
            })),
          ],
        },
      ],
    },
    noscriptHtml: [
      `      <main>`,
      `        <h1>LOWERVIBE — Global Independent Music</h1>`,
      `        <p>${escapeHtmlAttr(homeDesc)}</p>`,
      `        <nav aria-label="Explore LOWERVIBE">`,
      `          <a href="${PRODUCTION_ORIGIN}/charts">Top Charts</a> | `,
      `          <a href="${PRODUCTION_ORIGIN}/albums">Albums &amp; EPs</a> | `,
      `          <a href="${PRODUCTION_ORIGIN}/artists">Artists</a> | `,
      `          <a href="${PRODUCTION_ORIGIN}/discover">Discover</a> | `,
      `          <a href="${PRODUCTION_ORIGIN}/download">Download Android APK</a>`,
      `        </nav>`,
      validAlbums.length > 0
        ? `        <section><h2>Featured Albums</h2><ul>${validAlbums
            .slice(0, 20)
            .map(
              (a) =>
                `<li><a href="${escapeHtmlAttr(`${PRODUCTION_ORIGIN}/albums/${encodeURIComponent(String(a.id))}`)}">${escapeHtmlAttr(String(a.title || 'Album'))} — ${escapeHtmlAttr(String(a.artistName || 'Artist'))}</a></li>`
            )
            .join('')}</ul></section>`
        : '',
      validTracks.length > 0
        ? `        <section><h2>Trending Songs</h2><ul>${validTracks
            .slice(0, 30)
            .map(
              (t) =>
                `<li><a href="${escapeHtmlAttr(`${PRODUCTION_ORIGIN}/tracks/${encodeURIComponent(String(t.id))}`)}">${escapeHtmlAttr(String(t.title || 'Track'))} by ${escapeHtmlAttr(String(t.artistName || 'Artist'))}</a></li>`
            )
            .join('')}</ul></section>`
        : '',
      `      </main>`,
    ]
      .filter(Boolean)
      .join('\n'),
  });
  fs.writeFileSync(DIST_INDEX, homeHtml, 'utf8');

  // 5. Update sitemap.xml in dist/ with Google Image Sitemap entries (<image:image>) + <lastmod>
  const todayIso = new Date().toISOString().slice(0, 10);
  const urls: Array<{ loc: string; priority: string; changefreq: string; image?: string; imageTitle?: string }> = [
    { loc: `${PRODUCTION_ORIGIN}/`, priority: '1.0', changefreq: 'daily', image: logoUrl, imageTitle: 'LOWERVIBE' },
    { loc: `${PRODUCTION_ORIGIN}/charts`, priority: '0.95', changefreq: 'daily', image: chartsImg, imageTitle: 'LOWERVIBE Top Charts' },
    { loc: `${PRODUCTION_ORIGIN}/albums`, priority: '0.95', changefreq: 'daily', image: logoUrl, imageTitle: 'LOWERVIBE Albums & EPs' },
    { loc: `${PRODUCTION_ORIGIN}/artists`, priority: '0.9', changefreq: 'daily', image: logoUrl, imageTitle: 'LOWERVIBE Artists' },
    { loc: `${PRODUCTION_ORIGIN}/discover`, priority: '0.9', changefreq: 'daily', image: chartsImg, imageTitle: 'Discover Music on LOWERVIBE' },
    { loc: `${PRODUCTION_ORIGIN}/download`, priority: '0.9', changefreq: 'weekly', image: logoUrl, imageTitle: 'Download LOWERVIBE Android APK' },
    { loc: `${PRODUCTION_ORIGIN}/brownjnr`, priority: '0.85', changefreq: 'monthly', image: founderPhotoUrl, imageTitle: 'John Innocent George (brownjnr)' },
    { loc: `${PRODUCTION_ORIGIN}/about`, priority: '0.8', changefreq: 'monthly', image: logoUrl, imageTitle: 'About LOWERVIBE Media House' },
    { loc: `${PRODUCTION_ORIGIN}/terms`, priority: '0.4', changefreq: 'yearly' },
    { loc: `${PRODUCTION_ORIGIN}/privacy`, priority: '0.4', changefreq: 'yearly' },
    { loc: `${PRODUCTION_ORIGIN}/copyright`, priority: '0.4', changefreq: 'yearly' },
  ];
  for (const album of validAlbums) {
    urls.push({
      loc: `${PRODUCTION_ORIGIN}/albums/${encodeURIComponent(String(album.id))}`,
      priority: '0.9',
      changefreq: 'weekly',
      image: albumImageById.get(String(album.id)),
      imageTitle: `${String(album.title || 'Album')} by ${String(album.artistName || 'Artist')}`,
    });
  }
  for (const track of validTracks) {
    urls.push({
      loc: `${PRODUCTION_ORIGIN}/tracks/${encodeURIComponent(String(track.id))}`,
      priority: '0.85',
      changefreq: 'weekly',
      image: trackImageById.get(String(track.id)),
      imageTitle: `${String(track.title || 'Track')} by ${String(track.artistName || 'Artist')}`,
    });
  }
  for (const artist of validArtists) {
    const key = String(artist.slug || artist.id);
    urls.push({
      loc: `${PRODUCTION_ORIGIN}/artists/${encodeURIComponent(key)}`,
      priority: '0.85',
      changefreq: 'weekly',
      image: artistImageById.get(String(artist.id)),
      imageTitle: String(artist.name || 'Independent Artist'),
    });
  }
  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urls
    .map((u) => {
      const imgBlock =
        u.image && isSafeHttpUrl(u.image)
          ? `\n    <image:image>\n      <image:loc>${escapeHtmlAttr(u.image)}</image:loc>\n    </image:image>`
          : '';
      return `  <url>\n    <loc>${escapeHtmlAttr(u.loc)}</loc>\n    <lastmod>${todayIso}</lastmod>${imgBlock}\n  </url>`;
    })
    .join('\n')}\n</urlset>\n`;
  fs.writeFileSync(path.join(DIST_DIR, 'sitemap.xml'), sitemapXml, 'utf8');

  const sitemapIndexXml = `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <sitemap>\n    <loc>${PRODUCTION_ORIGIN}/sitemap.xml</loc>\n    <lastmod>${todayIso}</lastmod>\n  </sitemap>\n</sitemapindex>\n`;
  fs.writeFileSync(path.join(DIST_DIR, 'sitemap-index.xml'), sitemapIndexXml, 'utf8');

  // 5b. Generate enriched llms.txt with live catalog links for AI/agent crawlers
  const llmsLines: string[] = [
    '# LOWERVIBE',
    '',
    '> LOWERVIBE is a global independent music streaming and creator platform connecting listeners worldwide to Afro-Fusion, Amapiano, Hip-Hop, Pop, R&B, and emerging independent artists with synced lyrics and offline listening.',
    '',
    '## Main Pages',
    '',
    `- [LOWERVIBE Home](${PRODUCTION_ORIGIN}/): Stream trending independent music, curated mixes, and new releases.`,
    `- [Top Charts](${PRODUCTION_ORIGIN}/charts): Daily trending songs and top independent releases.`,
    `- [Albums & EPs](${PRODUCTION_ORIGIN}/albums): Browse full-length albums, EPs, and curated projects.`,
    `- [Artists](${PRODUCTION_ORIGIN}/artists): Explore independent musicians and creator profiles.`,
    `- [Discover](${PRODUCTION_ORIGIN}/discover): Browse genres, moods, and rising talent worldwide.`,
    `- [Download Android App](${PRODUCTION_ORIGIN}/download): Install the LOWERVIBE Listener or Creator Android APK.`,
    '',
  ];
  if (validAlbums.length > 0) {
    llmsLines.push('## Featured Albums', '');
    for (const album of validAlbums.slice(0, 12)) {
      const aTitle = String(album.title || 'Album').replace(/[\[\]\r\n]/g, ' ').trim();
      const aArtist = String(album.artistName || 'Independent Artist').replace(/[\[\]\r\n]/g, ' ').trim();
      llmsLines.push(`- [${aTitle} by ${aArtist}](${PRODUCTION_ORIGIN}/albums/${encodeURIComponent(String(album.id))})`);
    }
    llmsLines.push('');
  }
  if (validTracks.length > 0) {
    llmsLines.push('## Trending Tracks', '');
    for (const track of validTracks.slice(0, 25)) {
      const tTitle = String(track.title || 'Track').replace(/[\[\]\r\n]/g, ' ').trim();
      const tArtist = String(track.artistName || 'Independent Artist').replace(/[\[\]\r\n]/g, ' ').trim();
      llmsLines.push(`- [${tTitle} by ${tArtist}](${PRODUCTION_ORIGIN}/tracks/${encodeURIComponent(String(track.id))})`);
    }
    llmsLines.push('');
  }
  if (validArtists.length > 0) {
    llmsLines.push('## Artists', '');
    for (const artist of validArtists.slice(0, 20)) {
      const arName = String(artist.name || 'Artist').replace(/[\[\]\r\n]/g, ' ').trim();
      const key = String(artist.slug || artist.id);
      llmsLines.push(`- [${arName}](${PRODUCTION_ORIGIN}/artists/${encodeURIComponent(key)})`);
    }
    llmsLines.push('');
  }
  llmsLines.push(
    '## About & Discovery',
    '',
    `- [About LOWERVIBE](${PRODUCTION_ORIGIN}/about): Platform mission and LOWERVIBE Media House overview.`,
    `- [Founder — John Innocent George (brownjnr)](${PRODUCTION_ORIGIN}/brownjnr): Creator and founder profile.`,
    `- [XML Sitemap](${PRODUCTION_ORIGIN}/sitemap.xml): Full index of public tracks, albums, artists, and hub pages with artwork metadata.`,
    `- [Robots Policy](${PRODUCTION_ORIGIN}/robots.txt): Crawler access directives.`,
    ''
  );
  fs.writeFileSync(path.join(DIST_DIR, 'llms.txt'), llmsLines.join('\n'), 'utf8');

  // 6. Clean any workspace screenshots accidentally copied from public/assets/aistudio into dist/
  const distAiStudioDir = path.join(DIST_DIR, 'assets', 'aistudio');
  if (fs.existsSync(distAiStudioDir)) {
    for (const entry of fs.readdirSync(distAiStudioDir)) {
      if (/^Screenshot_/i.test(entry)) {
        try {
          fs.unlinkSync(path.join(distAiStudioDir, entry));
        } catch {}
      }
    }
  }

  // 7. Generate Spark-safe chunked JSON manifests for Firebase Hosting (Spark plan forbids raw .apk uploads)
  const apkSourcePath = path.join(ROOT_DIR, 'public', 'downloads', 'lowervibe-v2.apk');
  const creatorApkSourcePath = path.join(ROOT_DIR, 'public', 'downloads', 'lowervibe-creator.apk');
  const distDownloadsDir = path.join(DIST_DIR, 'downloads');
  const copiedDistIdsig = path.join(distDownloadsDir, 'lowervibe-v2.apk.idsig');
  if (fs.existsSync(copiedDistIdsig)) {
    fs.unlinkSync(copiedDistIdsig);
  }
  const copiedCreatorIdsig = path.join(distDownloadsDir, 'lowervibe-creator.apk.idsig');
  if (fs.existsSync(copiedCreatorIdsig)) {
    fs.unlinkSync(copiedCreatorIdsig);
  }
  // Remove redundant duplicate single-file base64 JSON (~2.6 MB) — direct APK + manifest chunks serve the update
  const singleJsonPath = path.join(distDownloadsDir, 'lowervibe-v2.json');
  if (fs.existsSync(singleJsonPath)) {
    fs.unlinkSync(singleJsonPath);
  }
  const readApkManifestMetaFromBuffer = (
    buf: Buffer
  ): { versionName: string | null; versionCode: number | null; packageName: string | null } => {
    let versionName: string | null = null;
    let versionCode: number | null = null;
    let packageName: string | null = null;
    try {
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
    return { versionName, versionCode, packageName };
  };

  const TARGET_RELEASE_VERSION_NAME = '2.4.4';
  const TARGET_RELEASE_VERSION_CODE = 11;

  if (fs.existsSync(apkSourcePath)) {
    const apkBytes = fs.readFileSync(apkSourcePath);
    if (apkBytes.length > 1024) {
      fs.mkdirSync(distDownloadsDir, { recursive: true });
      const chunksDir = path.join(distDownloadsDir, 'chunks');
      fs.rmSync(chunksDir, { recursive: true, force: true });
      fs.mkdirSync(chunksDir, { recursive: true });

      const CHUNK_BYTES = 393_216; // 384 KB raw per chunk (~524 KB JSON) for reliable mobile deploys & downloads
      const chunkUrls: string[] = [];
      let chunkIndex = 0;
      for (let offset = 0; offset < apkBytes.length; offset += CHUNK_BYTES) {
        const slice = apkBytes.subarray(offset, Math.min(offset + CHUNK_BYTES, apkBytes.length));
        const partName = `part-${String(chunkIndex).padStart(3, '0')}.json`;
        fs.writeFileSync(
          path.join(chunksDir, partName),
          JSON.stringify({
            index: chunkIndex,
            base64: slice.toString('base64'),
          }),
          'utf8'
        );
        chunkUrls.push(`/downloads/chunks/${partName}`);
        chunkIndex += 1;
      }

      const realMeta = readApkManifestMetaFromBuffer(apkBytes);
      const actualVersionName = realMeta.versionName || TARGET_RELEASE_VERSION_NAME;
      const actualVersionCode = realMeta.versionCode || TARGET_RELEASE_VERSION_CODE;
      const actualPackageName = realMeta.packageName || 'app.web.lowervibemusic.app';
      const needsRebuild = Boolean(
        realMeta.versionCode && realMeta.versionCode < TARGET_RELEASE_VERSION_CODE
      );

      const sha256 = crypto.createHash('sha256').update(apkBytes).digest('hex');
      fs.writeFileSync(
        path.join(distDownloadsDir, 'lowervibe-v2.manifest.json'),
        JSON.stringify(
          {
            fileName: 'LOWERVIBE-v2.apk',
            filename: 'LOWERVIBE-v2.apk',
            versionName: actualVersionName,
            versionCode: actualVersionCode,
            targetVersionName: TARGET_RELEASE_VERSION_NAME,
            targetVersionCode: TARGET_RELEASE_VERSION_CODE,
            needsRebuild,
            packageName: actualPackageName,
            mimeType: 'application/vnd.android.package-archive',
            sizeBytes: apkBytes.length,
            sha256,
            releaseNotes: needsRebuild
              ? [
                  `The bundled APK binary is still v${actualVersionName} (versionCode ${actualVersionCode}). Rebuild via .github/workflows/build-android-apk.yml or Android Studio to publish v${TARGET_RELEASE_VERSION_NAME} (versionCode ${TARGET_RELEASE_VERSION_CODE}).`,
                ]
              : [
                  'Added 6 designed LOWERVIBE home-screen widgets: Mini Bar (4×1), Studio Player (4×2), Cover Square (2×2), Lyric Pad (4×2), Mini Deck (2×1), and Quick Launch Dock (4×1).',
                  'Every widget pad now shows a full live preview card with custom dark neon-lime sample artwork in the Android widget picker.',
                  'Persistent offline artwork cache keeps song covers visible on the lock screen, notification bar, and widgets even when internet disconnects.',
                  'Fixed real Creator APK & catalog download tracking in Administration plus free plain-text Firebase Auth email template tools.',
                ],
            chunks: chunkUrls,
          },
          null,
          2
        ),
        'utf8'
      );
      console.log(
        `[generateShareCards] APK manifest written with REAL binary version v${actualVersionName} (code ${actualVersionCode}, needsRebuild=${needsRebuild}).`
      );
      if (needsRebuild) {
        console.warn(
          `[generateShareCards] WARNING: public/downloads/lowervibe-v2.apk is still v${actualVersionName} (code ${actualVersionCode}). Rebuild via GitHub Actions or Android Studio to ship v${TARGET_RELEASE_VERSION_NAME} (code ${TARGET_RELEASE_VERSION_CODE}).`
        );
      }
    }
  }

  if (fs.existsSync(creatorApkSourcePath)) {
    const creatorBytes = fs.readFileSync(creatorApkSourcePath);
    if (creatorBytes.length > 1024) {
      fs.mkdirSync(distDownloadsDir, { recursive: true });
      const distCreatorPath = path.join(distDownloadsDir, 'lowervibe-creator.apk');
      if (!fs.existsSync(distCreatorPath)) {
        fs.copyFileSync(creatorApkSourcePath, distCreatorPath);
      }

      const creatorChunksDir = path.join(distDownloadsDir, 'creator-chunks');
      fs.rmSync(creatorChunksDir, { recursive: true, force: true });
      fs.mkdirSync(creatorChunksDir, { recursive: true });

      const CHUNK_BYTES = 393_216;
      const creatorChunkUrls: string[] = [];
      let creatorChunkIndex = 0;
      for (let offset = 0; offset < creatorBytes.length; offset += CHUNK_BYTES) {
        const slice = creatorBytes.subarray(
          offset,
          Math.min(offset + CHUNK_BYTES, creatorBytes.length)
        );
        const partName = `part-${String(creatorChunkIndex).padStart(3, '0')}.json`;
        fs.writeFileSync(
          path.join(creatorChunksDir, partName),
          JSON.stringify({
            index: creatorChunkIndex,
            base64: slice.toString('base64'),
          }),
          'utf8'
        );
        creatorChunkUrls.push(`/downloads/creator-chunks/${partName}`);
        creatorChunkIndex += 1;
      }

      const creatorMeta = readApkManifestMetaFromBuffer(creatorBytes);
      const creatorVersionName = creatorMeta.versionName || `${TARGET_RELEASE_VERSION_NAME}-creator`;
      const creatorVersionCode = creatorMeta.versionCode || TARGET_RELEASE_VERSION_CODE;
      const creatorPackageName = creatorMeta.packageName || 'app.web.lowervibemusic.creator';
      const creatorSha256 = crypto.createHash('sha256').update(creatorBytes).digest('hex');

      fs.writeFileSync(
        path.join(distDownloadsDir, 'lowervibe-creator.manifest.json'),
        JSON.stringify(
          {
            fileName: 'LOWERVIBE-Creator.apk',
            filename: 'LOWERVIBE-Creator.apk',
            versionName: creatorVersionName,
            versionCode: creatorVersionCode,
            packageName: creatorPackageName,
            mimeType: 'application/vnd.android.package-archive',
            sizeBytes: creatorBytes.length,
            sha256: creatorSha256,
            chunks: creatorChunkUrls,
          },
          null,
          2
        ),
        'utf8'
      );

      console.log(
        `[generateShareCards] Creator APK manifest written (v${creatorVersionName}, code ${creatorVersionCode}, ${creatorChunkUrls.length} Spark-safe chunks).`
      );
    }
  } else {
    console.warn(
      '[generateShareCards] Note: public/downloads/lowervibe-creator.apk is missing. Build it via GitHub Actions or Android Studio before deploying if you want Creator APK downloads.'
    );
  }

  console.log(
    `[generateShareCards] Generated ${trackCardsGenerated} track cards, ${artistCardsGenerated} artist cards, ${albumCardsGenerated} album cards, /charts, /about, and /brownjnr in dist/.`
  );
}

main().catch((err) => {
  console.warn('[generateShareCards] Non-fatal error while generating static OG cards:', err);
});
