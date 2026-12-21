import React from 'react';

interface Props {
  text: string;
  isMe?: boolean;
  onSelectPin?: (pin: string) => void;
  onOpenUrl?: (url: string) => void;
}

const TOKEN_REGEX = /(https?:\/\/[^\s<>"']+|LV-[A-Z0-9]{4}-[A-Z0-9]{4})/gi;

export const RichMessageText: React.FC<Props> = ({ text, isMe, onSelectPin, onOpenUrl }) => {
  const parts = text.split(TOKEN_REGEX);

  return (
    <p className="text-[14px] sm:text-[13.5px] whitespace-pre-wrap break-words leading-snug">
      {parts.map((part, idx) => {
        if (!part) return null;

        if (/^https?:\/\//i.test(part)) {
          return (
            <a
              key={idx}
              href={part}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                e.stopPropagation();
                if (onOpenUrl) {
                  e.preventDefault();
                  onOpenUrl(part);
                }
              }}
              className={`underline font-medium break-all ${
                isMe ? 'text-white' : 'text-sky-600'
              }`}
              title={onOpenUrl ? 'Buka di browser LYinqbo' : 'Buka tautan'}
            >
              {part}
            </a>
          );
        }

        if (/^LV-[A-Z0-9]{4}-[A-Z0-9]{4}$/i.test(part) && onSelectPin) {
          const normalizedPin = part.toUpperCase();
          return (
            <button
              key={idx}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectPin(normalizedPin);
              }}
              className={`font-mono font-bold underline px-1 rounded ${
                isMe ? 'text-white bg-white/15' : 'text-sky-600 bg-sky-500/10'
              }`}
              title={`Buka atau simpan kontak ${normalizedPin}`}
            >
              {normalizedPin}
            </button>
          );
        }

        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </p>
  );
};
