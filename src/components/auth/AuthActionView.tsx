import React, { useEffect, useState } from 'react';
import {
  applyActionCode,
  checkActionCode,
  confirmPasswordReset,
  verifyPasswordResetCode,
} from 'firebase/auth';
import { ArrowRight, CheckCircle2, Eye, EyeOff, KeyRound, ShieldAlert } from 'lucide-react';
import { auth } from '../../services/firebase';
import { mapFirebaseAuthError, updateUserProfileFields } from '../../services/authService';
import { useLanguage } from '../../context/LanguageContext';
import { useRouter } from '../../context/RouterContext';
import { LowerVibeLogo } from '../brand/LowerVibeLogo';

export const AuthActionView: React.FC = () => {
  const { searchParams, navigate } = useRouter();
  const { language } = useLanguage();
  const isNy = language === 'ny';

  const mode = (searchParams.get('mode') || '').trim();
  const oobCode = (searchParams.get('oobCode') || '').trim();
  const rawContinueUrl = (searchParams.get('continueUrl') || '').trim();

  const safeContinuePath = (() => {
    if (!rawContinueUrl) return '/login';
    if (rawContinueUrl.startsWith('/') && !rawContinueUrl.startsWith('//')) {
      return rawContinueUrl;
    }
    try {
      const parsed = new URL(rawContinueUrl);
      if (
        typeof window !== 'undefined' &&
        parsed.origin === window.location.origin
      ) {
        return `${parsed.pathname}${parsed.search}${parsed.hash}` || '/login';
      }
    } catch {}
    return '/login';
  })();

  const [status, setStatus] = useState<'loading' | 'ready_reset' | 'done' | 'error'>('loading');
  const [targetEmail, setTargetEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (!oobCode || !mode) {
      setStatus('error');
      setError(
        isNy
          ? 'Ulalo uwu walephera kapena watha ntchito. Bwezeretsani pempho lanu.'
          : 'This security link is incomplete or expired. Please request a fresh one.'
      );
      return;
    }

    const run = async () => {
      try {
        if (mode === 'resetPassword') {
          const email = await verifyPasswordResetCode(auth, oobCode);
          if (!active) return;
          setTargetEmail(email);
          setStatus('ready_reset');
          return;
        }
        if (mode === 'verifyEmail') {
          await applyActionCode(auth, oobCode);
          if (auth.currentUser) {
            await auth.currentUser.reload().catch(() => {});
            await updateUserProfileFields(auth.currentUser.uid, { emailVerified: true }).catch(() => {});
          }
          if (!active) return;
          setMessage(
            isNy
              ? 'Imelo yanu yatsimikiziridwa bwino!'
              : 'Your email address has been verified.'
          );
          setStatus('done');
          return;
        }
        if (mode === 'verifyAndChangeEmail') {
          const info = await checkActionCode(auth, oobCode);
          const updatedEmail = info.data?.email || '';
          await applyActionCode(auth, oobCode);
          if (auth.currentUser) {
            await auth.currentUser.reload().catch(() => {});
            if (updatedEmail) {
              await updateUserProfileFields(auth.currentUser.uid, {
                email: updatedEmail,
                emailVerified: true,
              }).catch(() => {});
            }
          }
          if (!active) return;
          setTargetEmail(updatedEmail);
          setMessage(
            isNy
              ? `Imelo yanu yasintha bwino${updatedEmail ? ` kukhala ${updatedEmail}` : ''}.`
              : `Your account email has been updated${updatedEmail ? ` to ${updatedEmail}` : ''}.`
          );
          setStatus('done');
          return;
        }
        if (mode === 'recoverEmail') {
          const info = await checkActionCode(auth, oobCode);
          const restoredEmail = info.data?.email || '';
          await applyActionCode(auth, oobCode);
          if (!active) return;
          setTargetEmail(restoredEmail);
          setMessage(
            isNy
              ? `Imelo yanu yakale${restoredEmail ? ` (${restoredEmail})` : ''} yabwezeretsedwa. Tikukulimbikitsani kusintha mawu achinsinsi anu nthawi yomweyo.`
              : `Your previous email address${restoredEmail ? ` (${restoredEmail})` : ''} has been restored. For safety, reset your password right away.`
          );
          setStatus('done');
          return;
        }
        setStatus('error');
        setError(
          isNy
            ? 'Ntchito iyi ya akaunti siyikuthandizidwa.'
            : 'Unsupported account action link.'
        );
      } catch (err) {
        if (!active) return;
        setStatus('error');
        setError(mapFirebaseAuthError(err));
      }
    };

    void run();
    return () => {
      active = false;
    };
  }, [mode, oobCode, isNy]);

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (newPassword.length < 8) {
      setError(
        isNy
          ? 'Mawu achinsinsi ayenera kukhala ndi zilembo osachepera 8.'
          : 'Password must be at least 8 characters long.'
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(isNy ? 'Mawu achinsinsi sakufanana.' : 'Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      await confirmPasswordReset(auth, oobCode, newPassword);
      setMessage(
        isNy
          ? 'Mawu achinsinsi atsopano asungidwa bwino! Mutha kulowa tsopano.'
          : 'Your new password has been saved. You can sign in right away.'
      );
      setStatus('done');
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] flex flex-col justify-center px-4 py-10">
      <div className="w-full max-w-[440px] mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <LowerVibeLogo size="md" />
        </div>

        <div className="rounded-3xl bg-[var(--surface)] border border-[var(--border)] p-6 sm:p-7 shadow-xl space-y-5">
          {status === 'loading' && (
            <div className="py-8 text-center space-y-3">
              <div className="w-8 h-8 rounded-full border-2 border-[var(--border)] border-t-[var(--accent)] animate-spin mx-auto" />
              <p className="text-sm font-semibold text-[var(--text-muted)]">
                {isNy ? 'Tikuyang’ana ulalo wachitetezo...' : 'Verifying secure link...'}
              </p>
            </div>
          )}

          {status === 'ready_reset' && (
            <form onSubmit={handleConfirmReset} className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] flex items-center justify-center text-[var(--accent-text)]">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h1 className="text-lg font-extrabold text-[var(--text)]">
                    {isNy ? 'Pangani mawu achinsinsi atsopano' : 'Choose a new password'}
                  </h1>
                  {targetEmail && (
                    <p className="text-xs text-[var(--text-muted)]">{targetEmail}</p>
                  )}
                </div>
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-[var(--danger)]/10 border border-[var(--danger)]/35 text-[var(--danger)] text-xs flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[var(--text-muted)] mb-1">
                  {isNy ? 'Mawu achinsinsi atsopano' : 'New password'}
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder={isNy ? 'Zilembo osachepera 8' : 'At least 8 characters'}
                    className="w-full h-12 pl-4 pr-12 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-sm text-[var(--text)] focus:outline-none focus:border-[var(--focus-ring)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3.5 top-3 text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--text-muted)] mb-1">
                  {isNy ? 'Tsimikizirani mawu achinsinsi' : 'Confirm new password'}
                </label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder={isNy ? 'Lembaninso mawu achinsinsi' : 'Repeat password'}
                  className="w-full h-12 px-4 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-sm text-[var(--text)] focus:outline-none focus:border-[var(--focus-ring)]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-12 rounded-2xl bg-[var(--accent)] text-[var(--accent-contrast)] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <span>{submitting ? 'Saving...' : isNy ? 'Sungani Mawu Achinsinsi' : 'Save New Password'}</span>
                {!submitting && <ArrowRight className="w-4 h-4" />}
              </button>
            </form>
          )}

          {status === 'done' && (
            <div className="space-y-4 text-center py-3">
              <div className="w-12 h-12 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] flex items-center justify-center mx-auto text-[var(--accent-text)]">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h1 className="text-lg font-extrabold text-[var(--text)]">
                  {mode === 'verifyEmail'
                    ? isNy
                      ? 'Imelo Yatsimikizika'
                      : 'Email Verified'
                    : mode === 'verifyAndChangeEmail'
                    ? isNy
                      ? 'Imelo Yatsopano Yavomerezedwa'
                      : 'Email Address Updated'
                    : mode === 'recoverEmail'
                    ? isNy
                      ? 'Imelo Yabwezeretsedwa'
                      : 'Email Address Restored'
                    : isNy
                    ? 'Zasintha Bwino'
                    : 'Password Updated'}
                </h1>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">{message}</p>
              </div>
              <button
                type="button"
                onClick={() =>
                  navigate(mode === 'recoverEmail' ? '/forgot-password' : safeContinuePath)
                }
                className="w-full h-12 rounded-2xl bg-[var(--accent)] text-[var(--accent-contrast)] font-bold text-sm cursor-pointer"
              >
                {mode === 'recoverEmail'
                  ? isNy
                    ? 'Sinthani Mawu Achinsinsi'
                    : 'Reset Password Now'
                  : isNy
                  ? 'Pitani ku LOWERVIBE'
                  : 'Continue to Sign In'}
              </button>
            </div>
          )}

          {status === 'error' && (
            <div className="space-y-4 text-center py-3">
              <div className="w-12 h-12 rounded-2xl bg-[var(--danger)]/10 border border-[var(--danger)]/35 flex items-center justify-center mx-auto text-[var(--danger)]">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h1 className="text-lg font-extrabold text-[var(--text)]">
                  {isNy ? 'Ulalo Watha Nthawi' : 'Link Expired or Invalid'}
                </h1>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">{error}</p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/forgot-password')}
                className="w-full h-12 rounded-2xl bg-[var(--accent)] text-[var(--accent-contrast)] font-bold text-sm cursor-pointer"
              >
                {isNy ? 'Pemphani Ulalo Wina' : 'Request New Link'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
