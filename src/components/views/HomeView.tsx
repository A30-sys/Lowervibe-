import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Disc3,
  HardDrive,
  Heart,
  Info,
  ListMusic,
  Loader2,
  MapPin,
  Music2,
  Pause,
  Play,
  RefreshCw,
  Shuffle,
  Trophy,
  Upload,
  UserPlus,
  WifiOff,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useAudio, usePlaybackTime } from '../../context/AudioContext';
import { useAuth } from '../../context/AuthContext';
import { getLocalizedGreeting, useLanguage } from '../../context/LanguageContext';
import { useOfflineQueue } from '../../context/OfflineQueueContext';
import { useRouter } from '../../context/RouterContext';
import { useToast } from '../../context/ToastContext';
import { matchesLocationFilter } from '../../data/regions';
import { useDayNightCadence } from '../../hooks/useDayNightCadence';
import { useLongPress } from '../../hooks/useLongPress';
import { usePlatformSync } from '../../hooks/usePlatformSync';
import {
  DetectedLocation,
  detectRealDeviceLocation,
  getSavedDetectedLocation,
} from '../../services/locationService';
import { Track } from '../../types';
import { DEFAULT_ARTWORK_SVG, DEFAULT_AVATAR_SVG } from '../../utils/artworkFallback';
import { analyzeCollectionForDisplay } from '../../utils/collectionDescriptions';
import {
  formatNumber,
  formatTime,
  formatTotalDuration,
  isLocalOfflineTrack,
  sumTracksDurationSeconds,
} from '../../utils/formatters';
import { normalizeGenreCategory, translateGenreCategory } from '../../utils/genreCategories';
import { triggerHaptic } from '../../utils/haptics';
import {
  mixTracksForVisit,
  recordLeadTrackIds,
} from '../../utils/mixEngine';
import { AnimatedReminderIcon } from '../common/AnimatedReminderIcon';
import {
  CollectionDetailModal,
  CollectionDetailTarget,
} from '../common/CollectionDetailModal';
import { CollectionOptionsMenu } from '../common/CollectionOptionsMenu';
import { GooeyPlusButton } from '../common/HighCraftMotion';
import { HeroSkeleton, ShelfSkeleton } from '../common/LoadingSkeleton';
import { LazySlideImage } from '../common/LazySlideImage';
import { LongPressDiv } from '../common/LongPressDiv';
import {
  ClimbingArtworkStack,
  ContributingArtworkStrip,
  PlaylistArtworkCollage,
} from '../common/PlaylistArtworkCollage';
import { VerifiedArtistBadge } from '../common/VerifiedArtistBadge';
import { AllCollectionsExplorer } from '../home/AllCollectionsExplorer';
import { SafeImage } from '../SafeImage';
import { HeroFeaturedCard } from '../hero/HeroFeaturedCard';
import { NewReleasesShelf } from '../shelves/NewReleasesShelf';
import { TopTenShelf } from '../shelves/TopTenShelf';
import { VibeTrendsShelf } from '../shelves/VibeTrendsShelf';
import { AllTracksSection } from '../tracks/AllTracksSection';

