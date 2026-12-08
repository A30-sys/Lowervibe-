import { collection, doc, getDoc, getDocs, limit, query, where } from 'firebase/firestore';
import {
  ArrowLeft,
  Calendar,
  Check,
  Disc3,
  ExternalLink,
  Flag,
  Heart,
  Loader2,
  MapPin,
  MoreHorizontal,
  Music,
  Pause,
  Play,
  Share2,
  Shuffle,
  UserPlus,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useAudio } from '../../context/AudioContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useRouter } from '../../context/RouterContext';
import { useToast } from '../../context/ToastContext';
import { db } from '../../services/firebase';
import { Artist } from '../../types';
import {
  formatNumber,
  formatTime,
  getTrackDurationSeconds,
  getTrackLikeCount,
  isTrackLikedByUser,
} from '../../utils/formatters';
import { translateGenreCategory } from '../../utils/genreCategories';
import { DEFAULT_AVATAR_SVG, DEFAULT_BANNER_SVG } from '../../utils/artworkFallback';
import { triggerHaptic } from '../../utils/haptics';
import { applyArtistSeoMeta, resetDefaultSeoMeta } from '../../utils/seoMeta';
import { extractArtistTags, getTrackSubTags, trackMatchesTag } from '../../utils/tags';
import {
  CollectionDetailModal,
  CollectionDetailTarget,
} from '../common/CollectionDetailModal';
import { LongPressDiv } from '../common/LongPressDiv';
import { VerifiedArtistBadge } from '../common/VerifiedArtistBadge';
import { SafeImage } from '../SafeImage';

