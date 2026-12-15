import { Loader2, Pause, Play } from 'lucide-react';
import React, { useMemo } from 'react';
import { useAudio } from '../../context/AudioContext';
import { useLanguage } from '../../context/LanguageContext';
import { useRouter } from '../../context/RouterContext';
import { Track } from '../../types';
import { DEFAULT_ARTWORK_SVG } from '../../utils/artworkFallback';
import { formatTime, isLocalOfflineTrack } from '../../utils/formatters';
import { translateGenreCategory } from '../../utils/genreCategories';
import { LazySlideImage } from '../common/LazySlideImage';
import { ShelfSkeleton } from '../common/LoadingSkeleton';
import { LongPressDiv } from '../common/LongPressDiv';

interface NewReleasesShelfProps {
  onSelectArtist: (artistId: string) => void;
  onSelectCategory?: (category: string) => void;
}

export const NewReleasesShelf: React.FC<NewReleasesShelfProps> = ({
  onSelectArtist,
  onSelectCategory,
}) => {
  const {
    tracks,
    isCatalogLoaded,
    currentTrack,
    isPlaying,
    isBuffering,
    playTrack,
    togglePlayPause,
    setActiveDetailTrack,
  } = useAudio();
  const { language, t } = useLanguage();
  const { navigate } = useRouter();

  const newReleases = useMemo(
    () =>
      [...tracks]
        .filter((t) => !t.isDraft && !t.isDeranked)
        .sort(
          (a, b) =>
            new Date(b.releaseDate || b.createdAt || 0).getTime() -
            new Date(a.releaseDate || a.createdAt || 0).getTime()
        )
        .slice(0, 10),
    [tracks]
  );

  if (!isCatalogLoaded && tracks.length === 0) {
    return <ShelfSkeleton count={4} />;
  }

  // Hide shelf if fewer than 3 items exist
  if (newReleases.length < 3) return null;

  const handleTrackClick = (track: Track) => {
    if (currentTrack?.id === track.id) {
      togglePlayPause();
    } else {
      playTrack(track);
    }
  };

  return (
    <section className="space-y-4 lv-shelf-contain">
      <div>
        <h2 className="text-lg sm:text-xl font-extrabold font-heading text-[var(--lv-text)]">
          {t('new_releases_title', 'New Releases')}
        </h2>
        <p className="text-xs text-[var(--lv-muted)]">
          {t('new_releases_sub', 'Fresh songs just added to LOWERVIBE')}
        </p>
      </div>

      <div className="flex items-stretch gap-3.5 overflow-x-auto pb-2 scrollbar-none snap-x snap-mandatory">
        {newReleases.map((track) => {
          const isCurrent = currentTrack?.id === track.id;
          const isCurrentLoading = isCurrent && isBuffering;
          const isCurrentPlaying = isCurrent && isPlaying;

          return (
            <LongPressDiv
              key={track.id}
              onLongPress={() => setActiveDetailTrack(track)}
              onClick={() => handleTrackClick(track)}
              className={`lv-card-interactive group shrink-0 snap-start w-[188px] sm:w-[224px] p-3.5 rounded-[24px] bg-[var(--lv-surface)] hover:bg-[var(--lv-elevated)] border cursor-pointer space-y-3 ${
                isCurrent
                  ? 'border-[var(--lv-accent)]/60 ring-1 ring-[var(--lv-accent)]/25'
                  : 'border-[var(--lv-border)] hover:border-[var(--lv-border-strong)]'
              }`}
            >
              <div className="relative aspect-square w-full rounded-2xl overflow-hidden bg-[var(--lv-elevated)] border border-[var(--lv-border)] shadow-sm">
                <LazySlideImage
                  src={track.coverArt || DEFAULT_ARTWORK_SVG}
                  alt={track.title}
                  containerClassName="w-full h-full"
                  className="group-hover:scale-105 transition-transform duration-300"
                  watermark
                  watermarkPosition="bottom-left"
                />

                <div
                  className={`absolute bottom-2.5 right-2.5 w-12 h-12 rounded-full bg-[var(--lv-accent)] text-[#0A0B0A] flex items-center justify-center shadow-lg transition-all duration-150 ${
                    isCurrentPlaying || isCurrentLoading
                      ? 'opacity-100 scale-100'
                      : 'opacity-95 sm:opacity-0 sm:translate-y-1 sm:group-hover:opacity-100 sm:group-hover:translate-y-0'
                  }`}
                >
                  {isCurrentLoading ? (
                    <Loader2 className="w-5 h-5 animate-lv-spin text-[#0A0B0A]" />
                  ) : isCurrentPlaying ? (
                    <Pause className="w-5 h-5 fill-[#0A0B0A]" />
                  ) : (
                    <Play className="w-5 h-5 fill-[#0A0B0A] ml-0.5" />
                  )}
                </div>
              </div>

              <div className="space-y-1 px-0.5">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    navigate(`/tracks/${track.id}`);
                  }}
                  className="text-sm sm:text-base font-extrabold font-heading text-[var(--lv-text)] hover:text-[var(--lv-accent-text)] hover:underline line-clamp-2 leading-snug text-left block w-full cursor-pointer"
                >
                  {track.title}
                </button>
                {isLocalOfflineTrack(track) ? (
                  <span className="text-xs text-[var(--lv-muted)] truncate block text-left max-w-full">
                    {track.artistName}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectArtist(track.artistId);
                    }}
                    className="text-xs text-[var(--lv-muted)] hover:text-[var(--lv-text)] truncate block text-left max-w-full cursor-pointer"
                  >
                    {track.artistName}
                  </button>
                )}
                <div className="text-[11px] font-mono text-[var(--lv-muted)] flex items-center gap-1 truncate">
                  {track.genre && (
                    <>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (onSelectCategory) onSelectCategory(track.genre);
                          else navigate(`/discover?genre=${encodeURIComponent(track.genre)}`);
                        }}
                        className="hover:text-[var(--lv-text)] hover:underline truncate cursor-pointer"
                      >
                        {translateGenreCategory(track.genre, language)}
                      </button>
                      <span>·</span>
                    </>
                  )}
                  <span className="shrink-0">{formatTime(track.durationSeconds)}</span>
                </div>
              </div>
            </LongPressDiv>
          );
        })}
      </div>
    </section>
  );
};
