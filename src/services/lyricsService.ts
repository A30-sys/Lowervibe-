import { doc, getDoc } from 'firebase/firestore';
import { Track } from '../types';
import { parseLrc, ParsedLyrics } from '../utils/lrcParser';
import {
  alignPlainLyricsWithBeatTimeline,
  analyzeAudioBeatAndVocals,
  AudioBeatAnalysis,
  extractVerbatimArtistLines,
} from './audioStorage';
import { db } from './firebase';

export type LyricsSource = 'track' | 'firestore' | 'lrclib' | 'beat_sync' | 'none';

export interface ResolvedTrackLyrics {
  trackId: string;
  rawLyrics: string;
  parsed: ParsedLyrics;
  source: LyricsSource;
  detectedLanguage?: string;
  isChichewa?: boolean;
}

export interface BeatLyricsSyncResult {
  rawLyrics: string;
  beatStartSeconds: number;
  vocalStartSeconds: number;
  detectedLanguage: string;
  isChichewa: boolean;
  bpm?: number;
  method: 'audio_beat_ai' | 'audio_beat_envelope';
}

interface CachedLyricsEntry {
  rawLyrics: string;
  source: LyricsSource;
  detectedLanguage?: string;
  isChichewa?: boolean;
  cachedAt: number;
}

const CACHE_KEY = 'lowervibe_lyrics_cache_v2';
const FOUND_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MISS_TTL_MS = 10 * 60 * 1000;
const MAX_CACHE_ITEMS = 60;
const MAX_BEAT_SYNC_BYTES = 14 * 1024 * 1024;

const CHICHEWA_CUES_REGEX =
  /\b(ndikukonda|chikondi|chifukwa|mtima|moyo|wanga|zoona|palibe|bwera|amayi|mulungu|dziko|mtsikana|nyimbo|ndimakukonda|koma|iye|ine|ife|anthu|madzi|usiku|mawa|lero|chikhalidwe|ndikufuna|mwandilandira|zakuda|malawi|blantyre|lilongwe|nsanje|zomba|mzuzu|kodi|chiani|bwanji|zikomo|chonde|ndithu|mphavu|muli|tili|ndiwe|ndine|ndani|pali|kuno|uko|muno|ndi|kuti|kapena|mwina|ambiri|onse|zonse|panopa|tsopano|chaka|mwezi|tsiku)\b/i;

const memoryCache = new Map<string, CachedLyricsEntry>();

