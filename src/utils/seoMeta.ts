import { Album, Artist, FounderProfile, Track } from '../types';

const DEFAULT_TITLE = 'LOWERVIBE — Global Independent Music';
const DEFAULT_DESCRIPTION =
  'Stream independent music from artists worldwide. Discover rising creators, sync lyrics, save tracks offline, and support musicians directly on LOWERVIBE.';
const DEFAULT_KEYWORDS =
  'LOWERVIBE, LOWERVIBE Media House, global independent music, music streaming platform, independent artists worldwide, Afro-Fusion, Amapiano, Hip-Hop, Pop, R&B, John Innocent George, brownjnr, Nsanje Boma, offline music player, artist studio';
const PRODUCTION_ORIGIN = 'https://lowervibemusic.web.app';

const FOUNDER_KEYWORDS =
  'John Innocent George, brownjnr, John George Malawi, LOWERVIBE founder, LOWERVIBE developer, LOWERVIBE Media House, Nsanje Boma, TA Ngabu, Chekerere Community Day Secondary School, Malawi software developer, book brownjnr';
const ABOUT_KEYWORDS =
  'LOWERVIBE Media House, About LOWERVIBE, John Innocent George, brownjnr, Malawi independent music platform, Nsanje Boma, TA Ngabu, Chekerere Community Day Secondary School, African music streaming';

const NOINDEX_ROUTES = new Set([
  'admin',
  'admin_dashboard',
  'admin_login',
  'admin_access_denied',
  'login',
  'register',
  'forgot_password',
  'auth_action',
  'apk_google_auth',
  'account',
  'thank_you',
  'not_found',
  'server_error',
]);

function getPublicOrigin(): string {
  if (typeof window === 'undefined') return PRODUCTION_ORIGIN;
  const { origin, hostname } = window.location;
  if (hostname === 'lowervibemusic.web.app' || hostname === 'lowervibemusic.firebaseapp.com') {
    return PRODUCTION_ORIGIN;
  }
  return origin || PRODUCTION_ORIGIN;
}

function getNormalizedCanonicalUrl(): string {
  const origin = getPublicOrigin();
  if (typeof window === 'undefined') return `${origin}/`;
  const rawPath = window.location.pathname.replace(/\/+$/, '') || '/';

  const shortTrack = rawPath.match(/^\/(?:s|song)\/([^/]+)$/);
  if (shortTrack) {
    return `${origin}/tracks/${shortTrack[1]}`;
  }
  const shortArtist = rawPath.match(/^\/(?:a|artist)\/([^/]+)$/);
  if (shortArtist) {
    return `${origin}/artists/${shortArtist[1]}`;
  }
  const shortAlbum = rawPath.match(/^\/albums?\/([^/]+)$/);
  if (shortAlbum) {
    return `${origin}/albums/${shortAlbum[1]}`;
  }
  if (rawPath === '/studio') {
    return `${origin}/artistcreator`;
  }
  if (rawPath === '/charts' || rawPath === '/trending' || rawPath === '/promo') {
    const incoming = new URLSearchParams(window.location.search);
    const cleanParams = new URLSearchParams();
    const tab = incoming.get('tab');
    const genre = incoming.get('genre');
    const trackId = incoming.get('track');
    if (tab && tab !== 'most-played') cleanParams.set('tab', tab);
    if (genre && genre.trim()) cleanParams.set('genre', genre.trim());
    if (trackId && trackId.trim()) cleanParams.set('track', trackId.trim());
    const qs = cleanParams.toString();
    return `${origin}/charts${qs ? `?${qs}` : ''}`;
  }
  return `${origin}${rawPath}`;
}