const ResumeSongCard: React.FC<{
  track: Track;
  listenedSec: number;
  durationSec: number;
  isCurrent: boolean;
  isPlaying: boolean;
  onPlay: () => void;
  onOpenTrackDetails: (track: Track) => void;
  onSelectArtist: (artistId: string) => void;
}> = React.memo(({
  track,
  listenedSec,
  durationSec,
  isCurrent,
  isPlaying,
  onPlay,
  onOpenTrackDetails,
  onSelectArtist,
}) => {
  const { t } = useLanguage();
  const { setActiveDetailTrack, isBuffering } = useAudio();
  const { currentTime } = usePlaybackTime();
  const isCurrentLoading = isCurrent && isBuffering;
  const isCurrentPlaying = isCurrent && isPlaying;
  const elapsed = isCurrent ? currentTime : listenedSec;
  const safeDuration = Math.max(1, durationSec);
  const remainingSec = Math.max(0, safeDuration - elapsed);
  const pct = Math.min(100, Math.max(0, (elapsed / safeDuration) * 100));
  const { isPressing, bind: longPressBind } = useLongPress({
    onLongPress: () => setActiveDetailTrack(track),
  });

  return (
    <div
      {...longPressBind}
      onClick={onPlay}
      className={`flex flex-col gap-2.5 p-3 sm:p-3.5 rounded-2xl bg-[var(--surface)] hover:bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--border-strong)] transition cursor-pointer${
        isPressing ? ' lv-longpress-active' : ''
      }`}
    >
      <div className="flex items-center gap-3.5">
        <SafeImage
          src={track.coverArt || DEFAULT_ARTWORK_SVG}
          alt={track.title}
          fallbackSrc={DEFAULT_ARTWORK_SVG}
          referrerPolicy="no-referrer"
          containerClassName="w-12 h-12 rounded-xl shrink-0 border border-[var(--border)]"
          className="w-full h-full object-cover"
        />
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenTrackDetails(track);
            }}
            className="text-xs sm:text-sm font-bold text-[var(--text)] hover:text-[var(--accent-text)] hover:underline line-clamp-1 text-left cursor-pointer"
          >
            {track.title}
          </button>
          <p className="text-[11px] text-[var(--text-muted)] truncate">
            {isLocalOfflineTrack(track) ? (
              <span>{track.artistName}</span>
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectArtist(track.artistId);
                }}
                className="hover:text-[var(--text)] hover:underline cursor-pointer"
              >
                {track.artistName}
              </button>
            )}
            {' · '}
            <span className="font-mono tabular-nums">
              {t('time_left', '{time} left', { time: formatTime(remainingSec) })}
            </span>
          </p>
        </div>
        <div
          className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${
            isCurrentPlaying || isCurrentLoading
              ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
              : 'bg-[var(--surface-2)] text-[var(--text)]'
          }`}
        >
          {isCurrentLoading ? (
            <Loader2 className="w-4 h-4 animate-lv-spin" />
          ) : isCurrentPlaying ? (
            <Pause className="w-4 h-4 fill-current" />
          ) : (
            <Play className="w-4 h-4 fill-current ml-0.5" />
          )}
        </div>
      </div>
      <div className="h-1 w-full rounded-full bg-[var(--surface-2)] overflow-hidden">
        <div
          className="h-full bg-[var(--accent)] rounded-full transition-[width] duration-200"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
});

interface HomeViewProps {
  onSelectArtist: (artistId: string) => void;
  onOpenTrackDetails: (track?: Track) => void;
  onOpenLegal: (type: 'terms' | 'privacy') => void;
  onOpenStudio: () => void;
  onSelectCategory?: (category: string) => void;
}

interface ShelfSectionProps {
  title: string;
  subtitle: string;
  items: Track[];
  currentTrackId?: string;
  isPlaying: boolean;
  onPlayTrack: (track: Track) => void;
  onPlayAll?: (items: Track[]) => void;
  onSelectArtist: (artistId: string) => void;
  onOpenTrackDetails?: (track: Track) => void;
  playAllLabel: string;
  minItems?: number;
}

const HorizontalTrackShelf: React.FC<ShelfSectionProps> = React.memo(({
  title,
  subtitle,
  items,
  currentTrackId,
  isPlaying,
  onPlayTrack,
  onPlayAll,
  onSelectArtist,
  onOpenTrackDetails,
  playAllLabel,
  minItems = 3,
}) => {
  const { setActiveDetailTrack, isBuffering } = useAudio();
  if (items.length < minItems) return null;

  return (
    <section className="space-y-4 lv-shelf-contain">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg sm:text-xl font-extrabold font-heading text-[var(--text)] truncate">
            {title}
          </h2>
          <p className="text-xs text-[var(--text-muted)] truncate">{subtitle}</p>
        </div>
        {onPlayAll && items.length > 0 && (
          <button
            type="button"
            onClick={() => onPlayAll(items)}
            className="px-3.5 py-2 rounded-2xl bg-[var(--surface)] hover:bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--border-strong)] text-xs font-bold text-[var(--text)] inline-flex items-center gap-1.5 shrink-0 transition active:scale-95 cursor-pointer min-h-[44px] whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>{playAllLabel}</span>
          </button>
        )}
      </div>

      <div className="flex items-stretch gap-3.5 overflow-x-auto pb-2 scrollbar-none snap-x snap-mandatory">
        {items.map((track) => {
          const isCurrent = currentTrackId === track.id;
          const isCurrentLoading = isCurrent && isBuffering;
          const isCurrentPlaying = isCurrent && isPlaying;
          return (
            <LongPressDiv
              key={track.id}
              onLongPress={() => setActiveDetailTrack(track)}
              onClick={() => onPlayTrack(track)}
              className={`lv-card-interactive group shrink-0 snap-start w-[188px] sm:w-[224px] p-3.5 rounded-[24px] bg-[var(--surface)] hover:bg-[var(--surface-2)] border cursor-pointer space-y-3 ${
                isCurrent
                  ? 'border-[var(--accent)]/60 ring-1 ring-[var(--accent)]/25'
                  : 'border-[var(--border)] hover:border-[var(--border-strong)]'
              }`}
            >
              <div className="relative aspect-square w-full rounded-2xl overflow-hidden bg-[var(--surface-2)] border border-[var(--border)] shadow-sm">
                <LazySlideImage
                  src={track.coverArt || DEFAULT_ARTWORK_SVG}
                  alt={track.title}
                  containerClassName="w-full h-full"
                  className="group-hover:scale-105 transition-transform duration-300"
                  watermark
                  watermarkPosition="bottom-left"
                />
                <div
                  className={`absolute bottom-2.5 right-2.5 w-12 h-12 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] flex items-center justify-center shadow-lg transition-all duration-150 ${
                    isCurrentPlaying || isCurrentLoading
                      ? 'opacity-100 scale-100'
                      : 'opacity-95 sm:opacity-0 sm:translate-y-1 sm:group-hover:opacity-100 sm:group-hover:translate-y-0'
                  }`}
                >
                  {isCurrentLoading ? (
                    <Loader2 className="w-5 h-5 animate-lv-spin" />
                  ) : isCurrentPlaying ? (
                    <Pause className="w-5 h-5 fill-current" />
                  ) : (
                    <Play className="w-5 h-5 fill-current ml-0.5" />
                  )}
                </div>
              </div>
              <div className="space-y-1 px-0.5">
                {onOpenTrackDetails ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenTrackDetails(track);
                    }}
                    className="text-sm sm:text-base font-extrabold font-heading text-[var(--text)] hover:text-[var(--accent-text)] hover:underline line-clamp-2 leading-snug text-left block w-full cursor-pointer"
                  >
                    {track.title}
                  </button>
                ) : (
                  <h3 className="text-sm sm:text-base font-extrabold font-heading text-[var(--text)] line-clamp-2 leading-snug">
                    {track.title}
                  </h3>
                )}
                {isLocalOfflineTrack(track) ? (
                  <span className="text-xs text-[var(--text-muted)] truncate block text-left max-w-full">
                    {track.artistName}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectArtist(track.artistId);
                    }}
                    className="text-xs text-[var(--text-muted)] hover:text-[var(--text)] truncate block text-left max-w-full cursor-pointer"
                  >
                    {track.artistName}
                  </button>
                )}
              </div>
            </LongPressDiv>
          );
        })}
      </div>
    </section>
  );
});

export const HomeView: React.FC<HomeViewProps> = ({
  onSelectArtist,
  onOpenTrackDetails,
  onOpenStudio,
  onSelectCategory = () => {},
}) => {
  const {
    tracks,
    albums,
    artists,
    playlists,
    offlineTrackIds,
    isCatalogLoaded,
    catalogError,
    retryCatalogLoad,
    playHistory,
    currentTrack,
    isPlaying,
    isBuffering,
    playTrack,
    playTrackList,
    togglePlayPause,
    openFullscreenPlayer,
    addToQueue,
    playNextInQueue,
    toggleLikePlaylist,
    recordPlaylistPlay,
    deletePublicPlaylist,
    downloadPlaylistOffline,
    downloadTrackBatch,
    removeTracksOfflineBatch,
    selectedCountry,
    setSelectedCountry,
    visitSeed: audioVisitSeed,
    refreshVisitMix,
  } = useAudio();
  const [detectedLocation, setDetectedLocation] = useState<DetectedLocation | null>(() =>
    getSavedDetectedLocation()
  );
  const [isDetectingLocation, setIsDetectingLocation] = useState(false);

  useEffect(() => {
    const onLocUpdate = (e: Event) => {
      const detail = (e as CustomEvent<DetectedLocation>).detail;
      if (detail?.country) setDetectedLocation(detail);
    };
    window.addEventListener('lowervibe:location-updated', onLocUpdate);
    return () => window.removeEventListener('lowervibe:location-updated', onLocUpdate);
  }, []);

  const handleRefreshLocation = async () => {
    if (isDetectingLocation) return;
    triggerHaptic('tap');
    setIsDetectingLocation(true);
    try {
      const found = await detectRealDeviceLocation({ forceRefresh: true, timeoutMs: 9000 });
      if (found) {
        setDetectedLocation(found);
        if (found.country && found.country !== 'Global') {
          setSelectedCountry(found.country);
        }
        showToast(
          language === 'ny'
            ? `Malo anu apezeka: ${found.displayLabel}`
            : `Location updated: ${found.displayLabel}`,
          'success'
        );
      } else {
        showToast(
          language === 'ny'
            ? 'Talephera kupeza malo. Onani GPS kapena chilolezo cha malo.'
            : 'Could not detect GPS location. Check location permission.',
          'info'
        );
      }
    } finally {
      setIsDetectingLocation(false);
    }
  };
  const { isOnline } = useOfflineQueue();
  const { currentUser, toggleFollowArtist } = useAuth();
  const { language, t } = useLanguage();
  const { navigate } = useRouter();
  const { showToast } = useToast();
  const { syncWholePlatform, isSyncing, syncStage } = usePlatformSync();
  const {
    flowPhase,
    isEarlyMorningWake,
    isNightSession,
    activeSessionTracks,
    morningFreshupTracks,
    nightSessionTracks,
  } = useDayNightCadence();
  const isNy = language === 'ny';
  const [selectedGenre, setSelectedGenre] = useState<string>('All');
  const [flowTrackIndex, setFlowTrackIndex] = useState(0);
  const [flowTapPulse, setFlowTapPulse] = useState(false);
  const flowTapTimerRef = useRef<number | null>(null);
  const visitSeed = audioVisitSeed;
  const setVisitSeed = () => refreshVisitMix();
  const [collectionModal, setCollectionModal] = useState<{
    target: CollectionDetailTarget;
    startEditing?: boolean;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (flowTapTimerRef.current !== null) {
        window.clearTimeout(flowTapTimerRef.current);
      }
    };
  }, []);

  const offlineTrackIdSet = useMemo(() => new Set(offlineTrackIds), [offlineTrackIds]);

  const publicTracks = useMemo(
    () => tracks.filter((tr) => !tr.isDraft && !tr.isDeranked),
    [tracks]
  );

  const offlineDownloadedTracks = useMemo(() => {
    if (offlineTrackIds.length === 0) return [];
    const idSet = new Set(offlineTrackIds);
    return publicTracks.filter((tr) => idSet.has(tr.id));
  }, [publicTracks, offlineTrackIds]);

  // Normalized live genre chips computed strictly from stored public tracks
  const topGenres = useMemo(() => {
    const counts = new Map<string, { label: string; score: number }>();
    for (const tr of publicTracks) {
      const canonical = normalizeGenreCategory(tr.genre);
      if (!canonical || canonical === 'Other') continue;
      const prev = counts.get(canonical) || { label: canonical, score: 0 };
      prev.score += 10 + (tr.plays || 0);
      counts.set(canonical, prev);
    }
    return Array.from(counts.values())
      .sort((a, b) => b.score - a.score)
      .slice(0, 8)
      .map((item) => item.label);
  }, [publicTracks]);

  const genreSpotlightTracks = useMemo(() => {
    if (!selectedGenre || selectedGenre === 'All') return [];
    const target = normalizeGenreCategory(selectedGenre);
    return publicTracks
      .filter((tr) => normalizeGenreCategory(tr.genre) === target)
      .sort((a, b) => (b.plays || 0) - (a.plays || 0))
      .slice(0, 10);
  }, [publicTracks, selectedGenre]);

  const handleTrackPlay = (track: Track) => {
    if (currentTrack?.id === track.id) {
      togglePlayPause();
    } else {
      playTrack(track);
    }
  };

  const handlePlayMix = (shuffleAll: boolean) => {
    if (publicTracks.length === 0) return;
    const pool = shuffleAll
      ? [...publicTracks].sort(() => Math.random() - 0.5)
      : [...publicTracks].sort((a, b) => (b.plays || 0) + (b.likes || 0) * 2 - ((a.plays || 0) + (a.likes || 0) * 2));
    playTrackList(pool.slice(0, 20), 0);
    showToast(
      shuffleAll
        ? t('shuffling_tracks', 'Shuffling tracks')
        : t('playing_top_mix', 'Playing top mix')
    );
  };

  const handlePlatformRefresh = async () => {
    if (isSyncing) return;
    triggerHaptic('tap');
    const result = await syncWholePlatform({ reason: 'button' });
    refreshVisitMix();
    if (result.offline) {
      showToast(
        language === 'ny'
          ? 'Muli popanda intaneti — mndandanda wanu wakonzedwa.'
          : 'Offline — local library refreshed.',
        'info'
      );
      return;
    }
    if (result.ok) {
      triggerHaptic('confirm');
      showToast(
        language === 'ny'
          ? `Pulatifomu yakonzedwa`
          : `Platform refreshed`,
        'success'
      );
    } else {
      retryCatalogLoad();
    }
  };

  // Real Continue Listening tracks from actual playHistory + active resumed track (deduped by trackId, sorted by last played)
  const continueListening = useMemo(() => {
    const byId = new Map<
      string,
      { track: Track; listenedSec: number; durationSec: number; playedAtMs: number }
    >();

    if (currentTrack && !currentTrack.isDraft && !currentTrack.isDeranked && !isLocalOfflineTrack(currentTrack)) {
      const dur = Math.max(1, currentTrack.durationSeconds || currentTrack.metadata?.Duration || 0);
      byId.set(currentTrack.id, {
        track: currentTrack,
        listenedSec: Math.min(
          dur,
          playHistory.find((h) => h.trackId === currentTrack.id)?.listenedDurationSeconds || 0
        ),
        durationSec: dur,
        playedAtMs: Date.now(),
      });
    }

    const sortedHistory = [...playHistory].sort(
      (a, b) => new Date(b.playedAt || 0).getTime() - new Date(a.playedAt || 0).getTime()
    );

    for (const item of sortedHistory) {
      const liveTrack = publicTracks.find((t) => t.id === item.trackId);
      if (liveTrack && !byId.has(liveTrack.id)) {
        const dur = Math.max(1, liveTrack.durationSeconds || liveTrack.metadata?.Duration || 0);
        byId.set(liveTrack.id, {
          track: liveTrack,
          listenedSec: Math.min(dur, Math.max(0, item.listenedDurationSeconds || 0)),
          durationSec: dur,
          playedAtMs: new Date(item.playedAt || 0).getTime(),
        });
      }
      if (byId.size >= 8) break;
    }

    return Array.from(byId.values()).sort((a, b) => b.playedAtMs - a.playedAtMs);
  }, [playHistory, currentTrack, publicTracks]);

  // Spotlight Artists with real catalog tracks
  const spotlightArtists = useMemo(() => {
    const trackCountByArtist = new Map<string, number>();
    const playsByArtist = new Map<string, number>();
    for (const t of publicTracks) {
      trackCountByArtist.set(t.artistId, (trackCountByArtist.get(t.artistId) || 0) + 1);
      playsByArtist.set(t.artistId, (playsByArtist.get(t.artistId) || 0) + (t.plays || 0));
    }

    return artists
      .map((artist) => ({
        artist,
        songCount: trackCountByArtist.get(artist.id) || 0,
        totalPlays: playsByArtist.get(artist.id) || 0,
      }))
      .filter((entry) => entry.songCount > 0 || (entry.artist.followersCount || 0) > 0)
      .sort(
        (a, b) =>
          b.totalPlays +
          (b.artist.followersCount || 0) * 5 -
          (a.totalPlays + (a.artist.followersCount || 0) * 5)
      )
      .slice(0, 10);
  }, [artists, publicTracks]);

  // Public Community Playlists with real resolved tracks
  const publicPlaylists = useMemo(() => {
    const trackMap = new Map(publicTracks.map((t) => [t.id, t]));
    return playlists
      .filter((pl) => pl.isPublic !== false && Array.isArray(pl.trackIds) && pl.trackIds.length > 0)
      .map((pl) => {
        const resolvedTracks = pl.trackIds
          .map((id) => trackMap.get(id))
          .filter((t): t is Track => Boolean(t));
        return { playlist: pl, resolvedTracks };
      })
      .filter((item) => item.resolvedTracks.length > 0)
      .sort(
        (a, b) =>
          (b.playlist.likes || 0) * 3 +
          (b.playlist.plays || 0) -
          ((a.playlist.likes || 0) * 3 + (a.playlist.plays || 0))
      )
      .slice(0, 8);
  }, [playlists, publicTracks]);

  // Published Albums & EPs with real resolved tracks
  const publicAlbums = useMemo(() => {
    const trackMap = new Map(publicTracks.map((tr) => [tr.id, tr]));
    return albums
      .filter((al) => !al.isDraft)
      .map((al) => {
        const byId = al.trackIds
          .map((id) => trackMap.get(id))
          .filter((tr): tr is Track => Boolean(tr));
        const byRef = publicTracks
          .filter((tr) => tr.albumId === al.id && !al.trackIds.includes(tr.id))
          .sort((a, b) => (a.trackNumber || 999) - (b.trackNumber || 999));
        const resolvedTracks = [...byId, ...byRef];
        return { album: al, resolvedTracks };
      })
      .filter((item) => item.resolvedTracks.length > 0)
      .slice(0, 10);
  }, [albums, publicTracks]);

  // Fresh mixed recommendations on every visit (prioritizes user's liked/history/preferred genres + fresh discovery)
  const recommendedTracks = useMemo(() => {
    if (publicTracks.length === 0) return [];
    const likedSet = new Set(currentUser?.likedTrackIds || []);
    const followedSet = new Set(currentUser?.followingArtistIds || []);
    const affinityGenres = new Set<string>();
    for (const g of currentUser?.preferredGenres || []) {
      if (g) affinityGenres.add(normalizeGenreCategory(g).toLowerCase());
    }
    for (const tr of publicTracks) {
      if (likedSet.has(tr.id) && tr.genre) {
        affinityGenres.add(normalizeGenreCategory(tr.genre).toLowerCase());
      }
    }
    for (const h of playHistory) {
      if (h.track?.genre) {
        affinityGenres.add(normalizeGenreCategory(h.track.genre).toLowerCase());
      }
    }

    const affinityPool: Track[] = [];
    const discoveryPool: Track[] = [];
    for (const tr of publicTracks) {
      const normGenre = normalizeGenreCategory(tr.genre).toLowerCase();
      if (affinityGenres.has(normGenre) || followedSet.has(tr.artistId)) {
        affinityPool.push(tr);
      } else {
        discoveryPool.push(tr);
      }
    }

    const mixedAffinity = mixTracksForVisit(affinityPool, visitSeed, { salt: 17 });
    const mixedDiscovery = mixTracksForVisit(discoveryPool, visitSeed, { salt: 53 });
    const combined: Track[] = [];
    const seen = new Set<string>();
    const maxCount = Math.min(10, publicTracks.length);

    // Interleave personalized picks and broader catalog discovery so every visit feels fresh
    let ai = 0;
    let di = 0;
    while (combined.length < maxCount && (ai < mixedAffinity.length || di < mixedDiscovery.length)) {
      if (ai < mixedAffinity.length) {
        const pick = mixedAffinity[ai++];
        if (!seen.has(pick.id)) {
          seen.add(pick.id);
          combined.push(pick);
        }
      }
      if (combined.length < maxCount && ai < mixedAffinity.length) {
        const pick2 = mixedAffinity[ai++];
        if (!seen.has(pick2.id)) {
          seen.add(pick2.id);
          combined.push(pick2);
        }
      }
      if (combined.length < maxCount && di < mixedDiscovery.length) {
        const pickD = mixedDiscovery[di++];
        if (!seen.has(pickD.id)) {
          seen.add(pickD.id);
          combined.push(pickD);
        }
      }
    }

    return combined;
  }, [
    publicTracks,
    currentUser?.likedTrackIds,
    currentUser?.followingArtistIds,
    currentUser?.preferredGenres,
    playHistory,
    visitSeed,
  ]);

  useEffect(() => {
    if (recommendedTracks.length > 0) {
      recordLeadTrackIds(recommendedTracks.slice(0, 3).map((t) => t.id));
    }
  }, [recommendedTracks]);

  // Personalized Shelf 1: Daily Mix (prefers user's signup/liked/played genres, shuffled per visit; min 3 items)
  const dailyMixTracks = useMemo(() => {
    if (publicTracks.length < 3) return [];
    const likedSet = new Set(currentUser?.likedTrackIds || []);
    const affinityGenres = new Set<string>();
    for (const g of currentUser?.preferredGenres || []) {
      if (g) affinityGenres.add(g.trim().toLowerCase());
    }
    for (const t of publicTracks) {
      if (likedSet.has(t.id) && t.genre) affinityGenres.add(t.genre.toLowerCase());
    }
    for (const h of playHistory) {
      if (h.track?.genre) affinityGenres.add(h.track.genre.toLowerCase());
    }

    const matching =
      affinityGenres.size > 0
        ? publicTracks.filter((t) => t.genre && affinityGenres.has(t.genre.toLowerCase()))
        : publicTracks;
    const pool = matching.length >= 3 ? matching : publicTracks;
    return mixTracksForVisit(pool, visitSeed, { salt: 101 }).slice(0, 8);
  }, [publicTracks, currentUser?.likedTrackIds, currentUser?.preferredGenres, playHistory, visitSeed]);

  const preferredGenreTracks = useMemo(() => {
    const picked = (currentUser?.preferredGenres || []).map((g) => g.trim().toLowerCase()).filter(Boolean);
    if (picked.length === 0) return [];
    const pickedSet = new Set(picked);
    const matched = publicTracks.filter(
      (t) => t.genre && pickedSet.has(t.genre.trim().toLowerCase())
    );
    return mixTracksForVisit(matched, visitSeed, { salt: 203 }).slice(0, 10);
  }, [publicTracks, currentUser?.preferredGenres, visitSeed]);

  // Personalized Shelf 2: Because you played [LastTrack] (min 3 similar tracks, mixed per visit)
  const becauseYouPlayed = useMemo(() => {
    const anchor = continueListening[0]?.track;
    if (!anchor) return { anchorTitle: '', items: [] as Track[] };
    const related = publicTracks.filter(
      (t) =>
        t.id !== anchor.id &&
        ((t.genre && anchor.genre && t.genre.toLowerCase() === anchor.genre.toLowerCase()) ||
          t.artistId === anchor.artistId ||
          (t.region && anchor.region && t.region === anchor.region))
    );
    return {
      anchorTitle: anchor.title,
      items: mixTracksForVisit(related, visitSeed, { salt: 307 }).slice(0, 8),
    };
  }, [continueListening, publicTracks, visitSeed]);

  // Personalized Shelf 3: Fresh from artists you follow (min 3 items)
  const followedArtistTracks = useMemo(() => {
    const following = new Set(currentUser?.followingArtistIds || []);
    if (following.size === 0) return [];
    return publicTracks
      .filter((t) => following.has(t.artistId))
      .sort(
        (a, b) =>
          new Date(b.releaseDate || b.createdAt || 0).getTime() -
          new Date(a.releaseDate || a.createdAt || 0).getTime()
      )
      .slice(0, 8);
  }, [publicTracks, currentUser?.followingArtistIds]);

  // Recently Played from real listening history (unique public tracks)
  const recentlyPlayedTracks = useMemo(() => {
    const seen = new Set<string>();
    const out: Track[] = [];
    const sortedHistory = [...playHistory].sort(
      (a, b) => new Date(b.playedAt || 0).getTime() - new Date(a.playedAt || 0).getTime()
    );
    for (const item of sortedHistory) {
      const liveTrack = publicTracks.find((t) => t.id === item.trackId);
      if (liveTrack && !seen.has(liveTrack.id)) {
        seen.add(liveTrack.id);
        out.push(liveTrack);
      }
      if (out.length >= 10) break;
    }
    return out;
  }, [playHistory, publicTracks]);

  // Trending in Malawi from real Malawi catalog tracks
  const malawiTrendingTracks = useMemo(() => {
    return publicTracks
      .filter((t) => matchesLocationFilter(t.region, 'Malawi'))
      .sort((a, b) => (b.plays || 0) * 2 + (b.likes || 0) - ((a.plays || 0) * 2 + (a.likes || 0)))
      .slice(0, 10);
  }, [publicTracks]);

  // Core African genres requested on Home (only populated when matching real tracks exist)
  const coreGenreShelves = useMemo(() => {
    const specs: Array<{ key: string; genreName: string; aliases: string[]; subKey: string; subDefault: string }> = [
      {
        key: 'afro-pop',
        genreName: 'Afro-Pop',
        aliases: ['afro-pop', 'afropop', 'afro pop', 'afrobeats', 'afrofusion', 'afro-fusion'],
        subKey: 'genre_shelf_sub',
        subDefault: 'Selected {genre} releases on LOWERVIBE',
      },
      {
        key: 'amapiano',
        genreName: 'Amapiano',
        aliases: ['amapiano'],
        subKey: 'genre_shelf_sub',
        subDefault: 'Selected {genre} releases on LOWERVIBE',
      },
      {
        key: 'dancehall',
        genreName: 'Dancehall',
        aliases: ['dancehall', 'reggae', 'ragga'],
        subKey: 'genre_shelf_sub',
        subDefault: 'Selected {genre} releases on LOWERVIBE',
      },
      {
        key: 'hip-hop',
        genreName: 'Hip-Hop & Rap',
        aliases: ['hip-hop', 'hip hop', 'rap', 'hip-hop & rap', 'trap', 'drill'],
        subKey: 'genre_shelf_sub',
        subDefault: 'Selected {genre} releases on LOWERVIBE',
      },
      {
        key: 'gospel',
        genreName: 'Gospel',
        aliases: ['gospel', 'worship', 'praise', 'christian'],
        subKey: 'genre_shelf_sub',
        subDefault: 'Selected {genre} releases on LOWERVIBE',
      },
    ];

    return specs
      .map((spec, idx) => {
        const matched = publicTracks.filter((tr) => {
          const raw = (tr.genre || '').trim().toLowerCase();
          const canonical = normalizeGenreCategory(tr.genre).toLowerCase();
          return spec.aliases.some((a) => raw === a || raw.includes(a) || canonical === a);
        });
        return {
          ...spec,
          items: mixTracksForVisit(matched, visitSeed, { salt: 400 + idx }).slice(0, 8),
        };
      })
      .filter((s) => s.items.length > 0);
  }, [publicTracks, visitSeed]);

  // Regional African discovery (African countries excluding Malawi)
  const regionalAfricaTracks = useMemo(() => {
    const africanRegions = new Set([
      'nigeria',
      'south africa',
      'zambia',
      'tanzania',
      'kenya',
      'ghana',
      'uganda',
      'zimbabwe',
      'mozambique',
      'angola',
      'drc',
      'congo',
      'cameroon',
      'ethiopia',
      'senegal',
      'ivory coast',
      "cote d'ivoire",
      'botswana',
      'namibia',
      'rwanda',
      'africa',
    ]);
    return publicTracks
      .filter((t) => {
        const reg = (t.region || '').trim().toLowerCase();
        return Boolean(reg) && reg !== 'malawi' && africanRegions.has(reg);
      })
      .sort((a, b) => (b.plays || 0) - (a.plays || 0))
      .slice(0, 10);
  }, [publicTracks]);

  // Personalized Shelf 4: Trending in [Country] (min 3 items)
  const countryTrending = useMemo(() => {
    if (!selectedCountry || selectedCountry === 'Global') return [];
    return publicTracks
      .filter((t) => matchesLocationFilter(t.region, selectedCountry))
      .sort((a, b) => (b.plays || 0) - (a.plays || 0))
      .slice(0, 8);
  }, [publicTracks, selectedCountry]);

  // Real user activity summary parts (only shown when > 0)
  const activityParts = useMemo(() => {
    if (!currentUser) return [];
    const parts: string[] = [];
    const likedCount = currentUser.likedTrackIds?.length || 0;
    const followingCount = currentUser.followingArtistIds?.length || 0;
    const playedCount = playHistory.length;
    if (likedCount > 0) parts.push(t('liked_count_short', '{count} liked', { count: likedCount }));
    if (followingCount > 0) parts.push(t('following_count_short', '{count} following', { count: followingCount }));
    if (playedCount > 0) parts.push(t('recently_played_count_short', '{count} recently played', { count: playedCount }));
    return parts;
  }, [currentUser, playHistory.length, t]);

  // 1. Skeleton Loading State (never stall when offline)
  if (!isCatalogLoaded && tracks.length === 0 && isOnline) {
    return (
      <div className="space-y-8 pb-8">
        <HeroSkeleton />
        <ShelfSkeleton count={4} />
        <ShelfSkeleton count={4} />
      </div>
    );
  }

  // 2. Catalog Error State with Retry (only when truly empty and online)
  if (catalogError && tracks.length === 0 && isOnline) {
    return (
      <div className="py-16">
        <div className="max-w-md mx-auto p-8 rounded-[28px] bg-[var(--surface)] border border-[var(--border)] text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[var(--danger)]/15 text-[var(--danger)] flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg font-extrabold font-heading text-[var(--text)]">
              {t('could_not_load_music', 'Could not load music')}
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-muted)]">{catalogError}</p>
          </div>
          <button
            type="button"
            onClick={handlePlatformRefresh}
            disabled={isSyncing}
            className="px-5 py-3 rounded-2xl bg-[var(--accent)] text-[var(--accent-contrast)] font-bold text-sm inline-flex items-center gap-2 cursor-pointer min-h-[48px] disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>{t('try_again', 'Try again')}</span>
          </button>
        </div>
      </div>
    );
  }

  // 3. Offline Empty Cache State (when visitor opens offline before ever caching any tracks)
  if (!isOnline && publicTracks.length === 0) {
    return (
      <div className="space-y-8 pb-8">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-extrabold font-heading text-[var(--text)]">
            {getLocalizedGreeting(language, currentUser?.name)}
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-muted)]">
            {language === 'ny' ? 'Simuli pa intaneti' : 'Offline mode · Local cache'}
          </p>
        </div>

        <div className="max-w-lg mx-auto p-8 sm:p-10 rounded-[28px] bg-[var(--surface)] border border-[var(--border)] text-center space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/35 text-amber-500 flex items-center justify-center mx-auto">
            <WifiOff className="w-7 h-7" />
          </div>
          <div className="space-y-2">
            <h2 className="text-xl font-extrabold font-heading text-[var(--text)]">
              {language === 'ny' ? 'Palibe nyimbo zosungidwa pa chipangizochi' : 'No cached songs on this device yet'}
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed">
              {language === 'ny'
                ? 'Lumikizani ku intaneti kuti mumvere kapena kusunga nyimbo zoti muzimvera popanda ma bando.'
                : 'Connect once to browse the catalog or save songs for offline listening.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={handlePlatformRefresh}
              disabled={isSyncing}
              className="px-5 py-3 rounded-2xl bg-[var(--accent)] text-[var(--accent-contrast)] font-bold text-sm inline-flex items-center gap-2 hover:brightness-95 active:scale-95 transition cursor-pointer min-h-[48px] disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{language === 'ny' ? 'Yesaninso' : 'Reconnect'}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/library?tab=downloads')}
              className="px-5 py-3 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] font-semibold text-sm inline-flex items-center gap-2 cursor-pointer min-h-[48px]"
            >
              <HardDrive className="w-4 h-4 text-[var(--accent-text)]" />
              <span>{language === 'ny' ? 'Zosungidwa' : 'Downloads'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 4. Designed Empty Catalog State (online with zero tracks)
  if (isCatalogLoaded && publicTracks.length === 0) {
    return (
      <div className="space-y-8 pb-8">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-extrabold font-heading text-[var(--text)]">
            {getLocalizedGreeting(language, currentUser?.name)}
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-muted)]">
            {t('music_feed_for', 'Music feed for {country}', {
              country: selectedCountry || 'Africa',
            })}
          </p>
        </div>

        <div className="max-w-lg mx-auto p-8 sm:p-10 rounded-[28px] bg-[var(--surface)] border border-[var(--border)] text-center space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-[var(--violet)] flex items-center justify-center mx-auto">
            <Music2 className="w-7 h-7" />
          </div>
          <div className="space-y-2">
            <h2 className="text-xl font-extrabold font-heading text-[var(--text)]">
              {t('no_songs_yet', 'No songs uploaded yet')}
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed">
              {t(
                'no_songs_yet_sub',
                'Share the first track on LOWERVIBE and listeners can stream it right away.'
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={handlePlatformRefresh}
              disabled={isSyncing}
              className="px-6 py-3 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] font-bold text-sm inline-flex items-center gap-2 hover:border-[var(--border-strong)] active:scale-95 transition cursor-pointer min-h-[48px] disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{t('try_again', 'Refresh catalog')}</span>
            </button>
            <button
              type="button"
              onClick={onOpenStudio}
              className="px-6 py-3 rounded-2xl bg-[var(--accent)] text-[var(--accent-contrast)] font-bold text-sm inline-flex items-center gap-2 hover:brightness-95 active:scale-95 transition cursor-pointer min-h-[48px]"
            >
              <Upload className="w-4 h-4" />
              <span>{t('upload_a_song', 'Upload a song')}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 sm:space-y-10 animate-fadeIn pb-6">
      {/* Greeting, Real Activity Strip & Quick Play Actions */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-extrabold font-heading text-[var(--text)]">
              {getLocalizedGreeting(language, currentUser?.name)}
            </h1>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm text-[var(--text-muted)]">
              <button
                type="button"
                onClick={handleRefreshLocation}
                disabled={isDetectingLocation}
                className="inline-flex items-center gap-1.5 min-h-[34px] text-left hover:text-[var(--accent-text)] transition cursor-pointer disabled:opacity-70"
                title={language === 'ny' ? 'Sinthani malo anu' : 'Detect my real location'}
              >
                <MapPin className={`w-3.5 h-3.5 text-[var(--accent-text)] shrink-0 ${isDetectingLocation ? 'animate-pulse' : ''}`} />
                <span className="font-semibold text-[var(--text)]">
                  {detectedLocation?.displayLabel || selectedCountry || 'Africa'}
                </span>
              </button>
              {activityParts.length > 0 && (
                <span>· {activityParts.join(' · ')}</span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handlePlayMix(false)}
              className="px-5 py-3 rounded-2xl bg-[var(--accent)] text-[var(--accent-contrast)] font-bold text-xs sm:text-sm inline-flex items-center gap-2 hover:brightness-95 active:scale-95 transition cursor-pointer min-h-[48px] whitespace-nowrap"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>{t('play_mix', 'Play mix')}</span>
            </button>
            <button
              type="button"
              onClick={() => handlePlayMix(true)}
              className="px-4 py-3 rounded-2xl bg-[var(--surface)] hover:bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--border-strong)] text-[var(--text)] font-semibold text-xs sm:text-sm inline-flex items-center gap-2 active:scale-95 transition cursor-pointer min-h-[48px] whitespace-nowrap"
            >
              <Shuffle className="w-4 h-4" />
              <span>{t('shuffle', 'Shuffle')}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/charts')}
              className="px-4 py-3 rounded-2xl bg-[var(--surface)] hover:bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--accent)]/50 text-[var(--accent-text)] font-bold text-xs sm:text-sm inline-flex items-center gap-1.5 active:scale-95 transition cursor-pointer min-h-[48px] whitespace-nowrap"
            >
              <Trophy className="w-4 h-4" />
              <span>{language === 'ny' ? 'Tchati' : 'Charts'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handlePlatformRefresh}
              disabled={isSyncing}
              aria-label={language === 'ny' ? 'Konzerani pulatifomu yonse' : 'Refresh & warm platform'}
              title={language === 'ny' ? 'Konzerani pulatifomu yonse' : 'Sync catalog, profile & artwork'}
              className="px-3.5 py-3 rounded-2xl bg-[var(--surface)] hover:bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--border-strong)] text-[var(--text)] font-semibold text-xs sm:text-sm inline-flex items-center gap-2 active:scale-95 transition cursor-pointer min-h-[48px] whitespace-nowrap disabled:opacity-70"
            >
              <RefreshCw
                className={`w-4 h-4 text-[var(--accent-text)] ${isSyncing ? 'animate-spin' : ''}`}
              />
              <span>
                {isSyncing
                  ? syncStage === 'warming'
                    ? language === 'ny'
                      ? 'Ikukonza...'
                      : 'Warming...'
                    : language === 'ny'
                    ? 'Ikupanga sync...'
                    : 'Syncing...'
                  : language === 'ny'
                  ? 'Konza'
                  : 'Refresh'}
              </span>
            </button>
            <GooeyPlusButton
              ariaLabel={language === 'ny' ? 'Zochita zachangu' : 'Quick actions'}
              actions={[
                {
                  id: 'library',
                  label: language === 'ny' ? 'Laibulale' : 'Library',
                  icon: <ListMusic className="w-3.5 h-3.5 text-[var(--accent-text)]" />,
                  onClick: () => navigate('/library?tab=playlists'),
                },
                {
                  id: 'upload',
                  label: language === 'ny' ? 'Ikani' : 'Upload',
                  icon: <Upload className="w-3.5 h-3.5 text-[var(--accent-text)]" />,
                  onClick: () => navigate('/studio'),
                },
                {
                  id: 'discover',
                  label: language === 'ny' ? 'Pezani' : 'Discover',
                  icon: <Disc3 className="w-3.5 h-3.5 text-[var(--accent-text)]" />,
                  onClick: () => navigate('/discover'),
                },
              ]}
            />
          </div>
        </div>

        {/* Live Genre Filter Strip */}
        {topGenres.length > 1 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
            {['All', ...topGenres].map((genreName) => {
              const active = selectedGenre === genreName;
              const displayLabel =
                genreName === 'All'
                  ? t('all', 'All')
                  : translateGenreCategory(genreName, language);
              return (
                <button
                  key={genreName}
                  type="button"
                  onClick={() => setSelectedGenre(genreName)}
                  className={`px-4 py-2.5 rounded-2xl text-xs font-semibold shrink-0 transition active:scale-95 cursor-pointer min-h-[44px] whitespace-nowrap ${
                    active
                      ? 'bg-[var(--accent)] text-[var(--accent-contrast)] font-bold'
                      : 'bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[var(--text)] border border-[var(--border)]'
                  }`}
                >
                  {displayLabel}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Single Active Flow Card with One Big Responsive Floating Celestial Scene & Medium Climbing Songs */}
      {activeSessionTracks.length > 0 && (() => {
        const flowMode =
          flowPhase ||
          (isNightSession ? 'night' : isEarlyMorningWake ? 'morning' : 'launch');

        const flowMeta =
          flowMode === 'night'
            ? {
                kicker: isNy ? 'Nyimbo za Usiku' : 'Night Vibe',
                title: isNy ? 'Nyimbo za Usiku Wabata' : 'Night Session',
                subtitle: isNy
                  ? 'Nyimbo zofewa usiku — dinani kuti mutsegule ndi kumvera.'
                  : 'Smooth late-night sounds — tap to open player & listen.',
                playLabel: isNy ? 'Yambani Usiku' : 'Play Night',
                toastText: isNy ? 'Night Vibe ikuyimba' : 'Playing Night Vibe',
                ambientGradient:
                  'radial-gradient(circle at 82% 38%, rgba(129, 140, 248, 0.24) 0%, rgba(30, 41, 59, 0.14) 44%, transparent 72%)',
              }
            : flowMode === 'morning'
            ? {
                kicker: isNy ? "Nyimbo za M'mawa" : 'Morning Vibe',
                title: isNy ? "Kuwala kwa M'mawa" : 'Morning Sunrise',
                subtitle: isNy
                  ? "Dzukani ndi mphamvu za m'mawa — dinani kuti mutsegule ndi kumvera."
                  : 'Warm sunrise energy — tap to open player & start your day.',
                playLabel: isNy ? "Yambani M'mawa" : 'Play Morning',
                toastText: isNy ? "Morning Vibe ikuyimba" : 'Playing Morning Vibe',
                ambientGradient:
                  'radial-gradient(circle at 82% 72%, rgba(251, 146, 60, 0.24) 0%, rgba(251, 191, 36, 0.14) 40%, transparent 72%)',
              }
            : flowMode === 'launch'
            ? {
                kicker: isNy ? 'Nthawi ya Launch' : 'Launch Time',
                title: isNy ? 'Kuwala kwa Dzuwa la Launch' : 'Launch Sun Flow',
                subtitle: isNy
                  ? 'Dzuwa likuwala ndi nyimbo zamphamvu — dinani kuti mutsegule ndi kumvera.'
                  : 'Bright midday sun momentum — tap to open player & launch right in.',
                playLabel: isNy ? 'Yambani Launch' : 'Play Launch',
                toastText: isNy ? 'Launch Vibe ikuyimba' : 'Playing Launch Vibe',
                ambientGradient:
                  'linear-gradient(120deg, rgba(251, 191, 36, 0.16) 0%, rgba(245, 158, 11, 0.1) 50%, rgba(198, 255, 61, 0.12) 100%)',
              }
            : {
                kicker: isNy ? 'Nyimbo za Masana' : 'Afternoon Flow',
                title: isNy ? 'Masana Oyenda Bwino' : 'Golden Afternoon',
                subtitle: isNy
                  ? 'Nyimbo za masana — dinani kuti mutsegule ndi kumvera.'
                  : 'Warm golden-hour rhythm — tap to open player & keep listening.',
                playLabel: isNy ? 'Yambani Masana' : 'Play Afternoon',
                toastText: isNy ? 'Afternoon Flow ikuyimba' : 'Playing Afternoon Flow',
                ambientGradient:
                  'radial-gradient(circle at 76% 42%, rgba(251, 146, 60, 0.2) 0%, rgba(251, 191, 36, 0.12) 44%, transparent 72%)',
              };

        const sessionLen = activeSessionTracks.length;
        const safeFlowIndex = sessionLen > 0 ? ((flowTrackIndex % sessionLen) + sessionLen) % sessionLen : 0;
        const chosenFlowTrack = activeSessionTracks[safeFlowIndex] || activeSessionTracks[0];

        const isSessionTrackActive = Boolean(
          currentTrack && activeSessionTracks.some((tr) => tr.id === currentTrack.id)
        );
        const isSelectedTrackPlaying = Boolean(
          isPlaying && currentTrack && chosenFlowTrack && currentTrack.id === chosenFlowTrack.id
        );
        const isSessionPlaying = isSessionTrackActive && isPlaying;

        const triggerFlowTapAnimation = () => {
          setFlowTapPulse(true);
          if (flowTapTimerRef.current !== null) {
            window.clearTimeout(flowTapTimerRef.current);
          }
          flowTapTimerRef.current = window.setTimeout(() => {
            flowTapTimerRef.current = null;
            setFlowTapPulse(false);
          }, 560);
        };

        const handleSelectFlowIndex = (nextIdx: number) => {
          if (sessionLen <= 1) return;
          triggerHaptic('tap');
          const normalized = ((nextIdx % sessionLen) + sessionLen) % sessionLen;
          setFlowTrackIndex(normalized);
        };

        const handleOpenAndPlayFlow = (forceOpenFullscreen: boolean = true, overrideIndex?: number) => {
          triggerHaptic('confirm');
          triggerFlowTapAnimation();
          const targetIdx = typeof overrideIndex === 'number' ? overrideIndex : safeFlowIndex;
          const targetTrack = activeSessionTracks[targetIdx] || chosenFlowTrack;
          const isTargetActive = Boolean(currentTrack && targetTrack && currentTrack.id === targetTrack.id);

          if (isTargetActive) {
            if (!isPlaying) {
              togglePlayPause();
              if (forceOpenFullscreen) {
                openFullscreenPlayer('playing');
              }
            } else if (forceOpenFullscreen) {
              openFullscreenPlayer('playing');
            } else {
              togglePlayPause();
            }
            return;
          }

          if (forceOpenFullscreen) {
            openFullscreenPlayer('playing');
          }
          playTrackList(activeSessionTracks, targetIdx, {
            expandFullscreen: forceOpenFullscreen,
          });
          showToast(
            targetTrack
              ? `${flowMeta.toastText} · ${targetTrack.title}`
              : flowMeta.toastText
          );
        };

        return (
          <section
            role="button"
            tabIndex={0}
            aria-label={`${flowMeta.title} · ${chosenFlowTrack?.title || flowMeta.playLabel}`}
            onClick={() => handleOpenAndPlayFlow(true)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleOpenAndPlayFlow(true);
              }
            }}
            className={`relative overflow-hidden group p-4 sm:p-6 rounded-[26px] border transition-all duration-200 cursor-pointer active:scale-[0.992] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
              isSessionPlaying
                ? 'bg-[var(--surface-2)] border-[var(--accent)]/60 shadow-md'
                : 'bg-[var(--surface)] border-[var(--border)] hover:border-[var(--accent)]/45 hover:bg-[var(--surface-2)]/75'
            }`}
          >
            {/* One Big Responsive Floating Celestial Scene (Sunrise / Launch Sun / Afternoon Sun / Night Moon) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 overflow-hidden"
            >
              <div
                className={`absolute inset-0 transition-opacity duration-500 ${
                  flowTapPulse || isSessionPlaying ? 'opacity-100' : 'opacity-85'
                }`}
                style={{ background: flowMeta.ambientGradient }}
              />

              {(flowMode === 'launch' || flowMode === 'afternoon') && (
                <div className="lv-flow-sun-travel absolute -top-7 left-[10%] w-48 h-48 sm:w-56 sm:h-56 flex items-center justify-center">
                  <div
                    className={`lv-flow-float relative w-full h-full flex items-center justify-center transition-transform duration-300 ${
                      flowTapPulse
                        ? 'lv-flow-tap-burst'
                        : isSessionPlaying
                        ? 'scale-105'
                        : 'group-hover:scale-105'
                    }`}
                  >
                    <div
                      className="lv-flow-sun-rays absolute inset-1 rounded-full opacity-65"
                      style={{
                        background:
                          'conic-gradient(from 0deg, transparent 0deg, rgba(251, 191, 36, 0.42) 22deg, transparent 44deg, transparent 90deg, rgba(253, 224, 71, 0.36) 112deg, transparent 134deg, transparent 180deg, rgba(251, 191, 36, 0.4) 202deg, transparent 224deg, transparent 270deg, rgba(253, 224, 71, 0.36) 292deg, transparent 314deg)',
                        filter: 'blur(4px)',
                      }}
                    />
                    <div
                      className="lv-flow-aura absolute w-32 h-32 sm:w-36 sm:h-36 rounded-full"
                      style={{
                        background:
                          'radial-gradient(circle, rgba(254, 240, 138, 0.72) 0%, rgba(251, 191, 36, 0.32) 52%, transparent 74%)',
                      }}
                    />
                    <svg
                      viewBox="0 0 120 120"
                      className="relative w-24 h-24 sm:w-28 sm:h-28 drop-shadow-[0_0_28px_rgba(251,191,36,0.75)]"
                    >
                      <defs>
                        <radialGradient id="lv-sun-disc" cx="42%" cy="38%" r="62%">
                          <stop offset="0%" stopColor="#FFFBEB" />
                          <stop offset="42%" stopColor="#FDE047" />
                          <stop offset="82%" stopColor="#F59E0B" />
                          <stop offset="100%" stopColor="#EA580C" />
                        </radialGradient>
                      </defs>
                      <circle cx="60" cy="60" r="36" fill="url(#lv-sun-disc)" />
                    </svg>
                  </div>
                </div>
              )}

              {flowMode === 'morning' && (
                <div className="lv-flow-sunrise-bg absolute -bottom-10 right-[12%] sm:right-[18%] w-56 h-48 flex items-end justify-center">
                  <div
                    className={`relative w-full h-full flex items-end justify-center transition-transform duration-300 ${
                      flowTapPulse
                        ? 'lv-flow-tap-burst'
                        : isSessionPlaying
                        ? 'scale-105'
                        : 'group-hover:scale-105'
                    }`}
                  >
                    <div
                      className="lv-flow-aura w-48 h-48 rounded-full blur-xl opacity-80"
                      style={{
                        background:
                          'radial-gradient(circle at 50% 60%, rgba(254, 215, 170, 0.78) 0%, rgba(251, 146, 60, 0.48) 45%, transparent 74%)',
                      }}
                    />
                    <span className="absolute bottom-8 text-6xl sm:text-7xl opacity-75 select-none drop-shadow-[0_0_24px_rgba(251,146,60,0.65)]">
                      🌄
                    </span>
                  </div>
                </div>
              )}

              {flowMode === 'night' && (
                <div className="lv-flow-moon-bg absolute -top-2 right-[12%] sm:right-[18%] w-44 h-40 flex items-center justify-center">
                  <div
                    className={`relative w-full h-full flex items-center justify-center transition-transform duration-300 ${
                      flowTapPulse
                        ? 'lv-flow-tap-burst'
                        : isSessionPlaying
                        ? 'scale-105'
                        : 'group-hover:scale-105'
                    }`}
                  >
                    <div
                      className="lv-flow-aura absolute w-36 h-36 rounded-full"
                      style={{
                        background:
                          'radial-gradient(circle, rgba(199, 210, 254, 0.44) 0%, rgba(129, 140, 248, 0.2) 52%, transparent 75%)',
                      }}
                    />
                    <span className="relative text-6xl sm:text-7xl opacity-80 select-none drop-shadow-[0_0_22px_rgba(199,210,254,0.7)]">
                      🌙
                    </span>
                    <span className="absolute top-3 left-3 w-1.5 h-1.5 rounded-full bg-indigo-200/80" />
                    <span className="absolute bottom-6 left-6 w-1 h-1 rounded-full bg-white/80" />
                    <span className="absolute top-8 right-2 w-1.5 h-1.5 rounded-full bg-indigo-100/75" />
                  </div>
                </div>
              )}
            </div>

            <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4 sm:gap-5 min-w-0 flex-1">
                <ClimbingArtworkStack
                  tracks={activeSessionTracks}
                  alt={flowMeta.title}
                  isPlaying={isSelectedTrackPlaying || flowTapPulse}
                  selectedIndex={safeFlowIndex}
                  onSelectIndex={handleSelectFlowIndex}
                  onPlaySelected={(_track, idx) => handleOpenAndPlayFlow(true, idx)}
                />

                <div className="min-w-0 space-y-1.5 flex-1">
                  <div className="flex items-center gap-2 text-xs font-mono font-bold text-[var(--accent-text)]">
                    <span className="truncate">{flowMeta.kicker}</span>
                    {sessionLen > 1 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums text-[var(--text-muted)] font-semibold">
                          {safeFlowIndex + 1}/{sessionLen}
                        </span>
                      </>
                    )}
                  </div>

                  <h2 className="text-base sm:text-lg font-extrabold font-heading text-[var(--text)] truncate group-hover:text-[var(--accent-text)] transition-colors">
                    {flowMeta.title}
                  </h2>

                  {chosenFlowTrack ? (
                    <p className="text-xs text-[var(--text)] font-semibold truncate">
                      {chosenFlowTrack.title}
                      <span className="text-[var(--text-muted)] font-normal">
                        {' '}· {chosenFlowTrack.artistName}
                      </span>
                    </p>
                  ) : (
                    <p className="text-xs text-[var(--text-muted)] line-clamp-2 max-w-md">
                      {flowMeta.subtitle}
                    </p>
                  )}

                  {sessionLen > 1 && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center pt-0.5"
                    >
                      <span className="text-[11px] text-[var(--text-muted)] truncate">
                        {isNy
                          ? 'Yendetsani zithunzi kapena dinani khadi kuti musankhe nyimbo'
                          : 'Swipe or tap stacked cards to pick a song'}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleOpenAndPlayFlow(!isSelectedTrackPlaying, safeFlowIndex);
                  }}
                  className="px-4 sm:px-5 py-2.5 rounded-2xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs sm:text-[13px] font-bold inline-flex items-center gap-1.5 hover:brightness-95 active:scale-95 transition cursor-pointer min-h-[44px] whitespace-nowrap shadow-sm"
                >
                  {currentTrack?.id === chosenFlowTrack?.id && isBuffering ? (
                    <Loader2 className="w-4 h-4 animate-lv-spin" />
                  ) : isSelectedTrackPlaying ? (
                    <Pause className="w-4 h-4 fill-current" />
                  ) : (
                    <Play className="w-4 h-4 fill-current" />
                  )}
                  <span>
                    {isSelectedTrackPlaying ? t('pause', 'Pause') : flowMeta.playLabel}
                  </span>
                </button>
              </div>
            </div>
          </section>
        );
      })()}

      {/* Offline Downloaded Songs Shelf (surfaces immediately when offline) */}
      {!isOnline && offlineDownloadedTracks.length > 0 && (
        <HorizontalTrackShelf
          title={language === 'ny' ? 'Nyimbo zanu zosungidwa' : 'Ready to play offline'}
          subtitle={
            language === 'ny'
              ? 'Nyimbo zomwe munasunga pa foni yanu'
              : 'Saved audio tracks available without mobile data'
          }
          items={offlineDownloadedTracks}
          minItems={1}
          currentTrackId={currentTrack?.id}
          isPlaying={isPlaying}
          onPlayTrack={handleTrackPlay}
          playAllLabel={t('play_all', 'Play all')}
          onPlayAll={(list) => playTrackList(list, 0)}
          onSelectArtist={onSelectArtist}
          onOpenTrackDetails={onOpenTrackDetails}
        />
      )}

      {/* Instant Genre Spotlight when user picks a specific genre chip */}
      {selectedGenre !== 'All' && genreSpotlightTracks.length > 0 && (
        <HorizontalTrackShelf
          title={t('spotlight_suffix', '{genre} spotlight', {
            genre: translateGenreCategory(selectedGenre, language),
          })}
          subtitle={t('top_genre_playing', 'Top {genre} songs playing right now', {
            genre: translateGenreCategory(selectedGenre, language),
          })}
          items={genreSpotlightTracks}
          minItems={1}
          currentTrackId={currentTrack?.id}
          isPlaying={isPlaying}
          onPlayTrack={handleTrackPlay}
          playAllLabel={t('play_all', 'Play all')}
          onPlayAll={(list) => {
            playTrackList(list, 0);
            showToast(translateGenreCategory(selectedGenre, language));
          }}
          onSelectArtist={onSelectArtist}
          onOpenTrackDetails={onOpenTrackDetails}
        />
      )}

      {/* Resume Song (strictly single most recent track at the top) */}
      {continueListening.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="text-sm sm:text-base font-extrabold font-heading text-[var(--text)]">
            {t('resume_song', 'Resume song')}
          </h2>
          {continueListening.slice(0, 1).map(({ track, listenedSec, durationSec }) => (
            <ResumeSongCard
              key={track.id}
              track={track}
              listenedSec={listenedSec}
              durationSec={durationSec}
              isCurrent={currentTrack?.id === track.id}
              isPlaying={isPlaying}
              onPlay={() => handleTrackPlay(track)}
              onOpenTrackDetails={onOpenTrackDetails}
              onSelectArtist={onSelectArtist}
            />
          ))}
        </section>
      )}

      {/* Fresh Mixed Recommendations on Every Visit */}
      {recommendedTracks.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-lg sm:text-xl font-extrabold font-heading text-[var(--text)] truncate">
                {t('recommended_for_you', 'Recommended for you')}
              </h2>
              <p className="text-xs text-[var(--text-muted)] truncate">
                {t('recommended_for_you_sub', 'Fresh mix of real songs refreshed on every visit')}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  refreshVisitMix();
                }}
                className="px-3 py-2 rounded-2xl bg-[var(--surface)] hover:bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--border-strong)] text-xs font-bold text-[var(--text)] inline-flex items-center gap-1.5 transition active:scale-95 cursor-pointer min-h-[44px] whitespace-nowrap"
                title={t('mix_again', 'Remix')}
              >
                <Shuffle className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                <span className="hidden sm:inline">{t('mix_again', 'Remix')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  playTrackList(recommendedTracks, 0);
                  showToast(t('recommended_for_you', 'Recommended for you'));
                }}
                className="px-3.5 py-2 rounded-2xl bg-[var(--surface)] hover:bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--border-strong)] text-xs font-bold text-[var(--text)] inline-flex items-center gap-1.5 transition active:scale-95 cursor-pointer min-h-[44px] whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>{t('play_all', 'Play all')}</span>
              </button>
            </div>
          </div>

          <div className="flex items-stretch gap-3.5 overflow-x-auto pb-2 scrollbar-none snap-x snap-mandatory">
            {recommendedTracks.map((track) => {
              const isCurrent = currentTrack?.id === track.id;
              const isCurrentLoading = isCurrent && isBuffering;
              const isCurrentPlaying = isCurrent && isPlaying;
              return (
                <div
                  key={track.id}
                  onClick={() => handleTrackPlay(track)}
                  className={`lv-card-interactive group shrink-0 snap-start w-[188px] sm:w-[224px] p-3.5 rounded-[24px] bg-[var(--surface)] hover:bg-[var(--surface-2)] border cursor-pointer space-y-3 ${
                    isCurrent
                      ? 'border-[var(--accent)]/60 ring-1 ring-[var(--accent)]/25'
                      : 'border-[var(--border)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="relative aspect-square w-full rounded-2xl overflow-hidden bg-[var(--surface-2)] border border-[var(--border)] shadow-sm">
                    <LazySlideImage
                      src={track.coverArt || DEFAULT_ARTWORK_SVG}
                      alt={track.title}
                      containerClassName="w-full h-full"
                      className="group-hover:scale-105 transition-transform duration-300"
                    />
                    <div
                      className={`absolute bottom-2.5 right-2.5 w-12 h-12 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] flex items-center justify-center shadow-lg transition-all duration-150 ${
                        isCurrentPlaying || isCurrentLoading
                          ? 'opacity-100 scale-100'
                          : 'opacity-95 sm:opacity-0 sm:translate-y-1 sm:group-hover:opacity-100 sm:group-hover:translate-y-0'
                      }`}
                    >
                      {isCurrentLoading ? (
                        <Loader2 className="w-5 h-5 animate-lv-spin" />
                      ) : isCurrentPlaying ? (
                        <Pause className="w-5 h-5 fill-current" />
                      ) : (
                        <Play className="w-5 h-5 fill-current ml-0.5" />
                      )}
                    </div>
                  </div>
                  <div className="space-y-1 px-0.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenTrackDetails(track);
                      }}
                      className="text-sm sm:text-base font-extrabold font-heading text-[var(--text)] hover:text-[var(--accent-text)] hover:underline line-clamp-2 leading-snug text-left block w-full cursor-pointer"
                    >
                      {track.title}
                    </button>
                    {isLocalOfflineTrack(track) ? (
                      <span className="text-xs text-[var(--text-muted)] truncate block text-left max-w-full">
                        {track.artistName}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectArtist(track.artistId);
                        }}
                        className="text-xs text-[var(--text-muted)] hover:text-[var(--text)] truncate block text-left max-w-full cursor-pointer"
                      >
                        {track.artistName}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Recently Played */}
      <HorizontalTrackShelf
        title={t('recently_played_title', 'Recently played')}
        subtitle={t('recently_played_sub', 'Jump back into tracks you streamed')}
        items={recentlyPlayedTracks}
        minItems={2}
        currentTrackId={currentTrack?.id}
        isPlaying={isPlaying}
        onPlayTrack={handleTrackPlay}
        playAllLabel={t('play_all', 'Play all')}
        onPlayAll={(list) => playTrackList(list, 0)}
        onSelectArtist={onSelectArtist}
        onOpenTrackDetails={onOpenTrackDetails}
      />

      {/* Single Top Spotlight (Location-based Featured Pick or Most Trending) */}
      <HeroFeaturedCard
        onOpenArtist={onSelectArtist}
        onOpenTrackDetails={(track) => onOpenTrackDetails(track)}
        onSelectCategory={onSelectCategory}
      />

      {/* Trending in Malawi */}
      <HorizontalTrackShelf
        title={t('trending_in_malawi', 'Trending in Malawi')}
        subtitle={t('trending_in_malawi_sub', 'Most streamed Malawian sounds on LOWERVIBE')}
        items={malawiTrendingTracks}
        minItems={1}
        currentTrackId={currentTrack?.id}
        isPlaying={isPlaying}
        onPlayTrack={handleTrackPlay}
        playAllLabel={t('play_all', 'Play all')}
        onPlayAll={(list) => playTrackList(list, 0)}
        onSelectArtist={onSelectArtist}
        onOpenTrackDetails={onOpenTrackDetails}
      />

      {/* New Releases */}
      <NewReleasesShelf onSelectArtist={onSelectArtist} onSelectCategory={onSelectCategory} />

      {/* Core Genres (Afro-Pop, Amapiano, Dancehall, Hip-Hop & Rap, Gospel — real catalog only) */}
      {coreGenreShelves.map((shelf) => {
        const localizedGenre = translateGenreCategory(shelf.genreName, language);
        return (
          <HorizontalTrackShelf
            key={shelf.key}
            title={localizedGenre}
            subtitle={t(shelf.subKey, shelf.subDefault, { genre: localizedGenre })}
            items={shelf.items}
            minItems={1}
            currentTrackId={currentTrack?.id}
            isPlaying={isPlaying}
            onPlayTrack={handleTrackPlay}
            playAllLabel={t('play_all', 'Play all')}
            onPlayAll={(list) => playTrackList(list, 0)}
            onSelectArtist={onSelectArtist}
            onOpenTrackDetails={onOpenTrackDetails}
          />
        );
      })}

      {/* Regional African Discovery */}
      <HorizontalTrackShelf
        title={t('regional_africa_title', 'Regional African discovery')}
        subtitle={t('regional_africa_sub', 'Sounds from across Africa')}
        items={regionalAfricaTracks}
        minItems={1}
        currentTrackId={currentTrack?.id}
        isPlaying={isPlaying}
        onPlayTrack={handleTrackPlay}
        playAllLabel={t('play_all', 'Play all')}
        onPlayAll={(list) => playTrackList(list, 0)}
        onSelectArtist={onSelectArtist}
        onOpenTrackDetails={onOpenTrackDetails}
      />

      {/* Recommended Artists */}
      {spotlightArtists.length > 0 && (
        <section className="space-y-4">
          <div>
            <h2 className="text-lg sm:text-xl font-extrabold font-heading text-[var(--text)]">
              {t('artists_to_follow', 'Recommended artists')}
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              {t('artists_to_follow_sub', 'Independent creators releasing on LOWERVIBE')}
            </p>
          </div>

          <div className="flex items-stretch gap-3 overflow-x-auto pb-2 scrollbar-none snap-x snap-mandatory">
            {spotlightArtists.map(({ artist, songCount }) => {
              const isFollowing = Boolean(currentUser?.followingArtistIds?.includes(artist.id));
              return (
                <div
                  key={artist.id}
                  onClick={() => onSelectArtist(artist.id)}
                  className="lv-card-interactive shrink-0 snap-start w-[172px] sm:w-[190px] p-3.5 rounded-[20px] bg-[var(--surface)] hover:bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--border-strong)] cursor-pointer flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2.5 text-center">
                    <SafeImage
                      src={artist.avatar || DEFAULT_AVATAR_SVG}
                      alt={artist.name}
                      fallbackSrc={DEFAULT_AVATAR_SVG}
                      referrerPolicy="no-referrer"
                      containerClassName="w-20 h-20 mx-auto rounded-full border border-[var(--border)]"
                      className="w-full h-full object-cover"
                    />
                    <div className="space-y-0.5">
                      <div className="flex items-center justify-center gap-1">
                        <h3 className="text-xs sm:text-sm font-bold text-[var(--text)] truncate">
                          {artist.name}
                        </h3>
                        {(artist.verified || artist.isVerified) && (
                          <VerifiedArtistBadge variant="icon" size="xs" />
                        )}
                      </div>
                      <p className="text-[11px] font-mono text-[var(--text-muted)] truncate">
                        {formatNumber(artist.followersCount || 0)}{' '}
                        {(artist.followersCount || 0) === 1
                          ? t('follower_singular', 'follower')
                          : t('follower_plural', 'followers')}
                        {songCount > 0 ? ` · ${formatTotalDuration(sumTracksDurationSeconds(publicTracks.filter((tr) => tr.artistId === artist.id)), true)}` : ''}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleFollowArtist(artist.id);
                    }}
                    className={`w-full py-2.5 px-3 rounded-2xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition active:scale-95 cursor-pointer min-h-[44px] ${
                      isFollowing
                        ? 'bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)]'
                        : 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                    }`}
                  >
                    {isFollowing ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>{t('following', 'Following')}</span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>{t('follow', 'Follow')}</span>
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Uploaded Albums & EPs (hidden automatically when none exist) */}
      {publicAlbums.length > 0 && (
        <section className="space-y-4 lv-shelf-contain">
          <div>
            <h2 className="text-lg sm:text-xl font-extrabold font-heading text-[var(--text)] flex items-center gap-2">
              <Disc3 className="w-5 h-5 text-[var(--accent-text)]" />
              <span>{t('albums_and_eps', 'Albums & EPs')}</span>
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              {t('albums_shelf_sub', 'Full albums, EPs, and mixtapes from independent creators')}
            </p>
          </div>

          <div className="flex items-stretch gap-4 overflow-x-auto pb-3 scrollbar-none snap-x snap-mandatory">
            {publicAlbums.map(({ album, resolvedTracks }) => {
              const cover =
                album.coverArt || resolvedTracks[0]?.coverArt || DEFAULT_ARTWORK_SVG;
              const typeLabel =
                album.albumType === 'ep'
                  ? 'EP'
                  : album.albumType === 'mixtape'
                  ? 'Mixtape'
                  : 'Album';
              const albumAnalysis = analyzeCollectionForDisplay({
                kind: 'album',
                title: album.title,
                tracks: resolvedTracks,
                album,
                language,
              });
              const downloadableIds = resolvedTracks
                .filter((tr) => tr.downloadable !== false && Boolean(tr.audioUrl))
                .map((tr) => tr.id);
              const isSavedOffline =
                downloadableIds.length > 0 && downloadableIds.every((id) => offlineTrackIdSet.has(id));
              const albumTarget: CollectionDetailTarget = {
                id: `alb-${album.id}`,
                kind: 'album',
                title: album.title,
                tracks: resolvedTracks,
                fallbackCover: cover,
                album,
              };

              return (
                <LongPressDiv
                  key={album.id}
                  onLongPress={() => {
                    triggerHaptic('confirm');
                    setCollectionModal({ target: albumTarget });
                  }}
                  onClick={() => {
                    triggerHaptic('tap');
                    setCollectionModal({ target: albumTarget });
                  }}
                  className="lv-card-interactive group shrink-0 snap-start w-[240px] sm:w-[276px] p-4 rounded-[26px] bg-[var(--surface)] hover:bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--border-strong)] cursor-pointer flex flex-col justify-between gap-3.5"
                >
                  <div className="space-y-3">
                    <div className="relative pt-2">
                      <div
                        className="absolute inset-x-3 top-0 h-5 rounded-t-2xl bg-[var(--surface-2)] border border-b-0 border-[var(--border)] opacity-70 pointer-events-none"
                        aria-hidden="true"
                      />
                      <div className="relative aspect-square w-full rounded-2xl overflow-hidden bg-[var(--surface-2)] border border-[var(--border)] shadow-md">
                        <LazySlideImage
                          src={cover}
                          alt={album.title}
                          containerClassName="w-full h-full"
                          className="group-hover:scale-105 transition-transform duration-300"
                        />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            triggerHaptic('confirm');
                            playTrackList(resolvedTracks, 0);
                            showToast(album.title);
                          }}
                          aria-label={`${t('play', 'Play')} ${album.title}`}
                          className="absolute bottom-3 right-3 w-12 h-12 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] flex items-center justify-center shadow-lg transition-transform duration-150 hover:scale-105 active:scale-95 cursor-pointer"
                        >
                          <Play className="w-5 h-5 fill-current ml-0.5" />
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-1.5">
                        <div className="min-w-0 flex-1">
                          <h3 className="text-sm sm:text-base font-extrabold font-heading text-[var(--text)] line-clamp-1">
                            {album.title}
                          </h3>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectArtist(album.artistId);
                            }}
                            className="text-xs text-[var(--text-muted)] hover:text-[var(--text)] truncate block text-left max-w-full cursor-pointer font-medium"
                          >
                            {album.artistName}
                          </button>
                        </div>
                        <CollectionOptionsMenu
                          title={album.title}
                          isSavedOffline={isSavedOffline}
                          hasDownloadableTracks={downloadableIds.length > 0}
                          onViewDetails={() => setCollectionModal({ target: albumTarget })}
                          onPlayAll={() => {
                            playTrackList(resolvedTracks, 0);
                            showToast(album.title);
                          }}
                          onPlayNext={() => {
                            [...resolvedTracks].reverse().forEach((tr) => playNextInQueue(tr));
                            showToast(
                              isNy
                                ? `${album.title} iikidwa zotsatira`
                                : `${album.title} queued to play next`
                            );
                          }}
                          onAddToQueue={() => {
                            resolvedTracks.forEach((tr) => addToQueue(tr));
                            showToast(
                              isNy
                                ? `${formatTotalDuration(sumTracksDurationSeconds(resolvedTracks))} zaikidwa mu queue`
                                : `Added ${formatTotalDuration(sumTracksDurationSeconds(resolvedTracks))} to queue`
                            );
                          }}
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
                                  } else {
                                    await downloadTrackBatch(
                                      resolvedTracks,
                                      album.title,
                                      `alb-${album.id}`
                                    );
                                  }
                                }
                              : undefined
                          }
                          onShareLink={() => {
                            const url = `${window.location.origin}/albums/${encodeURIComponent(album.id)}`;
                            navigator.clipboard?.writeText(url).catch(() => {});
                            showToast(isNy ? 'Ulalo wakopedwa' : 'Album link copied', 'success');
                          }}
                        />
                      </div>

                      <p className="text-[11px] text-[var(--text-muted)] line-clamp-2 leading-snug">
                        {albumAnalysis.primaryReason}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border)] text-xs font-mono text-[var(--text-muted)]">
                    <span>{typeLabel}</span>
                    <span className="tabular-nums">
                      {formatTotalDuration(sumTracksDurationSeconds(resolvedTracks))}
                    </span>
                  </div>
                </LongPressDiv>
              );
            })}
          </div>
        </section>
      )}

      {/* Featured Playlists with Multi-Song Stacked Artwork Collages */}
      {publicPlaylists.length > 0 && (
        <section className="space-y-4 lv-shelf-contain">
          <div>
            <h2 className="text-lg sm:text-xl font-extrabold font-heading text-[var(--text)]">
              {t('featured_playlists_title', 'Featured playlists')}
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              {t('public_playlists_sub', 'Listener-made collections ready to stream')}
            </p>
          </div>

          <div className="flex items-stretch gap-4 overflow-x-auto pb-3 scrollbar-none snap-x snap-mandatory">
            {publicPlaylists.map(({ playlist, resolvedTracks }) => {
              const isOwner = Boolean(currentUser && playlist.createdBy === currentUser.id);
              const isLiked = Boolean(
                currentUser && playlist.likedByUserIds?.includes(currentUser.id)
              );
              const likeCount = playlist.likedByUserIds
                ? playlist.likedByUserIds.length
                : playlist.likes || 0;
              const playlistAnalysis = analyzeCollectionForDisplay({
                kind: 'playlist',
                title: playlist.name,
                tracks: resolvedTracks,
                playlist,
                language,
              });
              const downloadableIds = resolvedTracks
                .filter((tr) => tr.downloadable !== false && Boolean(tr.audioUrl))
                .map((tr) => tr.id);
              const isSavedOffline =
                downloadableIds.length > 0 && downloadableIds.every((id) => offlineTrackIdSet.has(id));
              const plTarget: CollectionDetailTarget = {
                id: `pl-${playlist.id}`,
                kind: 'playlist',
                title: playlist.name,
                tracks: resolvedTracks,
                fallbackCover: playlist.coverArt,
                playlist,
              };

              return (
                <LongPressDiv
                  key={playlist.id}
                  onLongPress={() => {
                    triggerHaptic('confirm');
                    setCollectionModal({ target: plTarget });
                  }}
                  onClick={() => {
                    triggerHaptic('tap');
                    setCollectionModal({ target: plTarget });
                  }}
                  className="lv-card-interactive group shrink-0 snap-start w-[240px] sm:w-[276px] p-4 rounded-[26px] bg-[var(--surface)] hover:bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--border-strong)] cursor-pointer flex flex-col justify-between gap-3.5"
                >
                  <div className="space-y-3">
                    <PlaylistArtworkCollage
                      tracks={resolvedTracks}
                      fallbackCover={playlist.coverArt}
                      alt={playlist.name}
                      className="aspect-square w-full rounded-2xl shadow-md"
                      showStackedDepth
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          triggerHaptic('confirm');
                          playTrackList(resolvedTracks, 0);
                          recordPlaylistPlay(playlist.id);
                          showToast(playlist.name);
                        }}
                        aria-label={`${t('play', 'Play')} ${playlist.name}`}
                        className="absolute bottom-3 right-3 w-12 h-12 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] flex items-center justify-center shadow-lg transition-transform duration-150 hover:scale-105 active:scale-95 cursor-pointer"
                      >
                        <Play className="w-5 h-5 fill-current ml-0.5" />
                      </button>
                    </PlaylistArtworkCollage>

                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-1.5">
                        <div className="min-w-0 flex-1">
                          <h3 className="text-sm sm:text-base font-extrabold font-heading text-[var(--text)] line-clamp-1">
                            {playlist.name}
                          </h3>
                          <div className="flex items-center gap-1.5 min-w-0 mt-0.5">
                            <ContributingArtworkStrip tracks={resolvedTracks} max={4} />
                            <p className="text-xs text-[var(--text-muted)] truncate">
                              {formatTotalDuration(sumTracksDurationSeconds(resolvedTracks))} ·{' '}
                              {playlist.creatorName || t('listener', 'Listener')}
                            </p>
                          </div>
                        </div>
                        <CollectionOptionsMenu
                          title={playlist.name}
                          isPlaylist
                          isLiked={isLiked}
                          isOwner={isOwner}
                          isSavedOffline={isSavedOffline}
                          hasDownloadableTracks={downloadableIds.length > 0}
                          onViewDetails={() => setCollectionModal({ target: plTarget })}
                          onPlayAll={() => {
                            playTrackList(resolvedTracks, 0);
                            recordPlaylistPlay(playlist.id);
                            showToast(playlist.name);
                          }}
                          onPlayNext={() => {
                            [...resolvedTracks].reverse().forEach((tr) => playNextInQueue(tr));
                            showToast(
                              isNy
                                ? `${playlist.name} iikidwa zotsatira`
                                : `${playlist.name} queued to play next`
                            );
                          }}
                          onAddToQueue={() => {
                            resolvedTracks.forEach((tr) => addToQueue(tr));
                            showToast(
                              isNy
                                ? `${formatTotalDuration(sumTracksDurationSeconds(resolvedTracks))} zaikidwa mu queue`
                                : `Added ${formatTotalDuration(sumTracksDurationSeconds(resolvedTracks))} to queue`
                            );
                          }}
                          onToggleLike={() => toggleLikePlaylist(playlist.id)}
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
                                  } else {
                                    await downloadPlaylistOffline(playlist);
                                  }
                                }
                              : undefined
                          }
                          onEditDetails={
                            isOwner
                              ? () => setCollectionModal({ target: plTarget, startEditing: true })
                              : undefined
                          }
                          onShareLink={() => {
                            const url = `${window.location.origin}/playlists?id=${encodeURIComponent(playlist.id)}`;
                            navigator.clipboard?.writeText(url).catch(() => {});
                            showToast(isNy ? 'Ulalo wakopedwa' : 'Playlist link copied', 'success');
                          }}
                          onDelete={
                            isOwner
                              ? async () => {
                                  await deletePublicPlaylist(playlist.id);
                                  showToast(isNy ? 'Mndandanda wafufutidwa' : 'Playlist deleted');
                                }
                              : undefined
                          }
                        />
                      </div>

                      <p className="text-[11px] text-[var(--text-muted)] line-clamp-2 leading-snug">
                        {playlistAnalysis.primaryReason}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-[var(--border)]">
                    <span className="text-xs font-mono text-[var(--text-muted)] inline-flex items-center gap-1 tabular-nums">
                      <Info className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                      <span>
                        {formatNumber(likeCount)}{' '}
                        {likeCount === 1
                          ? t('like_singular', 'like')
                          : t('like_plural', 'likes')}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleLikePlaylist(playlist.id);
                      }}
                      className={`p-2 -mr-1 rounded-xl transition cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center ${
                        isLiked
                          ? 'text-rose-500'
                          : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                      }`}
                      aria-label={isLiked ? t('unlike', 'Unlike') : t('like', 'Like')}
                    >
                      <Heart className={`w-4 h-4 ${isLiked ? 'fill-rose-500' : ''}`} />
                    </button>
                  </div>
                </LongPressDiv>
              );
            })}
          </div>
        </section>
      )}

      {/* Unified All Collections Explorer (Playlists + Albums + Curated Mixes) */}
      <AllCollectionsExplorer
        morningTracks={morningFreshupTracks}
        nightTracks={nightSessionTracks}
        isNightSession={isNightSession}
        onSelectArtist={onSelectArtist}
        onOpenTrackDetails={onOpenTrackDetails}
      />

      {/* Popular Music / Charts */}
      <TopTenShelf onSelectArtist={onSelectArtist} onSelectCategory={onSelectCategory} />

      {/* Personalized Shelves (automatically hidden when insufficient real items) */}
      {preferredGenreTracks.length > 0 && (
        <HorizontalTrackShelf
          title={t('picked_for_genres', 'Picked for your genres')}
          subtitle={t('based_on_genres', 'Based on {genres}', {
            genres: (currentUser?.preferredGenres || []).slice(0, 3).join(', '),
          })}
          items={preferredGenreTracks}
          minItems={1}
          currentTrackId={currentTrack?.id}
          isPlaying={isPlaying}
          onPlayTrack={handleTrackPlay}
          playAllLabel={t('play_all', 'Play all')}
          onPlayAll={(list) => {
            playTrackList(list, 0);
            showToast(t('picked_for_genres', 'Picked for your genres'));
          }}
          onSelectArtist={onSelectArtist}
          onOpenTrackDetails={onOpenTrackDetails}
        />
      )}

      <HorizontalTrackShelf
        title={t('daily_mix', 'Daily Mix')}
        subtitle={t('daily_mix_sub', 'Built from genres you listen to')}
        items={dailyMixTracks}
        currentTrackId={currentTrack?.id}
        isPlaying={isPlaying}
        onPlayTrack={handleTrackPlay}
        playAllLabel={t('play_all', 'Play all')}
        onPlayAll={(list) => {
          playTrackList(list, 0);
          showToast(t('daily_mix', 'Daily Mix'));
        }}
        onSelectArtist={onSelectArtist}
        onOpenTrackDetails={onOpenTrackDetails}
      />

      {becauseYouPlayed.items.length >= 3 && (
        <HorizontalTrackShelf
          title={t('because_you_played', 'Because you played {title}', {
            title: becauseYouPlayed.anchorTitle,
          })}
          subtitle={t('similar_genre_sound', 'Similar genre and sound')}
          items={becauseYouPlayed.items}
          currentTrackId={currentTrack?.id}
          isPlaying={isPlaying}
          onPlayTrack={handleTrackPlay}
          playAllLabel={t('play_all', 'Play all')}
          onPlayAll={(list) => playTrackList(list, 0)}
          onSelectArtist={onSelectArtist}
          onOpenTrackDetails={onOpenTrackDetails}
        />
      )}

      <HorizontalTrackShelf
        title={t('from_followed_artists', 'From artists you follow')}
        subtitle={t('latest_followed_sub', 'Latest songs from creators in your list')}
        items={followedArtistTracks}
        currentTrackId={currentTrack?.id}
        isPlaying={isPlaying}
        onPlayTrack={handleTrackPlay}
        playAllLabel={t('play_all', 'Play all')}
        onPlayAll={(list) => playTrackList(list, 0)}
        onSelectArtist={onSelectArtist}
        onOpenTrackDetails={onOpenTrackDetails}
      />

      {selectedCountry && selectedCountry !== 'Global' && selectedCountry !== 'Malawi' && (
        <HorizontalTrackShelf
          title={t('trending_in_country', 'Trending in {country}', {
            country: selectedCountry,
          })}
          subtitle={t('most_played_country', 'Most played tracks from {country}', {
            country: selectedCountry,
          })}
          items={countryTrending}
          currentTrackId={currentTrack?.id}
          isPlaying={isPlaying}
          onPlayTrack={handleTrackPlay}
          playAllLabel={t('play_all', 'Play all')}
          onPlayAll={(list) => playTrackList(list, 0)}
          onSelectArtist={onSelectArtist}
          onOpenTrackDetails={onOpenTrackDetails}
        />
      )}

      {/* Browse Genres (clicking sets quick genre filter on Home) */}
      <VibeTrendsShelf
        onFilterVibe={(genre) => {
          setSelectedGenre(genre);
          onSelectCategory(genre);
        }}
      />

      {/* All Tracks */}
      <AllTracksSection
        onSelectArtist={onSelectArtist}
        onOpenTrackDetails={onOpenTrackDetails}
        onSelectCategory={onSelectCategory}
        selectedGenre={selectedGenre}
        onClearGenre={() => setSelectedGenre('All')}
      />

      <CollectionDetailModal
        target={collectionModal?.target || null}
        startEditing={Boolean(collectionModal?.startEditing)}
        onClose={() => setCollectionModal(null)}
        onSelectArtist={onSelectArtist}
        onOpenTrackDetails={onOpenTrackDetails}
      />
    </div>
  );
};
