import { CheckCircle2, ExternalLink, Loader2, ShieldCheck } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  browserLocalPersistence,
  getRedirectResult,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
} from 'firebase/auth';
import {
  adminGoogleAuthProvider,
  auth,
  googleAuthProvider,
} from '../../services/firebase';
import { mapFirebaseAuthError } from '../../services/authService';
import { LowerVibeLogo } from '../brand/LowerVibeLogo';

const APK_BRIDGE_STATE_KEY = 'lowervibe_apk_google_bridge_state_v1';

interface BridgeStatePayload {
  nonce?: string;
  isAdmin?: boolean;
  savedAt?: number;
}

interface BridgeStatusState {
  phase: 'ready' | 'authenticating' | 'returning' | 'error';
  message: string;
  intentUrl?: string;
  schemeUrl?: string;
  appLinkUrl?: string;
}

function readPersistedBridgeState(): BridgeStatePayload | null {
  if (typeof window === 'undefined') return null;
  for (const storage of [window.sessionStorage, window.localStorage]) {
    try {
      const raw = storage.getItem(APK_BRIDGE_STATE_KEY);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as BridgeStatePayload;
      if (parsed.savedAt && Date.now() - parsed.savedAt > 15 * 60 * 1000) {
        storage.removeItem(APK_BRIDGE_STATE_KEY);
        continue;
      }
      return parsed;
    } catch {}
  }
  return null;
}

function writePersistedBridgeState(state: BridgeStatePayload): void {
  if (typeof window === 'undefined') return;
  const serialized = JSON.stringify({ ...state, savedAt: Date.now() });
  try {
    window.sessionStorage.setItem(APK_BRIDGE_STATE_KEY, serialized);
  } catch {}
  try {
    window.localStorage.setItem(APK_BRIDGE_STATE_KEY, serialized);
  } catch {}
}

function clearPersistedBridgeState(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(APK_BRIDGE_STATE_KEY);
  } catch {}
  try {
    window.localStorage.removeItem(APK_BRIDGE_STATE_KEY);
  } catch {}
}

