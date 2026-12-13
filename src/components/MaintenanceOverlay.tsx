import React from 'react';

interface Props {
  isOpen: boolean;
}

const MAINTENANCE_IMAGE_LOCAL = '/maintenance-banner.png';
const MAINTENANCE_IMAGE_CDN =
  'https://cdn.phototourl.com/anon/2026-12-13-a4f0668b-d82b-49a7-9589-6019d6795d99.png';

export const MaintenanceOverlay: React.FC<Props> = ({ isOpen }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[130] flex flex-col items-center justify-center p-5 sm:p-6 text-center select-none lumo-overlay-bg overflow-y-auto">
      <div className="jelly-glass rounded-[36px] p-6 sm:p-8 max-w-md w-full flex flex-col items-center animate-fade-in-slide shadow-2xl">
        <div className="w-full max-w-[290px] aspect-square rounded-[28px] bg-white p-3 shadow-sm border border-slate-200/70 mb-5 overflow-hidden flex items-center justify-center">
          <img
            src={MAINTENANCE_IMAGE_LOCAL}
            alt="Server Maintenance Lynq"
            className="w-full h-full object-contain"
            onError={(e) => {
              const img = e.currentTarget;
              if (img.src !== MAINTENANCE_IMAGE_CDN) {
                img.src = MAINTENANCE_IMAGE_CDN;
              }
            }}
          />
        </div>

        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11px] font-bold tracking-wide uppercase mb-3">
          <span className="w-2 h-2 rounded-full bg-amber-500"></span>
          <span>Maintenance</span>
        </div>

        <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight mb-2">
          Aplikasi Dalam Pemeliharaan
        </h1>

        <p className="text-xs sm:text-sm opacity-75 leading-relaxed mb-5 max-w-sm">
          Layanan Lumo &amp; Lynq saat ini ditutup untuk pemeliharaan dan pembaruan aplikasi telah dihentikan. Terima kasih atas kebersamaan dan kepercayaan Anda.
        </p>

        <div className="w-full jelly-glass rounded-[20px] px-4 py-3 text-xs font-semibold opacity-80 flex items-center justify-center gap-2">
          <i className="fa-solid fa-wrench text-amber-500"></i>
          <span>Server sedang tidak beroperasi (Maintenance)</span>
        </div>
      </div>
    </div>
  );
};
