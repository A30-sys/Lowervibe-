import {
  CheckCircle2,
  Download,
  FolderPlus,
  Globe,
  Heart,
  Info,
  ListMusic,
  Loader2,
  Lock,
  Pencil,
  Play,
  Plus,
  TrendingUp,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useAudio } from '../context/AudioContext';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useRouter } from '../context/RouterContext';
import { useToast } from '../context/ToastContext';
import { matchesLocationFilter } from '../data/regions';
import { getOfflineCacheStats } from '../services/audioStorage';
import { getSavedDetectedLocation } from '../services/locationService';
import { Playlist, Track } from '../types';
import { DEFAULT_ARTWORK_SVG } from '../utils/artworkFallback';
import { buildLowervibeAutoPlaylists } from '../utils/autoPlaylists';
import { analyzeCollectionForDisplay } from '../utils/collectionDescriptions';
import { formatTotalDuration, sumTracksDurationSeconds } from '../utils/formatters';
import { triggerHaptic } from '../utils/haptics';
import { TrackRow } from './TrackRow';
import { CatalogRuntimeBadge } from './common/CatalogRuntimeBadge';
import { CollectionOptionsMenu } from './common/CollectionOptionsMenu';
import { GenreSelectOrCustom } from './common/GenreSelectOrCustom';
import {
  ContributingArtworkStrip,
  PlaylistArtworkCollage,
} from './common/PlaylistArtworkCollage';
import { RegionSelect } from './common/RegionSelect';

