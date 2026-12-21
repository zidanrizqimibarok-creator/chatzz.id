import React from 'react';
import { NotificationSound } from '../../types';
import { playNotificationSound } from '../../utils/sound';

interface Props {
  isOpen: boolean;
  currentSound: NotificationSound;
  onClose: () => void;
  onSelect: (sound: NotificationSound) => void;
}

const SOUND_LIST: { id: NotificationSound; title: string; desc: string; icon: string }[] = [
  { id: 'lumo-chime', title: 'Lyinqi Chime', desc: 'Nada dua tingkat yang jernih dan modern', icon: 'fa-bell' },
  { id: 'lumo-drop', title: 'Tetesan Kristal', desc: 'Pantulan tetesan air yang lembut', icon: 'fa-droplet' },
  { id: 'lumo-pulse', title: 'Denyut Lembut', desc: 'Nada hangat beresonansi halus', icon: 'fa-wave-square' },
  { id: 'lumo-crystal', title: 'Melodi Kaca', desc: 'Tiga nada harmonis penuh kilau', icon: 'fa-wand-magic-sparkles' },
  { id: 'lumo-soft', title: 'Bisikan Halus', desc: 'Pemberitahuan ringan yang menenangkan', icon: 'fa-feather' },
];

export const NotificationSoundModal: React.FC<Props> = ({
  isOpen,
  currentSound,
  onClose,
  onSelect,
}) => {
  if (!isOpen) return null;

  return (
    <div className="ios-backdrop" onClick={onClose}>
      <div className="ios-sheet-wide" onClick={(e) => e.stopPropagation()}>
        <div className="w-10 h-1.5 rounded-full bg-slate-400/30 mx-auto mt-2.5 sm:hidden shrink-0" />
        <div className="px-5 py-3.5 border-b border-white/40 flex items-center justify-between">
          <div className="w-12" />
          <h3 className="text-[15px] font-bold">Nada Notifikasi</h3>
          <button
            onClick={onClose}
            className="text-[13px] text-sky-600 font-semibold w-12 text-right"
          >
            Selesai
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          <p className="text-[12px] opacity-70">
            Pilih suara pemberitahuan untuk setiap pesan masuk di Lyinqi Chat.
          </p>

          <div className="jelly-glass rounded-[26px] overflow-hidden divide-y divide-slate-400/15">
            {SOUND_LIST.map((item) => {
              const isSelected = currentSound === item.id;
              return (
                <div
                  key={item.id}
                  onClick={() => {
                    playNotificationSound(item.id);
                    onSelect(item.id);
                  }}
                  className="px-4 py-3 flex items-center justify-between cursor-pointer hover:bg-white/30 transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center text-xs shrink-0 ${
                        isSelected ? 'bg-sky-500 text-white' : 'bg-white/75 text-sky-600'
                      }`}
                    >
                      <i className={`fa-solid ${item.icon}`}></i>
                    </div>
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold truncate">{item.title}</div>
                      <div className="text-[11px] opacity-65 truncate">{item.desc}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 ml-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        playNotificationSound(item.id);
                      }}
                      className="w-8 h-8 rounded-full bg-white/80 text-sky-600 flex items-center justify-center text-[10px] shadow-xs hover:scale-105 transition"
                      title="Dengarkan Suara"
                    >
                      <i className="fa-solid fa-play pl-0.5"></i>
                    </button>
                    {isSelected && (
                      <i className="fa-solid fa-circle-check text-sky-500 text-sm w-4 text-center"></i>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <button onClick={onClose} className="ios-btn-primary w-full">
            Simpan Pilihan
          </button>
        </div>
      </div>
    </div>
  );
};
