import { collection, doc, getDoc, getDocs, orderBy, query } from 'firebase/firestore';
import { db } from '../services/firebase';

const recoveredDataUrlCache = new Map<string, string>();
const inFlightRecoveries = new Map<string, Promise<string | null>>();
const recoveredAudioObjectUrlCache = new Map<string, string>();
const inFlightAudioRecoveries = new Map<string, Promise<string | null>>();

function decodeBase64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Recovers `/api/media/<assetId>` images directly from Firestore `mediaAssets/<assetId>`
 * when running on static hosting without the Express media proxy.
 */
export async function resolveMediaAssetFallbackUrl(rawSrc?: string): Promise<string | null> {
  if (!rawSrc || typeof rawSrc !== 'string') return null;
  const match = rawSrc.trim().match(/^\/api\/media\/([a-zA-Z0-9_-]{4,128})(?:\?.*)?$/);
  if (!match) return null;
  const assetId = match[1];

  const cached = recoveredDataUrlCache.get(assetId);
  if (cached) return cached;

  const existing = inFlightRecoveries.get(assetId);
  if (existing) return existing;

  const promise = (async (): Promise<string | null> => {
    try {
      const snap = await getDoc(doc(db, 'mediaAssets', assetId));
      if (!snap.exists()) return null;
      const data = snap.data() as {
        contentType?: string;
        dataBase64?: string;
        chunkCount?: number;
      };
      const mime = data.contentType && data.contentType.startsWith('image/') ? data.contentType : 'image/webp';
      if (data.dataBase64 && typeof data.dataBase64 === 'string') {
        const dataUrl = `data:${mime};base64,${data.dataBase64}`;
        if (recoveredDataUrlCache.size > 150) {
          const oldest = recoveredDataUrlCache.keys().next().value;
          if (oldest) recoveredDataUrlCache.delete(oldest);
        }
        recoveredDataUrlCache.set(assetId, dataUrl);
        return dataUrl;
      }
      if (data.chunkCount && data.chunkCount > 0) {
        const chunkSnap = await getDocs(
          query(collection(db, 'mediaAssets', assetId, 'chunks'), orderBy('index', 'asc'))
        );
        if (!chunkSnap.empty) {
          const parts = chunkSnap.docs
            .map((d) => (d.data() as { dataBase64?: string }).dataBase64)
            .filter((s): s is string => typeof s === 'string' && s.length > 0)
            .map(decodeBase64ToBytes);
          if (parts.length > 0) {
            const blobUrl = URL.createObjectURL(new Blob(parts, { type: mime }));
            recoveredDataUrlCache.set(assetId, blobUrl);
            return blobUrl;
          }
        }
      }
      return null;
    } catch {
      return null;
    } finally {
      inFlightRecoveries.delete(assetId);
    }
  })();

  inFlightRecoveries.set(assetId, promise);
  return promise;
}

/**
 * Recovers `/api/media/<assetId>` audio tracks directly from Firestore `mediaAssets/<assetId>/chunks/*`
 * when playing on static hosting without the Express `/api/media` server.
 */
export async function resolveMediaAudioFallbackUrl(rawSrc?: string): Promise<string | null> {
  if (!rawSrc || typeof rawSrc !== 'string') return null;
  const match = rawSrc.trim().match(/^\/api\/media\/([a-zA-Z0-9_-]{4,128})(?:\?.*)?$/);
  if (!match) return null;
  const assetId = match[1];

  const cached = recoveredAudioObjectUrlCache.get(assetId);
  if (cached) return cached;

  const existing = inFlightAudioRecoveries.get(assetId);
  if (existing) return existing;

  const promise = (async (): Promise<string | null> => {
    try {
      const snap = await getDoc(doc(db, 'mediaAssets', assetId));
      if (!snap.exists()) return null;
      const data = snap.data() as {
        contentType?: string;
        dataBase64?: string;
        chunkCount?: number;
      };
      const mime = data.contentType || 'audio/mpeg';

      if (data.dataBase64 && typeof data.dataBase64 === 'string') {
        const bytes = decodeBase64ToBytes(data.dataBase64);
        const blobUrl = URL.createObjectURL(new Blob([bytes], { type: mime }));
        recoveredAudioObjectUrlCache.set(assetId, blobUrl);
        return blobUrl;
      }

      if (data.chunkCount && data.chunkCount > 0) {
        const chunkSnap = await getDocs(
          query(collection(db, 'mediaAssets', assetId, 'chunks'), orderBy('index', 'asc'))
        );
        if (!chunkSnap.empty) {
          const parts = chunkSnap.docs
            .map((d) => ({
              index: Number((d.data() as { index?: number }).index ?? d.id),
              b64: (d.data() as { dataBase64?: string }).dataBase64,
            }))
            .filter((item): item is { index: number; b64: string } => typeof item.b64 === 'string' && item.b64.length > 0)
            .sort((a, b) => a.index - b.index)
            .map((item) => decodeBase64ToBytes(item.b64));

          if (parts.length > 0) {
            const blobUrl = URL.createObjectURL(new Blob(parts, { type: mime }));
            recoveredAudioObjectUrlCache.set(assetId, blobUrl);
            return blobUrl;
          }
        }
      }

      return null;
    } catch {
      return null;
    } finally {
      inFlightAudioRecoveries.delete(assetId);
    }
  })();

  inFlightAudioRecoveries.set(assetId, promise);
  return promise;
}