function setMetaTag(attr: 'name' | 'property', key: string, content: string): void {
  if (typeof document === 'undefined') return;
  const escapedKey = typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(key) : key.replace(/"/g, '\\"');
  let el = document.head.querySelector(`meta[${attr}="${escapedKey}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function removeMetaTag(attr: 'name' | 'property', key: string): void {
  if (typeof document === 'undefined') return;
  const escapedKey = typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(key) : key.replace(/"/g, '\\"');
  const el = document.head.querySelector(`meta[${attr}="${escapedKey}"]`);
  if (el) el.remove();
}

function clearDynamicMediaMetaTags(): void {
  removeMetaTag('property', 'profile:username');
  removeMetaTag('property', 'profile:first_name');
  removeMetaTag('property', 'profile:last_name');
  removeMetaTag('property', 'music:musician');
  removeMetaTag('property', 'music:duration');
  removeMetaTag('property', 'og:audio');
  removeMetaTag('property', 'og:audio:type');
  removeMetaTag('property', 'og:image:secure_url');
}

function setCanonicalLink(href: string): void {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

function setHreflangLinks(href: string): void {
  if (typeof document === 'undefined') return;
  const obsoleteNy = document.head.querySelector('link[rel="alternate"][hreflang="ny"]');
  if (obsoleteNy) obsoleteNy.remove();
  for (const lang of ['en', 'x-default']) {
    let el = document.head.querySelector(
      `link[rel="alternate"][hreflang="${lang}"]`
    ) as HTMLLinkElement | null;
    if (!el) {
      el = document.createElement('link');
      el.setAttribute('rel', 'alternate');
      el.setAttribute('hreflang', lang);
      document.head.appendChild(el);
    }
    el.setAttribute('href', href);
  }
}

function setStructuredData(payload: Record<string, unknown>): void {
  if (typeof document === 'undefined') return;
  let script = document.getElementById('lv-structured-data') as HTMLScriptElement | null;
  if (!script) {
    script = document.createElement('script');
    script.id = 'lv-structured-data';
    script.type = 'application/ld+json';
    document.head.appendChild(script);
  }
  script.textContent = JSON.stringify(payload);
}

function truncateText(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > 40 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

export function formatTrackShareTitle(trackTitle: string, artistName: string): string {
  const safeTrack = (trackTitle || 'Track').replace(/\s+/g, ' ').trim();
  const safeArtist = (artistName || 'Independent Artist').replace(/\s+/g, ' ').trim();
  const full = `${safeTrack} by ${safeArtist} – LOWERVIBE`;
  if (full.length <= 60) return full;

  const trimmedTrack = safeTrack.length > 24 ? `${safeTrack.slice(0, 23).trim()}…` : safeTrack;
  const trimmedArtist = safeArtist.length > 18 ? `${safeArtist.slice(0, 17).trim()}…` : safeArtist;
  const compact = `${trimmedTrack} by ${trimmedArtist} – LOWERVIBE`;
  if (compact.length <= 60) return compact;
  return `${trimmedTrack} – LOWERVIBE`;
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

export function resolvePublicImageUrl(
  rawUrl: string | undefined,
  origin: string,
  coverEndpointPath?: string
): string {
  const fallback = `${origin}/icons/pwa-512x512.png`;
  if (!rawUrl) return fallback;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith('data:image/svg+xml') || trimmed.startsWith('blob:')) {
    return fallback;
  }
  if (trimmed.startsWith('data:image/') || trimmed.startsWith('/api/media/')) {
    return coverEndpointPath ? `${origin}${coverEndpointPath}` : fallback;
  }
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return toShareableSocialImageUrl(trimmed);
  }
  if (trimmed.startsWith('/')) return `${origin}${trimmed}`;
  return `${origin}/${trimmed}`;
}

export function resolvePublicAudioUrl(rawUrl: string | undefined, origin: string): string | undefined {
  if (!rawUrl) return undefined;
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

function formatIsoDuration(secondsValue: number): string | undefined {
  const totalSeconds = Math.round(secondsValue);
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

export function buildArtistSeoPayload(
  artist: Partial<Artist> & { name?: string },
  options: {
    origin: string;
    canonicalUrl: string;
    tracksCount?: number;
  }
) {
  const safeName = (artist.name || 'Independent Artist').trim();
  const locationText =
    [artist.city, artist.country].filter(Boolean).join(', ') || artist.location || '';

  let title = `${safeName} – Listen on LOWERVIBE`;
  if (title.length < 30) {
    title = `${safeName} – Stream Music on LOWERVIBE`;
  }
  if (title.length > 60) {
    const shortName = safeName.length > 42 ? `${safeName.slice(0, 41).trim()}…` : safeName;
    title = `${shortName} – LOWERVIBE`;
  }

  const rawBio = (artist.bio || '').replace(/\s+/g, ' ').trim();
  const trackLabel =
    typeof options.tracksCount === 'number' && options.tracksCount > 0
      ? `${options.tracksCount} track${options.tracksCount === 1 ? '' : 's'}`
      : 'original releases';
  const locClause = locationText ? ` from ${locationText}` : '';

  const baseDesc = rawBio
    ? `${rawBio} Stream ${trackLabel} by ${safeName}${locClause} on LOWERVIBE.`
    : `Listen to ${safeName}${locClause} on LOWERVIBE. Stream ${trackLabel}, explore top songs, and support independent music creators directly.`;
  const description = truncateText(baseDesc, 160);

  const artistCoverPath = artist.id
    ? `/og/artist/${encodeURIComponent(artist.id)}/cover`
    : undefined;
  const rawArtistImg = [artist.avatar, artist.banner].find(
    (candidate) =>
      typeof candidate === 'string' &&
      candidate.trim().length > 0 &&
      !candidate.includes('pwa-512x512.png') &&
      !candidate.startsWith('data:image/svg+xml')
  );
  const image = resolvePublicImageUrl(rawArtistImg || artist.avatar || artist.banner, options.origin, artistCoverPath);
  const genres = Array.isArray(artist.genres)
    ? artist.genres.filter((g) => typeof g === 'string' && g.trim().length > 0)
    : [];
  const sameAs = Object.values(artist.socials || {})
    .map((u) => (typeof u === 'string' ? u.trim() : ''))
    .filter((u) => u.startsWith('https://') || u.startsWith('http://'));

  const structuredData: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'MusicGroup',
    name: safeName,
    description,
    image,
    url: options.canonicalUrl,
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

  return {
    title,
    description,
    image,
    imageAlt: `${safeName} on LOWERVIBE`,
    canonicalUrl: options.canonicalUrl,
    username: artist.slug || artist.id || safeName,
    structuredData,
  };
}

export function applyArtistSeoMeta(artist: Artist, tracksCount = 0): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const origin = getPublicOrigin();
  const canonicalHandle = (artist.slug || artist.id || '').trim();
  const canonicalUrl = canonicalHandle
    ? `${origin}/artists/${encodeURIComponent(canonicalHandle)}`
    : getNormalizedCanonicalUrl();
  const seo = buildArtistSeoPayload(artist, {
    origin,
    canonicalUrl,
    tracksCount,
  });

  clearDynamicMediaMetaTags();
  document.title = seo.title;
  setCanonicalLink(seo.canonicalUrl);
  setHreflangLinks(seo.canonicalUrl);
  setMetaTag('name', 'description', seo.description);
  setMetaTag(
    'name',
    'robots',
    'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
  );
  setMetaTag(
    'name',
    'keywords',
    `${artist.name}, ${(artist.genres || []).join(', ')}, LOWERVIBE artist, independent music`
  );

  setMetaTag('property', 'og:type', 'profile');
  setMetaTag('property', 'og:locale', 'en_US');
  removeMetaTag('property', 'og:locale:alternate');
  setMetaTag('property', 'og:site_name', 'LOWERVIBE');
  setMetaTag('property', 'og:title', seo.title);
  setMetaTag('property', 'og:description', seo.description);
  setMetaTag('property', 'og:image', seo.image);
  if (seo.image.startsWith('https://')) {
    setMetaTag('property', 'og:image:secure_url', seo.image);
  }
  setMetaTag('property', 'og:image:width', '512');
  setMetaTag('property', 'og:image:height', '512');
  setMetaTag('property', 'og:image:alt', seo.imageAlt);
  setMetaTag('property', 'og:url', seo.canonicalUrl);
  setMetaTag('property', 'profile:username', seo.username);

  setMetaTag('name', 'twitter:card', 'summary_large_image');
  setMetaTag('name', 'twitter:title', seo.title);
  setMetaTag('name', 'twitter:description', seo.description);
  setMetaTag('name', 'twitter:image', seo.image);
  setMetaTag('name', 'twitter:image:alt', seo.imageAlt);

  setStructuredData(seo.structuredData);
}

export function buildTrackSeoPayload(
  track: Track,
  options: {
    origin: string;
    canonicalUrl: string;
    artist?: Artist | null;
  }
) {
  const safeTrack = (track.title || 'Track').trim();
  const safeArtist = (track.artistName || options.artist?.name || 'Independent Artist').trim();

  const title = formatTrackShareTitle(safeTrack, safeArtist);

  const description = truncateText(
    track.story?.trim() ||
      `Stream "${safeTrack}" by ${safeArtist} (${track.genre || 'Independent Music'}) on LOWERVIBE. Listen offline, share, and support creators directly.`,
    160
  );
  const trackCoverPath = track.id
    ? `/og/track/${encodeURIComponent(track.id)}/cover`
    : undefined;
  const rawTrackImg = [
    track.coverArt,
    options.artist?.avatar,
    track.artistAvatar,
    options.artist?.banner,
  ].find(
    (candidate) =>
      typeof candidate === 'string' &&
      candidate.trim().length > 0 &&
      !candidate.includes('pwa-512x512.png') &&
      !candidate.startsWith('data:image/svg+xml') &&
      !candidate.startsWith('blob:')
  );
  const image = resolvePublicImageUrl(rawTrackImg, options.origin, trackCoverPath);
  const durationSeconds = Math.round(
    Number(track.durationSeconds || track.metadata?.duration || track.metadata?.Duration || 0)
  );
  const isoDuration = formatIsoDuration(durationSeconds);
  const artistSlugOrId = (options.artist?.slug || track.artistId || '').trim();
  const artistUrl = artistSlugOrId ? `${options.origin}/artists/${encodeURIComponent(artistSlugOrId)}` : '';
  const audioUrl = resolvePublicAudioUrl(track.audioUrl, options.origin);
  const datePublished = track.releaseDate ? track.releaseDate.trim().slice(0, 10) : undefined;

  const structuredData: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'MusicRecording',
    name: safeTrack,
    inLanguage: ['en'],
    byArtist: {
      '@type': 'MusicGroup',
      name: safeArtist,
      ...(artistUrl ? { url: artistUrl } : {}),
    },
    ...(track.albumId && track.albumTitle
      ? {
          inAlbum: {
            '@type': 'MusicAlbum',
            name: track.albumTitle,
            url: `${options.origin}/albums/${encodeURIComponent(track.albumId)}`,
          },
        }
      : {}),
    publisher: {
      '@type': 'Organization',
      name: 'LOWERVIBE Media House',
      url: `${options.origin}/`,
    },
    genre: track.genre || 'Independent',
    url: options.canonicalUrl,
    image,
    description,
    ...(isoDuration ? { duration: isoDuration } : {}),
    ...(datePublished ? { datePublished } : {}),
    ...(audioUrl
      ? {
          associatedMedia: {
            '@type': 'AudioObject',
            contentUrl: audioUrl,
            encodingFormat: inferAudioMimeType(audioUrl),
          },
        }
      : {}),
    potentialAction: {
      '@type': 'ListenAction',
      target: options.canonicalUrl,
    },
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

  return {
    title,
    description,
    image,
    imageAlt: `${safeTrack} cover artwork`,
    canonicalUrl: options.canonicalUrl,
    artistUrl,
    durationSeconds,
    audioUrl,
    audioType: audioUrl ? inferAudioMimeType(audioUrl) : undefined,
    structuredData,
  };
}

export function applyTrackSeoMeta(track: Track, artist?: Artist | null): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const origin = getPublicOrigin();
  const canonicalUrl = `${origin}/tracks/${encodeURIComponent(track.id)}`;
  const seo = buildTrackSeoPayload(track, { origin, canonicalUrl, artist });

  clearDynamicMediaMetaTags();
  document.title = seo.title;
  setCanonicalLink(seo.canonicalUrl);
  setHreflangLinks(seo.canonicalUrl);
  setMetaTag('name', 'description', seo.description);
  setMetaTag(
    'name',
    'robots',
    'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
  );
  setMetaTag(
    'name',
    'keywords',
    `${track.title}, ${track.artistName}, ${track.genre || 'Independent music'}, LOWERVIBE`
  );

  setMetaTag('property', 'og:type', 'music.song');
  setMetaTag('property', 'og:locale', 'en_US');
  removeMetaTag('property', 'og:locale:alternate');
  setMetaTag('property', 'og:site_name', 'LOWERVIBE');
  setMetaTag('property', 'og:title', seo.title);
  setMetaTag('property', 'og:description', seo.description);
  setMetaTag('property', 'og:image', seo.image);
  if (seo.image.startsWith('https://')) {
    setMetaTag('property', 'og:image:secure_url', seo.image);
  }
  setMetaTag('property', 'og:image:width', '512');
  setMetaTag('property', 'og:image:height', '512');
  setMetaTag('property', 'og:image:alt', seo.imageAlt);
  setMetaTag('property', 'og:url', seo.canonicalUrl);
  if (seo.artistUrl) {
    setMetaTag('property', 'music:musician', seo.artistUrl);
  }
  if (seo.durationSeconds > 0) {
    setMetaTag('property', 'music:duration', String(seo.durationSeconds));
  }
  if (seo.audioUrl && seo.audioType) {
    setMetaTag('property', 'og:audio', seo.audioUrl);
    setMetaTag('property', 'og:audio:type', seo.audioType);
  }

  setMetaTag('name', 'twitter:card', 'summary_large_image');
  setMetaTag('name', 'twitter:title', seo.title);
  setMetaTag('name', 'twitter:description', seo.description);
  setMetaTag('name', 'twitter:image', seo.image);
  setMetaTag('name', 'twitter:image:alt', seo.imageAlt);

  setStructuredData(seo.structuredData);
}

export function applyChartsSeoMeta(options?: {
  tab?: string;
  genre?: string;
  topTrack?: Track | null;
  artist?: Artist | null;
  totalCount?: number;
}): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const origin = getPublicOrigin();
  const params = new URLSearchParams();
  if (options?.tab && options.tab !== 'most-played') {
    params.set('tab', options.tab);
  }
  if (options?.genre && options.genre.trim()) {
    params.set('genre', options.genre.trim());
  }
  const qs = params.toString();
  const canonicalUrl = `${origin}/charts${qs ? `?${qs}` : ''}`;
  const topTrack = options?.topTrack || null;
  const artist = options?.artist || null;

  const safeTrack = (topTrack?.title || '').trim();
  const safeArtist = (topTrack?.artistName || artist?.name || '').trim();
  const chartLabel = options?.genre?.trim()
    ? `Top ${options.genre.trim()} Chart`
    : options?.tab === 'trending'
    ? 'Most Trending Chart'
    : 'Most Played & Trending Charts';

  let title = safeTrack
    ? `${chartLabel} (#1: ${safeTrack}${safeArtist ? ` by ${safeArtist}` : ''}) – LOWERVIBE`
    : `${chartLabel} – LOWERVIBE`;
  if (title.length > 60) {
    title = `${chartLabel} – LOWERVIBE`;
  }

  const description = truncateText(
    safeTrack
      ? `Explore ${options?.totalCount || 'top'} tracks on LOWERVIBE ${chartLabel}. #1 right now: "${safeTrack}"${safeArtist ? ` by ${safeArtist}` : ''}. Stream free offline & online.`
      : 'Explore the most played songs, fastest-rising trending tracks, and top genres worldwide on LOWERVIBE Media House. Stream independent music.',
    160
  );

  const rawImg = topTrack
    ? [topTrack.coverArt, artist?.avatar, topTrack.artistAvatar, artist?.banner].find(
        (candidate) =>
          typeof candidate === 'string' &&
          candidate.trim().length > 0 &&
          !candidate.includes('pwa-512x512.png') &&
          !candidate.startsWith('data:image/svg+xml') &&
          !candidate.startsWith('blob:')
      )
    : undefined;
  const coverEndpointPath = `/og/charts/cover${qs ? `?${qs}` : ''}`;
  const image = rawImg
    ? resolvePublicImageUrl(rawImg, origin, coverEndpointPath)
    : `${origin}${coverEndpointPath}`;
  const imageAlt = safeTrack ? `#1 Charting: ${safeTrack} by ${safeArtist || 'Artist'}` : chartLabel;

  clearDynamicMediaMetaTags();
  document.title = title;
  setCanonicalLink(canonicalUrl);
  setHreflangLinks(canonicalUrl);
  setMetaTag('name', 'description', description);
  setMetaTag(
    'name',
    'robots',
    'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
  );
  setMetaTag('property', 'og:type', 'website');
  setMetaTag('property', 'og:locale', 'en_US');
  removeMetaTag('property', 'og:locale:alternate');
  setMetaTag('property', 'og:site_name', 'LOWERVIBE');
  setMetaTag('property', 'og:title', title);
  setMetaTag('property', 'og:description', description);
  setMetaTag('property', 'og:image', image);
  if (image.startsWith('https://')) {
    setMetaTag('property', 'og:image:secure_url', image);
  }
  setMetaTag('property', 'og:image:width', '512');
  setMetaTag('property', 'og:image:height', '512');
  setMetaTag('property', 'og:image:alt', imageAlt);
  setMetaTag('property', 'og:url', canonicalUrl);

  setMetaTag('name', 'twitter:card', 'summary_large_image');
  setMetaTag('name', 'twitter:title', title);
  setMetaTag('name', 'twitter:description', description);
  setMetaTag('name', 'twitter:image', image);
  setMetaTag('name', 'twitter:image:alt', imageAlt);

  setStructuredData({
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
  });
}

function extractFounderSameAs(profile?: Partial<FounderProfile> | null): string[] {
  const socials = profile?.socials;
  if (!socials || typeof socials !== 'object') return [];
  const urls: string[] = [];
  for (const val of Object.values(socials)) {
    if (typeof val !== 'string') continue;
    const trimmed = val.trim();
    if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
      urls.push(trimmed);
    }
  }
  return Array.from(new Set(urls));
}

function buildFounderAndCompanyGraph(
  origin: string,
  profile: Partial<FounderProfile> | null | undefined,
  pageType: 'founder' | 'about'
): {
  title: string;
  description: string;
  keywords: string;
  canonicalUrl: string;
  imageUrl: string;
  structuredData: Record<string, unknown>;
} {
  const sameAs = extractFounderSameAs(profile);
  const photoUrl = resolvePublicImageUrl(profile?.photoUrl, origin);
  const bannerUrl = profile?.bannerUrl ? resolvePublicImageUrl(profile.bannerUrl, origin) : photoUrl;
  const logoUrl = `${origin}/icons/pwa-512x512.png`;
  const companyId = `${origin}/about#organization`;
  const personId = `${origin}/brownjnr#person`;

  const companyNode: Record<string, unknown> = {
    '@type': 'Organization',
    '@id': companyId,
    name: 'LOWERVIBE Media House',
    alternateName: ['LOWERVIBE', 'LOWERVIBE Music'],
    url: `${origin}/`,
    description:
      'LOWERVIBE Media House is a global independent music streaming platform and digital engineering house founded by John Innocent George (brownjnr) in Nsanje Boma, TA Ngabu, Malawi.',
    logo: {
      '@type': 'ImageObject',
      url: logoUrl,
      width: 512,
      height: 512,
    },
    image: bannerUrl || logoUrl,
    email: 'lowervibe@gmail.com',
    foundingDate: '2025',
    founder: { '@id': personId },
    foundingLocation: {
      '@type': 'Place',
      name: 'Nsanje Boma, TA Ngabu, Malawi',
    },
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

  const baseBio =
    typeof profile?.bio === 'string' && profile.bio.trim()
      ? profile.bio.trim()
      : 'John Innocent George, widely known as brownjnr, is an 18-year-old Malawian software developer and digital media entrepreneur born on February 8, 2008 in Nsanje Boma, Traditional Authority Ngabu. Educated at Chekerere Community Day Secondary School, he founded LOWERVIBE Media House to empower independent artists in Malawi and across Africa.';
  const missionSuffix =
    typeof profile?.personalMission === 'string' && profile.personalMission.trim()
      ? ` Personal Mission: ${profile.personalMission.trim()}`
      : '';
  const bioText = `${baseBio}${missionSuffix}`;

  const personNode: Record<string, unknown> = {
    '@type': 'Person',
    '@id': personId,
    name: 'John Innocent George',
    givenName: 'John',
    additionalName: 'Innocent',
    familyName: 'George',
    alternateName: ['brownjnr', '@brownjnr'],
    birthDate: '2008-02-08',
    birthPlace: {
      '@type': 'Place',
      name: 'Nsanje Boma, TA Ngabu, Malawi',
    },
    homeLocation: {
      '@type': 'Place',
      name: 'Nsanje Boma, TA Ngabu, Malawi',
    },
    nationality: 'Malawian',
    alumniOf: {
      '@type': 'EducationalOrganization',
      name: 'Chekerere Community Day Secondary School',
    },
    jobTitle: 'Founder, Owner & Lead Developer',
    email: 'mailto:lowervibe@gmail.com',
    url: `${origin}/brownjnr`,
    image: photoUrl,
    description: bioText,
    worksFor: { '@id': companyId },
    knowsAbout: Array.from(
      new Set(
        [
          ...(Array.isArray(profile?.skills?.technical) ? profile.skills.technical : []),
          ...(Array.isArray(profile?.skills?.professional) ? profile.skills.professional : []),
          'Full-Stack Web Development',
          'Progressive Web Apps',
          'Music Streaming Architecture',
          'React & TypeScript',
          'Malawian Independent Music',
        ].filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      )
    ).slice(0, 18),
    ...(sameAs.length > 0 ? { sameAs } : {}),
  };

  if (pageType === 'founder') {
    const canonicalUrl = `${origin}/brownjnr`;
    const title = 'John Innocent George (brownjnr) — Founder of LOWERVIBE';
    const description = truncateText(
      '18-year-old founder & developer of LOWERVIBE Media House from Nsanje Boma, TA Ngabu, Malawi. Chekerere CDSS alumnus — book software & music projects.',
      160
    );
    return {
      title,
      description,
      keywords: FOUNDER_KEYWORDS,
      canonicalUrl,
      imageUrl: photoUrl,
      structuredData: {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'ProfilePage',
            '@id': `${canonicalUrl}#profile`,
            url: canonicalUrl,
            name: title,
            headline: 'John Innocent George (brownjnr) — Founder & Lead Developer',
            description,
            inLanguage: 'en-US',
            primaryImageOfPage: { '@type': 'ImageObject', url: bannerUrl || photoUrl },
            isPartOf: { '@id': `${origin}/#website` },
            mainEntity: { '@id': personId },
          },
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'LOWERVIBE', item: `${origin}/` },
              { '@type': 'ListItem', position: 2, name: 'John Innocent George (brownjnr)', item: canonicalUrl },
            ],
          },
          personNode,
          companyNode,
        ],
      },
    };
  }

  const canonicalUrl = `${origin}/about`;
  const title = 'About LOWERVIBE Media House — Global Independent Music';
  const description = truncateText(
    'Learn about LOWERVIBE Media House, founded in Nsanje Boma, TA Ngabu, Malawi by John Innocent George (brownjnr) for independent musicians and listeners worldwide.',
    160
  );
  return {
    title,
    description,
    keywords: ABOUT_KEYWORDS,
    canonicalUrl,
    imageUrl: logoUrl,
    structuredData: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'AboutPage',
          '@id': `${canonicalUrl}#webpage`,
          url: canonicalUrl,
          name: title,
          headline: 'About LOWERVIBE Media House',
          description,
          inLanguage: 'en-US',
          primaryImageOfPage: { '@type': 'ImageObject', url: logoUrl },
          isPartOf: { '@id': `${origin}/#website` },
          about: { '@id': companyId },
          mainEntity: { '@id': companyId },
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'LOWERVIBE', item: `${origin}/` },
            { '@type': 'ListItem', position: 2, name: 'About LOWERVIBE Media House', item: canonicalUrl },
          ],
        },
        companyNode,
        personNode,
      ],
    },
  };
}

