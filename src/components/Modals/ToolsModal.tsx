import React, { useState, useEffect } from 'react';
import { AppTheme, AutoLockOption } from '../../types';
import {
  getNotificationStatus,
  getNotificationStatusAsync,
  isNativeApp,
  NotificationStatusKind,
  requestNotificationPermissionDetailed,
  showWebNotification,
} from '../../utils/webNotification';
import { playMessageSound } from '../../utils/sound';
import { LUMO_APP_VERSION } from '../../config/version';
import type { PushRegistrationState } from '../../lib/pushNotifications';
import type { UpdateCheckStatus } from './InAppUpdateModal';

interface Props {
  isOpen: boolean;
  currentTheme: AppTheme;
  hasPasscode: boolean;
  shareOnlineStatus?: boolean;
  autoLockOption?: AutoLockOption;
  accountId?: string;
  deviceId?: string;
  accountName?: string;
  accountStatus?: string;
  avatarUrl?: string;
  googleEmail?: string;
  supabaseUuid?: string;
  pushState?: PushRegistrationState;
  onRefreshPush?: () => Promise<void> | void;
  onClose: () => void;
  onSelectTheme: (theme: AppTheme) => void;
  onToggleShareOnlineStatus?: (val: boolean) => void;
  onSelectAutoLock?: (opt: AutoLockOption) => void;
  onOpenBroadcast: () => void;
  onOpenQr: () => void;
  onOpenGroupChat: () => void;
  onOpenPasscodeSetup: () => void;
  onOpenSoundModal: () => void;
  onOpenNowPlaying: () => void;
  onOpenAvatarPicker: () => void;
  onOpenStats: () => void;
  onOpenProfile: () => void;
  onExportBackup: () => void;
  onClearCache: () => void;
  onOpenDebug?: () => void;
  onOpenDeviceTransfer?: () => void;
  onOpenEncryptedBackup?: () => void;
  onViewRecoveryKey?: () => void;
  onSignOut?: () => void;
}

