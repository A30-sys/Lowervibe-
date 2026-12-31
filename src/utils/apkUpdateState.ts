/**
 * Shared state helper for LOWERVIBE APK installation detection,
 * Chrome "Update" vs "Download" banner switching, one-time interactive update preview trial,
 * mandatory update enforcement after previewing once, and post-update walkthrough guide.
 */

import {
  getInstalledNativeAppVersionCode,
  getInstalledNativeAppVersionName,
  isRunningInsideNativeAndroidApk,
} from '../services/nativeAndroidBridge';

const APK_INSTALLED_HINT_KEY = 'lowervibe_apk_installed_hint_v1';
const APK_KNOWN_VERSION_CODE_KEY = 'lowervibe_apk_known_version_code_v1';
const APK_KNOWN_VERSION_NAME_KEY = 'lowervibe_apk_known_version_name_v1';
const UPDATE_TRIAL_USED_PREFIX = 'lowervibe_update_trial_used_v1_';
const UPDATE_MANDATORY_PREFIX = 'lowervibe_update_mandatory_v1_';
const UPDATE_PROMPT_HANDLED_PREFIX = 'lowervibe_update_prompt_handled_v1_';
const UPDATE_NOTIFIED_VERSION_KEY = 'lowervibe_update_notified_version_code_v1';
const POST_UPDATE_GUIDE_SEEN_KEY = 'lowervibe_post_update_guide_seen_code_v1';

export const CURRENT_WEB_RELEASE_VERSION_CODE = 11;
export const CURRENT_WEB_RELEASE_VERSION_NAME = '2.4.4';

export const UPDATE_STATE_EVENT = 'lowervibe:update-state-changed';

function safeGet(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, value);
  } catch {}
}

function safeRemove(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(key);
  } catch {}
}

export function clearUpdateLocksUpToVersion(installedVersionCode: number): void {
  if (typeof window === 'undefined' || !installedVersionCode || installedVersionCode <= 0) return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (k.startsWith(UPDATE_MANDATORY_PREFIX)) {
        // Always clear legacy mandatory lockout keys so users are never stuck in an update loop
        keysToRemove.push(k);
        continue;
      }
      if (k.startsWith(UPDATE_TRIAL_USED_PREFIX) || k.startsWith(UPDATE_PROMPT_HANDLED_PREFIX)) {
        const prefixLen = k.startsWith(UPDATE_TRIAL_USED_PREFIX)
          ? UPDATE_TRIAL_USED_PREFIX.length
          : UPDATE_PROMPT_HANDLED_PREFIX.length;
        const suffix = Number(k.slice(prefixLen));
        if (Number.isFinite(suffix) && suffix > 0 && suffix <= installedVersionCode) {
          keysToRemove.push(k);
        }
      }
    }
    keysToRemove.forEach((k) => safeRemove(k));
  } catch {}
}

function emitUpdateStateChanged(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(UPDATE_STATE_EVENT));
}

export function recordAppInstalledOrDownloaded(
  versionCode: number = CURRENT_WEB_RELEASE_VERSION_CODE,
  versionName: string = CURRENT_WEB_RELEASE_VERSION_NAME
): void {
  safeSet(APK_INSTALLED_HINT_KEY, 'true');
  const existing = Number(safeGet(APK_KNOWN_VERSION_CODE_KEY) || '0');
  if (versionCode > 0 && versionCode >= existing) {
    safeSet(APK_KNOWN_VERSION_CODE_KEY, String(versionCode));
    safeSet(APK_KNOWN_VERSION_NAME_KEY, versionName);
  }
  if (versionCode > 0) {
    clearUpdateLocksUpToVersion(versionCode);
  }
  emitUpdateStateChanged();
}

export function getKnownInstalledAppInfo(): {
  hasLocalRecord: boolean;
  knownVersionCode: number;
  knownVersionName: string;
} {
  const isNative = isRunningInsideNativeAndroidApk();
  const nativeCode = isNative ? getInstalledNativeAppVersionCode() || 0 : 0;
  const nativeName = isNative ? getInstalledNativeAppVersionName() : null;
  const storedHint = safeGet(APK_INSTALLED_HINT_KEY) === 'true';
  const storedCode = Number(safeGet(APK_KNOWN_VERSION_CODE_KEY) || '0');
  const storedName = safeGet(APK_KNOWN_VERSION_NAME_KEY) || CURRENT_WEB_RELEASE_VERSION_NAME;

  if (nativeCode > 0) {
    return {
      hasLocalRecord: true,
      knownVersionCode: nativeCode,
      knownVersionName: nativeName || storedName,
    };
  }

  return {
    hasLocalRecord: storedHint || storedCode > 0,
    knownVersionCode: storedCode,
    knownVersionName: storedName,
  };
}

