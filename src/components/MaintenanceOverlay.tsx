import React from 'react';
import { LumoLogo } from './LumoLogo';

interface Props {
  isOpen: boolean;
}

export const MaintenanceOverlay: React.FC<Props> = ({ isOpen }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[130] flex flex-col items-center justify-center p-6 text-center select-none lumo-overlay-bg">
      <div className="jelly-glass rounded-[36px] px-8 py-9 max-w-sm w-full flex flex-col items-center animate-fade-in-slide">
        <div className="relative mb-5">
          <LumoLogo size="lg" />
          <span className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-amber-500 text-white border-2 border-white flex items-center justify-center shadow-md">
            <i className="fa-solid fa-wrench text-[11px]"></i>
          </span>
        </div>

        <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-amber-500/15 text-amber-600 text-[11px] font-semibold mb-3">
          <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span>
          <span>Pemeliharaan Sementara</span>
        </div>

        <h2 className="text-lg font-extrabold tracking-tight mb-2">
          Lyinqi Chat sedang dalam pemeliharaan
        </h2>
        <p className="text-xs opacity-70 leading-relaxed mb-6">
          Kami sedang meningkatkan performa dan stabilitas layanan agar pengalaman obrolan semakin nyaman. Server akan segera aktif kembali.
        </p>

        <div className="w-full jelly-glass rounded-[22px] px-4 py-3 flex items-center justify-center gap-2.5 text-xs font-semibold opacity-80">
          <i className="fa-solid fa-circle-notch animate-spin text-sky-500"></i>
          <span>Pembaruan sistem sedang berlangsung...</span>
        </div>
      </div>
    </div>
  );
};
