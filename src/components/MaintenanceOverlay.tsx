import React, { useEffect, useState, useCallback } from 'react';

interface Props {
  isOpen: boolean;
}

type ClosureStage = 'countdown' | 'farewell' | 'closed_zlq';

const ZLQ_CLOSURE_IMAGE = '/zlq-closure.png';
const FINALE_SEEN_KEY = 'lumo_zlq_closure_seen';

export const MaintenanceOverlay: React.FC<Props> = ({ isOpen }) => {
  const [stage, setStage] = useState<ClosureStage>(() => {
    if (typeof window !== 'undefined' && localStorage.getItem(FINALE_SEEN_KEY) === 'true') {
      return 'closed_zlq';
    }
    return 'countdown';
  });
  const [countdownNum, setCountdownNum] = useState<3 | 2 | 1>(3);

  const replaySequence = useCallback(() => {
    setCountdownNum(3);
    setStage('countdown');
  }, []);

  // 3 -> 2 -> 1 dramatic closing countdown
  useEffect(() => {
    if (!isOpen || stage !== 'countdown') return;
    setCountdownNum(3);
    const t2 = setTimeout(() => setCountdownNum(2), 900);
    const t1 = setTimeout(() => setCountdownNum(1), 1800);
    const tDone = setTimeout(() => setStage('farewell'), 2700);
    return () => {
      clearTimeout(t2);
      clearTimeout(t1);
      clearTimeout(tDone);
    };
  }, [isOpen, stage]);

  // Thank-you transition -> zLQ acquisition & 404 screen
  useEffect(() => {
    if (!isOpen || stage !== 'farewell') return;
    try {
      localStorage.setItem(FINALE_SEEN_KEY, 'true');
    } catch {}
    const timer = setTimeout(() => {
      setStage('closed_zlq');
    }, 3600);
    return () => clearTimeout(timer);
  }, [isOpen, stage]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[130] flex flex-col items-center justify-center p-4 sm:p-6 text-center select-none lumo-overlay-bg overflow-y-auto">
      <div className="jelly-glass rounded-[36px] p-5 sm:p-7 max-w-md w-full flex flex-col items-center shadow-2xl">
        {stage === 'countdown' && (
          <div className="py-6 flex flex-col items-center w-full">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-sky-500/15 text-sky-700 dark:text-sky-300 text-[11px] font-bold uppercase tracking-widest mb-6">
              <span className="w-2 h-2 rounded-full bg-sky-500 animate-ping"></span>
              <span>Penutupan Layanan Resmi</span>
            </div>

            <div className="relative w-40 h-40 flex items-center justify-center mb-6">
              <div className="absolute inset-0 rounded-full bg-gradient-to-br from-sky-400/30 to-indigo-600/30 blur-xl animate-pulse" />
              <div className="w-36 h-36 rounded-full border-4 border-sky-400/40 flex items-center justify-center jelly-glass shadow-xl">
                <span
                  key={countdownNum}
                  className="text-7xl font-black bg-gradient-to-br from-sky-500 via-blue-600 to-slate-900 dark:to-white bg-clip-text text-transparent lumo-countdown-pop"
                >
                  {countdownNum}
                </span>
              </div>
            </div>

            <h2 className="text-lg font-extrabold tracking-tight mb-1">
              Menutup Akses Aplikasi...
            </h2>
            <p className="text-xs opacity-70">
              Official Transition · zLQ &amp; Lynq™
            </p>
          </div>
        )}

        {stage === 'farewell' && (
          <div className="py-4 flex flex-col items-center w-full lumo-zlq-reveal">
            <div className="w-20 h-20 rounded-[26px] bg-gradient-to-br from-sky-500 to-blue-700 text-white flex items-center justify-center text-3xl shadow-xl mb-5 lumo-404-float">
              <i className="fa-solid fa-heart"></i>
            </div>

            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-sky-500/15 text-sky-700 dark:text-sky-300 text-[11px] font-bold uppercase tracking-wide mb-3">
              <span>Sony · Lynq™ · zLQ</span>
            </div>

            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight mb-3">
              Terima Kasih Banyak!
            </h1>

            <p className="text-xs sm:text-sm opacity-80 leading-relaxed mb-5 max-w-sm">
              Terima kasih telah menggunakan aplikasi ini. Layanan resmi ditutup dan telah diakuisisi oleh <strong>zLQ</strong>, didukung oleh <strong>Sony</strong> dan <strong>Lynq™</strong>.
            </p>

            <button
              type="button"
              onClick={() => setStage('closed_zlq')}
              className="w-full py-3 rounded-[20px] bg-slate-900/90 hover:bg-slate-900 text-white text-xs font-bold transition cursor-pointer"
            >
              Lanjutkan
            </button>
          </div>
        )}

        {stage === 'closed_zlq' && (
          <div className="w-full flex flex-col items-center lumo-zlq-reveal">
            {/* Animated zLQ Acquisition & Closure Image Card */}
            <div className="relative w-full max-w-[320px] aspect-square rounded-[28px] overflow-hidden shadow-xl border border-white/70 mb-4 lumo-404-float bg-white">
              <img
                src={ZLQ_CLOSURE_IMAGE}
                alt="The application was closed and has been acquired by the company zLQ - supported by Sony and Lynq"
                className="w-full h-full object-cover"
              />
              {/* Subtle animated glass light sweep */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/35 to-transparent lumo-zlq-shine"
              />
            </div>

            {/* Animated 404 + Acquisition Badge */}
            <div className="flex items-center justify-center gap-2.5 mb-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 text-[11px] font-extrabold tracking-wider uppercase">
                <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping"></span>
                <span className="lumo-404-glitch">404</span>
              </span>
              <span className="inline-flex items-center px-3 py-1 rounded-full bg-sky-500/15 text-sky-700 dark:text-sky-300 text-[11px] font-bold">
                Maintenance · zLQ
              </span>
            </div>

            <h1 className="text-lg sm:text-xl font-extrabold tracking-tight mb-1.5">
              Aplikasi Resmi Ditutup
            </h1>

            <p className="text-xs opacity-75 leading-relaxed mb-4 max-w-sm">
              Aplikasi telah ditutup dan resmi diakuisisi oleh <strong>zLQ</strong> (didukung oleh <strong>Sony &amp; Lynq™</strong>). Terima kasih atas dukungan Anda.
            </p>

            {/* Animated Server Closed Status Terminal */}
            <div className="w-full rounded-[20px] bg-slate-950/90 text-slate-200 px-4 py-3 text-left font-mono text-[11px] space-y-1 border border-sky-500/30 shadow-inner mb-3">
              <div className="flex items-center justify-between text-rose-400 font-bold">
                <span>HTTP 404 // SERVICE_CLOSED</span>
                <span className="inline-block w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
              </div>
              <div className="text-sky-300">owner: zLQ · partner: Sony &amp; Lynq™</div>
              <div className="text-slate-400">updates: STOPPED · server: OFFLINE</div>
            </div>

            <button
              type="button"
              onClick={replaySequence}
              className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline py-1 cursor-pointer"
            >
              Putar Ulang Animasi Penutupan (3-2-1)
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
