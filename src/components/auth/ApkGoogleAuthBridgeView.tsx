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

interface BridgeStatusState {
  phase: 'ready' | 'authenticating' | 'returning' | 'error';
  message: string;
  intentUrl?: string;
  schemeUrl?: string;
}

export const ApkGoogleAuthBridgeView: React.FC = () => {
  const params = useMemo(() => {
    if (typeof window === 'undefined') return new URLSearchParams();
    return new URLSearchParams(window.location.search);
  }, []);

  const savedBridgeState = useMemo(() => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = sessionStorage.getItem(APK_BRIDGE_STATE_KEY);
      return raw ? (JSON.parse(raw) as { nonce?: string; isAdmin?: boolean }) : null;
    } catch {
      return null;
    }
  }, []);

  const nonce = (params.get('nonce') || savedBridgeState?.nonce || '').trim();
  const isAdmin = params.get('admin') === '1' || Boolean(savedBridgeState?.isAdmin);

  const [status, setStatus] = useState<BridgeStatusState>({
    phase: 'ready',
    message: isAdmin
      ? 'Verify Google Account (odulamw@gmail.com) in Chrome to return signed in to LOWERVIBE.'
      : 'Sign in with your Google Account in Chrome to continue seamlessly in the LOWERVIBE app.',
  });

  const redirectHandledRef = useRef(false);

  const buildCallbackUrls = useCallback(
    (payload: { idToken?: string; accessToken?: string; error?: string }) => {
      const qs = new URLSearchParams();
      if (nonce) qs.set('nonce', nonce);
      if (payload.idToken) qs.set('idToken', payload.idToken);
      if (payload.accessToken) qs.set('accessToken', payload.accessToken);
      if (payload.error) qs.set('error', payload.error);
      const queryStr = qs.toString();
      const schemeUrl = `lowervibe://auth-callback?${queryStr}`;
      const intentUrl = `intent://auth-callback?${queryStr}#Intent;scheme=lowervibe;package=app.web.lowervibemusic.app;end`;
      return { schemeUrl, intentUrl };
    },
    [nonce]
  );

  const returnToApk = useCallback(
    (payload: { idToken?: string; accessToken?: string; error?: string }) => {
      try {
        sessionStorage.removeItem(APK_BRIDGE_STATE_KEY);
      } catch {}

      const { schemeUrl, intentUrl } = buildCallbackUrls(payload);
      setStatus({
        phase: payload.error ? 'error' : 'returning',
        message: payload.error
          ? payload.error
          : 'Google verification complete — returning you to the LOWERVIBE app...',
        intentUrl,
        schemeUrl,
      });

      window.setTimeout(() => {
        try {
          window.location.replace(intentUrl);
        } catch {
          window.location.href = schemeUrl;
        }
      }, 150);
    },
    [buildCallbackUrls]
  );

  useEffect(() => {
    if (redirectHandledRef.current) return;
    redirectHandledRef.current = true;

    void getRedirectResult(auth)
      .then((res) => {
        if (!res) return;
        const oauthCred = GoogleAuthProvider.credentialFromResult(res);
        const idToken = oauthCred?.idToken;
        const accessToken = oauthCred?.accessToken;
        if (idToken) {
          returnToApk({ idToken, accessToken });
        } else {
          returnToApk({
            error: 'Google did not return an ID token. Please try signing in again.',
          });
        }
      })
      .catch((err) => {
        setStatus({
          phase: 'error',
          message: mapFirebaseAuthError(err),
        });
      });
  }, [returnToApk]);

  const handleStartGoogleAuth = async () => {
    setStatus({
      phase: 'authenticating',
      message: 'Opening Google Sign-In in Chrome...',
    });

    const provider = isAdmin ? adminGoogleAuthProvider : googleAuthProvider;

    try {
      sessionStorage.setItem(APK_BRIDGE_STATE_KEY, JSON.stringify({ nonce, isAdmin }));
    } catch {}

    // Trigger persistence non-blocking so synchronous user activation is preserved for popup in Chrome
    void setPersistence(auth, indexedDBLocalPersistence)
      .catch(() => setPersistence(auth, browserLocalPersistence))
      .catch(() => {});

    try {
      const result = await signInWithPopup(auth, provider);
      const oauthCred = GoogleAuthProvider.credentialFromResult(result);
      const idToken = oauthCred?.idToken;
      const accessToken = oauthCred?.accessToken;
      if (idToken) {
        returnToApk({ idToken, accessToken });
      } else {
        returnToApk({
          error: 'Could not verify Google credentials. Please try again.',
        });
      }
    } catch (err: any) {
      const code = String(err?.code || '');
      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
        setStatus({
          phase: 'authenticating',
          message: 'Redirecting via Google Account verification...',
        });
        try {
          await signInWithRedirect(auth, provider);
          return;
        } catch (redirErr) {
          setStatus({
            phase: 'error',
            message: mapFirebaseAuthError(redirErr),
          });
          return;
        }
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
      <div className="w-full max-w-md rounded-3xl bg-[#121512] border border-[#242B24] p-6 sm:p-7 shadow-2xl space-y-5 text-center">
        <div className="flex justify-center">
          <LowerVibeLogo size="md" showTagline={false} />
        </div>

        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-[#C6FF3D] font-bold">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Trusted Chrome Sign-In Bridge</span>
          </div>
          <h1 className="text-xl font-extrabold font-heading text-white">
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
            <div className="w-12 h-12 rounded-2xl bg-[#C6FF3D]/15 text-[#C6FF3D] border border-[#C6FF3D]/40 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            {status.schemeUrl && (
              <a
                href={status.schemeUrl}
                className="w-full min-h-[48px] px-5 rounded-2xl bg-[#C6FF3D] text-[#0A0B0A] text-sm font-extrabold inline-flex items-center justify-center gap-2 hover:brightness-95 transition"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Return to LOWERVIBE App</span>
              </a>
            )}
          </div>
        ) : (
          <div className="space-y-3 pt-1">
            <button
              type="button"
              disabled={status.phase === 'authenticating'}
              onClick={() => void handleStartGoogleAuth()}
              className="w-full min-h-[50px] px-5 rounded-2xl bg-[#C6FF3D] text-[#0A0B0A] text-sm font-extrabold inline-flex items-center justify-center gap-2.5 hover:brightness-95 active:scale-[0.99] transition cursor-pointer disabled:opacity-75"
            >
              {status.phase === 'authenticating' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Signing in...</span>
                </>
              ) : (
                <>
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#0A0B0A"
                      d="M21.35 11.1h-9.17v2.98h5.27c-.45 2.38-2.46 3.74-5.27 3.74a5.82 5.82 0 1 1 3.73-10.29l2.24-2.24A8.95 8.95 0 0 0 12.18 3a9.18 9.18 0 1 0 0 18.36c5.29 0 8.81-3.71 8.81-8.94 0-.59-.06-1.06-.14-1.32Z"
                    />
                  </svg>
                  <span>Continue with Google</span>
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
