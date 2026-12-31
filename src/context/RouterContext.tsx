import React, { createContext, useContext, useEffect, useState } from 'react';

export interface RouteMatch {
  route:
    | 'home'
    | 'discover'
    | 'charts'
    | 'artists'
    | 'artist_detail'
    | 'album_detail'
    | 'track_detail'
    | 'library'
    | 'studio'
    | 'admin'
    | 'admin_login'
    | 'admin_dashboard'
    | 'admin_access_denied'
    | 'login'
    | 'register'
    | 'forgot_password'
    | 'auth_action'
    | 'apk_google_auth'
    | 'download'
    | 'account'
    | 'search'
    | 'terms'
    | 'privacy'
    | 'copyright'
    | 'about'
    | 'founder'
    | 'thank_you'
    | 'not_found'
    | 'server_error';
  params: Record<string, string>;
  pathname: string;
  searchQuery: string;
  hash: string;
}

export type NavigationDirection = 'initial' | 'tab' | 'forward' | 'back';

interface RouterContextType {
  path: string;
  pathname: string;
  search: string;
  hash: string;
  searchParams: URLSearchParams;
  currentRoute: RouteMatch;
  navigationDirection: NavigationDirection;
  navigationKey: number;
  navigate: (to: string, options?: { replace?: boolean }) => void;
  goBack: () => void;
}

const RouterContext = createContext<RouterContextType | undefined>(undefined);

