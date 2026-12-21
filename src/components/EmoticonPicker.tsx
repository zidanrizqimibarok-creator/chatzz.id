import React, { useState } from 'react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (emoticon: string) => void;
  onSendSticker?: (emoji: string) => void;
}

const STICKER_CATEGORIES: { label: string; emojis: string[] }[] = [
  {
    label: 'Ekspresi & Hati',
    emojis: [
      '☺️', '😊', '🥰', '😍', '😘', '🤗', '😇', '🥹',
      '😂', '🤣', '😎', '🤔', '🥺', '😭', '🤯', '🥳',
      '😴', '🫡', '👀', '💀', '❤️', '💖', '🫶', '✨',
    ],
  },
  {
    label: 'Gestur & Aksi',
    emojis: [
      '👋', '👍', '👏', '🙌', '🙏', '🤝', '✌️', '🔥',
      '⚡', '🎉', '💯', '🚀', '☕', '🎵', '🌟', '💎',
    ],
  },
];

export const EmoticonPicker: React.FC<Props> = ({
  isOpen,
  onClose,
  onSelect,
  onSendSticker,
}) => {
  const [sendMode, setSendMode] = useState<'sticker' | 'text'>(
    onSendSticker ? 'sticker' : 'text'
  );

  if (!isOpen) return null;

  const handlePick = (emoji: string) => {
    if (sendMode === 'sticker' && onSendSticker) {
      onSendSticker(emoji);
      onClose();
    } else {
      onSelect(emoji);
    }
  };

  return (
    <div className="absolute bottom-14 left-2 sm:left-3 jelly-glass rounded-[28px] p-3.5 w-72 z-30 animate-fade-in-slide select-none shadow-2xl">
      <div className="flex justify-between items-center mb-2.5 pb-2 border-b border-slate-400/15">
        {onSendSticker ? (
          <div className="flex items-center gap-0.5 p-0.5 jelly-glass rounded-full">
            <button
              type="button"
              onClick={() => setSendMode('sticker')}
              className={`px-3 py-1 rounded-full text-[11px] font-semibold transition ${
                sendMode === 'sticker'
                  ? 'bg-sky-500 text-white shadow-xs'
                  : 'opacity-65 hover:opacity-100'
              }`}
            >
              Kirim Stiker
            </button>
            <button
              type="button"
              onClick={() => setSendMode('text')}
              className={`px-3 py-1 rounded-full text-[11px] font-semibold transition ${
                sendMode === 'text'
                  ? 'bg-sky-500 text-white shadow-xs'
                  : 'opacity-65 hover:opacity-100'
              }`}
            >
              Sisipkan
            </button>
          </div>
        ) : (
          <span className="text-xs font-semibold">Stiker &amp; Emoji</span>
        )}
        <button
          type="button"
          onClick={onClose}
          className="w-7 h-7 rounded-full jelly-glass flex items-center justify-center text-sm font-semibold jelly-press"
        >
          &times;
        </button>
      </div>

      <div className="space-y-3 max-h-60 overflow-y-auto pr-0.5">
        {STICKER_CATEGORIES.map((cat) => (
          <div key={cat.label}>
            <span className="text-[11px] font-semibold opacity-65 block mb-1.5">
              {cat.label}
            </span>
            <div className="grid grid-cols-8 gap-1">
              {cat.emojis.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => handlePick(emoji)}
                  className="h-8 w-8 flex items-center justify-center rounded-full jelly-row active:scale-115 transition-transform text-xl cursor-pointer"
                  title={
                    sendMode === 'sticker'
                      ? `Kirim stiker animasi ${emoji}`
                      : `Tambahkan ${emoji}`
                  }
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      <p className="text-[10px] opacity-65 mt-2.5 pt-2 border-t border-slate-400/15">
        {sendMode === 'sticker'
          ? 'Ketuk emoji untuk kirim sebagai stiker animasi Lyinqi Chat.'
          : 'Kirim 1–3 emoji saja untuk animasi stiker otomatis.'}
      </p>
    </div>
  );
};
