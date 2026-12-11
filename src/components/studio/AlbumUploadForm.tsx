import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlignLeft,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Disc3,
  FileAudio,
  HardDrive,
  Image as ImageIcon,
  Link2,
  Loader2,
  Mic2,
  Plus,
  RefreshCw,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { useAudio } from '../../context/AudioContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import {
  extractAudioMetadata,
  ExtractedAudioMetadata,
  probeAudioUrlMetadata,
  saveAudioBlob,
} from '../../services/audioStorage';
import { db, formatFirebaseError } from '../../services/firebase';
import {
  compressImage,
  getStoragePoolSummary,
  setCachedStoragePoolConfig,
  StoragePoolSummary,
  uploadTrackCoverArtwork,
  uploadValidatedTrackAudio,
  validateTrack,
} from '../../services/uploadService';
import { syncArtistLyricsToBeat } from '../../services/lyricsService';
import {
  Album,
  AlbumType,
  Artist,
  CloudinaryBucketConfig,
  StoragePoolConfig,
  SupabaseStorageConfig,
  Track,
} from '../../types';
import {
  DEFAULT_AVATAR_SVG,
  DEFAULT_BANNER_SVG,
  LOWERVIBE_ICON_ARTWORK,
} from '../../utils/artworkFallback';
import { formatTime } from '../../utils/formatters';
import { normalizeGenreCategory } from '../../utils/genreCategories';
import { parseLrc } from '../../utils/lrcParser';
import { GenreSelectOrCustom } from '../common/GenreSelectOrCustom';
import { MoodSelectOrCustom } from '../common/MoodSelectOrCustom';
import { RegionSelect } from '../common/RegionSelect';

interface QueuedAlbumTrack {
  localId: string;
  title: string;
  audioFile: File | null;
  audioUrlInput: string;
  extractedMeta: ExtractedAudioMetadata | null;
  probedDuration: number | null;
  bpm: string;
  mood: string;
  genre: string;
  lyrics: string;
  detectedLanguage?: string;
  isRecognizingLyrics?: boolean;
  isExplicit: boolean;
  isExpanded: boolean;
  isAnalyzing: boolean;
}

interface AlbumUploadFormProps {
  mode: 'studio' | 'admin';
  lockedArtist?: Artist | null;
  defaultRegion?: string;
  onSuccess: (album: Album, tracks: Track[]) => void;
  onCancel?: () => void;
}