export function parseRoute(pathname: string, search: string, hash: string = ''): RouteMatch {
  const cleanPath = pathname.replace(/\/+$/, '') || '/';
  const searchParams = new URLSearchParams(search);
  const searchQuery = searchParams.get('q') || '';

  // Legal Fullscreen Routes
  if (cleanPath === '/terms') {
    return { route: 'terms', params: {}, pathname: cleanPath, searchQuery, hash };
  }
  if (cleanPath === '/privacy') {
    return { route: 'privacy', params: {}, pathname: cleanPath, searchQuery, hash };
  }
  if (cleanPath === '/copyright') {
    return { route: 'copyright', params: {}, pathname: cleanPath, searchQuery, hash };
  }
  if (cleanPath === '/about') {
    return { route: 'about', params: {}, pathname: cleanPath, searchQuery, hash };
  }
  if (cleanPath === '/brownjnr' || cleanPath === '/founder' || cleanPath === '/developer') {
    return { route: 'founder', params: {}, pathname: cleanPath, searchQuery, hash };
  }
  if (cleanPath === '/thank-you') {
    return { route: 'thank_you', params: {}, pathname: cleanPath, searchQuery, hash };
  }

  // Public & Listener Auth Routes
  if (cleanPath === '/login') {
    return { route: 'login', params: {}, pathname: cleanPath, searchQuery, hash };
  }
  if (cleanPath === '/register') {
    return { route: 'register', params: {}, pathname: cleanPath, searchQuery, hash };
  }
  if (cleanPath === '/forgot-password') {
    return { route: 'forgot_password', params: {}, pathname: cleanPath, searchQuery, hash };
  }
  if (cleanPath === '/auth/action' || cleanPath === '/__/auth/action') {
    return { route: 'auth_action', params: {}, pathname: cleanPath, searchQuery, hash };
  }
  if (cleanPath === '/auth/apk-google' || cleanPath === '/auth/apk-callback') {
    return { route: 'apk_google_auth', params: {}, pathname: cleanPath, searchQuery, hash };
  }
  if (cleanPath === '/download' || cleanPath === '/get-app' || cleanPath === '/app') {
    return { route: 'download', params: {}, pathname: cleanPath, searchQuery, hash };
  }

  // Dedicated Standalone Administration Page Routes (/administrationside) & legacy aliases
  if (
    cleanPath === '/administrationside/login' ||
    cleanPath === '/administration/login' ||
    cleanPath === '/admin/login'
  ) {
    return { route: 'admin_login', params: {}, pathname: cleanPath, searchQuery, hash };
  }
  if (
    cleanPath === '/administrationside/access-denied' ||
    cleanPath === '/administration/access-denied' ||
    cleanPath === '/admin/access-denied'
  ) {
    return { route: 'admin_access_denied', params: {}, pathname: cleanPath, searchQuery, hash };
  }
  if (
    cleanPath === '/administrationside' ||
    cleanPath === '/administrationside/dashboard' ||
    cleanPath === '/administration' ||
    cleanPath === '/administration/dashboard' ||
    cleanPath === '/admin' ||
    cleanPath === '/admin/dashboard'
  ) {
    return { route: 'admin_dashboard', params: {}, pathname: cleanPath, searchQuery, hash };
  }

  // Core Platform Navigation (including query-param shared links so copied links never fall back to homepage)
  if (cleanPath === '/' || cleanPath === '') {
    const qTrack = (
      searchParams.get('track') ||
      searchParams.get('song') ||
      searchParams.get('s') ||
      ''
    ).trim();
    if (qTrack) {
      return {
        route: 'track_detail',
        params: { id: qTrack },
        pathname: `/tracks/${encodeURIComponent(qTrack)}`,
        searchQuery,
        hash,
      };
    }
    const qArtist = (searchParams.get('artist') || '').trim();
    if (qArtist) {
      return {
        route: 'artist_detail',
        params: { slug: qArtist },
        pathname: `/artists/${encodeURIComponent(qArtist)}`,
        searchQuery,
        hash,
      };
    }
    const qAlbum = (searchParams.get('album') || '').trim();
    if (qAlbum) {
      return {
        route: 'album_detail',
        params: { id: qAlbum },
        pathname: `/albums/${encodeURIComponent(qAlbum)}`,
        searchQuery,
        hash,
      };
    }
    return { route: 'home', params: {}, pathname: cleanPath, searchQuery, hash };
  }
  if (cleanPath === '/discover') {
    return { route: 'discover', params: {}, pathname: cleanPath, searchQuery, hash };
  }
  if (cleanPath === '/charts' || cleanPath === '/trending' || cleanPath === '/promo') {
    return { route: 'charts', params: {}, pathname: cleanPath, searchQuery, hash };
  }
  if (cleanPath === '/artists' || cleanPath === '/artist') {
    return { route: 'artists', params: {}, pathname: cleanPath, searchQuery, hash };
  }
  if (cleanPath.startsWith('/artists/')) {
    const slug = decodeURIComponent(cleanPath.slice('/artists/'.length));
    return { route: 'artist_detail', params: { slug }, pathname: cleanPath, searchQuery, hash };
  }
  if (cleanPath.startsWith('/a/')) {
    const slug = decodeURIComponent(cleanPath.slice('/a/'.length));
    return { route: 'artist_detail', params: { slug }, pathname: cleanPath, searchQuery, hash };
  }
  if (cleanPath.startsWith('/artist/')) {
    const slug = decodeURIComponent(cleanPath.slice('/artist/'.length));
    return { route: 'artist_detail', params: { slug }, pathname: cleanPath, searchQuery, hash };
  }
  if (cleanPath === '/albums' || cleanPath === '/album') {
    return { route: 'discover', params: {}, pathname: '/albums', searchQuery, hash };
  }
  if (cleanPath.startsWith('/albums/')) {
    const id = decodeURIComponent(cleanPath.slice('/albums/'.length));
    return { route: 'album_detail', params: { id }, pathname: cleanPath, searchQuery, hash };
  }
  if (cleanPath.startsWith('/album/')) {
    const id = decodeURIComponent(cleanPath.slice('/album/'.length));
    return { route: 'album_detail', params: { id }, pathname: cleanPath, searchQuery, hash };
  }
  if (cleanPath === '/tracks' || cleanPath === '/track' || cleanPath === '/songs' || cleanPath === '/song') {
    return { route: 'discover', params: {}, pathname: '/tracks', searchQuery, hash };
  }
  if (cleanPath.startsWith('/tracks/')) {
    const id = decodeURIComponent(cleanPath.slice('/tracks/'.length)).trim();
    return { route: 'track_detail', params: { id }, pathname: cleanPath, searchQuery, hash };
  }
  if (cleanPath.startsWith('/track/')) {
    const id = decodeURIComponent(cleanPath.slice('/track/'.length)).trim();
    return { route: 'track_detail', params: { id }, pathname: cleanPath, searchQuery, hash };
  }
  if (cleanPath.startsWith('/s/')) {
    const id = decodeURIComponent(cleanPath.slice('/s/'.length)).trim();
    return { route: 'track_detail', params: { id }, pathname: cleanPath, searchQuery, hash };
  }
  if (cleanPath.startsWith('/song/')) {
    const id = decodeURIComponent(cleanPath.slice('/song/'.length)).trim();
    return { route: 'track_detail', params: { id }, pathname: cleanPath, searchQuery, hash };
  }
  if (cleanPath === '/library') {
    return { route: 'library', params: {}, pathname: cleanPath, searchQuery, hash };
  }
  if (cleanPath === '/playlists') {
    const nextSearch = searchQuery.includes('tab=')
      ? searchQuery
      : searchQuery
      ? `${searchQuery}&tab=playlists`
      : '?tab=playlists';
    return { route: 'library', params: {}, pathname: '/library', searchQuery: nextSearch, hash };
  }
  if (cleanPath === '/artistcreator' || cleanPath === '/studio') {
    return { route: 'studio', params: {}, pathname: cleanPath, searchQuery, hash };
  }
  if (cleanPath === '/account') {
    return { route: 'account', params: {}, pathname: cleanPath, searchQuery, hash };
  }
  if (cleanPath === '/search') {
    return { route: 'search', params: {}, pathname: cleanPath, searchQuery, hash };
  }
  if (cleanPath === '/500') {
    return { route: 'server_error', params: {}, pathname: cleanPath, searchQuery, hash };
  }
  if (cleanPath === '/404') {
    return { route: 'not_found', params: {}, pathname: cleanPath, searchQuery, hash };
  }

  return { route: 'not_found', params: {}, pathname: cleanPath, searchQuery, hash };
}