export const ToolsModal: React.FC<Props> = ({
  isOpen,
  currentTheme,
  hasPasscode,
  shareOnlineStatus = true,
  autoLockOption = 0,
  accountId,
  deviceId,
  accountName = 'Lyinqi User',
  accountStatus = 'Tersedia di Lyinqi Chat',
  avatarUrl,
  googleEmail,
  supabaseUuid,
  pushState = 'idle',
  onRefreshPush,
  onClose,
  onSelectTheme,
  onToggleShareOnlineStatus,
  onSelectAutoLock,
  onOpenBroadcast,
  onOpenQr,
  onOpenGroupChat,
  onOpenPasscodeSetup,
  onOpenSoundModal,
  onOpenNowPlaying,
  onOpenAvatarPicker,
  onOpenStats,
  onOpenProfile,
  onExportBackup,
  onClearCache,
  onOpenDebug,
  onOpenDeviceTransfer,
  onOpenEncryptedBackup,
  onViewRecoveryKey,
  onSignOut,
}) => {
  const [notifPermission, setNotifPermission] = useState<NotificationStatusKind>(() => getNotificationStatus());
  const [notifFeedback, setNotifFeedback] = useState<string>('');
  const [updateStatus, setUpdateStatus] = useState<UpdateCheckStatus | null>(null);
  const [activeSubView, setActiveSubView] = useState<'main' | 'theme' | 'privacy' | 'notif'>('main');

  const nativeApk = isNativeApp();

  useEffect(() => {
    setNotifPermission(getNotificationStatus());
    setNotifFeedback('');
    setUpdateStatus(null);
    if (isOpen) {
      setActiveSubView('main');
      getNotificationStatusAsync().then((perm) => setNotifPermission(perm));
    }
  }, [isOpen]);

  useEffect(() => {
    const handleUpdateStatus = (ev: Event) => {
      const detail = (ev as CustomEvent<UpdateCheckStatus>).detail;
      if (detail) setUpdateStatus(detail);
    };
    window.addEventListener('lumo-update-status', handleUpdateStatus);
    return () => window.removeEventListener('lumo-update-status', handleUpdateStatus);
  }, []);

  if (!isOpen) return null;

  const handleRequestNotif = () => {
    requestNotificationPermissionDetailed().then(async (res) => {
      setNotifPermission(res.permission);
      setNotifFeedback(res.message);
      if (res.granted) {
        await onRefreshPush?.();
        showWebNotification(
          'Notifikasi Lyinqi Chat Aktif',
          'Anda akan menerima pemberitahuan saat ada pesan & panggilan masuk!'
        );
        playMessageSound('lumo-chime');
      }
    });
  };

  const jellyThemes: { id: AppTheme; label: string; desc: string; swatch: string }[] = [
    {
      id: 'jelly-blue',
      label: 'Lyinqi Jelly Biru (Bawaan)',
      desc: 'Kaca cair tembus pandang & gradasi biru kristal',
      swatch: 'from-sky-400 to-blue-600',
    },
    {
      id: 'jelly-aqua',
      label: 'Aqua Kristal',
      desc: 'Sentuhan cyan lembut dan segar seperti tetesan air',
      swatch: 'from-cyan-300 to-teal-500',
    },
    {
      id: 'jelly-mint',
      label: 'Mint Jelly',
      desc: 'Nuansa hijau zamrud tembus pandang yang tenang',
      swatch: 'from-emerald-300 to-emerald-600',
    },
    {
      id: 'jelly-dark',
      label: 'Obsidian Gelap',
      desc: 'Kaca gelap berasap yang nyaman di malam hari',
      swatch: 'from-slate-700 to-slate-950',
    },
    {
      id: 'jelly-rose',
      label: 'Rose Jelly',
      desc: 'Kilau merah muda lembut dengan aura pastel',
      swatch: 'from-rose-400 to-pink-600',
    },
  ];

  const isThemeActive = (id: AppTheme) => {
    if (currentTheme === id) return true;
    if (id === 'jelly-blue' && (currentTheme === 'ios-slate' || currentTheme === 'telegram-blue')) return true;
    if (id === 'jelly-mint' && currentTheme === 'whatsapp-emerald') return true;
    if (id === 'jelly-dark' && currentTheme === 'telegram-dark') return true;
    if (id === 'jelly-rose' && currentTheme === 'sakura-blush') return true;
    return false;
  };

  return (
    <div className="ios-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="ios-sheet-wide max-h-[92dvh] flex flex-col">
        {/* Header */}
        <div className="px-5 pt-4 pb-3 border-b border-white/40 shrink-0 flex items-center justify-between">
          <div className="flex items-center gap-2">
            {activeSubView !== 'main' && (
              <button
                type="button"
                onClick={() => setActiveSubView('main')}
                className="w-8 h-8 rounded-full jelly-glass flex items-center justify-center text-sky-600 text-xs font-bold mr-1 jelly-press"
              >
                <i className="fa-solid fa-chevron-left"></i>
              </button>
            )}
            <div>
              <h3 className="font-extrabold text-base tracking-tight">
                {activeSubView === 'theme'
                  ? 'Tema & Tampilan'
                  : activeSubView === 'privacy'
                  ? 'Privasi & Keamanan'
                  : activeSubView === 'notif'
                  ? 'Notifikasi & Suara'
                  : 'Pengaturan Lyinqi Chat'}
              </h3>
              <p className="text-[11px] opacity-65">
                {activeSubView === 'main' ? 'Pengaturan akun, tampilan & obrolan' : 'Sesuaikan preferensi Anda'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-full jelly-glass flex items-center justify-center text-sm font-semibold jelly-press cursor-pointer"
          >
            &times;
          </button>
        </div>

        {/* Scrollable Settings Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {activeSubView === 'main' && (
            <>
              {/* Profile Header Card */}
              <div
                onClick={onOpenProfile}
                className="jelly-glass rounded-[28px] p-4 flex items-center gap-3.5 cursor-pointer hover:brightness-105 transition jelly-press shadow-sm"
              >
                <div className="relative shrink-0">
                  <div className="w-14 h-14 rounded-full bg-gradient-to-br from-sky-400 to-indigo-600 flex items-center justify-center text-white font-bold text-lg overflow-hidden shadow-md border-2 border-white/80">
                    {avatarUrl ? (
                      <img src={avatarUrl} alt={accountName} className="w-full h-full object-cover" />
                    ) : (
                      <span>{accountName.charAt(0).toUpperCase()}</span>
                    )}
                  </div>
                  <span className="absolute bottom-0 right-0 w-4 h-4 rounded-full bg-emerald-500 border-2 border-white" />
                </div>

                <div className="flex-1 min-w-0">
                  <h4 className="font-bold text-[15px] truncate">{accountName}</h4>
                  {googleEmail ? (
                    <p className="text-xs text-sky-600 dark:text-sky-400 truncate mt-0.5 font-medium">
                      {googleEmail}
                    </p>
                  ) : (
                    <p className="text-xs opacity-75 truncate mt-0.5">{accountStatus}</p>
                  )}
                  <div className="flex items-center flex-wrap gap-2 mt-1 text-[11px] font-mono text-sky-600 font-semibold">
                    <span>PIN: {accountId || '--------'}</span>
                    {googleEmail && (
                      <span className="text-[10px] font-sans text-emerald-600 font-bold">
                        · Cloud Sync Aktif
                      </span>
                    )}
                    {supabaseUuid && !googleEmail && (
                      <span className="opacity-55 truncate max-w-[110px]" title={supabaseUuid}>
                        · {supabaseUuid.slice(0, 8)}
                      </span>
                    )}
                  </div>
                </div>

                <i className="fa-solid fa-chevron-right text-xs opacity-40 pr-1"></i>
              </div>

              {/* Grouped Settings Rows (WhatsApp / Telegram Style) */}
              <div className="space-y-3">
                {/* Group 1: Chat & Appearance */}
                <div className="jelly-glass rounded-[28px] overflow-hidden divide-y divide-slate-400/15">
                  <button
                    type="button"
                    onClick={() => setActiveSubView('theme')}
                    className="w-full px-4 py-3.5 text-left flex items-center justify-between hover:bg-white/30 transition cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full bg-sky-500/15 text-sky-600 flex items-center justify-center text-sm shadow-xs">
                        <i className="fa-solid fa-palette"></i>
                      </div>
                      <div>
                        <div className="text-xs font-semibold">Tema &amp; Tampilan</div>
                        <div className="text-[11px] opacity-65">Jelly biru, aqua, mint, obsidian gelap</div>
                      </div>
                    </div>
                    <i className="fa-solid fa-chevron-right text-xs opacity-40 pr-1"></i>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveSubView('privacy')}
                    className="w-full px-4 py-3.5 text-left flex items-center justify-between hover:bg-white/30 transition cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full bg-emerald-500/15 text-emerald-600 flex items-center justify-center text-sm shadow-xs">
                        <i className="fa-solid fa-shield-halved"></i>
                      </div>
                      <div>
                        <div className="text-xs font-semibold">Privasi &amp; Keamanan</div>
                        <div className="text-[11px] opacity-65">Status online, PIN kunci layar, auto-lock</div>
                      </div>
                    </div>
                    <i className="fa-solid fa-chevron-right text-xs opacity-40 pr-1"></i>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveSubView('notif')}
                    className="w-full px-4 py-3.5 text-left flex items-center justify-between hover:bg-white/30 transition cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full bg-amber-500/15 text-amber-600 flex items-center justify-center text-sm shadow-xs">
                        <i className="fa-solid fa-bell"></i>
                      </div>
                      <div>
                        <div className="text-xs font-semibold">Notifikasi &amp; Suara</div>
                        <div className="text-[11px] opacity-65">Pemberitahuan pesan masuk &amp; nada dering</div>
                      </div>
                    </div>
                    <i className="fa-solid fa-chevron-right text-xs opacity-40 pr-1"></i>
                  </button>
                </div>

                {/* Group 2: Quick Features & Tools */}
                <div className="jelly-glass rounded-[28px] overflow-hidden divide-y divide-slate-400/15">
                  <button
                    type="button"
                    onClick={onOpenQr}
                    className="w-full px-4 py-3.5 text-left flex items-center justify-between hover:bg-white/30 transition cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full bg-sky-500/15 text-sky-600 flex items-center justify-center text-sm shadow-xs">
                        <i className="fa-solid fa-qrcode"></i>
                      </div>
                      <div>
                        <div className="text-xs font-semibold">Kode QR &amp; Undangan</div>
                        <div className="text-[11px] opacity-65">Bagikan ID atau pindai kontak baru</div>
                      </div>
                    </div>
                    <i className="fa-solid fa-chevron-right text-xs opacity-40 pr-1"></i>
                  </button>

                  <button
                    type="button"
                    onClick={onOpenBroadcast}
                    className="w-full px-4 py-3.5 text-left flex items-center justify-between hover:bg-white/30 transition cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full bg-indigo-500/15 text-indigo-600 flex items-center justify-center text-sm shadow-xs">
                        <i className="fa-solid fa-tower-broadcast"></i>
                      </div>
                      <div>
                        <div className="text-xs font-semibold">Kirim Siaran (Broadcast)</div>
                        <div className="text-[11px] opacity-65">Kirim pesan massal ke seluruh kontak</div>
                      </div>
                    </div>
                    <i className="fa-solid fa-chevron-right text-xs opacity-40 pr-1"></i>
                  </button>

                  <button
                    type="button"
                    onClick={onOpenGroupChat}
                    className="w-full px-4 py-3.5 text-left flex items-center justify-between hover:bg-white/30 transition cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full bg-emerald-500/15 text-emerald-600 flex items-center justify-center text-sm shadow-xs">
                        <i className="fa-solid fa-users"></i>
                      </div>
                      <div>
                        <div className="text-xs font-semibold">Buat Grup Diskusi</div>
                        <div className="text-[11px] opacity-65">Grup obrolan dengan polling &amp; anggota banyak</div>
                      </div>
                    </div>
                    <i className="fa-solid fa-chevron-right text-xs opacity-40 pr-1"></i>
                  </button>

                  <button
                    type="button"
                    onClick={onOpenNowPlaying}
                    className="w-full px-4 py-3.5 text-left flex items-center justify-between hover:bg-white/30 transition cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full bg-rose-500/15 text-rose-600 flex items-center justify-center text-sm shadow-xs">
                        <i className="fa-solid fa-music"></i>
                      </div>
                      <div>
                        <div className="text-xs font-semibold">Status Musik (Now Playing)</div>
                        <div className="text-[11px] opacity-65">Tampilkan lagu favorit di profil</div>
                      </div>
                    </div>
                    <i className="fa-solid fa-chevron-right text-xs opacity-40 pr-1"></i>
                  </button>

                  <button
                    type="button"
                    onClick={onOpenStats}
                    className="w-full px-4 py-3.5 text-left flex items-center justify-between hover:bg-white/30 transition cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full bg-cyan-500/15 text-cyan-600 flex items-center justify-center text-sm shadow-xs">
                        <i className="fa-solid fa-chart-pie"></i>
                      </div>
                      <div>
                        <div className="text-xs font-semibold">Statistik Aktivitas</div>
                        <div className="text-[11px] opacity-65">Jumlah pesan, stiker &amp; VN terkirim</div>
                      </div>
                    </div>
                    <i className="fa-solid fa-chevron-right text-xs opacity-40 pr-1"></i>
                  </button>
                </div>

                {/* Group 3: Account, Backup & Updates */}
                <div className="jelly-glass rounded-[28px] overflow-hidden divide-y divide-slate-400/15">
                  {onOpenDeviceTransfer && (
                    <button
                      type="button"
                      onClick={onOpenDeviceTransfer}
                      className="w-full px-4 py-3.5 text-left flex items-center justify-between hover:bg-white/30 transition cursor-pointer"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-full bg-indigo-500/15 text-indigo-600 flex items-center justify-center text-sm shadow-xs">
                          <i className="fa-solid fa-mobile-screen"></i>
                        </div>
                        <div>
                          <div className="text-xs font-semibold">Pindah Perangkat (QR)</div>
                          <div className="text-[11px] opacity-65">Transfer akun antar HP dengan aman</div>
                        </div>
                      </div>
                      <i className="fa-solid fa-chevron-right text-xs opacity-40 pr-1"></i>
                    </button>
                  )}

                  {onOpenEncryptedBackup && (
                    <button
                      type="button"
                      onClick={onOpenEncryptedBackup}
                      className="w-full px-4 py-3.5 text-left flex items-center justify-between hover:bg-white/30 transition cursor-pointer"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-full bg-emerald-500/15 text-emerald-600 flex items-center justify-center text-sm shadow-xs">
                          <i className="fa-solid fa-shield-halved"></i>
                        </div>
                        <div>
                          <div className="text-xs font-semibold">Cadangan &amp; Pemulihan .vault</div>
                          <div className="text-[11px] opacity-65">Ekspor atau impor file .vault terenkripsi</div>
                        </div>
                      </div>
                      <i className="fa-solid fa-chevron-right text-xs opacity-40 pr-1"></i>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onExportBackup}
                    className="w-full px-4 py-3.5 text-left flex items-center justify-between hover:bg-white/30 transition cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full bg-sky-500/15 text-sky-600 flex items-center justify-center text-sm shadow-xs">
                        <i className="fa-solid fa-file-arrow-down"></i>
                      </div>
                      <div>
                        <div className="text-xs font-semibold">Ekspor Cadangan JSON</div>
                        <div className="text-[11px] opacity-65">Unduh data obrolan lokal</div>
                      </div>
                    </div>
                    <i className="fa-solid fa-chevron-right text-xs opacity-40 pr-1"></i>
                  </button>

                  {onOpenDebug && (
                    <button
                      type="button"
                      onClick={onOpenDebug}
                      className="w-full px-4 py-3.5 text-left flex items-center justify-between hover:bg-white/30 transition cursor-pointer"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-full bg-slate-500/15 text-slate-600 flex items-center justify-center text-sm shadow-xs">
                          <i className="fa-solid fa-terminal"></i>
                        </div>
                        <div>
                          <div className="text-xs font-semibold">Log Aktivitas Koneksi</div>
                          <div className="text-[11px] opacity-65">Periksa status MQTT &amp; debug jaringan</div>
                        </div>
                      </div>
                      <i className="fa-solid fa-chevron-right text-xs opacity-40 pr-1"></i>
                    </button>
                  )}

                  {/* Update Check Row */}
                  <div className="px-4 py-3.5 space-y-2">
                    <button
                      type="button"
                      disabled={updateStatus?.checking}
                      onClick={() => window.dispatchEvent(new CustomEvent('lumo-check-update'))}
                      className="w-full text-left flex items-center justify-between text-sky-600 dark:text-sky-400 font-semibold cursor-pointer disabled:opacity-60"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-full bg-sky-500/15 text-sky-600 flex items-center justify-center text-sm shadow-xs shrink-0">
                          <i className="fa-solid fa-cloud-arrow-down"></i>
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold">
                            Pembaruan Lyinqi Chat (v{LUMO_APP_VERSION})
                          </div>
                          <div className="text-[11px] opacity-65 truncate">
                            {updateStatus?.message || 'Ketuk untuk memeriksa rilis baru dari GitHub'}
                          </div>
                        </div>
                      </div>
                      <i
                        className={`fa-solid fa-rotate text-xs opacity-75 shrink-0 ${
                          updateStatus?.checking ? 'animate-spin' : ''
                        }`}
                      ></i>
                    </button>

                    {updateStatus && updateStatus.found && (
                      <div className="rounded-[20px] bg-sky-500/12 px-3.5 py-2.5 text-[11px] space-y-2 leading-relaxed">
                        <p className="font-semibold text-sky-700 dark:text-sky-300">
                          {updateStatus.message}
                        </p>
                        <div className="flex flex-wrap items-center gap-3 font-bold">
                          <a
                            href={updateStatus.releasesUrl || 'https://github.com/zidanrizqimibarok-creator/chatzz.id/releases'}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-sky-600 dark:text-sky-400 hover:underline"
                          >
                            Buka Rilis APK →
                          </a>
                          <a
                            href={updateStatus.actionsUrl || 'https://github.com/zidanrizqimibarok-creator/chatzz.id/actions'}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-sky-600 dark:text-sky-400 hover:underline"
                          >
                            GitHub Actions →
                          </a>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Clear Cache & Sign Out Actions */}
                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={onClearCache}
                    className="w-full min-h-[44px] py-3.5 rounded-[24px] bg-rose-500/12 hover:bg-rose-500/20 text-rose-600 text-xs font-bold transition cursor-pointer"
                  >
                    Bersihkan Cache &amp; Riwayat Lokal
                  </button>

                  {onSignOut && (
                    <button
                      type="button"
                      onClick={onSignOut}
                      className="w-full min-h-[44px] py-3.5 rounded-[24px] jelly-glass hover:bg-rose-500/10 text-rose-600 text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <i className="fa-solid fa-right-from-bracket text-xs"></i>
                      <span>Keluar dari Akun Google</span>
                    </button>
                  )}
                </div>
              </div>
            </>
          )}

          {activeSubView === 'theme' && (
            <div className="jelly-glass rounded-[28px] divide-y divide-slate-400/15 overflow-hidden">
              {jellyThemes.map((t) => (
                <button
                  key={t.id}
                  onClick={() => onSelectTheme(t.id)}
                  className="w-full flex items-center justify-between px-4 py-4 text-left hover:bg-white/30 transition cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`w-8 h-8 rounded-full bg-gradient-to-br ${t.swatch} border border-white/70 shadow-sm shrink-0`}
                    />
                    <div>
                      <div className="text-xs font-bold">{t.label}</div>
                      <div className="text-[11px] opacity-65">{t.desc}</div>
                    </div>
                  </div>
                  {isThemeActive(t.id) && (
                    <i className="fa-solid fa-circle-check text-sky-500 text-base"></i>
                  )}
                </button>
              ))}
            </div>
          )}

          {activeSubView === 'privacy' && (
            <div className="space-y-3">
              <div className="jelly-glass rounded-[28px] divide-y divide-slate-400/15 overflow-hidden">
                <div className="px-4 py-4 flex items-center justify-between gap-3">
                  <div>
                    <span className="text-xs font-bold block">Tampilkan Status Online</span>
                    <span className="text-[11px] opacity-65 block mt-0.5">
                      {shareOnlineStatus
                        ? 'Kontak dapat melihat saat Anda aktif &amp; mengetik'
                        : 'Status online disembunyikan (Mode Senyap)'}
                    </span>
                  </div>
                  {onToggleShareOnlineStatus && (
                    <label className="relative inline-flex items-center cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={shareOnlineStatus}
                        onChange={(e) => onToggleShareOnlineStatus(e.target.checked)}
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-slate-400/35 rounded-full peer peer-checked:after:translate-x-5 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:shadow-xs after:transition-all peer-checked:bg-emerald-500"></div>
                    </label>
                  )}
                </div>

                <div className="px-4 py-4 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold">Kunci Layar Cepat (PIN)</div>
                    <div className="text-[11px] opacity-65 mt-0.5">
                      {hasPasscode ? 'PIN 4-digit aktif melindungi aplikasi' : 'Belum diatur'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenPasscodeSetup}
                    className="px-4 py-2 rounded-full bg-sky-500/15 text-sky-600 text-xs font-semibold hover:bg-sky-500/25 transition cursor-pointer"
                  >
                    {hasPasscode ? 'Ubah / Hapus' : 'Atur PIN'}
                  </button>
                </div>
              </div>

              {onSelectAutoLock && (
                <div className="jelly-glass rounded-[28px] p-4 space-y-3">
                  <div>
                    <div className="text-xs font-bold">Kunci Otomatis Keamanan</div>
                    <div className="text-[11px] opacity-65">
                      Kunci sesi akun secara otomatis saat tidak aktif
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { id: 0, label: 'Mati' },
                        { id: 60, label: '1 Menit Diam' },
                        { id: 300, label: '5 Menit Diam' },
                        { id: 'hide', label: 'Saat Pindah Tab' },
                      ] as { id: AutoLockOption; label: string }[]
                    ).map((opt) => (
                      <button
                        key={String(opt.id)}
                        type="button"
                        onClick={() => onSelectAutoLock(opt.id)}
                        className={`py-2.5 px-3 rounded-full text-xs font-semibold transition cursor-pointer ${
                          autoLockOption === opt.id
                            ? 'bg-sky-500 text-white shadow-sm'
                            : 'bg-white/45 hover:bg-white/70 opacity-80'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeSubView === 'notif' && (
            <div className="jelly-glass rounded-[28px] divide-y divide-slate-400/15 overflow-hidden">
              <div className="px-4 py-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold">
                      {nativeApk ? 'Notifikasi Aplikasi Lyinqi Chat' : 'Notifikasi Perangkat'}
                    </div>
                    <div className="text-[11px] opacity-65 mt-0.5">
                      {notifPermission === 'granted'
                        ? 'Aktif untuk pesan baru masuk'
                        : notifPermission === 'denied'
                        ? nativeApk
                          ? 'Diblokir di Setelan HP (Aplikasi → Lyinqi Chat)'
                          : 'Diblokir di pengaturan browser'
                        : 'Ketuk Izinkan untuk mengaktifkan pemberitahuan'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleRequestNotif}
                    className={`px-4 py-2 rounded-full text-xs font-semibold shadow-sm jelly-press shrink-0 cursor-pointer ${
                      notifPermission === 'granted'
                        ? 'bg-emerald-500 text-white'
                        : 'bg-sky-500 text-white'
                    }`}
                  >
                    {notifPermission === 'granted' ? 'Uji Notif ✓' : 'Izinkan'}
                  </button>
                </div>

                <div className="rounded-[18px] bg-slate-500/8 px-3 py-2.5 text-[11px] leading-relaxed">
                  <div className="font-bold text-slate-700 dark:text-slate-200">
                    Status Push Background &amp; Panggilan:{' '}
                    <span
                      className={
                        pushState === 'active_fcm' || pushState === 'active_web'
                          ? 'text-emerald-600'
                          : pushState === 'needs_firebase_config'
                          ? 'text-amber-600'
                          : 'text-sky-600'
                      }
                    >
                      {pushState === 'active_fcm'
                        ? 'FCM Android Aktif'
                        : pushState === 'active_web'
                        ? 'Web Service Worker Aktif'
                        : pushState === 'needs_firebase_config'
                        ? 'Siap (Perlu google-services.json Firebase)'
                        : pushState === 'needs_permission'
                        ? 'Menunggu Izin Notifikasi'
                        : 'Siap'}
                    </span>
                  </div>
                  <p className="opacity-70 mt-0.5">
                    Pesan &amp; panggilan suara masuk tetap tersinkron ke akun Google dan memicu notifikasi instan saat aplikasi aktif atau di latar belakang.
                  </p>
                </div>

                {notifFeedback && (
                  <div
                    className={`text-[11px] px-3 py-2 rounded-[16px] leading-relaxed ${
                      notifPermission === 'granted'
                        ? 'bg-emerald-500/12 text-emerald-600'
                        : 'bg-amber-500/12 text-amber-600'
                    }`}
                  >
                    {notifFeedback}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={onOpenSoundModal}
                className="w-full flex items-center justify-between px-4 py-4 hover:bg-white/30 text-xs font-bold transition text-left cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-full bg-sky-500/15 text-sky-600 flex items-center justify-center text-sm shadow-xs">
                    <i className="fa-solid fa-volume-high"></i>
                  </div>
                  <span>Nada Notifikasi Pesan</span>
                </div>
                <i className="fa-solid fa-chevron-right text-xs opacity-40 pr-1"></i>
              </button>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-white/40 shrink-0">
          <button onClick={onClose} className="ios-btn-primary w-full cursor-pointer">
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
};