export const PlaylistsView: React.FC = () => {
  const {
    tracks,
    playTrackList,
    addToQueue,
    playNextInQueue,
    playlists,
    selectedCountry,
    createPublicPlaylist,
    updatePublicPlaylist,
    deletePublicPlaylist,
    toggleLikePlaylist,
    recordPlaylistPlay,
    upsertGenre,
    activeBatchDownload,
    downloadPlaylistOffline,
    removeTracksOfflineBatch,
  } = useAudio();
  const { currentUser, createPlaylist } = useAuth();
  const { language, t } = useLanguage();
  const { searchParams } = useRouter();
  const { showToast } = useToast();
  const isNy = language === 'ny';

  const [cachedTrackIds, setCachedTrackIds] = useState<Set<string>>(() => new Set());
  const requestedPlaylistId = searchParams.get('id');

  useEffect(() => {
    const syncCached = async () => {
      const stats = await getOfflineCacheStats();
      setCachedTrackIds(new Set(stats.entries.map((e) => e.trackId)));
    };
    void syncCached();
    window.addEventListener('lowervibe:offline-cache-changed', syncCached);
    return () => window.removeEventListener('lowervibe:offline-cache-changed', syncCached);
  }, []);

  // Automatic LOWERVIBE curated mixes generated directly from the live catalog
  const detectedLocation = useMemo(() => getSavedDetectedLocation(), [selectedCountry]);
  const autoPlaylists = useMemo(
    () =>
      buildLowervibeAutoPlaylists({
        tracks,
        selectedCountry,
        detectedCity: detectedLocation?.city,
        likedTrackIds: currentUser?.likedTrackIds,
        language,
      }),
    [tracks, selectedCountry, detectedLocation?.city, currentUser?.likedTrackIds, language]
  );

  // Deduplicated live playlists (Auto + Firestore public + current user's personal playlists)
  const allPlaylists: Playlist[] = useMemo(() => {
    const map = new Map<string, Playlist>();
    autoPlaylists.forEach((entry) => {
      if (entry.playlist?.id) map.set(entry.playlist.id, entry.playlist);
    });
    playlists.forEach((p) => {
      if (p?.id) map.set(p.id, p);
    });
    (currentUser?.playlists || []).forEach((p) => {
      if (p?.id && !map.has(p.id)) {
        map.set(p.id, p);
      }
    });
    return Array.from(map.values());
  }, [autoPlaylists, playlists, currentUser?.playlists]);

  const [locationScope, setLocationScope] = useState<'local' | 'global'>(() =>
    selectedCountry && selectedCountry !== 'Global' ? 'local' : 'global'
  );
  const [genreFilter, setGenreFilter] = useState<string>('all');
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(
    requestedPlaylistId
  );
  const [isCreating, setIsCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newGenre, setNewGenre] = useState('Afro Chillout');
  const [newCountry, setNewCountry] = useState(() =>
    selectedCountry && selectedCountry !== 'Global'
      ? selectedCountry
      : currentUser?.country || 'Malawi'
  );
  const [newIsPublic, setNewIsPublic] = useState(true);

  const [isEditingSelectedDesc, setIsEditingSelectedDesc] = useState(false);
  const [draftSelectedDesc, setDraftSelectedDesc] = useState('');
  const [isSavingDesc, setIsSavingDesc] = useState(false);

  useEffect(() => {
    if (requestedPlaylistId) {
      setSelectedPlaylistId(requestedPlaylistId);
    }
  }, [requestedPlaylistId]);

  useEffect(() => {
    if (selectedCountry && selectedCountry !== 'Global') {
      setNewCountry(selectedCountry);
    }
  }, [selectedCountry]);

  // Dynamic genre chips derived from actual playlists + tracks
  const genreChips = useMemo(() => {
    const counts = new Map<string, number>();
    allPlaylists.forEach((p) => {
      if (p.genre) {
        const g = p.genre.trim();
        counts.set(
          g,
          (counts.get(g) || 0) + Math.max(1, (p.plays || 0) + (p.likes || 0) * 5)
        );
      }
    });
    tracks.forEach((tr) => {
      if (tr.genre && !tr.isDraft && !tr.isDeranked) {
        const g = tr.genre.trim();
        counts.set(g, (counts.get(g) || 0) + 1);
      }
    });
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([name]) => name);
  }, [allPlaylists, tracks]);

  const filteredAndSortedPlaylists = useMemo(() => {
    const filtered = allPlaylists.filter((pl) => {
      const matchesGenre =
        genreFilter === 'all' ||
        (pl.genre || '').toLowerCase() === genreFilter.toLowerCase();
      if (!matchesGenre) return false;

      if (locationScope === 'local' && selectedCountry && selectedCountry !== 'Global') {
        return matchesLocationFilter(pl.country || pl.region, selectedCountry);
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      const aLikes = Array.isArray(a.likedByUserIds) ? a.likedByUserIds.length : a.likes || 0;
      const bLikes = Array.isArray(b.likedByUserIds) ? b.likedByUserIds.length : b.likes || 0;
      const aScore = (a.plays || 0) + aLikes * 6;
      const bScore = (b.plays || 0) + bLikes * 6;
      return bScore - aScore;
    });
  }, [allPlaylists, genreFilter, locationScope, selectedCountry]);

  const selectedPlaylist = useMemo(() => {
    if (selectedPlaylistId) {
      const found = allPlaylists.find((p) => p.id === selectedPlaylistId);
      if (found) return found;
    }
    return filteredAndSortedPlaylists[0] || allPlaylists[0] || null;
  }, [selectedPlaylistId, allPlaylists, filteredAndSortedPlaylists]);

  const trackById = useMemo(() => new Map(tracks.map((tr) => [tr.id, tr])), [tracks]);

  const resolvePlaylistTracks = (pl: Playlist | null): Track[] => {
    if (!pl) return [];
    return (pl.trackIds || [])
      .map((id) => trackById.get(id))
      .filter((tr): tr is Track => Boolean(tr));
  };

  const currentPlTracks: Track[] = useMemo(
    () => resolvePlaylistTracks(selectedPlaylist),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedPlaylist, trackById]
  );

  const selectedAnalysis = useMemo(() => {
    if (!selectedPlaylist) return null;
    return analyzeCollectionForDisplay({
      kind: 'playlist',
      title: selectedPlaylist.name,
      tracks: currentPlTracks,
      playlist: selectedPlaylist,
      language,
    });
  }, [selectedPlaylist, currentPlTracks, language]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;

    const cleanGenre = newGenre.trim() || 'Mixed Vibes';
    const cleanCountry = newCountry.trim() || 'Global';
    await upsertGenre(cleanGenre, { region: cleanCountry });

    if (newIsPublic) {
      const created = await createPublicPlaylist({
        name: newTitle.trim(),
        description: newDesc.trim(),
        coverArt: tracks[0]?.coverArt || DEFAULT_ARTWORK_SVG,
        country: cleanCountry,
        genre: cleanGenre,
        isPublic: true,
      });
      setSelectedPlaylistId(created.id);
    } else if (currentUser) {
      const created = createPlaylist(
        newTitle.trim(),
        newDesc.trim(),
        tracks[0]?.coverArt || DEFAULT_ARTWORK_SVG,
        { country: cleanCountry, region: cleanCountry, genre: cleanGenre, isPublic: false }
      );
      setSelectedPlaylistId(created.id);
    }

    showToast(
      newIsPublic
        ? isNy
          ? 'Mndandanda wa aliyense watulutsidwa!'
          : 'Public playlist published!'
        : isNy
        ? 'Mndandanda wachinsinsi wasungidwa!'
        : 'Private playlist saved!'
    );
    setIsCreating(false);
    setNewTitle('');
    setNewDesc('');
  };

  const handlePlayAll = (pl: Playlist, plTracks: Track[]) => {
    if (plTracks.length > 0) {
      triggerHaptic('confirm');
      recordPlaylistPlay(pl.id);
      playTrackList(plTracks, 0);
      showToast(pl.name);
    }
  };

  const getPlaylistLikeCount = (pl: Playlist) =>
    Array.isArray(pl.likedByUserIds) ? new Set(pl.likedByUserIds).size : pl.likes || 0;

  const isPlaylistLikedByUser = (pl: Playlist) =>
    Boolean(
      currentUser &&
        Array.isArray(pl.likedByUserIds) &&
        pl.likedByUserIds.includes(currentUser.id)
    );

  const handleSaveSelectedDesc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlaylist) return;
    setIsSavingDesc(true);
    try {
      await updatePublicPlaylist(selectedPlaylist.id, {
        description: draftSelectedDesc.trim(),
      });
      setIsEditingSelectedDesc(false);
      showToast(isNy ? 'Cholinga cha mndandanda chasungidwa.' : 'Playlist reason updated.', 'success');
    } finally {
      setIsSavingDesc(false);
    }
  };

  return (
    <div className="space-y-8 animate-fadeIn pb-16">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-6 sm:p-8 rounded-3xl bg-[var(--surface)] border border-[var(--border)]">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-[var(--accent-text)] mb-1">
            <ListMusic className="w-4 h-4" />
            <span>{isNy ? 'Mindandanda ya Omvera' : 'Community & Creator Playlists'}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-[var(--text)] font-heading">
            {isNy ? 'Mindandanda & Nyimbo Zosonkhanitsidwa' : 'Playlists & Regional Soundscapes'}
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-1">
            {isNy
              ? 'Pangani mindandanda ndi cholinga chake chenicheni ndikuyigawana.'
              : 'Explore listener-made playlists, see why each collection exists, and customize queues.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsCreating(true)}
          className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-[var(--accent)] hover:brightness-95 text-[var(--accent-contrast)] font-bold text-xs transition shadow-md active:scale-95 shrink-0 self-start sm:self-auto cursor-pointer min-h-[44px]"
        >
          <Plus className="w-4 h-4" />
          <span>{isNy ? 'Pangani Mndandanda' : 'Create Playlist'}</span>
        </button>
      </div>

      {/* Location & Genre Trending Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setLocationScope('local')}
            className={`px-4 py-2 rounded-full text-xs font-bold flex items-center gap-1.5 transition cursor-pointer min-h-[44px] ${
              locationScope === 'local'
                ? 'bg-[var(--accent)] text-[var(--accent-contrast)] shadow'
                : 'bg-[var(--surface)] text-[var(--text-muted)] border border-[var(--border)] hover:text-[var(--text)]'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>
              {isNy ? 'Zikukwera ku' : 'Trending in'}{' '}
              {selectedCountry && selectedCountry !== 'Global' ? selectedCountry : 'Your Region'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setLocationScope('global')}
            className={`px-4 py-2 rounded-full text-xs font-bold flex items-center gap-1.5 transition cursor-pointer min-h-[44px] ${
              locationScope === 'global'
                ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                : 'bg-[var(--surface)] text-[var(--text-muted)] border border-[var(--border)] hover:text-[var(--text)]'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>{isNy ? 'Zikukwera Padziko Lonse' : 'Global Trending'}</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
          <button
            type="button"
            onClick={() => setGenreFilter('all')}
            className={`px-3.5 py-2 rounded-full text-xs font-bold whitespace-nowrap cursor-pointer transition min-h-[40px] ${
              genreFilter === 'all'
                ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                : 'bg-[var(--surface)] text-[var(--text-muted)] border border-[var(--border)] hover:text-[var(--text)]'
            }`}
          >
            {isNy ? 'Mitundu Yonse' : 'All Genres'}
          </button>
          {genreChips.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGenreFilter(g)}
              className={`px-3.5 py-2 rounded-full text-xs font-bold whitespace-nowrap cursor-pointer transition min-h-[40px] ${
                genreFilter === g
                  ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                  : 'bg-[var(--surface)] text-[var(--text-muted)] border border-[var(--border)] hover:text-[var(--text)]'
              }`}
            >
              {g}
            </button>
          ))}
        </div>
      </div>

      {/* Creation Form */}
      {isCreating && (
        <form
          onSubmit={handleCreate}
          className="p-5 sm:p-6 rounded-3xl bg-[var(--surface)] border border-[var(--accent)]/40 space-y-4 lv-fade-slide-up"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[var(--text)] font-heading flex items-center gap-2">
              <FolderPlus className="w-4 h-4 text-[var(--accent-text)]" />
              <span>{isNy ? 'Pangani Mndandanda Watsopano' : 'Create Playlist (Public or Private)'}</span>
            </h3>
            <button
              type="button"
              onClick={() => setIsCreating(false)}
              className="text-xs text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
            >
              {t('cancel', 'Cancel')}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              placeholder={isNy ? 'Dzina la mndandanda' : 'Playlist Title (e.g. Lilongwe Sunset Drive)'}
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className="px-3.5 py-2.5 bg-[var(--surface-2)] border border-[var(--border)] rounded-xl text-xs text-[var(--text)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
            />
            <input
              type="text"
              placeholder={
                isNy
                  ? 'Chifukwa chomwe munapangira mndandandawu'
                  : 'Real reason or mood behind this playlist (optional)'
              }
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              className="px-3.5 py-2.5 bg-[var(--surface-2)] border border-[var(--border)] rounded-xl text-xs text-[var(--text)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-mono text-[var(--text-muted)] block">
                {isNy ? 'Mtundu (Genre)' : 'Genre (or Custom Genre)'}
              </label>
              <GenreSelectOrCustom
                value={newGenre}
                onChange={setNewGenre}
                onCustomGenreCreated={(name) => upsertGenre(name, { region: newCountry })}
                className="w-full px-3.5 py-2.5 bg-[var(--surface-2)] border border-[var(--border)] rounded-xl text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-mono text-[var(--text-muted)] block">
                {isNy ? 'Dera / Dziko' : 'Region / Country'}
              </label>
              <RegionSelect
                value={newCountry}
                onChange={setNewCountry}
                includeGlobal={true}
                className="w-full px-3.5 py-2.5 bg-[var(--surface-2)] border border-[var(--border)] rounded-xl text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="flex items-center gap-2 text-xs text-[var(--text)] cursor-pointer">
              <input
                type="checkbox"
                checked={newIsPublic}
                onChange={(e) => setNewIsPublic(e.target.checked)}
                className="accent-[var(--accent)] rounded"
              />
              <span>
                {isNy
                  ? `Tulutsani kwa aliyense ku ${newCountry}`
                  : `Publish as Public Playlist (visible to listeners in ${newCountry})`}
              </span>
            </label>

            <button
              type="submit"
              disabled={!newTitle.trim()}
              className="px-6 py-2.5 rounded-full bg-[var(--accent)] hover:brightness-95 disabled:opacity-50 text-[var(--accent-contrast)] font-bold text-xs transition cursor-pointer min-h-[44px]"
            >
              {newIsPublic
                ? isNy
                  ? 'Tulutsani'
                  : 'Publish Playlist'
                : isNy
                ? 'Sungani Wachinsinsi'
                : 'Save Private Playlist'}
            </button>
          </div>
        </form>
      )}

      {/* LOWERVIBE Auto-Playlists (Built Automatically) */}
      {autoPlaylists.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold font-heading text-[var(--text)]">
                {isNy ? 'Mindandanda Yodzipangira ya LOWERVIBE' : 'Made for You · Auto-Playlists'}
              </h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                {isNy
                  ? 'Zimapangidwa zokha kuchokera ku nyimbo za pa LOWERVIBE.'
                  : 'Created automatically from live releases, genres, and your location.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {autoPlaylists.map((entry) => {
              const isSelectedAuto = selectedPlaylist?.id === entry.playlist.id;
              return (
                <div
                  key={entry.playlist.id}
                  onClick={() => {
                    triggerHaptic('tap');
                    setSelectedPlaylistId(entry.playlist.id);
                    setIsEditingSelectedDesc(false);
                  }}
                  className={`group p-3.5 rounded-2xl border flex items-center gap-3.5 cursor-pointer transition active:scale-[0.99] ${
                    isSelectedAuto
                      ? 'bg-[var(--surface-2)] border-[var(--accent)]/60 shadow-sm'
                      : 'bg-[var(--surface)] border-[var(--border)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="w-16 h-16 rounded-xl overflow-hidden shrink-0 border border-[var(--border)] bg-[var(--surface-2)]">
                    <PlaylistArtworkCollage
                      tracks={entry.tracks}
                      alt={entry.playlist.name}
                      className="w-full h-full"
                    />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--accent-text)] font-bold truncate">
                      {entry.tag}
                    </div>
                    <h3 className="text-xs sm:text-[13px] font-extrabold font-heading text-[var(--text)] truncate">
                      {entry.playlist.name}
                    </h3>
                    <CatalogRuntimeBadge
                      variant="inline"
                      totalSeconds={sumTracksDurationSeconds(entry.tracks)}
                    />
                  </div>
                  <button
                    type="button"
                    aria-label={`Play ${entry.playlist.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      triggerHaptic('confirm');
                      playTrackList(entry.tracks, 0);
                      showToast(
                        isNy ? `Ikuyimba ${entry.playlist.name}` : `Playing ${entry.playlist.name}`,
                        'success'
                      );
                    }}
                    className="w-11 h-11 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] flex items-center justify-center shrink-0 hover:brightness-95 active:scale-95 transition cursor-pointer shadow-sm"
                  >
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Two column layout: Left playlist cards, Right selected tracks */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Playlists Selector */}
        <div className="space-y-3">
          <h3 className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider font-heading">
            {isNy ? 'Mindandanda' : 'Playlists'}
          </h3>

          {filteredAndSortedPlaylists.length === 0 ? (
            <div className="p-6 rounded-2xl bg-[var(--surface)] border border-[var(--border)] text-center space-y-2 text-xs text-[var(--text-muted)]">
              <p>{isNy ? 'Palibe mindandanda pachosefera ichi.' : 'No playlists in this region/genre filter yet.'}</p>
              {locationScope === 'local' && (
                <button
                  type="button"
                  onClick={() => setLocationScope('global')}
                  className="text-[var(--accent-text)] font-bold hover:underline cursor-pointer"
                >
                  {isNy ? 'Onani mindandanda yonse' : 'Show Global Trending Playlists'}
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredAndSortedPlaylists.map((pl) => {
                const isSelected = selectedPlaylist?.id === pl.id;
                const isOwner = Boolean(currentUser && pl.createdBy === currentUser.id);
                const liked = isPlaylistLikedByUser(pl);
                const likeCount = getPlaylistLikeCount(pl);
                const plTracks = resolvePlaylistTracks(pl);
                const plAnalysis = analyzeCollectionForDisplay({
                  kind: 'playlist',
                  title: pl.name,
                  tracks: plTracks,
                  playlist: pl,
                  language,
                });
                const plDownloadIds = plTracks
                  .filter((tr) => tr.downloadable !== false && Boolean(tr.audioUrl))
                  .map((tr) => tr.id);
                const isPlSaved =
                  plDownloadIds.length > 0 && plDownloadIds.every((id) => cachedTrackIds.has(id));

                return (
                  <div
                    key={pl.id}
                    onClick={() => {
                      triggerHaptic('tap');
                      setSelectedPlaylistId(pl.id);
                      setIsEditingSelectedDesc(false);
                    }}
                    className={`lv-card-interactive flex items-center gap-3 p-3 rounded-2xl border cursor-pointer ${
                      isSelected
                        ? 'bg-[var(--surface-2)] border-[var(--accent)] shadow-sm'
                        : 'bg-[var(--surface)] border-[var(--border)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="w-14 h-14 shrink-0">
                      <PlaylistArtworkCollage
                        tracks={plTracks}
                        fallbackCover={pl.coverArt}
                        alt={pl.name}
                        className="w-14 h-14 rounded-xl"
                        showStackedDepth={false}
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h4 className="text-sm font-bold text-[var(--text)] truncate font-heading">
                          {pl.name}
                        </h4>
                        {pl.isPublic === false && (
                          <Lock className="w-3 h-3 text-[var(--text-muted)] shrink-0" />
                        )}
                      </div>
                      <p className="text-xs text-[var(--text-muted)] truncate mt-0.5">
                        {plAnalysis.primaryReason}
                      </p>
                      <div className="flex items-center gap-2 mt-1 text-[10px] font-mono text-[var(--text-muted)] truncate">
                        <span>{formatTotalDuration(sumTracksDurationSeconds(plTracks))}</span>
                        {pl.genre && <span>· {pl.genre}</span>}
                        {(pl.country || pl.region) && <span>· {pl.country || pl.region}</span>}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => toggleLikePlaylist(pl.id)}
                        className={`px-2 py-1.5 rounded-lg flex items-center gap-1 text-xs font-mono cursor-pointer transition min-h-[38px] ${
                          liked
                            ? 'text-rose-500 bg-rose-500/10'
                            : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                        }`}
                        title={isNy ? 'Kondani mndandanda' : 'Like playlist'}
                      >
                        <Heart className={`w-3.5 h-3.5 ${liked ? 'fill-rose-500' : ''}`} />
                        <span className="tabular-nums">{likeCount}</span>
                      </button>

                      <CollectionOptionsMenu
                        title={pl.name}
                        isPlaylist
                        isLiked={liked}
                        isOwner={isOwner}
                        isSavedOffline={isPlSaved}
                        hasDownloadableTracks={plDownloadIds.length > 0}
                        onViewDetails={() => {
                          setSelectedPlaylistId(pl.id);
                          setIsEditingSelectedDesc(false);
                        }}
                        onPlayAll={() => handlePlayAll(pl, plTracks)}
                        onPlayNext={() => {
                          [...plTracks].reverse().forEach((tr) => playNextInQueue(tr));
                          showToast(
                            isNy
                              ? `${pl.name} iikidwa zotsatira`
                              : `${pl.name} queued to play next`
                          );
                        }}
                        onAddToQueue={() => {
                          plTracks.forEach((tr) => addToQueue(tr));
                          showToast(
                            isNy
                              ? `${formatTotalDuration(sumTracksDurationSeconds(plTracks))} zaikidwa mu queue`
                              : `Added ${formatTotalDuration(sumTracksDurationSeconds(plTracks))} to queue`
                          );
                        }}
                        onToggleLike={() => toggleLikePlaylist(pl.id)}
                        onToggleOffline={
                          plDownloadIds.length > 0
                            ? async () => {
                                if (isPlSaved) {
                                  const removed = await removeTracksOfflineBatch(plDownloadIds);
                                  if (removed > 0) {
                                    showToast(`Removed ${removed} tracks from offline storage`);
                                  }
                                } else {
                                  await downloadPlaylistOffline(pl);
                                }
                              }
                            : undefined
                        }
                        onEditDetails={
                          isOwner
                            ? () => {
                                setSelectedPlaylistId(pl.id);
                                setDraftSelectedDesc(pl.description || '');
                                setIsEditingSelectedDesc(true);
                              }
                            : undefined
                        }
                        onShareLink={() => {
                          const url = `${window.location.origin}/playlists?id=${encodeURIComponent(pl.id)}`;
                          navigator.clipboard?.writeText(url).catch(() => {});
                          showToast(isNy ? 'Ulalo wakopedwa' : 'Playlist link copied', 'success');
                        }}
                        onDelete={
                          isOwner
                            ? async () => {
                                await deletePublicPlaylist(pl.id);
                                showToast(isNy ? 'Mndandanda wafufutidwa' : 'Playlist deleted');
                              }
                            : undefined
                        }
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Selected Playlist Detailed View */}
        <div className="lg:col-span-2 space-y-4">
          {selectedPlaylist && selectedAnalysis ? (
            <div
              key={selectedPlaylist.id}
              className="p-6 rounded-3xl bg-[var(--surface)] border border-[var(--border)] space-y-5 lv-fade-slide-up"
            >
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5 pb-5 border-b border-[var(--border)]">
                <div className="w-24 h-24 sm:w-28 sm:h-28 shrink-0">
                  <PlaylistArtworkCollage
                    tracks={currentPlTracks}
                    fallbackCover={selectedPlaylist.coverArt}
                    alt={selectedPlaylist.name}
                    className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl shadow-lg"
                    showStackedDepth
                  />
                </div>

                <div className="space-y-2 flex-1 min-w-0 w-full">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono uppercase tracking-wider text-[var(--accent-text)]">
                        <span>
                          {selectedPlaylist.isPublic !== false
                            ? isNy
                              ? 'MNDANDANDA WA ALIYENSE'
                              : 'PUBLIC PLAYLIST'
                            : isNy
                            ? 'WACHINSINSI'
                            : 'PRIVATE PLAYLIST'}
                        </span>
                        <span>· {selectedPlaylist.creatorName}</span>
                        {selectedPlaylist.genre && <span>· {selectedPlaylist.genre}</span>}
                        {(selectedPlaylist.country || selectedPlaylist.region) && (
                          <span>· {selectedPlaylist.country || selectedPlaylist.region}</span>
                        )}
                      </div>
                      <h2 className="text-2xl font-black text-[var(--text)] font-heading mt-0.5">
                        {selectedPlaylist.name}
                      </h2>
                    </div>

                    <CollectionOptionsMenu
                      title={selectedPlaylist.name}
                      isPlaylist
                      isLiked={isPlaylistLikedByUser(selectedPlaylist)}
                      isOwner={Boolean(
                        currentUser && selectedPlaylist.createdBy === currentUser.id
                      )}
                      isSavedOffline={
                        currentPlTracks.filter((tr) => tr.downloadable !== false && tr.audioUrl)
                          .length > 0 &&
                        currentPlTracks
                          .filter((tr) => tr.downloadable !== false && tr.audioUrl)
                          .every((tr) => cachedTrackIds.has(tr.id))
                      }
                      hasDownloadableTracks={currentPlTracks.some(
                        (tr) => tr.downloadable !== false && Boolean(tr.audioUrl)
                      )}
                      onViewDetails={() => {
                        setIsEditingSelectedDesc(false);
                      }}
                      onPlayAll={() => handlePlayAll(selectedPlaylist, currentPlTracks)}
                      onPlayNext={() => {
                        [...currentPlTracks].reverse().forEach((tr) => playNextInQueue(tr));
                        showToast(
                          isNy
                            ? `${selectedPlaylist.name} iikidwa zotsatira`
                            : `${selectedPlaylist.name} queued to play next`
                        );
                      }}
                      onAddToQueue={() => {
                        currentPlTracks.forEach((tr) => addToQueue(tr));
                        showToast(
                          isNy
                            ? `${formatTotalDuration(sumTracksDurationSeconds(currentPlTracks))} zaikidwa mu queue`
                            : `Added ${formatTotalDuration(sumTracksDurationSeconds(currentPlTracks))} to queue`
                        );
                      }}
                      onToggleLike={() => toggleLikePlaylist(selectedPlaylist.id)}
                      onEditDetails={
                        currentUser && selectedPlaylist.createdBy === currentUser.id
                          ? () => {
                              setDraftSelectedDesc(selectedPlaylist.description || '');
                              setIsEditingSelectedDesc(true);
                            }
                          : undefined
                      }
                      onShareLink={() => {
                        const url = `${window.location.origin}/playlists?id=${encodeURIComponent(
                          selectedPlaylist.id
                        )}`;
                        navigator.clipboard?.writeText(url).catch(() => {});
                        showToast(isNy ? 'Ulalo wakopedwa' : 'Playlist link copied', 'success');
                      }}
                      onDelete={
                        currentUser && selectedPlaylist.createdBy === currentUser.id
                          ? async () => {
                              await deletePublicPlaylist(selectedPlaylist.id);
                              showToast(isNy ? 'Mndandanda wafufutidwa' : 'Playlist deleted');
                            }
                          : undefined
                      }
                    />
                  </div>

                  {currentPlTracks.length > 0 && (
                    <div className="flex items-center gap-2">
                      <ContributingArtworkStrip tracks={currentPlTracks} max={5} />
                      <span className="text-[11px] font-mono text-[var(--text-muted)] tabular-nums">
                        {formatTotalDuration(sumTracksDurationSeconds(currentPlTracks))} · {selectedPlaylist.plays || 0} plays
                      </span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => handlePlayAll(selectedPlaylist, currentPlTracks)}
                      disabled={currentPlTracks.length === 0}
                      className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-[var(--accent)] hover:brightness-95 disabled:opacity-50 text-[var(--accent-contrast)] font-bold text-xs transition cursor-pointer min-h-[44px]"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>{isNy ? 'Lizani Zonse' : 'Play Sequence'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleLikePlaylist(selectedPlaylist.id)}
                      className={`flex items-center gap-1.5 px-4 py-2.5 rounded-full border text-xs font-bold transition cursor-pointer min-h-[44px] ${
                        isPlaylistLikedByUser(selectedPlaylist)
                          ? 'bg-rose-500/15 border-rose-500/40 text-rose-500'
                          : 'bg-[var(--surface-2)] border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]'
                      }`}
                    >
                      <Heart
                        className={`w-3.5 h-3.5 ${
                          isPlaylistLikedByUser(selectedPlaylist) ? 'fill-rose-500' : ''
                        }`}
                      />
                      <span className="font-mono tabular-nums">
                        {getPlaylistLikeCount(selectedPlaylist)}
                      </span>
                    </button>

                    {(() => {
                      const downloadableIds = currentPlTracks
                        .filter((tr) => tr.downloadable !== false && Boolean(tr.audioUrl))
                        .map((tr) => tr.id);
                      if (downloadableIds.length === 0) return null;
                      const cachedCount = downloadableIds.filter((id) => cachedTrackIds.has(id)).length;
                      const remaining = downloadableIds.length - cachedCount;
                      const isSyncing = Boolean(
                        activeBatchDownload &&
                          !activeBatchDownload.isComplete &&
                          activeBatchDownload.id === `playlist-${selectedPlaylist.id}`
                      );

                      if (isSyncing && activeBatchDownload) {
                        return (
                          <button
                            type="button"
                            disabled
                            className="flex items-center gap-1.5 px-4 py-2.5 rounded-full border border-[var(--accent)]/40 bg-[var(--accent)]/15 text-[var(--accent-text)] text-xs font-bold tabular-nums min-h-[44px]"
                          >
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>
                              Saving {activeBatchDownload.completed}/{activeBatchDownload.total}
                            </span>
                          </button>
                        );
                      }

                      if (remaining === 0) {
                        return (
                          <button
                            type="button"
                            onClick={async () => {
                              const removed = await removeTracksOfflineBatch(downloadableIds);
                              if (removed > 0) showToast(`Removed ${removed} tracks from offline storage`);
                            }}
                            className="flex items-center gap-1.5 px-4 py-2.5 rounded-full border border-[var(--accent)]/50 bg-[var(--accent)]/15 text-[var(--accent-text)] hover:border-rose-400 hover:text-rose-400 text-xs font-bold transition cursor-pointer min-h-[44px]"
                            title="Tap to remove offline playlist"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{isNy ? 'Zasungidwa pafoni' : 'Saved Offline'}</span>
                          </button>
                        );
                      }

                      return (
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await downloadPlaylistOffline(selectedPlaylist);
                            if (!res.blockedReason && res.saved > 0) {
                              showToast(`Saved ${res.saved} track${res.saved === 1 ? '' : 's'} offline`);
                            }
                          }}
                          className="flex items-center gap-1.5 px-4 py-2.5 rounded-full border border-[var(--border)] bg-[var(--surface-2)] hover:border-[var(--accent)] text-[var(--text)] text-xs font-bold transition cursor-pointer min-h-[44px]"
                        >
                          <Download className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                          <span>
                            {cachedCount > 0
                              ? `Sync ${remaining} Offline`
                              : isNy
                              ? 'Sungani Offline'
                              : 'Save Playlist Offline'}
                          </span>
                        </button>
                      );
                    })()}
                  </div>
                </div>
              </div>

              {/* Dynamic Real Reason Box */}
              <div className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text)]">
                    <Info className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                    <span>{isNy ? 'Chifukwa cha Mndandandawu' : 'Why this playlist exists'}</span>
                  </div>
                  {currentUser &&
                    selectedPlaylist.createdBy === currentUser.id &&
                    !isEditingSelectedDesc && (
                      <button
                        type="button"
                        onClick={() => {
                          setDraftSelectedDesc(selectedPlaylist.description || '');
                          setIsEditingSelectedDesc(true);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[11px] font-semibold text-[var(--accent-text)] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>{isNy ? 'Sinthani' : 'Edit reason'}</span>
                      </button>
                    )}
                </div>

                {isEditingSelectedDesc ? (
                  <form onSubmit={handleSaveSelectedDesc} className="space-y-2.5 lv-fade-slide-up">
                    <textarea
                      rows={3}
                      value={draftSelectedDesc}
                      onChange={(e) => setDraftSelectedDesc(e.target.value)}
                      placeholder={
                        isNy
                          ? 'Fotokozani chifukwa chenicheni chomwe munapangira mndandandawu...'
                          : 'Describe the real story, occasion, or listening vibe behind this playlist...'
                      }
                      className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setIsEditingSelectedDesc(false)}
                        className="px-3 py-1.5 rounded-lg text-xs text-[var(--text-muted)] cursor-pointer"
                      >
                        {t('cancel', 'Cancel')}
                      </button>
                      <button
                        type="submit"
                        disabled={isSavingDesc}
                        className="px-4 py-1.5 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold cursor-pointer disabled:opacity-60"
                      >
                        {isSavingDesc ? t('saving', 'Saving...') : t('save', 'Save')}
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <p className="text-xs sm:text-sm text-[var(--text)] leading-relaxed">
                      {selectedAnalysis.primaryReason}
                    </p>
                    {selectedAnalysis.catalogBreakdown && (
                      <p className="text-[11px] font-mono text-[var(--text-muted)] pt-1 border-t border-[var(--border)]">
                        {selectedAnalysis.catalogBreakdown}
                      </p>
                    )}
                  </>
                )}
              </div>

              <div className="space-y-2">
                {currentPlTracks.length === 0 ? (
                  <p className="text-center text-xs text-[var(--text-muted)] py-8">
                    {isNy
                      ? 'Palibe nyimbo pakadali pano. Dinani "+" pa nyimbo iliyonse kuti muwonjezere!'
                      : 'No tracks in this playlist yet. Add tracks by clicking the "+" icon on any track!'}
                  </p>
                ) : (
                  currentPlTracks.map((tr, idx) => (
                    <TrackRow key={tr.id} track={tr} index={idx} />
                  ))
                )}
              </div>
            </div>
          ) : (
            <div className="p-12 text-center text-[var(--text-muted)] text-xs rounded-3xl bg-[var(--surface)] border border-[var(--border)]">
              {isNy
                ? 'Pangani mndandanda wanu pamwambapa kapena sankhani mmodzi.'
                : 'Create your first playlist above or select one from the list.'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