function readLocalCache(): Record<string, CachedLyricsEntry> {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalCache(trackId: string, entry: CachedLyricsEntry): void {
  memoryCache.set(trackId, entry);
  try {
    const all = readLocalCache();
    all[trackId] = entry;
    const keys = Object.keys(all);
    if (keys.length > MAX_CACHE_ITEMS) {
      keys
        .sort((a, b) => (all[a]?.cachedAt || 0) - (all[b]?.cachedAt || 0))
        .slice(0, keys.length - MAX_CACHE_ITEMS)
        .forEach((k) => {
          delete all[k];
        });
    }
    localStorage.setItem(CACHE_KEY, JSON.stringify(all));
  } catch {
    // Ignore quota errors
  }
}

function getCachedEntry(trackId: string): CachedLyricsEntry | null {
  const now = Date.now();
  const mem = memoryCache.get(trackId);
  if (mem) {
    const ttl = mem.source === 'none' ? MISS_TTL_MS : FOUND_TTL_MS;
    if (now - mem.cachedAt < ttl) return mem;
    memoryCache.delete(trackId);
  }

  const stored = readLocalCache()[trackId];
  if (!stored) return null;
  const ttl = stored.source === 'none' ? MISS_TTL_MS : FOUND_TTL_MS;
  if (now - stored.cachedAt < ttl) {
    memoryCache.set(trackId, stored);
    return stored;
  }
  return null;
}

export function clearCachedTrackLyrics(trackId: string): void {
  memoryCache.delete(trackId);
  try {
    const all = readLocalCache();
    if (trackId in all) {
      delete all[trackId];
      localStorage.setItem(CACHE_KEY, JSON.stringify(all));
    }
  } catch {
    // Ignore storage errors
  }
}

function cleanQueryTitle(title: string): string {
  return title
    .replace(/\((?:official\s*(?:audio|video|music\s*video|lyric\s*video|visualizer)|lyrics?|audio|explicit|clean|prod\.?[^)]*)\)/gi, '')
    .replace(/\[(?:official\s*(?:audio|video|visualizer)|lyrics?|prod\.?[^\]]*)\]/gi, '')
    .replace(/\s+(?:feat\.?|ft\.?)\s+.*$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function cleanQueryArtist(artistName: string): string {
  return artistName
    .split(/\s*(?:,|&|feat\.?|ft\.?|x)\s+/i)[0]
    .trim();
}

function buildResult(
  trackId: string,
  rawLyrics: string,
  source: LyricsSource,
  extra?: { detectedLanguage?: string; isChichewa?: boolean }
): ResolvedTrackLyrics {
  const parsed = parseLrc(rawLyrics);
  return {
    trackId,
    rawLyrics,
    parsed,
    source: parsed.hasLyrics ? source : 'none',
    detectedLanguage: extra?.detectedLanguage,
    isChichewa: extra?.isChichewa,
  };
}

function detectLyricsLanguageFromText(lines: string[]): {
  detectedLanguage: string;
  isChichewa: boolean;
} {
  const joined = lines.join(' ');
  const isChichewa = CHICHEWA_CUES_REGEX.test(joined);
  if (isChichewa) {
    const hasEnglish = /\b(love|heart|baby|yeah|forever|tonight|life|time|music|feel|home|world)\b/i.test(joined);
    return {
      detectedLanguage: hasEnglish ? 'Chichewa & English' : 'Chichewa',
      isChichewa: true,
    };
  }
  return {
    detectedLanguage: 'Original',
    isChichewa: false,
  };
}

function verifyVerbatimLinesMatch(expectedLines: string[], candidateLrc: string): boolean {
  const parsed = parseLrc(candidateLrc);
  if (!parsed.isSynced || parsed.lines.length === 0) return false;
  const nonBeatOutput = parsed.lines
    .filter((line) => !line.isInstrumental && line.text.trim() !== '🎶')
    .map((line) => line.text.trim());
  const nonBeatExpected = expectedLines.filter((l) => !/^(?:🎶|🎵|♪)+$/.test(l.trim()));
  if (nonBeatOutput.length !== nonBeatExpected.length) return false;
  for (let i = 0; i < nonBeatExpected.length; i++) {
    if (nonBeatOutput[i] !== nonBeatExpected[i]) {
      return false;
    }
  }
  return true;
}

function encodeWavMono16k(samples: Float32Array, sampleRate: number): Blob {
  const byteLength = samples.length * 2;
  const buffer = new ArrayBuffer(44 + byteLength);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + byteLength, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, byteLength, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

async function prepareAudioPayloadForBeatSync(
  file: File
): Promise<{ blob: Blob; mimeType: string }> {
  if (file.size <= MAX_BEAT_SYNC_BYTES) {
    return {
      blob: file,
      mimeType: file.type && file.type.startsWith('audio/') ? file.type : 'audio/mpeg',
    };
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx || typeof OfflineAudioContext === 'undefined') {
    throw new Error('Audio file exceeds direct beat-sync upload size.');
  }

  const audioCtx = new AudioCtx();
  try {
    const rawBuf = await file.slice(0, 48 * 1024 * 1024).arrayBuffer();
    const decoded = await audioCtx.decodeAudioData(rawBuf);
    const targetRate = 16000;
    const maxSeconds = Math.min(decoded.duration, 360);
    const frameCount = Math.max(1, Math.floor(maxSeconds * targetRate));
    const offline = new OfflineAudioContext(1, frameCount, targetRate);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start(0);
    const rendered = await offline.startRendering();
    const wavBlob = encodeWavMono16k(rendered.getChannelData(0), targetRate);
    return { blob: wavBlob, mimeType: 'audio/wav' };
  } finally {
    await audioCtx.close().catch(() => {});
  }
}

function buildBinarySyncFrame(meta: Record<string, unknown>, audioBytes: ArrayBuffer): Blob {
  const metaBytes = new TextEncoder().encode(JSON.stringify(meta));
  const frame = new Uint8Array(4 + metaBytes.byteLength + audioBytes.byteLength);
  const view = new DataView(frame.buffer);
  view.setUint32(0, metaBytes.byteLength, false);
  frame.set(metaBytes, 4);
  frame.set(new Uint8Array(audioBytes), 4 + metaBytes.byteLength);
  return new Blob([frame], { type: 'application/octet-stream' });
}

/**
 * Detects where the beat & vocals start in the song and aligns the artist's
 * own written lyrics (including Chichewa) verbatim to exact [mm:ss.xx] timestamps.
 * Never invents, rewrites, or modifies a single word of the artist's lyrics.
 */
export async function syncArtistLyricsToBeat(params: {
  lyrics: string;
  audioFile?: File | null;
  audioUrl?: string;
  title?: string;
  artistName?: string;
  durationSeconds?: number;
  signal?: AbortSignal;
}): Promise<BeatLyricsSyncResult> {
  const artistLines = extractVerbatimArtistLines(params.lyrics);
  if (artistLines.length === 0) {
    throw new Error('Write your lyrics first so LOWERVIBE can detect where the beat starts and sync them.');
  }

  const langMeta = detectLyricsLanguageFromText(artistLines);
  const beatAnalysis: AudioBeatAnalysis = await analyzeAudioBeatAndVocals({
    audioFile: params.audioFile,
    audioUrl: params.audioUrl,
    fallbackDuration: params.durationSeconds,
  });

  const clientAligned = alignPlainLyricsWithBeatTimeline(params.lyrics, beatAnalysis);
  const fallbackResult: BeatLyricsSyncResult = {
    rawLyrics: clientAligned,
    beatStartSeconds: beatAnalysis.beatStartSeconds,
    vocalStartSeconds: beatAnalysis.vocalStartSeconds,
    detectedLanguage: langMeta.detectedLanguage,
    isChichewa: langMeta.isChichewa,
    bpm: beatAnalysis.bpm,
    method: 'audio_beat_envelope',
  };

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return fallbackResult;
  }

  if (!params.audioFile && !params.audioUrl?.trim()) {
    return fallbackResult;
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 16_000);
  const onAbort = () => controller.abort();
  params.signal?.addEventListener('abort', onAbort, { once: true });

  try {
    let res: Response;
    const baseMeta = {
      lyrics: artistLines.join('\n'),
      title: (params.title || '').slice(0, 140),
      artistName: (params.artistName || '').slice(0, 140),
      durationSeconds: Math.round(beatAnalysis.durationSeconds),
      beatStartSeconds: beatAnalysis.beatStartSeconds,
      vocalStartSeconds: beatAnalysis.vocalStartSeconds,
      outroStartSeconds: beatAnalysis.outroStartSeconds,
    };

    if (params.audioFile) {
      const prepared = await prepareAudioPayloadForBeatSync(params.audioFile);
      const audioBytes = await prepared.blob.arrayBuffer();
      const payloadBlob = buildBinarySyncFrame(
        { ...baseMeta, mimeType: prepared.mimeType },
        audioBytes
      );
      res = await fetch('/api/lyrics/sync-beat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: payloadBlob,
        signal: controller.signal,
      });
    } else {
      res = await fetch('/api/lyrics/sync-beat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...baseMeta,
          audioUrl: params.audioUrl!.trim(),
        }),
        signal: controller.signal,
      });
    }

    if (!res.ok) return fallbackResult;
    const json = (await res.json()) as {
      ok?: boolean;
      synced?: boolean;
      rawLyrics?: string;
      beatStartSeconds?: number;
      vocalStartSeconds?: number;
      detectedLanguage?: string;
      isChichewa?: boolean;
      method?: 'audio_beat_ai' | 'audio_beat_envelope';
    };

    if (json.ok && json.rawLyrics && verifyVerbatimLinesMatch(artistLines, json.rawLyrics)) {
      return {
        rawLyrics: json.rawLyrics.trim(),
        beatStartSeconds:
          typeof json.beatStartSeconds === 'number'
            ? json.beatStartSeconds
            : beatAnalysis.beatStartSeconds,
        vocalStartSeconds:
          typeof json.vocalStartSeconds === 'number'
            ? json.vocalStartSeconds
            : beatAnalysis.vocalStartSeconds,
        detectedLanguage: json.detectedLanguage || langMeta.detectedLanguage,
        isChichewa: Boolean(json.isChichewa || langMeta.isChichewa),
        bpm: beatAnalysis.bpm,
        method: json.method || 'audio_beat_ai',
      };
    }

    return fallbackResult;
  } catch {
    return fallbackResult;
  } finally {
    window.clearTimeout(timeoutId);
    params.signal?.removeEventListener('abort', onAbort);
  }
}

