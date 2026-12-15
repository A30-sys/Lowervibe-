import {
  Check,
  CheckCircle2,
  Clock,
  Disc3,
  Download,
  Globe,
  Heart,
  Info,
  ListMusic,
  ListPlus,
  Lock,
  Pause,
  Pencil,
  Play,
  Share2,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAudio } from '../../context/AudioContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { Album, Playlist, Track } from '../../types';
import { DEFAULT_ARTWORK_SVG } from '../../utils/artworkFallback';
import { analyzeCollectionForDisplay } from '../../utils/collectionDescriptions';
import { formatTime, isLocalOfflineTrack } from '../../utils/formatters';
import { triggerHaptic } from '../../utils/haptics';
import { SafeImage } from '../SafeImage';
import { ContributingArtworkStrip, PlaylistArtworkCollage } from './PlaylistArtworkCollage';

export interface CollectionDetailTarget {
  id: string;
  kind: 'playlist' | 'album' | 'mix';
  title: string;
  tracks: Track[];
  fallbackCover?: string;
  playlist?: Playlist;
  album?: Album;
  mixFocus?: 'morning_freshup' | 'night_session' | 'genre';
}

interface CollectionDetailModalProps {
  target: CollectionDetailTarget | null;
  startEditing?: boolean;
  onClose: () => void;
  onSelectArtist: (artistId: string) => void;
  onOpenTrackDetails: (track: Track) => void;
}