export function applyFounderSeoMeta(profile?: Partial<FounderProfile> | null): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  clearDynamicMediaMetaTags();
  const origin = getPublicOrigin();
  const seo = buildFounderAndCompanyGraph(origin, profile, 'founder');

  document.title = seo.title;
  setCanonicalLink(seo.canonicalUrl);
  setHreflangLinks(seo.canonicalUrl);
  setMetaTag('name', 'author', 'John Innocent George (brownjnr)');
  setMetaTag('name', 'description', seo.description);
  setMetaTag(
    'name',
    'robots',
    'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
  );
  setMetaTag('name', 'keywords', seo.keywords);

  setMetaTag('property', 'og:type', 'profile');
  setMetaTag('property', 'og:locale', 'en_US');
  removeMetaTag('property', 'og:locale:alternate');
  setMetaTag('property', 'og:site_name', 'LOWERVIBE');
  setMetaTag('property', 'og:title', seo.title);
  setMetaTag('property', 'og:description', seo.description);
  setMetaTag('property', 'og:image', seo.imageUrl);
  if (seo.imageUrl.startsWith('https://')) {
    setMetaTag('property', 'og:image:secure_url', seo.imageUrl);
  }
  setMetaTag('property', 'og:image:width', '512');
  setMetaTag('property', 'og:image:height', '512');
  setMetaTag('property', 'og:image:alt', 'John Innocent George (brownjnr) — LOWERVIBE');
  setMetaTag('property', 'og:url', seo.canonicalUrl);
  setMetaTag('property', 'profile:first_name', 'John');
  setMetaTag('property', 'profile:last_name', 'George');
  setMetaTag('property', 'profile:username', 'brownjnr');

  setMetaTag('name', 'twitter:card', 'summary_large_image');
  setMetaTag('name', 'twitter:title', seo.title);
  setMetaTag('name', 'twitter:description', seo.description);
  setMetaTag('name', 'twitter:image', seo.imageUrl);
  setMetaTag('name', 'twitter:image:alt', 'John Innocent George (brownjnr) — LOWERVIBE');

  setStructuredData(seo.structuredData);
}

