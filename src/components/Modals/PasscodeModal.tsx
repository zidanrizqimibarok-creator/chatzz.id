import React, { useState } from 'react';

interface Props {
  isOpen: boolean;
  isSettingUp?: boolean;
  savedPasscode: string;
  onClose: () => void;
  onSuccess: (code?: string) => void;
}

export const PasscodeModal: React.FC<Props> = ({
  isOpen,
  isSettingUp = false,
  savedPasscode,
  onClose,
  onSuccess,
}) => {
  const [inputCode, setInputCode] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  if (!isOpen) return null;

  const handleDigit = (digit: string) => {
    if (inputCode.length < 4) {
      const next = inputCode + digit;
      setInputCode(next);
      setErrorMsg('');

      if (next.length === 4) {
        if (isSettingUp) {
          onSuccess(next);
          setInputCode('');
        } else {
          if (next === savedPasscode) {
            onSuccess();
            setInputCode('');
          } else {
            setErrorMsg('PIN Salah! Coba lagi.');
            setTimeout(() => setInputCode(''), 450);
          }
        }
      }
    }
  };

  const handleBackspace = () => {
    setInputCode(inputCode.slice(0, -1));
    setErrorMsg('');
  };

  return (
    <div className="fixed inset-0 lumo-overlay-bg z-[200] flex items-center justify-center p-4 select-none">
      <div className="jelly-glass rounded-[36px] w-full max-w-xs p-6 text-center flex flex-col items-center animate-fade-in-slide">
        <div className="w-12 h-12 rounded-full bg-sky-500/15 text-sky-500 flex items-center justify-center text-lg mb-3">
          <i className="fa-solid fa-lock"></i>
        </div>

        <h3 className="font-bold text-base mb-1">
          {isSettingUp ? 'Atur 4-Digit PIN' : 'Masukkan Kode Sandi'}
        </h3>
        <p className="text-xs opacity-65 mb-5">
          {isSettingUp
            ? 'Masukkan 4 angka untuk mengunci Lyinqi Chat'
            : 'Masukkan 4-digit PIN untuk membuka'}
        </p>

        {/* 4 Liquid Dots */}
        <div className="flex gap-4 mb-5">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className={`w-3.5 h-3.5 rounded-full border-2 transition-all ${
                inputCode.length > idx
                  ? 'bg-sky-500 border-sky-500 scale-115 shadow-sm'
                  : 'border-slate-400/40 bg-transparent'
              }`}
            />
          ))}
        </div>

        {errorMsg && (
          <div className="text-xs text-rose-500 font-semibold mb-3">
            {errorMsg}
          </div>
        )}

        {/* Liquid Glass Keypad */}
        <div className="grid grid-cols-3 gap-3.5 w-full max-w-[230px]">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((num) => (
            <button
              key={num}
              onClick={() => handleDigit(num)}
              className="w-16 h-16 rounded-full jelly-glass hover:brightness-105 active:bg-sky-500 active:text-white font-semibold text-xl transition mx-auto flex items-center justify-center jelly-press font-mono tabular-nums"
            >
              {num}
            </button>
          ))}
          <button
            onClick={() => {
              if (isSettingUp) {
                onSuccess('');
                setInputCode('');
              } else {
                onClose();
              }
            }}
            className="w-16 h-16 rounded-full opacity-65 hover:opacity-100 text-xs font-semibold mx-auto flex items-center justify-center jelly-press"
          >
            {isSettingUp ? 'Hapus' : 'Batal'}
          </button>
          <button
            onClick={() => handleDigit('0')}
            className="w-16 h-16 rounded-full jelly-glass hover:brightness-105 active:bg-sky-500 active:text-white font-semibold text-xl transition mx-auto flex items-center justify-center jelly-press font-mono tabular-nums"
          >
            0
          </button>
          <button
            onClick={handleBackspace}
            className="w-16 h-16 rounded-full opacity-75 hover:opacity-100 text-base mx-auto flex items-center justify-center transition jelly-press"
          >
            <i className="fa-solid fa-delete-left"></i>
          </button>
        </div>
      </div>
    </div>
  );
};