async function fetchFromLrclib(
  track: Track,
  signal?: AbortSignal
): Promise<string | null> {
  const cleanTitle = cleanQueryTitle(track.title);
  const rawCleanArtist = cleanQueryArtist(track.artistName || '');
  const isGenericArtist =
    !rawCleanArtist || /^(?:unknown|unknown artist|various artists|n\/a|none)$/i.test(rawCleanArtist);
  const cleanArtist = isGenericArtist ? '' : rawCleanArtist;
  if (!cleanTitle || cleanTitle.length < 2) return null;

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 4200);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    if (cleanArtist) {
      const params = new URLSearchParams({
        artist_name: cleanArtist,
        track_name: cleanTitle,
      });
      if (track.durationSeconds && track.durationSeconds > 0) {
        params.set('duration', String(Math.round(track.durationSeconds)));
      }

      const res = await fetch(`https://lrclib.net/api/get?${params.toString()}`, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });

      if (res.ok) {
        const data = (await res.json()) as {
          syncedLyrics?: string | null;
          plainLyrics?: string | null;
        };
        if (data.syncedLyrics?.trim()) return data.syncedLyrics.trim();
        if (data.plainLyrics?.trim()) return data.plainLyrics.trim();
      }
    }

    if (controller.signal.aborted) return null;

    const searchQueries = cleanArtist
      ? [`${cleanArtist} ${cleanTitle}`, cleanTitle]
      : [cleanTitle];

    for (const qVal of searchQueries) {
      const searchParams = new URLSearchParams({ q: qVal });
      const searchRes = await fetch(`https://lrclib.net/api/search?${searchParams.toString()}`, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });

      if (!searchRes.ok) continue;
      const list = (await searchRes.json()) as Array<{
        trackName?: string;
        artistName?: string;
        duration?: number;
        syncedLyrics?: string | null;
        plainLyrics?: string | null;
      }>;

      if (!Array.isArray(list) || list.length === 0) continue;

      const targetTitleLower = cleanTitle.toLowerCase();
      const targetArtistLower = cleanArtist.toLowerCase();

      const scored = list
        .filter((item) => Boolean(item.syncedLyrics?.trim() || item.plainLyrics?.trim()))
        .map((item) => {
          const itemTitle = (item.trackName || '').toLowerCase();
          const itemArtist = (item.artistName || '').toLowerCase();
          let score = 0;
          if (item.syncedLyrics?.trim()) score += 40;
          else if (item.plainLyrics?.trim()) score += 15;
          if (itemTitle === targetTitleLower) score += 35;
          else if (itemTitle.includes(targetTitleLower) || targetTitleLower.includes(itemTitle)) score += 18;
          if (targetArtistLower && (itemArtist.includes(targetArtistLower) || targetArtistLower.includes(itemArtist))) {
            score += 25;
          }
          if (
            track.durationSeconds > 0 &&
            typeof item.duration === 'number' &&
            Math.abs(item.duration - track.durationSeconds) <= 6
          ) {
            score += 15;
          }
          return { item, score };
        })
        .sort((a, b) => b.score - a.score);

      const minScore = cleanArtist ? 35 : 48;
      const best = scored[0];
      if (best && best.score >= minScore) {
        return best.item.syncedLyrics?.trim() || best.item.plainLyrics?.trim() || null;
      }
    }

    return null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onAbort);
  }
}

