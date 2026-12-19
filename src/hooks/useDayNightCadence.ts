import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAudio } from '../context/AudioContext';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useNotifications } from '../context/NotificationContext';
import { matchesLocationFilter } from '../data/regions';
import { Track } from '../types';
import { bumpVisitMixSeed, mixTracksForVisit } from '../utils/mixEngine';
import {
  LockscreenCadenceSlot,
  syncLockscreenCadenceSchedule,
} from '../utils/notificationSound';
import { usePlatformSync } from './usePlatformSync';

export type DayNightPhase = 'morning_launch' | 'day_flow' | 'night_session';
export type ComebackSlotId =
  | 'morning_wake'
  | 'launch_hours'
  | 'afternoon_groove'
  | 'evening_unwind'
  | 'night_session';

const MORNING_WAKE_DATE_KEY = 'lv_morning_wake_date_v1';
const NIGHT_SYNC_KEY = 'lv_night_session_sync_key_v1';
const LAST_PHASE_KEY = 'lv_last_cadence_phase_v1';
const LAST_FRESHUP_AT_KEY = 'lv_morning_freshup_at_v1';
const COMEBACK_SLOT_KEY = 'lv_comeback_slot_delivered_v1';
const LAST_ACTIVE_AT_KEY = 'lv_last_active_at_v1';

let inMemoryMorningWakeDay = '';
let inMemoryNightSyncKey = '';
let inMemoryDeliveredSlotKey = '';

export function resolveComebackSlotId(date: Date = new Date()): ComebackSlotId {
  const hm = date.getHours() * 60 + date.getMinutes();
  if (hm >= 300 && hm < 570) return 'morning_wake'; // 05:00 – 09:29
  if (hm >= 570 && hm < 780) return 'launch_hours'; // 09:30 – 12:59
  if (hm >= 780 && hm < 1050) return 'afternoon_groove'; // 13:00 – 17:29
  if (hm >= 1050 && hm < 1200) return 'evening_unwind'; // 17:30 – 19:59
  return 'night_session'; // 20:00 – 04:59
}

export type FlowCardPhase = 'morning' | 'launch' | 'afternoon' | 'night';

export function resolveDayNightPhase(date: Date = new Date()): {
  phase: DayNightPhase;
  flowPhase: FlowCardPhase;
  slotId: ComebackSlotId;
  isEarlyMorningWake: boolean;
  isLaunchHours: boolean;
  dayKey: string;
  nightKey: string;
} {
  const hour = date.getHours();
  const hm = hour * 60 + date.getMinutes();
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const dayKey = `${yyyy}-${mm}-${dd}`;
  const slotId = resolveComebackSlotId(date);

  const isMorningWindow = hm >= 300 && hm < 660; // 05:00 – 10:59
  const isLaunchWindow = hm >= 660 && hm <= 900; // 11:00 AM – 3:00 PM
  const isAfternoonWindow = hm > 900 && hm < 1110; // 3:01 PM – 6:29 PM

  const flowPhase: FlowCardPhase = isMorningWindow
    ? 'morning'
    : isLaunchWindow
    ? 'launch'
    : isAfternoonWindow
    ? 'afternoon'
    : 'night';

  let phase: DayNightPhase = 'day_flow';
  if (hm >= 300 && hm <= 900) {
    phase = 'morning_launch';
  } else if (hm >= 1110 || hm < 300) {
    phase = 'night_session';
  }

  const nightDate = new Date(date);
  if (hour < 5) {
    nightDate.setDate(nightDate.getDate() - 1);
  }
  const ny = nightDate.getFullYear();
  const nm = String(nightDate.getMonth() + 1).padStart(2, '0');
  const nd = String(nightDate.getDate()).padStart(2, '0');
  const nightKey = `${ny}-${nm}-${nd}`;

  return {
    phase,
    flowPhase,
    slotId,
    isEarlyMorningWake: isMorningWindow,
    isLaunchHours: isLaunchWindow,
    dayKey,
    nightKey,
  };
}

function isNightFriendlyTrack(track: Track): boolean {
  const g = (track.genre || '').toLowerCase();
  const m = (track.mood || '').toLowerCase();
  const tags = (track.vibeTags || []).join(' ').toLowerCase();
  const combined = `${g} ${m} ${tags}`;
  if (
    combined.includes('chill') ||
    combined.includes('ambient') ||
    combined.includes('night') ||
    combined.includes('soul') ||
    combined.includes('lofi') ||
    combined.includes('lo-fi') ||
    combined.includes('acoustic') ||
    combined.includes('downtempo') ||
    combined.includes('deep') ||
    combined.includes('calm')
  ) {
    return true;
  }
  return Boolean(track.bpm && track.bpm > 0 && track.bpm <= 104);
}

