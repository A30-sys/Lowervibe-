import { AFRICAN_COUNTRIES, findRegionOption } from '../data/regions';
import {
  getNativeLastKnownLocation,
  isRunningInsideNativeAndroidApk,
  requestNativeDeviceLocation,
  subscribeNativeLocation,
} from './nativeAndroidBridge';

export interface DetectedLocation {
  city?: string;
  region?: string;
  country: string;
  countryCode?: string;
  displayLabel: string;
  latitude?: number;
  longitude?: number;
  source: 'native_gps' | 'browser_gps' | 'ip_approx' | 'timezone' | 'manual';
  updatedAt: string;
}

const LOCATION_STORAGE_KEY = 'lowervibe_detected_location_v1';
const COUNTRY_STORAGE_KEY = 'lowervibe_user_country';

function normalizeCountryName(rawCountry?: string, rawCode?: string): string {
  const code = (rawCode || '').trim().toUpperCase();
  if (code) {
    const byCode = AFRICAN_COUNTRIES.find((c) => c.code === code);
    if (byCode) return byCode.name;
  }
  const clean = (rawCountry || '').trim();
  if (!clean) return '';
  const match = findRegionOption(clean);
  return match ? match.name : clean;
}

function cleanPlaceName(raw?: string): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const cleaned = raw
    .trim()
    .replace(/^city of\s+/i, '')
    .replace(/\s+district$/i, '')
    .replace(/\s+municipality$/i, '')
    .replace(/\s+province$/i, '')
    .replace(/\s+region$/i, '')
    .replace(/\s+boma$/i, '')
    .trim();
  return cleaned || undefined;
}

export function formatLocationLabel(loc: {
  city?: string;
  region?: string;
  country?: string;
}): string {
  const country = (loc.country || '').trim();
  const place = cleanPlaceName(loc.city) || cleanPlaceName(loc.region);

  if (country && place && place.toLowerCase() !== country.toLowerCase()) {
    return `${country}, ${place}`;
  }
  return country || place || 'Malawi';
}

