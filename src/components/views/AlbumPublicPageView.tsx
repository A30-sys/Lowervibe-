import { doc, getDoc } from 'firebase/firestore';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Disc3,
  Download,
  ExternalLink,
  Loader2,
  Music,
  Pause,
  Play,
  Share2,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useAudio } from '../../context/AudioContext';
import { useLanguage } from '../../context/LanguageContext';
import { useRouter } from '../../context/RouterContext';
import { useToast } from '../../context/ToastContext';
import { db } from '../../services/firebase';
import { Album, Artist, Track } from '../../types';
import { formatTime, getTrackDurationSeconds } from '../../utils/formatters';
import { applyAlbumSeoMeta, resetDefaultSeoMeta } from '../../utils/seoMeta';
import { getAlbumShareUrl } from '../../utils/shareLinks';
import { SafeImage } from '../SafeImage';

export const AlbumPublicPageView: React.FC = () => {
  const { currentRoute, navigate } = useRouter();
  const albumId = currentRoute.params.id;
  const { language, t } = useLanguage();
  const isNy = language === 'ny';
  const { showToast } = useToast();

  const {
    albums,
    tracks,
    artists,
    isCatalogLoaded,
    currentTrack,
    isPlaying,
    playTrackList,
    togglePlayPause,
    downloadTrackBatch,
    offlineTrackIds,
    setActiveShareTrack,
  } = useAudio();

  const [fetchedAlbum, setFetchedAlbum] = useState<Album | null>(null);
  const [fetchedArtist, setFetchedArtist] = useState<Artist | null>(null);
  const [isResolvingAlbum, setIsResolvingAlbum] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const contextAlbum = albums.find((a) => a.id === albumId);
  const album = contextAlbum || (fetchedAlbum?.id === albumId ? fetchedAlbum : undefined);

  useEffect(() => {
    let active = true;
    if (!albumId || contextAlbum) {
      setIsResolvingAlbum(false);
      return;
    }
    setIsResolvingAlbum(true);
    getDoc(doc(db, 'albums', albumId))
      .then((snap) => {
        if (!active) return;
        if (snap.exists()) {
          const data = snap.data() as Omit<Album, 'id'>;
          if (!data.isDraft) {
            setFetchedAlbum({ ...data, id: snap.id });
          } else {
            setFetchedAlbum(null);
          }
        } else {
          setFetchedAlbum(null);
        }
      })
      .catch(() => {
        if (active) setFetchedAlbum(null);
      })
      .finally(() => {
        if (active) setIsResolvingAlbum(false);
      });
    return () => {
      active = false;
    };
  }, [albumId, contextAlbum]);

  const artistForAlbum =
    (album ? artists.find((a) => a.id === album.artistId) : undefined) ||
    (album && fetchedArtist?.id === album.artistId ? fetchedArtist : undefined);

  useEffect(() => {
    let active = true;
    if (!album?.artistId || artists.some((a) => a.id === album.artistId)) return;
    getDoc(doc(db, 'artists', album.artistId))
      .then((snap) => {
        if (!active || !snap.exists()) return;
        setFetchedArtist({ ...(snap.data() as Omit<Artist, 'id'>), id: snap.id });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [album?.artistId, artists]);

  const albumTracks = useMemo(() => {
    if (!album) return [] as Track[];
    const trackMap = new Map(tracks.map((tr) => [tr.id, tr]));
    const orderedFromIds = (album.trackIds || [])
      .map((tid) => trackMap.get(tid))
      .filter((tr): tr is Track => Boolean(tr && !tr.isDraft && !tr.isDeranked));
    const orderedIdsSet = new Set(orderedFromIds.map((tr) => tr.id));
    const extraMatched = tracks
      .filter(
        (tr) =>
          !orderedIdsSet.has(tr.id) &&
          !tr.isDraft &&
          !tr.isDeranked &&
          tr.albumId === album.id
      )
      .sort((a, b) => (a.trackNumber || 999) - (b.trackNumber || 999));
    return [...orderedFromIds, ...extraMatched];
  }, [album, tracks]);

  useEffect(() => {
    if (!album) {
      if (isCatalogLoaded && !isResolvingAlbum) {
        resetDefaultSeoMeta();
      }
      return;
    }
    applyAlbumSeoMeta(album, albumTracks, artistForAlbum);
  }, [album, albumTracks, artistForAlbum, isCatalogLoaded, isResolvingAlbum]);

  useEffect(() => {
    return () => {
      resetDefaultSeoMeta();
    };
  }, []);

  if (!album && (!isCatalogLoaded || isResolvingAlbum)) {
    return (
      <div className="py-20 px-4 text-center max-w-md mx-auto space-y-4 animate-fadeIn">
        <div className="w-12 h-12 rounded-2xl bg-[var(--surface)] border border-[var(--border)] text-[var(--accent-text)] flex items-center justify-center mx-auto">
          <Loader2 className="w-6 h-6 animate-spin" />
        </div>
        <p className="text-xs font-semibold text-[var(--text-muted)]">
          {isNy ? 'Ikutsegula alubamu...' : 'Loading album...'}
        </p>
      </div>
    );
  }

  if (!album) {
    return (
      <div className="py-20 px-4 text-center max-w-md mx-auto space-y-4 animate-fadeIn">
        <div className="w-14 h-14 rounded-2xl bg-[var(--surface)] border border-[var(--border)] text-[var(--text-muted)] flex items-center justify-center mx-auto">
          <Disc3 className="w-7 h-7" />
        </div>
        <h1 className="text-xl font-extrabold font-heading text-[var(--text)]">
          {isNy ? 'Alubamu sinapezeke' : 'Album not found'}
        </h1>
        <p className="text-xs text-[var(--text-muted)]">
          {isNy
            ? 'Alubamu yomwe mukuifuna sinapezeke kapena yachotsedwa.'
            : 'The album or EP you requested could not be found or is no longer public.'}
        </p>
        <button
          type="button"
          onClick={() => navigate('/discover')}
          className="px-5 py-2.5 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold cursor-pointer min-h-[44px]"
        >
          {t('discover', 'Explore Music')}
        </button>
      </div>
    );
  }

  const albumTypeLabel =
    album.albumType === 'ep'
      ? 'EP'
      : album.albumType === 'mixtape'
      ? 'Mixtape'
      : album.albumType === 'single_collection'
      ? 'Compilation'
      : 'Album';

  const totalSeconds = albumTracks.reduce((sum, tr) => sum + getTrackDurationSeconds(tr), 0);
  const downloadedSet = new Set(offlineTrackIds);
  const allSavedOffline =
    albumTracks.length > 0 && albumTracks.every((tr) => downloadedSet.has(tr.id));
  const isAlbumCurrentlyPlaying =
    Boolean(currentTrack) &&
    albumTracks.some((tr) => tr.id === currentTrack?.id) &&
    isPlaying;

  const shareUrl = getAlbumShareUrl(album.id);

  const handleShareAlbum = async () => {
    const shareTitle = `${album.title} (${albumTypeLabel}) by ${album.artistName} — LOWERVIBE`;
    const shareText = `Stream "${album.title}" (${albumTracks.length} songs) by ${album.artistName} on LOWERVIBE:`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: shareTitle, text: shareText, url: shareUrl });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      showToast(isNy ? 'Ulalo wa alubamu wakopedwa!' : 'Album link copied for sharing!');
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      showToast('Copy link: ' + shareUrl);
    }
  };

  return (
    <article className="space-y-8 pb-10 animate-fadeIn">
      {/* Top Breadcrumb */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate(artistForAlbum ? `/artists/${artistForAlbum.slug || artistForAlbum.id}` : '/discover')}
          className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text)] min-h-[44px] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>
            {artistForAlbum
              ? `${artistForAlbum.name}`
              : t('discover', 'Back to Discover')}
          </span>
        </button>

        <button
          type="button"
          onClick={() => void handleShareAlbum()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--accent)] text-xs font-bold text-[var(--text)] min-h-[44px] cursor-pointer"
        >
          {copiedLink ? <Check className="w-4 h-4 text-[var(--accent-text)]" /> : <Share2 className="w-4 h-4" />}
          <span>{copiedLink ? (isNy ? 'Zakopedwa' : 'Link Copied') : isNy ? 'Gawirani Alubamu' : 'Share Album'}</span>
        </button>
      </div>

      {/* Hero Header */}
      <section className="rounded-[28px] bg-[var(--surface)] border border-[var(--border)] p-5 sm:p-8">
        <div className="flex flex-col md:flex-row gap-6 md:gap-8 md:items-end">
          <div className="w-60 h-60 sm:w-72 sm:h-72 rounded-[26px] overflow-hidden bg-[var(--surface-2)] border border-[var(--border)] shrink-0 shadow-2xl mx-auto md:mx-0">
            <SafeImage
              src={album.coverArt || albumTracks[0]?.coverArt || artistForAlbum?.avatar}
              alt={`${album.title} by ${album.artistName}`}
              className="w-full h-full object-cover"
            />
          </div>

          <div className="flex-1 min-w-0 space-y-3 text-center md:text-left">
            <div className="text-xs font-semibold text-[var(--accent-text)]">
              {albumTypeLabel}
              {album.genre ? ` · ${album.genre}` : ''}
              {album.releaseDate ? ` · ${album.releaseDate.slice(0, 4)}` : ''}
            </div>

            <h1 className="text-2xl sm:text-4xl font-extrabold font-heading text-[var(--text)] tracking-tight leading-tight text-balance">
              {album.title}
            </h1>

            <div className="flex flex-wrap items-center justify-center md:justify-start gap-x-3 gap-y-1 text-sm">
              <button
                type="button"
                onClick={() =>
                  navigate(`/artists/${artistForAlbum?.slug || album.artistId}`)
                }
                className="font-bold text-[var(--text)] hover:text-[var(--accent-text)] transition cursor-pointer"
              >
                {album.artistName}
              </button>
              <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
              <span className="text-[var(--text-muted)] tabular-nums">
                {albumTracks.length} {albumTracks.length === 1 ? 'track' : 'tracks'}
              </span>
              {totalSeconds > 0 && (
                <>
                  <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                  <span className="text-[var(--text-muted)] font-mono tabular-nums">
                    {formatTime(totalSeconds)}
                  </span>
                </>
              )}
              {album.region && (
                <>
                  <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                  <span className="text-[var(--text-muted)]">{album.region}</span>
                </>
              )}
            </div>

            {album.description && (
              <p className="text-xs sm:text-sm text-[var(--text-muted)] max-w-2xl leading-relaxed mx-auto md:mx-0">
                {album.description}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-center md:justify-start gap-2.5 pt-2">
              <button
                type="button"
                disabled={albumTracks.length === 0}
                onClick={() => {
                  if (isAlbumCurrentlyPlaying) {
                    togglePlayPause();
                  } else if (albumTracks.length > 0) {
                    playTrackList(albumTracks, 0);
                  }
                }}
                className="min-h-[44px] px-6 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 hover:brightness-95 transition"
              >
                {isAlbumCurrentlyPlaying ? (
                  <Pause className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-4 h-4 fill-current" />
                )}
                <span>
                  {isAlbumCurrentlyPlaying
                    ? isNy
                      ? 'Imani'
                      : 'Pause Album'
                    : isNy
                    ? 'Imbani Alubamu'
                    : 'Play Album'}
                </span>
              </button>

              {albumTracks.length > 0 && (
                <button
                  type="button"
                  disabled={allSavedOffline}
                  onClick={() => void downloadTrackBatch(albumTracks, album.title, `album-${album.id}`)}
                  className="min-h-[44px] px-4 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--accent)] text-xs font-bold text-[var(--text)] inline-flex items-center gap-2 cursor-pointer disabled:opacity-70"
                >
                  {allSavedOffline ? (
                    <CheckCircle2 className="w-4 h-4 text-[var(--accent-text)]" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>
                    {allSavedOffline
                      ? isNy
                        ? 'Zasungidwa Offline'
                        : 'Saved Offline'
                      : isNy
                      ? 'Sungani Zonse Offline'
                      : 'Save Album Offline'}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Tracklist Table */}
      <section className="rounded-3xl bg-[var(--surface)] border border-[var(--border)] overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between gap-3">
          <h2 className="text-sm font-extrabold font-heading text-[var(--text)] flex items-center gap-2">
            <Music className="w-4 h-4 text-[var(--accent-text)]" />
            <span>{isNy ? 'Nyimbo za mu Alubamu' : 'Tracklist'}</span>
          </h2>
          <span className="text-xs font-mono text-[var(--text-muted)] tabular-nums">
            {albumTracks.length} {albumTracks.length === 1 ? 'track' : 'tracks'}
          </span>
        </div>

        {albumTracks.length === 0 ? (
          <div className="p-10 text-center text-xs text-[var(--text-muted)]">
            {isNy
              ? 'Palibe nyimbo zomwe zafalitsidwa mu alubamuyi pakali pano.'
              : 'No published tracks found in this release yet.'}
          </div>
        ) : (
          <div className="divide-y divide-[var(--border)]">
            {albumTracks.map((tr, idx) => {
              const isRowPlaying = currentTrack?.id === tr.id && isPlaying;
              const isRowCurrent = currentTrack?.id === tr.id;
              return (
                <div
                  key={tr.id}
                  className={`px-4 sm:px-5 py-3 flex items-center justify-between gap-3 hover:bg-[var(--surface-2)] transition ${
                    isRowCurrent ? 'bg-[var(--surface-2)]' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (isRowPlaying) {
                        togglePlayPause();
                      } else {
                        playTrackList(albumTracks, idx);
                      }
                    }}
                    className="flex items-center gap-3.5 min-w-0 flex-1 text-left cursor-pointer min-h-[44px]"
                  >
                    <span className="w-6 text-xs font-mono text-[var(--text-muted)] tabular-nums shrink-0 text-center">
                      {isRowPlaying ? (
                        <Pause className="w-4 h-4 text-[var(--accent-text)] mx-auto" />
                      ) : (
                        String(idx + 1).padStart(2, '0')
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-sm font-bold truncate ${
                          isRowCurrent ? 'text-[var(--accent-text)]' : 'text-[var(--text)]'
                        }`}
                      >
                        {tr.title}
                      </p>
                      <p className="text-xs text-[var(--text-muted)] truncate">
                        {tr.artistName}
                        {tr.mood ? ` · ${tr.mood}` : ''}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-mono text-[var(--text-muted)] tabular-nums hidden sm:inline">
                      {formatTime(getTrackDurationSeconds(tr))}
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveShareTrack(tr)}
                      className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)] flex items-center justify-center cursor-pointer"
                      aria-label={`Share ${tr.title}`}
                      title={`Share ${tr.title}`}
                    >
                      <Share2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/tracks/${tr.id}`)}
                      className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)] flex items-center justify-center cursor-pointer"
                      aria-label={`Open ${tr.title} song page`}
                      title={`Open ${tr.title} song page`}
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </article>
  );
};