export function applyAboutSeoMeta(profile?: Partial<FounderProfile> | null): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  clearDynamicMediaMetaTags();
  const origin = getPublicOrigin();
  const seo = buildFounderAndCompanyGraph(origin, profile, 'about');

  document.title = seo.title;
  setCanonicalLink(seo.canonicalUrl);
  setHreflangLinks(seo.canonicalUrl);
  setMetaTag('name', 'author', 'John Innocent George (brownjnr) — LOWERVIBE Media House');
  setMetaTag('name', 'description', seo.description);
  setMetaTag(
    'name',
    'robots',
    'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
  );
  setMetaTag('name', 'keywords', seo.keywords);

  setMetaTag('property', 'og:type', 'website');
  setMetaTag('property', 'og:locale', 'en_US');
  removeMetaTag('property', 'og:locale:alternate');
  setMetaTag('property', 'og:site_name', 'LOWERVIBE Media House');
  setMetaTag('property', 'og:title', seo.title);
  setMetaTag('property', 'og:description', seo.description);
  setMetaTag('property', 'og:image', seo.imageUrl);
  if (seo.imageUrl.startsWith('https://')) {
    setMetaTag('property', 'og:image:secure_url', seo.imageUrl);
  }
  setMetaTag('property', 'og:image:width', '512');
  setMetaTag('property', 'og:image:height', '512');
  setMetaTag('property', 'og:image:alt', 'LOWERVIBE Media House');
  setMetaTag('property', 'og:url', seo.canonicalUrl);

  setMetaTag('name', 'twitter:card', 'summary_large_image');
  setMetaTag('name', 'twitter:title', seo.title);
  setMetaTag('name', 'twitter:description', seo.description);
  setMetaTag('name', 'twitter:image', seo.imageUrl);
  setMetaTag('name', 'twitter:image:alt', 'LOWERVIBE Media House');

  setStructuredData(seo.structuredData);
}