export const ApkGoogleAuthBridgeView: React.FC = () => {
  const params = useMemo(() => {
    if (typeof window === 'undefined') return new URLSearchParams();
    return new URLSearchParams(window.location.search);
  }, []);

  const savedBridgeState = useMemo(() => readPersistedBridgeState(), []);

  const nonce = (params.get('nonce') || savedBridgeState?.nonce || '').trim();
  const isAdmin = params.get('admin') === '1' || Boolean(savedBridgeState?.isAdmin);
  const shouldAutoStart = params.get('autostart') === '1' && !params.get('manual');

  const [status, setStatus] = useState<BridgeStatusState>({
    phase: shouldAutoStart ? 'authenticating' : 'ready',
    message: shouldAutoStart
      ? 'Opening Google account picker in Chrome...'
      : isAdmin
      ? 'Verify Google Account (odulamw@gmail.com) in Chrome to return signed in to LOWERVIBE.'
      : 'Choose your Google account from this device to return signed in to LOWERVIBE with one tap.',
  });

  const redirectHandledRef = useRef(false);
  const autoStartTriggeredRef = useRef(false);

  const buildCallbackUrls = useCallback(
    (payload: { idToken?: string; accessToken?: string; error?: string }) => {
      const qs = new URLSearchParams();
      if (nonce) qs.set('nonce', nonce);
      if (payload.idToken) qs.set('idToken', payload.idToken);
      if (payload.accessToken) qs.set('accessToken', payload.accessToken);
      if (payload.error) qs.set('error', payload.error);
      const queryStr = qs.toString();
      const schemeUrl = `lowervibe://auth-callback?${queryStr}`;
      const appLinkUrl = `https://lowervibemusic.web.app/auth/apk-callback?${queryStr}`;
      const fallbackEncoded = encodeURIComponent(appLinkUrl);
      const intentUrl = `intent://auth-callback?${queryStr}#Intent;scheme=lowervibe;package=app.web.lowervibemusic.app;S.browser_fallback_url=${fallbackEncoded};end`;
      return { schemeUrl, intentUrl, appLinkUrl };
    },
    [nonce]
  );

  const returnToApk = useCallback(
    (payload: { idToken?: string; accessToken?: string; error?: string }) => {
      clearPersistedBridgeState();

      const { schemeUrl, intentUrl, appLinkUrl } = buildCallbackUrls(payload);
      setStatus({
        phase: payload.error ? 'error' : 'returning',
        message: payload.error
          ? payload.error
          : 'Google account verified — returning you straight to the LOWERVIBE app...',
        intentUrl,
        schemeUrl,
        appLinkUrl,
      });

      // Dispatch immediately without setTimeout so Chrome preserves hand-off eligibility
      try {
        window.location.replace(intentUrl);
      } catch {
        try {
          window.location.href = schemeUrl;
        } catch {}
      }

      // Secondary custom-scheme fallback if intent:// was deferred by a third-party browser
      window.setTimeout(() => {
        if (!document.hidden) {
          try {
            window.location.href = schemeUrl;
          } catch {}
        }
      }, 650);
    },
    [buildCallbackUrls]
  );

  const launchGoogleRedirect = useCallback(async () => {
    const provider = isAdmin ? adminGoogleAuthProvider : googleAuthProvider;
    provider.setCustomParameters(
      isAdmin
        ? { prompt: 'select_account', login_hint: 'odulamw@gmail.com' }
        : { prompt: 'select_account' }
    );
    writePersistedBridgeState({ nonce, isAdmin });
    setStatus({
      phase: 'authenticating',
      message: 'Opening your Google device account picker...',
    });

    try {
      await setPersistence(auth, indexedDBLocalPersistence).catch(() =>
        setPersistence(auth, browserLocalPersistence)
      );
    } catch {}

    try {
      await signInWithRedirect(auth, provider);
    } catch (err: any) {
      setStatus({
        phase: 'error',
        message: mapFirebaseAuthError(err),
      });
    }
  }, [isAdmin, nonce]);

  const isCallbackRoute = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.location.pathname.replace(/\/+$/, '') === '/auth/apk-callback' ||
      params.has('idToken') ||
      params.has('accessToken') ||
      params.has('error')
    );
  }, [params]);

  const directCallbackPayload = useMemo(
    () => ({
      idToken: params.get('idToken') || undefined,
      accessToken: params.get('accessToken') || undefined,
      error: params.get('error') || undefined,
    }),
    [params]
  );

  useEffect(() => {
    if (redirectHandledRef.current) return;
    redirectHandledRef.current = true;

    // If Chrome landed on the HTTPS App Link fallback (/auth/apk-callback?idToken=...),
    // present the one-tap return handoff directly without starting a new auth redirect loop.
    if (isCallbackRoute) {
      clearPersistedBridgeState();
      const { schemeUrl, intentUrl, appLinkUrl } = buildCallbackUrls(directCallbackPayload);
      if (directCallbackPayload.error) {
        setStatus({
          phase: 'error',
          message: directCallbackPayload.error,
          intentUrl,
          schemeUrl,
          appLinkUrl,
        });
      } else if (directCallbackPayload.idToken || directCallbackPayload.accessToken) {
        setStatus({
          phase: 'returning',
          message: 'Google account verified — tap below to finish signing in inside LOWERVIBE.',
          intentUrl,
          schemeUrl,
          appLinkUrl,
        });
      } else {
        setStatus({
          phase: 'error',
          message: 'No Google sign-in token was found in this callback link. Please try again from the app.',
        });
      }
      return;
    }

    void getRedirectResult(auth)
      .then((res) => {
        if (res) {
          const oauthCred = GoogleAuthProvider.credentialFromResult(res);
          const idToken = oauthCred?.idToken;
          const accessToken = oauthCred?.accessToken;
          if (idToken || accessToken) {
            returnToApk({ idToken, accessToken });
          } else {
            returnToApk({
              error: 'Google did not return an ID token. Please try signing in again.',
            });
          }
          return;
        }

        // No pending redirect result: auto-open the Google device account picker on first arrival
        if (shouldAutoStart && !autoStartTriggeredRef.current) {
          autoStartTriggeredRef.current = true;
          void launchGoogleRedirect();
        }
      })
      .catch((err) => {
        setStatus({
          phase: 'error',
          message: mapFirebaseAuthError(err),
        });
      });
  }, [
    buildCallbackUrls,
    directCallbackPayload,
    isCallbackRoute,
    launchGoogleRedirect,
    returnToApk,
    shouldAutoStart,
  ]);

  const handleManualGoogleAuth = async () => {
    setStatus({
      phase: 'authenticating',
      message: 'Opening your Google device account picker...',
    });

    const provider = isAdmin ? adminGoogleAuthProvider : googleAuthProvider;
    provider.setCustomParameters(
      isAdmin
        ? { prompt: 'select_account', login_hint: 'odulamw@gmail.com' }
        : { prompt: 'select_account' }
    );
    writePersistedBridgeState({ nonce, isAdmin });

    void setPersistence(auth, indexedDBLocalPersistence)
      .catch(() => setPersistence(auth, browserLocalPersistence))
      .catch(() => {});

    try {
      const result = await signInWithPopup(auth, provider);
      const oauthCred = GoogleAuthProvider.credentialFromResult(result);
      const idToken = oauthCred?.idToken;
      const accessToken = oauthCred?.accessToken;
      if (idToken || accessToken) {
        returnToApk({ idToken, accessToken });
      } else {
        returnToApk({
          error: 'Could not verify Google credentials. Please try again.',
        });
      }
    } catch (err: any) {
      const code = String(err?.code || '');
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        await launchGoogleRedirect();
        return;
      }
      setStatus({
        phase: 'error',
        message: mapFirebaseAuthError(err),
      });
    }
  };

  const { schemeUrl: cancelSchemeUrl } = buildCallbackUrls({
    error: 'Google Sign-In was cancelled.',
  });

  return (
    <div className="min-h-screen bg-[#0A0B0A] text-[#F4F7F2] flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl bg-[#121512] border border-[#242B24] p-6 sm:p-7 shadow-2xl space-y-5 text-center lv-content-reveal">
        <div className="flex justify-center">
          <LowerVibeLogo size="md" showTagline={false} />
        </div>

        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-[#C6FF3D] font-bold">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>One-Tap Google Device Picker</span>
          </div>
          <h1 className="text-xl font-extrabold font-heading text-white lv-text-reveal">
            {status.phase === 'returning'
              ? 'Returning to LOWERVIBE'
              : isAdmin
              ? 'Admin Google Verification'
              : 'Continue with Google'}
          </h1>
          <p className="text-xs sm:text-sm text-[#9EA89E] leading-relaxed">{status.message}</p>
        </div>

        {status.phase === 'returning' ? (
          <div className="space-y-3 pt-1">
            <div className="w-12 h-12 rounded-2xl bg-[#C6FF3D]/15 text-[#C6FF3D] border border-[#C6FF3D]/40 flex items-center justify-center mx-auto lv-check-draw">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            {(status.intentUrl || status.schemeUrl) && (
              <a
                href={status.intentUrl || status.schemeUrl}
                className="w-full min-h-[48px] px-5 rounded-2xl bg-[#C6FF3D] text-[#0A0B0A] text-sm font-extrabold inline-flex items-center justify-center gap-2 hover:brightness-95 active:scale-[0.98] transition"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Open LOWERVIBE App Now</span>
              </a>
            )}
            {status.schemeUrl && (
              <a
                href={status.schemeUrl}
                className="block text-xs text-[#9EA89E] hover:text-white underline pt-1"
              >
                Tap here if your browser stayed open
              </a>
            )}
          </div>
        ) : (
          <div className={`space-y-3 pt-1 ${status.phase === 'error' ? 'lv-error-shake' : ''}`}>
            <button
              type="button"
              disabled={status.phase === 'authenticating'}
              onClick={() => void handleManualGoogleAuth()}
              className="w-full min-h-[50px] px-5 rounded-2xl bg-[#C6FF3D] text-[#0A0B0A] text-sm font-extrabold inline-flex items-center justify-center gap-2.5 hover:brightness-95 active:scale-[0.98] transition cursor-pointer disabled:opacity-75"
            >
              {status.phase === 'authenticating' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span className="lv-shimmer-text">Opening account picker...</span>
                </>
              ) : (
                <>
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#0A0B0A"
                      d="M21.35 11.1h-9.17v2.98h5.27c-.45 2.38-2.46 3.74-5.27 3.74a5.82 5.82 0 1 1 3.73-10.29l2.24-2.24A8.95 8.95 0 0 0 12.18 3a9.18 9.18 0 1 0 0 18.36c5.29 0 8.81-3.71 8.81-8.94 0-.59-.06-1.06-.14-1.32Z"
                    />
                  </svg>
                  <span>Choose Google Account</span>
                </>
              )}
            </button>

            <a
              href={cancelSchemeUrl}
              className="w-full min-h-[44px] px-4 rounded-2xl bg-[#181C18] border border-[#2A312A] text-xs font-semibold text-[#C6D0C6] hover:text-white inline-flex items-center justify-center transition"
            >
              Cancel &amp; Return to App
            </a>
          </div>
        )}
      </div>
    </div>
  );
};
