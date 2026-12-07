import {
  ChevronDown,
  ChevronUp,
  Disc3,
  Heart,
  Layers,
  ListMusic,
  Moon,
  Play,
  Sun,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useAudio } from '../../context/AudioContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { Album, Playlist, Track } from '../../types';
import { DEFAULT_ARTWORK_SVG } from '../../utils/artworkFallback';
import { formatNumber, formatTime } from '../../utils/formatters';
import { translateGenreCategory } from '../../utils/genreCategories';
import { triggerHaptic } from '../../utils/haptics';
import { SafeImage } from '../SafeImage';
import {
  ContributingArtworkStrip,
  PlaylistArtworkCollage,
} from '../common/PlaylistArtworkCollage';

type CollectionCategoryFilter = 'all' | 'playlists' | 'albums' | 'mixes';

interface UnifiedCollectionItem {
  id: string;
  kind: 'playlist' | 'album' | 'mix';
  title: string;
  subtitle: string;
  tracks: Track[];
  fallbackCover?: string;
  likesCount?: number;
  playlistObj?: Playlist;
  albumObj?: Album;
  accentIcon?: 'sun' | 'moon' | 'disc' | 'list';
}

interface AllCollectionsExplorerProps {
  morningTracks: Track[];
  nightTracks: Track[];
  isNightSession: boolean;
  onSelectArtist: (artistId: string) => void;
  onOpenTrackDetails: (track: Track) => void;
}