function isMorningEnergeticTrack(track: Track): boolean {
  const g = (track.genre || '').toLowerCase();
  const m = (track.mood || '').toLowerCase();
  const combined = `${g} ${m}`;
  if (
    combined.includes('afro') ||
    combined.includes('amapiano') ||
    combined.includes('gospel') ||
    combined.includes('pop') ||
    combined.includes('dance') ||
    combined.includes('happy') ||
    combined.includes('uplift')
  ) {
    return true;
  }
  return Boolean(track.bpm && track.bpm >= 95);
}

function buildDailyComebackSlots(params: {
  isNy: boolean;
  firstName?: string;
  countryLabel?: string;
  morningLead?: Track;
  trendingLead?: Track;
  nightLead?: Track;
  resumeLead?: Track;
  followedDrop?: Track;
  playlistCount?: number;
}): LockscreenCadenceSlot[] {
  const {
    isNy,
    firstName,
    countryLabel,
    morningLead,
    trendingLead,
    nightLead,
    resumeLead,
    followedDrop,
    playlistCount = 0,
  } = params;

  const greetingName = firstName ? `${firstName}` : '';
  const mHighlight = morningLead ? `"${morningLead.title}" — ${morningLead.artistName}` : '';
  const tHighlight = trendingLead ? `"${trendingLead.title}" — ${trendingLead.artistName}` : '';
  const nHighlight = nightLead ? `"${nightLead.title}" — ${nightLead.artistName}` : '';
  const rHighlight = resumeLead ? `"${resumeLead.title}" — ${resumeLead.artistName}` : '';
  const fHighlight = followedDrop ? `"${followedDrop.title}" — ${followedDrop.artistName}` : '';
  const regionSuffix = countryLabel && countryLabel !== 'Global' ? ` (${countryLabel})` : '';

  return [
    {
      id: 'morning_wake',
      hour: 7,
      minute: 0,
      title: isNy
        ? greetingName
          ? `M’mawa Wabwino, ${greetingName} · LOWERVIBE`
          : 'M’mawa Wabwino pa LOWERVIBE'
        : greetingName
        ? `Good Morning, ${greetingName} · Start on LOWERVIBE`
        : 'Good Morning · Start on LOWERVIBE',
      message: isNy
        ? fHighlight
          ? `${fHighlight} ndi nyimbo zatsopano zolimbikitsa m’mawa zikukuyembekezerani.`
          : mHighlight
          ? `Dzukani ndi ${mHighlight} ndi nyimbo zatsopano zolimbikitsa m’mawa wanu.`
          : 'Nyimbo zatsopano zam’mawa zakukonzedwerani. Lowani mumvere tsopano!'
        : fHighlight
        ? `${followedDrop!.artistName} has "${followedDrop!.title}" waiting — start your morning with fresh sound.`
        : mHighlight
        ? `Wake up to ${mHighlight} plus fresh morning releases waiting in your mix.`
        : 'Fresh morning sounds and rising releases are ready for your start today.',
      artworkUrl: (followedDrop || morningLead)?.coverArt,
      actionRoute: followedDrop ? `/tracks/${followedDrop.id}` : morningLead ? `/tracks/${morningLead.id}` : '/',
    },
    {
      id: 'launch_hours',
      hour: 10,
      minute: 0,
      title: isNy
        ? `Launch Hours${regionSuffix} · Nyimbo Zikukwera`
        : `Launch Hours${regionSuffix} · Rising Now`,
      message: isNy
        ? tHighlight
          ? `${tHighlight} ikukwera pa tchati. Bwererani mudzamvere ma albamu ndi mindandanda lero!`
          : 'Maola a Launch Hours akuyenda — onani ma albamu ndi mindandanda yatsopano.'
        : tHighlight
        ? `${tHighlight} is climbing today — come back and explore stacked collections & albums.`
        : 'Midday Launch Hours are live — explore stacked playlists and full album packs.',
      artworkUrl: (trendingLead || morningLead)?.coverArt,
      actionRoute: trendingLead ? `/charts?track=${encodeURIComponent(trendingLead.id)}` : '/charts',
    },
    {
      id: 'afternoon_groove',
      hour: 14,
      minute: 30,
      title: isNy
        ? resumeLead
          ? 'Pitilizani Nyimbo Yanu pa LOWERVIBE'
          : 'Masana Abwino · Pitilizani Kumvera'
        : resumeLead
        ? `Pick Up Where You Left Off${greetingName ? `, ${greetingName}` : ''}`
        : 'Afternoon Reset · Press Play Again',
      message: isNy
        ? rHighlight
          ? `Nyimbo yanu ${rHighlight} ikukudikirirani — pitilizani kumvera kapena fufuzani zatsopano.`
          : mHighlight
          ? `Pumulani pang’ono ndi ${mHighlight} pamodzi ndi nyimbo zina pa LOWERVIBE.`
          : 'Bwererani pa LOWERVIBE mumvere mindandanda ya masana ndi ma albamu atsopano.'
        : rHighlight
        ? `Finish listening to ${rHighlight} or jump into ${playlistCount > 0 ? `${playlistCount} live collections` : 'fresh afternoon picks'}.`
        : mHighlight
        ? `Take a breather with ${mHighlight} and your afternoon discovery queue.`
        : 'Your afternoon groove is ready — jump back in and press play.',
      artworkUrl: (resumeLead || morningLead || trendingLead)?.coverArt,
      actionRoute: resumeLead ? `/tracks/${resumeLead.id}` : '/discover',
    },
    {
      id: 'evening_unwind',
      hour: 18,
      minute: 0,
      title: isNy ? 'Madzulo Abwino · Zosonkhanitsa Zatsopano' : 'Evening Mix Ready on LOWERVIBE',
      message: isNy
        ? tHighlight
          ? `Madzulo ano mverani ${tHighlight} ndi zosonkhanitsa za omvera anzathu.`
          : 'Nyimbo zamadzulo ndi mindandanda yatsopano zikukuyembekezerani.'
        : tHighlight
        ? `Catch ${tHighlight} and community collections before tonight’s Night Session.`
        : 'Evening playlists and fresh independent tracks are waiting for your commute home.',
      artworkUrl: (trendingLead || nightLead)?.coverArt,
      actionRoute: '/library?tab=playlists',
    },
    {
      id: 'night_session',
      hour: 20,
      minute: 30,
      title: isNy ? 'Night Session · Nyimbo Zofewa za Usiku' : 'Night Session Synced · Wind Down',
      message: isNy
        ? nHighlight
          ? `Usiku uno mverani ${nHighlight} — nyimbo zopumula mpaka m’mawa.`
          : 'Night Session yakonzedwa ndi nyimbo zofewa za Afro-Soul ndi chill.'
        : nHighlight
        ? `Night Session is live with ${nHighlight} — relax until Morning Freshup at 05:00.`
        : 'Late-night chill, Afro-Soul, and ambient tracks are synced for tonight.',
      artworkUrl: (nightLead || trendingLead)?.coverArt,
      actionRoute: nightLead ? `/tracks/${nightLead.id}` : '/',
    },
  ];
}

