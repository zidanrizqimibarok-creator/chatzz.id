import React from 'react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  myPin: string;
  contactCount: number;
  totalMessages: number;
  totalStickers: number;
  totalVoiceNotes: number;
}

export const StatsModal: React.FC<Props> = ({
  isOpen,
  onClose,
  myPin,
  contactCount,
  totalMessages,
  totalStickers,
  totalVoiceNotes,
}) => {
  if (!isOpen) return null;

  return (
    <div className="ios-backdrop" onClick={onClose}>
      <div className="ios-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="w-10 h-1.5 rounded-full bg-slate-400/30 mx-auto mt-2.5 sm:hidden shrink-0" />
        <div className="px-5 py-3.5 border-b border-white/40 flex items-center justify-between">
          <div className="w-12" />
          <h3 className="text-[15px] font-bold">Statistik Obrolan</h3>
          <button
            onClick={onClose}
            className="text-[13px] text-sky-600 font-semibold w-12 text-right"
          >
            Tutup
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="jelly-glass p-3.5 rounded-[24px] text-center">
              <div className="text-xl font-bold text-sky-600 tabular-nums">{totalMessages}</div>
              <div className="text-[11px] font-medium opacity-70 mt-0.5">Pesan</div>
            </div>
            <div className="jelly-glass p-3.5 rounded-[24px] text-center">
              <div className="text-xl font-bold text-amber-500 tabular-nums">{totalStickers}</div>
              <div className="text-[11px] font-medium opacity-70 mt-0.5">Stiker Emoji</div>
            </div>
            <div className="jelly-glass p-3.5 rounded-[24px] text-center">
              <div className="text-xl font-bold text-indigo-500 tabular-nums">{totalVoiceNotes}</div>
              <div className="text-[11px] font-medium opacity-70 mt-0.5">Pesan Suara</div>
            </div>
            <div className="jelly-glass p-3.5 rounded-[24px] text-center">
              <div className="text-xl font-bold text-emerald-500 tabular-nums">{contactCount}</div>
              <div className="text-[11px] font-medium opacity-70 mt-0.5">Kontak</div>
            </div>
          </div>

          <div className="jelly-glass rounded-[24px] p-4 text-[12px] space-y-2">
            <div className="flex justify-between items-center">
              <span className="opacity-65">ID Lyinqi Chat</span>
              <span className="font-mono font-semibold">{myPin}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="opacity-65">Penyimpanan</span>
              <span className="font-medium">LocalVault IndexedDB</span>
            </div>
          </div>

          <button onClick={onClose} className="ios-btn-primary w-full">
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
};