export function buildAlbumSeoPayload(
  album: Partial<Album> & { id?: string; title?: string; artistName?: string },
  options: {
    origin: string;
    canonicalUrl: string;
    albumTracks?: Track[];
    artist?: Artist | null;
  }
) {
  const safeTitle = (album.title || 'Album').replace(/\s+/g, ' ').trim();
  const safeArtist = (album.artistName || options.artist?.name || 'Independent Artist').replace(/\s+/g, ' ').trim();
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

  const albumTracks = options.albumTracks || [];
  const trackCount = albumTracks.length || album.trackIds?.length || 0;
  const genreText = (album.genre || 'Independent Music').trim();
  const yearText = album.releaseDate ? ` (${album.releaseDate.slice(0, 4)})` : '';
  const rawDesc = (album.description || '').replace(/\s+/g, ' ').trim();

  const generatedDesc = `Stream the ${typeLabel.toLowerCase()} "${safeTitle}"${yearText} by ${safeArtist} on LOWERVIBE. ${
    trackCount > 0 ? `${trackCount} ${trackCount === 1 ? 'track' : 'tracks'} in ` : ''
  }${genreText}. Listen free online or save offline.`;

  const baseDesc = rawDesc
    ? `${rawDesc} Listen to ${safeTitle} by ${safeArtist} on LOWERVIBE (${trackCount || 'full'} tracks, ${genreText}).`
    : generatedDesc;
  const description = truncateText(baseDesc, 160);

  const albumCoverPath = album.id ? `/og/album/${encodeURIComponent(album.id)}/cover` : undefined;
  const rawImg =
    [album.coverArt, albumTracks[0]?.coverArt, options.artist?.avatar, options.artist?.banner].find(
      (candidate) =>
        typeof candidate === 'string' &&
        candidate.trim().length > 0 &&
        !candidate.includes('pwa-512x512.png') &&
        !candidate.startsWith('data:image/svg+xml')
    ) || album.coverArt;
  const image = resolvePublicImageUrl(rawImg, options.origin, albumCoverPath);

  const artistHandle = String(options.artist?.slug || album.artistId || '').trim();
  const artistUrl = artistHandle ? `${options.origin}/artists/${encodeURIComponent(artistHandle)}` : undefined;
  const productionType =
    album.albumType === 'ep'
      ? 'https://schema.org/EPRelease'
      : album.albumType === 'mixtape'
      ? 'https://schema.org/MixtapeAlbum'
      : album.albumType === 'single_collection'
      ? 'https://schema.org/CompilationAlbum'
      : 'https://schema.org/StudioAlbum';

  const trackNodes = albumTracks.slice(0, 30).map((tr, idx) => {
    const secs = Math.round(tr.durationSeconds || tr.metadata?.duration || 0);
    const iso = formatIsoDuration(secs);
    return {
      '@type': 'MusicRecording',
      position: idx + 1,
      name: tr.title,
      url: `${options.origin}/tracks/${encodeURIComponent(tr.id)}`,
      ...(iso ? { duration: iso } : {}),
    };
  });

  const structuredData: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'MusicAlbum',
    name: safeTitle,
    albumReleaseType: productionType,
    byArtist: {
      '@type': 'MusicGroup',
      name: safeArtist,
      ...(artistUrl ? { url: artistUrl } : {}),
    },
    ...(album.genre ? { genre: album.genre } : {}),
    ...(album.releaseDate ? { datePublished: album.releaseDate.slice(0, 10) } : {}),
    ...(trackCount > 0 ? { numTracks: trackCount } : {}),
    ...(trackNodes.length > 0 ? { track: trackNodes } : {}),
    image,
    url: options.canonicalUrl,
    description,
  };

  return {
    title,
    description,
    image,
    imageAlt: `${safeTitle} ${typeLabel} artwork`,
    canonicalUrl: options.canonicalUrl,
    artistUrl,
    keywords: [
      safeTitle,
      safeArtist,
      `${safeTitle} ${typeLabel}`,
      `${safeTitle} download stream`,
      album.genre || 'Independent Music',
      album.region || 'Global',
      'LOWERVIBE',
      'LOWERVIBE Media House',
    ]
      .filter(Boolean)
      .join(', '),
    structuredData,
  };
}