export function useDayNightCadence() {
  const { tracks, albums, playlists, playHistory, selectedCountry } = useAudio();
  const { currentUser } = useAuth();
  const { language } = useLanguage();
  const { pushLocalNotification } = useNotifications();
  const { syncWholePlatform, isSyncing } = usePlatformSync();
  const isNy = language === 'ny';

  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [cadenceSeed, setCadenceSeed] = useState<number>(() => Date.now() % 999983);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission>(
    () =>
      typeof window !== 'undefined' && 'Notification' in window
        ? Notification.permission
        : 'default'
  );
  const [lastSyncLabel, setLastSyncLabel] = useState<string | null>(() => {
    try {
      return localStorage.getItem(LAST_FRESHUP_AT_KEY);
    } catch {
      return null;
    }
  });
  const bootEvaluatedRef = useRef(false);

  // Sync local clock on minute ticks and detect long comeback gaps when unlocking phone / returning to tab
  useEffect(() => {
    try {
      const prev = Number(localStorage.getItem(LAST_ACTIVE_AT_KEY) || '0');
      const now = Date.now();
      if (!prev || now - prev > 120_000) {
        localStorage.setItem(LAST_ACTIVE_AT_KEY, String(now));
      }
    } catch {}

    const id = window.setInterval(() => {
      setNowTick(Date.now());
    }, 30_000);
    const onResume = () => {
      if (document.visibilityState === 'visible') {
        const now = Date.now();
        setNowTick(now);
        if ('Notification' in window) {
          setNotificationPermission(Notification.permission);
        }
        try {
          localStorage.setItem(LAST_ACTIVE_AT_KEY, String(now));
        } catch {}
      }
    };
    document.addEventListener('visibilitychange', onResume);
    window.addEventListener('focus', onResume);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onResume);
      window.removeEventListener('focus', onResume);
    };
  }, []);

  const currentWindow = useMemo(() => resolveDayNightPhase(new Date(nowTick)), [nowTick]);

  const publicTracks = useMemo(
    () => tracks.filter((t) => !t.isDraft && !t.isDeranked),
    [tracks]
  );

  const nightSessionTracks = useMemo(() => {
    if (publicTracks.length === 0) return [];
    const matching = publicTracks.filter(isNightFriendlyTrack);
    const others = publicTracks.filter((t) => !isNightFriendlyTrack(t));
    const ordered = [
      ...mixTracksForVisit(matching, cadenceSeed, { salt: 201 }),
      ...mixTracksForVisit(others, cadenceSeed, { salt: 202 }),
    ];
    return ordered.slice(0, 12);
  }, [publicTracks, cadenceSeed]);

  const morningFreshupTracks = useMemo(() => {
    if (publicTracks.length === 0) return [];
    const matching = publicTracks.filter(isMorningEnergeticTrack);
    const others = publicTracks.filter((t) => !isMorningEnergeticTrack(t));
    const ordered = [
      ...mixTracksForVisit(matching, cadenceSeed, { salt: 105 }),
      ...mixTracksForVisit(others, cadenceSeed, { salt: 106 }),
    ];
    return ordered.slice(0, 12);
  }, [publicTracks, cadenceSeed]);

  const trendingLeadTrack = useMemo(() => {
    if (publicTracks.length === 0) return undefined;
    const regionPool =
      selectedCountry && selectedCountry !== 'Global'
        ? publicTracks.filter((tr) => matchesLocationFilter(tr.region, selectedCountry))
        : publicTracks;
    const pool = regionPool.length > 0 ? regionPool : publicTracks;
    return [...pool].sort((a, b) => (b.plays || 0) - (a.plays || 0))[0];
  }, [publicTracks, selectedCountry]);

  const unfinishedResumeTrack = useMemo(() => {
    if (playHistory.length === 0 || publicTracks.length === 0) return undefined;
    const publicMap = new Map(publicTracks.map((tr) => [tr.id, tr]));
    for (const entry of playHistory) {
      const live = publicMap.get(entry.trackId);
      if (!live) continue;
      const dur = live.durationSeconds || live.metadata?.Duration || 0;
      if (!entry.completed && (!dur || entry.listenedDurationSeconds < dur * 0.85)) {
        return live;
      }
    }
    return publicMap.get(playHistory[0]?.trackId);
  }, [playHistory, publicTracks]);

  const followedLatestTrack = useMemo(() => {
    const followingSet = new Set(currentUser?.followingArtistIds || []);
    if (followingSet.size === 0) return undefined;
    return [...publicTracks]
      .filter((tr) => followingSet.has(tr.artistId))
      .sort(
        (a, b) =>
          new Date(b.releaseDate || b.createdAt || 0).getTime() -
          new Date(a.releaseDate || a.createdAt || 0).getTime()
      )[0];
  }, [currentUser?.followingArtistIds, publicTracks]);

  const dailySlots = useMemo(() => {
    const firstName = (currentUser?.name || '').trim().split(/\s+/)[0] || undefined;
    return buildDailyComebackSlots({
      isNy,
      firstName,
      countryLabel: selectedCountry,
      morningLead: morningFreshupTracks[0] || publicTracks[0],
      trendingLead: trendingLeadTrack || publicTracks[0],
      nightLead: nightSessionTracks[0] || publicTracks[0],
      resumeLead: unfinishedResumeTrack,
      followedDrop: followedLatestTrack,
      playlistCount: playlists.filter((p) => p.isPublic !== false).length + albums.filter((a) => !a.isDraft).length,
    });
  }, [
    albums,
    currentUser?.name,
    followedLatestTrack,
    isNy,
    morningFreshupTracks,
    nightSessionTracks,
    playlists,
    publicTracks,
    selectedCountry,
    trendingLeadTrack,
    unfinishedResumeTrack,
  ]);

  const activeSessionTracks =
    currentWindow.phase === 'night_session' ? nightSessionTracks : morningFreshupTracks;

  // Keep Service Worker cadence schedule synced so lock-screen alerts run in background
  useEffect(() => {
    if (publicTracks.length === 0) return;
    const { dayKey, slotId } = currentWindow;
    void syncLockscreenCadenceSchedule({
      slots: dailySlots,
      artworkUrl: activeSessionTracks[0]?.coverArt || publicTracks[0]?.coverArt,
      language,
      markSlotDelivered:
        inMemoryDeliveredSlotKey === `${dayKey}:${slotId}` ? `${dayKey}:${slotId}` : undefined,
    });
  }, [activeSessionTracks, currentWindow, dailySlots, language, publicTracks]);

  const deliverComebackSlotNotification = useCallback(
    (slotId: ComebackSlotId, options?: { force?: boolean; showBanner?: boolean }) => {
      const { dayKey } = resolveDayNightPhase(new Date());
      const slotToken = `${dayKey}:${slotId}`;

      if (!options?.force) {
        if (inMemoryDeliveredSlotKey === slotToken) return false;
        try {
          if (localStorage.getItem(COMEBACK_SLOT_KEY) === slotToken) {
            inMemoryDeliveredSlotKey = slotToken;
            return false;
          }
          localStorage.setItem(COMEBACK_SLOT_KEY, slotToken);
        } catch {}
      }
      inMemoryDeliveredSlotKey = slotToken;

      const slot = dailySlots.find((s) => s.id === slotId) || dailySlots[0];
      if (!slot) return false;

      pushLocalNotification({
        id: `local-cadence-${slotId}-${dayKey}`,
        type: slotId === 'night_session' ? 'playlist_update' : 'platform_announcement',
        title: slot.title,
        message: slot.message,
        artworkUrl: slot.artworkUrl || publicTracks[0]?.coverArt,
        actionLabel: isNy ? 'Mverani Tsopano' : 'Open & Play',
        actionRoute: slot.actionRoute || '/',
        showBanner: options?.showBanner !== false,
        triggerDevicePush: true,
      });

      void syncLockscreenCadenceSchedule({
        slots: dailySlots,
        artworkUrl: slot.artworkUrl || publicTracks[0]?.coverArt,
        language,
        markSlotDelivered: slotToken,
      });

      return true;
    },
    [dailySlots, isNy, language, publicTracks, pushLocalNotification]
  );

  const fireMorningWakeNotification = useCallback(
    (force = false) => {
      const { dayKey, slotId } = resolveDayNightPhase(new Date());
      if (!force) {
        if (inMemoryMorningWakeDay === dayKey) return false;
        inMemoryMorningWakeDay = dayKey;
        try {
          if (localStorage.getItem(MORNING_WAKE_DATE_KEY) === dayKey) return false;
          localStorage.setItem(MORNING_WAKE_DATE_KEY, dayKey);
        } catch {}
      } else {
        inMemoryMorningWakeDay = dayKey;
      }

      const targetSlot: ComebackSlotId =
        slotId === 'night_session' ? 'morning_wake' : slotId;
      return deliverComebackSlotNotification(targetSlot, {
        force: true,
        showBanner: true,
      });
    },
    [deliverComebackSlotNotification]
  );

  const enableLockscreenAlerts = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return { granted: false, status: 'unsupported' as const };
    }
    let perm = Notification.permission;
    if (perm === 'default') {
      try {
        perm = await Notification.requestPermission();
      } catch {}
    }
    setNotificationPermission(perm);

    if (perm === 'granted') {
      const { slotId } = resolveDayNightPhase(new Date());
      await syncLockscreenCadenceSchedule({
        slots: dailySlots,
        artworkUrl: activeSessionTracks[0]?.coverArt || publicTracks[0]?.coverArt,
        language,
      });
      deliverComebackSlotNotification(slotId, { force: true, showBanner: true });
      return { granted: true, status: 'granted' as const };
    }
    return { granted: false, status: perm };
  }, [
    activeSessionTracks,
    dailySlots,
    deliverComebackSlotNotification,
    language,
    publicTracks,
  ]);

  const runNightSessionSync = useCallback(
    async (options?: { manual?: boolean; notify?: boolean }) => {
      const { nightKey } = resolveDayNightPhase(new Date());
      if (!options?.manual) {
        if (inMemoryNightSyncKey === nightKey) return;
        inMemoryNightSyncKey = nightKey;
        try {
          if (localStorage.getItem(NIGHT_SYNC_KEY) === nightKey) return;
          localStorage.setItem(NIGHT_SYNC_KEY, nightKey);
        } catch {}
      } else {
        inMemoryNightSyncKey = nightKey;
      }

      const nextSeed = bumpVisitMixSeed();
      setCadenceSeed(nextSeed);
      const stamp = new Date().toISOString();
      setLastSyncLabel(stamp);
      try {
        localStorage.setItem(LAST_FRESHUP_AT_KEY, stamp);
      } catch {}

      if (options?.manual) {
        await syncWholePlatform({ reason: 'button' });
      }

      if (options?.notify !== false) {
        deliverComebackSlotNotification('night_session', {
          force: Boolean(options?.manual),
          showBanner: Boolean(options?.manual),
        });
      }
    },
    [deliverComebackSlotNotification, syncWholePlatform]
  );

  const runMorningFreshupSync = useCallback(
    async (options?: { manual?: boolean; notifyWake?: boolean }) => {
      const nextSeed = bumpVisitMixSeed();
      setCadenceSeed(nextSeed);
      const stamp = new Date().toISOString();
      setLastSyncLabel(stamp);
      try {
        localStorage.setItem(LAST_FRESHUP_AT_KEY, stamp);
      } catch {}

      if (options?.manual) {
        await syncWholePlatform({ reason: 'button' });
      }

      if (options?.notifyWake !== false) {
        fireMorningWakeNotification(Boolean(options?.manual));
      }
    },
    [fireMorningWakeNotification, syncWholePlatform]
  );

  // Automatic Morning-to-Night comeback slot evaluator + Night -> Morning rollover
  useEffect(() => {
    if (publicTracks.length === 0) return;

    const { phase, slotId, dayKey, nightKey } = currentWindow;
    let prevPhase: string | null = null;
    try {
      prevPhase = localStorage.getItem(LAST_PHASE_KEY);
      localStorage.setItem(LAST_PHASE_KEY, phase);
    } catch {}

    // Rollover when night finishes -> Morning Freshup & Launch Hours
    if (prevPhase === 'night_session' && phase === 'morning_launch') {
      void runMorningFreshupSync({ manual: false, notifyWake: true });
      bootEvaluatedRef.current = true;
      return;
    }

    if (phase === 'night_session') {
      try {
        if (inMemoryNightSyncKey !== nightKey && localStorage.getItem(NIGHT_SYNC_KEY) !== nightKey) {
          void runNightSessionSync({ manual: false, notify: true });
        } else {
          deliverComebackSlotNotification('night_session', {
            force: false,
            showBanner: false,
          });
        }
      } catch {}
    } else {
      // Morning Wake -> Launch Hours -> Afternoon Groove -> Evening Unwind automatic notifications
      const slotToken = `${dayKey}:${slotId}`;
      let alreadyDelivered = inMemoryDeliveredSlotKey === slotToken;
      if (!alreadyDelivered) {
        try {
          alreadyDelivered = localStorage.getItem(COMEBACK_SLOT_KEY) === slotToken;
        } catch {}
      }
      if (!alreadyDelivered) {
        if (phase === 'morning_launch' && localStorage.getItem(MORNING_WAKE_DATE_KEY) !== dayKey) {
          void runMorningFreshupSync({ manual: false, notifyWake: true });
        } else {
          deliverComebackSlotNotification(slotId, {
            force: false,
            showBanner: true,
          });
        }
      }
    }

    bootEvaluatedRef.current = true;
  }, [
    currentWindow,
    deliverComebackSlotNotification,
    publicTracks.length,
    runMorningFreshupSync,
    runNightSessionSync,
  ]);

  return {
    phase: currentWindow.phase,
    flowPhase: currentWindow.flowPhase,
    slotId: currentWindow.slotId,
    isEarlyMorningWake: currentWindow.isEarlyMorningWake,
    isLaunchHours: currentWindow.isLaunchHours,
    isNightSession: currentWindow.flowPhase === 'night',
    activeSessionTracks,
    morningFreshupTracks,
    nightSessionTracks,
    dailySlots,
    notificationPermission,
    isCadenceSyncing: isSyncing,
    lastSyncLabel,
    runMorningFreshupSync,
    runNightSessionSync,
    fireMorningWakeNotification,
    enableLockscreenAlerts,
  };
}
