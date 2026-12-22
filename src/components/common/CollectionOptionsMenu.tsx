import {
  Check,
  Download,
  Heart,
  Info,
  ListEnd,
  ListPlus,
  MoreVertical,
  Pencil,
  Play,
  Share2,
  Trash2,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLanguage } from '../../context/LanguageContext';
import { triggerHaptic } from '../../utils/haptics';

interface CollectionOptionsMenuProps {
  title: string;
  isPlaylist?: boolean;
  isLiked?: boolean;
  isOwner?: boolean;
  isSavedOffline?: boolean;
  hasDownloadableTracks?: boolean;
  buttonClassName?: string;
  onViewDetails: () => void;
  onPlayAll: () => void;
  onPlayNext?: () => void;
  onAddToQueue?: () => void;
  onToggleLike?: () => void;
  onToggleOffline?: () => void;
  onEditDetails?: () => void;
  onShareLink: () => void;
  onDelete?: () => void;
}

export const CollectionOptionsMenu: React.FC<CollectionOptionsMenuProps> = ({
  title,
  isPlaylist = false,
  isLiked = false,
  isOwner = false,
  isSavedOffline = false,
  hasDownloadableTracks = false,
  buttonClassName = '',
  onViewDetails,
  onPlayAll,
  onPlayNext,
  onAddToQueue,
  onToggleLike,
  onToggleOffline,
  onEditDetails,
  onShareLink,
  onDelete,
}) => {
  const { language } = useLanguage();
  const isNy = language === 'ny';
  const [rendered, setRendered] = useState(false);
  const [closing, setClosing] = useState(false);
  const [copied, setCopied] = useState(false);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const [coords, setCoords] = useState<{ top: number; right: number; openUpwards: boolean }>({
    top: 80,
    right: 16,
    openUpwards: false,
  });

  const openMenu = useCallback(() => {
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setClosing(false);
    setRendered(true);
  }, []);

  const closeMenu = useCallback(() => {
    if (!rendered || closing) return;
    setClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      setRendered(false);
      setClosing(false);
      closeTimerRef.current = null;
    }, 170);
  }, [rendered, closing]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!rendered) return;
    const updatePos = () => {
      const rect = buttonRef.current?.getBoundingClientRect();
      if (!rect) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const estimatedMenuHeight = 330;
      const openUpwards = rect.bottom + estimatedMenuHeight > vh - 16 && rect.top > estimatedMenuHeight;
      const top = openUpwards
        ? Math.max(12, rect.top - estimatedMenuHeight)
        : Math.min(vh - estimatedMenuHeight - 12, rect.bottom + 6);
      const right = Math.max(12, vw - rect.right);
      setCoords({ top, right, openUpwards });
    };
    updatePos();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeMenu();
    };
    window.addEventListener('resize', updatePos);
    window.addEventListener('scroll', updatePos, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('resize', updatePos);
      window.removeEventListener('scroll', updatePos, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [rendered, closeMenu]);

  const handleAction = (fn?: () => void) => {
    triggerHaptic('tap');
    closeMenu();
    fn?.();
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          triggerHaptic('tap');
          if (rendered && !closing) {
            closeMenu();
          } else {
            openMenu();
          }
        }}
        aria-label={isNy ? `Zosankha za ${title}` : `Options for ${title}`}
        aria-expanded={rendered && !closing}
        aria-haspopup="menu"
        className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-2)] transition-all duration-150 active:scale-90 cursor-pointer shrink-0 ${buttonClassName}`}
      >
        <MoreVertical className="w-4 h-4" />
      </button>

      {rendered &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[120]"
            onClick={(e) => {
              e.stopPropagation();
              closeMenu();
            }}
          >
            {/* Mobile bottom-sheet backdrop */}
            <div
              className={`sm:hidden fixed inset-0 bg-black/55 backdrop-blur-[2px] ${
                closing ? 'lv-backdrop-out' : 'lv-backdrop-in'
              }`}
            />

            {/* Desktop popover anchored to trigger; Mobile slides up smoothly as bottom sheet */}
            <div
              role="menu"
              onClick={(e) => e.stopPropagation()}
              style={{
                top: coords.top,
                right: coords.right,
                transformOrigin: coords.openUpwards ? 'bottom right' : 'top right',
              }}
              className={`fixed inset-x-3 bottom-3 top-auto sm:inset-x-auto sm:bottom-auto sm:w-64 rounded-2xl bg-[var(--surface)] border border-[var(--border-strong)] shadow-2xl p-1.5 space-y-0.5 ${
                closing
                  ? 'lv-sheet-out sm:lv-dropdown-morph-out'
                  : 'lv-sheet-in sm:lv-dropdown-morph'
              }`}
            >
              <div className="sm:hidden flex justify-center pt-1.5 pb-1" aria-hidden="true">
                <div className="w-9 h-1 rounded-full bg-[var(--border-strong)]" />
              </div>

              <div className="px-3 py-2 border-b border-[var(--border)] sm:hidden">
                <p className="text-xs font-extrabold text-[var(--text)] truncate">{title}</p>
              </div>

              <button
                type="button"
                role="menuitem"
                onClick={() => handleAction(onViewDetails)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface-2)] active:scale-[0.98] flex items-center gap-2.5 cursor-pointer transition-all duration-150"
              >
                <Info className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                <span>{isNy ? 'Onani zambiri & cholinga' : 'View details & reason'}</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => handleAction(onPlayAll)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface-2)] active:scale-[0.98] flex items-center gap-2.5 cursor-pointer transition-all duration-150"
              >
                <Play className="w-4 h-4 text-[var(--accent-text)] fill-current shrink-0" />
                <span>{isNy ? 'Lizani zonse' : 'Play all'}</span>
              </button>

              {onPlayNext && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleAction(onPlayNext)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface-2)] active:scale-[0.98] flex items-center gap-2.5 cursor-pointer transition-all duration-150"
                >
                  <ListEnd className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                  <span>{isNy ? 'Lizani zotsatira' : 'Play next'}</span>
                </button>
              )}

              {onAddToQueue && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleAction(onAddToQueue)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface-2)] active:scale-[0.98] flex items-center gap-2.5 cursor-pointer transition-all duration-150"
                >
                  <ListPlus className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                  <span>{isNy ? 'Onjezani ku queue' : 'Add to queue'}</span>
                </button>
              )}

              {isPlaylist && onToggleLike && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleAction(onToggleLike)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface-2)] active:scale-[0.98] flex items-center gap-2.5 cursor-pointer transition-all duration-150"
                >
                  <Heart
                    className={`w-4 h-4 shrink-0 transition-transform duration-150 ${
                      isLiked ? 'text-rose-500 fill-rose-500 scale-110' : 'text-[var(--text-muted)]'
                    }`}
                  />
                  <span>
                    {isLiked
                      ? isNy
                        ? 'Chotsani chokonda'
                        : 'Unlike playlist'
                      : isNy
                      ? 'Kondani mndandanda'
                      : 'Like playlist'}
                  </span>
                </button>
              )}

              {hasDownloadableTracks && onToggleOffline && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleAction(onToggleOffline)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface-2)] active:scale-[0.98] flex items-center gap-2.5 cursor-pointer transition-all duration-150"
                >
                  <Download className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                  <span>
                    {isSavedOffline
                      ? isNy
                        ? 'Chotsani pafoni (offline)'
                        : 'Remove offline files'
                      : isNy
                      ? 'Sungani popanda intaneti'
                      : 'Save offline'}
                  </span>
                </button>
              )}

              {isOwner && onEditDetails && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleAction(onEditDetails)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface-2)] active:scale-[0.98] flex items-center gap-2.5 cursor-pointer transition-all duration-150"
                >
                  <Pencil className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                  <span>{isNy ? 'Sinthani cholinga / dzina' : 'Edit description'}</span>
                </button>
              )}

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  triggerHaptic('tap');
                  onShareLink();
                  setCopied(true);
                  window.setTimeout(() => {
                    setCopied(false);
                    closeMenu();
                  }, 420);
                }}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface-2)] active:scale-[0.98] flex items-center gap-2.5 cursor-pointer transition-all duration-150"
              >
                {copied ? (
                  <Check className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                ) : (
                  <Share2 className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                )}
                <span>
                  {copied
                    ? isNy
                      ? 'Ulalo wakopedwa'
                      : 'Link copied'
                    : isNy
                    ? 'Koperani ulalo'
                    : 'Share / Copy link'}
                </span>
              </button>

              {isOwner && onDelete && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleAction(onDelete)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-xs font-semibold text-[var(--danger)] hover:bg-rose-500/10 active:scale-[0.98] flex items-center gap-2.5 cursor-pointer transition-all duration-150"
                >
                  <Trash2 className="w-4 h-4 shrink-0" />
                  <span>{isNy ? 'Fufutani mndandanda' : 'Delete playlist'}</span>
                </button>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