export async function detectInstalledAndroidApkViaBrowser(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (isRunningInsideNativeAndroidApk()) {
    const nativeCode = getInstalledNativeAppVersionCode() || CURRENT_WEB_RELEASE_VERSION_CODE;
    const nativeName = getInstalledNativeAppVersionName() || CURRENT_WEB_RELEASE_VERSION_NAME;
    recordAppInstalledOrDownloaded(nativeCode, nativeName);
    return true;
  }

  try {
    const navWithRelated = window.navigator as Navigator & {
      getInstalledRelatedApps?: () => Promise<Array<{ id?: string; platform?: string; url?: string }>>;
    };
    if (typeof navWithRelated.getInstalledRelatedApps === 'function') {
      const apps = await navWithRelated.getInstalledRelatedApps();
      if (Array.isArray(apps) && apps.length > 0) {
        const hasApk = apps.some(
          (app) =>
            app.id === 'app.web.lowervibemusic.app' ||
            app.platform === 'play' ||
            (typeof app.url === 'string' &&
              (app.url.includes('lowervibemusic.web.app') || app.url.includes('manifest.json')))
        );
        if (hasApk) {
          safeSet(APK_INSTALLED_HINT_KEY, 'true');
          return true;
        }
      }
    }
  } catch {}

  return safeGet(APK_INSTALLED_HINT_KEY) === 'true';
}

export function hasUsedUpdateTrial(versionCode: number): boolean {
  if (!versionCode || versionCode <= 0) return false;
  return safeGet(`${UPDATE_TRIAL_USED_PREFIX}${versionCode}`) === 'true';
}

export function hasHandledUpdatePrompt(versionCode: number): boolean {
  if (!versionCode || versionCode <= 0) return false;
  return safeGet(`${UPDATE_PROMPT_HANDLED_PREFIX}${versionCode}`) === 'true';
}

export function markUpdatePromptHandled(versionCode: number): void {
  if (!versionCode || versionCode <= 0) return;
  safeSet(`${UPDATE_PROMPT_HANDLED_PREFIX}${versionCode}`, 'true');
  safeRemove(`${UPDATE_MANDATORY_PREFIX}${versionCode}`);
  emitUpdateStateChanged();
}

export function markUpdateTrialUsed(versionCode: number): void {
  if (!versionCode || versionCode <= 0) return;
  safeSet(`${UPDATE_TRIAL_USED_PREFIX}${versionCode}`, 'true');
  safeSet(`${UPDATE_PROMPT_HANDLED_PREFIX}${versionCode}`, 'true');
  safeRemove(`${UPDATE_MANDATORY_PREFIX}${versionCode}`);
  emitUpdateStateChanged();
}

export function isUpdateMandatoryForVersion(
  versionCode: number,
  installedVersionCode?: number
): boolean {
  if (typeof installedVersionCode === 'number' && installedVersionCode > 0) {
    clearUpdateLocksUpToVersion(installedVersionCode);
  }
  if (versionCode > 0) {
    safeRemove(`${UPDATE_MANDATORY_PREFIX}${versionCode}`);
  }
  // Never lock users out with an endless mandatory popup
  return false;
}

export function shouldShowPostUpdateGuide(currentVersionCode: number): boolean {
  if (!currentVersionCode || currentVersionCode <= 0) return false;
  const lastSeen = Number(safeGet(POST_UPDATE_GUIDE_SEEN_KEY) || '0');
  if (lastSeen === 0) {
    // First visit on this version: only auto-show if native APK just updated or user upgraded from an older stored version
    const storedKnown = Number(safeGet(APK_KNOWN_VERSION_CODE_KEY) || '0');
    return storedKnown > 0 && currentVersionCode > storedKnown;
  }
  return currentVersionCode > lastSeen;
}

export function getLastSeenPostUpdateGuideVersion(): number {
  return Number(safeGet(POST_UPDATE_GUIDE_SEEN_KEY) || '0');
}

export function markPostUpdateGuideSeen(versionCode: number): void {
  if (!versionCode || versionCode <= 0) return;
  safeSet(POST_UPDATE_GUIDE_SEEN_KEY, String(versionCode));
  safeSet(APK_KNOWN_VERSION_CODE_KEY, String(versionCode));
  clearUpdateLocksUpToVersion(versionCode);
  emitUpdateStateChanged();
}

export function openAppUpdateExperience(options?: {
  source?: 'auto' | 'chrome_banner' | 'manual' | 'account';
  forceOpen?: boolean;
}): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent('lowervibe:check-app-update', {
      detail: {
        source: options?.source || 'manual',
        forceOpen: Boolean(options?.forceOpen),
      },
    })
  );
}

export function hasNotifiedUpdateForVersion(versionCode: number): boolean {
  if (!versionCode || versionCode <= 0) return false;
  const lastNotified = Number(safeGet(UPDATE_NOTIFIED_VERSION_KEY) || '0');
  return lastNotified >= versionCode;
}

export function markUpdateNotifiedForVersion(versionCode: number): void {
  if (!versionCode || versionCode <= 0) return;
  const lastNotified = Number(safeGet(UPDATE_NOTIFIED_VERSION_KEY) || '0');
  if (versionCode > lastNotified) {
    safeSet(UPDATE_NOTIFIED_VERSION_KEY, String(versionCode));
  }
}

export function clearUpdateNotifiedState(installedVersionCode: number): void {
  if (!installedVersionCode || installedVersionCode <= 0) return;
  const lastNotified = Number(safeGet(UPDATE_NOTIFIED_VERSION_KEY) || '0');
  if (lastNotified > 0 && installedVersionCode >= lastNotified) {
    safeRemove(UPDATE_NOTIFIED_VERSION_KEY);
  }
}

export function triggerPostUpdateGuideModal(versionName?: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent('lowervibe:open-post-update-guide', {
      detail: {
        versionName: versionName || CURRENT_WEB_RELEASE_VERSION_NAME,
      },
    })
  );
}
