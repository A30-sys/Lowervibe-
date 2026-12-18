/**
 * LOWERVIBE App Service Worker
 * Supports dual installable apps (LOWERVIBE & LOWERVIBE Creator), offline shell caching,
 * lock-screen push/periodic cadence notifications, instant updates, and click navigation.
 */

const CACHE_NAME = 'lowervibe-cache-v22';
const CADENCE_STATE_CACHE_KEY = '/_lv_cadence_state.json';
const PRECACHE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/manifest-creator.json',
  '/apple-touch-icon.png',
  '/favicon.ico',
  '/icons/icon-192.svg',
  '/icons/badge-monochrome.png',
  '/icons/pwa-192x192.png',
  '/icons/pwa-512x512.png',
  '/icons/pwa-maskable-512x512.png',
  '/assets/aistudio/hf_20261027_065809_f2446c35-920d-4d5a-a97a-dcfad0262ef1_802ab9c5.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_ASSETS.map((assetUrl) => cache.add(assetUrl).catch(() => null))
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.map((key) => {
            if (key !== CACHE_NAME) {
              return caches.delete(key);
            }
          })
        )
      )
      .then(() => self.clients.claim())
  );
});

function getLocalDayKey(date) {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function getCurrentCadenceSlotId(date) {
  const hour = date.getHours();
  const min = date.getMinutes();
  const hm = hour * 60 + min;
  if (hm >= 300 && hm < 570) return 'morning_wake'; // 05:00 - 09:29
  if (hm >= 570 && hm < 780) return 'launch_hours'; // 09:30 - 12:59
  if (hm >= 780 && hm < 1050) return 'afternoon_groove'; // 13:00 - 17:29
  if (hm >= 1050 && hm < 1200) return 'evening_unwind'; // 17:30 - 19:59
  return 'night_session'; // 20:00 - 04:59
}

function buildDefaultSlotMessage(slotId, isNy) {
  switch (slotId) {
    case 'morning_wake':
      return {
        title: isNy
          ? 'M’mawa Wabwino pa LOWERVIBE'
          : 'Good Morning · Fresh Sounds on LOWERVIBE',
        body: isNy
          ? 'Yambani tsiku ndi nyimbo zatsopano zomwe takukonzerani lero.'
          : 'Start your morning with fresh tracks and new releases waiting in your mix.',
      };
    case 'launch_hours':
      return {
        title: isNy
          ? 'Launch Hours · Nyimbo Zikukwera Tsopano'
          : 'Launch Hours Live on LOWERVIBE',
        body: isNy
          ? 'Lowani mu pulatifomu mumvere nyimbo zatsopano ndi ma albamu amene akutchuka.'
          : 'Midday picks and trending African releases are ready — jump back in and press play.',
      };
    case 'afternoon_groove':
      return {
        title: isNy
          ? 'Nkhani ya Masana · Pitilizani Kumvera'
          : 'Afternoon Reset · Your Mix Is Ready',
        body: isNy
          ? 'Pitilizani kumvera nyimbo zomwe mumakonda ndi mindandanda yatsopano pa LOWERVIBE.'
          : 'Take a break with curated playlists, albums, and rising artists on LOWERVIBE.',
      };
    case 'evening_unwind':
      return {
        title: isNy
          ? 'Madzulo Abwino · Nyimbo za Pumulo'
          : 'Evening Drops on LOWERVIBE',
        body: isNy
          ? 'Madzulo afika — bwererani pa LOWERVIBE mumvere nyimbo za chill ndi soul.'
          : 'Wind down your evening with new community playlists and fresh releases.',
      };
    default:
      return {
        title: isNy
          ? 'Night Session · Nyimbo za Usiku'
          : 'Night Session Synced · LOWERVIBE',
        body: isNy
          ? 'Mndandanda wa usiku wa Afro-Soul ndi chill wakonzedwa mpaka m’mawa.'
          : 'Late-night Afro-Soul and calm grooves are synced for tonight.',
      };
  }
}

async function readCadenceState() {
  try {
    const cache = await caches.open(CACHE_NAME);
    const match = await cache.match(CADENCE_STATE_CACHE_KEY);
    if (!match) return { slots: [], delivered: {} };
    const parsed = await match.json();
    return parsed && typeof parsed === 'object' ? parsed : { slots: [], delivered: {} };
  } catch {
    return { slots: [], delivered: {} };
  }
}

async function writeCadenceState(state) {
  try {
    const cache = await caches.open(CACHE_NAME);
    const resp = new Response(JSON.stringify(state), {
      headers: { 'Content-Type': 'application/json' },
    });
    await cache.put(CADENCE_STATE_CACHE_KEY, resp);
  } catch {}
}

async function deliverScheduledCadenceNotification() {
  try {
    const state = await readCadenceState();
    const now = new Date();
    const dayKey = getLocalDayKey(now);
    const slotId = getCurrentCadenceSlotId(now);
    const deliveryKey = `${dayKey}:${slotId}`;

    const delivered = state.delivered && typeof state.delivered === 'object' ? state.delivered : {};
    if (delivered[deliveryKey]) return;

    const matchedSlot = Array.isArray(state.slots)
      ? state.slots.find((s) => s && s.id === slotId)
      : null;

    const isNy = state.language === 'ny';
    const fallbackCopy = buildDefaultSlotMessage(slotId, isNy);
    const title = (matchedSlot && matchedSlot.title) || fallbackCopy.title;
    const body = (matchedSlot && matchedSlot.message) || fallbackCopy.body;
    const image = (matchedSlot && matchedSlot.artworkUrl) || state.artworkUrl || undefined;
    const url = (matchedSlot && matchedSlot.actionRoute) || '/';

    await self.registration.showNotification(title, {
      body,
      icon: '/icons/pwa-192x192.png',
      badge: '/icons/badge-monochrome.png',
      ...(image ? { image } : {}),
      tag: `lv-cadence-${slotId}`,
      renotify: true,
      vibrate: [140, 50, 140],
      actions: [{ action: 'open', title: isNy ? 'Mverani' : 'Listen' }],
      data: { url },
    });

    const pruned = {};
    const entries = Object.entries(delivered).slice(-14);
    for (const [k, v] of entries) {
      pruned[k] = v;
    }
    pruned[deliveryKey] = Date.now();
    await writeCadenceState({ ...state, delivered: pruned });
  } catch {}
}

self.addEventListener('message', (event) => {
  const payload = event.data;
  if (!payload || typeof payload !== 'object') return;

  if (payload.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (payload.type === 'LOWERVIBE_SYNC_CADENCE' && payload.payload) {
    event.waitUntil(
      (async () => {
        const prev = await readCadenceState();
        const delivered =
          prev.delivered && typeof prev.delivered === 'object' ? { ...prev.delivered } : {};
        if (payload.payload.markSlotDelivered) {
          delivered[payload.payload.markSlotDelivered] = Date.now();
        }
        await writeCadenceState({
          slots: Array.isArray(payload.payload.slots) ? payload.payload.slots : prev.slots || [],
          artworkUrl: payload.payload.artworkUrl || prev.artworkUrl || '',
          language: payload.payload.language || prev.language || 'en',
          delivered,
          syncedAt: Date.now(),
        });
      })()
    );
    return;
  }

  if (payload.type === 'LOWERVIBE_SHOW_STICKY_PLAYER' && payload.payload) {
    const p = payload.payload;
    const isPlaying = Boolean(p.isPlaying);
    const title = p.title || 'LOWERVIBE';
    const artist = p.artist || 'LOWERVIBE Music';
    const lyricSnippet = p.lyricLine ? `♪ ${p.lyricLine}` : '';
    const body = lyricSnippet
      ? `${artist} · ${lyricSnippet}`
      : isPlaying
      ? `${artist} · Playing in background`
      : `${artist} · Tap Play to resume`;

    const actionButtons = isPlaying
      ? [
          { action: 'pause_track', title: '⏸ Pause' },
          { action: 'next_track', title: '⏭ Next' },
        ]
      : [
          { action: 'resume_play', title: '▶ Play' },
          { action: 'next_track', title: '⏭ Next' },
        ];

    event.waitUntil(
      self.registration.showNotification(title, {
        body,
        icon: p.artworkUrl || '/icons/pwa-192x192.png',
        badge: '/icons/badge-monochrome.png',
        tag: 'lv-sticky-player',
        renotify: false,
        silent: true,
        requireInteraction: true,
        actions: actionButtons,
        data: {
          url: `/?lv_resume=play&trackId=${encodeURIComponent(p.trackId || '')}&pos=${Math.floor(
            p.positionSeconds || 0
          )}`,
          stickyPlayer: true,
          trackId: p.trackId || '',
          positionSeconds: Math.floor(p.positionSeconds || 0),
        },
      })
    );
    return;
  }

  if (payload.type === 'LOWERVIBE_CLEAR_STICKY_PLAYER') {
    event.waitUntil(
      self.registration.getNotifications({ tag: 'lv-sticky-player' }).then((list) => {
        list.forEach((n) => n.close());
      })
    );
    return;
  }

  if (payload.type === 'LOWERVIBE_SHOW_NOTIFICATION' && payload.payload) {
    const n = payload.payload;
    event.waitUntil(
      self.registration.showNotification(n.title || 'LOWERVIBE', {
        body: n.body || 'New sounds waiting on LOWERVIBE',
        icon: '/icons/pwa-192x192.png',
        badge: '/icons/badge-monochrome.png',
        ...(n.image ? { image: n.image } : {}),
        tag: n.tag || `lv-${Date.now()}`,
        renotify: true,
        vibrate: [140, 50, 140],
        actions: [{ action: 'open', title: n.actionLabel || 'Listen' }],
        data: { url: n.url || '/' },
      })
    );
  }
});

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'lowervibe-daily-cadence') {
    event.waitUntil(deliverScheduledCadenceNotification());
  }
});