async function resolveFromBackend(
  track: Track,
  signal?: AbortSignal
): Promise<{
  rawLyrics: string;
  source: LyricsSource;
} | null> {
  try {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 5_500);
    const onAbort = () => controller.abort();
    signal?.addEventListener('abort', onAbort, { once: true });

    try {
      const res = await fetch('/api/lyrics/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trackId: track.id,
          title: track.title,
          artistName: track.artistName,
          durationSeconds: track.durationSeconds,
        }),
        signal: controller.signal,
      });
      if (!res.ok) return null;
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (!contentType.includes('application/json')) return null;
      const json = (await res.json()) as {
        ok?: boolean;
        found?: boolean;
        rawLyrics?: string;
        source?: LyricsSource;
      };
      if (json.ok && json.found && json.rawLyrics?.trim()) {
        return {
          rawLyrics: json.rawLyrics.trim(),
          source: json.source || 'lrclib',
        };
      }
      return null;
    } finally {
      window.clearTimeout(timeoutId);
      signal?.removeEventListener('abort', onAbort);
    }
  } catch {
    return null;
  }
}

const inFlightLyricsRequests = new Map<string, Promise<ResolvedTrackLyrics>>();

/**
 * Synchronously resolves locally embedded or cached lyrics in 0ms so the player
 * can display lyrics immediately while async beat-sync or remote fetch completes.
 */