export function getSavedDetectedLocation(): DetectedLocation | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(LOCATION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DetectedLocation>;
    if (!parsed || typeof parsed.country !== 'string' || !parsed.country.trim()) {
      return null;
    }
    const city = cleanPlaceName(parsed.city);
    const region = cleanPlaceName(parsed.region);
    const country = normalizeCountryName(parsed.country, parsed.countryCode) || parsed.country.trim();
    return {
      city,
      region,
      country,
      countryCode:
        typeof parsed.countryCode === 'string' && parsed.countryCode.trim()
          ? parsed.countryCode.trim().toUpperCase()
          : undefined,
      displayLabel: formatLocationLabel({ city, region, country }),
      latitude: typeof parsed.latitude === 'number' && Number.isFinite(parsed.latitude) ? parsed.latitude : undefined,
      longitude: typeof parsed.longitude === 'number' && Number.isFinite(parsed.longitude) ? parsed.longitude : undefined,
      source: parsed.source || 'timezone',
      updatedAt: parsed.updatedAt || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveDetectedLocation(loc: DetectedLocation): void {
  if (typeof window === 'undefined') return;
  try {
    const normalized: DetectedLocation = {
      ...loc,
      city: cleanPlaceName(loc.city),
      region: cleanPlaceName(loc.region),
      displayLabel: formatLocationLabel({
        city: loc.city,
        region: loc.region,
        country: loc.country,
      }),
    };
    localStorage.setItem(LOCATION_STORAGE_KEY, JSON.stringify(normalized));
    if (normalized.country && normalized.country !== 'Global') {
      localStorage.setItem(COUNTRY_STORAGE_KEY, normalized.country);
    }
    window.dispatchEvent(new CustomEvent('lowervibe:location-updated', { detail: normalized }));
  } catch {}
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 5500): Promise<T | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

async function reverseGeocodeNominatim(
  lat: number,
  lon: number,
  source: 'native_gps' | 'browser_gps'
): Promise<DetectedLocation | null> {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
    String(lat)
  )}&lon=${encodeURIComponent(String(lon))}&zoom=14&addressdetails=1`;

  const data = await fetchJsonWithTimeout<{
    address?: {
      city?: string;
      town?: string;
      village?: string;
      suburb?: string;
      municipality?: string;
      county?: string;
      state_district?: string;
      state?: string;
      country?: string;
      country_code?: string;
    };
  }>(url, 5500);

  const addr = data?.address;
  if (!addr) return null;

  const countryCode = (addr.country_code || '').toUpperCase();
  const country = normalizeCountryName(addr.country, countryCode);
  if (!country) return null;

  const city = cleanPlaceName(
    addr.city ||
      addr.town ||
      addr.municipality ||
      addr.state_district ||
      addr.county ||
      addr.village ||
      addr.suburb ||
      addr.state
  );
  const region = cleanPlaceName(addr.state || addr.state_district || addr.county);

  return {
    city,
    region,
    country,
    countryCode: countryCode || undefined,
    displayLabel: formatLocationLabel({ city, region, country }),
    latitude: lat,
    longitude: lon,
    source,
    updatedAt: new Date().toISOString(),
  };
}

async function reverseGeocodeBigDataCloud(
  lat: number,
  lon: number,
  source: 'native_gps' | 'browser_gps'
): Promise<DetectedLocation | null> {
  const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(
    String(lat)
  )}&longitude=${encodeURIComponent(String(lon))}&localityLanguage=en`;

  const data = await fetchJsonWithTimeout<{
    city?: string;
    locality?: string;
    principalSubdivision?: string;
    countryName?: string;
    countryCode?: string;
    localityInfo?: {
      administrative?: Array<{ name?: string; adminLevel?: number; order?: number }>;
    };
  }>(url, 5500);

  if (!data) return null;
  const countryCode = (data.countryCode || '').toUpperCase();
  const country = normalizeCountryName(data.countryName, countryCode);
  if (!country) return null;

  const adminDistrict = data.localityInfo?.administrative
    ?.filter((item) => item?.name && item.adminLevel && item.adminLevel >= 4 && item.adminLevel <= 8)
    .sort((a, b) => (b.adminLevel || 0) - (a.adminLevel || 0))[0]?.name;

  const city = cleanPlaceName(
    data.city || data.locality || adminDistrict || data.principalSubdivision
  );
  const region = cleanPlaceName(data.principalSubdivision || adminDistrict);

  return {
    city,
    region,
    country,
    countryCode: countryCode || undefined,
    displayLabel: formatLocationLabel({ city, region, country }),
    latitude: lat,
    longitude: lon,
    source,
    updatedAt: new Date().toISOString(),
  };
}

async function reverseGeocodeCoords(
  lat: number,
  lon: number,
  source: 'native_gps' | 'browser_gps'
): Promise<DetectedLocation | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;

  // Try Nominatim first (high street/district accuracy in Malawi & Africa),
  // then BigDataCloud (fast CORS-safe client geocoder with zero rate-limit rejections)
  const primary = await reverseGeocodeNominatim(lat, lon, source);
  if (primary?.city && primary.country) {
    return primary;
  }

  const secondary = await reverseGeocodeBigDataCloud(lat, lon, source);
  if (secondary) {
    if (!secondary.city && primary?.city) {
      secondary.city = primary.city;
      secondary.displayLabel = formatLocationLabel(secondary);
    }
    return secondary;
  }

  return primary;
}

async function detectApproxIpLocation(): Promise<DetectedLocation | null> {
  const data = await fetchJsonWithTimeout<{
    country?: string;
    country_code?: string;
    region?: string;
    city?: string;
    latitude?: string | number;
    longitude?: string | number;
  }>('https://get.geojs.io/v1/ip/geo.json', 4500);

  if (!data) return null;
  const countryCode = (data.country_code || '').toUpperCase();
  const country = normalizeCountryName(data.country, countryCode);
  if (!country) return null;

  const city = cleanPlaceName(data.city || data.region);
  const region = cleanPlaceName(data.region);
  const lat = Number(data.latitude);
  const lon = Number(data.longitude);

  return {
    city,
    region,
    country,
    countryCode: countryCode || undefined,
    displayLabel: formatLocationLabel({ city, region, country }),
    latitude: Number.isFinite(lat) ? lat : undefined,
    longitude: Number.isFinite(lon) ? lon : undefined,
    source: 'ip_approx',
    updatedAt: new Date().toISOString(),
  };
}

