import React, { createContext, useContext, useEffect, useState } from 'react';

export type Language = 'en';

export interface LanguageOption {
  code: Language;
  label: string;
  native: string;
}

export const LANGUAGES: LanguageOption[] = [
  { code: 'en', label: 'English', native: 'English' },
];

const TRANSLATIONS: Record<Language, Record<string, string>> = {
  en: {
    // Core Navigation
    home: 'Home',
    search: 'Search',
    library: 'Library',
    upload: 'Upload',
    profile: 'Profile',
    explore: 'Explore',
    trending: 'Trending',
    new_albums: 'New Releases',
    artists: 'Artists',
    history: 'History',
    playlists: 'Playlists',
    share_as_artist: 'Upload Music',
    search_placeholder: 'Search songs, artists, or playlists...',
    install_app: 'Install App',
    creator_app: 'Creator App',
    artist_creator: 'Artist Creator',
    sign_in: 'Sign in',
    create_account: 'Create account',
    all: 'All',
    cancel: 'Cancel',
    close: 'Close',
    save: 'Save',
    saving: 'Saving...',
    back: 'Back',
    next: 'Next',
    share: 'Share',
    follow: 'Follow',
    following: 'Following',
    unfollow: 'Unfollow',
    like: 'Like',
    unlike: 'Unlike',
    download: 'Download',
    downloaded: 'Downloaded',
    play_all: 'Play all',
    see_all: 'See all',
    verified: 'Verified',
    song_singular: 'song',
    song_plural: 'songs',
    play_singular: 'play',
    play_plural: 'plays',
    like_singular: 'like',
    like_plural: 'likes',
    follower_singular: 'follower',
    follower_plural: 'followers',
    listener: 'Listener',
    artist: 'Artist',
    admin: 'Admin',

    // Header & Notifications
    notifications: 'Notifications',
    unread_count: '{count} unread',
    all_caught_up: 'All caught up',
    total_count: '{count} total',
    mark_all_read: 'Mark all read',
    enable_alerts_banner: 'Enable device sound & OS alerts for releases & admin updates',
    enable: 'Enable',
    notif_tab_all: 'All',
    notif_tab_unread: 'Unread',
    notif_tab_updates: 'Updates',
    no_unread_notifs: 'No unread notifications',
    no_updates_yet: 'No updates yet',
    no_notifs_yet: 'No notifications yet',
    no_unread_desc: 'You have read all incoming creator and account activity.',
    no_notifs_desc: 'Studio approvals, upload updates, and releases appear here.',
    open_artist_creator: 'Open Artist Creator →',
    view_artist: 'View Artist →',
    open_arrow: 'Open →',
    just_now: 'Just now',
    minutes_ago: '{count}m ago',
    hours_ago: '{count}h ago',
    active_alerts: 'Active platform alerts',
    mark_read: 'Mark read',
    listening_session_label: 'Listening wellness',
    break_prompt_title: 'Time for a short listening break',
    break_prompt_body: 'You have been listening continuously for {duration}. Rest your ears for a few minutes and grab some water when you are ready.',
    take_short_break: 'Take a break',
    continue_listening_btn: 'Keep listening',
    break_taken_toast: 'Playback paused — enjoy a short break.',

    // Home & Discovery
    music_feed_for: 'Music feed for {country}',
    liked_count_short: '{count} liked',
    following_count_short: '{count} following',
    recently_played_count_short: '{count} recently played',
    play_mix: 'Play mix',
    shuffling_tracks: 'Shuffling tracks',
    playing_top_mix: 'Playing top mix',
    resume_song: 'Resume song',
    time_left: '{time} left',
    spotlight_suffix: '{genre} spotlight',
    top_genre_playing: 'Top {genre} songs playing right now',
    public_playlists: 'Public playlists',
    public_playlists_sub: 'Listener-made collections ready to stream',
    picked_for_genres: 'Picked for your genres',
    based_on_genres: 'Based on {genres}',
    recommended_for_you: 'Recommended for you',
    recommended_for_you_sub: 'Fresh mix of real songs refreshed on every visit',
    mix_again: 'Remix',
    daily_mix: 'Daily Mix',
    daily_mix_sub: 'Built from genres you listen to',
    artists_to_follow: 'Artists to follow',
    artists_to_follow_sub: 'Independent creators releasing on LOWERVIBE',
    because_you_played: 'Because you played {title}',
    similar_genre_sound: 'Similar genre and sound',
    from_followed_artists: 'From artists you follow',
    latest_followed_sub: 'Latest songs from creators in your list',
    trending_in_country: 'Trending in {country}',
    most_played_country: 'Most played tracks from {country}',
    could_not_load_music: 'Could not load music',
    try_again: 'Try again',
    no_songs_yet: 'No songs uploaded yet',
    no_songs_yet_sub: 'Share the first track on LOWERVIBE and listeners can stream it right away.',
    upload_a_song: 'Upload a song',
    continue_listening: 'Continue listening',
    featured_releases: 'New Releases',
    all_vibes: 'All Songs',
    vibe_frequencies: 'Browse by Genre',
    vibe_subheading: 'Explore independent sounds from every corner of the world',
    submit_as_artist: 'Become an Artist',

    // Categorized Releases (AllTracksSection)
    explore_by_category: 'Explore by Category',
    explore_by_category_sub: 'Browse songs grouped by sound so every genre is easy to open',
    genre_tracks_title: '{genre} tracks',
    tap_track_to_listen: 'Tap any track or category to start listening',
    tab_categories: 'Categories',
    tab_charts: 'Charts',
    tab_most_played: 'Most played',
    tab_newest: 'Newest',
    show_all_categories: 'All categories',
    nothing_matches_filter: 'Nothing matches this filter',
    try_another_filter: 'Try picking another filter or category above.',
    show_more_songs: 'Show {count} more',
    added_to_liked: 'Added to Liked songs',
    removed_from_liked: 'Removed from Liked songs',
    playing_next_toast: 'Playing "{title}" next',
    play_next: 'Play next',
    plays_count: '{count} plays',
    songs_count_label: '{count} songs',

    // Hero, New Releases, Top Ten & Vibe Trends
    featured_pick: 'Featured Pick',
    play_now: 'Play now',
    view_artist_btn: 'Artist page',
    track_details: 'Track details',
    new_releases_title: 'New Releases',
    new_releases_sub: 'Fresh songs just added to LOWERVIBE',
    top_ten_title: 'Top Charts',
    top_ten_sub: 'Most streamed songs right now',

    // Player & Fullscreen Player
    now_playing: 'Now Playing',
    play: 'Play',
    pause: 'Pause',
    previous: 'Previous',
    next_track: 'Next',
    repeat: 'Repeat',
    repeat_one: 'Repeat 1',
    repeat_all: 'Repeat all',
    shuffle: 'Shuffle',
    sleep_timer: 'Sleep Timer',
    up_next: 'Up Next',
    lyrics: 'Lyrics',
    expand_lyrics: 'Expand Lyrics',
    collapse_lyrics: 'Collapse Lyrics',
    synced_lyrics: 'Synced Lyrics',
    loading_lyrics: 'Finding synced lyrics...',
    sync_to_playing: 'Sync to current line',
    no_lyrics_yet: 'No synced lyrics available for this song yet.',
    story_behind_song: 'Story behind this song',
    audio_quality: 'Audio quality',
    equalizer: 'Equalizer',
    close_player: 'Close player',
    expand_player: 'Expand player',
    add_to_playlist: 'Add to playlist',
    queue_empty: 'Queue is empty',
    timer_off: 'Off',
    timer_minutes: '{min} min',
    timer_end_of_track: 'End of track',

    // Footer & Cookie & Mobile CTA
    footer_tagline: 'Independent music streaming from artists all over the world. Built for listeners and creators everywhere.',
    footer_explore: 'Explore',
    footer_search_music: 'Search music',
    footer_your_library: 'Your Library',
    footer_artists: 'Artists',
    footer_your_profile: 'Your Profile',
    footer_legal: 'Legal',
    footer_terms: 'Terms of Service',
    footer_privacy: 'Privacy Policy',
    footer_copyright: 'Copyright & Takedown',
    footer_contact: 'Contact',
    footer_language: 'Language',
    footer_built_by: 'Built by brownjnr',
    cookie_notice: 'LOWERVIBE uses essential storage for audio playback and offline saves, plus optional analytics to improve music discovery.',
    cookie_essential: 'Essential only',
    cookie_accept_all: 'Accept all',
    sticky_cta_title: 'Join LOWERVIBE free',
    sticky_cta_sub: 'Save songs, create playlists & count real plays',

    // Install Prompt & Offline
    install_headline: 'Install LOWERVIBE on your device',
    install_body: 'Get faster access, smooth background playback, and offline listening.',
    install_creator_headline: 'Install LOWERVIBE Creator',
    install_creator_body: 'Open your Artist Studio straight from your home screen.',
    install_button: 'Install app',
    maybe_later: 'Not now',
    offline_banner: 'You are offline — downloaded songs in Library remain playable.',
    online_restored: 'Back online',

    // Share, Modals & Onboarding
    share_title: 'Share {name}',
    copy_link: 'Copy link',
    link_copied: 'Link copied!',
    share_via: 'Share via device',
    open_artist_profile: 'Open Artist Profile',
    artist_gate_title: 'Become an approved creator',
    artist_gate_body: 'Upload tracks, view analytics, and earn from real global streams once approved.',
    apply_in_studio: 'Apply in Artist Creator',
    celebration_title: 'Welcome to LOWERVIBE Creator!',
    celebration_body: 'Your artist account {name} is approved. Open Studio to upload your first song and install the Creator app.',
    go_to_studio: 'Open Artist Creator',
    add_to_playlist_title: 'Save to playlist',
    create_playlist: 'Create new playlist',
    playlist_name_placeholder: 'Playlist name...',
    make_public: 'Public playlist',
    onboarding_title: 'Tailor your sound',
    onboarding_subtitle: 'Pick your details so LOWERVIBE recommends music you will enjoy.',
    onboarding_finish: 'Start listening',
    tour_skip: 'Skip tour',
    tour_next: 'Next',
    tour_done: 'Got it!',

    // Discover, Library, Search, Artists, Track/Artist Public Pages
    discover_title: 'Discover Music',
    discover_subtitle: 'Filter by genre, mood, country, or tempo',
    all_genres: 'All genres',
    all_moods: 'All moods',
    all_countries: 'All countries',
    sort_by: 'Sort by',
    sort_trending: 'Trending',
    sort_newest: 'Newest',
    sort_most_liked: 'Most liked',
    load_more_songs: 'Load more songs ({count} remaining)',
    loading_more_songs: 'Loading more songs...',
    library_title: 'Your Library',
    library_liked: 'Liked',
    library_offline: 'Offline',
    library_following: 'Following',
    library_playlists: 'Playlists',
    library_history: 'History',
    artists_roster_title: 'Artists on LOWERVIBE',
    artists_roster_sub: 'Independent musicians sharing original sounds',
    search_title: 'Search LOWERVIBE',
    search_empty_prompt: 'Type a song title, artist name, genre, or lyric',
    no_results_found: 'No matching results found',
    artist_songs: 'Songs',
    artist_popular: 'Popular tracks',
    artist_about: 'About',
    play_count_note_guest: 'Previewing free — sign in to save likes and count official plays.',

    // Settings & Profile
    settings: 'Settings',
    appearance: 'Appearance',
    appearance_language: 'Appearance & Language',
    language: 'Language',
    playback: 'Playback',
    data_storage: 'Data & Storage',
    privacy: 'Privacy',
    privacy_safety: 'Privacy & Safety',
    creator: 'Creator',
    creator_tools: 'Creator Tools',
    support_about: 'Support & About',
    account: 'Account',
    sign_out: 'Sign out',
    saved: 'Saved',
    edit_profile: 'Edit profile',
    close_editor: 'Close editor',
    share_profile: 'Share profile',
    view_public_profile: 'View public profile',
    browsing_as_guest: 'You are browsing as a guest',
    sign_in_profile: 'Sign in to your profile',
    guest_profile_sub: 'Save liked songs, create playlists, follow artists worldwide, or upload your music.',
    followers: 'Followers',
    playlists_label: 'Playlists',

    // Auth Portal
    auth_sign_in_tab: 'Sign in',
    auth_sign_up_tab: 'Create account',
    auth_continue_guest: 'Continue listening as guest',
    auth_forgot_password: 'Forgot password?',
    auth_continue_google: 'Continue with Google',
    auth_email_or_username: 'Email or @username',
    auth_password: 'Password',
    auth_remember_device: 'Keep me signed in on this device',

    // Studio / Artist Creator
    studio_signin_title: 'Sign in to open Studio',
    studio_signin_sub: 'Upload tracks, track plays, and manage earnings from one place.',
    studio_pending_badge: 'Application under review',
    studio_pending_title: 'Please wait for artist approval',
    studio_pending_sub: 'We received your creator submission. Our team reviews every artist profile to keep LOWERVIBE authentic — you will get a notification here as soon as your Studio unlocks.',
    studio_apply_title: 'Apply for Creator Studio',
    studio_reapply_title: 'Update & resubmit artist profile',
    studio_apply_sub: 'Submit your artist details for quick review and unlock music uploads.',
    studio_submit_btn: 'Submit for artist',
    studio_submitting: 'Submitting...',
    studio_tab_overview: 'Overview',
    studio_tab_upload: 'Upload',
    studio_tab_tracks: 'Tracks ({count})',
    studio_tab_analytics: 'Analytics',
    studio_tab_monetization: 'Monetization',
    studio_tab_withdrawals: 'Withdrawals',
    studio_published_songs: 'Published songs',
    studio_real_plays: 'Real plays',
    studio_track_likes: 'Track likes',
    studio_total_earnings: 'Total Earnings',
    studio_back_home: 'Back to Home',
    studio_go_profile: 'Go to Profile',

    // Major Upgrade: Search, Home, Banners, Moderation, About
    search_no_match: 'Nothing matched your search yet.',
    search_suggestions_heading: 'Try exploring these genres, artists, or popular searches',
    clear_history: 'Clear history',
    recently_played_title: 'Recently Played',
    recently_played_sub: 'Tracks from your recent listening sessions',
    trending_in_malawi: 'Trending in Malawi',
    trending_in_malawi_sub: 'Most played Malawian tracks right now',
    regional_africa_title: 'Global Regional Discovery',
    regional_africa_sub: 'Fresh sounds across Africa, Americas, Europe, Asia, Middle East, and Oceania',
    popular_music_title: 'Popular Music',
    popular_music_sub: 'Most streamed tracks across LOWERVIBE',
    featured_playlists_title: 'Featured Playlists',
    footer_about: 'About LOWERVIBE',
    about_title: 'About LOWERVIBE',
    about_subtitle: 'Independent global music streaming built for artists and listeners all over the world.',
    banner_dismiss: 'Dismiss',
    banner_retry: 'Retry upload',
    banner_essential_badge: 'Account & Service',
    banner_promo_badge: 'Discovery',
    reduced_motion_label: 'Reduce animations',
    reduced_motion_desc: 'Minimize motion and transitions for faster performance on low-end devices',
    comments_disabled: 'Comments are turned off for this release.',
    report_comment: 'Report comment',
    delete_comment: 'Delete comment',

    // FCM Push, Audio Quality & Offline Batch Sync
    fcm_push_title: 'Lock-Screen Push Notifications (FCM)',
    fcm_push_active: 'Lock-screen alerts active',
    fcm_push_enable: 'Enable Lock-Screen Push',
    fcm_push_disable: 'Pause Push on This Device',
    fcm_push_missing_vapid: 'Set VITE_FIREBASE_VAPID_KEY to activate closed-app Web Push.',
    fcm_push_blocked: 'Notifications are blocked in your browser settings.',
    fcm_push_syncing: 'Connecting push token...',
    quality_auto_desc: 'Adapts between 96 kbps and 320 kbps',
    quality_saver_96: 'Data Saver · 96 kbps',
    quality_high_320: 'High · 320 kbps',
    data_saver_toggle: 'Mobile Data Saver (96 kbps)',
    switched_quality_toast: 'Audio quality set to {quality}',
    save_playlist_offline: 'Save playlist offline',
    sync_remaining_offline: 'Sync {count} offline',
    playlist_saved_offline: 'Saved offline',
    save_releases_offline: 'Save releases offline',
    releases_saved_offline: 'Releases saved',
    remove_offline_batch: 'Remove offline',
    syncing_offline_progress: 'Saving offline {completed}/{total}',

    // Opening 6-second Experience
    intro_skip: 'Start listening',
    intro_tagline: 'Independent Global Music',
    intro_direct_artists: 'Direct to artists · Built for offline listening',
    intro_now_streaming: 'Trending right now',
    intro_offline_ready: 'Offline library ready',
    intro_ready_to_listen: 'Your sound is ready',
    intro_vibe_1_title: 'Afro-Soul Sunrise',
    intro_vibe_1_sub: 'Warm acoustic melodies & fresh independent voices',
    intro_vibe_2_title: 'Global Bassline',
    intro_vibe_2_sub: 'Trap, Dancehall & street-level energy',
    intro_vibe_3_title: 'Sunset Frequencies',
    intro_vibe_3_sub: 'Amapiano log drums & sunlit grooves',
    intro_vibe_4_title: 'Creator Studio',
    intro_vibe_4_sub: 'Independent creators, direct to every listener',
    intro_vibe_5_title: 'Worldwide Pulse',
    intro_vibe_5_sub: 'Sound moving from Malawi to listeners worldwide',
    intro_vibe_6_title: 'After-Hours Echo',
    intro_vibe_6_sub: 'R&B, chill sessions & late-night replay',

    // Founder & Booking Page (brownjnr)
    founder_nav_title: 'Founder & Developer',
    founder_role_line: 'Founder, Owner & Lead Developer at LOWERVIBE Media House',
    founder_bio_default:
      'John Innocent George, widely known as brownjnr, is the 18-year-old Malawian software developer and founder behind LOWERVIBE Media House. Born in Nsanje Boma, TA Ngabu and educated at Chekerere Community Day Secondary School, he builds mobile-first streaming technology that puts independent artists in Malawi and all over the world in direct control of their music, listeners, and revenue.',
    founder_book_cta: 'Book John (brownjnr)',
    founder_upload_photo: 'Upload profile photo',
    founder_uploading_photo: 'Uploading photo...',
    founder_photo_saved: 'Founder profile photo updated.',
    booking_section_title: 'Book John Innocent George',
    booking_section_sub:
      'Need web or mobile app engineering, music platform partnerships, artist release campaigns, or event collaboration? Send a direct booking request.',
    booking_submit_btn: 'Send booking request',
    booking_submitting: 'Submitting request...',
    booking_success_title: 'Booking request received',
    booking_success_body:
      'Thank you. Your booking reference has been logged directly for John Innocent George (brownjnr). Expect a reply via email or phone.',
    footer_founder_link: 'John Innocent George (brownjnr)',
    founder_socials_heading: 'Connect with brownjnr',
    founder_edit_socials: 'Edit social links',
    founder_no_socials_owner:
      'Tap "Edit social links" above to add your official Facebook, Instagram, TikTok, YouTube, WhatsApp, GitHub, or X profile URLs.',
    founder_engineering_heading: 'Built from Nsanje Boma for the world',
    founder_booking_steps_title: 'Direct Booking & Inquiries',
    founder_biography_heading: 'Professional Biography',
    founder_personal_mission_heading: 'Personal Mission',
    founder_age_dob_label: 'Age & Date of Birth',
    founder_birth_location_label: 'Birth Location',
    founder_education_label: 'Educational Background',
    founder_skills_heading: 'Skills & Expertise',
    founder_skills_sub: 'Core engineering stack and music-tech leadership capabilities',
    founder_skills_technical: 'Technical Engineering',
    founder_skills_professional: 'Professional & Leadership',
    founder_skills_all: 'All Skills',
    founder_edit_skills: 'Edit skills',

    // Albums & EPs
    album_release_type: 'Release Type',
    album_single_track_mode: 'Single Track',
    album_multi_track_mode: 'Album / EP',
    albums_and_eps: 'Albums & EPs',
    albums_shelf_sub: 'Full albums, EPs, and mixtapes from independent creators',
    album_play: 'Play album',
  },
};

