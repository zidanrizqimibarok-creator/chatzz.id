import React, { useState } from 'react';

export const LUMO_LOGO_URL = '/logo.png';

interface Props {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<Props['size']>, string> = {
  xs: 'w-7 h-7 rounded-[9px]',
  sm: 'w-9 h-9 rounded-[11px]',
  md: 'w-12 h-12 rounded-[14px]',
  lg: 'w-16 h-16 rounded-[18px]',
  xl: 'w-20 h-20 rounded-[22px]',
};

export const LumoLogo: React.FC<Props> = ({ size = 'sm', className = '' }) => {
  const [imgError, setImgError] = useState(false);

  if (imgError) {
    return (
      <div
        className={`${SIZE_CLASSES[size]} flex items-center justify-center shrink-0 bg-[#1D4ED8] shadow-sm ${className}`}
        aria-label="Lyinqi Chat"
      >
        <svg viewBox="0 0 64 64" className="w-[70%] h-[70%]" fill="none">
          <path
            d="M14 14h36a8 8 0 0 1 8 8v20a8 8 0 0 1-8 8H24l-10 8V22a8 8 0 0 1 8-8z"
            fill="#ffffff"
          />
          <path
            d="M25 22v18h14"
            stroke="#1D4ED8"
            strokeWidth="6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="42" cy="26" r="4" fill="#0F172A" />
        </svg>
      </div>
    );
  }

  return (
    <img
      src={LUMO_LOGO_URL}
      alt="Lyinqi Chat"
      referrerPolicy="no-referrer"
      onError={() => setImgError(true)}
      className={`${SIZE_CLASSES[size]} object-cover bg-[#1D4ED8] shadow-sm shrink-0 ${className}`}
    />
  );
};
