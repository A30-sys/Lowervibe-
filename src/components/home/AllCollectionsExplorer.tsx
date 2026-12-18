import {
  ChevronDown,
  Disc3,
  Heart,
  Info,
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
import { analyzeCollectionForDisplay } from '../../utils/collectionDescriptions';
import {
  formatNumber,
  formatTime,
  formatTotalDuration,
  isLocalOfflineTrack,
  sumTracksDurationSeconds,
} from '../../utils/formatters';
import { translateGenreCategory } from '../../utils/genreCategories';
import { triggerHaptic } from '../../utils/haptics';
import { SafeImage } from '../SafeImage';
import {
  CollectionDetailModal,
  CollectionDetailTarget,
} from '../common/CollectionDetailModal';
import { CollectionOptionsMenu } from '../common/CollectionOptionsMenu';
import { LongPressDiv } from '../common/LongPressDiv';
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
  reasonPreview: string;
  tracks: Track[];
  fallbackCover?: string;
  likesCount?: number;
  playlistObj?: Playlist;
  albumObj?: Album;
  mixFocus?: 'morning_freshup' | 'night_session' | 'genre';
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
    offlineTrackIds,
    currentTrack,
    isPlaying,
    playTrackList,
    togglePlayPause,
    addToQueue,
    playNextInQueue,
    toggleLikePlaylist,
    recordPlaylistPlay,
    deletePublicPlaylist,
    downloadPlaylistOffline,
    downloadTrackBatch,
    removeTracksOfflineBatch,
    setActiveDetailTrack,
  } = useAudio();
  const { currentUser } = useAuth();
  const { language, t } = useLanguage();
  const { showToast } = useToast();
  const isNy = language === 'ny';

  const [filter, setFilter] = useState<CollectionCategoryFilter>('all');
  const [expandedCollectionId, setExpandedCollectionId] = useState<string | null>(null);
  const [detailModalState, setDetailModalState] = useState<{
    target: CollectionDetailTarget;
    startEditing?: boolean;
  } | null>(null);

  const offlineSet = useMemo(() => new Set(offlineTrackIds), [offlineTrackIds]);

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

    // 1. Live Public & User Playlists (showing combined song artworks + non-hardcoded reason)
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
      const analysis = analyzeCollectionForDisplay({
        kind: 'playlist',
        title: pl.name,
        tracks: resolved,
        playlist: pl,
        language,
      });
      items.push({
        id: `pl-${pl.id}`,
        kind: 'playlist',
        title: pl.name,
        subtitle: pl.creatorName
          ? `${isNy ? 'Wopanga' : 'By'} ${pl.creatorName}`
          : analysis.topGenres[0] || formatTotalDuration(sumTracksDurationSeconds(resolved)),
        reasonPreview: analysis.primaryReason,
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
        const analysis = analyzeCollectionForDisplay({
          kind: 'album',
          title: al.title,
          tracks: resolved,
          album: al,
          language,
        });
        items.push({
          id: `alb-${al.id}`,
          kind: 'album',
          title: al.title,
          subtitle: `${al.artistName} · ${typeLabel}`,
          reasonPreview: analysis.primaryReason,
          tracks: resolved,
          fallbackCover: al.coverArt,
          albumObj: al,
          accentIcon: 'disc',
        });
      });

    // 3. Curated Session & Genre Explorer Mixes (synthesized strictly from live catalog tracks)
    if (isNightSession && nightTracks.length > 0) {
      const title = isNy ? 'Nyimbo za Usiku (Night Session)' : 'Night Session Sync';
      const analysis = analyzeCollectionForDisplay({
        kind: 'mix',
        title,
        tracks: nightTracks,
        language,
        mixFocus: 'night_session',
      });
      items.push({
        id: 'mix-night-session',
        kind: 'mix',
        title,
        subtitle: analysis.topGenres.join(' · ') || formatTotalDuration(sumTracksDurationSeconds(nightTracks)),
        reasonPreview: analysis.primaryReason,
        tracks: nightTracks,
        mixFocus: 'night_session',
        accentIcon: 'moon',
      });
    } else if (morningTracks.length > 0) {
      const title = isNy ? 'Morning Freshup & Launch' : 'Morning Freshup & Launch';
      const analysis = analyzeCollectionForDisplay({
        kind: 'mix',
        title,
        tracks: morningTracks,
        language,
        mixFocus: 'morning_freshup',
      });
      items.push({
        id: 'mix-morning-freshup',
        kind: 'mix',
        title,
        subtitle: analysis.topGenres.join(' · ') || formatTotalDuration(sumTracksDurationSeconds(morningTracks)),
        reasonPreview: analysis.primaryReason,
        tracks: morningTracks,
        mixFocus: 'morning_freshup',
        accentIcon: 'sun',
      });
    }

    // Build up to 2 top genre collections dynamically from real catalog tracks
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
        const title = isNy ? `Zosankha za ${localizedGenre}` : `${localizedGenre} Collection`;
        const analysis = analyzeCollectionForDisplay({
          kind: 'mix',
          title,
          tracks: sorted,
          language,
          mixFocus: 'genre',
        });
        items.push({
          id: `mix-genre-${genreName.toLowerCase().replace(/[^a-z0-9]/g, '-')}`,
          kind: 'mix',
          title,
          subtitle: `${analysis.artistNames.length || 1} ${isNy ? 'oimba' : 'artists'} · ${formatTotalDuration(sumTracksDurationSeconds(sorted))}`,
          reasonPreview: analysis.primaryReason,
          tracks: sorted,
          mixFocus: 'genre',
          accentIcon: 'list',
        });
      });

    return items;
  }, [albums, isNightSession, isNy, language, morningTracks, nightTracks, playlists, publicTracks, t, trackById]);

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

  const openDetails = (col: UnifiedCollectionItem, startEditing = false) => {
    setDetailModalState({
      target: {
        id: col.id,
        kind: col.kind,
        title: col.title,
        tracks: col.tracks,
        fallbackCover: col.fallbackCover,
        playlist: col.playlistObj,
        album: col.albumObj,
        mixFocus: col.mixFocus,
      },
      startEditing,
    });
  };

  const handleShareCollection = (col: UnifiedCollectionItem) => {
    const sharePath = col.albumObj
      ? `/albums/${encodeURIComponent(col.albumObj.id)}`
      : col.playlistObj
      ? `/playlists?id=${encodeURIComponent(col.playlistObj.id)}`
      : '/discover';
    const fullUrl = typeof window !== 'undefined' ? `${window.location.origin}${sharePath}` : sharePath;
    navigator.clipboard?.writeText(fullUrl).catch(() => {});
    showToast(isNy ? 'Ulalo wakopedwa' : 'Collection link copied', 'success');
  };

  const filterTabs: { id: CollectionCategoryFilter; label: string }[] = [
    { id: 'all', label: isNy ? 'Zonse' : 'All' },
    { id: 'playlists', label: isNy ? 'Mindandanda' : 'Playlists' },
    { id: 'albums', label: isNy ? 'Ma Albamu' : 'Albums' },
    { id: 'mixes', label: isNy ? 'Zosakaniza' : 'Mixes' },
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
              ? 'Mindandanda, ma albamu ndi nyimbo zosonkhanitsidwa pamodzi — dinani kuti muwone cholinga chenicheni.'
              : 'Playlists, stacked song artworks, and albums — tap any card to view why it exists and stream.'}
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
          const isOwner = Boolean(
            col.playlistObj && currentUser && col.playlistObj.createdBy === currentUser.id
          );
          const isLiked = Boolean(
            col.playlistObj && currentUser && col.playlistObj.likedByUserIds?.includes(currentUser.id)
          );
          const downloadableIds = col.tracks
            .filter((tr) => tr.downloadable !== false && Boolean(tr.audioUrl))
            .map((tr) => tr.id);
          const isSavedOffline =
            downloadableIds.length > 0 && downloadableIds.every((id) => offlineSet.has(id));

          return (
            <LongPressDiv
              key={col.id}
              onLongPress={() => openDetails(col, false)}
              onClick={() => {
                triggerHaptic('tap');
                openDetails(col);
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
                  <div className="flex items-start justify-between gap-1.5">
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm sm:text-base font-extrabold font-heading text-[var(--text)] line-clamp-1">
                        {col.title}
                      </h3>
                      <p className="text-xs text-[var(--text-muted)] line-clamp-1">
                        {col.subtitle}
                      </p>
                    </div>
                    <CollectionOptionsMenu
                      title={col.title}
                      isPlaylist={col.kind === 'playlist'}
                      isLiked={isLiked}
                      isOwner={isOwner}
                      isSavedOffline={isSavedOffline}
                      hasDownloadableTracks={downloadableIds.length > 0}
                      onViewDetails={() => openDetails(col, false)}
                      onPlayAll={() => {
                        playTrackList(col.tracks, 0);
                        if (col.playlistObj) recordPlaylistPlay(col.playlistObj.id);
                        showToast(col.title);
                      }}
                      onPlayNext={() => {
                        [...col.tracks].reverse().forEach((tr) => playNextInQueue(tr));
                        showToast(
                          isNy
                            ? `${col.title} iikidwa zotsatira`
                            : `${col.title} queued to play next`
                        );
                      }}
                      onAddToQueue={() => {
                        col.tracks.forEach((tr) => addToQueue(tr));
                        showToast(
                          isNy
                            ? `${formatTotalDuration(sumTracksDurationSeconds(col.tracks))} zaikidwa mu queue`
                            : `Added ${formatTotalDuration(sumTracksDurationSeconds(col.tracks))} to queue`
                        );
                      }}
                      onToggleLike={
                        col.playlistObj
                          ? () => toggleLikePlaylist(col.playlistObj!.id)
                          : undefined
                      }
                      onToggleOffline={
                        downloadableIds.length > 0
                          ? async () => {
                              if (isSavedOffline) {
                                const removed = await removeTracksOfflineBatch(downloadableIds);
                                if (removed > 0) {
                                  showToast(
                                    isNy
                                      ? 'Zosungidwa zachotsedwa'
                                      : 'Removed from offline storage'
                                  );
                                }
                              } else if (col.playlistObj) {
                                await downloadPlaylistOffline(col.playlistObj);
                              } else {
                                await downloadTrackBatch(col.tracks, col.title, col.id);
                              }
                            }
                          : undefined
                      }
                      onEditDetails={isOwner ? () => openDetails(col, true) : undefined}
                      onShareLink={() => handleShareCollection(col)}
                      onDelete={
                        isOwner && col.playlistObj
                          ? async () => {
                              await deletePublicPlaylist(col.playlistObj!.id);
                              showToast(isNy ? 'Mndandanda wafufutidwa' : 'Playlist deleted');
                            }
                          : undefined
                      }
                    />
                  </div>

                  <p className="text-[11px] text-[var(--text-muted)] line-clamp-2 leading-snug">
                    {col.reasonPreview}
                  </p>

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <ContributingArtworkStrip tracks={col.tracks} max={4} />
                      <span className="text-[10px] font-mono text-[var(--text-muted)] truncate tabular-nums">
                        {formatTotalDuration(sumTracksDurationSeconds(col.tracks))}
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
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-[var(--border)]">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    triggerHaptic('tap');
                    setExpandedCollectionId((prev) => (prev === col.id ? null : col.id));
                  }}
                  className="text-[11px] font-semibold text-[var(--accent-text)] inline-flex items-center gap-1 cursor-pointer min-h-[36px]"
                >
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform duration-200 ${
                      isExpanded ? 'rotate-180' : ''
                    }`}
                  />
                  <span>
                    {isExpanded
                      ? isNy
                        ? 'Bisa'
                        : 'Hide preview'
                      : isNy
                      ? 'Nyimbo zake'
                      : 'Quick tracks'}
                  </span>
                </button>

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
                  <span className="text-[10px] font-mono text-[var(--text-muted)] inline-flex items-center gap-1">
                    <Info className="w-3.5 h-3.5" />
                    <span>{isNy ? 'Zambiri' : 'Details'}</span>
                  </span>
                )}
              </div>
            </LongPressDiv>
          );
        })}
      </div>

      {/* Inline Expandable Track Drawer inside All Collections */}
      {expandedCollection && (
        <div
          key={expandedCollection.id}
          className="p-4 sm:p-5 rounded-[24px] bg-[var(--surface)] border border-[var(--border-strong)] space-y-4 lv-fade-slide-up"
        >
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
              <div className="min-w-0 space-y-0.5">
                <h3 className="text-sm sm:text-base font-extrabold text-[var(--text)] truncate">
                  {expandedCollection.title}
                </h3>
                <p className="text-xs text-[var(--text-muted)] line-clamp-2">
                  {expandedCollection.reasonPreview}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => openDetails(expandedCollection)}
                className="px-3.5 py-2 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-xs font-semibold text-[var(--text)] inline-flex items-center gap-1.5 cursor-pointer min-h-[44px]"
              >
                <Info className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                <span>{isNy ? 'Zambiri & Cholinga' : 'Full details'}</span>
              </button>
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
                <LongPressDiv
                  key={`${expandedCollection.id}-${track.id}`}
                  onLongPress={() => setActiveDetailTrack(track)}
                  onClick={() => {
                    if (isCurrent) {
                      togglePlayPause();
                    } else {
                      playTrackList(expandedCollection.tracks, idx);
                    }
                  }}
                  className={`flex items-center justify-between gap-3 p-2.5 rounded-2xl border cursor-pointer transition-all duration-200 active:scale-[0.985] ${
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
                      {isLocalOfflineTrack(track) ? (
                        <span className="text-[11px] text-[var(--text-muted)] truncate block text-left max-w-full">
                          {track.artistName}
                        </span>
                      ) : (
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
                      )}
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
                </LongPressDiv>
              );
            })}
          </div>
        </div>
      )}

      <CollectionDetailModal
        target={detailModalState?.target || null}
        startEditing={Boolean(detailModalState?.startEditing)}
        onClose={() => setDetailModalState(null)}
        onSelectArtist={onSelectArtist}
        onOpenTrackDetails={onOpenTrackDetails}
      />
    </section>
  );
};
