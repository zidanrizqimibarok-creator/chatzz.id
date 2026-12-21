import React, { useState, useRef, useEffect } from 'react';
import { LumoLogo } from './LumoLogo';
import { AvatarView } from './AvatarView';
import { formatClockTime } from '../utils/dateTime';

interface Props {
  pin: string;
  myName?: string;
  avatarId?: string;
  avatarUrl?: string;
  className?: string;
  isOnline?: boolean;
  isConnected?: boolean;
  mqttStatus?: 'connecting' | 'connected' | 'error';
  onlineCount?: number;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  onCopyPin: () => void;
  onOpenQr: () => void;
  onOpenBroadcast: () => void;
  onOpenGlobal: () => void;
  onOpenBrowser?: () => void;
  onOpenStory: () => void;
  onOpenTools: () => void;
  onOpenProfile: () => void;
  onOpenDeviceTransfer?: () => void;
  onOpenEncryptedBackup?: () => void;
  onLockAccount?: () => void;
  onSignOut?: () => void;
}

export const Header: React.FC<Props> = ({
  pin,
  myName = 'Lyinqi Chat',
  avatarId,
  avatarUrl,
  className = '',
  isOnline = true,
  isConnected = true,
  mqttStatus,
  onlineCount = 1,
  isFullscreen = false,
  onToggleFullscreen,
  onCopyPin,
  onOpenQr,
  onOpenBroadcast,
  onOpenGlobal,
  onOpenBrowser,
  onOpenStory,
  onOpenTools,
  onOpenProfile,
  onOpenDeviceTransfer,
  onOpenEncryptedBackup,
  onLockAccount,
  onSignOut,
}) => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [clockText, setClockText] = useState(() => formatClockTime(Date.now()));
  const [browserOnline, setBrowserOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine !== false
  );
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onNetOnline = () => setBrowserOnline(true);
    const onNetOffline = () => setBrowserOnline(false);
    window.addEventListener('online', onNetOnline);
    window.addEventListener('offline', onNetOffline);
    return () => {
      window.removeEventListener('online', onNetOnline);
      window.removeEventListener('offline', onNetOffline);
    };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setClockText(formatClockTime(Date.now()));
    }, 10000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsMenuOpen(false);
      }
    };
    if (isMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isMenuOpen]);

  const resolvedMqttStatus = mqttStatus || (isConnected ? 'connected' : 'connecting');
  const effectiveOnline = resolvedMqttStatus === 'connected' && browserOnline;
  const effectiveConnecting =
    !effectiveOnline && resolvedMqttStatus === 'connecting' && browserOnline;

  return (
    <header className={`mx-2 mt-2 mb-1 h-14 jelly-bar rounded-[28px] px-3 sm:px-4 flex items-center justify-between relative z-30 select-none shrink-0 ${className}`}>
      {/* Brand & Live Status + Clock */}
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="relative shrink-0">
          <LumoLogo size="sm" />
          <span
            className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-white ${
              effectiveOnline
                ? 'bg-emerald-500'
                : effectiveConnecting
                ? 'bg-sky-400 animate-pulse'
                : 'bg-slate-400'
            }`}
            title={
              effectiveOnline
                ? 'Online'
                : effectiveConnecting
                ? 'Menghubungkan...'
                : 'Offline'
            }
          />
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <h1 className="font-bold text-sm tracking-tight leading-none whitespace-nowrap">
              Lyinqi Chat
            </h1>
          </div>

          <div className="flex items-center gap-1.5 mt-0.5 text-[11px] leading-none">
            <span
              className={`font-semibold whitespace-nowrap ${
                effectiveOnline
                  ? 'text-emerald-600'
                  : effectiveConnecting
                  ? 'text-sky-600'
                  : 'opacity-60'
              }`}
            >
              {effectiveOnline
                ? 'Online'
                : effectiveConnecting
                ? 'Menghubungkan...'
                : 'Offline'}
            </span>
            <span className="opacity-35" aria-hidden="true">·</span>
            <span className="opacity-65 font-mono tabular-nums whitespace-nowrap">
              {clockText}
            </span>
            <span className="opacity-35 hidden sm:inline" aria-hidden="true">·</span>
            <button
              onClick={onCopyPin}
              className="hidden sm:inline-flex font-mono opacity-65 hover:text-sky-600 hover:opacity-100 transition items-center gap-1 cursor-pointer truncate max-w-[130px]"
              title="Salin ID Kontak Lyinqi Chat"
            >
              <span>{pin || '--------'}</span>
              <i className="fa-regular fa-copy text-[9px] opacity-75"></i>
            </button>
          </div>
        </div>
      </div>

      {/* Action Controls */}
      <div className="flex items-center gap-1.5 shrink-0">
        {onOpenBrowser && (
          <button
            onClick={onOpenBrowser}
            className="min-h-[40px] min-w-[40px] sm:px-3.5 rounded-full bg-blue-600/12 hover:bg-blue-600/20 border border-blue-500/25 text-blue-700 dark:text-sky-400 transition flex items-center justify-center gap-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer jelly-press"
            title="Buka Browser LYinqbo"
            aria-label="Buka Browser LYinqbo"
          >
            <i className="fa-solid fa-compass text-xs"></i>
            <span className="hidden sm:inline">LYinqbo</span>
          </button>
        )}

        <button
          onClick={onOpenGlobal}
          className="min-h-[40px] px-3.5 rounded-full bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/30 text-sky-500 transition flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer jelly-press"
          title="Buka Ruang Publik"
        >
          <i className="fa-solid fa-earth-asia text-xs"></i>
          <span>Publik</span>
          {onlineCount > 0 && (
            <span className="text-[10px] font-mono tabular-nums opacity-85">
              ({onlineCount})
            </span>
          )}
        </button>

        {/* Liquid Glass Popover Menu */}
        <div className="relative" ref={menuRef}>
          <button
            onClick={() => setIsMenuOpen(!isMenuOpen)}
            className={`min-h-[40px] min-w-[40px] rounded-full transition flex items-center justify-center text-xs cursor-pointer jelly-press ${
              isMenuOpen ? 'bg-sky-500 text-white' : 'jelly-glass text-sky-600'
            }`}
            title="Menu"
          >
            <i className="fa-solid fa-ellipsis text-base"></i>
          </button>

          {isMenuOpen && (
            <div className="absolute right-0 top-12 w-56 jelly-glass rounded-[28px] py-2 z-50 animate-fade-in-slide select-none shadow-2xl">
              <button
                onClick={() => {
                  setIsMenuOpen(false);
                  onCopyPin();
                }}
                className="w-full px-4 py-2.5 text-left text-xs font-medium jelly-row flex items-center justify-between transition"
              >
                <span className="flex items-center gap-2.5">
                  <i className="fa-regular fa-id-badge text-sky-500 text-xs w-4"></i>
                  <span>Salin ID Saya</span>
                </span>
                <span className="text-[10px] font-mono opacity-60 truncate max-w-[92px]">
                  {pin}
                </span>
              </button>

              {onOpenBrowser && (
                <button
                  onClick={() => {
                    setIsMenuOpen(false);
                    onOpenBrowser();
                  }}
                  className="w-full px-4 py-2.5 text-left text-xs font-medium jelly-row flex items-center gap-2.5 transition"
                >
                  <i className="fa-solid fa-compass text-blue-600 text-xs w-4"></i>
                  <span>Browser LYinqbo</span>
                </button>
              )}

              <button
                onClick={() => {
                  setIsMenuOpen(false);
                  onOpenStory();
                }}
                className="w-full px-4 py-2.5 text-left text-xs font-medium jelly-row flex items-center gap-2.5 transition"
              >
                <i className="fa-solid fa-circle-notch text-sky-500 text-xs w-4"></i>
                <span>Status Cerita</span>
              </button>

              <button
                onClick={() => {
                  setIsMenuOpen(false);
                  onOpenQr();
                }}
                className="w-full px-4 py-2.5 text-left text-xs font-medium jelly-row flex items-center gap-2.5 transition"
              >
                <i className="fa-solid fa-qrcode text-sky-500 text-xs w-4"></i>
                <span>Kode QR &amp; Undangan</span>
              </button>

              <button
                onClick={() => {
                  setIsMenuOpen(false);
                  onOpenBroadcast();
                }}
                className="w-full px-4 py-2.5 text-left text-xs font-medium jelly-row flex items-center gap-2.5 transition"
              >
                <i className="fa-solid fa-tower-broadcast text-sky-500 text-xs w-4"></i>
                <span>Kirim Siaran</span>
              </button>

              {onOpenDeviceTransfer && (
                <button
                  onClick={() => {
                    setIsMenuOpen(false);
                    onOpenDeviceTransfer();
                  }}
                  className="w-full px-4 py-2.5 text-left text-xs font-medium jelly-row flex items-center gap-2.5 transition"
                >
                  <i className="fa-solid fa-mobile-screen text-indigo-500 text-xs w-4"></i>
                  <span>Pindah Perangkat (QR)</span>
                </button>
              )}

              {onOpenEncryptedBackup && (
                <button
                  onClick={() => {
                    setIsMenuOpen(false);
                    onOpenEncryptedBackup();
                  }}
                  className="w-full px-4 py-2.5 text-left text-xs font-medium jelly-row flex items-center gap-2.5 transition"
                >
                  <i className="fa-solid fa-shield-halved text-emerald-500 text-xs w-4"></i>
                  <span>Cadangan .vault</span>
                </button>
              )}

              {onToggleFullscreen && (
                <button
                  onClick={() => {
                    setIsMenuOpen(false);
                    onToggleFullscreen();
                  }}
                  className="w-full px-4 py-2.5 text-left text-xs font-medium jelly-row flex items-center gap-2.5 transition"
                >
                  <i
                    className={`fa-solid ${
                      isFullscreen ? 'fa-compress' : 'fa-expand'
                    } opacity-65 text-xs w-4`}
                  ></i>
                  <span>{isFullscreen ? 'Keluar Layar Penuh' : 'Layar Penuh'}</span>
                </button>
              )}

              <div className="my-1 border-t border-slate-400/15"></div>

              <button
                onClick={() => {
                  setIsMenuOpen(false);
                  onOpenTools();
                }}
                className="w-full px-4 py-2.5 text-left text-xs font-medium jelly-row flex items-center gap-2.5 transition"
              >
                <i className="fa-solid fa-gear opacity-65 text-xs w-4"></i>
                <span>Pengaturan</span>
              </button>

              {onLockAccount && (
                <button
                  onClick={() => {
                    setIsMenuOpen(false);
                    onLockAccount();
                  }}
                  className="w-full px-4 py-2.5 text-left text-xs font-medium hover:bg-amber-500/15 text-amber-600 flex items-center gap-2.5 transition"
                >
                  <i className="fa-solid fa-lock text-xs w-4"></i>
                  <span>Kunci Aplikasi</span>
                </button>
              )}

              {onSignOut && (
                <button
                  onClick={() => {
                    setIsMenuOpen(false);
                    onSignOut();
                  }}
                  className="w-full px-4 py-2.5 text-left text-xs font-medium hover:bg-rose-500/15 text-rose-500 flex items-center gap-2.5 transition"
                >
                  <i className="fa-solid fa-right-from-bracket text-xs w-4"></i>
                  <span>Keluar Akun</span>
                </button>
              )}
            </div>
          )}
        </div>

        <button
          onClick={onOpenProfile}
          className="min-h-[40px] min-w-[40px] rounded-full jelly-glass text-sky-600 transition flex items-center justify-center cursor-pointer jelly-press p-0.5"
          title="Profil & Foto"
        >
          <AvatarView
            name={myName}
            seed={pin}
            avatarUrl={avatarUrl}
            avatarId={avatarId}
            size="sm"
          />
        </button>
      </div>
    </header>
  );
};
