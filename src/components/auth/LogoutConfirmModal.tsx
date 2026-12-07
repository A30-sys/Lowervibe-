import { LogOut, X } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';

export const LogoutConfirmModal: React.FC = () => {
  const { currentUser, isLogoutConfirmOpen, confirmLogout, cancelLogout } = useAuth();
  const { language, t } = useLanguage();
  const isNy = language === 'ny';
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isLogoutConfirmOpen) {
      setSubmitting(false);
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        cancelLogout();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isLogoutConfirmOpen, submitting, cancelLogout]);

  if (!isLogoutConfirmOpen) return null;

  const handleConfirm = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await confirmLogout();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fadeIn"
      onClick={() => {
        if (!submitting) cancelLogout();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="lv-logout-confirm-title"
    >
      <div
        className="w-full max-w-[390px] rounded-[26px] bg-[var(--surface)] border border-[var(--border-strong)] p-6 shadow-2xl space-y-5 text-[var(--text)] animate-scaleIn"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-[var(--danger)]/12 border border-[var(--danger)]/25 flex items-center justify-center text-[var(--danger)] shrink-0">
              <LogOut className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="lv-logout-confirm-title"
                className="text-base font-extrabold font-heading text-[var(--text)] leading-tight"
              >
                {isNy ? 'Kodi mukufuna kutuluka?' : 'Log out of LOWERVIBE?'}
              </h2>
              {currentUser?.email && (
                <p className="text-[11px] font-mono text-[var(--text-muted)] truncate mt-0.5">
                  {currentUser.email}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={cancelLogout}
            aria-label={t('close', 'Close')}
            className="p-2 rounded-xl text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-2)] transition cursor-pointer shrink-0 disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs sm:text-[13px] text-[var(--text-muted)] leading-relaxed">
          {isNy
            ? 'Tsimikizirani kuti mukufuna kutuluka pa akaunti yanu. Mudzafunika kulowanso kuti muone nyimbo zanu zosungidwa ndi Studio.'
            : 'Please confirm you want to log out of your account. Offline downloads stay on this device, and you can sign back in anytime.'}
        </p>

        <div className="flex items-center gap-2.5 pt-1">
          <button
            type="button"
            disabled={submitting}
            onClick={cancelLogout}
            className="flex-1 min-h-[46px] px-4 rounded-2xl bg-[var(--surface-2)] hover:bg-[var(--bg)] border border-[var(--border)] hover:border-[var(--border-strong)] text-xs font-bold text-[var(--text)] transition active:scale-95 cursor-pointer disabled:opacity-50"
          >
            {t('cancel', 'Cancel')}
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={handleConfirm}
            className="flex-1 min-h-[46px] px-4 rounded-2xl bg-[var(--danger)] hover:brightness-105 text-white text-xs font-bold transition active:scale-95 cursor-pointer flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-60"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>
              {submitting
                ? isNy
                  ? 'Ikutuluka...'
                  : 'Logging out...'
                : isNy
                ? 'Inde, Tulukani'
                : 'OK, Log Out'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