export function interpolateTranslation(
  template: string,
  vars?: Record<string, string | number>
): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_, k) =>
    vars[k] !== undefined ? String(vars[k]) : `{${k}}`
  );
}

export function getLocalizedGreeting(_language: Language = 'en', name?: string): string {
  const hour = new Date().getHours();
  const base = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const first = name?.trim().split(/\s+/)[0];
  return first ? `${base}, ${first}` : base;
}

export function formatLocalizedRelativeTime(isoDate: string, _language: Language = 'en'): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(isoDate).getTime()) / 1000));
  if (diffSec < 60) {
    return TRANSLATIONS.en.just_now || 'Just now';
  }
  if (diffSec < 3600) {
    const mins = Math.floor(diffSec / 60);
    return interpolateTranslation(TRANSLATIONS.en.minutes_ago || '{count}m ago', {
      count: mins,
    });
  }
  if (diffSec < 86400) {
    const hrs = Math.floor(diffSec / 3600);
    return interpolateTranslation(TRANSLATIONS.en.hours_ago || '{count}h ago', {
      count: hrs,
    });
  }
  return new Date(isoDate).toLocaleDateString(undefined);
}

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: string, fallback?: string, vars?: Record<string, string | number>) => string;
  currentLanguage: LanguageOption;
  availableLanguages: LanguageOption[];
  languageSwitchTick: number;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);