export function applyAlbumSeoMeta(
  album: Album,
  albumTracks: Track[] = [],
  artist?: Artist | null
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const origin = getPublicOrigin();
  const canonicalUrl = `${origin}/albums/${encodeURIComponent(album.id)}`;
  const seo = buildAlbumSeoPayload(album, {
    origin,
    canonicalUrl,
    albumTracks,
    artist,
  });

  clearDynamicMediaMetaTags();
  document.title = seo.title;
  setCanonicalLink(seo.canonicalUrl);
  setHreflangLinks(seo.canonicalUrl);
  setMetaTag('name', 'description', seo.description);
  setMetaTag(
    'name',
    'robots',
    'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
  );
  setMetaTag('name', 'keywords', seo.keywords);

  setMetaTag('property', 'og:type', 'music.album');
  setMetaTag('property', 'og:locale', 'en_US');
  removeMetaTag('property', 'og:locale:alternate');
  setMetaTag('property', 'og:site_name', 'LOWERVIBE');
  setMetaTag('property', 'og:title', seo.title);
  setMetaTag('property', 'og:description', seo.description);
  setMetaTag('property', 'og:image', seo.image);
  if (seo.image.startsWith('https://')) {
    setMetaTag('property', 'og:image:secure_url', seo.image);
  }
  setMetaTag('property', 'og:image:width', '512');
  setMetaTag('property', 'og:image:height', '512');
  setMetaTag('property', 'og:image:alt', seo.imageAlt);
  setMetaTag('property', 'og:url', seo.canonicalUrl);
  if (seo.artistUrl) {
    setMetaTag('property', 'music:musician', seo.artistUrl);
  }

  setMetaTag('name', 'twitter:card', 'summary_large_image');
  setMetaTag('name', 'twitter:title', seo.title);
  setMetaTag('name', 'twitter:description', seo.description);
  setMetaTag('name', 'twitter:image', seo.image);
  setMetaTag('name', 'twitter:image:alt', seo.imageAlt);

  setStructuredData(seo.structuredData);
}

