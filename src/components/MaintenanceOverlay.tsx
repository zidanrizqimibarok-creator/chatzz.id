import React, { useEffect, useState, useCallback } from 'react';

interface Props {
  isOpen: boolean;
}

type ClosureStage = 'waiting' | 'countdown' | 'farewell' | 'error404';

const MAINTENANCE_IMAGE_LOCAL = '/maintenance-banner.png';
const MAINTENANCE_IMAGE_CDN =
  'https://cdn.phototourl.com/anon/2026-12-13-a4f0668b-d82b-49a7-9589-6019d6795d99.png';

// Jam 16:30 WIB hari ini (2026-12-13 16:30:00 +07:00)
const CLOSURE_TARGET_MS = new Date('2026-12-13T16:30:00+07:00').getTime();
const FINALE_SEEN_KEY = 'lumo_closure_finale_1630_seen';

function formatRemaining(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const MaintenanceOverlay: React.FC<Props> = ({ isOpen }) => {
  const [stage, setStage] = useState<ClosureStage>(() => {
    const now = Date.now();
    if (now < CLOSURE_TARGET_MS - 3000) return 'waiting';
    if (typeof window !== 'undefined' && localStorage.getItem(FINALE_SEEN_KEY) === 'true') {
      return 'error404';
    }
    return 'countdown';
  });
  const [remainingMs, setRemainingMs] = useState<number>(() =>
    Math.max(0, CLOSURE_TARGET_MS - Date.now())
  );
  const [countdownNum, setCountdownNum] = useState<3 | 2 | 1>(3);

  const playFinaleSequence = useCallback(() => {
    setCountdownNum(3);
    setStage('countdown');
  }, []);

  // Stage 1: Wait until 16:29:57 WIB, then trigger 3-2-1 countdown automatically
  useEffect(() => {
    if (!isOpen || stage !== 'waiting') return;
    const tick = () => {
      const diff = CLOSURE_TARGET_MS - Date.now();
      setRemainingMs(Math.max(0, diff));
      if (diff <= 3000) {
        setCountdownNum(3);
        setStage('countdown');
      }
    };
    tick();
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [isOpen, stage]);

  // Stage 2: 3 -> 2 -> 1 dramatic countdown
  useEffect(() => {
    if (!isOpen || stage !== 'countdown') return;
    setCountdownNum(3);
    const t2 = setTimeout(() => setCountdownNum(2), 1000);
    const t1 = setTimeout(() => setCountdownNum(1), 2000);
    const tDone = setTimeout(() => {
      setStage('farewell');
    }, 3000);

    return () => {
      clearTimeout(t2);
      clearTimeout(t1);
      clearTimeout(tDone);
    };
  }, [isOpen, stage]);

  // Stage 3: Thank-you farewell screen -> transitions to animated 404 + Maintenance
  useEffect(() => {
    if (!isOpen || stage !== 'farewell') return;
    try {
      localStorage.setItem(FINALE_SEEN_KEY, 'true');
    } catch {}
    const timer = setTimeout(() => {
      setStage('error404');
    }, 4500);
    return () => clearTimeout(timer);
  }, [isOpen, stage]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[130] flex flex-col items-center justify-center p-4 sm:p-6 text-center select-none lumo-overlay-bg overflow-y-auto">
      <div className="jelly-glass rounded-[36px] p-6 sm:p-8 max-w-md w-full flex flex-col items-center animate-fade-in-slide shadow-2xl">
        {stage === 'waiting' && (
          <>
            <div className="w-full max-w-[240px] aspect-square rounded-[28px] bg-white p-3 shadow-sm border border-slate-200/70 mb-5 overflow-hidden flex items-center justify-center lumo-404-float">
              <img
                src={MAINTENANCE_IMAGE_LOCAL}
                alt="Server Maintenance Lynq"
                className="w-full h-full object-contain"
                onError={(e) => {
                  const img = e.currentTarget;
                  if (img.src !== MAINTENANCE_IMAGE_CDN) img.src = MAINTENANCE_IMAGE_CDN;
                }}
              />
            </div>

            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11px] font-bold uppercase tracking-wide mb-3">
              <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span>
              <span>Penutupan Resmi Jam 16:30 WIB</span>
            </div>

            <h1 className="text-xl font-extrabold tracking-tight mb-2">
              Hitung Mundur Penutupan Lumo
            </h1>
            <p className="text-xs opacity-75 leading-relaxed mb-4">
              Layanan aplikasi dan server akan resmi ditutup pada pukul 16:30 WIB hari ini.
            </p>

            <div className="w-full rounded-[24px] bg-slate-900/90 text-white px-5 py-4 font-mono shadow-inner mb-3">
              <div className="text-[10px] uppercase tracking-widest text-sky-400 mb-1">
                Menuju Penutupan
              </div>
              <div className="text-4xl font-black tracking-widest tabular-nums">
                {formatRemaining(remainingMs)}
              </div>
            </div>
          </>
        )}

        {stage === 'countdown' && (
          <div className="py-6 flex flex-col items-center w-full">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-300 text-[11px] font-bold uppercase tracking-widest mb-6">
              <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping"></span>
              <span>Menutup Layanan Lumo · 16:30 WIB</span>
            </div>

            <div className="relative w-40 h-40 flex items-center justify-center mb-6">
              <div className="absolute inset-0 rounded-full bg-gradient-to-br from-sky-400/25 to-rose-500/25 blur-xl animate-pulse" />
              <div className="w-36 h-36 rounded-full border-4 border-sky-400/40 flex items-center justify-center jelly-glass shadow-xl">
                <span
                  key={countdownNum}
                  className="text-7xl font-black bg-gradient-to-br from-sky-500 via-indigo-500 to-rose-500 bg-clip-text text-transparent lumo-countdown-pop"
                >
                  {countdownNum}
                </span>
              </div>
            </div>

            <h2 className="text-lg font-extrabold tracking-tight mb-1">
              Mengakhiri Koneksi Server...
            </h2>
            <p className="text-xs opacity-70">
              Terima kasih telah menjadi bagian dari perjalanan Lumo &amp; Lynq™.
            </p>
          </div>
        )}

        {stage === 'farewell' && (
          <div className="py-4 flex flex-col items-center w-full animate-fade-in-slide">
            <div className="w-20 h-20 rounded-[26px] bg-gradient-to-br from-sky-400 to-indigo-600 text-white flex items-center justify-center text-3xl shadow-xl mb-5 lumo-boot-rise">
              <i className="fa-solid fa-heart"></i>
            </div>

            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-sky-500/15 text-sky-600 dark:text-sky-300 text-[11px] font-bold uppercase tracking-wide mb-3">
              <span>16:30 WIB · Lumo &amp; Lynq™</span>
            </div>

            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight mb-3">
              Terima Kasih Banyak!
            </h1>

            <p className="text-xs sm:text-sm opacity-80 leading-relaxed mb-5 max-w-sm">
              Terima kasih telah menggunakan <strong>Lumo</strong> bersama <strong>Lynq™</strong>. Mulai hari ini pukul 16:30 WIB, layanan obrolan dan pembaruan aplikasi resmi ditutup. Semua kenangan dan dukungan Anda sangat berarti bagi kami.
            </p>

            <button
              type="button"
              onClick={() => setStage('error404')}
              className="w-full py-3 rounded-[20px] bg-slate-900/85 hover:bg-slate-900 text-white text-xs font-bold transition cursor-pointer"
            >
              Lanjutkan
            </button>
          </div>
        )}

        {stage === 'error404' && (
          <div className="w-full flex flex-col items-center animate-fade-in-slide">
            {/* Animated 404 Server Error Header */}
            <div className="flex flex-col items-center mb-4">
              <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 text-[11px] font-extrabold tracking-widest uppercase mb-1.5">
                <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping"></span>
                <span>Server Error · Connection Closed</span>
              </div>
              <div className="text-6xl sm:text-7xl font-black tracking-tighter text-rose-500 lumo-404-glitch leading-none select-none">
                404
              </div>
            </div>

            {/* Maintenance Illustration Card */}
            <div className="w-full max-w-[235px] aspect-square rounded-[26px] bg-white p-3 shadow-sm border border-slate-200/70 mb-4 overflow-hidden flex items-center justify-center lumo-404-float">
              <img
                src={MAINTENANCE_IMAGE_LOCAL}
                alt="Server Maintenance Lynq"
                className="w-full h-full object-contain"
                onError={(e) => {
                  const img = e.currentTarget;
                  if (img.src !== MAINTENANCE_IMAGE_CDN) img.src = MAINTENANCE_IMAGE_CDN;
                }}
              />
            </div>

            <h2 className="text-lg sm:text-xl font-extrabold tracking-tight mb-1.5">
              Aplikasi Dalam Maintenance (404)
            </h2>
            <p className="text-xs opacity-75 leading-relaxed mb-4 max-w-sm">
              Terima kasih telah menggunakan Lumo &amp; Lynq™. Server resmi ditutup dan seluruh pembaruan telah dihentikan permanen.
            </p>

            {/* Animated 404 Server Terminal Status */}
            <div className="w-full rounded-[20px] bg-slate-950/90 text-slate-200 px-4 py-3 text-left font-mono text-[11px] space-y-1.5 border border-rose-500/30 shadow-inner mb-3">
              <div className="flex items-center justify-between text-rose-400 font-bold">
                <span>HTTP 404 // SERVER_NOT_FOUND</span>
                <span className="inline-block w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
              </div>
              <div className="text-amber-300/90">status: MAINTENANCE_CLOSED (16:30 WIB)</div>
              <div className="text-slate-400">updates: STOPPED · gateway: OFFLINE</div>
            </div>

            <button
              type="button"
              onClick={playFinaleSequence}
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