export const AllCollectionsExplorer: React.FC<AllCollectionsExplorerProps> = ({
  morningTracks,
  nightTracks,
  isNightSession,
  onSelectArtist,
  onOpenTrackDetails,
}) => {
  const {
    tracks,
    playlists,
    albums,
    currentTrack,
    isPlaying,
    playTrackList,
    togglePlayPause,
    toggleLikePlaylist,
    recordPlaylistPlay,
  } = useAudio();
  const { currentUser } = useAuth();
  const { language, t } = useLanguage();
  const { showToast } = useToast();
  const isNy = language === 'ny';

  const [filter, setFilter] = useState<CollectionCategoryFilter>('all');
  const [expandedCollectionId, setExpandedCollectionId] = useState<string | null>(null);

  const publicTracks = useMemo(
    () => tracks.filter((tr) => !tr.isDraft && !tr.isDeranked),
    [tracks]
  );

  const trackById = useMemo(
    () => new Map(publicTracks.map((tr) => [tr.id, tr])),
    [publicTracks]
  );

  const collections = useMemo<UnifiedCollectionItem[]>(() => {
    const items: UnifiedCollectionItem[] = [];

    // 1. Live Public & User Playlists (showing combined song artworks)
    const publicPlaylistRows = playlists
      .filter((pl) => pl.isPublic !== false && Array.isArray(pl.trackIds) && pl.trackIds.length > 0)
      .map((pl) => {
        const resolved = pl.trackIds
          .map((id) => trackById.get(id))
          .filter((tr): tr is Track => Boolean(tr));
        return { pl, resolved };
      })
      .filter((row) => row.resolved.length > 0)
      .sort(
        (a, b) =>
          (b.pl.likes || 0) * 3 +
          (b.pl.plays || 0) -
          ((a.pl.likes || 0) * 3 + (a.pl.plays || 0))
      );

    publicPlaylistRows.forEach(({ pl, resolved }) => {
      const likes = pl.likedByUserIds ? pl.likedByUserIds.length : pl.likes || 0;
      items.push({
        id: `pl-${pl.id}`,
        kind: 'playlist',
        title: pl.name,
        subtitle: pl.creatorName
          ? `${isNy ? 'Wopanga' : 'By'} ${pl.creatorName}`
          : isNy
          ? 'Mndandanda wa aliyense'
          : 'Community playlist',
        tracks: resolved,
        fallbackCover: pl.coverArt,
        likesCount: likes,
        playlistObj: pl,
        accentIcon: 'list',
      });
    });

    // 2. Albums & EPs
    albums
      .filter((al) => !al.isDraft)
      .forEach((al) => {
        const byId = al.trackIds
          .map((id) => trackById.get(id))
          .filter((tr): tr is Track => Boolean(tr));
        const byRef = publicTracks
          .filter((tr) => tr.albumId === al.id && !al.trackIds.includes(tr.id))
          .sort((a, b) => (a.trackNumber || 999) - (b.trackNumber || 999));
        const resolved = [...byId, ...byRef];
        if (resolved.length === 0) return;

        const typeLabel =
          al.albumType === 'ep'
            ? 'EP'
            : al.albumType === 'mixtape'
            ? 'Mixtape'
            : 'Album';
        items.push({
          id: `alb-${al.id}`,
          kind: 'album',
          title: al.title,
          subtitle: `${al.artistName} · ${typeLabel}`,
          tracks: resolved,
          fallbackCover: al.coverArt,
          albumObj: al,
          accentIcon: 'disc',
        });
      });

    // 3. Curated Session & Genre Explorer Mixes
    if (isNightSession && nightTracks.length > 0) {
      items.push({
        id: 'mix-night-session',
        kind: 'mix',
        title: isNy ? 'Nyimbo za Usiku (Night Session)' : 'Night Session Sync',
        subtitle: isNy ? 'Nyimbo zofewa usikuuno' : 'Late-night chill & Afro-Soul curation',
        tracks: nightTracks,
        accentIcon: 'moon',
      });
    } else if (morningTracks.length > 0) {
      items.push({
        id: 'mix-morning-freshup',
        kind: 'mix',
        title: isNy ? 'Morning Freshup & Launch' : 'Morning Freshup & Launch',
        subtitle: isNy ? 'Kuyamba tsiku ndi mphamvu' : 'Fresh morning picks & launch hours',
        tracks: morningTracks,
        accentIcon: 'sun',
      });
    }

    // Build up to 2 top genre collections from real catalog tracks
    const genreGroups = new Map<string, Track[]>();
    for (const tr of publicTracks) {
      if (!tr.genre) continue;
      const list = genreGroups.get(tr.genre) || [];
      list.push(tr);
      genreGroups.set(tr.genre, list);
    }

    Array.from(genreGroups.entries())
      .filter(([, list]) => list.length >= 2)
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, 2)
      .forEach(([genreName, list]) => {
        const sorted = [...list].sort((a, b) => (b.plays || 0) - (a.plays || 0)).slice(0, 10);
        const localizedGenre = translateGenreCategory(genreName, language);
        items.push({
          id: `mix-genre-${genreName.toLowerCase().replace(/[^a-z0-9]/g, '-')}`,
          kind: 'mix',
          title: isNy ? `Zosankha za ${localizedGenre}` : `${localizedGenre} Collection`,
          subtitle: isNy
            ? `Nyimbo ${sorted.length} zosakanizika`
            : `${sorted.length} curated catalog tracks`,
          tracks: sorted,
          accentIcon: 'list',
        });
      });

    return items;
  }, [albums, isNightSession, isNy, language, morningTracks, nightTracks, playlists, publicTracks, trackById]);

  const filteredCollections = useMemo(() => {
    if (filter === 'all') return collections;
    if (filter === 'playlists') return collections.filter((c) => c.kind === 'playlist');
    if (filter === 'albums') return collections.filter((c) => c.kind === 'album');
    return collections.filter((c) => c.kind === 'mix');
  }, [collections, filter]);

  const expandedCollection = useMemo(
    () => collections.find((c) => c.id === expandedCollectionId) || null,
    [collections, expandedCollectionId]
  );

  if (collections.length === 0) return null;

  const filterTabs: { id: CollectionCategoryFilter; label: string }[] = [
    { id: 'all', label: isNy ? `Zonse (${collections.length})` : `All (${collections.length})` },
    {
      id: 'playlists',
      label: `${isNy ? 'Mindandanda' : 'Playlists'} (${collections.filter((c) => c.kind === 'playlist').length})`,
    },
    {
      id: 'albums',
      label: `${isNy ? 'Ma Albamu' : 'Albums'} (${collections.filter((c) => c.kind === 'album').length})`,
    },
    {
      id: 'mixes',
      label: `${isNy ? 'Zosakaniza' : 'Mixes'} (${collections.filter((c) => c.kind === 'mix').length})`,
    },
  ];

  return (
    <section className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-extrabold font-heading text-[var(--text)] flex items-center gap-2">
            <Layers className="w-5 h-5 text-[var(--accent-text)]" />
            <span>{isNy ? 'Zosonkhanitsa Zonse' : 'All collections'}</span>
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            {isNy
              ? 'Mindandanda, ma albamu ndi nyimbo zosonkhanitsidwa pamodzi kuti mufufuze zambiri.'
              : 'Playlists, stacked song artworks, albums, and curated mixes gathered in one place.'}
          </p>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
          {filterTabs.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  triggerHaptic('tap');
                  setFilter(tab.id);
                }}
                className={`px-3.5 py-2 rounded-2xl text-xs font-semibold shrink-0 whitespace-nowrap transition active:scale-95 cursor-pointer min-h-[44px] ${
                  active
                    ? 'bg-[var(--accent)] text-[var(--accent-contrast)] font-bold'
                    : 'bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[var(--text)] border border-[var(--border)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-stretch gap-4 overflow-x-auto pb-3 scrollbar-none snap-x snap-mandatory">
        {filteredCollections.map((col) => {
          const isExpanded = expandedCollectionId === col.id;
          const isLiked = Boolean(
            col.playlistObj && currentUser && col.playlistObj.likedByUserIds?.includes(currentUser.id)
          );
          const uniqueArtists = Array.from(
            new Set(col.tracks.map((tr) => tr.artistName).filter(Boolean))
          ).slice(0, 2);

          return (
            <div
              key={col.id}
              onClick={() => {
                triggerHaptic('tap');
                setExpandedCollectionId((prev) => (prev === col.id ? null : col.id));
              }}
              className={`lv-card-interactive group shrink-0 snap-start w-[240px] sm:w-[276px] p-4 rounded-[26px] bg-[var(--surface)] hover:bg-[var(--surface-2)] border cursor-pointer flex flex-col justify-between gap-3.5 ${
                isExpanded
                  ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]/30'
                  : 'border-[var(--border)] hover:border-[var(--border-strong)]'
              }`}
            >
              <div className="space-y-3">
                <PlaylistArtworkCollage
                  tracks={col.tracks}
                  fallbackCover={col.fallbackCover}
                  alt={col.title}
                  className="aspect-square w-full rounded-2xl shadow-md"
                  showStackedDepth
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      triggerHaptic('confirm');
                      playTrackList(col.tracks, 0);
                      if (col.playlistObj) recordPlaylistPlay(col.playlistObj.id);
                      showToast(col.title);
                    }}
                    aria-label={`${t('play', 'Play')} ${col.title}`}
                    className="absolute bottom-3 right-3 w-12 h-12 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] flex items-center justify-center shadow-lg hover:scale-105 active:scale-95 transition cursor-pointer"
                  >
                    <Play className="w-5 h-5 fill-current ml-0.5" />
                  </button>
                </PlaylistArtworkCollage>

                <div className="space-y-1.5">
                  <h3 className="text-sm sm:text-base font-extrabold font-heading text-[var(--text)] line-clamp-1">
                    {col.title}
                  </h3>
                  <p className="text-xs text-[var(--text-muted)] line-clamp-1">
                    {col.subtitle}
                  </p>
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <ContributingArtworkStrip tracks={col.tracks} max={4} />
                      <span className="text-[10px] font-mono text-[var(--text-muted)] truncate tabular-nums">
                        {col.tracks.length}{' '}
                        {col.tracks.length === 1
                          ? t('song_singular', 'song')
                          : t('song_plural', 'songs')}
                      </span>
                    </div>
                    {col.accentIcon === 'moon' ? (
                      <Moon className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                    ) : col.accentIcon === 'sun' ? (
                      <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    ) : col.accentIcon === 'disc' ? (
                      <Disc3 className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                    ) : (
                      <ListMusic className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                    )}
                  </div>
                  {uniqueArtists.length > 0 && (
                    <p className="text-[10px] text-[var(--text-muted)] truncate">
                      {uniqueArtists.join(' · ')}
                      {col.tracks.length > uniqueArtists.length ? ' +' : ''}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-[var(--border)]">
                <span className="text-[11px] font-semibold text-[var(--accent-text)] inline-flex items-center gap-1">
                  {isExpanded ? (
                    <>
                      <ChevronUp className="w-3.5 h-3.5" />
                      <span>{isNy ? 'Bisa' : 'Hide songs'}</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3.5 h-3.5" />
                      <span>{isNy ? 'Onani nyimbo' : 'Explore songs'}</span>
                    </>
                  )}
                </span>

                {col.playlistObj ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      triggerHaptic('tap');
                      toggleLikePlaylist(col.playlistObj!.id);
                    }}
                    className={`p-1.5 -mr-1 rounded-xl transition cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center gap-1 ${
                      isLiked
                        ? 'text-rose-500'
                        : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                    }`}
                    aria-label={isLiked ? t('unlike', 'Unlike') : t('like', 'Like')}
                  >
                    <Heart className={`w-3.5 h-3.5 ${isLiked ? 'fill-rose-500' : ''}`} />
                    {typeof col.likesCount === 'number' && col.likesCount > 0 && (
                      <span className="text-[10px] font-mono tabular-nums">
                        {formatNumber(col.likesCount)}
                      </span>
                    )}
                  </button>
                ) : (
                  <Disc3 className="w-4 h-4 text-[var(--text-muted)]" />
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Inline Expandable Track Drawer inside All Collections */}
      {expandedCollection && (
        <div className="p-4 sm:p-5 rounded-[24px] bg-[var(--surface)] border border-[var(--border-strong)] space-y-4 lv-fade-slide-up">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--border)]">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-14 h-14 shrink-0">
                <PlaylistArtworkCollage
                  tracks={expandedCollection.tracks}
                  fallbackCover={expandedCollection.fallbackCover}
                  alt={expandedCollection.title}
                  className="w-14 h-14 rounded-xl"
                  showStackedDepth={false}
                />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-extrabold text-[var(--text)] truncate">
                  {expandedCollection.title}
                </h3>
                <p className="text-xs text-[var(--text-muted)] truncate">
                  {expandedCollection.subtitle} · {expandedCollection.tracks.length}{' '}
                  {expandedCollection.tracks.length === 1
                    ? t('song_singular', 'song')
                    : t('song_plural', 'songs')}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('confirm');
                  playTrackList(expandedCollection.tracks, 0);
                  if (expandedCollection.playlistObj) {
                    recordPlaylistPlay(expandedCollection.playlistObj.id);
                  }
                  showToast(expandedCollection.title);
                }}
                className="px-4 py-2 rounded-2xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer min-h-[44px]"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>{t('play_all', 'Play all')}</span>
              </button>
              <button
                type="button"
                onClick={() => setExpandedCollectionId(null)}
                className="px-3 py-2 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-xs font-semibold text-[var(--text)] cursor-pointer min-h-[44px]"
              >
                {t('close', 'Close')}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {expandedCollection.tracks.slice(0, 10).map((track, idx) => {
              const isCurrent = currentTrack?.id === track.id;
              const isCurrentPlaying = isCurrent && isPlaying;
              return (
                <div
                  key={`${expandedCollection.id}-${track.id}`}
                  onClick={() => {
                    if (isCurrent) {
                      togglePlayPause();
                    } else {
                      playTrackList(expandedCollection.tracks, idx);
                    }
                  }}
                  className={`flex items-center justify-between gap-3 p-2.5 rounded-2xl border cursor-pointer transition ${
                    isCurrent
                      ? 'bg-[var(--surface-2)] border-[var(--accent)]/60'
                      : 'bg-[var(--bg)]/40 hover:bg-[var(--surface-2)] border-[var(--border)]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-5 text-[11px] font-mono text-[var(--text-muted)] text-center tabular-nums shrink-0">
                      {idx + 1}
                    </span>
                    <SafeImage
                      src={track.coverArt || DEFAULT_ARTWORK_SVG}
                      alt={track.title}
                      fallbackSrc={DEFAULT_ARTWORK_SVG}
                      referrerPolicy="no-referrer"
                      containerClassName="w-10 h-10 rounded-xl shrink-0 border border-[var(--border)]"
                      className="w-full h-full object-cover"
                    />
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenTrackDetails(track);
                        }}
                        className="text-xs font-bold text-[var(--text)] hover:text-[var(--accent-text)] truncate block text-left max-w-full cursor-pointer"
                      >
                        {track.title}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectArtist(track.artistId);
                        }}
                        className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text)] truncate block text-left max-w-full cursor-pointer"
                      >
                        {track.artistName}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] font-mono text-[var(--text-muted)] tabular-nums">
                      {formatTime(track.durationSeconds || track.metadata?.Duration || 0)}
                    </span>
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center ${
                        isCurrentPlaying
                          ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                          : 'bg-[var(--surface-2)] text-[var(--text)]'
                      }`}
                    >
                      <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