const TOP_LEVEL_ROUTES = new Set<RouteMatch['route']>([
  'home',
  'charts',
  'search',
  'library',
  'studio',
  'account',
]);

function getRouteDepth(match: RouteMatch): number {
  if (TOP_LEVEL_ROUTES.has(match.route)) return 0;
  if (match.route === 'discover' || match.route === 'artists') return 1;
  return 2;
}

export const RouterProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUrl, setCurrentUrl] = useState(() => {
    if (typeof window !== 'undefined') {
      return {
        pathname: window.location.pathname || '/',
        search: window.location.search || '',
        hash: window.location.hash || '',
      };
    }
    return { pathname: '/', search: '', hash: '' };
  });
  const [navigationDirection, setNavigationDirection] = useState<NavigationDirection>('initial');
  const [navigationKey, setNavigationKey] = useState<number>(0);

  const pendingDirectionRef = React.useRef<NavigationDirection | null>(null);
  const currentUrlRef = React.useRef(currentUrl);
  currentUrlRef.current = currentUrl;

  useEffect(() => {
    const handlePopState = () => {
      const nextUrl = {
        pathname: window.location.pathname || '/',
        search: window.location.search || '',
        hash: window.location.hash || '',
      };
      const prevRoute = parseRoute(
        currentUrlRef.current.pathname,
        currentUrlRef.current.search,
        currentUrlRef.current.hash
      );
      const nextRoute = parseRoute(nextUrl.pathname, nextUrl.search, nextUrl.hash);

      const dir: NavigationDirection =
        pendingDirectionRef.current ||
        (getRouteDepth(nextRoute) < getRouteDepth(prevRoute)
          ? 'back'
          : TOP_LEVEL_ROUTES.has(nextRoute.route) && TOP_LEVEL_ROUTES.has(prevRoute.route)
          ? 'tab'
          : 'back');
      pendingDirectionRef.current = null;

      setNavigationDirection(dir);
      if (nextUrl.pathname !== currentUrlRef.current.pathname) {
        setNavigationKey((k) => k + 1);
      }
      setCurrentUrl(nextUrl);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = (to: string, options?: { replace?: boolean }) => {
    if (typeof window === 'undefined') return;

    const url = new URL(to, window.location.origin);
    const targetPath = url.pathname;
    const targetSearch = url.search;
    const targetHash = url.hash;

    const prevRoute = parseRoute(
      currentUrlRef.current.pathname,
      currentUrlRef.current.search,
      currentUrlRef.current.hash
    );
    const nextRoute = parseRoute(targetPath, targetSearch, targetHash);

    const dir: NavigationDirection =
      TOP_LEVEL_ROUTES.has(nextRoute.route) && TOP_LEVEL_ROUTES.has(prevRoute.route)
        ? 'tab'
        : getRouteDepth(nextRoute) < getRouteDepth(prevRoute)
        ? 'back'
        : TOP_LEVEL_ROUTES.has(nextRoute.route)
        ? 'tab'
        : 'forward';

    if (options?.replace) {
      window.history.replaceState({}, '', to);
    } else {
      window.history.pushState({}, '', to);
    }

    setNavigationDirection(dir);
    if (targetPath !== currentUrlRef.current.pathname) {
      setNavigationKey((k) => k + 1);
    }
    setCurrentUrl({ pathname: targetPath, search: targetSearch, hash: targetHash });
    if (!targetHash) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  };

  const goBack = () => {
    if (typeof window !== 'undefined') {
      if (window.history.length > 1) {
        pendingDirectionRef.current = 'back';
        window.history.back();
      } else {
        pendingDirectionRef.current = null;
        setNavigationDirection('back');
        navigate('/');
      }
    }
  };

  const currentRoute = parseRoute(currentUrl.pathname, currentUrl.search, currentUrl.hash);
  const searchParams = new URLSearchParams(currentUrl.search);
  const fullPath = currentUrl.pathname + currentUrl.search + currentUrl.hash;

  return (
    <RouterContext.Provider
      value={{
        path: fullPath,
        pathname: currentUrl.pathname,
        search: currentUrl.search,
        hash: currentUrl.hash,
        searchParams,
        currentRoute,
        navigationDirection,
        navigationKey,
        navigate,
        goBack,
      }}
    >
      {children}
    </RouterContext.Provider>
  );
};

export const useRouter = () => {
  const context = useContext(RouterContext);
  if (!context) {
    throw new Error('useRouter must be used within a RouterProvider');
  }
  return context;
};
