import {
  BarChart3,
  Check,
  CheckCircle2,
  Download,
  Heart,
  MapPin,
  Pause,
  Play,
  Search,
  Share2,
  Upload,
  Users,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useAudio } from '../context/AudioContext';
import { useAuth } from '../context/AuthContext';
import { useRouter } from '../context/RouterContext';
import { Track } from '../types';
import { DEFAULT_AVATAR_SVG, DEFAULT_BANNER_SVG } from '../utils/artworkFallback';
import { formatNumber, formatTime } from '../utils/formatters';
import { SafeImage } from './SafeImage';

export const ArtistsView: React.FC = () => {
  const {
    artists,
    setIsArtistSubmitModalOpen,
    openAnalyticsModal,
    tracks,
    currentTrack,
    isPlaying,
    playTrack,
    togglePlayPause,
    downloadTrack,
    activeDownload,
    setActiveShareTrack,
  } = useAudio();

  const { currentUser, toggleFollowArtist } = useAuth();
  const { navigate } = useRouter();
  const [search, setSearch] = useState('');
  const [selectedGenre, setSelectedGenre] = useState('all');
  const [sortBy, setSortBy] = useState<'popular' | 'followers' | 'releases'>('popular');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const genresList = useMemo(() => {
    const set = new Set<string>();
    artists.forEach((a) => (a.genres || []).forEach((g) => set.add(g)));
    return ['all', ...Array.from(set)];
  }, [artists]);

  const filteredArtists = useMemo(() => {
    const list = artists.filter((a) => {
      const genres = a.genres || [];
      const matchSearch =
        (a.name || '').toLowerCase().includes(search.toLowerCase()) ||
        (a.handle || '').toLowerCase().includes(search.toLowerCase()) ||
        (a.location || '').toLowerCase().includes(search.toLowerCase()) ||
        genres.some((g) => g.toLowerCase().includes(search.toLowerCase()));

      const matchGenre = selectedGenre === 'all' || genres.includes(selectedGenre);
      return matchSearch && matchGenre;
    });

    if (sortBy === 'followers') {
      list.sort((a, b) => (b.followersCount || 0) - (a.followersCount || 0));
    } else if (sortBy === 'releases') {
      list.sort((a, b) => {
        const countA = tracks.filter(
          (t) =>
            t.artistId === a.id ||
            (t.artistName || '').toLowerCase() === (a.name || '').toLowerCase()
        ).length;
        const countB = tracks.filter(
          (t) =>
            t.artistId === b.id ||
            (t.artistName || '').toLowerCase() === (b.name || '').toLowerCase()
        ).length;
        return countB - countA;
      });
    } else {
      list.sort((a, b) => (b.monthlyListeners || 0) - (a.monthlyListeners || 0));
    }

    return list;
  }, [artists, search, selectedGenre, sortBy, tracks]);

  const handleDownloadTrack = (e: React.MouseEvent, track: Track) => {
    e.stopPropagation();
    setDownloadingId(track.id);
    downloadTrack(track);
    setTimeout(() => setDownloadingId(null), 2500);
  };

  return (
    <div className="space-y-8 animate-fadeIn pb-20 text-[var(--text)]">
      {/* Header Banner */}
      <div className="relative rounded-[28px] overflow-hidden bg-[var(--surface)] border border-[var(--border)] p-6 sm:p-10 shadow-sm">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2.5 max-w-2xl">
            <span className="text-[11px] font-mono font-bold uppercase tracking-[0.16em] text-[var(--accent-text)] block">
              Creators Directory · Malawi &amp; Africa
            </span>
            <h1 className="text-2xl sm:text-4xl font-black font-heading text-[var(--text)] tracking-tight">
              Featured Artists &amp; Producers
            </h1>
            <p className="text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed">
              Explore independent creators, Lilongwe &amp; southern African beatmakers, and sound designers. Stream verified releases, save tracks offline, and follow artist pages directly.
            </p>
          </div>

          <div className="flex items-center gap-3 self-start md:self-auto shrink-0">
            <button
              type="button"
              onClick={() => setIsArtistSubmitModalOpen(true)}
              className="min-h-[46px] flex items-center gap-2 px-5 py-3 rounded-2xl bg-[var(--accent)] hover:brightness-95 text-[var(--accent-contrast)] font-bold text-xs transition shadow-md cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>Submit Artist Profile</span>
            </button>
          </div>
        </div>
      </div>

      {/* Filter, Search & Sort Bar */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
        <div className="relative w-full md:w-88">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-muted)]" />
          <input
            type="text"
            placeholder="Search artists by name, city, handle, genre..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full min-h-[44px] pl-10 pr-4 py-2.5 bg-[var(--surface)] border border-[var(--border)] rounded-2xl text-xs text-[var(--text)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5 justify-between md:justify-end">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)]">
            <span>Sort:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'popular' | 'followers' | 'releases')}
              className="min-h-[40px] px-3 py-1.5 bg-[var(--surface)] border border-[var(--border)] rounded-xl text-xs font-semibold text-[var(--text)] focus:outline-none focus:border-[var(--accent)] cursor-pointer"
            >
              <option value="popular">Most Popular</option>
              <option value="followers">Most Followers</option>
              <option value="releases">Catalog Works</option>
            </select>
          </div>

          <div className="flex gap-1.5 overflow-x-auto max-w-full pb-1 scrollbar-none">
            {genresList.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setSelectedGenre(g)}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-semibold shrink-0 transition cursor-pointer ${
                  selectedGenre === g
                    ? 'bg-[var(--accent)] text-[var(--accent-contrast)] font-bold'
                    : 'bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)] border border-[var(--border)]'
                }`}
              >
                {g === 'all' ? 'All Genres' : g}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Artists Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredArtists.map((artist) => {
          const isFollowing = currentUser?.followingArtistIds.includes(artist.id);
          const artistTracks = tracks.filter(
            (t) =>
              t.artistId === artist.id ||
              (t.artistName || '').toLowerCase() === (artist.name || '').toLowerCase()
          );
          const topTracks = artistTracks.slice(0, 2);
          const isVerified = Boolean(artist.verified || artist.isVerified);

          return (
            <div
              key={artist.id}
              className="lv-card-interactive group rounded-[26px] overflow-hidden bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--border-strong)] shadow-sm hover:shadow-xl flex flex-col justify-between"
            >
              {/* Card Banner */}
              <div
                onClick={() => navigate(`/artists/${artist.slug || artist.id}`)}
                className="relative h-32 w-full overflow-hidden bg-[var(--surface-2)] cursor-pointer"
              >
                <SafeImage
                  src={artist.banner || DEFAULT_BANNER_SVG}
                  alt={artist.name}
                  fallbackSrc={DEFAULT_BANNER_SVG}
                  containerClassName="w-full h-full"
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
                <div className="pointer-events-none absolute inset-0 z-10 bg-gradient-to-t from-[var(--surface)] via-[var(--surface)]/25 to-transparent" />
              </div>

              {/* Card Body */}
              <div className="p-5 pt-0 relative z-20 flex-1 flex flex-col justify-between space-y-4">
                <div>
                  {/* Avatar & Follow Row */}
                  <div className="flex items-end justify-between -mt-10 mb-3">
                    <div
                      onClick={() => navigate(`/artists/${artist.slug || artist.id}`)}
                      className="relative w-18 h-18 rounded-2xl overflow-hidden border-2 border-[var(--surface)] ring-1 ring-[var(--border-strong)] shadow-md bg-[var(--surface-2)] shrink-0 cursor-pointer"
                    >
                      <SafeImage
                        src={artist.avatar || DEFAULT_AVATAR_SVG}
                        alt={artist.name}
                        fallbackSrc={DEFAULT_AVATAR_SVG}
                        containerClassName="w-full h-full"
                        className="w-full h-full object-cover"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleFollowArtist(artist.id)}
                      className={`min-h-[40px] px-4 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-sm ${
                        isFollowing
                          ? 'bg-[var(--surface-2)] text-[var(--accent-text)] border border-[var(--accent)]/50'
                          : 'bg-[var(--accent)] hover:brightness-95 text-[var(--accent-contrast)]'
                      }`}
                    >
                      {isFollowing ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Following</span>
                        </>
                      ) : (
                        <>
                          <Heart className="w-3.5 h-3.5" />
                          <span>Follow</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Artist Identity */}
                  <div
                    onClick={() => navigate(`/artists/${artist.slug || artist.id}`)}
                    className="cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5">
                      <h3 className="text-base font-extrabold text-[var(--text)] truncate font-heading group-hover:text-[var(--accent-text)] transition-colors">
                        {artist.name}
                      </h3>
                      {isVerified && (
                        <CheckCircle2
                          className="w-4 h-4 text-[var(--accent-text)] shrink-0"
                          aria-label="Verified artist"
                        />
                      )}
                    </div>

                    <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] font-mono mt-0.5 flex-wrap">
                      {artist.handle && (
                        <span className="text-[var(--accent-text)] font-bold">{artist.handle}</span>
                      )}
                      {artist.handle && artist.location && <span>·</span>}
                      {artist.location && (
                        <span className="flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-[var(--text-muted)]" />
                          {artist.location}
                        </span>
                      )}
                    </div>

                    {artist.bio && (
                      <p className="text-xs text-[var(--text-dim)] line-clamp-2 mt-2 leading-relaxed">
                        {artist.bio}
                      </p>
                    )}
                  </div>

                  {/* Artist Stats */}
                  <div className="grid grid-cols-3 gap-2 mt-3 p-2.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-center">
                    <div>
                      <div className="text-[10px] text-[var(--text-muted)] font-medium">
                        Followers
                      </div>
                      <div className="text-xs font-black font-mono text-[var(--text)] tabular-nums">
                        {formatNumber((artist.followersCount || 0) + (isFollowing ? 1 : 0))}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[var(--text-muted)] font-medium">Monthly</div>
                      <div className="text-xs font-black font-mono text-[var(--accent-text)] tabular-nums">
                        {formatNumber(artist.monthlyListeners || 0)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[var(--text-muted)] font-medium">
                        Releases
                      </div>
                      <div className="text-xs font-black font-mono text-[var(--text)] tabular-nums">
                        {artistTracks.length}
                      </div>
                    </div>
                  </div>

                  {/* Top Tracks Inline Preview */}
                  {topTracks.length > 0 && (
                    <div className="mt-3.5 space-y-2">
                      <div className="text-[10px] font-mono font-bold text-[var(--text-muted)] uppercase tracking-[0.14em]">
                        Top Releases
                      </div>
                      <div className="space-y-1.5">
                        {topTracks.map((tr) => {
                          const isTrPlaying = currentTrack?.id === tr.id && isPlaying;
                          const isTrDownloading =
                            downloadingId === tr.id || activeDownload?.trackId === tr.id;

                          return (
                            <div
                              key={tr.id}
                              className="flex items-center justify-between gap-2 p-2 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--border-strong)] transition"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isTrPlaying) togglePlayPause();
                                    else playTrack(tr);
                                  }}
                                  className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition ${
                                    isTrPlaying
                                      ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                                      : 'bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)]'
                                  }`}
                                  title={isTrPlaying ? 'Pause' : 'Play'}
                                  aria-label={isTrPlaying ? `Pause ${tr.title}` : `Play ${tr.title}`}
                                >
                                  {isTrPlaying ? (
                                    <Pause className="w-3.5 h-3.5 fill-current" />
                                  ) : (
                                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                                  )}
                                </button>
                                <span className="text-xs font-bold text-[var(--text)] truncate max-w-[140px] sm:max-w-[170px]">
                                  {tr.title}
                                </span>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="text-[10px] font-mono text-[var(--text-muted)] tabular-nums">
                                  {formatTime(tr.durationSeconds)}
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => handleDownloadTrack(e, tr)}
                                  className={`p-1.5 rounded-lg transition cursor-pointer ${
                                    isTrDownloading
                                      ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                                      : 'text-[var(--text-muted)] hover:text-[var(--accent-text)]'
                                  }`}
                                  title={`Download ${tr.title}`}
                                  aria-label={`Download ${tr.title}`}
                                >
                                  {isTrDownloading ? (
                                    <Check className="w-3.5 h-3.5" />
                                  ) : (
                                    <Download className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Footer Buttons */}
                <div className="pt-3 border-t border-[var(--border)] flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => navigate(`/artists/${artist.slug || artist.id}`)}
                    className="min-h-[42px] flex-1 py-2 px-3 rounded-xl bg-[var(--surface-2)] hover:border-[var(--accent)] border border-[var(--border)] text-[var(--text)] text-xs font-bold transition text-center cursor-pointer"
                  >
                    Open Artist Page
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const firstTrack = artistTracks[0] || tracks[0];
                      if (firstTrack) setActiveShareTrack(firstTrack);
                    }}
                    className="min-w-[42px] min-h-[42px] flex items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)] hover:text-[var(--accent-text)] transition cursor-pointer"
                    title="Share Artist Catalog"
                    aria-label={`Share ${artist.name}`}
                  >
                    <Share2 className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => openAnalyticsModal(artist)}
                    className="min-w-[42px] min-h-[42px] flex items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)] hover:text-[var(--accent-text)] transition cursor-pointer"
                    title="View Artist Analytics"
                    aria-label={`View analytics for ${artist.name}`}
                  >
                    <BarChart3 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {filteredArtists.length === 0 && (
        <div className="text-center py-12 bg-[var(--surface)] rounded-3xl border border-[var(--border)] space-y-3">
          <Users className="w-8 h-8 text-[var(--text-muted)] mx-auto" />
          <h3 className="font-bold text-[var(--text)]">No artists found</h3>
          <p className="text-xs text-[var(--text-muted)]">
            Try modifying your search query or genre filter.
          </p>
        </div>
      )}
    </div>
  );
};
