import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignLeft,
  ChevronLeft,
  HardDrive,
  Heart,
  ListMusic,
  LockOpen,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-react';
import { useAudio, usePlaybackTime } from '../../context/AudioContext';
import { useAuth } from '../../context/AuthContext';
import { useOfflineQueue } from '../../context/OfflineQueueContext';
import { DEFAULT_ARTWORK_SVG } from '../../utils/artworkFallback';
import { ExtractedPalette, extractDominantColor } from '../../utils/colorExtract';
import { formatTime, isTrackLikedByUser } from '../../utils/formatters';
import { parseLrc } from '../../utils/lrcParser';
import { Playlist, Track } from '../../types';
import { useBatterySaver } from '../../utils/batterySaver';
import {
  getNativePermissionStatus,
  isRunningInsideNativeAndroidApk,
  requestNativeLockScreenPermissions,
} from '../../services/nativeAndroidBridge';
import { SafeImage } from '../SafeImage';
import { SyncedLyricsStage } from './SyncedLyricsStage';

interface LockScreenPlayerOverlayProps {
  isOpen: boolean;
  onClose: () => void;
}

export const LockScreenPlayerOverlay: React.FC<LockScreenPlayerOverlayProps> = ({
  isOpen,
  onClose,
}) => {
  const {
    tracks,
    playlists,
    queue,
    offlineTrackIds,
    offlineDeviceTracks,
    currentTrack,
    activeTrackLyrics,
    isLyricsLoading,
    reloadActiveTrackLyrics,
    isPlaying,
    repeatMode,
    isShuffling,
    togglePlayPause,
    playNextTrack,
    playPrevTrack,
    seekTo,
    cycleRepeatMode,
    toggleShuffle,
    playTrack,
    playTrackList,
  } = useAudio();
  const { currentTime, duration } = usePlaybackTime();
  const { currentUser, toggleLikeTrack } = useAuth();
  const { isOnline } = useOfflineQueue();
  const { active: batterySaverActive } = useBatterySaver();
  const isNativeApk = isRunningInsideNativeAndroidApk();
  const [lockScreenReady, setLockScreenReady] = useState<boolean>(true);

  useEffect(() => {
    if (!isOpen || !isNativeApk) return;
    const status = getNativePermissionStatus();
    if (status) {
      setLockScreenReady(Boolean(status.lockScreenReady));
    }
  }, [isOpen, isNativeApk]);

  const [now, setNow] = useState<Date>(() => new Date());
  const [palette, setPalette] = useState<ExtractedPalette>({
    primary: 'rgba(124, 92, 255, 0.36)',
    secondary: 'rgba(198, 255, 61, 0.14)',
  });
  const [isPlaylistOpen, setIsPlaylistOpen] = useState(false);
  const [explorerTab, setExplorerTab] = useState<'queue' | 'playlists' | 'offline'>('queue');
  const [selectedPlaylist, setSelectedPlaylist] = useState<Playlist | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setInterval(() => setNow(new Date()), 15_000);
    setNow(new Date());
    return () => window.clearInterval(timer);
  }, [isOpen]);

  useEffect(() => {
    let active = true;
    if (!currentTrack?.coverArt) {
      setPalette({
        primary: 'rgba(124, 92, 255, 0.36)',
        secondary: 'rgba(198, 255, 61, 0.14)',
      });
      return;
    }
    extractDominantColor(currentTrack.coverArt).then((res) => {
      if (active) setPalette(res);
    });
    return () => {
      active = false;
    };
  }, [currentTrack?.coverArt]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        if (isPlaylistOpen) setIsPlaylistOpen(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isPlaylistOpen, onClose]);

  const parsedLyrics = useMemo(() => {
    if (activeTrackLyrics && activeTrackLyrics.trackId === currentTrack?.id) {
      return activeTrackLyrics.parsed;
    }
    return parseLrc(currentTrack?.lyrics);
  }, [activeTrackLyrics, currentTrack?.id, currentTrack?.lyrics]);

  const lyricsSource =
    activeTrackLyrics && activeTrackLyrics.trackId === currentTrack?.id
      ? activeTrackLyrics.source
      : ('none' as const);

  const lyricLines = parsedLyrics.lines || [];

  const offlineTracks = useMemo(() => {
    const idSet = new Set(offlineTrackIds);
    const cached = tracks.filter((t) => idSet.has(t.id) && !t.isDraft);
    const seen = new Set(cached.map((t) => t.id));
    return [...cached, ...offlineDeviceTracks.filter((t) => !seen.has(t.id))];
  }, [tracks, offlineTrackIds, offlineDeviceTracks]);

  const queueTracks = useMemo(() => {
    if (queue.length > 0) return queue;
    if (!isOnline) return offlineTracks;
    return tracks.filter((t) => !t.isDraft && !t.isDeranked).slice(0, 30);
  }, [queue, isOnline, offlineTracks, tracks]);

  const visiblePlaylists = useMemo(() => {
    if (!isOnline) {
      const offlineSet = new Set(offlineTracks.map((t) => t.id));
      return playlists.filter((p) => (p.trackIds || []).some((id) => offlineSet.has(id)));
    }
    return playlists;
  }, [playlists, isOnline, offlineTracks]);

  const selectedPlaylistTracks = useMemo(() => {
    if (!selectedPlaylist) return [] as Track[];
    const trackMap = new Map<string, Track>();
    tracks.forEach((t) => trackMap.set(t.id, t));
    offlineDeviceTracks.forEach((t) => trackMap.set(t.id, t));
    return (selectedPlaylist.trackIds || [])
      .map((id) => trackMap.get(id))
      .filter((t): t is Track => Boolean(t));
  }, [selectedPlaylist, tracks, offlineDeviceTracks]);

  if (!isOpen || !isNativeApk || !currentTrack) return null;

  const safeTime = Number.isFinite(currentTime) && currentTime >= 0 ? currentTime : 0;
  const effectiveDuration = Math.max(
    Number.isFinite(duration) && duration > 0 ? duration : 0,
    Number(currentTrack.durationSeconds || 0)
  );
  const progressPct =
    effectiveDuration > 0 ? Math.min(100, Math.max(0, (safeTime / effectiveDuration) * 100)) : 0;
  const isLiked = isTrackLikedByUser(currentTrack, currentUser);

  const timeLabel = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const dateLabel = now.toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="LOWERVIBE Full-Screen Lock-Screen Player"
      className="fixed inset-0 z-[90] bg-[#070807] text-[#F5F6F3] flex flex-col overflow-hidden select-none"
    >
      {/* Dynamic Ambient Cover Glow */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none transition-all duration-700"
        style={{
          background: `radial-gradient(circle at 38% 36%, ${palette.primary} 0%, ${palette.secondary} 36%, rgba(7, 8, 7, 0.94) 74%, #070807 100%)`,
        }}
      />

      {/* Top Lock-Screen Status Header */}
      <header className="relative z-10 px-5 sm:px-8 pt-[calc(env(safe-area-inset-top,0px)+14px)] pb-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="text-left leading-none">
            <div className="text-2xl sm:text-3xl font-extrabold font-heading tracking-tight tabular-nums text-white">
              {timeLabel}
            </div>
            <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-white/60 mt-1">
              {dateLabel} · LOWERVIBE {!isOnline ? '· OFFLINE' : ''}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setSelectedPlaylist(null);
              setIsPlaylistOpen((prev) => !prev);
            }}
            aria-label="Explore playlists and queue"
            title="Explore Playlists"
            className={`min-h-[44px] px-3.5 rounded-full border text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition ${
              isPlaylistOpen
                ? 'bg-[#C6FF3D] border-[#C6FF3D] text-[#0A0B0A]'
                : 'bg-white/10 border-white/15 text-white hover:bg-white/15'
            }`}
          >
            <ListMusic className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">{'Playlists'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Exit lock-screen player"
            className="min-h-[44px] px-3.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
          >
            <LockOpen className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">{'Unlock'}</span>
          </button>
        </div>
      </header>

      {/* Main Lock-Screen Stage: Centered Artwork + Right-Side Platform Lyric Pad */}
      <div className="relative z-10 flex-1 min-h-0 px-5 sm:px-8 pt-2 pb-5 grid grid-cols-1 lg:grid-cols-[1fr_minmax(320px,440px)] gap-5 lg:gap-8 items-start lg:items-center max-w-7xl w-full mx-auto overflow-y-auto lg:overflow-hidden">
        {/* CENTER ARTWORK & CONTROLS COLUMN */}
        <div className="flex flex-col items-center justify-center text-center gap-4 sm:gap-5 w-full max-w-xl mx-auto">
          {!lockScreenReady && (
            <button
              type="button"
              onClick={() => {
                requestNativeLockScreenPermissions();
                window.setTimeout(() => {
                  const status = getNativePermissionStatus();
                  if (status) setLockScreenReady(Boolean(status.lockScreenReady));
                }, 1200);
              }}
              className="w-full max-w-md px-4 py-2.5 rounded-2xl bg-[#C6FF3D] text-[#0A0B0A] text-xs font-extrabold cursor-pointer hover:brightness-95 transition"
            >
              {'Allow full-screen display over your lock screen'}
            </button>
          )}
          <div className="w-full flex items-center justify-center">
            <div className="relative w-52 h-52 sm:w-64 sm:h-64 lg:w-[330px] lg:h-[330px] rounded-[30px] overflow-hidden border border-white/15 shadow-[0_28px_80px_rgba(0,0,0,0.72)] bg-[#141614]">
              <SafeImage
                src={currentTrack.coverArt || DEFAULT_ARTWORK_SVG}
                alt={currentTrack.title}
                fallbackSrc={DEFAULT_ARTWORK_SVG}
                containerClassName="w-full h-full"
                className={`w-full h-full object-cover transition-transform duration-500 ${
                  isPlaying ? 'scale-[1.025]' : 'scale-100'
                }`}
              />
            </div>
          </div>

          <div className="w-full max-w-md space-y-1">
            <h1 className="text-xl sm:text-2xl lg:text-3xl font-extrabold font-heading text-white leading-tight line-clamp-1">
              {currentTrack.title}
            </h1>
            <p className="text-sm font-medium text-white/70 truncate">
              {currentTrack.artistName}
            </p>
          </div>

          {/* Scrubber */}
          <div className="w-full max-w-md space-y-1.5">
            <input
              type="range"
              min={0}
              max={100}
              step={0.2}
              value={progressPct}
              disabled={effectiveDuration <= 0}
              onChange={(e) => {
                const nextPct = Number(e.target.value);
                if (effectiveDuration > 0 && Number.isFinite(nextPct)) {
                  seekTo((nextPct / 100) * effectiveDuration);
                }
              }}
              aria-label="Seek playback position"
              className="w-full accent-[#C6FF3D] cursor-pointer h-1.5"
            />
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-white/55">
              <span>{formatTime(safeTime)}</span>
              <span>{formatTime(effectiveDuration)}</span>
            </div>
          </div>

          {/* Full Transport Controls + Playlist Explorer Icon */}
          <div className="w-full max-w-md flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={toggleShuffle}
              aria-label="Toggle shuffle"
              className={`w-11 h-11 rounded-full flex items-center justify-center cursor-pointer transition ${
                isShuffling ? 'text-[#C6FF3D] bg-[#C6FF3D]/15' : 'text-white/65 hover:text-white'
              }`}
            >
              <Shuffle className="w-4.5 h-4.5" />
            </button>

            <button
              type="button"
              onClick={playPrevTrack}
              aria-label="Previous track"
              className="w-12 h-12 rounded-full bg-white/10 hover:bg-white/15 text-white flex items-center justify-center cursor-pointer transition active:scale-95"
            >
              <SkipBack className="w-5 h-5 fill-current" />
            </button>

            <button
              type="button"
              onClick={togglePlayPause}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="w-16 h-16 rounded-full bg-[#C6FF3D] text-[#0A0B0A] shadow-[0_12px_34px_rgba(198,255,61,0.35)] flex items-center justify-center cursor-pointer transition hover:brightness-95 active:scale-95"
            >
              {isPlaying ? (
                <Pause className="w-7 h-7 fill-current" />
              ) : (
                <Play className="w-7 h-7 fill-current ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={playNextTrack}
              aria-label="Next track"
              className="w-12 h-12 rounded-full bg-white/10 hover:bg-white/15 text-white flex items-center justify-center cursor-pointer transition active:scale-95"
            >
              <SkipForward className="w-5 h-5 fill-current" />
            </button>

            <button
              type="button"
              onClick={cycleRepeatMode}
              aria-label="Cycle repeat mode"
              className={`w-11 h-11 rounded-full flex items-center justify-center cursor-pointer transition ${
                repeatMode !== 'off'
                  ? 'text-[#C6FF3D] bg-[#C6FF3D]/15'
                  : 'text-white/65 hover:text-white'
              }`}
            >
              {repeatMode === 'one' ? (
                <Repeat1 className="w-4.5 h-4.5" />
              ) : (
                <Repeat className="w-4.5 h-4.5" />
              )}
            </button>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => toggleLikeTrack(currentTrack.id)}
              className={`min-h-[40px] px-4 rounded-full border text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition ${
                isLiked
                  ? 'bg-rose-500/20 border-rose-500/45 text-rose-300'
                  : 'bg-white/5 border-white/15 text-white/80 hover:text-white'
              }`}
            >
              <Heart className={`w-4 h-4 ${isLiked ? 'fill-rose-400 text-rose-400' : ''}`} />
              <span>{isLiked ? 'Liked' : 'Like'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setExplorerTab('queue');
                setSelectedPlaylist(null);
                setIsPlaylistOpen(true);
              }}
              className="min-h-[40px] px-4 rounded-full bg-white/5 hover:bg-white/10 border border-white/15 text-white/85 text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition"
            >
              <ListMusic className="w-4 h-4 text-[#C6FF3D]" />
              <span>{`Explore (${queueTracks.length})`}</span>
            </button>
          </div>
        </div>

        {/* RIGHT-PLACED PLATFORM LYRIC PAD (Matches SyncedLyricsStage) */}
        <aside
          aria-label="Lock-screen lyric pad"
          className="w-full h-[320px] sm:h-[360px] lg:h-[min(74vh,640px)] rounded-[24px] bg-[#F4F5F3] text-[#0A0B0A] border border-black/15 p-4 sm:p-5 flex flex-col gap-2.5 overflow-hidden shadow-2xl"
        >
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-black/10 shrink-0">
            <div className="flex items-center gap-2 text-xs font-bold text-[#000000] min-w-0">
              <AlignLeft className="w-4 h-4 text-[#0A0B0A] shrink-0" />
              <span className="truncate">
                {parsedLyrics.isSynced ? 'Synced Lyrics' : 'Lyrics'}
              </span>
              {parsedLyrics.isSynced && (
                <span className="text-[11px] font-mono text-[#0A0B0A]/65 tabular-nums shrink-0">
                  {`· ${lyricLines.length}`}
                </span>
              )}
              {lyricsSource === 'lrclib' && (
                <span className="text-[10px] font-mono text-[#0A0B0A]/55 shrink-0">
                  {'· LRCLIB'}
                </span>
              )}
            </div>
            <span className="text-[10px] font-mono uppercase tracking-wider text-[#0A0B0A]/55 shrink-0">
              {parsedLyrics.isSynced ? 'Tap line' : ''}
            </span>
          </div>

          <SyncedLyricsStage
            trackId={currentTrack.id}
            trackTitle={currentTrack.title}
            trackArtist={currentTrack.artistName}
            parsedLyrics={parsedLyrics}
            lyricsSource={lyricsSource}
            isFetchingLyrics={isLyricsLoading}
            isPlaying={isPlaying}
            currentTime={currentTime}
            duration={effectiveDuration}
            batterySaverActive={batterySaverActive}
            variant="expanded"
            onSeekTo={seekTo}
            onRetryLyrics={reloadActiveTrackLyrics}
          />
        </aside>
      </div>

      {/* Lock-Screen Playlist & Queue Explorer Drawer */}
      {isPlaylistOpen && (
        <div
          className="fixed inset-0 z-[95] bg-black/60 backdrop-blur-sm flex justify-end"
          onClick={() => setIsPlaylistOpen(false)}
        >
          <div
            className="w-full max-w-md h-full bg-[#101210]/98 border-l border-white/12 p-5 sm:p-6 pt-[calc(env(safe-area-inset-top,0px)+18px)] pb-[calc(env(safe-area-inset-bottom,0px)+18px)] flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 pb-4 border-b border-white/10">
              <div className="flex items-center gap-2">
                {selectedPlaylist && (
                  <button
                    type="button"
                    onClick={() => setSelectedPlaylist(null)}
                    aria-label="Back to playlists"
                    className="w-9 h-9 rounded-full bg-white/10 text-white flex items-center justify-center cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                )}
                <h2 className="text-base font-extrabold text-white truncate">
                  {selectedPlaylist ? selectedPlaylist.name : 'Lock-Screen Explorer'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsPlaylistOpen(false)}
                aria-label="Close playlist explorer"
                className="w-9 h-9 rounded-full bg-white/10 text-white/80 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!selectedPlaylist && (
              <div className="flex items-center gap-1.5 py-3">
                {[
                  { id: 'queue' as const, label: `Queue (${queueTracks.length})` },
                  { id: 'playlists' as const, label: `Playlists (${visiblePlaylists.length})` },
                  { id: 'offline' as const, label: `Offline (${offlineTracks.length})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setExplorerTab(tab.id)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold cursor-pointer transition ${
                      explorerTab === tab.id
                        ? 'bg-[#C6FF3D] text-[#0A0B0A]'
                        : 'bg-white/5 text-white/70 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {selectedPlaylist ? (
                selectedPlaylistTracks.length > 0 ? (
                  selectedPlaylistTracks.map((tr, idx) => (
                    <button
                      key={`${tr.id}-${idx}`}
                      type="button"
                      onClick={() => {
                        playTrackList(selectedPlaylistTracks, idx);
                        setIsPlaylistOpen(false);
                      }}
                      className={`w-full p-2.5 rounded-2xl flex items-center gap-3 text-left transition cursor-pointer ${
                        tr.id === currentTrack.id
                          ? 'bg-[#C6FF3D]/15 border border-[#C6FF3D]/40'
                          : 'bg-white/5 hover:bg-white/10 border border-transparent'
                      }`}
                    >
                      <SafeImage
                        src={tr.coverArt || DEFAULT_ARTWORK_SVG}
                        alt={tr.title}
                        fallbackSrc={DEFAULT_ARTWORK_SVG}
                        containerClassName="w-11 h-11 rounded-xl shrink-0"
                        className="w-full h-full object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-white truncate">{tr.title}</p>
                        <p className="text-xs text-white/60 truncate">{tr.artistName}</p>
                      </div>
                      <Play className="w-4 h-4 text-[#C6FF3D] shrink-0" />
                    </button>
                  ))
                ) : (
                  <p className="text-xs text-white/55 text-center py-8">
                    {'No playable songs in this playlist yet.'}
                  </p>
                )
              ) : explorerTab === 'playlists' ? (
                visiblePlaylists.length > 0 ? (
                  visiblePlaylists.map((pl) => (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() => setSelectedPlaylist(pl)}
                      className="w-full p-3 rounded-2xl bg-white/5 hover:bg-white/10 flex items-center gap-3 text-left transition cursor-pointer"
                    >
                      <div className="w-11 h-11 rounded-xl bg-white/10 flex items-center justify-center shrink-0 text-[#C6FF3D]">
                        <ListMusic className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-white truncate">{pl.name}</p>
                        <p className="text-xs text-white/55">
                          {`${pl.trackIds?.length || 0} songs`}
                        </p>
                      </div>
                    </button>
                  ))
                ) : (
                  <p className="text-xs text-white/55 text-center py-8">
                    {isOnline
                      ? 'No playlists saved yet.'
                      : 'Turn on the internet to browse online playlists.'}
                  </p>
                )
              ) : explorerTab === 'offline' ? (
                offlineTracks.length > 0 ? (
                  offlineTracks.map((tr, idx) => (
                    <button
                      key={`off-${tr.id}-${idx}`}
                      type="button"
                      onClick={() => {
                        playTrackList(offlineTracks, idx);
                        setIsPlaylistOpen(false);
                      }}
                      className={`w-full p-2.5 rounded-2xl flex items-center gap-3 text-left transition cursor-pointer ${
                        tr.id === currentTrack.id
                          ? 'bg-[#C6FF3D]/15 border border-[#C6FF3D]/40'
                          : 'bg-white/5 hover:bg-white/10 border border-transparent'
                      }`}
                    >
                      <SafeImage
                        src={tr.coverArt || DEFAULT_ARTWORK_SVG}
                        alt={tr.title}
                        fallbackSrc={DEFAULT_ARTWORK_SVG}
                        containerClassName="w-11 h-11 rounded-xl shrink-0"
                        className="w-full h-full object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-white truncate">{tr.title}</p>
                        <p className="text-xs text-white/60 truncate">{tr.artistName}</p>
                      </div>
                      <HardDrive className="w-4 h-4 text-[#C6FF3D] shrink-0" />
                    </button>
                  ))
                ) : (
                  <p className="text-xs text-white/55 text-center py-8">
                    {'No offline songs downloaded on this device yet.'}
                  </p>
                )
              ) : (
                queueTracks.map((tr, idx) => (
                  <button
                    key={`q-${tr.id}-${idx}`}
                    type="button"
                    onClick={() => {
                      playTrack(tr);
                      setIsPlaylistOpen(false);
                    }}
                    className={`w-full p-2.5 rounded-2xl flex items-center gap-3 text-left transition cursor-pointer ${
                      tr.id === currentTrack.id
                        ? 'bg-[#C6FF3D]/15 border border-[#C6FF3D]/40'
                        : 'bg-white/5 hover:bg-white/10 border border-transparent'
                    }`}
                  >
                    <SafeImage
                      src={tr.coverArt || DEFAULT_ARTWORK_SVG}
                      alt={tr.title}
                      fallbackSrc={DEFAULT_ARTWORK_SVG}
                      containerClassName="w-11 h-11 rounded-xl shrink-0"
                      className="w-full h-full object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-white truncate">{tr.title}</p>
                      <p className="text-xs text-white/60 truncate">{tr.artistName}</p>
                    </div>
                    <Play className="w-4 h-4 text-[#C6FF3D] shrink-0" />
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
