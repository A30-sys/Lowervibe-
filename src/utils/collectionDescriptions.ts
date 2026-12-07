import { Album, Playlist, Track } from '../types';
import { translateGenreCategory } from './genreCategories';

export interface CollectionAnalysis {
  primaryReason: string;
  catalogBreakdown: string;
  totalDurationSeconds: number;
  artistNames: string[];
  topGenres: string[];
  topMoods: string[];
  regions: string[];
  bpmRange: { min: number; max: number } | null;
  totalPlays: number;
}

export function analyzeCollectionForDisplay(params: {
  kind: 'playlist' | 'album' | 'mix';
  title: string;
  tracks: Track[];
  playlist?: Playlist;
  album?: Album;
  language: 'en' | 'ny';
  mixFocus?: 'morning_freshup' | 'night_session' | 'genre';
}): CollectionAnalysis {
  const { kind, title, tracks, playlist, album, language, mixFocus } = params;
  const isNy = language === 'ny';

  const totalDurationSeconds = tracks.reduce(
    (sum, tr) => sum + Math.max(0, Number(tr.durationSeconds || tr.metadata?.Duration || 0)),
    0
  );
  const totalPlays = tracks.reduce((sum, tr) => sum + Math.max(0, Number(tr.plays || 0)), 0);

  const artistNames = Array.from(
    new Set(tracks.map((tr) => (tr.artistName || '').trim()).filter(Boolean))
  );

  const genreCounts = new Map<string, number>();
  const moodCounts = new Map<string, number>();
  const regionCounts = new Map<string, number>();
  const bpms: number[] = [];

  for (const tr of tracks) {
    if (tr.genre) {
      const g = translateGenreCategory(tr.genre.trim(), language);
      genreCounts.set(g, (genreCounts.get(g) || 0) + 1);
    }
    if (tr.mood) {
      const m = tr.mood.trim();
      moodCounts.set(m, (moodCounts.get(m) || 0) + 1);
    }
    if (tr.region && tr.region !== 'Global') {
      const r = tr.region.trim();
      regionCounts.set(r, (regionCounts.get(r) || 0) + 1);
    }
    if (tr.bpm && tr.bpm > 0) {
      bpms.push(Math.round(tr.bpm));
    }
  }

  const topGenres = Array.from(genreCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([name]) => name)
    .slice(0, 3);

  const topMoods = Array.from(moodCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([name]) => name)
    .slice(0, 2);

  const regions = Array.from(regionCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([name]) => name)
    .slice(0, 3);

  const bpmRange =
    bpms.length > 0 ? { min: Math.min(...bpms), max: Math.max(...bpms) } : null;

  const authoredDescription = (playlist?.description || album?.description || '').trim();
  const isGenericAutoDesc =
    authoredDescription.startsWith('Community playlist in ') ||
    authoredDescription === '';

  const genrePhrase =
    topGenres.length > 0
      ? topGenres.join(', ')
      : playlist?.genre
      ? translateGenreCategory(playlist.genre, language)
      : album?.genre
      ? translateGenreCategory(album.genre, language)
      : isNy
      ? 'mitundu yosiyanasiyana'
      : 'independent African sounds';

  const artistPhrase =
    artistNames.length === 0
      ? ''
      : artistNames.length === 1
      ? artistNames[0]
      : artistNames.length === 2
      ? `${artistNames[0]} & ${artistNames[1]}`
      : isNy
      ? `${artistNames[0]}, ${artistNames[1]} ndi ena ${artistNames.length - 2}`
      : `${artistNames[0]}, ${artistNames[1]} & ${artistNames.length - 2} more`;

  const regionPhrase =
    regions.length > 0
      ? regions.join(', ')
      : playlist?.country || playlist?.region || album?.region || '';

  const tempoPhrase = bpmRange
    ? bpmRange.min === bpmRange.max
      ? `${bpmRange.min} BPM`
      : `${bpmRange.min}–${bpmRange.max} BPM`
    : '';

  let primaryReason = authoredDescription;
  if (isGenericAutoDesc) {
    if (kind === 'album' && album) {
      const releaseKind =
        album.albumType === 'ep'
          ? 'EP'
          : album.albumType === 'mixtape'
          ? 'Mixtape'
          : isNy
          ? 'Alubamu'
          : 'Album';
      primaryReason = isNy
        ? `${releaseKind} ya ${album.artistName} yosonkhanitsa nyimbo ${tracks.length} za ${genrePhrase}${regionPhrase ? ` kuchokera ku ${regionPhrase}` : ''}${topMoods.length > 0 ? ` zokhala ndi mphamvu ya ${topMoods.join(', ')}` : ''}.`
        : `${releaseKind} by ${album.artistName} bringing together ${tracks.length} ${genrePhrase} tracks${regionPhrase ? ` rooted in ${regionPhrase}` : ''}${topMoods.length > 0 ? ` with a ${topMoods.join(' & ').toLowerCase()} atmosphere` : ''}.`;
    } else if (kind === 'mix') {
      if (mixFocus === 'night_session') {
        primaryReason = isNy
          ? `Mndandanda wa Night Session wokonzedwa okha usiku kuchokera ku nyimbo ${tracks.length} zofewa za ${genrePhrase}${tempoPhrase ? ` (${tempoPhrase})` : ''} za ${artistPhrase || 'oimba a pa LOWERVIBE'}.`
          : `Built specifically for Night Session listening by grouping ${tracks.length} lower-tempo ${genrePhrase} tracks${tempoPhrase ? ` (${tempoPhrase})` : ''} from ${artistPhrase || 'independent artists'} so late-night playback stays calm until morning freshup.`;
      } else if (mixFocus === 'morning_freshup') {
        primaryReason = isNy
          ? `Mndandanda wa Morning Freshup womwe umasonkhanitsa nyimbo ${tracks.length} zolimbikitsa za ${genrePhrase}${tempoPhrase ? ` (${tempoPhrase})` : ''} kuti uyambitse tsiku ndi mphamvu.`
          : `Created for Morning Freshup & Launch Hours from ${tracks.length} high-energy ${genrePhrase} tracks${tempoPhrase ? ` (${tempoPhrase})` : ''} by ${artistPhrase || 'independent creators'} to start your day fresh.`;
      } else {
        primaryReason = isNy
          ? `Zosonkhanitsa za ${title} zomwe zimabweretsa pamodzi nyimbo ${tracks.length} zapamwamba za ${genrePhrase} kuchokera kwa ${artistPhrase || 'oimba osiyanasiyana'}.`
          : `Dynamically grouped from real catalog plays to showcase ${tracks.length} ${genrePhrase} songs across ${artistPhrase || 'multiple independent artists'}.`;
      }
    } else {
      const creatorLabel = playlist?.creatorName || (isNy ? 'Womvera wa LOWERVIBE' : 'LOWERVIBE curator');
      if (tracks.length === 0) {
        primaryReason = isNy
          ? `Mndandanda wa "${title}" wopangidwa ndi ${creatorLabel} wa nyimbo za ${genrePhrase}${regionPhrase ? ` (${regionPhrase})` : ''}.`
          : `Curated by ${creatorLabel} as a dedicated space for ${genrePhrase}${regionPhrase ? ` tracks from ${regionPhrase}` : ' tracks'}.`;
      } else {
        primaryReason = isNy
          ? `Mndandandawu udapangidwa ndi ${creatorLabel} kuti usonkhanitse nyimbo ${tracks.length} za ${genrePhrase} zochokera kwa ${artistPhrase || 'oimba osiyanasiyana'}${regionPhrase ? ` za ku ${regionPhrase}` : ''}${tempoPhrase ? ` pa liwiro la ${tempoPhrase}` : ''}.`
          : `Curated by ${creatorLabel} to connect ${tracks.length} ${genrePhrase} songs across ${artistPhrase || 'independent artists'}${regionPhrase ? ` from ${regionPhrase}` : ''}${tempoPhrase ? ` (${tempoPhrase})` : ''} for seamless listening.`;
      }
    }
  }

  const runtimeMinutes = Math.max(1, Math.round(totalDurationSeconds / 60));
  const detailBits: string[] = [];
  if (tracks.length > 0) {
    detailBits.push(
      isNy
        ? `Nyimbo ${tracks.length} (${runtimeMinutes} mphindi)`
        : `${tracks.length} track${tracks.length === 1 ? '' : 's'} · ${runtimeMinutes} min total`
    );
  }
  if (artistNames.length > 1) {
    detailBits.push(
      isNy
        ? `Oimba ${artistNames.length} opatsirana zithunzi`
        : `${artistNames.length} contributing artists`
    );
  }
  if (topMoods.length > 0) {
    detailBits.push(`${isNy ? 'Maganizo' : 'Mood'}: ${topMoods.join(', ')}`);
  }
  if (tempoPhrase) {
    detailBits.push(tempoPhrase);
  }
  if (regionPhrase) {
    detailBits.push(regionPhrase);
  }

  return {
    primaryReason,
    catalogBreakdown: detailBits.join(' · '),
    totalDurationSeconds,
    artistNames,
    topGenres,
    topMoods,
    regions,
    bpmRange,
    totalPlays,
  };
}
