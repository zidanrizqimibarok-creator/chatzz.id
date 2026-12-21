import React, { useState } from 'react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onAddContact: (pin: string, customName?: string) => void;
}

export const AddContactModal: React.FC<Props> = ({ isOpen, onClose, onAddContact }) => {
  const [pin, setPin] = useState('');
  const [customName, setCustomName] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  if (!isOpen) return null;

  const handleSave = () => {
    setErrorMsg('');
    const trimmed = pin.trim().toUpperCase();
    if (!trimmed || trimmed.length < 6 || trimmed.length > 16) {
      setErrorMsg('Masukkan ID Lyinqi Chat yang valid (contoh: LV-82K9-XP41).');
      return;
    }
    onAddContact(trimmed, customName.trim() || undefined);
    setPin('');
    setCustomName('');
    setErrorMsg('');
  };

  return (
    <div className="ios-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="ios-sheet p-5">
        <div className="w-10 h-1.5 bg-slate-400/30 rounded-full mx-auto sm:hidden -mt-1 mb-3"></div>
        <div className="flex items-center justify-between mb-1">
          <h3 className="font-bold text-base">Tambah &amp; Simpan Kontak</h3>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full jelly-glass flex items-center justify-center text-sm opacity-70 hover:opacity-100"
          >
            &times;
          </button>
        </div>
        <p className="text-xs opacity-65 mb-3">
          Masukkan ID Lyinqi Chat dan beri nama panggilan sesuai keinginanmu (seperti kontak WhatsApp).
        </p>

        {errorMsg && (
          <div className="bg-rose-500/15 text-rose-500 text-xs p-2.5 rounded-2xl mb-3 font-medium">
            {errorMsg}
          </div>
        )}

        <div className="space-y-3 mb-4">
          <div>
            <label className="text-[11px] font-semibold opacity-65 uppercase tracking-wider block mb-1">
              ID Lyinqi Chat Teman
            </label>
            <input
              type="text"
              value={pin}
              onChange={(e) => setPin(e.target.value.toUpperCase())}
              onKeyDown={(e) => e.key === 'Enter' && handleSave()}
              placeholder="Contoh: LV-82K9-XP41"
              maxLength={16}
              autoFocus
              className="ios-input uppercase font-mono font-bold tracking-wider text-center"
            />
          </div>

          <div>
            <label className="text-[11px] font-semibold opacity-65 uppercase tracking-wider block mb-1">
              Simpan Sebagai (Opsional)
            </label>
            <input
              type="text"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSave()}
              placeholder="Contoh: Budi Kantor, Ibu, Rina..."
              maxLength={28}
              className="ios-input"
            />
          </div>
        </div>

        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="flex-1 ios-btn-secondary">
            Batal
          </button>
          <button type="button" onClick={handleSave} className="flex-1 ios-btn-primary">
            Simpan Kontak
          </button>
        </div>
      </div>
    </div>
  );
};