export const LANG_STORAGE_KEY = 'lowervibe_preferred_lang_v2';

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem(LANG_STORAGE_KEY);
      if (saved && saved !== 'en') {
        localStorage.setItem(LANG_STORAGE_KEY, 'en');
      }
    } catch {}
    return 'en';
  });
  const [languageSwitchTick, setLanguageSwitchTick] = useState(0);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = 'en';
    }
  }, [language]);

  const setLanguage = (_lang: Language) => {
    if (language !== 'en') {
      setLanguageSwitchTick((n) => n + 1);
    }
    setLanguageState('en');
    try {
      localStorage.setItem(LANG_STORAGE_KEY, 'en');
    } catch {}
  };

  const t = (
    key: string,
    fallback?: string,
    vars?: Record<string, string | number>
  ): string => {
    const template = TRANSLATIONS[language]?.[key] || TRANSLATIONS.en[key] || fallback || key;
    return interpolateTranslation(template, vars);
  };

  const currentLanguage = LANGUAGES.find((l) => l.code === language) || LANGUAGES[0];

  return (
    <LanguageContext.Provider
      value={{
        language,
        setLanguage,
        t,
        currentLanguage,
        availableLanguages: LANGUAGES,
        languageSwitchTick,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => {
  const context = useContext(LanguageContext);
  if (!context) {
    return {
      language: 'en' as Language,
      setLanguage: () => {},
      t: (key: string, fallback?: string, vars?: Record<string, string | number>) =>
        interpolateTranslation(TRANSLATIONS.en[key] || fallback || key, vars),
      currentLanguage: LANGUAGES[0],
      availableLanguages: LANGUAGES,
      languageSwitchTick: 0,
    };
  }
  return context;
};
