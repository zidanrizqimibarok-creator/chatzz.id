import React, { useState, useEffect } from 'react';

interface Props {
  isOpen: boolean;
  pin: string;
  currentNickname: string;
  originalName?: string;
  onClose: () => void;
  onSave: (pin: string, newNickname: string) => void;
}

export const NicknameModal: React.FC<Props> = ({
  isOpen,
  pin,
  currentNickname,
  originalName,
  onClose,
  onSave,
}) => {
  const [nickname, setNickname] = useState(currentNickname);

  useEffect(() => {
    setNickname(currentNickname);
  }, [currentNickname, isOpen]);

  if (!isOpen) return null;

  const handleSave = () => {
    onSave(pin, nickname.trim());
    onClose();
  };

  const handleResetOriginal = () => {
    onSave(pin, '');
    onClose();
  };

  return (
    <div className="ios-backdrop" onClick={onClose}>
      <div className="ios-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="w-9 h-1.5 rounded-full bg-slate-400/30 mx-auto mt-2.5 sm:hidden shrink-0" />
        <div className="px-5 pt-4 pb-3 border-b border-slate-400/15 flex items-center justify-between">
          <button onClick={onClose} className="text-[13px] text-sky-500 font-medium">
            Batal
          </button>
          <h3 className="text-[15px] font-bold">Simpan / Ubah Nama</h3>
          <button onClick={handleSave} className="text-[13px] text-sky-500 font-semibold">
            Simpan
          </button>
        </div>
        <div className="p-5 space-y-3">
          <div className="jelly-glass rounded-2xl p-3 text-xs space-y-1">
            <div className="flex items-center justify-between">
              <span className="opacity-65">ID Lyinqi Chat</span>
              <span className="font-mono font-bold text-sky-500">{pin}</span>
            </div>
            {originalName && (
              <div className="flex items-center justify-between">
                <span className="opacity-65">Nama Profil Asli</span>
                <span className="font-semibold truncate max-w-[170px]">{originalName}</span>
              </div>
            )}
          </div>

          <div>
            <label className="text-[11px] font-semibold opacity-65 uppercase tracking-wider block mb-1.5">
              Nama Kontak Versi Kamu
            </label>
            <input
              type="text"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="Ketik nama kontak bebas..."
              maxLength={28}
              className="ios-input"
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSave();
              }}
            />
          </div>

          <div className="flex gap-2 pt-1">
            {originalName && (
              <button
                type="button"
                onClick={handleResetOriginal}
                className="flex-1 ios-btn-secondary"
              >
                Gunakan Nama Asli
              </button>
            )}
            <button type="button" onClick={handleSave} className="flex-1 ios-btn-primary">
              Simpan Nama
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

