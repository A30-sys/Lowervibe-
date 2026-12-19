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
  source: 'native_gps' | 'browser_gps' | 'timezone' | 'manual';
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

export function getSavedDetectedLocation(): DetectedLocation | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(LOCATION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DetectedLocation>;
    if (!parsed || typeof parsed.country !== 'string' || !parsed.country.trim()) {
      return null;
    }
    return {
      city: typeof parsed.city === 'string' && parsed.city.trim() ? parsed.city.trim() : undefined,
      region:
        typeof parsed.region === 'string' && parsed.region.trim() ? parsed.region.trim() : undefined,
      country: parsed.country.trim(),
      countryCode:
        typeof parsed.countryCode === 'string' && parsed.countryCode.trim()
          ? parsed.countryCode.trim().toUpperCase()
          : undefined,
      displayLabel:
        typeof parsed.displayLabel === 'string' && parsed.displayLabel.trim()
          ? parsed.displayLabel.trim()
          : [parsed.city, parsed.country].filter(Boolean).join(', ') || parsed.country.trim(),
      latitude: typeof parsed.latitude === 'number' ? parsed.latitude : undefined,
      longitude: typeof parsed.longitude === 'number' ? parsed.longitude : undefined,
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
    localStorage.setItem(LOCATION_STORAGE_KEY, JSON.stringify(loc));
    if (loc.country && loc.country !== 'Global') {
      localStorage.setItem(COUNTRY_STORAGE_KEY, loc.country);
    }
    window.dispatchEvent(new CustomEvent('lowervibe:location-updated', { detail: loc }));
  } catch {}
}

export function formatLocationLabel(loc: {
  city?: string;
  region?: string;
  country?: string;
}): string {
  const parts: string[] = [];
  if (loc.city && loc.city.trim()) parts.push(loc.city.trim());
  else if (loc.region && loc.region.trim()) parts.push(loc.region.trim());
  if (loc.country && loc.country.trim()) {
    const c = loc.country.trim();
    if (!parts.some((p) => p.toLowerCase() === c.toLowerCase())) {
      parts.push(c);
    }
  }
  return parts.join(', ') || 'Malawi';
}

async function reverseGeocodeCoords(
  lat: number,
  lon: number,
  source: 'native_gps' | 'browser_gps'
): Promise<DetectedLocation | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      String(lat)
    )}&lon=${encodeURIComponent(String(lon))}&zoom=10&addressdetails=1`;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5500);
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    }).finally(() => window.clearTimeout(timer));

    if (!res.ok) return null;
    const data = (await res.json()) as {
      address?: {
        city?: string;
        town?: string;
        village?: string;
        county?: string;
        state_district?: string;
        state?: string;
        country?: string;
        country_code?: string;
      };
    };
    const addr = data.address;
    if (!addr) return null;
    const countryCode = (addr.country_code || '').toUpperCase();
    const country = normalizeCountryName(addr.country, countryCode) || 'Malawi';
    const city =
      addr.city || addr.town || addr.village || addr.state_district || addr.county || undefined;
    const region = addr.state || addr.state_district || undefined;
    const displayLabel = formatLocationLabel({ city, region, country });

    return {
      city,
      region,
      country,
      countryCode: countryCode || undefined,
      displayLabel,
      latitude: lat,
      longitude: lon,
      source,
      updatedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export async function detectRealDeviceLocation(options?: {
  timeoutMs?: number;
  forceRefresh?: boolean;
}): Promise<DetectedLocation | null> {
  if (typeof window === 'undefined') return null;

  const cached = getSavedDetectedLocation();
  if (!options?.forceRefresh && cached) {
    const ageMs = Date.now() - new Date(cached.updatedAt).getTime();
    if (Number.isFinite(ageMs) && ageMs < 6 * 60 * 60 * 1000 && cached.source !== 'timezone') {
      return cached;
    }
  }

  // 1. Prefer native Android APK LocationManager bridge when running inside APK
  if (isRunningInsideNativeAndroidApk()) {
    const nativeCoords = await new Promise<{ lat: number; lon: number } | null>((resolve) => {
      const immediate = getNativeLastKnownLocation();
      if (immediate && Number.isFinite(immediate.latitude) && Number.isFinite(immediate.longitude)) {
        resolve({ lat: immediate.latitude, lon: immediate.longitude });
        return;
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
        resolve(null);
      }, options?.timeoutMs ?? 8000);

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

  // 2. Fallback / standard browser geolocation API
  if (typeof navigator !== 'undefined' && navigator.geolocation) {
    const geoCoords = await new Promise<{ lat: number; lon: number } | null>((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude });
        },
        () => resolve(null),
        {
          enableHighAccuracy: false,
          timeout: options?.timeoutMs ?? 7000,
          maximumAge: 10 * 60 * 1000,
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

  return cached;
}