export function getInstantCachedTrackLyrics(track?: Track | null): ResolvedTrackLyrics | null {
  if (!track?.id) return null;
  const localRaw = (track.lyrics || '').trim();
  const localParsed = parseLrc(localRaw);

  if (localParsed.isSynced) {
    return buildResult(track.id, localRaw, 'track');
  }

  const cached = getCachedEntry(track.id);
  if (cached && cached.source !== 'none' && cached.rawLyrics) {
    return buildResult(track.id, cached.rawLyrics, cached.source, {
      detectedLanguage: cached.detectedLanguage,
      isChichewa: cached.isChichewa,
    });
  }

  if (localParsed.hasLyrics) {
    return buildResult(track.id, localRaw, 'track');
  }

  return null;
}

async function resolveTrackLyricsInternal(
  track: Track,
  options?: { forceRefresh?: boolean; signal?: AbortSignal }
): Promise<ResolvedTrackLyrics> {
  const localRaw = (track.lyrics || '').trim();
  const localParsed = parseLrc(localRaw);

  if (localParsed.isSynced && !options?.forceRefresh) {
    writeLocalCache(track.id, { rawLyrics: localRaw, source: 'track', cachedAt: Date.now() });
    return buildResult(track.id, localRaw, 'track');
  }

  if (!options?.forceRefresh) {
    const cached = getCachedEntry(track.id);
    if (cached) {
      if (cached.source !== 'none' && cached.rawLyrics) {
        return buildResult(track.id, cached.rawLyrics, cached.source, {
          detectedLanguage: cached.detectedLanguage,
          isChichewa: cached.isChichewa,
        });
      }
      if (!localParsed.hasLyrics) {
        return buildResult(track.id, '', 'none');
      }
    }
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    if (localParsed.hasLyrics) {
      if (!localParsed.isSynced && track.audioUrl) {
        try {
          const synced = await syncArtistLyricsToBeat({
            lyrics: localRaw,
            audioUrl: track.audioUrl,
            title: track.title,
            artistName: track.artistName,
            durationSeconds: track.durationSeconds,
            signal: options?.signal,
          });
          writeLocalCache(track.id, {
            rawLyrics: synced.rawLyrics,
            source: 'beat_sync',
            detectedLanguage: synced.detectedLanguage,
            isChichewa: synced.isChichewa,
            cachedAt: Date.now(),
          });
          return buildResult(track.id, synced.rawLyrics, 'beat_sync', {
            detectedLanguage: synced.detectedLanguage,
            isChichewa: synced.isChichewa,
          });
        } catch {
          // Fall back to plain artist lyrics below
        }
      }
      return buildResult(track.id, localRaw, 'track');
    }
    return buildResult(track.id, '', 'none');
  }

  // Check Firestore live document first so artist-written lyrics / synced LRC arrive immediately
  let firestoreRaw = '';
  try {
    const snap = await getDoc(doc(db, 'tracks', track.id));
    if (options?.signal?.aborted) {
      return buildResult(track.id, localRaw, localParsed.hasLyrics ? 'track' : 'none');
    }
    if (snap.exists()) {
      firestoreRaw = String((snap.data() as { lyrics?: unknown })?.lyrics || '').trim();
      const fsParsed = parseLrc(firestoreRaw);
      if (fsParsed.isSynced) {
        writeLocalCache(track.id, { rawLyrics: firestoreRaw, source: 'firestore', cachedAt: Date.now() });
        return buildResult(track.id, firestoreRaw, 'firestore');
      }
    }
  } catch {
    // Offline or Firestore read blocked — continue cleanly
  }

  if (options?.signal?.aborted) {
    return buildResult(track.id, localRaw, localParsed.hasLyrics ? 'track' : 'none');
  }

  // If the artist/admin already provided untimed lyrics (Chichewa or any language),
  // detect where the beat & vocals start and sync their exact words cleanly!
  const artistWrittenLyrics = firestoreRaw || localRaw;
  if (artistWrittenLyrics && parseLrc(artistWrittenLyrics).hasLyrics) {
    if (track.audioUrl) {
      try {
        const synced = await syncArtistLyricsToBeat({
          lyrics: artistWrittenLyrics,
          audioUrl: track.audioUrl,
          title: track.title,
          artistName: track.artistName,
          durationSeconds: track.durationSeconds,
          signal: options?.signal,
        });
        writeLocalCache(track.id, {
          rawLyrics: synced.rawLyrics,
          source: 'beat_sync',
          detectedLanguage: synced.detectedLanguage,
          isChichewa: synced.isChichewa,
          cachedAt: Date.now(),
        });
        return buildResult(track.id, synced.rawLyrics, 'beat_sync', {
          detectedLanguage: synced.detectedLanguage,
          isChichewa: synced.isChichewa,
        });
      } catch {
        // Return plain artist text if sync aborts
      }
    }
    const source: LyricsSource = firestoreRaw ? 'firestore' : 'track';
    writeLocalCache(track.id, { rawLyrics: artistWrittenLyrics, source, cachedAt: Date.now() });
    return buildResult(track.id, artistWrittenLyrics, source);
  }

  // Run external LRCLIB + backend resolver concurrently to cut wait latency
  const [externalLyrics, serverHit] = await Promise.all([
    fetchFromLrclib(track, options?.signal).catch(() => null),
    resolveFromBackend(track, options?.signal).catch(() => null),
  ]);

  if (externalLyrics && parseLrc(externalLyrics).isSynced) {
    writeLocalCache(track.id, { rawLyrics: externalLyrics, source: 'lrclib', cachedAt: Date.now() });
    return buildResult(track.id, externalLyrics, 'lrclib');
  }

  if (serverHit && parseLrc(serverHit.rawLyrics).isSynced) {
    writeLocalCache(track.id, {
      rawLyrics: serverHit.rawLyrics,
      source: serverHit.source,
      cachedAt: Date.now(),
    });
    return buildResult(track.id, serverHit.rawLyrics, serverHit.source);
  }

  if (externalLyrics) {
    writeLocalCache(track.id, { rawLyrics: externalLyrics, source: 'lrclib', cachedAt: Date.now() });
    return buildResult(track.id, externalLyrics, 'lrclib');
  }

  if (serverHit) {
    writeLocalCache(track.id, {
      rawLyrics: serverHit.rawLyrics,
      source: serverHit.source,
      cachedAt: Date.now(),
    });
    return buildResult(track.id, serverHit.rawLyrics, serverHit.source);
  }

  writeLocalCache(track.id, { rawLyrics: '', source: 'none', cachedAt: Date.now() });
  return buildResult(track.id, '', 'none');
}

export async function fetchTrackLyrics(
  track: Track,
  options?: { forceRefresh?: boolean; signal?: AbortSignal }
): Promise<ResolvedTrackLyrics> {
  if (!options?.forceRefresh) {
    const existing = inFlightLyricsRequests.get(track.id);
    if (existing) {
      return existing;
    }
  }

  const request = resolveTrackLyricsInternal(track, options).finally(() => {
    if (inFlightLyricsRequests.get(track.id) === request) {
      inFlightLyricsRequests.delete(track.id);
    }
  });

  if (!options?.forceRefresh) {
    inFlightLyricsRequests.set(track.id, request);
  }

  return request;
}

export function prefetchTrendingLyrics(tracks: Track[]): void {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  const candidates = tracks.filter((t) => t && t.title).slice(0, 3);
  candidates.forEach((track, idx) => {
    window.setTimeout(() => {
      void fetchTrackLyrics(track).catch(() => {});
    }, 350 * (idx + 1));
  });
}