export const ArtistPublicPageView: React.FC = () => {
  const { currentRoute, navigate } = useRouter();
  const slug = currentRoute.params.slug;

  const {
    tracks,
    albums,
    artists,
    isCatalogLoaded,
    playTrack,
    playTrackList,
    currentTrack,
    isPlaying,
    togglePlayPause,
    addToQueue,
    setActiveShareArtist,
    setActiveDetailTrack,
    submitContentReportRecord,
  } = useAudio();
  const { currentUser, toggleFollowArtist, toggleLikeTrack } = useAuth();
  const { showToast } = useToast();
  const { language, t } = useLanguage();
  const isNy = language === 'ny';

  const [activeTab, setActiveTab] = useState<'popular' | 'releases' | 'albums' | 'about'>('popular');
  const [expandedAlbumId, setExpandedAlbumId] = useState<string | null>(null);
  const [selectedTag, setSelectedTag] = useState<string>('');
  const [bioExpanded, setBioExpanded] = useState<boolean>(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reportSending, setReportSending] = useState(false);
  const [fetchedArtist, setFetchedArtist] = useState<Artist | null>(null);
  const [isResolvingArtist, setIsResolvingArtist] = useState(false);
  const [albumDetailTarget, setAlbumDetailTarget] = useState<CollectionDetailTarget | null>(null);

  useEffect(() => {
    setSelectedTag('');
    setBioExpanded(false);
  }, [slug]);

  const normalizedSlug = (slug || '').trim().toLowerCase();
  const contextArtist = artists.find(
    (a) =>
      (a.slug && a.slug.toLowerCase() === normalizedSlug) ||
      a.id.toLowerCase() === normalizedSlug ||
      (a.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-') === normalizedSlug
  );
  const artist =
    contextArtist ||
    (fetchedArtist &&
    ((fetchedArtist.slug && fetchedArtist.slug.toLowerCase() === normalizedSlug) ||
      fetchedArtist.id.toLowerCase() === normalizedSlug)
      ? fetchedArtist
      : undefined);

  useEffect(() => {
    let active = true;
    const rawSlug = (slug || '').trim();
    if (!rawSlug || contextArtist) {
      setIsResolvingArtist(false);
      return;
    }

    setIsResolvingArtist(true);
    const resolveArtist = async () => {
      try {
        const directSnap = await getDoc(doc(db, 'artists', rawSlug));
        if (!active) return;
        if (directSnap.exists()) {
          setFetchedArtist({ ...(directSnap.data() as Omit<Artist, 'id'>), id: directSnap.id });
          return;
        }
        const slugQuery = await getDocs(
          query(collection(db, 'artists'), where('slug', '==', rawSlug), limit(1))
        );
        if (!active) return;
        if (!slugQuery.empty) {
          const matched = slugQuery.docs[0];
          setFetchedArtist({ ...(matched.data() as Omit<Artist, 'id'>), id: matched.id });
          return;
        }
        setFetchedArtist(null);
      } catch {
        if (active) setFetchedArtist(null);
      } finally {
        if (active) setIsResolvingArtist(false);
      }
    };

    void resolveArtist();
    return () => {
      active = false;
    };
  }, [slug, contextArtist]);

  const artistTracks = useMemo(() => {
    if (!artist) return [];
    const artistNameLower = (artist.name || '').toLowerCase();
    return tracks
      .filter(
        (t) =>
          !t.isDraft &&
          !t.isDeranked &&
          (t.artistId === artist.id ||
            (t.artistName || '').toLowerCase() === artistNameLower)
      );
  }, [tracks, artist]);

  const artistTags = useMemo(
    () => extractArtistTags(artist, artistTracks),
    [artist, artistTracks]
  );

  const filteredArtistTracks = useMemo(() => {
    if (!selectedTag) return artistTracks;
    return artistTracks.filter((tr) => trackMatchesTag(tr, selectedTag));
  }, [artistTracks, selectedTag]);

  const popularTracks = useMemo(
    () => [...filteredArtistTracks].sort((a, b) => (b.plays || 0) - (a.plays || 0)),
    [filteredArtistTracks]
  );

  const latestReleases = useMemo(
    () =>
      [...filteredArtistTracks].sort(
        (a, b) =>
          new Date(b.releaseDate || b.createdAt || 0).getTime() -
          new Date(a.releaseDate || a.createdAt || 0).getTime()
      ),
    [filteredArtistTracks]
  );

  const artistAlbums = useMemo(() => {
    if (!artist) return [];
    const artistNameLower = (artist.name || '').toLowerCase();
    const trackMap = new Map(artistTracks.map((tr) => [tr.id, tr]));
    return albums
      .filter(
        (al) =>
          !al.isDraft &&
          (al.artistId === artist.id ||
            (al.artistName || '').toLowerCase() === artistNameLower)
      )
      .map((album) => {
        const orderedFromIds = album.trackIds
          .map((id) => trackMap.get(id))
          .filter((tr): tr is typeof artistTracks[number] => Boolean(tr));
        const extraLinked = artistTracks
          .filter((tr) => tr.albumId === album.id && !album.trackIds.includes(tr.id))
          .sort((a, b) => (a.trackNumber || 999) - (b.trackNumber || 999));
        const resolvedTracks = [...orderedFromIds, ...extraLinked];
        return { album, resolvedTracks };
      })
      .filter((entry) => entry.resolvedTracks.length > 0);
  }, [albums, artist, artistTracks]);

  useEffect(() => {
    if (!artist) {
      if (isCatalogLoaded && !isResolvingArtist) {
        resetDefaultSeoMeta();
      }
      return;
    }
    applyArtistSeoMeta(artist, artistTracks.length);
  }, [artist, artistTracks.length, isCatalogLoaded, isResolvingArtist]);

  useEffect(() => {
    return () => {
      resetDefaultSeoMeta();
    };
  }, []);

  if (!artist && (!isCatalogLoaded || isResolvingArtist)) {
    return (
      <div className="py-20 px-4 text-center max-w-md mx-auto space-y-4 animate-fadeIn">
        <div className="w-12 h-12 rounded-2xl bg-[var(--surface)] border border-[var(--border)] flex items-center justify-center mx-auto text-[var(--accent-text)]">
          <Loader2 className="w-6 h-6 animate-spin" />
        </div>
        <p className="text-xs font-semibold text-[var(--text-muted)]">
          {isNy ? 'Ikutsegula mbiri ya woimba...' : 'Loading artist profile...'}
        </p>
      </div>
    );
  }

  if (!artist) {
    return (
      <div className="py-16 px-4 text-center max-w-md mx-auto space-y-5 animate-fadeIn">
        <div className="w-14 h-14 rounded-2xl bg-[var(--surface)] border border-[var(--border)] flex items-center justify-center mx-auto text-[var(--text-muted)]">
          <Music className="w-7 h-7" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-xl font-extrabold text-[var(--text)]">
            {isNy ? 'Woimba sanapezeke' : 'Artist not found'}
          </h1>
          <p className="text-sm text-[var(--text-muted)]">
            {isNy
              ? 'Sitinathe kupeza mbiri ya woimba uyu. Onani oimba ena pa LOWERVIBE.'
              : 'We couldn’t find that artist profile. Explore other creators on LOWERVIBE.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/artists')}
          className="px-6 py-3 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] font-bold text-sm cursor-pointer"
        >
          {isNy ? 'Onani oimba' : 'Browse artists'}
        </button>
      </div>
    );
  }

  const safeName = artist.name || 'Artist';
  const safeAvatar = artist.avatar || DEFAULT_AVATAR_SVG;
  const safeBanner =
    artist.banner && artist.banner !== DEFAULT_BANNER_SVG ? artist.banner : undefined;
  const isVerified = Boolean(artist.verified || artist.isVerified);
  const locationText =
    [artist.city, artist.country].filter(Boolean).join(', ') ||
    artist.location ||
    '';

  const isFollowing = Boolean(currentUser?.followingArtistIds?.includes(artist.id));
  const followersCount = Math.max(0, artist.followersCount || 0);
  const monthlyListeners = Math.max(0, artist.monthlyListeners || 0);

  const isOwner = Boolean(
    currentUser &&
      (artist.ownerId
        ? artist.ownerId === currentUser.id
        : artist.ownerUserId === currentUser.id ||
          artist.claimedByUserId === currentUser.id ||
          (currentUser.artistId === artist.id && !artist.ownerUserId && !artist.claimedByUserId))
  );

  const handlePlayPopular = () => {
    if (popularTracks.length === 0) {
      showToast(isNy ? 'Palibe nyimbo zokwezedwa pakadali pano' : 'No tracks uploaded yet');
      return;
    }
    const first = popularTracks[0];
    if (currentTrack?.id === first.id) {
      togglePlayPause();
    } else {
      playTrack(first);
      popularTracks.slice(1).forEach((t) => addToQueue(t));
    }
  };

  const handleShufflePlay = () => {
    if (popularTracks.length === 0) {
      showToast(isNy ? 'Palibe nyimbo zokwezedwa pakadali pano' : 'No tracks uploaded yet');
      return;
    }
    const shuffled = [...popularTracks].sort(() => Math.random() - 0.5);
    playTrack(shuffled[0]);
    shuffled.slice(1).forEach((t) => addToQueue(t));
    showToast(isNy ? `Ikusakaniza nyimbo za ${safeName}` : `Playing ${safeName} on shuffle`);
  };

  const handleShareProfile = () => {
    setActiveShareArtist(artist);
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportReason.trim()) return;
    setReportSending(true);
    const res = await submitContentReportRecord({
      type: 'artist_report',
      artistId: artist.id,
      artistName: safeName,
      reason: reportReason.trim(),
    });
    setReportSending(false);
    if (res.success) {
      setReportModalOpen(false);
      setReportReason('');
      showToast(isNy ? 'Dandaulo latumizidwa kwa oyang\'anira' : 'Report sent to moderation');
    } else {
      showToast(res.error || (isNy ? 'Sitinathe kutumiza dandaulo' : 'Could not send report'));
    }
  };

  const socials = Object.entries(artist.socials || {}).filter(([, val]) => Boolean(val && val.trim()));

  return (
    <div className="space-y-6 pb-6 animate-fadeIn">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate('/artists')}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text)] transition cursor-pointer min-h-[40px]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t('artists', 'Artists')}</span>
        </button>

        {isOwner && (
          <button
            type="button"
            onClick={() => navigate('/artistcreator')}
            className="px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold transition cursor-pointer min-h-[40px]"
          >
            {isNy ? 'Yendetsani mu Situdiyo' : 'Manage in Artist Creator'}
          </button>
        )}
      </div>

      {/* Artist Header Stage */}
      <section className="rounded-[28px] bg-[var(--surface)] border border-[var(--border)] overflow-hidden shadow-lg">
        {/* Full-bleed Cover Stage */}
        <div className="relative h-40 sm:h-56 lg:h-64 w-full bg-[var(--surface-2)] overflow-hidden group">
          {safeBanner ? (
            <SafeImage
              src={safeBanner}
              alt={`${safeName} cover`}
              containerClassName="w-full h-full"
              className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-[1.02]"
            />
          ) : (
            <div
              aria-hidden="true"
              className="w-full h-full relative"
              style={{
                background:
                  'radial-gradient(ellipse at 20% 30%, rgba(198,255,61,0.16), transparent 55%), radial-gradient(ellipse at 82% 72%, rgba(139,110,255,0.20), transparent 55%), linear-gradient(135deg, #0D0F0D 0%, #151916 55%, #12101B 100%)',
              }}
            />
          )}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[var(--surface)] via-[var(--surface)]/45 to-transparent"
          />
        </div>

        <div className="px-5 sm:px-8 pb-6 sm:pb-8 flex flex-col sm:flex-row items-center sm:items-end gap-5 sm:gap-7 -mt-14 sm:-mt-20 relative z-20">
          <div className="w-28 h-28 sm:w-40 sm:h-40 rounded-2xl overflow-hidden border-4 border-[var(--surface)] ring-1 ring-[var(--border-strong)] bg-[var(--surface-2)] shadow-2xl shrink-0">
            <SafeImage
              src={safeAvatar}
              alt={safeName}
              containerClassName="w-full h-full"
              className="w-full h-full object-cover"
            />
          </div>

          <div className="flex-1 min-w-0 text-center sm:text-left space-y-3 pt-1">
            <div className="space-y-2">
              <div className="flex items-center justify-center sm:justify-start gap-2.5 flex-wrap">
                <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-extrabold font-heading tracking-tight text-[var(--text)] leading-[1.06] break-words">
                  {safeName}
                </h1>
                {isVerified && (
                  <VerifiedArtistBadge
                    variant="chip"
                    size="md"
                    animated
                    className="mt-0.5"
                  />
                )}
              </div>

            <div className="flex items-center justify-center sm:justify-start gap-2 flex-wrap text-xs sm:text-sm text-[var(--text-muted)]">
              {locationText && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      navigate(
                        `/discover?region=${encodeURIComponent(artist.country || locationText)}`
                      )
                    }
                    className="inline-flex items-center gap-1 hover:text-[var(--accent-text)] transition cursor-pointer"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>{locationText}</span>
                  </button>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span className="tabular-nums">
                {formatNumber(monthlyListeners)} {isNy ? 'omvera pamwezi' : 'monthly listeners'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {formatNumber(followersCount)} {isNy ? 'otsatira' : 'followers'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {artistTracks.length} {artistTracks.length === 1 ? t('song_singular', 'release') : isNy ? 'nyimbo' : 'releases'}
              </span>
            </div>

            {/* Interactive Sub-Genre & Mood Tag Filter Strip */}
            {artistTags.length > 0 && (
              <div className="flex items-center justify-center sm:justify-start gap-1.5 flex-wrap pt-1">
                <button
                  type="button"
                  onClick={() => setSelectedTag('')}
                  className={`px-3 py-1 rounded-full text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                    !selectedTag
                      ? 'bg-[var(--accent)] text-[var(--accent-contrast)] font-bold'
                      : 'bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]'
                  }`}
                >
                  {t('all', 'All')} ({artistTracks.length})
                </button>
                {artistTags.map((tagItem) => {
                  const isActive = selectedTag.toLowerCase() === tagItem.key;
                  return (
                    <button
                      key={tagItem.key}
                      type="button"
                      onClick={() => {
                        setSelectedTag(isActive ? '' : tagItem.tag);
                        if (activeTab === 'about') setActiveTab('popular');
                      }}
                      className={`px-3 py-1 rounded-full text-xs font-semibold transition cursor-pointer whitespace-nowrap inline-flex items-center gap-1 ${
                        isActive
                          ? 'bg-[var(--accent)] text-[var(--accent-contrast)] font-bold'
                          : 'bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]'
                      }`}
                    >
                      <span>{tagItem.kind === 'genre' ? translateGenreCategory(tagItem.tag, language) : `#${tagItem.tag}`}</span>
                      {tagItem.count > 0 && (
                        <span className="text-[10px] font-mono opacity-75">{tagItem.count}</span>
                      )}
                    </button>
                  );
                })}
                {selectedTag && (
                  <button
                    type="button"
                    onClick={() => navigate(`/search?tag=${encodeURIComponent(selectedTag)}`)}
                    className="px-3 py-1 rounded-full bg-[var(--violet)]/15 border border-[var(--violet)]/35 text-[var(--violet)] text-xs font-bold hover:brightness-110 transition cursor-pointer whitespace-nowrap"
                  >
                    {isNy ? `Fufuzani ${selectedTag} ponse →` : `Explore "${selectedTag}" on LOWERVIBE →`}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Primary Actions */}
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 pt-1 relative">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap');
                handlePlayPopular();
              }}
              className="px-5 h-11 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] font-bold text-sm flex items-center gap-2 hover:brightness-95 transition cursor-pointer"
            >
              {currentTrack && popularTracks.some((t) => t.id === currentTrack.id) && isPlaying ? (
                <>
                  <Pause className="w-4 h-4 fill-current" />
                  <span>{t('pause', 'Pause')}</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  <span>{t('play', 'Play')}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap');
                handleShufflePlay();
              }}
              className="px-4 h-11 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--border-strong)] text-sm font-semibold text-[var(--text)] flex items-center gap-2 transition cursor-pointer"
            >
              <Shuffle className="w-4 h-4" />
              <span>{t('shuffle', 'Shuffle')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap');
                toggleFollowArtist(artist.id);
                if (currentUser) {
                  showToast(
                    isFollowing
                      ? isNy
                        ? `Mwasiya kutsatira ${safeName}`
                        : `Unfollowed ${safeName}`
                      : isNy
                      ? `Mukutsatira ${safeName}`
                      : `Following ${safeName}`
                  );
                }
              }}
              className={`px-5 h-11 rounded-xl border text-sm font-bold flex items-center gap-2 transition cursor-pointer ${
                isFollowing
                  ? 'bg-[var(--surface-2)] border-[var(--accent)] text-[var(--accent-text)]'
                  : 'bg-[var(--surface-2)] border-[var(--border-strong)] text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]'
              }`}
            >
              {isFollowing ? <Check className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
              <span>{isFollowing ? t('following', 'Following') : t('follow', 'Follow')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap');
                handleShareProfile();
              }}
              aria-label={t('share', 'Share artist')}
              className="w-11 h-11 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--border-strong)] text-[var(--text)] flex items-center justify-center transition cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tap');
                  setMenuOpen((prev) => !prev);
                }}
                aria-label={isNy ? 'Zochita zina' : 'More options'}
                className="w-11 h-11 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--border-strong)] text-[var(--text)] flex items-center justify-center transition cursor-pointer"
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 top-12 z-20 w-44 rounded-xl bg-[var(--surface)] border border-[var(--border-strong)] shadow-xl p-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setReportModalOpen(true);
                    }}
                    className="w-full px-3 py-2 rounded-lg text-left text-xs font-semibold text-[var(--danger)] hover:bg-[var(--surface-2)] flex items-center gap-2 cursor-pointer"
                  >
                    <Flag className="w-3.5 h-3.5" />
                    <span>{isNy ? 'Nenani woimba' : 'Report artist'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
        </div>
      </section>

      {/* Tabs: Popular / Releases / Albums (when present) / About */}
      <div className="flex items-center gap-2 border-b border-[var(--border)] overflow-x-auto scrollbar-none">
        {[
          { id: 'popular' as const, label: isNy ? 'Zotchuka' : 'Popular' },
          { id: 'releases' as const, label: `${isNy ? 'Nyimbo' : 'Releases'} (${filteredArtistTracks.length})` },
          ...(artistAlbums.length > 0
            ? [{ id: 'albums' as const, label: `${t('albums_and_eps', 'Albums & EPs')} (${artistAlbums.length})` }]
            : []),
          { id: 'about' as const, label: t('artist_about', 'About') },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 py-3 text-sm font-bold border-b-2 transition cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === tab.id
                ? 'border-[var(--accent)] text-[var(--text)]'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Popular Tracks + Smart Bio Sidebar Column */}
      {activeTab === 'popular' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-8 space-y-2">
            {popularTracks.length === 0 ? (
              <div className="p-8 rounded-2xl bg-[var(--surface)] border border-[var(--border)] text-center text-sm text-[var(--text-muted)] space-y-2">
                <p>
                  {selectedTag
                    ? isNy
                      ? `Palibe nyimbo zokhala ndi tag ya "${selectedTag}".`
                      : `No tracks tagged "${selectedTag}" for this artist.`
                    : isNy
                    ? 'Palibe nyimbo zotulutsidwa pakadali pano.'
                    : 'No songs released yet.'}
                </p>
                {selectedTag && (
                  <button
                    type="button"
                    onClick={() => setSelectedTag('')}
                    className="text-xs font-bold text-[var(--accent-text)] hover:underline cursor-pointer"
                  >
                    {isNy ? 'Onani nyimbo zonse' : 'Show all tracks'}
                  </button>
                )}
              </div>
            ) : (
              <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] divide-y divide-[var(--border)] overflow-hidden">
                {popularTracks.map((track, idx) => {
                  const isCurrent = currentTrack?.id === track.id;
                  const isLiked = isTrackLikedByUser(track, currentUser);
                  const likes = getTrackLikeCount(track);
                  const dur = getTrackDurationSeconds(track);
                  const subTags = getTrackSubTags(track);

                  return (
                    <LongPressDiv
                      key={track.id}
                      onLongPress={() => setActiveDetailTrack(track)}
                      onClick={() => {
                        triggerHaptic('tap');
                        if (isCurrent) togglePlayPause();
                        else playTrack(track);
                      }}
                      className={`group p-3.5 flex items-center gap-3.5 cursor-pointer transition ${
                        isCurrent ? 'bg-[var(--surface-2)]' : 'hover:bg-[var(--surface-2)]/70'
                      }`}
                    >
                      <span
                        className={`w-6 text-center text-xs font-mono tabular-nums ${
                          isCurrent ? 'text-[var(--accent-text)] font-bold' : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {idx + 1}
                      </span>

                      <div className="relative w-12 h-12 rounded-xl overflow-hidden bg-[var(--surface-2)] border border-[var(--border)] shrink-0">
                        <SafeImage src={track.coverArt} alt={track.title} className="w-full h-full object-cover" />
                        <div
                          className={`absolute inset-0 bg-black/50 flex items-center justify-center transition-opacity ${
                            isCurrent && isPlaying ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                          }`}
                        >
                          <div className="w-7 h-7 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] flex items-center justify-center">
                            {isCurrent && isPlaying ? (
                              <Pause className="w-3.5 h-3.5 fill-current" />
                            ) : (
                              <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex-1 min-w-0 space-y-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(`/tracks/${encodeURIComponent(track.id)}`);
                          }}
                          className="text-sm font-bold text-[var(--text)] hover:text-[var(--accent-text)] truncate block max-w-full text-left cursor-pointer"
                        >
                          {track.title}
                        </button>
                        <div className="text-xs text-[var(--text-muted)] flex items-center gap-1.5 flex-wrap">
                          {track.genre && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedTag((prev) =>
                                  prev.toLowerCase() === track.genre.toLowerCase() ? '' : track.genre
                                );
                              }}
                              className="hover:text-[var(--accent-text)] font-medium cursor-pointer"
                            >
                              {translateGenreCategory(track.genre || 'Music', language)}
                            </button>
                          )}
                          {subTags.slice(0, 2).map((sub) => (
                            <button
                              key={sub}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedTag((prev) =>
                                  prev.toLowerCase() === sub.toLowerCase() ? '' : sub
                                );
                              }}
                              className="text-[11px] font-medium text-[var(--text-dim)] hover:text-[var(--accent-text)] cursor-pointer"
                            >
                              #{sub}
                            </button>
                          ))}
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {t('plays_count', `${formatNumber(track.plays || 0)} plays`, {
                              count: formatNumber(track.plays || 0),
                            })}
                          </span>
                        </div>
                      </div>

                      <span className="hidden sm:inline text-xs font-mono text-[var(--text-muted)] tabular-nums">
                        {formatTime(dur)}
                      </span>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          triggerHaptic('tap');
                          toggleLikeTrack(track.id);
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-mono flex items-center gap-1 cursor-pointer min-h-[36px] ${
                          isLiked ? 'text-rose-500' : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                        }`}
                      >
                        <Heart className={`w-4 h-4 ${isLiked ? 'fill-rose-500' : ''}`} />
                        <span className="tabular-nums">{likes}</span>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveDetailTrack(track);
                        }}
                        className="text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text)] px-2 py-1.5 rounded-lg cursor-pointer min-h-[36px]"
                      >
                        {isNy ? 'Zambiri' : 'Details'}
                      </button>
                    </LongPressDiv>
                  );
                })}
              </div>
            )}
          </div>

          {/* Smart Bio & Artist Identity Column */}
          <aside className="lg:col-span-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold font-heading tracking-tight text-[var(--text)]">
                {isNy ? 'Mbiri ya Woimba' : 'Artist Bio'}
              </h2>
              {isVerified && <VerifiedArtistBadge variant="chip" size="xs" animated />}
            </div>

            <div className="space-y-2.5">
              <p
                className={`text-[14.5px] text-[var(--text-dim)] leading-[1.65] whitespace-pre-line ${
                  !bioExpanded && (artist.bio?.length || 0) > 220 ? 'line-clamp-5' : ''
                }`}
              >
                {artist.bio?.trim()
                  ? artist.bio
                  : isNy
                  ? 'Woimbayu sanaike mbiri yake pakadali pano.'
                  : `${safeName} shares original releases and sessions directly with listeners on LOWERVIBE.`}
              </p>
              {(artist.bio?.length || 0) > 220 && (
                <button
                  type="button"
                  onClick={() => setBioExpanded((prev) => !prev)}
                  className="text-xs font-bold text-[var(--accent-text)] hover:underline cursor-pointer"
                >
                  {bioExpanded
                    ? isNy
                      ? 'Bisani zina'
                      : 'Show less'
                    : isNy
                    ? 'Werengani zonse'
                    : 'Read full bio'}
                </button>
              )}
            </div>

            <div className="divide-y divide-[var(--border)] border-t border-[var(--border)] text-xs">
              {locationText && (
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <span className="text-[var(--text-muted)]">{isNy ? 'Malo' : 'Based in'}</span>
                  <span className="font-semibold text-[var(--text)] text-right truncate">
                    {locationText}
                  </span>
                </div>
              )}
              <div className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-[var(--text-muted)]">{isNy ? 'Omvera pamwezi' : 'Monthly listeners'}</span>
                <span className="font-mono font-bold tabular-nums text-[var(--text)]">
                  {formatNumber(monthlyListeners)}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-[var(--text-muted)]">{isNy ? 'Otsatira' : 'Followers'}</span>
                <span className="font-mono font-bold tabular-nums text-[var(--text)]">
                  {formatNumber(followersCount)}
                </span>
              </div>
              {artist.joinedDate && (
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <span className="text-[var(--text-muted)]">{isNy ? 'Analowa' : 'Joined'}</span>
                  <span className="font-mono tabular-nums text-[var(--text)]">
                    {new Date(artist.joinedDate).toLocaleDateString(isNy ? 'en-MW' : 'en-GB', {
                      year: 'numeric',
                      month: 'short',
                    })}
                  </span>
                </div>
              )}
            </div>

            {socials.length > 0 && (
              <div className="pt-2 border-t border-[var(--border)] space-y-2.5">
                <p className="text-xs font-bold text-[var(--text-muted)]">
                  {isNy ? 'Maulalo a Woimba' : 'Links'}
                </p>
                <div className="flex flex-wrap gap-2">
                  {socials.map(([label, href]) => (
                    <a
                      key={label}
                      href={href}
                      target="_blank"
                      rel="noreferrer"
                      role="button"
                      className="px-3 py-1.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--accent)] text-xs font-semibold text-[var(--text)] inline-flex items-center gap-1.5 capitalize"
                    >
                      <span>{label}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </section>
      )}

      {/* Tab 2: Releases */}
      {activeTab === 'releases' && (
        <section className="space-y-6">
          {artistAlbums.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-extrabold text-[var(--text)] flex items-center gap-2">
                  <Disc3 className="w-4 h-4 text-[var(--accent-text)]" />
                  <span>{t('albums_and_eps', 'Albums & EPs')}</span>
                </h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {artistAlbums.map(({ album, resolvedTracks }) => {
                  const isAlbumPlaying =
                    Boolean(currentTrack) &&
                    resolvedTracks.some((tr) => tr.id === currentTrack?.id) &&
                    isPlaying;
                  const isExpanded = expandedAlbumId === album.id;
                  const typeLabel =
                    album.albumType === 'ep'
                      ? 'EP'
                      : album.albumType === 'mixtape'
                      ? 'Mixtape'
                      : 'Album';
                  const albumTarget: CollectionDetailTarget = {
                    id: `alb-${album.id}`,
                    kind: 'album',
                    title: album.title,
                    tracks: resolvedTracks,
                    fallbackCover: album.coverArt || resolvedTracks[0]?.coverArt,
                    album,
                  };
                  return (
                    <LongPressDiv
                      key={album.id}
                      onLongPress={() => setAlbumDetailTarget(albumTarget)}
                      className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-4 space-y-3 cursor-pointer"
                    >
                      <div className="flex items-center gap-4">
                        <div className="w-20 h-20 rounded-xl overflow-hidden bg-[var(--surface-2)] border border-[var(--border)] shrink-0">
                          <SafeImage src={album.coverArt || resolvedTracks[0]?.coverArt} alt={album.title} className="w-full h-full object-cover" />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <h3 className="text-base font-extrabold text-[var(--text)] truncate">{album.title}</h3>
                          <p className="text-xs text-[var(--text-muted)]">
                            {typeLabel}
                            {album.releaseDate ? ` · ${album.releaseDate.slice(0, 4)}` : ''}
                            {' · '}
                            <span className="tabular-nums">
                              {resolvedTracks.length} {resolvedTracks.length === 1 ? t('song_singular', 'song') : t('song_plural', 'songs')}
                            </span>
                          </p>
                          <div className="flex items-center gap-2 pt-1 flex-wrap">
                            <button
                              type="button"
                              onClick={() => {
                                if (isAlbumPlaying) {
                                  togglePlayPause();
                                } else {
                                  playTrackList(resolvedTracks, 0);
                                }
                              }}
                              className="px-3.5 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer min-h-[36px]"
                            >
                              {isAlbumPlaying ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                              <span>{t('album_play', 'Play album')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setExpandedAlbumId(isExpanded ? null : album.id)}
                              className="px-3 py-2 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs font-semibold text-[var(--text)] cursor-pointer min-h-[36px]"
                            >
                              {isExpanded
                                ? isNy
                                  ? 'Bisani nyimbo'
                                  : 'Hide tracklist'
                                : isNy
                                ? 'Onani nyimbo'
                                : 'Tracklist'}
                            </button>
                            <a
                              href={`/albums/${encodeURIComponent(album.id)}`}
                              onClick={(e) => {
                                e.preventDefault();
                                navigate(`/albums/${album.id}`);
                              }}
                              className="px-3 py-2 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--accent)] text-xs font-semibold text-[var(--text)] inline-flex items-center gap-1 min-h-[36px]"
                            >
                              <span>{isNy ? 'Tsamba la Alubamu' : 'Album Page'}</span>
                            </a>
                          </div>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="pt-2 border-t border-[var(--border)] divide-y divide-[var(--border)]">
                          {resolvedTracks.map((tr, idx) => (
                            <button
                              key={tr.id}
                              type="button"
                              onClick={() => playTrackList(resolvedTracks, idx)}
                              className={`w-full py-2 px-2 flex items-center justify-between gap-3 text-left text-xs hover:bg-[var(--surface-2)] rounded-lg transition cursor-pointer ${
                                currentTrack?.id === tr.id ? 'text-[var(--accent-text)] font-bold' : 'text-[var(--text)]'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className="w-5 font-mono text-[var(--text-muted)] tabular-nums">
                                  {String(idx + 1).padStart(2, '0')}
                                </span>
                                <span className="truncate">{tr.title}</span>
                              </div>
                              <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
                                {formatTime(getTrackDurationSeconds(tr))}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </LongPressDiv>
                  );
                })}
              </div>
            </div>
          )}

          {latestReleases.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[var(--surface)] border border-[var(--border)] text-center text-sm text-[var(--text-muted)]">
              {selectedTag
                ? isNy
                  ? `Palibe nyimbo zokhala ndi tag ya "${selectedTag}".`
                  : `No releases tagged "${selectedTag}".`
                : isNy
                ? 'Palibe nyimbo zotulutsidwa pakadali pano.'
                : 'No releases yet.'}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {latestReleases.map((track) => {
                const isCurrentPlaying = currentTrack?.id === track.id && isPlaying;
                const subTags = getTrackSubTags(track);
                return (
                  <LongPressDiv
                    key={track.id}
                    onLongPress={() => setActiveDetailTrack(track)}
                    onClick={() => (currentTrack?.id === track.id ? togglePlayPause() : playTrack(track))}
                    className="lv-card-interactive p-3 rounded-2xl bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--border-strong)] transition cursor-pointer space-y-2.5 group"
                  >
                    <div className="relative aspect-square rounded-xl overflow-hidden bg-[var(--surface-2)] border border-[var(--border)]">
                      <SafeImage src={track.coverArt} alt={track.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                      <div className="absolute bottom-2 right-2 w-10 h-10 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] flex items-center justify-center shadow-lg">
                        {isCurrentPlaying ? (
                          <Pause className="w-4 h-4 fill-current" />
                        ) : (
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        )}
                      </div>
                    </div>
                    <div className="space-y-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate(`/tracks/${encodeURIComponent(track.id)}`);
                        }}
                        className="text-sm font-bold text-[var(--text)] hover:text-[var(--accent-text)] truncate block max-w-full text-left cursor-pointer"
                      >
                        {track.title}
                      </button>
                      <div className="text-xs text-[var(--text-muted)] flex items-center gap-1.5 flex-wrap">
                        <span>{track.releaseDate ? track.releaseDate.slice(0, 4) : isNy ? 'Nyimbo' : 'Single'}</span>
                        <span aria-hidden="true">·</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedTag((prev) =>
                              prev.toLowerCase() === track.genre.toLowerCase() ? '' : track.genre
                            );
                          }}
                          className="hover:text-[var(--accent-text)] cursor-pointer truncate"
                        >
                          {translateGenreCategory(track.genre, language)}
                        </button>
                      </div>
                      {subTags.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {subTags.slice(0, 2).map((sub) => (
                            <button
                              key={sub}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                navigate(`/search?tag=${encodeURIComponent(sub)}`);
                              }}
                              className="px-2 py-0.5 rounded-full bg-[var(--surface-2)] border border-[var(--border)] text-[10px] text-[var(--text-dim)] hover:border-[var(--accent)] hover:text-[var(--accent-text)] cursor-pointer"
                            >
                              #{sub}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </LongPressDiv>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Tab 2B: Albums & EPs */}
      {activeTab === 'albums' && (
        <section className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {artistAlbums.map(({ album, resolvedTracks }) => {
              const isAlbumPlaying =
                Boolean(currentTrack) &&
                resolvedTracks.some((tr) => tr.id === currentTrack?.id) &&
                isPlaying;
              const typeLabel =
                album.albumType === 'ep'
                  ? 'EP'
                  : album.albumType === 'mixtape'
                  ? 'Mixtape'
                  : 'Album';
              const albumTarget: CollectionDetailTarget = {
                id: `alb-${album.id}`,
                kind: 'album',
                title: album.title,
                tracks: resolvedTracks,
                fallbackCover: album.coverArt || resolvedTracks[0]?.coverArt,
                album,
              };
              return (
                <LongPressDiv
                  key={album.id}
                  onLongPress={() => setAlbumDetailTarget(albumTarget)}
                  className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 space-y-4 cursor-pointer"
                >
                  <div className="flex items-start gap-4">
                    <div className="w-24 h-24 rounded-xl overflow-hidden bg-[var(--surface-2)] border border-[var(--border)] shrink-0">
                      <SafeImage src={album.coverArt || resolvedTracks[0]?.coverArt} alt={album.title} className="w-full h-full object-cover" />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-text)]">
                        {typeLabel}
                        {album.releaseDate ? ` · ${album.releaseDate.slice(0, 4)}` : ''}
                      </div>
                      <h3 className="text-lg font-extrabold text-[var(--text)] truncate">{album.title}</h3>
                      <p className="text-xs text-[var(--text-muted)]">
                        {translateGenreCategory(album.genre || 'Music', language)} ·{' '}
                        <span className="tabular-nums">
                          {resolvedTracks.length} {resolvedTracks.length === 1 ? t('song_singular', 'song') : t('song_plural', 'songs')}
                        </span>
                      </p>
                      <button
                        type="button"
                        onClick={() => (isAlbumPlaying ? togglePlayPause() : playTrackList(resolvedTracks, 0))}
                        className="mt-1 px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer min-h-[38px]"
                      >
                        {isAlbumPlaying ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                        <span>{t('album_play', 'Play album')}</span>
                      </button>
                    </div>
                  </div>
                  {album.description && (
                    <p className="text-xs text-[var(--text-muted)] leading-relaxed">{album.description}</p>
                  )}
                  <div className="pt-2 border-t border-[var(--border)] divide-y divide-[var(--border)]">
                    {resolvedTracks.map((tr, idx) => (
                      <button
                        key={tr.id}
                        type="button"
                        onClick={() => playTrackList(resolvedTracks, idx)}
                        className={`w-full py-2 px-2 flex items-center justify-between gap-3 text-left text-xs hover:bg-[var(--surface-2)] rounded-lg transition cursor-pointer ${
                          currentTrack?.id === tr.id ? 'text-[var(--accent-text)] font-bold' : 'text-[var(--text)]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-5 font-mono text-[var(--text-muted)] tabular-nums">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span className="truncate">{tr.title}</span>
                        </div>
                        <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
                          {formatTime(getTrackDurationSeconds(tr))}
                        </span>
                      </button>
                    ))}
                  </div>
                </LongPressDiv>
              );
            })}
          </div>
        </section>
      )}

      {/* Tab 3: Smart Editorial Bio & Profile Column */}
      {activeTab === 'about' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7 rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-6 sm:p-7 space-y-5">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h2 className="text-lg font-extrabold font-heading text-[var(--text)] tracking-tight">
                  {isNy ? 'Mbiri ya Woimba' : 'Artist Bio'}
                </h2>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  {isNy ? `Moyo ndi nyimbo za ${safeName}` : `Story & creative background of ${safeName}`}
                </p>
              </div>
              {isVerified && <VerifiedArtistBadge variant="chip" size="sm" animated />}
            </div>

            <div className="pt-4 border-t border-[var(--border)]">
              <p className="text-[15px] sm:text-base text-[var(--text)] leading-[1.72] max-w-[65ch] whitespace-pre-line">
                {artist.bio?.trim()
                  ? artist.bio
                  : isNy
                  ? 'Woimbayu sanaike mbiri yake pakadali pano.'
                  : 'This artist has not added a bio yet.'}
              </p>
            </div>

            {artistTags.length > 0 && (
              <div className="pt-4 border-t border-[var(--border)] flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--text-muted)]">
                <span className="font-semibold text-[var(--text)]">
                  {isNy ? 'Mitundu ya nyimbo:' : 'Sound & Genres:'}
                </span>
                {artistTags.map((tagItem, i) => (
                  <React.Fragment key={tagItem.key}>
                    {i > 0 && <span aria-hidden="true">·</span>}
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedTag(tagItem.tag);
                        setActiveTab('popular');
                      }}
                      className="hover:text-[var(--accent-text)] font-medium cursor-pointer"
                    >
                      {tagItem.kind === 'genre'
                        ? translateGenreCategory(tagItem.tag, language)
                        : `#${tagItem.tag}`}
                    </button>
                  </React.Fragment>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-6 space-y-5">
            <h3 className="text-sm font-extrabold font-heading text-[var(--text)]">
              {isNy ? 'Zambiri za Woimba' : 'Profile Overview'}
            </h3>

            <div className="divide-y divide-[var(--border)] text-xs sm:text-[13px]">
              {locationText && (
                <div className="py-3 flex items-center justify-between gap-3">
                  <span className="text-[var(--text-muted)] inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5" />
                    <span>{isNy ? 'Malo' : 'Origin'}</span>
                  </span>
                  <span className="font-semibold text-[var(--text)] text-right">{locationText}</span>
                </div>
              )}
              <div className="py-3 flex items-center justify-between gap-3">
                <span className="text-[var(--text-muted)]">{isNy ? 'Omvera pamwezi' : 'Monthly listeners'}</span>
                <span className="font-mono font-bold tabular-nums text-[var(--text)]">
                  {formatNumber(monthlyListeners)}
                </span>
              </div>
              <div className="py-3 flex items-center justify-between gap-3">
                <span className="text-[var(--text-muted)]">{isNy ? 'Otsatira' : 'Followers'}</span>
                <span className="font-mono font-bold tabular-nums text-[var(--text)]">
                  {formatNumber(followersCount)}
                </span>
              </div>
              <div className="py-3 flex items-center justify-between gap-3">
                <span className="text-[var(--text-muted)]">{isNy ? 'Nyimbo zonse' : 'Releases'}</span>
                <span className="font-mono font-bold tabular-nums text-[var(--text)]">
                  {artistTracks.length}
                </span>
              </div>
              {artist.joinedDate && (
                <div className="py-3 flex items-center justify-between gap-3">
                  <span className="text-[var(--text-muted)] inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>{isNy ? 'Analowa' : 'Member since'}</span>
                  </span>
                  <span className="font-mono tabular-nums text-[var(--text)]">
                    {new Date(artist.joinedDate).toLocaleDateString(isNy ? 'en-MW' : 'en-GB', {
                      year: 'numeric',
                      month: 'short',
                      day: 'numeric',
                    })}
                  </span>
                </div>
              )}
            </div>

            {socials.length > 0 && (
              <div className="space-y-2.5 pt-2 border-t border-[var(--border)]">
                <h4 className="text-xs font-bold text-[var(--text-muted)]">
                  {isNy ? 'Maulalo' : 'Connect'}
                </h4>
                <div className="flex flex-wrap gap-2">
                  {socials.map(([label, href]) => (
                    <a
                      key={label}
                      href={href}
                      target="_blank"
                      rel="noreferrer"
                      role="button"
                      className="px-3.5 py-2 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] hover:border-[var(--accent)] text-xs font-semibold text-[var(--text)] inline-flex items-center gap-1.5 capitalize"
                    >
                      <span>{label}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Report Modal */}
      {reportModalOpen && (
        <div
          className="fixed inset-0 z-70 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
          onClick={() => setReportModalOpen(false)}
        >
          <form
            onSubmit={handleReportSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-[var(--surface)] border border-[var(--border-strong)] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[var(--text)]">
                {isNy ? `Nenani ${safeName}` : `Report ${safeName}`}
              </h3>
              <button
                type="button"
                onClick={() => setReportModalOpen(false)}
                className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              rows={4}
              required
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder={
                isNy
                  ? 'Tiuzeni chomwe chalakwika (kutengera dzina, kuba nyimbo, kapena zosayenera)'
                  : 'Tell us what is wrong (impersonation, copyright, spam, or abuse)'
              }
              className="w-full p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-[var(--border)] text-xs font-semibold text-[var(--text)] cursor-pointer"
              >
                {t('cancel', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={reportSending}
                className="px-4 py-2 rounded-xl bg-[var(--danger)] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {reportSending
                  ? isNy
                    ? 'Ikutumiza...'
                    : 'Sending...'
                  : isNy
                  ? 'Tumizani dandaulo'
                  : 'Submit report'}
              </button>
            </div>
          </form>
        </div>
      )}
      <CollectionDetailModal
        target={albumDetailTarget}
        onClose={() => setAlbumDetailTarget(null)}
        onSelectArtist={(targetArtistId) =>
          navigate(`/artists/${encodeURIComponent(targetArtistId)}`)
        }
        onOpenTrackDetails={(tr) => setActiveDetailTrack(tr)}
      />
    </div>
  );
};
