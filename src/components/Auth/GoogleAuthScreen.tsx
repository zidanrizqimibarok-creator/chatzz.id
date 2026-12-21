import React from 'react';
import { LumoLogo } from '../LumoLogo';
import { SupabaseConfigStatus } from '../../lib/supabase';

interface Props {
  isOpen: boolean;
  isLoading: boolean;
  configStatus: SupabaseConfigStatus;
  errorMessage?: string;
  sessionNotice?: string;
  hasLocalChats?: boolean;
  onContinueWithGoogle: () => void;
  onOpenBackupModal?: () => void;
  onOpenTransferModal?: () => void;
}

export const GoogleAuthScreen: React.FC<Props> = ({
  isOpen,
  isLoading,
  configStatus,
  errorMessage,
  sessionNotice,
  hasLocalChats = false,
  onContinueWithGoogle,
  onOpenBackupModal,
  onOpenTransferModal,
}) => {
  if (!isOpen) return null;

  const canSignIn = configStatus.isConfigured && !isLoading;

  return (
    <div className="fixed inset-0 z-50 lumo-overlay-bg flex flex-col items-center justify-between px-5 py-8 pb-safe overflow-y-auto select-none">
      <div className="h-4 shrink-0" aria-hidden="true" />

      <div className="w-full max-w-sm jelly-glass rounded-[32px] p-6 sm:p-7 space-y-6 animate-slide-up">
        {/* Minimalist Lumo Brand Header */}
        <div className="flex flex-col items-center text-center space-y-3">
          <LumoLogo size="xl" className="!w-20 !h-20 !rounded-[24px] shadow-lg" />
          <div className="space-y-1">
            <h1 className="text-xl font-extrabold tracking-tight">Masuk ke Lyinqi Chat</h1>
            <p className="text-xs opacity-70 leading-relaxed max-w-[260px] mx-auto">
              Obrolan pribadi dan grup waktu nyata dengan identitas Google yang terhubung aman.
            </p>
          </div>
        </div>

        {/* Session Expiry / Info Notice */}
        {sessionNotice && (
          <div className="rounded-[20px] bg-amber-500/12 border border-amber-400/30 px-4 py-3 text-xs text-amber-800 flex items-start gap-2.5 leading-relaxed">
            <i className="fa-solid fa-clock-rotate-left mt-0.5 shrink-0"></i>
            <span>{sessionNotice}</span>
          </div>
        )}

        {/* Config / OAuth Error Banner */}
        {(!configStatus.isConfigured || errorMessage) && (
          <div className="rounded-[20px] bg-rose-500/12 border border-rose-400/30 px-4 py-3 text-xs text-rose-700 flex items-start gap-2.5 leading-relaxed">
            <i className="fa-solid fa-circle-exclamation mt-0.5 shrink-0"></i>
            <span>{errorMessage || configStatus.missingReason}</span>
          </div>
        )}

        {/* Primary Action: Continue with Google */}
        <div className="space-y-3">
          <button
            type="button"
            disabled={!canSignIn}
            onClick={onContinueWithGoogle}
            className="w-full min-h-[52px] px-5 py-3.5 rounded-[22px] bg-white hover:bg-slate-50 active:scale-[0.98] text-slate-900 font-semibold text-sm shadow-md border border-slate-200/80 flex items-center justify-center gap-3 transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {isLoading ? (
              <>
                <span className="w-4 h-4 rounded-full border-2 border-sky-500 border-t-transparent animate-spin" />
                <span>Menghubungkan ke Google...</span>
              </>
            ) : (
              <>
                <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>Continue with Google</span>
              </>
            )}
          </button>

          {hasLocalChats && (
            <p className="text-[11px] opacity-65 text-center leading-relaxed px-2">
              Riwayat obrolan &amp; kontak Lyinqi Chat di perangkat ini tetap aman dan akan langsung terhubung setelah masuk.
            </p>
          )}
        </div>

        {/* Discreet secondary recovery options */}
        {(onOpenTransferModal || onOpenBackupModal) && (
          <div className="pt-3 border-t border-slate-400/15 flex items-center justify-center gap-4 text-xs">
            {onOpenTransferModal && (
              <button
                type="button"
                onClick={onOpenTransferModal}
                className="min-h-[40px] px-2 text-sky-600 dark:text-sky-400 font-semibold hover:underline cursor-pointer"
              >
                Pindah Perangkat (QR)
              </button>
            )}
            {onOpenBackupModal && (
              <button
                type="button"
                onClick={onOpenBackupModal}
                className="min-h-[40px] px-2 opacity-70 hover:opacity-100 font-medium cursor-pointer"
              >
                Pulihkan .vault
              </button>
            )}
          </div>
        )}
      </div>

      {/* Quiet footer signature */}
      <div className="text-center space-y-0.5 pt-4">
        <span className="text-[11px] font-medium opacity-45 block">Lyinqi Chat v1.7</span>
      </div>
    </div>
  );
};
