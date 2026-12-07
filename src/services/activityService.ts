import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  db,
  isFirestoreQuotaCooldownActive,
  isQuotaExceededError,
  markFirestoreQuotaExceeded,
} from './firebase';
import { Artist, FriendActivityItem, Track } from '../types';

export type { FriendActivityItem };

const ACTIVITIES_TTL_MS = 5 * 60 * 1000;
let cachedActivities: FriendActivityItem[] | null = null;
let cachedActivitiesAt = 0;

/**
 * Loads friend activities efficiently from Firestore /activities collection with TTL caching.
 */
export function subscribeToFirestoreActivities(
  _tracks: Track[],
  _artists: Artist[],
  onUpdate: (activities: FriendActivityItem[]) => void
): () => void {
  let active = true;

  if (cachedActivities && Date.now() - cachedActivitiesAt < ACTIVITIES_TTL_MS) {
    onUpdate(cachedActivities);
    return () => {
      active = false;
    };
  }

  if (isFirestoreQuotaCooldownActive() || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    onUpdate(cachedActivities || []);
    return () => {
      active = false;
    };
  }

  const activitiesRef = collection(db, 'activities');
  const q = query(activitiesRef, orderBy('timeAgoNumber', 'asc'), limit(20));

  getDocs(q)
    .then((snapshot) => {
      if (!active) return;
      const list: FriendActivityItem[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data() as FriendActivityItem);
      });
      cachedActivities = list;
      cachedActivitiesAt = Date.now();
      onUpdate(list);
    })
    .catch((error) => {
      if (isQuotaExceededError(error)) {
        markFirestoreQuotaExceeded('activities');
      }
      if (active) {
        onUpdate(cachedActivities || []);
      }
    });

  return () => {
    active = false;
  };
}
