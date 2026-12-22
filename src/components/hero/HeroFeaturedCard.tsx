import { Heart, Loader2, Pause, Play, Share2 } from 'lucide-react';
import React, { useEffect, useMemo } from 'react';
import { useAudio } from '../../context/AudioContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useRouter } from '../../context/RouterContext';
import { useToast } from '../../context/ToastContext';
import { DEFAULT_ARTWORK_SVG } from '../../utils/artworkFallback';
import { formatTime, getTrackLikeCount, isLocalOfflineTrack, isTrackLikedByUser } from '../../utils/formatters';
import { translateGenreCategory } from '../../utils/genreCategories';
import { pickFeaturedTrackForVisit, recordFeaturedTrackId } from '../../utils/mixEngine';
import { getTrackSubTags } from '../../utils/tags';
import {
  LearnMoreLink,
  PopNumber,
  StateSwapText,
  TiltCard,
  triggerConfettiBurst,
} from '../common/HighCraftMotion';
import { LazySlideImage } from '../common/LazySlideImage';

interface HeroFeaturedCardProps {
  onOpenArtist: (artistId: string) => void;
  onOpenTrackDetails: (track?: import('../../types').Track) => void;
  onSelectCategory?: (category: string) => void;
}

export const HeroFeaturedCard: React.FC<HeroFeaturedCardProps> = ({
  onOpenArtist,
  onOpenTrackDetails,
  onSelectCategory,
}) => {
  const {
    tracks,
    artists,
    currentTrack,
    isPlaying,
    isBuffering,
    playTrack,
    togglePlayPause,
    setActiveShareTrack,
    selectedCountry,
    visitSeed,
  } = useAudio();
  const { currentUser, toggleLikeTrack } = useAuth();
  const { language, t } = useLanguage();
  const { navigate } = useRouter();
  const { showToast } = useToast();

  const { featuredTrack, spotlightLabel } = useMemo(() => {
    const activeLocation =
      selectedCountry && selectedCountry !== 'Global'
        ? selectedCountry
        : currentUser?.country || '';

    const { track, matchedLocation } = pickFeaturedTrackForVisit(tracks, visitSeed, {
      locationFilter: activeLocation,
      artists,
      preferAudioReady: true,
    });

    if (!track) {
      return { featuredTrack: null, spotlightLabel: t('featured_pick', 'Featured Pick') };
    }

    const locationTag =
      matchedLocation && activeLocation && activeLocation !== 'Global'
        ? ` · ${activeLocation}`
        : '';

    return {
      featuredTrack: track,
      spotlightLabel: `${t('featured_pick', 'Featured Pick')}${locationTag}`,
    };
  }, [tracks, artists, visitSeed, selectedCountry, currentUser?.country, t]);

  useEffect(() => {
    if (featuredTrack?.id) {
      recordFeaturedTrackId(featuredTrack.id);
    }
  }, [featuredTrack?.id, visitSeed]);

  if (!featuredTrack) return null;

  const isCurrent = currentTrack?.id === featuredTrack.id;
  const isCurrentLoading = isCurrent && isBuffering;
  const isCurrentPlaying = isCurrent && isPlaying;
  const isLiked = isTrackLikedByUser(featuredTrack, currentUser);
  const likeCount = getTrackLikeCount(featuredTrack);

  const handlePlayHero = () => {
    if (isCurrent) {
      togglePlayPause();
    } else {
      playTrack(featuredTrack);
    }
  };

  const [likeBurstKey, setLikeBurstKey] = React.useState(0);

  const handleLike = (e: React.MouseEvent<HTMLButtonElement>) => {
    const willLike = !isLiked;
    toggleLikeTrack(featuredTrack.id);
    if (willLike) {
      setLikeBurstKey((k) => k + 1);
      triggerConfettiBurst(e.currentTarget, 14);
    }
    showToast(
      isLiked
        ? t('removed_from_liked', 'Removed from Liked songs')
        : t('added_to_liked', 'Added to Liked songs')
    );
  };

  return (
    <section
      key={featuredTrack.id}
      className="relative rounded-[28px] overflow-hidden border border-[var(--lv-border)] bg-[var(--lv-surface)] shadow-xl transition-all duration-300 lv-fade-slide-up"
    >
      <div className="p-5 sm:p-8 flex flex-col md:flex-row items-center gap-6 md:gap-8">
        {/* Hero Cover Art (clean artwork only — no overlaid badges or logos) */}
        <TiltCard
          maxTilt={6}
          onClick={handlePlayHero}
          className="lv-card-interactive lv-organic-shimmer w-full sm:w-64 md:w-72 aspect-square rounded-[22px] overflow-hidden shrink-0 border border-[var(--lv-border)] bg-[var(--lv-elevated)] shadow-lg cursor-pointer group"
        >
          <LazySlideImage
            src={featuredTrack.coverArt || DEFAULT_ARTWORK_SVG}
            alt={featuredTrack.title}
            containerClassName="w-full h-full"
            className="group-hover:scale-[1.04] transition-transform duration-300"
            watermark
            watermarkCompact={false}
          />
        </TiltCard>

        {/* Metadata & Primary CTA */}
        <div className="flex-1 min-w-0 space-y-4 text-center md:text-left w-full">
          <div className="flex items-center justify-center md:justify-start gap-2.5 flex-wrap">
            <LearnMoreLink
              onClick={() => navigate('/charts')}
              className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--lv-violet)]"
            >
              <span className="lv-shimmer-text">{spotlightLabel}</span>
            </LearnMoreLink>
          </div>

          <div className="space-y-1.5">
            <h1 className="lv-text-reveal text-2xl sm:text-4xl font-extrabold font-heading tracking-tight text-[var(--lv-text)] leading-tight line-clamp-2">
              <button
                type="button"
                onClick={() => onOpenTrackDetails(featuredTrack)}
                className="text-left hover:text-[var(--lv-accent-text)] transition cursor-pointer"
              >
                {featuredTrack.title}
              </button>
            </h1>
            <p className="text-sm sm:text-base text-[var(--lv-muted)] truncate">
              {isLocalOfflineTrack(featuredTrack) ? (
                <span className="font-semibold text-[var(--lv-text)]">
                  {featuredTrack.artistName}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenArtist(featuredTrack.artistId)}
                  className="font-semibold text-[var(--lv-text)] hover:underline cursor-pointer"
                >
                  {featuredTrack.artistName}
                </button>
              )}
              {featuredTrack.genre && (
                <>
                  <span> · </span>
                  <button
                    type="button"
                    onClick={() => onSelectCategory?.(featuredTrack.genre)}
                    className="hover:text-[var(--lv-text)] hover:underline cursor-pointer"
                  >
                    {translateGenreCategory(featuredTrack.genre, language)}
                  </button>
                </>
              )}
              {featuredTrack.region && (
                <>
                  <span> · </span>
                  <button
                    type="button"
                    onClick={() =>
                      navigate(`/discover?region=${encodeURIComponent(featuredTrack.region!)}`)
                    }
                    className="hover:text-[var(--lv-text)] hover:underline cursor-pointer"
                  >
                    {featuredTrack.region}
                  </button>
                </>
              )}
            </p>
            {getTrackSubTags(featuredTrack).length > 0 && (
              <div className="flex flex-wrap items-center justify-center md:justify-start gap-x-3 gap-y-1 pt-1">
                {getTrackSubTags(featuredTrack)
                  .slice(0, 3)
                  .map((tagLabel) => (
                    <button
                      key={tagLabel}
                      type="button"
                      onClick={() =>
                        navigate(`/search?tag=${encodeURIComponent(tagLabel)}`)
                      }
                      className="text-xs font-semibold text-[var(--lv-accent-text)] hover:underline transition cursor-pointer"
                    >
                      #{tagLabel}
                    </button>
                  ))}
              </div>
            )}
          </div>

          {/* Monospace Track Metadata */}
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-3 text-xs font-mono text-[var(--lv-muted)]">
            <span>
              {t('plays_count', '{count} plays', {
                count: (featuredTrack.plays || 0).toLocaleString(),
              })}
            </span>
            <span>·</span>
            <span>{formatTime(featuredTrack.durationSeconds)}</span>
            {featuredTrack.bpm > 0 && (
              <>
                <span>·</span>
                <span>{featuredTrack.bpm} BPM</span>
              </>
            )}
          </div>

          {/* Primary Action Row */}
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-2.5 pt-1">
            <button
              type="button"
              onClick={handlePlayHero}
              className="px-6 py-3 rounded-2xl bg-[var(--lv-accent)] text-[#0A0B0A] font-bold text-sm hover:brightness-95 active:scale-95 transition flex items-center gap-2 cursor-pointer min-h-[48px] shadow-md"
            >
              {isCurrentLoading ? (
                <>
                  <span key="loading" className="lv-icon-swap">
                    <Loader2 className="w-4 h-4 animate-lv-spin text-[#0A0B0A]" />
                  </span>
                  <StateSwapText text={language === 'ny' ? 'Ikutsegula...' : 'Loading...'} />
                </>
              ) : isCurrentPlaying ? (
                <>
                  <span key="pause" className="lv-icon-swap">
                    <Pause className="w-4 h-4 fill-[#0A0B0A]" />
                  </span>
                  <StateSwapText text={t('pause', 'Pause')} />
                </>
              ) : (
                <>
                  <span key="play" className="lv-icon-swap">
                    <Play className="w-4 h-4 fill-[#0A0B0A]" />
                  </span>
                  <StateSwapText text={t('play_now', 'Play now')} />
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleLike}
              className={`lv-like-btn px-4 rounded-2xl border transition active:scale-95 min-h-[48px] flex items-center justify-center gap-2 cursor-pointer text-xs font-mono font-bold ${
                isLiked
                  ? 'bg-rose-500/15 border-rose-500/35 text-rose-500'
                  : 'bg-[var(--lv-elevated)] border-[var(--lv-border)] text-[var(--lv-muted)] hover:text-[var(--lv-text)]'
              }`}
              aria-label={isLiked ? t('unlike', 'Unlike') : t('like', 'Like')}
            >
              {likeBurstKey > 0 && isLiked && (
                <span key={likeBurstKey} aria-hidden="true" className="lv-like-ring" />
              )}
              <Heart
                key={`${likeBurstKey}-${isLiked ? '1' : '0'}`}
                className={`w-4 h-4 ${isLiked ? 'fill-rose-500 lv-like-pop' : ''}`}
              />
              <PopNumber value={likeCount} />
            </button>

            <button
              type="button"
              onClick={() => setActiveShareTrack(featuredTrack)}
              className="p-3 rounded-2xl bg-[var(--lv-elevated)] hover:opacity-90 border border-[var(--lv-border)] text-[var(--lv-muted)] hover:text-[var(--lv-text)] transition active:scale-95 min-h-[48px] min-w-[48px] flex items-center justify-center cursor-pointer"
              title={t('share', 'Share')}
              aria-label={t('share', 'Share')}
            >
              <Share2 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => onOpenTrackDetails(featuredTrack)}
              className="px-4 rounded-2xl bg-[var(--lv-elevated)] hover:opacity-90 border border-[var(--lv-border)] text-[var(--lv-text)] text-xs font-semibold transition active:scale-95 min-h-[48px] cursor-pointer"
            >
              {t('track_details', 'Details')}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