function isValidHttpsUrl(val: string): boolean {
  try {
    const parsed = new URL(val.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export const AlbumUploadForm: React.FC<AlbumUploadFormProps> = ({
  mode,
  lockedArtist,
  defaultRegion = 'Malawi',
  onSuccess,
  onCancel,
}) => {
  const { currentUser } = useAuth();
  const { artists, saveNewTrack, saveNewAlbum, upsertGenre } = useAudio();
  const { language } = useLanguage();
  const isNy = language === 'ny';

  const [albumType, setAlbumType] = useState<AlbumType>('album');
  const [albumTitle, setAlbumTitle] = useState('');
  const [artistNameInput, setArtistNameInput] = useState(
    lockedArtist?.name || (mode === 'studio' ? currentUser?.name || '' : '')
  );
  const [genre, setGenre] = useState('Afro-Fusion');
  const [region, setRegion] = useState(defaultRegion || 'Malawi');
  const [releaseDate, setReleaseDate] = useState(new Date().toISOString().split('T')[0]);
  const [mood, setMood] = useState('');
  const [description, setDescription] = useState('');

  // Shared compressed album cover artwork
  const [coverPreview, setCoverPreview] = useState('');
  const [coverBlob, setCoverBlob] = useState<Blob | null>(null);
  const [coverContentType, setCoverContentType] = useState('image/jpeg');
  const [coverOriginalName, setCoverOriginalName] = useState('');
  const [coverCompressionNote, setCoverCompressionNote] = useState('');
  const [coverError, setCoverError] = useState('');

  // Confirmations
  const [artworkNoLogoConfirmed, setArtworkNoLogoConfirmed] = useState(false);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);

  // Ordered tracklist queue
  const [queuedTracks, setQueuedTracks] = useState<QueuedAlbumTrack[]>([]);
  const [uploadError, setUploadError] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStatusText, setUploadStatusText] = useState('');

  // Multi-stage zero-cost storage capacity summary & inline expansion
  const [storageSummary, setStorageSummary] = useState<StoragePoolSummary | null>(null);
  const [isStorageGuideOpen, setIsStorageGuideOpen] = useState(false);
  const [quickAddType, setQuickAddType] = useState<'supabase' | 'cloudinary'>('supabase');
  const [quickLabel, setQuickLabel] = useState('');
  const [quickSupaUrl, setQuickSupaUrl] = useState('');
  const [quickSupaKey, setQuickSupaKey] = useState('');
  const [quickSupaBucket, setQuickSupaBucket] = useState('lowervibe-media');
  const [quickCloudName, setQuickCloudName] = useState('');
  const [quickCloudPreset, setQuickCloudPreset] = useState('');
  const [isSavingQuickBucket, setIsSavingQuickBucket] = useState(false);
  const [quickBucketMessage, setQuickBucketMessage] = useState('');

  const batchAudioInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    getStoragePoolSummary()
      .then(setStorageSummary)
      .catch(() => {});
  }, []);

  const handleQuickAddStorageBucket = async () => {
    setQuickBucketMessage('');
    if (!currentUser?.isAdmin) return;
    setIsSavingQuickBucket(true);
    try {
      const currentCfg: StoragePoolConfig = storageSummary?.rawConfig || {
        id: 'storage',
        primaryProvider: 'auto',
        remoteMediaServerUrl: '',
        cloudinaryBuckets: [],
        supabaseBuckets: [],
      };
      let nextConfig: StoragePoolConfig;
      if (quickAddType === 'supabase') {
        const cleanUrl = quickSupaUrl.trim().replace(/\/+$/, '');
        const cleanKey = quickSupaKey.trim();
        const cleanBucket = quickSupaBucket.trim() || 'lowervibe-media';
        if (!/^https:\/\/.+/.test(cleanUrl) || !cleanKey) {
          setQuickBucketMessage('Enter a valid https:// Supabase URL and anon public key.');
          setIsSavingQuickBucket(false);
          return;
        }
        const newBucket: SupabaseStorageConfig = {
          id: `supa-${Date.now()}`,
          label: quickLabel.trim() || `Supabase Node ${(currentCfg.supabaseBuckets?.length || 0) + 1}`,
          url: cleanUrl,
          anonKey: cleanKey,
          bucket: cleanBucket,
          maxFileMb: 50,
          active: true,
        };
        nextConfig = {
          ...currentCfg,
          supabaseBuckets: [...(currentCfg.supabaseBuckets || []), newBucket],
          updatedAt: new Date().toISOString(),
        };
      } else {
        const cleanCloud = quickCloudName.trim();
        const cleanPreset = quickCloudPreset.trim();
        if (!cleanCloud || !cleanPreset) {
          setQuickBucketMessage('Enter both Cloudinary Cloud Name and unsigned Upload Preset.');
          setIsSavingQuickBucket(false);
          return;
        }
        const newCloud: CloudinaryBucketConfig = {
          id: `cloud-${Date.now()}`,
          label: quickLabel.trim() || `Cloudinary Node ${(currentCfg.cloudinaryBuckets?.length || 0) + 1}`,
          cloudName: cleanCloud,
          uploadPreset: cleanPreset,
          maxFileMb: 10,
          active: true,
        };
        nextConfig = {
          ...currentCfg,
          cloudinaryBuckets: [...(currentCfg.cloudinaryBuckets || []), newCloud],
          updatedAt: new Date().toISOString(),
        };
      }

      await setDoc(doc(db, 'config', 'storage'), nextConfig, { merge: true });
      setCachedStoragePoolConfig(nextConfig);
      const refreshed = await getStoragePoolSummary(true);
      setStorageSummary(refreshed);
      setQuickLabel('');
      setQuickSupaUrl('');
      setQuickSupaKey('');
      setQuickCloudName('');
      setQuickCloudPreset('');
      setQuickBucketMessage('Storage stage added! You can continue uploading your album immediately.');
    } catch (err) {
      setQuickBucketMessage(formatFirebaseError(err, 'Could not save storage stage.'));
    } finally {
      setIsSavingQuickBucket(false);
    }
  };

  const handleCoverSelect = async (file: File) => {
    setCoverError('');
    setCoverCompressionNote('');
    setArtworkNoLogoConfirmed(false);
    try {
      const compressed = await compressImage(file, 'cover');
      setCoverBlob(compressed.blob);
      setCoverContentType(compressed.contentType);
      setCoverOriginalName(file.name);
      setCoverPreview(compressed.previewUrl);
      const origKb = Math.max(1, Math.round(compressed.originalBytes / 1024));
      const newKb = Math.max(1, Math.round(compressed.compressedBytes / 1024));
      setCoverCompressionNote(
        isNy
          ? `Yachepetsedwa kuchokera ${origKb} KB kufika ${newKb} KB (${compressed.width}x${compressed.height}px)`
          : `Optimized from ${origKb} KB to ${newKb} KB (${compressed.width}x${compressed.height}px)`
      );
    } catch (err) {
      setCoverError(err instanceof Error ? err.message : 'Invalid cover image file.');
    }
  };

  const addBatchAudioFiles = async (fileList: FileList | File[]) => {
    setUploadError('');
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const placeholders: QueuedAlbumTrack[] = files.map((file, idx) => {
      const cleanName = file.name
        .replace(/\.[^/.]+$/, '')
        .replace(/^\d+[\s._-]+/, '')
        .replace(/[-_]+/g, ' ')
        .trim();
      return {
        localId: `q-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        title: cleanName || `Track ${queuedTracks.length + idx + 1}`,
        audioFile: file,
        audioUrlInput: '',
        extractedMeta: null,
        probedDuration: null,
        bpm: '',
        mood: '',
        genre: '',
        lyrics: '',
        detectedLanguage: undefined,
        isRecognizingLyrics: false,
        isExplicit: false,
        isExpanded: false,
        isAnalyzing: true,
      };
    });

    setQueuedTracks((prev) => [...prev, ...placeholders].slice(0, 30));

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const targetId = placeholders[i].localId;
      try {
        const meta = await extractAudioMetadata(file);
        setQueuedTracks((prev) =>
          prev.map((item) =>
            item.localId === targetId
              ? {
                  ...item,
                  extractedMeta: meta,
                  bpm: item.bpm || (meta.bpm ? String(meta.bpm) : ''),
                  isAnalyzing: false,
                }
              : item
          )
        );
      } catch {
        const ext = file.name.split('.').pop()?.toUpperCase() || 'AUDIO';
        setQueuedTracks((prev) =>
          prev.map((item) =>
            item.localId === targetId
              ? {
                  ...item,
                  isAnalyzing: false,
                  extractedMeta: {
                    durationSeconds: 0,
                    sampleRate: 44100,
                    bitDepth: '16-bit',
                    isMaster24Bit: false,
                    waveformData: [],
                    fileSizeFormatted: `${(file.size / (1024 * 1024)).toFixed(1)} MB`,
                    fileSizeBytes: file.size,
                    bitrateLabel: 'Variable',
                    audioFormat: ext,
                    audioChecksum: `size-${file.size}`,
                  },
                }
              : item
          )
        );
      }
    }
  };

  const syncRowLyricsToBeat = async (params: {
    localId: string;
    lyricsText: string;
    audioFile?: File | null;
    audioUrl?: string;
    title: string;
    durationSeconds?: number;
  }): Promise<void> => {
    const { localId, lyricsText, audioFile, audioUrl, title, durationSeconds } = params;
    if (!lyricsText.trim()) {
      setUploadError(
        isNy
          ? `Lembani mawu enieni a "${title}" kaye kuti agwirizane ndi beat.`
          : `Write real lyrics for "${title}" first so LOWERVIBE can detect the beat start and sync them.`
      );
      return;
    }
    if (!audioFile && !audioUrl) return;
    setQueuedTracks((prev) =>
      prev.map((row) => (row.localId === localId ? { ...row, isRecognizingLyrics: true } : row))
    );
    try {
      const res = await syncArtistLyricsToBeat({
        lyrics: lyricsText.trim(),
        audioFile: audioFile || undefined,
        audioUrl: audioFile ? undefined : audioUrl,
        title,
        artistName: (lockedArtist?.name || artistNameInput).trim(),
        durationSeconds,
      });
      setQueuedTracks((prev) =>
        prev.map((row) =>
          row.localId === localId
            ? {
                ...row,
                isRecognizingLyrics: false,
                detectedLanguage: res.detectedLanguage || row.detectedLanguage,
                lyrics: res.rawLyrics || row.lyrics,
              }
            : row
        )
      );
    } catch {
      setQueuedTracks((prev) =>
        prev.map((row) => (row.localId === localId ? { ...row, isRecognizingLyrics: false } : row))
      );
    }
  };

  const addEmptyUrlTrackRow = () => {
    setQueuedTracks((prev) => [
      ...prev,
      {
        localId: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: `Track ${prev.length + 1}`,
        audioFile: null,
        audioUrlInput: '',
        extractedMeta: null,
        probedDuration: null,
        bpm: '',
        mood: '',
        genre: '',
        lyrics: '',
        detectedLanguage: undefined,
        isRecognizingLyrics: false,
        isExplicit: false,
        isExpanded: true,
        isAnalyzing: false,
      },
    ]);
  };

  const moveQueuedTrack = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= queuedTracks.length) return;
    setQueuedTracks((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const updateQueuedTrack = (localId: string, patch: Partial<QueuedAlbumTrack>) => {
    setQueuedTracks((prev) =>
      prev.map((row) => (row.localId === localId ? { ...row, ...patch } : row))
    );
  };

  const removeQueuedTrack = (localId: string) => {
    setQueuedTracks((prev) => prev.filter((row) => row.localId !== localId));
  };

  const validateReady = (): string | null => {
    if (!currentUser) return 'Please sign in before uploading an album.';
    if (!albumTitle.trim()) {
      return isNy ? 'Lembani dzina la alubamu kapena EP.' : 'Enter an album or EP title.';
    }
    const cleanArtist = (lockedArtist?.name || artistNameInput).trim();
    if (mode === 'admin' && !cleanArtist) {
      return 'Enter the artist name for this release.';
    }
    if (queuedTracks.length === 0) {
      return isNy
        ? 'Onjezani nyimbo imodzi kapena zambiri mu alubamuyi.'
        : 'Add at least 1 song to this album.';
    }
    for (let i = 0; i < queuedTracks.length; i++) {
      const tr = queuedTracks[i];
      if (!tr.title.trim()) {
        return isNy
          ? `Lembani dzina la nyimbo ya nambala ${i + 1}.`
          : `Enter a title for track #${i + 1}.`;
      }
      if (!tr.audioFile && !isValidHttpsUrl(tr.audioUrlInput)) {
        return isNy
          ? `Sankhani fayilo kapena ulalo wa HTTPS pa nyimbo #${i + 1} ("${tr.title}").`
          : `Select an audio file or valid HTTPS audio link for track #${i + 1} ("${tr.title}").`;
      }
      if (tr.audioFile && tr.audioFile.size <= 0) {
        return `Track #${i + 1}: Selected audio file is empty.`;
      }
      if (tr.audioFile && tr.audioFile.size > 120 * 1024 * 1024) {
        return `Track #${i + 1}: Audio file exceeds 120 MB maximum limit.`;
      }
    }
    if (coverBlob && !artworkNoLogoConfirmed) {
      return isNy
        ? 'Tsimikizirani kuti chithunzi cha alubamu chilibe chizindikiro cha nsanja ina.'
        : "Confirm the cover artwork has no other platform's logo and you own the rights.";
    }
    if (!rightsConfirmed) {
      return isNy
        ? 'Tsimikizirani kuti muli ndi ufulu wofalitsa nyimbo zonse za alubamuyi.'
        : 'Confirm you own or control the publishing rights for all tracks in this release.';
    }
    return null;
  };

  const handlePublishAlbum = async (saveAsDraft: boolean) => {
    const errMsg = validateReady();
    if (errMsg) {
      setUploadError(errMsg);
      return;
    }
    if (!currentUser) return;

    setUploadError('');
    setIsUploading(true);
    setUploadProgress(4);

    try {
      const albumId = `album-${Date.now()}`;
      const ownerId = currentUser.id;
      const cleanArtistName = (lockedArtist?.name || artistNameInput || currentUser.name || 'Independent Artist').trim();

      let artistId = lockedArtist?.id || currentUser.artistId || '';
      let artistAvatar = lockedArtist?.avatar || currentUser.avatar || DEFAULT_AVATAR_SVG;

      if (mode === 'admin') {
        const matched = artists.find(
          (a) => a.name.toLowerCase() === cleanArtistName.toLowerCase()
        );
        if (matched) {
          artistId = matched.id;
          artistAvatar = matched.avatar || artistAvatar;
        } else {
          artistId = `artist-${Date.now()}`;
        }
      } else if (!artistId) {
        artistId = `artist-${ownerId.slice(0, 10)}`;
      }

      const canonicalGenre = normalizeGenreCategory(genre);
      await upsertGenre(canonicalGenre, { region }).catch(() => {});

      // 1. Upload shared Album Cover Artwork once
      setUploadStatusText(
        coverBlob
          ? isNy
            ? 'Kukweza chithunzi cha alubamu...'
            : 'Uploading shared album cover artwork...'
          : isNy
          ? 'Kukonzekera alubamu...'
          : 'Preparing album release...'
      );

      let finalCoverUrl = LOWERVIBE_ICON_ARTWORK;
      let storageCoverPath: string | undefined;

      if (coverBlob) {
        const coverExt = coverContentType.includes('webp')
          ? 'webp'
          : coverContentType.includes('png')
          ? 'png'
          : 'jpg';
        const coverRes = await uploadTrackCoverArtwork({
          ownerId,
          trackId: albumId,
          blob: coverBlob,
          originalFilename: `${albumId}.${coverExt}`,
          contentType: coverContentType,
          onProgress: (snap) => {
            setUploadProgress(Math.max(4, Math.min(18, Math.round(snap.percent * 0.18))));
          },
        });
        finalCoverUrl = coverRes.downloadUrl || LOWERVIBE_ICON_ARTWORK;
        storageCoverPath = coverRes.storagePath;
      }

      // Ensure Firestore artist doc exists before creating tracks/album
      try {
        const artistRef = doc(db, 'artists', artistId);
        const artistSnap = await getDoc(artistRef);
        if (!artistSnap.exists()) {
          const cleanHandle = `@${
            (mode === 'studio' ? currentUser.username : '') ||
            cleanArtistName.toLowerCase().replace(/[^a-z0-9]/g, '') ||
            'artist'
          }`;
          await setDoc(artistRef, {
            id: artistId,
            name: cleanArtistName,
            handle: cleanHandle,
            genres: [canonicalGenre],
            location: region || 'Malawi',
            country: region || 'Malawi',
            avatar: finalCoverUrl !== LOWERVIBE_ICON_ARTWORK ? finalCoverUrl : artistAvatar,
            banner: DEFAULT_BANNER_SVG,
            bio:
              mode === 'studio'
                ? currentUser.bio || 'Independent artist on LOWERVIBE.'
                : 'Independent artist on LOWERVIBE.',
            verified: mode === 'admin',
            isCertified: mode === 'admin',
            isMonetized: false,
            monetizationStatus: 'locked',
            earningsBalanceMwk: 0,
            likesCount: 0,
            likedByUserIds: [],
            followersCount: 0,
            monthlyListeners: 0,
            joinedDate: new Date().toISOString(),
            socials: {},
            ...(mode === 'studio'
              ? {
                  ownerId: ownerId,
                  ownerUserId: ownerId,
                  claimedByUserId: ownerId,
                  contactEmail: currentUser.email || '',
                }
              : {}),
          });
        }
      } catch (artistErr) {
        console.warn('Artist preflight notice:', artistErr);
      }

      // 2. Upload each queued track sequentially and link albumId + trackNumber
      const totalTracks = queuedTracks.length;
      const savedTracks: Track[] = [];
      const baseStamp = Date.now();

      for (let idx = 0; idx < totalTracks; idx++) {
        const row = queuedTracks[idx];
        const trackNumber = idx + 1;
        const trackId = `track-${baseStamp}-${trackNumber}`;

        setUploadStatusText(
          isNy
            ? `Kukweza nyimbo ${trackNumber} pa ${totalTracks}: "${row.title.trim()}"...`
            : `Uploading track ${trackNumber} of ${totalTracks}: "${row.title.trim()}"...`
        );

        if (row.audioFile) {
          await validateTrack(row.audioFile);
        }

        let finalAudioUrl = row.audioUrlInput.trim();
        let storageAudioPath: string | undefined;
        let durationSeconds = row.extractedMeta?.durationSeconds || row.probedDuration || 0;

        if (row.audioFile) {
          await saveAudioBlob(trackId, row.audioFile).catch(() => {});
          const uploadedAudio = await uploadValidatedTrackAudio({
            ownerId,
            trackId,
            file: row.audioFile,
            checksum: row.extractedMeta?.audioChecksum,
            onProgress: (snap) => {
              const sliceStart = 18 + (idx / totalTracks) * 74;
              const sliceSpan = 74 / totalTracks;
              setUploadProgress(
                Math.round(sliceStart + (snap.percent / 100) * sliceSpan)
              );
            },
          });
          finalAudioUrl = uploadedAudio.downloadUrl;
          storageAudioPath = uploadedAudio.storagePath;
        } else if (finalAudioUrl && !durationSeconds) {
          try {
            const probed = await probeAudioUrlMetadata(finalAudioUrl);
            durationSeconds = probed.durationSeconds;
          } catch {
            durationSeconds = 180;
          }
        }

        const resolvedDuration = Math.max(1, Math.round(durationSeconds || 180));
        const cleanBpm = row.bpm.trim()
          ? Math.max(40, Math.min(240, parseInt(row.bpm, 10) || 100))
          : row.extractedMeta?.bpm || 100;
        const rowMood = (row.mood || mood).trim();

        let resolvedRowLyrics = row.lyrics.trim();
        let resolvedRowLanguage = row.detectedLanguage;
        if (resolvedRowLyrics && !parseLrc(resolvedRowLyrics).isSynced && (row.audioFile || finalAudioUrl)) {
          setUploadStatusText(
            isNy
              ? `Kuyanjanitsa mawu ndi beat (${trackNumber}/${totalTracks}): ${row.title}`
              : `Syncing lyrics to beat start (${trackNumber}/${totalTracks}): ${row.title}`
          );
          try {
            const synced = await Promise.race([
              syncArtistLyricsToBeat({
                lyrics: resolvedRowLyrics,
                audioFile: row.audioFile || undefined,
                audioUrl: !row.audioFile ? finalAudioUrl : undefined,
                title: row.title.trim(),
                artistName: cleanArtistName,
                durationSeconds: resolvedDuration,
              }),
              new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 12_000)),
            ]);
            if (synced?.rawLyrics) resolvedRowLyrics = synced.rawLyrics;
            if (synced?.detectedLanguage) resolvedRowLanguage = synced.detectedLanguage;
          } catch {
            // Keep artist's original lyrics cleanly if beat sync fails
          }
        }

        const rowGenre = row.genre.trim()
          ? normalizeGenreCategory(row.genre.trim())
          : canonicalGenre;
        if (rowGenre !== canonicalGenre) {
          await upsertGenre(rowGenre, { region }).catch(() => {});
        }

        const savedTrack = await saveNewTrack({
          id: trackId,
          title: row.title.trim(),
          artistId,
          artistName: cleanArtistName,
          artistAvatar,
          coverArt: finalCoverUrl,
          albumId,
          albumTitle: albumTitle.trim(),
          trackNumber,
          audioUrl: finalAudioUrl,
          storageAudioPath,
          ...(storageCoverPath ? { storageCoverPath } : {}),
          audioChecksum: row.extractedMeta?.audioChecksum,
          verifiedMetadata: true,
          uploadedByUserId: ownerId,
          artworkRightsConfirmed: true,
          synthPreset: 'rainy_rhodes',
          durationSeconds: resolvedDuration,
          metadata: {
            Duration: resolvedDuration,
            duration: resolvedDuration,
            durationFormatted: formatTime(resolvedDuration),
            bitrate: row.extractedMeta?.bitrateLabel,
            sampleRate: row.extractedMeta ? `${row.extractedMeta.sampleRate} Hz` : undefined,
            bitDepth: row.extractedMeta?.bitDepth,
            fileSize: row.extractedMeta?.fileSizeFormatted,
            audioFormat: row.extractedMeta?.audioFormat,
            bpm: cleanBpm,
            ...(resolvedRowLanguage ? { language: resolvedRowLanguage } : {}),
            checksum: row.extractedMeta?.audioChecksum,
            verifiedSource: storageAudioPath || row.audioFile ? 'cloud_media_storage' : 'https_stream',
          },
          genre: rowGenre,
          mood: rowMood || undefined,
          region,
          vibeTags: [
            rowGenre,
            ...(rowMood ? [rowMood] : []),
            albumTitle.trim(),
          ].filter(Boolean),
          bpm: cleanBpm,
          isExplicit: row.isExplicit,
          lyrics: resolvedRowLyrics || undefined,
          story: description.trim() || undefined,
          downloadable: true,
          isCertified: mode === 'admin',
          isMaster24Bit: Boolean(row.extractedMeta?.isMaster24Bit),
          waveformData:
            row.extractedMeta?.waveformData && row.extractedMeta.waveformData.length > 0
              ? row.extractedMeta.waveformData
              : undefined,
          audioFormat: row.extractedMeta?.audioFormat,
          fileSize: row.extractedMeta?.fileSizeFormatted,
          bitrate: row.extractedMeta?.bitrateLabel,
          releaseDate: releaseDate || new Date().toISOString().split('T')[0],
          isDraft: saveAsDraft,
          moderationStatus: saveAsDraft ? 'draft' : 'published',
        });

        savedTracks.push(savedTrack);
      }

      // 3. Save Album Document
      setUploadProgress(95);
      setUploadStatusText(
        isNy ? 'Kusunga alubamu mu katalogi...' : 'Finalizing album tracklist...'
      );

      const savedAlbum = await saveNewAlbum({
        id: albumId,
        title: albumTitle.trim(),
        artistId,
        artistName: cleanArtistName,
        artistAvatar,
        uploadedByUserId: ownerId,
        albumType,
        coverArt: finalCoverUrl,
        ...(storageCoverPath ? { storageCoverPath } : {}),
        genre: canonicalGenre,
        ...(mood.trim() ? { mood: mood.trim() } : {}),
        region,
        releaseDate: releaseDate || new Date().toISOString().split('T')[0],
        ...(description.trim() ? { description: description.trim() } : {}),
        trackIds: savedTracks.map((t) => t.id),
        trackCount: savedTracks.length,
        isDraft: saveAsDraft,
        moderationStatus: saveAsDraft ? 'draft' : 'published',
        artworkRightsConfirmed: true,
      });

      setUploadProgress(100);
      onSuccess(savedAlbum, savedTracks);
    } catch (err) {
      const msg = err instanceof Error ? err.message : formatFirebaseError(err, 'Could not upload album.');
      setUploadError(msg);
      if (/quota|storage|limit|full|space|bucket|cloud/i.test(msg)) {
        setIsStorageGuideOpen(true);
      }
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="space-y-6">
      {uploadError && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--danger)] text-xs text-[var(--danger)] flex items-start justify-between gap-3"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{uploadError}</span>
          </div>
          <button
            type="button"
            onClick={() => setIsStorageGuideOpen(true)}
            className="text-[11px] font-bold underline shrink-0 cursor-pointer text-[var(--accent-text)]"
          >
            Expand Storage
          </button>
        </div>
      )}

      {/* Multi-Stage Free Storage Capacity & Expansion Accordion */}
      <div className="rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] overflow-hidden">
        <button
          type="button"
          onClick={() => setIsStorageGuideOpen((v) => !v)}
          className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[var(--surface)] transition min-h-[44px]"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <HardDrive className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-bold text-[var(--text)] truncate">
                {isNy
                  ? 'Malo Oposungira Nyimbo & Momwe Mungawonjezere Zaulere'
                  : 'Album Upload Storage & Multi-Stage Free Expansion'}
              </div>
              <div className="text-[11px] text-[var(--text-muted)] truncate tabular-nums">
                {storageSummary
                  ? `Active pool: ${storageSummary.activeSupabaseCount} Supabase · ${storageSummary.activeCloudinaryCount} Cloudinary${
                      storageSummary.hasRemoteNode ? ' · Remote Disk Connected' : ''
                    }${storageSummary.estimatedFreeGb > 0 ? ` (~${storageSummary.estimatedFreeGb} GB free pool)` : ' · Failover active'}`
                  : 'Automatic multi-provider upload routing active'}
              </div>
            </div>
          </div>
          {isStorageGuideOpen ? (
            <ChevronUp className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          )}
        </button>

        {isStorageGuideOpen && (
          <div className="px-4 pb-4 pt-2 border-t border-[var(--border)] space-y-3 text-xs">
            <p className="text-[var(--text-muted)] leading-relaxed">
              Need more space for full albums at $0 cost? LOWERVIBE chains unlimited free stages automatically in priority order so your uploads never hit a single provider wall:
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-1">
                <div className="font-bold text-[var(--text)]">Stage 1 · Supabase Buckets (+1 GB each)</div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Create a free project on supabase.com, add a public bucket named <span className="font-mono">lowervibe-media</span> (50 MB/file), and paste its URL + anon key.
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-1">
                <div className="font-bold text-[var(--text)]">Stage 2 · Cloudinary Presets (+25 GB each)</div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Create a free Cloudinary account, enable an Unsigned Upload Preset, and add the Cloud Name + Preset for automatic overflow failover.
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-1">
                <div className="font-bold text-[var(--text)]">Stage 3 · Unlimited Phone / VPS Disk</div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Run the LOWERVIBE server in Termux or a VPS with Cloudflare Tunnel (<span className="font-mono">trycloudflare.com</span>) to stream straight from your own disk.
                </p>
              </div>
            </div>

            {currentUser?.isAdmin ? (
              <div className="p-3.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-[var(--text)]">
                    Quick-Add Storage Stage (keeps your queued tracks safe)
                  </span>
                  <div className="inline-flex rounded-lg bg-[var(--surface-2)] p-0.5 border border-[var(--border)]">
                    <button
                      type="button"
                      onClick={() => setQuickAddType('supabase')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                        quickAddType === 'supabase'
                          ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                          : 'text-[var(--text-muted)]'
                      }`}
                    >
                      + Supabase (1 GB)
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuickAddType('cloudinary')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                        quickAddType === 'cloudinary'
                          ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                          : 'text-[var(--text-muted)]'
                      }`}
                    >
                      + Cloudinary (25 GB)
                    </button>
                  </div>
                </div>

                {quickAddType === 'supabase' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="url"
                      value={quickSupaUrl}
                      onChange={(e) => setQuickSupaUrl(e.target.value)}
                      placeholder="https://xxxx.supabase.co"
                      className="min-h-[40px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                    />
                    <input
                      type="text"
                      value={quickSupaKey}
                      onChange={(e) => setQuickSupaKey(e.target.value)}
                      placeholder="Supabase anon public key"
                      className="min-h-[40px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs font-mono text-[var(--text)]"
                    />
                    <input
                      type="text"
                      value={quickSupaBucket}
                      onChange={(e) => setQuickSupaBucket(e.target.value)}
                      placeholder="Bucket name (lowervibe-media)"
                      className="min-h-[40px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                    />
                    <input
                      type="text"
                      value={quickLabel}
                      onChange={(e) => setQuickLabel(e.target.value)}
                      placeholder="Label (e.g. Album Pool 2)"
                      className="min-h-[40px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                    />
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={quickCloudName}
                      onChange={(e) => setQuickCloudName(e.target.value)}
                      placeholder="Cloud Name"
                      className="min-h-[40px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                    />
                    <input
                      type="text"
                      value={quickCloudPreset}
                      onChange={(e) => setQuickCloudPreset(e.target.value)}
                      placeholder="Unsigned Upload Preset"
                      className="min-h-[40px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                    />
                    <input
                      type="text"
                      value={quickLabel}
                      onChange={(e) => setQuickLabel(e.target.value)}
                      placeholder="Label (e.g. Cloud Overflow)"
                      className="min-h-[40px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-[var(--accent-text)] font-medium">
                    {quickBucketMessage}
                  </span>
                  <button
                    type="button"
                    disabled={isSavingQuickBucket}
                    onClick={() => void handleQuickAddStorageBucket()}
                    className="min-h-[40px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{isSavingQuickBucket ? 'Adding Stage...' : 'Save Storage Stage'}</span>
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-[var(--text-muted)]">
                Tip: Artists can also paste direct https:// MP3/M4A links per track if uploading large multi-track projects on slow data, or ask platform admin to attach another Supabase/Cloudinary stage in Administration → Storage Pool.
              </p>
            )}
          </div>
        )}
      </div>

      {/* Album Search Engine Indexing Notice */}
      <div className="px-4 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-[11px] text-[var(--text-muted)] flex flex-wrap items-center justify-between gap-2">
        <span>
          Publishing creates an SEO-indexed album URL (<span className="font-mono text-[var(--text)]">/albums/&lt;id&gt;</span>) with Schema.org <span className="font-mono">MusicAlbum</span> data &amp; social preview cards for Google, Bing, Yandex, and WhatsApp.
        </span>
      </div>

      {/* 1. Album Metadata */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Disc3 className="w-4 h-4 text-[var(--accent-text)]" />
            <h3 className="text-sm font-bold text-[var(--text)]">
              {isNy ? '1. Zambiri za Alubamu kapena EP' : '1. Album / EP Details'}
            </h3>
          </div>
          <div className="inline-flex rounded-xl bg-[var(--surface-2)] border border-[var(--border)] p-1">
            {(
              [
                { value: 'album', label: 'Album' },
                { value: 'ep', label: 'EP' },
                { value: 'mixtape', label: 'Mixtape' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setAlbumType(opt.value)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  albumType === opt.value
                    ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-[var(--text)]">
              {isNy ? 'Dzina la Alubamu *' : 'Album / EP Title *'}
            </label>
            <input
              type="text"
              required
              maxLength={160}
              value={albumTitle}
              onChange={(e) => setAlbumTitle(e.target.value)}
              placeholder={isNy ? 'Mwachitsanzo: Nsanje Nights' : 'e.g. Shire Valley Nights'}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-[var(--text)]">
              {isNy ? 'Dzina la Woimba *' : 'Artist Name *'}
            </label>
            {mode === 'studio' && lockedArtist ? (
              <div className="min-h-[44px] px-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-sm font-semibold text-[var(--text)] flex items-center">
                {lockedArtist.name}
              </div>
            ) : (
              <>
                <input
                  type="text"
                  required
                  list="lv-admin-album-artists"
                  value={artistNameInput}
                  onChange={(e) => setArtistNameInput(e.target.value)}
                  placeholder="Artist stage name"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                />
                <datalist id="lv-admin-album-artists">
                  {artists.map((a) => (
                    <option key={a.id} value={a.name} />
                  ))}
                </datalist>
              </>
            )}
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-[var(--text)]">
              {isNy ? 'Mtundu wa Nyimbo *' : 'Primary Genre *'}
            </label>
            <GenreSelectOrCustom
              value={genre}
              onChange={setGenre}
              onCustomGenreCreated={(name) => upsertGenre(name, { region }).catch(() => {})}
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-[var(--text)]">
              {isNy ? 'Dziko / Chigawo' : 'Country / Region'}
            </label>
            <RegionSelect
              value={region}
              onChange={setRegion}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-[var(--text)]">
              {isNy ? 'Tsiku Lotulutsa' : 'Release Date'}
            </label>
            <input
              type="date"
              value={releaseDate}
              onChange={(e) => setReleaseDate(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs font-mono text-[var(--text)]"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-[var(--text)]">
              {isNy ? 'Maganizo a Alubamu (zosankha)' : 'Mood (optional)'}
            </label>
            <MoodSelectOrCustom value={mood} onChange={setMood} />
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-xs font-semibold text-[var(--text)]">
            {isNy ? 'Mbiri ya Alubamu (zosankha)' : 'Album Notes / Story (optional)'}
          </label>
          <textarea
            rows={2}
            maxLength={1000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={
              isNy
                ? 'Fotokozani za alubamuyi, opanga nyimbo, kapena uthenga wake...'
                : 'Share production credits, inspiration, or notes about this album...'
            }
            className="w-full p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
          />
        </div>

        {/* Shared Cover Artwork */}
        <div className="space-y-2">
          <label className="text-xs font-semibold text-[var(--text)]">
            {isNy
              ? 'Chithunzi cha Alubamu (1:1 · Chigwiritsidwa ntchito pa nyimbo zonse)'
              : 'Shared Album Cover Artwork (Optional · Applied across all album tracks)'}
          </label>
          <div
            onClick={() => coverInputRef.current?.click()}
            className="p-4 rounded-2xl border border-dashed border-[var(--border)] hover:border-[var(--accent)] bg-[var(--surface-2)] flex items-center gap-4 cursor-pointer transition"
          >
            <input
              ref={coverInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleCoverSelect(f);
                e.target.value = '';
              }}
            />
            <div className="w-16 h-16 rounded-xl bg-[var(--surface)] border border-[var(--border)] overflow-hidden shrink-0">
              <img
                src={coverPreview || LOWERVIBE_ICON_ARTWORK}
                alt="Album cover preview"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="min-w-0 space-y-0.5">
              <div className="text-xs font-bold text-[var(--text)] flex items-center gap-1.5 truncate">
                <ImageIcon className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                <span className="truncate">
                  {coverPreview
                    ? coverOriginalName
                    : isNy
                    ? 'Dinani kuti mukweze chithunzi cha alubamu'
                    : 'Tap to choose square cover artwork'}
                </span>
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">
                {coverCompressionNote ||
                  (isNy
                    ? 'Chithunzi chimachepetsedwa yokha kuti chizigwira ntchito mwachangu.'
                    : 'Auto-cropped to 1:1 & compressed for instant playback and social previews.')}
              </p>
            </div>
          </div>
          {coverError && <p className="text-xs text-[var(--danger)]">{coverError}</p>}
        </div>
      </div>

      {/* 2. Album Tracklist Queue */}
      <div className="space-y-3 pt-4 border-t border-[var(--border)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[var(--text)]">
              {isNy
                ? `2. Nyimbo za M'alubamu (${queuedTracks.length})`
                : `2. Album Tracklist (${queuedTracks.length} track${queuedTracks.length === 1 ? '' : 's'})`}
            </h3>
            <p className="text-[11px] text-[var(--text-muted)]">
              {isNy
                ? 'Sankhani nyimbo zingapo nthawi imodzi kapena sinthani dongosolo.'
                : 'Select multiple audio files at once and arrange their track order.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => batchAudioInputRef.current?.click()}
              className="min-h-[40px] px-3.5 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <UploadCloud className="w-4 h-4" />
              <span>{isNy ? 'Onjezani Mafayilo' : 'Add Audio Files'}</span>
            </button>
            <button
              type="button"
              onClick={addEmptyUrlTrackRow}
              className="min-h-[40px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs font-semibold text-[var(--text)] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>{isNy ? '+ Ulalo' : '+ HTTPS Link'}</span>
            </button>
          </div>
        </div>

        <input
          ref={batchAudioInputRef}
          type="file"
          multiple
          accept="audio/*,.mp3,.wav,.flac,.m4a,.aac,.ogg"
          className="hidden"
          onChange={(e) => {
            if (e.target.files) void addBatchAudioFiles(e.target.files);
            e.target.value = '';
          }}
        />

        {queuedTracks.length === 0 ? (
          <div
            onClick={() => batchAudioInputRef.current?.click()}
            className="p-7 rounded-2xl border-2 border-dashed border-[var(--border)] hover:border-[var(--accent)] bg-[var(--surface-2)] text-center cursor-pointer transition space-y-1.5"
          >
            <FileAudio className="w-8 h-8 text-[var(--accent-text)] mx-auto" />
            <div className="text-sm font-bold text-[var(--text)]">
              {isNy ? 'Dinani kuti musankhe nyimbo za alubamu' : 'Tap to select songs for this album'}
            </div>
            <div className="text-xs text-[var(--text-muted)]">
              {isNy
                ? 'Mutha kusankha nyimbo 2 mpaka 30 nthawi imodzi (MP3, WAV, FLAC, M4A)'
                : 'Select multiple tracks at once (MP3, WAV, FLAC, M4A · up to 30 tracks)'}
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            {queuedTracks.map((row, idx) => (
              <div
                key={row.localId}
                className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    <span className="w-7 h-7 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-xs font-mono font-bold text-[var(--accent-text)] flex items-center justify-center shrink-0 tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <input
                      type="text"
                      value={row.title}
                      onChange={(e) => updateQueuedTrack(row.localId, { title: e.target.value })}
                      placeholder={`Track ${idx + 1} title *`}
                      className="flex-1 min-w-0 min-h-[40px] px-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs sm:text-sm font-semibold text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-1.5 shrink-0">
                    <span className="text-[11px] font-mono text-[var(--text-muted)] px-2 tabular-nums">
                      {row.isAnalyzing ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin inline text-[var(--accent-text)]" />
                      ) : row.extractedMeta ? (
                        `${formatTime(row.extractedMeta.durationSeconds)} · ${row.extractedMeta.fileSizeFormatted}`
                      ) : row.probedDuration ? (
                        formatTime(row.probedDuration)
                      ) : (
                        'HTTPS'
                      )}
                    </span>

                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveQueuedTrack(idx, -1)}
                      aria-label="Move track up"
                      className="p-2 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)] disabled:opacity-35 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === queuedTracks.length - 1}
                      onClick={() => moveQueuedTrack(idx, 1)}
                      aria-label="Move track down"
                      className="p-2 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)] disabled:opacity-35 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateQueuedTrack(row.localId, { isExpanded: !row.isExpanded })
                      }
                      className="px-2.5 py-2 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[11px] font-semibold text-[var(--text)] cursor-pointer"
                    >
                      {row.isExpanded ? (isNy ? 'Bisani' : 'Less') : isNy ? 'Mawu/BPM' : 'Lyrics/BPM'}
                    </button>
                    <button
                      type="button"
                      onClick={() => removeQueuedTrack(row.localId)}
                      aria-label="Remove track"
                      className="p-2 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[var(--danger)] hover:brightness-110 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {!row.audioFile && (
                  <input
                    type="url"
                    value={row.audioUrlInput}
                    onChange={(e) =>
                      updateQueuedTrack(row.localId, { audioUrlInput: e.target.value })
                    }
                    onBlur={async () => {
                      if (isValidHttpsUrl(row.audioUrlInput)) {
                        try {
                          const probed = await probeAudioUrlMetadata(row.audioUrlInput.trim());
                          updateQueuedTrack(row.localId, { probedDuration: probed.durationSeconds });
                        } catch {}
                      }
                    }}
                    placeholder="https://... (direct audio URL)"
                    className="w-full min-h-[38px] px-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--text)]"
                  />
                )}

                {row.isExpanded && (
                  <div className="pt-2 border-t border-[var(--border)] space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                      <div className="space-y-1 sm:col-span-2 lg:col-span-1">
                        <label className="text-[11px] font-semibold text-[var(--text-muted)]">
                          {isNy ? 'Mtundu wa nyimboyi' : 'Track Genre'}
                        </label>
                        <GenreSelectOrCustom
                          value={row.genre || genre}
                          onChange={(nextGenre) =>
                            updateQueuedTrack(row.localId, { genre: nextGenre })
                          }
                          onCustomGenreCreated={(name) => upsertGenre(name, { region }).catch(() => {})}
                          className="w-full min-h-[38px] px-2.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--text)]"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-[var(--text-muted)]">
                          BPM
                        </label>
                        <input
                          type="number"
                          min={40}
                          max={240}
                          placeholder="Auto"
                          value={row.bpm}
                          onChange={(e) =>
                            updateQueuedTrack(row.localId, { bpm: e.target.value })
                          }
                          className="w-full min-h-[38px] px-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-mono text-[var(--text)]"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-[var(--text-muted)]">
                          {isNy ? 'Mtima (zosankha)' : 'Track mood (optional)'}
                        </label>
                        <input
                          type="text"
                          value={row.mood}
                          onChange={(e) =>
                            updateQueuedTrack(row.localId, { mood: e.target.value })
                          }
                          placeholder={mood || 'Afro Chill'}
                          className="w-full min-h-[38px] px-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--text)]"
                        />
                      </div>
                      <div className="flex items-end pb-2">
                        <label className="inline-flex items-center gap-2 text-xs text-[var(--text)] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={row.isExplicit}
                            onChange={(e) =>
                              updateQueuedTrack(row.localId, { isExplicit: e.target.checked })
                            }
                            className="accent-[var(--accent)]"
                          />
                          <span>{isNy ? 'Mawu okhwima (Explicit)' : 'Explicit lyrics'}</span>
                        </label>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <label className="text-[11px] font-semibold text-[var(--text-muted)]">
                            {isNy
                              ? 'Mawu / LRC (Lembani nokha Chichewa kapena ena)'
                              : 'Lyrics (Artist-written · Chichewa & any language)'}
                          </label>
                          {row.isRecognizingLyrics && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent-text)]">
                              <Loader2 className="w-3 h-3 animate-spin" />
                              <span>{isNy ? 'Ikuyanjanitsa...' : 'Syncing to beat...'}</span>
                            </span>
                          )}
                          {!row.isRecognizingLyrics && row.detectedLanguage && (
                            <span className="text-[11px] font-mono text-[var(--accent-text)]">
                              {row.detectedLanguage}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          {(row.audioFile || isValidHttpsUrl(row.audioUrlInput)) && (
                            <button
                              type="button"
                              disabled={Boolean(row.isRecognizingLyrics)}
                              onClick={() =>
                                void syncRowLyricsToBeat({
                                  localId: row.localId,
                                  lyricsText: row.lyrics,
                                  audioFile: row.audioFile,
                                  audioUrl: row.audioUrlInput.trim(),
                                  title: row.title,
                                  durationSeconds: row.extractedMeta?.durationSeconds || row.probedDuration || 0,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[var(--accent)]/15 border border-[var(--accent)]/35 text-[11px] font-bold text-[var(--accent-text)] cursor-pointer disabled:opacity-50"
                            >
                              <Mic2 className="w-3 h-3" />
                              <span>{isNy ? 'Gwirizanitsani ndi beat' : 'Sync to beat'}</span>
                            </button>
                          )}
                          <label className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[11px] font-semibold text-[var(--text)] cursor-pointer">
                            <AlignLeft className="w-3 h-3 text-[var(--accent-text)]" />
                            <span>{isNy ? 'Tengani .lrc' : 'Import .lrc / .txt'}</span>
                            <input
                              type="file"
                              accept=".lrc,.txt,text/plain"
                              className="sr-only"
                              onChange={async (e) => {
                                const file = e.target.files?.[0];
                                if (!file) return;
                                try {
                                  const text = await file.text();
                                  updateQueuedTrack(row.localId, { lyrics: text });
                                } catch {}
                                e.target.value = '';
                              }}
                            />
                          </label>
                        </div>
                      </div>
                      <textarea
                        rows={3}
                        value={row.lyrics}
                        onChange={(e) =>
                          updateQueuedTrack(row.localId, { lyrics: e.target.value })
                        }
                        placeholder={
                          isNy
                            ? 'Lembani mawu enieni a Chichewa kapena chilankhulo china — kenako dinani Gwirizanitsani ndi beat...'
                            : 'Write your real Chichewa or English lyrics line by line, then tap Sync to beat...'
                        }
                        className="w-full p-2.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-mono text-[var(--text)]"
                      />
                    </div>
                  </div>
                )}
              </div>
            ))}

            <button
              type="button"
              onClick={() => batchAudioInputRef.current?.click()}
              className="w-full min-h-[42px] rounded-xl border border-dashed border-[var(--border-strong)] hover:border-[var(--accent)] text-xs font-bold text-[var(--accent-text)] flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              <Plus className="w-4 h-4" />
              <span>{isNy ? 'Onjezani nyimbo zina' : 'Add more tracks to album'}</span>
            </button>
          </div>
        )}
      </div>

      {/* 3. Rights Confirmations & Progress */}
      <div className="space-y-2.5 pt-3 border-t border-[var(--border)]">
        {coverBlob && (
          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] cursor-pointer text-xs text-[var(--text)]">
            <input
              type="checkbox"
              checked={artworkNoLogoConfirmed}
              onChange={(e) => setArtworkNoLogoConfirmed(e.target.checked)}
              className="mt-0.5 accent-[var(--accent)]"
            />
            <span>
              {isNy
                ? 'Chithunzi cha alubamuchi chilibe chizindikiro cha nsanja ina ndipo ndili ndi ufulu wake *'
                : "This album artwork has no other platform's logo and I own the rights *"}
            </span>
          </label>
        )}

        <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] cursor-pointer text-xs text-[var(--text)]">
          <input
            type="checkbox"
            checked={rightsConfirmed}
            onChange={(e) => setRightsConfirmed(e.target.checked)}
            className="mt-0.5 accent-[var(--accent)]"
          />
          <span>
            {isNy
              ? 'Ndili ndi ufulu wofalitsa nyimbo zonse zomwe zili mu alubamuyi *'
              : 'I own or control the publishing rights for every track in this album *'}
          </span>
        </label>
      </div>

      {isUploading && (
        <div className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--accent)]/40 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-[var(--accent-text)]">
            <span className="truncate">{uploadStatusText || 'Uploading album...'}</span>
            <span className="font-mono tabular-nums shrink-0">{uploadProgress}%</span>
          </div>
          <div className="w-full h-2 rounded-full bg-[var(--surface)] overflow-hidden">
            <div
              className="h-full bg-[var(--accent)] transition-all duration-200"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        {onCancel ? (
          <button
            type="button"
            disabled={isUploading}
            onClick={onCancel}
            className="min-h-[44px] px-5 rounded-full bg-[var(--surface-2)] text-xs font-semibold text-[var(--text)] cursor-pointer disabled:opacity-50"
          >
            {isNy ? 'Lekani' : 'Cancel'}
          </button>
        ) : (
          <div />
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          {mode === 'studio' && (
            <button
              type="button"
              disabled={isUploading}
              onClick={() => void handlePublishAlbum(true)}
              className="min-h-[44px] px-5 rounded-full bg-[var(--surface-2)] border border-[var(--border)] text-xs font-bold text-[var(--text)] cursor-pointer disabled:opacity-50"
            >
              {isNy ? 'Sungani Zolembedwa' : 'Save Draft'}
            </button>
          )}
          <button
            type="button"
            disabled={isUploading}
            onClick={() => void handlePublishAlbum(false)}
            className="min-h-[44px] px-6 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>
              {isUploading
                ? isNy
                  ? 'Ikukweza...'
                  : 'Publishing Album...'
                : isNy
                ? 'Falitsani Alubamu'
                : `Publish ${albumType === 'ep' ? 'EP' : albumType === 'mixtape' ? 'Mixtape' : 'Album'}`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