self.addEventListener('sync', (event) => {
  if (event.tag === 'lowervibe-cadence-sync') {
    event.waitUntil(deliverScheduledCadenceNotification());
  }
});

self.addEventListener('push', (event) => {
  if (!event.data) return;

  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    try {
      payload = { notification: { title: 'LOWERVIBE', body: event.data.text() } };
    } catch {
      payload = {};
    }
  }

  const notif = payload.notification || {};
  const data = payload.data || {};
  const title = notif.title || data.title || 'LOWERVIBE';
  const body = notif.body || data.body || 'New update on LOWERVIBE';
  const icon = notif.icon || '/icons/pwa-192x192.png';
  const image = notif.image || data.artworkUrl || undefined;
  const tag = data.tag || notif.tag || 'lowervibe-push';

  let safeUrl = '/';
  const rawUrl = data.url || data.actionRoute || (payload.fcmOptions && payload.fcmOptions.link) || '/';
  try {
    const parsed = new URL(String(rawUrl), self.location.origin);
    if (parsed.origin === self.location.origin) {
      safeUrl = `${parsed.pathname}${parsed.search}${parsed.hash}` || '/';
    }
  } catch {
    safeUrl = '/';
  }

  const options = {
    body,
    icon,
    badge: '/icons/badge-monochrome.png',
    ...(image ? { image } : {}),
    tag,
    renotify: true,
    vibrate: [120, 40, 120],
    actions: [{ action: 'open', title: 'Listen' }],
    data: { url: safeUrl },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  const notifData = event.notification.data || {};
  const isStickyPlayer = Boolean(notifData.stickyPlayer || event.notification.tag === 'lv-sticky-player');
  const action = event.action || '';

  if (!isStickyPlayer) {
    event.notification.close();
  }

  const rawTarget = notifData.url || '/';
  let parsedUrl;
  try {
    parsedUrl = new URL(String(rawTarget), self.location.origin);
    if (parsedUrl.origin !== self.location.origin) {
      parsedUrl = new URL('/', self.location.origin);
    }
  } catch {
    parsedUrl = new URL('/', self.location.origin);
  }

  if (isStickyPlayer) {
    const cmd =
      action === 'next_track' ? 'next' : action === 'pause_track' ? 'pause' : 'play';
    parsedUrl.searchParams.set('lv_resume', cmd);
    if (notifData.trackId) {
      parsedUrl.searchParams.set('trackId', String(notifData.trackId));
    }
    if (typeof notifData.positionSeconds === 'number') {
      parsedUrl.searchParams.set('pos', String(notifData.positionSeconds));
    }
  }

  const fullTargetUrl = parsedUrl.href;
  const relativeTarget = `${parsedUrl.pathname}${parsedUrl.search}${parsedUrl.hash}` || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          if (!isStickyPlayer || action === '') {
            try {
              await client.focus();
            } catch {}
          }
          try {
            if (isStickyPlayer) {
              const cmd =
                action === 'next_track' ? 'next' : action === 'pause_track' ? 'pause' : 'play';
              client.postMessage({
                type: 'LOWERVIBE_MEDIA_COMMAND',
                command: cmd,
                trackId: notifData.trackId || '',
                positionSeconds: notifData.positionSeconds || 0,
              });
            } else {
              client.postMessage({ type: 'LOWERVIBE_NAVIGATE', url: relativeTarget });
            }
            return;
          } catch {
            if ('navigate' in client && typeof client.navigate === 'function') {
              await client.navigate(fullTargetUrl).catch(() => {});
              return;
            }
          }
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(fullTargetUrl);
      }
    })
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  if (event.request.headers.has('range')) return;

  let url;
  try {
    url = new URL(event.request.url);
  } catch {
    return;
  }

  // Never intercept cross-origin traffic, /api/ routes, .well-known, live manifests, internal cadence cache, or Vite dev source imports
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/auth/') ||
    url.pathname.startsWith('/__/auth/') ||
    url.pathname.startsWith('/downloads/') ||
    url.pathname.startsWith('/__lv_device_audio/') ||
    url.pathname.startsWith('/.well-known/') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/@') ||
    url.pathname.startsWith('/node_modules/') ||
    url.pathname === CADENCE_STATE_CACHE_KEY ||
    url.pathname === '/manifest.json' ||
    url.pathname === '/manifest-creator.json' ||
    (url.protocol !== 'http:' && url.protocol !== 'https:')
  ) {
    return;
  }

  // Network-first for navigation requests so deep links & fresh builds work reliably
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const copy = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', copy));
          }
          return networkResponse;
        })
        .catch(async () => {
          const cachedShell =
            (await caches.match('/index.html')) || (await caches.match('/'));
          return cachedShell || Response.error();
        })
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      const fetchPromise = fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const copy = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return networkResponse;
        })
        .catch(() => cachedResponse || Response.error());

      return cachedResponse || fetchPromise;
    })
  );
});