export async function detectRealDeviceLocation(options?: {
  timeoutMs?: number;
  forceRefresh?: boolean;
}): Promise<DetectedLocation | null> {
  if (typeof window === 'undefined') return null;

  const cached = getSavedDetectedLocation();
  if (!options?.forceRefresh && cached) {
    const ageMs = Date.now() - new Date(cached.updatedAt).getTime();
    const isHighPrecision = cached.source === 'native_gps' || cached.source === 'browser_gps';
    if (Number.isFinite(ageMs) && isHighPrecision && cached.city && ageMs < 60 * 60 * 1000) {
      return cached;
    }
  }

  // 1. Prefer native Android APK LocationManager bridge when running inside APK
  if (isRunningInsideNativeAndroidApk()) {
    const nativeCoords = await new Promise<{ lat: number; lon: number } | null>((resolve) => {
      if (!options?.forceRefresh) {
        const immediate = getNativeLastKnownLocation();
        if (
          immediate &&
          Number.isFinite(immediate.latitude) &&
          Number.isFinite(immediate.longitude) &&
          (!immediate.timestampMs || Date.now() - immediate.timestampMs < 3 * 60 * 1000)
        ) {
          resolve({ lat: immediate.latitude, lon: immediate.longitude });
          return;
        }
      }

      let done = false;
      const unsub = subscribeNativeLocation((payload) => {
        if (done) return;
        done = true;
        window.clearTimeout(timer);
        unsub();
        if (
          payload &&
          typeof payload.latitude === 'number' &&
          typeof payload.longitude === 'number' &&
          Number.isFinite(payload.latitude) &&
          Number.isFinite(payload.longitude)
        ) {
          resolve({ lat: payload.latitude, lon: payload.longitude });
        } else {
          resolve(null);
        }
      });

      const timer = window.setTimeout(() => {
        if (done) return;
        done = true;
        unsub();
        const fallbackLast = getNativeLastKnownLocation();
        if (
          fallbackLast &&
          Number.isFinite(fallbackLast.latitude) &&
          Number.isFinite(fallbackLast.longitude)
        ) {
          resolve({ lat: fallbackLast.latitude, lon: fallbackLast.longitude });
        } else {
          resolve(null);
        }
      }, options?.timeoutMs ?? 9000);

      const requested = requestNativeDeviceLocation();
      if (!requested) {
        done = true;
        window.clearTimeout(timer);
        unsub();
        resolve(null);
      }
    });

    if (nativeCoords) {
      const resolved = await reverseGeocodeCoords(nativeCoords.lat, nativeCoords.lon, 'native_gps');
      if (resolved) {
        saveDetectedLocation(resolved);
        return resolved;
      }
    }
  }

  // 2. Standard browser geolocation API with high accuracy enabled for exact district/town
  if (typeof navigator !== 'undefined' && navigator.geolocation) {
    const geoCoords = await new Promise<{ lat: number; lon: number } | null>((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude });
        },
        () => resolve(null),
        {
          enableHighAccuracy: true,
          timeout: options?.timeoutMs ?? 8000,
          maximumAge: options?.forceRefresh ? 0 : 2 * 60 * 1000,
        }
      );
    });

    if (geoCoords) {
      const resolved = await reverseGeocodeCoords(geoCoords.lat, geoCoords.lon, 'browser_gps');
      if (resolved) {
        saveDetectedLocation(resolved);
        return resolved;
      }
    }
  }

  // 3. Last-resort IP approximation ONLY if no precise GPS fix is already cached
  if (!cached || cached.source === 'timezone' || cached.source === 'ip_approx') {
    const ipLoc = await detectApproxIpLocation();
    if (ipLoc) {
      saveDetectedLocation(ipLoc);
      return ipLoc;
    }
  }

  return cached;
}
