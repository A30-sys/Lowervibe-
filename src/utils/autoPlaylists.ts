import { matchesLocationFilter } from '../data/regions';
import { Playlist, Track } from '../types';
import { formatTotalDuration, isLocalOfflineTrack, sumTracksDurationSeconds } from './formatters';
import { normalizeGenreCategory } from './genreCategories';

export interface AutoPlaylistEntry {
  playlist: Playlist;
  tracks: Track[];
  subtitle: string;
  tag: string;
  runtimeLabel: string;
}

/**
 * Generates curated, living LOWERVIBE playlists automatically from the real catalog.
 * Excludes local offline device tracks and never leaks raw song counts.
 */
export function buildLowervibeAutoPlaylists(options: {
  tracks: Track[];
  selectedCountry?: string;
  detectedCity?: string;
  likedTrackIds?: string[];
  recentTrackIds?: string[];
  language?: string;
}): AutoPlaylistEntry[] {
  const {
    tracks,
    selectedCountry = 'Malawi',
    detectedCity,
    likedTrackIds = [],
    recentTrackIds = [],
    language = 'en',
  } = options;
  const isNy = language === 'ny';

  const catalog = tracks.filter(
    (tr) =>
      tr &&
      tr.id &&
      tr.title &&
      !isLocalOfflineTrack(tr) &&
      !tr.isDraft &&
      !tr.isDeranked &&
      (!tr.moderationStatus ||
        tr.moderationStatus === 'published' ||
        tr.moderationStatus === 'approved')
  );

  if (catalog.length === 0) return [];

  const nowHour = new Date().getHours();
  const likedSet = new Set(likedTrackIds);
  const recentSet = new Set(recentTrackIds);

  const makeEntry = (
    id: string,
    name: string,
    description: string,
    subtitle: string,
    tag: string,
    genre: string,
    region: string,
    selected: Track[]
  ): AutoPlaylistEntry | null => {
    const unique: Track[] = [];
    const seen = new Set<string>();
    for (const tr of selected) {
      if (!tr || seen.has(tr.id)) continue;
      seen.add(tr.id);
      unique.push(tr);
    }
    if (unique.length < 2) return null;

    const totalSec = sumTracksDurationSeconds(unique);
    const runtimeLabel = formatTotalDuration(totalSec, true);

    return {
      playlist: {
        id: `lv-auto-${id}`,
        name,
        description,
        trackIds: unique.map((t) => t.id),
        coverArt: unique[0]?.coverArt,
        genre,
        region,
        country: region,
        isPublic: true,
        isSystemAuto: true,
        createdBy: 'lowervibe-media-house',
        creatorName: 'LOWERVIBE',
        createdAt: new Date().toISOString(),
        plays: unique.reduce((acc, t) => acc + (t.plays || 0), 0),
        likes: unique.reduce((acc, t) => acc + (t.likes || 0), 0),
      } as Playlist,
      tracks: unique,
      subtitle,
      tag,
      runtimeLabel,
    };
  };

  const results: AutoPlaylistEntry[] = [];

  // 1. Time-of-day vibe mix
  const sessionTitle =
    nowHour >= 5 && nowHour < 12
      ? isNy
        ? "Kuwala kwa M'mawa"
        : 'LOWERVIBE Morning Pulse'
      : nowHour >= 12 && nowHour < 18
      ? isNy
        ? 'Mzere wa Masana'
        : 'LOWERVIBE Midday Flow'
      : isNy
      ? 'Nyimbo za Usiku'
      : 'LOWERVIBE Night Drive';

  const sessionDesc = isNy
    ? 'Mndandanda wodzipangira wokha kuchokera ku LOWERVIBE malinga ndi nthawi ya tsiku.'
    : 'Automatically curated by LOWERVIBE to match the energy of this hour.';

  const byScore = [...catalog].sort((a, b) => {
    const aBoost = (likedSet.has(a.id) ? 35 : 0) + (recentSet.has(a.id) ? 12 : 0);
    const bBoost = (likedSet.has(b.id) ? 35 : 0) + (recentSet.has(b.id) ? 12 : 0);
    return (b.plays || 0) + bBoost - ((a.plays || 0) + aBoost);
  });

  const sessionEntry = makeEntry(
    'moment',
    sessionTitle,
    sessionDesc,
    isNy ? 'Zosankhidwa zokha · tsopano' : 'Auto-curated · Right now',
    isNy ? 'Nthawi Yino' : 'Live Vibe',
    'Mixed',
    selectedCountry || 'Africa',
    byScore.slice(0, 14)
  );
  if (sessionEntry) results.push(sessionEntry);

  // 2. Fresh Drops (newest releases)
  const newest = [...catalog]
    .sort(
      (a, b) =>
        new Date(b.releaseDate || b.createdAt || 0).getTime() -
        new Date(a.releaseDate || a.createdAt || 0).getTime()
    )
    .slice(0, 12);
  const freshEntry = makeEntry(
    'fresh',
    isNy ? 'Zatsopano pa LOWERVIBE' : 'Fresh Drops Radar',
    isNy
      ? 'Nyimbo zatsopano zomwe zangotulutsidwa kumene pa LOWERVIBE.'
      : 'Automatically updated with the latest approved releases on LOWERVIBE.',
    isNy ? 'Zangotuluka kumene' : 'Latest releases',
    isNy ? 'Zatsopano' : 'Fresh',
    'New Releases',
    'Africa',
    newest
  );
  if (freshEntry) results.push(freshEntry);

  // 3. Location-aware mix (real GPS city or selected country)
  const locationLabel = detectedCity || (selectedCountry && selectedCountry !== 'Global' ? selectedCountry : '');
  if (locationLabel) {
    const regionTarget = selectedCountry && selectedCountry !== 'Global' ? selectedCountry : 'Malawi';
    const localTracks = catalog
      .filter((t) => matchesLocationFilter(t.region, regionTarget))
      .sort((a, b) => (b.plays || 0) + (b.likes || 0) * 3 - ((a.plays || 0) + (a.likes || 0) * 3))
      .slice(0, 12);
    const localEntry = makeEntry(
      'local',
      isNy ? `Zokonda ku ${locationLabel}` : `Sounds Around ${locationLabel}`,
      isNy
        ? `Nyimbo zotchuka zopangidwa m’derali ndi oimba a ku ${regionTarget}.`
        : `Auto-built regional rotation highlighting standout voices for ${locationLabel}.`,
      isNy ? `M’dera la ${locationLabel}` : `Local rotation · ${locationLabel}`,
      isNy ? 'Dera Lanu' : 'Near You',
      'Regional',
      regionTarget,
      localTracks
    );
    if (localEntry) results.push(localEntry);
  }

  // 4. Heavy Rotation / Most Played
  const topPlayed = [...catalog]
    .sort((a, b) => (b.plays || 0) * 2 + (b.likes || 0) * 4 - ((a.plays || 0) * 2 + (a.likes || 0) * 4))
    .slice(0, 15);
  const topEntry = makeEntry(
    'heavy-rotation',
    isNy ? 'Zomwe Zimamveka Kwambiri' : 'LOWERVIBE Heavy Rotation',
    isNy
      ? 'Nyimbo zomwe anthu akusewera kwambiri pa LOWERVIBE tsopano.'
      : 'The strongest replay rotation across the platform, refreshed automatically.',
    isNy ? 'Zotchuka kwambiri' : 'Most replayed',
    isNy ? 'Zotchuka' : 'Charts',
    'Trending',
    'Africa',
    topPlayed
  );
  if (topEntry) results.push(topEntry);

  // 5. Top Genre Automatic Mixes (up to 2 strongest genres)
  const genreBuckets = new Map<string, Track[]>();
  for (const tr of catalog) {
    const g = normalizeGenreCategory(tr.genre);
    if (!g || g === 'Other') continue;
    const arr = genreBuckets.get(g) || [];
    arr.push(tr);
    genreBuckets.set(g, arr);
  }

  const topGenres = Array.from(genreBuckets.entries())
    .filter(([, list]) => list.length >= 3)
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 2);

  for (const [genreName, list] of topGenres) {
    const sorted = [...list]
      .sort((a, b) => (b.plays || 0) + (b.likes || 0) * 3 - ((a.plays || 0) + (a.likes || 0) * 3))
      .slice(0, 12);
    const slug = genreName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const genreEntry = makeEntry(
      `genre-${slug}`,
      isNy ? `Mndandanda wa ${genreName}` : `${genreName} Essentials`,
      isNy
        ? `Nyimbo zapamwamba za ${genreName} zosonkhanitsidwa zokha ndi LOWERVIBE.`
        : `Signature ${genreName} sessions selected automatically from the live catalog.`,
      isNy ? `Mtundu wa ${genreName}` : `${genreName} mix`,
      genreName,
      genreName,
      'Africa',
      sorted
    );
    if (genreEntry) results.push(genreEntry);
  }

  // 6. Discovery Mix (less-played gems so every artist shines)
  const gems = [...catalog]
    .sort((a, b) => (a.plays || 0) - (b.plays || 0))
    .slice(0, 12);
  const gemEntry = makeEntry(
    'hidden-gems',
    isNy ? 'Nyenyezi Zotulukira' : 'Rising Voices Discovery',
    isNy
      ? 'Pezani oimba atsopano ndi nyimbo zomwe simunamve kale pa LOWERVIBE.'
      : 'Automatically surfaces emerging independent voices waiting for your ears.',
    isNy ? 'Oimba atsopano' : 'Emerging artists',
    isNy ? 'Kuzindikira' : 'Discovery',
    'Discovery',
    'Africa',
    gems
  );
  if (gemEntry) results.push(gemEntry);

  return results;
}