export const CollectionDetailModal: React.FC<CollectionDetailModalProps> = ({
  target,
  startEditing = false,
  onClose,
  onSelectArtist,
  onOpenTrackDetails,
}) => {
  const {
    currentTrack,
    isPlaying,
    offlineTrackIds,
    playTrackList,
    togglePlayPause,
    addToQueue,
    toggleLikePlaylist,
    recordPlaylistPlay,
    updatePublicPlaylist,
    downloadPlaylistOffline,
    downloadTrackBatch,
    removeTracksOfflineBatch,
  } = useAudio();
  const { currentUser } = useAuth();
  const { language, t } = useLanguage();
  const { showToast } = useToast();
  const isNy = language === 'ny';

  const [isEditingDesc, setIsEditingDesc] = useState(startEditing);
  const [draftDescription, setDraftDescription] = useState(target?.playlist?.description || '');
  const [isSavingDesc, setIsSavingDesc] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const closeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setIsClosing(false);
    setIsEditingDesc(Boolean(startEditing));
    setDraftDescription(target?.playlist?.description || '');
  }, [target?.id, target?.playlist?.description, startEditing]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  const requestAnimatedClose = useCallback(() => {
    if (isClosing) return;
    setIsClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      setIsClosing(false);
      closeTimerRef.current = null;
      onClose();
    }, 180);
  }, [isClosing, onClose]);

  useEffect(() => {
    if (!target) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        requestAnimatedClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [target, requestAnimatedClose]);

  const analysis = useMemo(() => {
    if (!target) return null;
    return analyzeCollectionForDisplay({
      kind: target.kind,
      title: target.title,
      tracks: target.tracks,
      playlist: target.playlist,
      album: target.album,
      language,
      mixFocus: target.mixFocus,
    });
  }, [target, language]);

  if (!target || !analysis || typeof document === 'undefined') return null;

  const isOwner = Boolean(
    target.playlist && currentUser && target.playlist.createdBy === currentUser.id
  );
  const isLiked = Boolean(
    target.playlist &&
      currentUser &&
      target.playlist.likedByUserIds?.includes(currentUser.id)
  );
  const downloadableIds = target.tracks
    .filter((tr) => tr.downloadable !== false && Boolean(tr.audioUrl))
    .map((tr) => tr.id);
  const offlineSet = new Set(offlineTrackIds);
  const cachedCount = downloadableIds.filter((id) => offlineSet.has(id)).length;
  const allSavedOffline = downloadableIds.length > 0 && cachedCount >= downloadableIds.length;

  const sharePath = target.album
    ? `/albums/${encodeURIComponent(target.album.id)}`
    : target.playlist
    ? `/playlists?id=${encodeURIComponent(target.playlist.id)}`
    : '/discover';
  const shareUrl =
    typeof window !== 'undefined' ? `${window.location.origin}${sharePath}` : sharePath;

  const handleSaveDescription = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target.playlist) return;
    setIsSavingDesc(true);
    try {
      await updatePublicPlaylist(target.playlist.id, {
        description: draftDescription.trim(),
      });
      setIsEditingDesc(false);
      showToast(isNy ? 'Cholinga cha mndandanda chasungidwa.' : 'Collection description saved.', 'success');
    } finally {
      setIsSavingDesc(false);
    }
  };

  return createPortal(
    <div
      className={`fixed inset-0 z-[115] flex items-end sm:items-center justify-center sm:p-4 bg-black/75 backdrop-blur-sm ${
        isClosing ? 'lv-backdrop-out' : 'lv-backdrop-in'
      }`}
      onClick={requestAnimatedClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={target.title}
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:max-w-2xl max-h-[90vh] flex flex-col rounded-t-[28px] sm:rounded-[28px] bg-[var(--surface)] border border-[var(--border-strong)] shadow-2xl overflow-hidden ${
          isClosing ? 'lv-sheet-out sm:lv-modal-out' : 'lv-sheet-in sm:lv-modal-in'
        }`}
      >
        {/* Top Bar */}
        <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[var(--accent-text)]">
            {target.kind === 'album' ? (
              <Disc3 className="w-4 h-4" />
            ) : (
              <ListMusic className="w-4 h-4" />
            )}
            <span>
              {target.album
                ? target.album.albumType === 'ep'
                  ? 'EP'
                  : target.album.albumType === 'mixtape'
                  ? 'Mixtape'
                  : 'Album'
                : target.playlist
                ? target.playlist.isPublic !== false
                  ? isNy
                    ? 'Mndandanda wa Aliyense'
                    : 'Public Playlist'
                  : isNy
                  ? 'Mndandanda Wachinsinsi'
                  : 'Private Playlist'
                : isNy
                ? 'Zosonkhanitsa za LOWERVIBE'
                : 'Curated Collection'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('tap');
              requestAnimatedClose();
            }}
            aria-label={t('close', 'Close')}
            className="w-10 h-10 rounded-full bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)] active:scale-90 transition flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <div className="flex flex-col sm:flex-row gap-4 sm:items-center">
            <div className="w-28 h-28 sm:w-32 sm:h-32 shrink-0 mx-auto sm:mx-0">
              <PlaylistArtworkCollage
                tracks={target.tracks}
                fallbackCover={target.fallbackCover}
                alt={target.title}
                className="w-28 h-28 sm:w-32 sm:h-32 rounded-2xl shadow-lg"
                showStackedDepth
              />
            </div>

            <div className="flex-1 min-w-0 space-y-2 text-center sm:text-left">
              <h2 className="text-xl sm:text-2xl font-black font-heading text-[var(--text)]">
                {target.title}
              </h2>

              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-xs text-[var(--text-muted)]">
                {target.album ? (
                  <button
                    type="button"
                    onClick={() => {
                      requestAnimatedClose();
                      onSelectArtist(target.album!.artistId);
                    }}
                    className="font-bold text-[var(--text)] hover:text-[var(--accent-text)] cursor-pointer"
                  >
                    {target.album.artistName}
                  </button>
                ) : (
                  <span className="font-semibold text-[var(--text)] inline-flex items-center gap-1">
                    {target.playlist?.isPublic === false ? (
                      <Lock className="w-3 h-3" />
                    ) : (
                      <Globe className="w-3 h-3 text-[var(--accent-text)]" />
                    )}
                    <span>
                      {target.playlist?.creatorName || (isNy ? 'Wokonza wa LOWERVIBE' : 'LOWERVIBE')}
                    </span>
                  </span>
                )}
                <span>·</span>
                <span className="font-mono tabular-nums">
                  {target.tracks.length}{' '}
                  {target.tracks.length === 1 ? t('song_singular', 'song') : t('song_plural', 'songs')}
                </span>
                {analysis.totalDurationSeconds > 0 && (
                  <>
                    <span>·</span>
                    <span className="font-mono inline-flex items-center gap-1 tabular-nums">
                      <Clock className="w-3 h-3" />
                      {Math.max(1, Math.round(analysis.totalDurationSeconds / 60))} min
                    </span>
                  </>
                )}
              </div>

              {target.tracks.length > 0 && (
                <div className="flex items-center justify-center sm:justify-start gap-2 pt-0.5">
                  <ContributingArtworkStrip tracks={target.tracks} max={5} />
                  {analysis.topGenres.length > 0 && (
                    <span className="text-[11px] font-mono text-[var(--accent-text)] truncate">
                      {analysis.topGenres.join(' · ')}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Real Reason & Description Panel (Non-Hardcoded) */}
          <div className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text)]">
                <Info className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                <span>
                  {target.album
                    ? isNy
                      ? 'Zambiri za Alubamu & Chifukwa Chake'
                      : 'About this release'
                    : isNy
                    ? 'Chifukwa cha Mndandandawu'
                    : 'Why this playlist exists'}
                </span>
              </div>
              {isOwner && !isEditingDesc && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('tap');
                    setDraftDescription(target.playlist?.description || '');
                    setIsEditingDesc(true);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[11px] font-semibold text-[var(--accent-text)] inline-flex items-center gap-1 active:scale-95 transition cursor-pointer"
                >
                  <Pencil className="w-3 h-3" />
                  <span>{isNy ? 'Sinthani' : 'Edit reason'}</span>
                </button>
              )}
            </div>

            {isEditingDesc && isOwner ? (
              <form onSubmit={handleSaveDescription} className="space-y-2.5 lv-fade-slide-up">
                <textarea
                  rows={3}
                  value={draftDescription}
                  onChange={(e) => setDraftDescription(e.target.value)}
                  placeholder={
                    isNy
                      ? 'Fotokozani chifukwa chenicheni chomwe munapangira mndandandawu...'
                      : 'Describe the real mood, story, or purpose behind this playlist...'
                  }
                  className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsEditingDesc(false)}
                    className="px-3 py-1.5 rounded-lg text-xs text-[var(--text-muted)] cursor-pointer"
                  >
                    {t('cancel', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingDesc}
                    className="px-4 py-1.5 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold active:scale-95 transition cursor-pointer disabled:opacity-60"
                  >
                    {isSavingDesc ? t('saving', 'Saving...') : t('save', 'Save')}
                  </button>
                </div>
              </form>
            ) : (
              <>
                <p className="text-xs sm:text-sm text-[var(--text)] leading-relaxed">
                  {analysis.primaryReason}
                </p>
                {analysis.catalogBreakdown && (
                  <p className="text-[11px] font-mono text-[var(--text-muted)] pt-1 border-t border-[var(--border)]">
                    {analysis.catalogBreakdown}
                  </p>
                )}
              </>
            )}
          </div>

          {/* Primary Actions Row */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={target.tracks.length === 0}
              onClick={() => {
                triggerHaptic('confirm');
                playTrackList(target.tracks, 0);
                if (target.playlist) recordPlaylistPlay(target.playlist.id);
                showToast(target.title);
              }}
              className="min-h-[44px] px-4 py-2 rounded-2xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold inline-flex items-center gap-1.5 hover:brightness-95 active:scale-95 transition cursor-pointer disabled:opacity-50"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>{t('play_all', 'Play all')}</span>
            </button>

            <button
              type="button"
              disabled={target.tracks.length === 0}
              onClick={() => {
                triggerHaptic('tap');
                target.tracks.forEach((tr) => addToQueue(tr));
                showToast(
                  isNy
                    ? `Nyimbo ${target.tracks.length} zaikidwa mu queue`
                    : `Added ${target.tracks.length} songs to queue`
                );
              }}
              className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-[var(--surface-2)] hover:border-[var(--border-strong)] border border-[var(--border)] text-xs font-semibold text-[var(--text)] inline-flex items-center gap-1.5 active:scale-95 transition cursor-pointer disabled:opacity-50"
            >
              <ListPlus className="w-4 h-4" />
              <span>{isNy ? 'Onjezani ku queue' : 'Queue all'}</span>
            </button>

            {target.playlist && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tap');
                  toggleLikePlaylist(target.playlist!.id);
                }}
                className={`min-h-[44px] px-3.5 py-2 rounded-2xl border text-xs font-semibold inline-flex items-center gap-1.5 active:scale-95 transition cursor-pointer ${
                  isLiked
                    ? 'bg-rose-500/15 border-rose-500/40 text-rose-500'
                    : 'bg-[var(--surface-2)] border-[var(--border)] text-[var(--text)]'
                }`}
              >
                <Heart className={`w-4 h-4 transition-transform ${isLiked ? 'fill-rose-500 scale-110' : ''}`} />
                <span>{isLiked ? t('liked', 'Liked') : t('like', 'Like')}</span>
              </button>
            )}

            {downloadableIds.length > 0 && (
              <button
                type="button"
                onClick={async () => {
                  triggerHaptic('tap');
                  if (allSavedOffline) {
                    const removed = await removeTracksOfflineBatch(downloadableIds);
                    if (removed > 0) showToast(isNy ? 'Zosungidwa zachotsedwa' : 'Removed from offline storage');
                  } else if (target.playlist) {
                    await downloadPlaylistOffline(target.playlist);
                  } else {
                    await downloadTrackBatch(target.tracks, target.title, target.id);
                  }
                }}
                className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-[var(--surface-2)] hover:border-[var(--border-strong)] border border-[var(--border)] text-xs font-semibold text-[var(--text)] inline-flex items-center gap-1.5 active:scale-95 transition cursor-pointer"
              >
                {allSavedOffline ? (
                  <CheckCircle2 className="w-4 h-4 text-[var(--accent-text)]" />
                ) : (
                  <Download className="w-4 h-4 text-[var(--accent-text)]" />
                )}
                <span>
                  {allSavedOffline
                    ? isNy
                      ? 'Zasungidwa pafoni'
                      : 'Saved offline'
                    : isNy
                    ? 'Sungani pafoni'
                    : 'Save offline'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap');
                navigator.clipboard?.writeText(shareUrl).catch(() => {});
                setCopiedLink(true);
                showToast(isNy ? 'Ulalo wakopedwa' : 'Collection link copied', 'success');
                window.setTimeout(() => setCopiedLink(false), 1800);
              }}
              className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-[var(--surface-2)] hover:border-[var(--border-strong)] border border-[var(--border)] text-xs font-semibold text-[var(--text)] inline-flex items-center gap-1.5 active:scale-95 transition cursor-pointer"
            >
              {copiedLink ? <Check className="w-4 h-4 text-[var(--accent-text)]" /> : <Share2 className="w-4 h-4" />}
              <span>{t('share', 'Share')}</span>
            </button>
          </div>

          {/* Tracklist */}
          <div className="space-y-1.5">
            {target.tracks.map((tr, idx) => {
              const isCurrent = currentTrack?.id === tr.id;
              const isCurrentPlaying = isCurrent && isPlaying;
              return (
                <div
                  key={`${target.id}-${tr.id}`}
                  onClick={() => {
                    triggerHaptic('tap');
                    if (isCurrent) {
                      togglePlayPause();
                    } else {
                      playTrackList(target.tracks, idx);
                    }
                  }}
                  className={`flex items-center justify-between gap-3 p-2.5 rounded-2xl border cursor-pointer active:scale-[0.99] transition-all duration-150 ${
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
                      src={tr.coverArt || DEFAULT_ARTWORK_SVG}
                      alt={tr.title}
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
                          requestAnimatedClose();
                          onOpenTrackDetails(tr);
                        }}
                        className="text-xs font-bold text-[var(--text)] hover:text-[var(--accent-text)] truncate block text-left max-w-full cursor-pointer"
                      >
                        {tr.title}
                      </button>
                      {isLocalOfflineTrack(tr) ? (
                        <span className="text-[11px] text-[var(--text-muted)] truncate block text-left max-w-full">
                          {tr.artistName}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            requestAnimatedClose();
                            onSelectArtist(tr.artistId);
                          }}
                          className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text)] truncate block text-left max-w-full cursor-pointer"
                        >
                          {tr.artistName}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] font-mono text-[var(--text-muted)] tabular-nums">
                      {formatTime(tr.durationSeconds || tr.metadata?.Duration || 0)}
                    </span>
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center transition-transform ${
                        isCurrentPlaying
                          ? 'bg-[var(--accent)] text-[var(--accent-contrast)] scale-105'
                          : 'bg-[var(--surface-2)] text-[var(--text)]'
                      }`}
                    >
                      {isCurrentPlaying ? (
                        <Pause className="w-3.5 h-3.5 fill-current" />
                      ) : (
                        <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
