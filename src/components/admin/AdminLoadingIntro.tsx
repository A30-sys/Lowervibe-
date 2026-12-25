import React from 'react';
import { ShieldCheck } from 'lucide-react';

export const ADMIN_ICON_SRC = '/icons/admin-icon.jpg';

interface AdminLoadingIntroProps {
  message?: string;
  compact?: boolean;
}

export const AdminLoadingIntro: React.FC<AdminLoadingIntroProps> = ({
  message = 'Verifying administrator workspace...',
  compact = false,
}) => {
  if (compact) {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-busy="true"
        className="flex flex-col items-center justify-center gap-3 py-12 text-center"
      >
        <div className="w-16 h-16 rounded-2xl overflow-hidden bg-[#0A0B0A] border border-white/15 shadow-lg">
          <img
            src={ADMIN_ICON_SRC}
            alt="LOWERVIBE Administration"
            draggable={false}
            className="w-full h-full object-cover"
          />
        </div>
        <div className="space-y-1">
          <p className="text-sm font-bold text-[var(--text)]">LOWERVIBE Administration</p>
          <p className="text-xs text-[var(--text-muted)]">{message}</p>
        </div>
        <div className="w-40 h-1 rounded-full bg-[var(--surface-2)] overflow-hidden">
          <div className="h-full w-1/2 rounded-full bg-[var(--accent)] animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="min-h-screen bg-[#0A0B0A] text-[#F4F5F3] flex flex-col items-center justify-center px-6 py-10 select-none"
    >
      <div className="w-full max-w-sm flex flex-col items-center text-center space-y-6">
        <div className="relative flex items-center justify-center">
          <div
            aria-hidden="true"
            className="absolute w-32 h-32 rounded-[32px] border border-[#7C5CFF]/30 animate-pulse"
          />
          <div className="relative w-24 h-24 rounded-[26px] overflow-hidden bg-[#0A0B0A] border border-white/15 shadow-[0_20px_50px_rgba(0,0,0,0.65)]">
            <img
              src={ADMIN_ICON_SRC}
              alt="LOWERVIBE Administration"
              draggable={false}
              className="w-full h-full object-cover"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C6FF3D]">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>LOWERVIBE Administration</span>
          </div>
          <h1 className="text-xl font-extrabold tracking-tight text-[#F4F5F3]">
            Management Console
          </h1>
          <p className="text-xs text-[#9EA49E] leading-relaxed">{message}</p>
        </div>

        <div className="w-52 space-y-2">
          <div className="w-full h-[3px] rounded-full bg-white/10 overflow-hidden">
            <div className="h-full w-2/5 rounded-full bg-gradient-to-r from-[#7C5CFF] to-[#C6FF3D] lv-intro-progress-fill-fast" />
          </div>
          <p className="text-[11px] font-mono text-[#9EA49E]/80">
            Access control · Catalog · Reports · Payouts
          </p>
        </div>
      </div>
    </div>
  );
};
