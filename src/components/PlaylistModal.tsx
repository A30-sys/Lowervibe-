import { Check, ListMusic, Loader2, LogIn, Plus, Trash2, X } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useAudio } from '../context/AudioContext';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { Playlist } from '../types';
import { DEFAULT_ARTWORK_SVG } from '../utils/artworkFallback';
import { formatTotalDuration, sumTracksDurationSeconds } from '../utils/formatters';
import { GenreSelectOrCustom } from './common/GenreSelectOrCustom';
import { RegionSelect } from './common/RegionSelect';

export const PlaylistModal: React.FC = () => {
  const {
    isPlaylistModalOpen,
    closePlaylistModal,
    playlistModalTrack,
    selectedCountry,
    upsertGenre,
    tracks,
    playlists,
    createPublicPlaylist,
    updatePublicPlaylist,
  } = useAudio();
  const { currentUser, requireAuth } = useAuth();
  const { t } = useLanguage();
  const { showToast } = useToast();

  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [newPlaylistDesc, setNewPlaylistDesc] = useState('');
  const [newPlaylistGenre, setNewPlaylistGenre] = useState('Afro Chillout');
  const [newPlaylistCountry, setNewPlaylistCountry] = useState('Global');
  const [newPlaylistPublic, setNewPlaylistPublic] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [isSubmittingNew, setIsSubmittingNew] = useState(false);
  const [addedSuccessId, setAddedSuccessId] = useState<string | null>(null);

  useEffect(() => {
    if (playlistModalTrack) {
      setNewPlaylistGenre(playlistModalTrack.genre || 'Afro Chillout');
      setNewPlaylistCountry(
        playlistModalTrack.region ||
          (selectedCountry && selectedCountry !== 'Global'
            ? selectedCountry
            : currentUser?.country || 'Global')
      );
      setIsCreatingNew(false);
    }
  }, [playlistModalTrack, selectedCountry, currentUser?.country]);

  // Merge user profile playlists and live Firestore /playlists collection (real single view)
  const userPlaylists = useMemo<Playlist[]>(() => {
    if (!currentUser) return [];
    const map = new Map<string, Playlist>();
    (currentUser.playlists || []).forEach((pl) => {
      if (pl && pl.id) map.set(pl.id, pl);
    });
    playlists
      .filter((pl) => pl && pl.id && pl.createdBy === currentUser.id)
      .forEach((pl) => map.set(pl.id, pl));

    return Array.from(map.values()).sort((a, b) => {
      const aTs = new Date(a.updatedAt || a.createdAt || 0).getTime();
      const bTs = new Date(b.updatedAt || b.createdAt || 0).getTime();
      return bTs - aTs;
    });
  }, [currentUser, playlists]);

  const savedInCount = useMemo(() => {
    if (!playlistModalTrack) return 0;
    return userPlaylists.filter((pl) =>
      Array.isArray(pl.trackIds) && pl.trackIds.includes(playlistModalTrack.id)
    ).length;
  }, [userPlaylists, playlistModalTrack]);

  if (!isPlaylistModalOpen || !playlistModalTrack) return null;

  const handleToggleTrackInPlaylist = async (pl: Playlist) => {
    if (!currentUser) {
      requireAuth(
        () => void handleToggleTrackInPlaylist(pl),
        'Sign in to save songs to your playlists'
      );
      return;
    }
    if (busyId === pl.id) return;

    const currentIds = Array.isArray(pl.trackIds) ? pl.trackIds : [];
    const alreadyHas = currentIds.includes(playlistModalTrack.id);
    const nextIds = alreadyHas
      ? currentIds.filter((id) => id !== playlistModalTrack.id)
      : [...currentIds, playlistModalTrack.id];

    setBusyId(pl.id);
    try {
      await updatePublicPlaylist(
        pl.id,
        {
          trackIds: nextIds,
          coverArt:
            !pl.coverArt || pl.coverArt === DEFAULT_ARTWORK_SVG
              ? playlistModalTrack.coverArt || DEFAULT_ARTWORK_SVG
              : pl.coverArt,
        },
        pl
      );
      if (!alreadyHas) {
        setAddedSuccessId(pl.id);
        setTimeout(() => setAddedSuccessId(null), 900);
        showToast(`Added to "${pl.name}"`, 'success');
      } else {
        showToast(`Removed from "${pl.name}"`);
      }
    } catch {
      showToast('Could not update playlist right now. Please try again.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateAndAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newPlaylistName.trim();
    if (!cleanName || isSubmittingNew) return;

    if (!currentUser) {
      requireAuth(() => {}, 'Sign in to create and save playlists');
      return;
    }

    setIsSubmittingNew(true);
    try {
      const cleanGenre = newPlaylistGenre.trim() || playlistModalTrack.genre || 'Afrobeats';
      const cleanCountry = newPlaylistCountry.trim() || 'Global';
      void upsertGenre(cleanGenre, { region: cleanCountry });

      // Atomic create + add track in one Firestore write (no stale-state race condition)
      const created = await createPublicPlaylist({
        name: cleanName,
        description: newPlaylistDesc.trim(),
        coverArt: playlistModalTrack.coverArt || DEFAULT_ARTWORK_SVG,
        country: cleanCountry,
        genre: cleanGenre,
        trackIds: [playlistModalTrack.id],
        isPublic: newPlaylistPublic,
      });

      setAddedSuccessId(created.id);
      showToast(`Created "${created.name}" & saved song`, 'success');
      setTimeout(() => {
        setAddedSuccessId(null);
        setIsCreatingNew(false);
        setNewPlaylistName('');
        setNewPlaylistDesc('');
        closePlaylistModal();
      }, 650);
    } catch {
      showToast('Could not create playlist right now. Please try again.', 'error');
    } finally {
      setIsSubmittingNew(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md animate-fadeIn"
      onClick={closePlaylistModal}
    >
      <div
        className="relative w-full max-w-md bg-[var(--surface)] border border-[var(--border)] rounded-[24px] shadow-2xl overflow-hidden text-[var(--text)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-[var(--border)]">
          <div className="flex items-center gap-2 min-w-0">
            <ListMusic className="w-5 h-5 text-[var(--accent-text)] shrink-0" />
            <div className="min-w-0">
              <h3 className="text-base font-bold text-[var(--text)] font-heading leading-tight">
                {'Save to playlist'}
              </h3>
              {currentUser && savedInCount > 0 && (
                <p className="text-[11px] font-mono text-[var(--accent-text)]">
                  {savedInCount === 1
                    ? 'Collected in 1 playlist'
                    : `Collected in ${savedInCount} playlists`}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={closePlaylistModal}
            className="p-2 text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-2)] rounded-xl transition cursor-pointer"
            aria-label={t('close', 'Close')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Track Thumbnail */}
        <div className="p-4 bg-[var(--surface-2)] border-b border-[var(--border)] flex items-center gap-3">
          <img
            src={playlistModalTrack.coverArt || DEFAULT_ARTWORK_SVG}
            alt={playlistModalTrack.title}
            referrerPolicy="no-referrer"
            className="w-12 h-12 rounded-xl object-cover border border-[var(--border)] shrink-0"
          />
          <div className="min-w-0">
            <h4 className="text-sm font-bold text-[var(--text)] truncate font-heading">
              {playlistModalTrack.title}
            </h4>
            <p className="text-xs text-[var(--text-muted)] truncate">
              {playlistModalTrack.artistName}
            </p>
          </div>
        </div>

        {/* Content */}
        <div className="p-5 space-y-4 max-h-[65vh] overflow-y-auto">
          {!currentUser ? (
            <div className="py-6 text-center space-y-3">
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                {'Sign in to create playlists and collect songs across web and Android.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  const track = playlistModalTrack;
                  closePlaylistModal();
                  requireAuth(() => {}, `Sign in to save "${track.title}" to a playlist`);
                }}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>{'Sign in to continue'}</span>
              </button>
            </div>
          ) : !isCreatingNew ? (
            <>
              <button
                type="button"
                onClick={() => setIsCreatingNew(true)}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl border border-dashed border-[var(--border-strong)] hover:border-[var(--accent-text)] bg-[var(--surface-2)] text-[var(--accent-text)] text-xs font-bold transition cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{'Create new playlist'}</span>
              </button>

              <div className="space-y-2 pt-1">
                {userPlaylists.length === 0 ? (
                  <p className="text-center text-xs text-[var(--text-muted)] py-5">
                    {'You have no playlists yet. Create your first one above to start collecting songs.'}
                  </p>
                ) : (
                  userPlaylists.map((pl) => {
                    const trackIds = Array.isArray(pl.trackIds) ? pl.trackIds : [];
                    const alreadyHas = trackIds.includes(playlistModalTrack.id);
                    const isBusy = busyId === pl.id;
                    const isSuccess = addedSuccessId === pl.id;
                    const firstTrackArt = trackIds
                      .map((id) => tracks.find((tr) => tr.id === id)?.coverArt)
                      .find(Boolean);
                    const cover =
                      pl.coverArt && pl.coverArt !== DEFAULT_ARTWORK_SVG
                        ? pl.coverArt
                        : firstTrackArt || DEFAULT_ARTWORK_SVG;
                    const dur = formatTotalDuration(
                      sumTracksDurationSeconds(
                        trackIds.map((id) => tracks.find((tr) => tr.id === id)).filter(Boolean)
                      )
                    );

                    return (
                      <button
                        type="button"
                        key={pl.id}
                        onClick={() => void handleToggleTrackInPlaylist(pl)}
                        disabled={isBusy}
                        className={`w-full flex items-center justify-between gap-3 p-2.5 rounded-xl border text-left transition cursor-pointer ${
                          alreadyHas
                            ? 'bg-[var(--accent)]/10 border-[var(--accent)]/40 hover:border-[var(--accent)]/70'
                            : 'bg-[var(--surface-2)] border-[var(--border)] hover:border-[var(--border-strong)]'
                        } ${isBusy ? 'opacity-70' : ''}`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={cover}
                            alt={pl.name}
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded-lg object-cover border border-[var(--border)] shrink-0"
                          />
                          <div className="min-w-0">
                            <h5 className="text-xs font-semibold text-[var(--text)] truncate">
                              {pl.name}
                            </h5>
                            <span className="text-[11px] font-mono text-[var(--text-muted)] block truncate">
                              {`${trackIds.length} ${trackIds.length === 1 ? 'song' : 'songs'} · ${dur} · ${
                                pl.isPublic ? 'Public' : 'Private'
                              }`}
                            </span>
                          </div>
                        </div>

                        {isBusy ? (
                          <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-text)] shrink-0" />
                        ) : isSuccess ? (
                          <span className="flex items-center gap-1 text-xs text-emerald-500 font-semibold shrink-0">
                            <Check className="w-4 h-4" /> {'Saved'}
                          </span>
                        ) : alreadyHas ? (
                          <span className="flex items-center gap-1 text-[11px] font-semibold text-[var(--accent-text)] shrink-0">
                            <Check className="w-3.5 h-3.5" />
                            <span>{'Added'}</span>
                            <Trash2 className="w-3 h-3 opacity-60 ml-0.5" />
                          </span>
                        ) : (
                          <Plus className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </>
          ) : (
            <form onSubmit={handleCreateAndAdd} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[var(--text-dim)] mb-1">
                  {'Playlist name'}
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  placeholder={'e.g. Blantyre Late Drive'}
                  value={newPlaylistName}
                  onChange={(e) => setNewPlaylistName(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[var(--surface-2)] border border-[var(--border-strong)] rounded-xl text-xs text-[var(--text)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-text)]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--text-dim)] mb-1">
                  {'Description (optional)'}
                </label>
                <input
                  type="text"
                  maxLength={600}
                  placeholder={'Short note about this playlist'}
                  value={newPlaylistDesc}
                  onChange={(e) => setNewPlaylistDesc(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[var(--surface-2)] border border-[var(--border-strong)] rounded-xl text-xs text-[var(--text)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-text)]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--text-dim)] mb-1">
                  {t('genre', 'Genre')}
                </label>
                <GenreSelectOrCustom
                  value={newPlaylistGenre}
                  onChange={setNewPlaylistGenre}
                  onCustomGenreCreated={(name) => upsertGenre(name, { region: newPlaylistCountry })}
                  className="w-full px-3.5 py-2.5 bg-[var(--surface-2)] border border-[var(--border-strong)] rounded-xl text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent-text)]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--text-dim)] mb-1">
                  {'Country'}
                </label>
                <RegionSelect
                  value={newPlaylistCountry}
                  onChange={setNewPlaylistCountry}
                  includeGlobal={true}
                  className="w-full px-3.5 py-2.5 bg-[var(--surface-2)] border border-[var(--border-strong)] rounded-xl text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent-text)]"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-[var(--text)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={newPlaylistPublic}
                  onChange={(e) => setNewPlaylistPublic(e.target.checked)}
                  className="accent-[var(--violet)] rounded"
                />
                <span>{'Make public so anyone can listen'}</span>
              </label>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreatingNew(false)}
                  disabled={isSubmittingNew}
                  className="flex-1 py-2.5 rounded-xl bg-[var(--surface-2)] text-[var(--text)] border border-[var(--border)] text-xs font-semibold hover:opacity-80 transition cursor-pointer disabled:opacity-50"
                >
                  {t('cancel', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={!newPlaylistName.trim() || isSubmittingNew}
                  className="flex-1 py-2.5 rounded-xl bg-[var(--accent)] hover:brightness-95 disabled:opacity-50 text-[var(--accent-contrast)] text-xs font-bold transition cursor-pointer inline-flex items-center justify-center gap-1.5"
                >
                  {isSubmittingNew && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{isSubmittingNew ? 'Saving...' : 'Save & add song'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