export function applyRouteSeoMeta(route: string, searchQuery = ''): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (route === 'artist_detail' || route === 'track_detail' || route === 'album_detail') return;
  if (route === 'founder') {
    applyFounderSeoMeta();
    return;
  }
  if (route === 'about') {
    applyAboutSeoMeta();
    return;
  }
  clearDynamicMediaMetaTags();

  const origin = getPublicOrigin();
  const canonicalUrl = getNormalizedCanonicalUrl();
  const defaultImage = `${origin}/icons/pwa-512x512.png`;

  const routeMetaMap: Record<string, { title: string; description: string }> = {
    home: {
      title: 'LOWERVIBE — Stream Independent Music Worldwide',
      description: DEFAULT_DESCRIPTION,
    },
    discover: {
      title: 'Discover Charts & Genres — LOWERVIBE Music',
      description:
        'Explore Top 10 charts, Afro-Fusion, Amapiano, Hip-Hop, Pop, Chillout, and rising independent artists from countries around the world.',
    },
    charts: {
      title: 'Most Played & Trending Charts — LOWERVIBE',
      description:
        'Explore and share the most played songs, fastest-rising trending tracks, and top genres & mood tags across LOWERVIBE.',
    },
    artists: {
      title: 'Independent Artists Directory — LOWERVIBE',
      description:
        'Browse verified independent musicians worldwide, follow creators directly, and explore original songs, albums, and regional playlists on LOWERVIBE.',
    },
    library: {
      title: 'Your Music Library & Offline Saves — LOWERVIBE',
      description:
        'Access your liked songs, saved offline tracks, custom playlists, and followed independent creators anytime in your LOWERVIBE library.',
    },
    studio: {
      title: 'Creator Studio, Analytics & Payouts — LOWERVIBE',
      description:
        'Upload lossless tracks, monitor real-time song earnings and play analytics, manage monetization, and request payouts in LOWERVIBE Studio.',
    },
    account: {
      title: 'Account Settings & Preferences — LOWERVIBE',
      description:
        'Manage your LOWERVIBE listener or creator profile, privacy exports, security controls, support tickets, and artist app installation.',
    },
    search: {
      title: searchQuery
        ? `Search "${truncateText(searchQuery, 28)}" — LOWERVIBE`
        : 'Search Songs, Artists & Genres — LOWERVIBE',
      description:
        'Search across independent tracks, artists, global genres, and curated playlists on LOWERVIBE for instant high-quality streaming.',
    },
    terms: {
      title: 'Terms of Service & Creator Rules — LOWERVIBE',
      description:
        'Review LOWERVIBE Terms of Service, creator distribution rights, monetization eligibility rules, and acceptable platform usage policies.',
    },
    privacy: {
      title: 'Privacy Policy & Data Controls — LOWERVIBE',
      description:
        'Learn how LOWERVIBE protects your personal data, listening history, offline storage, cookie preferences, and account deletion rights.',
    },
    copyright: {
      title: 'Copyright & Takedown Policy — LOWERVIBE',
      description:
        'Understand LOWERVIBE original audio rules, rights-holder verification, and how to submit a copyright infringement or DMCA takedown notice.',
    },
    about: {
      title: 'About LOWERVIBE — Global Independent Music',
      description:
        'Learn about LOWERVIBE Media House, our global independent music platform, creator tools, and direct support contacts.',
    },
    founder: {
      title: 'John Innocent George (brownjnr) — Founder of LOWERVIBE',
      description:
        '18-year-old founder & developer of LOWERVIBE Media House from Nsanje Boma, TA Ngabu, Malawi. Chekerere CDSS alumnus — book software & music projects.',
    },
    thank_you: {
      title: 'Confirmation & Next Steps — LOWERVIBE',
      description:
        'Thank you for submitting on LOWERVIBE. View your confirmation reference and jump directly back to Studio, Withdrawals, or Music Discovery.',
    },
    login: {
      title: 'Sign In to Stream & Create — LOWERVIBE',
      description:
        'Sign in to LOWERVIBE to sync your liked songs, offline downloads, playlists, artist studio analytics, and creator monetization payouts.',
    },
    register: {
      title: 'Create Your Free Account — LOWERVIBE',
      description:
        'Join LOWERVIBE free as a music listener or independent artist to stream tracks, save music offline, and release songs directly to fans.',
    },
    forgot_password: {
      title: 'Reset Your Account Password — LOWERVIBE',
      description:
        'Recover access to your LOWERVIBE listener or creator account securely with an email or account password reset link.',
    },
    apk_google_auth: {
      title: 'Continue with Google — LOWERVIBE',
      description: 'Verify your Google Account to return signed in to LOWERVIBE.',
    },
    download: {
      title: 'Download LOWERVIBE V.2 APK — Offline Global Music App',
      description:
        'Download the official LOWERVIBE V.2 Android APK for free. Stream independent music worldwide offline with synced lyrics and lock-screen controls.',
    },
    admin_dashboard: {
      title: 'LOWERVIBE — Administration Portal',
      description:
        'Authorized LOWERVIBE staff administration workspace for catalog moderation, artist approvals, support tickets, and payout governance.',
    },
    admin_login: {
      title: 'Administration Sign In — LOWERVIBE',
      description:
        'Restricted sign-in gateway for authorized LOWERVIBE staff administrators.',
    },
    admin_access_denied: {
      title: 'Administration Access Restricted — LOWERVIBE',
      description:
        'Administration access is restricted to verified platform staff accounts on LOWERVIBE.',
    },
    not_found: {
      title: '404 Page Not Found — LOWERVIBE Music',
      description:
        'The song, artist, or page you requested could not be found. Search our independent music catalog or return to the LOWERVIBE homepage.',
    },
    server_error: {
      title: 'Temporary Service Notice — LOWERVIBE',
      description:
        'LOWERVIBE encountered a temporary service interruption. Refresh or return home to keep streaming independent music.',
    },
  };

  let meta = routeMetaMap[route] || routeMetaMap.home;
  if (typeof window !== 'undefined' && route === 'discover') {
    const cleanPath = window.location.pathname.replace(/\/+$/, '');
    if (cleanPath === '/albums' || cleanPath === '/album') {
      meta = {
        title: 'Albums & EPs – Stream Full Projects on LOWERVIBE',
        description:
          'Browse full albums, EPs, and independent music projects on LOWERVIBE. Stream complete tracklists with artwork, synced lyrics, and offline saves.',
      };
    } else if (cleanPath === '/tracks' || cleanPath === '/track' || cleanPath === '/songs' || cleanPath === '/song') {
      meta = {
        title: 'Trending Songs & Singles – Stream on LOWERVIBE',
        description:
          'Discover trending independent songs, singles, and new music releases on LOWERVIBE with synced lyrics and offline playback.',
      };
    }
  }
  const isNoindex = NOINDEX_ROUTES.has(route);
  const routeImage = route === 'charts' ? `${origin}/og/charts/cover` : defaultImage;

  document.title = meta.title;
  setCanonicalLink(canonicalUrl);
  setHreflangLinks(canonicalUrl);
  setMetaTag('name', 'description', meta.description);
  setMetaTag(
    'name',
    'robots',
    isNoindex || (route === 'search' && Boolean(searchQuery.trim()))
      ? isNoindex
        ? 'noindex, nofollow'
        : 'noindex, follow'
      : 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
  );
  setMetaTag('name', 'keywords', DEFAULT_KEYWORDS);

  setMetaTag('property', 'og:type', 'website');
  setMetaTag('property', 'og:locale', 'en_US');
  removeMetaTag('property', 'og:locale:alternate');
  setMetaTag('property', 'og:site_name', 'LOWERVIBE');
  setMetaTag('property', 'og:title', meta.title);
  setMetaTag('property', 'og:description', meta.description);
  setMetaTag('property', 'og:image', routeImage);
  if (routeImage.startsWith('https://')) {
    setMetaTag('property', 'og:image:secure_url', routeImage);
  }
  setMetaTag('property', 'og:image:width', '512');
  setMetaTag('property', 'og:image:height', '512');
  setMetaTag('property', 'og:image:alt', meta.title);
  setMetaTag('property', 'og:url', canonicalUrl);

  setMetaTag('name', 'twitter:card', 'summary_large_image');
  setMetaTag('name', 'twitter:title', meta.title);
  setMetaTag('name', 'twitter:description', meta.description);
  setMetaTag('name', 'twitter:image', routeImage);
  setMetaTag('name', 'twitter:image:alt', meta.title);

  if (
    route === 'home' ||
    route === 'discover' ||
    route === 'artists' ||
    route === 'charts' ||
    route === 'studio'
  ) {
    const isChild = route !== 'home';
    setStructuredData({
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebSite',
          '@id': `${origin}/#website`,
          name: 'LOWERVIBE',
          alternateName: 'LOWERVIBE Media House',
          url: `${origin}/`,
          description: DEFAULT_DESCRIPTION,
          potentialAction: {
            '@type': 'SearchAction',
            target: {
              '@type': 'EntryPoint',
              urlTemplate: `${origin}/search?q={search_term_string}`,
            },
            'query-input': 'required name=search_term_string',
          },
        },
        {
          '@type': 'Organization',
          '@id': `${origin}/about#organization`,
          name: 'LOWERVIBE Media House',
          alternateName: 'LOWERVIBE',
          url: `${origin}/`,
          email: 'lowervibe@gmail.com',
          founder: {
            '@type': 'Person',
            '@id': `${origin}/brownjnr#person`,
            name: 'John Innocent George',
            alternateName: 'brownjnr',
            url: `${origin}/brownjnr`,
          },
          logo: {
            '@type': 'ImageObject',
            url: defaultImage,
            width: 512,
            height: 512,
          },
        },
        {
          '@type': 'WebApplication',
          name: 'LOWERVIBE',
          applicationCategory: 'MusicApplication',
          operatingSystem: 'All',
          url: canonicalUrl,
          description: meta.description,
          offers: {
            '@type': 'Offer',
            price: '0',
            priceCurrency: 'USD',
          },
        },
        ...(isChild
          ? [
              {
                '@type': 'BreadcrumbList',
                itemListElement: [
                  { '@type': 'ListItem', position: 1, name: 'LOWERVIBE', item: `${origin}/` },
                  { '@type': 'ListItem', position: 2, name: meta.title, item: canonicalUrl },
                ],
              },
            ]
          : [
              {
                '@type': 'FAQPage',
                mainEntity: [
                  {
                    '@type': 'Question',
                    name: 'What is LOWERVIBE Music?',
                    acceptedAnswer: {
                      '@type': 'Answer',
                      text: 'LOWERVIBE is a global independent music streaming and creator platform connecting listeners worldwide to Afro-Fusion, Amapiano, Hip-Hop, Pop, R&B, and emerging releases with offline saving and synced lyrics.',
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
              },
            ]),
      ],
    });
  } else if (route === 'download') {
    setStructuredData({
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'SoftwareApplication',
          '@id': `${origin}/download#software`,
          name: 'LOWERVIBE V.2',
          alternateName: 'LOWERVIBE Android App',
          operatingSystem: 'Android 7.0+',
          applicationCategory: 'MusicApplication',
          applicationSubCategory: 'Music Streaming & Offline Audio Player',
          url: `${origin}/download`,
          downloadUrl: `${origin}/download`,
          installUrl: `${origin}/download`,
          softwareVersion: '2.4.1',
          fileFormat: 'application/vnd.android.package-archive',
          description: meta.description,
          image: defaultImage,
          publisher: {
            '@type': 'Organization',
            name: 'LOWERVIBE Media House',
            url: `${origin}/`,
            email: 'lowervibe@gmail.com',
          },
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
            { '@type': 'ListItem', position: 1, name: 'LOWERVIBE', item: `${origin}/` },
            { '@type': 'ListItem', position: 2, name: 'Download Android APK', item: `${origin}/download` },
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
                text: 'Yes. You can save songs for offline listening and scan audio files stored on your device inside Offline Playing.',
              },
            },
            {
              '@type': 'Question',
              name: 'What should I do if Android shows a package conflict when updating?',
              acceptedAnswer: {
                '@type': 'Answer',
                text: 'Uninstall your older test LOWERVIBE app once before installing LOWERVIBE-v2.apk. Your account and playlists stay safe.',
              },
            },
          ],
        },
      ],
    });
  } else {
    setStructuredData({
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: 'LOWERVIBE',
      applicationCategory: 'MusicApplication',
      operatingSystem: 'All',
      url: canonicalUrl,
      description: meta.description,
    });
  }
}

export function resetDefaultSeoMeta(): void {
  applyRouteSeoMeta('home');
}
