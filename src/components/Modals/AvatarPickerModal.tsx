import React, { useRef, useState } from 'react';
import { AVATAR_PRESETS, AvatarView } from '../AvatarView';
import { processProfilePhotoFile } from '../../utils/imageCrop';

interface Props {
  isOpen: boolean;
  currentAvatar: string;
  currentAvatarUrl?: string;
  userName?: string;
  onClose: () => void;
  onSelect: (avatarId: string) => void;
  onSelectPhoto?: (avatarUrl: string) => void;
}

export const AvatarPickerModal: React.FC<Props> = ({
  isOpen,
  currentAvatar,
  currentAvatarUrl = '',
  userName = 'Lyinqi Chat',
  onClose,
  onSelect,
  onSelectPhoto,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  if (!isOpen) return null;

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrMsg('');
    setBusy(true);
    try {
      const processed = await processProfilePhotoFile(file);
      onSelectPhoto?.(processed);
      onClose();
    } catch (err: any) {
      setErrMsg(err?.message || 'Gagal memproses foto.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ios-backdrop" onClick={onClose}>
      <div className="ios-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="w-10 h-1.5 rounded-full bg-slate-400/30 mx-auto mt-2.5 sm:hidden shrink-0" />
        <div className="px-5 py-3.5 border-b border-slate-400/15 flex items-center justify-between">
          <div className="w-12" />
          <h3 className="text-[15px] font-bold">Foto Profil &amp; Avatar</h3>
          <button
            onClick={onClose}
            className="text-[13px] text-sky-500 font-bold w-12 text-right"
          >
            Tutup
          </button>
        </div>

        <div className="p-5 space-y-4">
          {onSelectPhoto && (
            <div className="jelly-glass rounded-[24px] p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <AvatarView
                  name={userName}
                  avatarUrl={currentAvatarUrl}
                  avatarId={currentAvatar}
                  size="md"
                />
                <div className="min-w-0">
                  <div className="text-xs font-bold">Foto Galeri Sendiri</div>
                  <div className="text-[11px] opacity-65 truncate">
                    {currentAvatarUrl ? 'Foto profil kustom aktif' : 'Unggah foto dari HP / galeri'}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {currentAvatarUrl && (
                  <button
                    type="button"
                    onClick={() => onSelectPhoto('')}
                    className="px-2.5 py-1.5 rounded-full bg-rose-500/12 text-rose-500 text-[11px] font-semibold"
                  >
                    Hapus
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3.5 py-2 rounded-full bg-sky-500 text-white text-xs font-semibold shadow-sm jelly-press"
                >
                  {busy ? 'Memuat...' : 'Pilih Foto'}
                </button>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleUpload}
                className="hidden"
              />
            </div>
          )}

          {errMsg && <p className="text-[11px] text-rose-500 text-center">{errMsg}</p>}

          <div>
            <p className="text-[11px] font-semibold opacity-60 uppercase tracking-wider mb-2 px-1">
              Atau Pilih Ikon Avatar
            </p>
            <div className="grid grid-cols-4 gap-3">
              {AVATAR_PRESETS.map((av) => {
                const isSelected = !currentAvatarUrl && currentAvatar === av.id;
                return (
                  <button
                    key={av.id}
                    onClick={() => {
                      if (currentAvatarUrl && onSelectPhoto) onSelectPhoto('');
                      onSelect(av.id);
                      onClose();
                    }}
                    className={`flex flex-col items-center p-2.5 rounded-[22px] transition jelly-press ${
                      isSelected
                        ? 'bg-sky-500/15 ring-2 ring-sky-500'
                        : 'jelly-glass hover:brightness-105'
                    }`}
                  >
                    <div
                      className={`w-11 h-11 rounded-full bg-gradient-to-br ${av.bg} flex items-center justify-center text-white text-base mb-1.5 shadow-sm border border-white/50`}
                    >
                      <i className={`fa-solid ${av.icon}`}></i>
                    </div>
                    <span className="text-[11px] font-semibold truncate max-w-full">
                      {av.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
