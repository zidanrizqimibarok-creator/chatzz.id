import React, { useState, useEffect, useRef } from 'react';
import { Presence } from '../../types';
import {
  getNotificationStatus,
  getNotificationStatusAsync,
  isNativeApp,
  NotificationStatusKind,
  requestNotificationPermissionDetailed,
  showWebNotification,
} from '../../utils/webNotification';
import { processProfilePhotoFile } from '../../utils/imageCrop';
import { AvatarView } from '../AvatarView';

interface Props {
  isOpen: boolean;
  currentName: string;
  currentStatus: string;
  currentPresence: Presence;
  currentAvatarId?: string;
  currentAvatarUrl?: string;
  shareOnlineStatus?: boolean;
  googleEmail?: string;
  supabaseUuid?: string;
  lumoPin?: string;
  onClose: () => void;
  onSave: (
    name: string,
    status: string,
    presence: Presence,
    shareOnlineStatus: boolean,
    avatarUrl?: string
  ) => void;
  onSignOut?: () => void;
}

export const ProfileModal: React.FC<Props> = ({
  isOpen,
  currentName,
  currentStatus,
  currentPresence,
  currentAvatarId = 'robot',
  currentAvatarUrl = '',
  shareOnlineStatus = true,
  googleEmail = '',
  supabaseUuid = '',
  lumoPin = '',
  onClose,
  onSave,
  onSignOut,
}) => {
  const [name, setName] = useState(currentName);
  const [status, setStatus] = useState(currentStatus);
  const [presence, setPresence] = useState<Presence>(currentPresence);
  const [shareOnline, setShareOnline] = useState<boolean>(shareOnlineStatus);
  const [avatarUrl, setAvatarUrl] = useState<string>(currentAvatarUrl);
  const [photoError, setPhotoError] = useState<string>('');
  const [isProcessingPhoto, setIsProcessingPhoto] = useState(false);
  const [notifStatus, setNotifStatus] = useState<NotificationStatusKind>(() => getNotificationStatus());
  const [notifNote, setNotifNote] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const nativeApk = isNativeApp();

  useEffect(() => {
    setName(currentName);
    setStatus(currentStatus);
    setPresence(currentPresence);
    setShareOnline(shareOnlineStatus);
    setAvatarUrl(currentAvatarUrl || '');
    setPhotoError('');
    setNotifStatus(getNotificationStatus());
    setNotifNote('');
    if (isOpen) {
      getNotificationStatusAsync().then((perm) => setNotifStatus(perm));
    }
  }, [currentName, currentStatus, currentPresence, currentAvatarUrl, shareOnlineStatus, isOpen]);

  if (!isOpen) return null;

  const handleSave = () => {
    onSave(name.trim() || currentName, status.trim(), presence, shareOnline, avatarUrl);
  };

  const handlePhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoError('');
    setIsProcessingPhoto(true);
    try {
      const processed = await processProfilePhotoFile(file);
      setAvatarUrl(processed);
    } catch (err: any) {
      setPhotoError(err?.message || 'Gagal memuat foto profil.');
    } finally {
      setIsProcessingPhoto(false);
    }
  };

  const handleToggleNotif = () => {
    const reqPromise = requestNotificationPermissionDetailed();
    reqPromise.then((res) => {
      setNotifStatus(res.permission);
      setNotifNote(res.message);
      if (res.granted) {
        showWebNotification('Lyinqi Chat', 'Notifikasi aktif! Pesan baru akan langsung muncul di perangkat ini.');
      }
    });
  };

  const handleTestNotif = () => {
    showWebNotification('Tes Notifikasi Lyinqi Chat', 'Notifikasi pesan Lyinqi Chat berfungsi normal dan siap digunakan!');
    setNotifNote('Notifikasi percobaan dikirim ke bilah notifikasi Anda.');
  };

  const notifGranted = notifStatus === 'granted';

  return (
    <div className="ios-backdrop" onClick={onClose}>
      <div className="ios-sheet-wide" onClick={(e) => e.stopPropagation()}>
        <div className="w-10 h-1.5 rounded-full bg-slate-400/30 mx-auto mt-2.5 sm:hidden shrink-0" />

        <div className="px-5 py-3.5 border-b border-slate-400/15 flex items-center justify-between">
          <button onClick={onClose} className="text-[13px] text-sky-500 font-semibold hover:opacity-80">
            Batal
          </button>
          <h3 className="text-[15px] font-bold">Profil &amp; Foto</h3>
          <button onClick={handleSave} className="text-[13px] text-sky-500 font-bold hover:opacity-80">
            Simpan
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Custom Profile Photo Upload & Preview */}
          <div className="jelly-glass rounded-[26px] p-4 flex flex-col items-center text-center gap-3">
            <div className="relative">
              <AvatarView
                name={name || currentName || 'L'}
                avatarUrl={avatarUrl}
                avatarId={currentAvatarId}
                size="xl"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isProcessingPhoto}
                className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-sky-500 text-white border-2 border-white flex items-center justify-center shadow-md jelly-press cursor-pointer"
                title="Ubah Foto Profil"
              >
                <i className={`fa-solid ${isProcessingPhoto ? 'fa-spinner fa-spin' : 'fa-camera'} text-xs`}></i>
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handlePhotoSelected}
              className="hidden"
            />

            <div className="min-w-0 max-w-full">
              <div className="text-sm font-bold truncate">{name.trim() || currentName}</div>
              {googleEmail && (
                <div className="text-[11px] text-sky-600 dark:text-sky-400 font-medium truncate mt-0.5">
                  {googleEmail}
                </div>
              )}
              <div className="text-[11px] opacity-65 truncate mt-0.5">
                {status.trim() || 'Tersedia di Lyinqi Chat'}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isProcessingPhoto}
                className="px-4 py-2 rounded-full bg-sky-500/15 text-sky-600 text-xs font-semibold hover:bg-sky-500/25 transition jelly-press cursor-pointer"
              >
                {avatarUrl ? 'Ganti Foto Profil' : 'Pasang Foto Profil'}
              </button>
              {avatarUrl && (
                <button
                  type="button"
                  onClick={() => setAvatarUrl('')}
                  className="px-3.5 py-2 rounded-full bg-rose-500/12 text-rose-500 text-xs font-semibold hover:bg-rose-500/20 transition jelly-press cursor-pointer"
                >
                  Hapus Foto
                </button>
              )}
            </div>

            {photoError && (
              <p className="text-[11px] text-rose-500 font-medium">{photoError}</p>
            )}
          </div>

          <div>
            <label className="text-[11px] font-semibold opacity-65 block mb-1.5 px-1">
              Nama Tampilan
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={25}
              placeholder="Masukkan nama Anda..."
              className="ios-input"
            />
          </div>

          <div>
            <label className="text-[11px] font-semibold opacity-65 block mb-1.5 px-1">
              Bio / Status
            </label>
            <input
              type="text"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              maxLength={60}
              placeholder="Ada apa hari ini?"
              className="ios-input"
            />
          </div>

          <div className="jelly-glass rounded-[26px] overflow-hidden divide-y divide-slate-400/15">
            <div className="p-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="text-xs font-semibold block">
                  Status Online Otomatis
                </span>
                <span className="text-[11px] opacity-65 block mt-0.5">
                  {shareOnline
                    ? 'Terlihat online saat aplikasi dibuka'
                    : 'Status online disembunyikan (Mode Senyap)'}
                </span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={shareOnline}
                  onChange={(e) => setShareOnline(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-400/35 rounded-full peer peer-checked:bg-emerald-500 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:shadow-xs after:transition-all peer-checked:after:translate-x-5"></div>
              </label>
            </div>

            <div className="p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <span className="text-xs font-semibold block">
                    {nativeApk ? 'Notifikasi Aplikasi Lyinqi Chat' : 'Notifikasi Perangkat'}
                  </span>
                  <span className="text-[11px] opacity-65 block mt-0.5">
                    {notifGranted
                      ? nativeApk
                        ? 'Aktif di panel notifikasi Android'
                        : 'Aktif saat aplikasi di latar belakang'
                      : notifStatus === 'denied'
                      ? nativeApk
                        ? 'Nonaktif di Setelan Android (Aplikasi → Lyinqi Chat)'
                        : 'Diblokir oleh pengaturan browser'
                      : notifStatus === 'unsupported'
                      ? 'Menggunakan suara & banner dalam aplikasi'
                      : 'Ketuk Izinkan untuk mengaktifkan notifikasi pesan'}
                  </span>
                </div>
                {notifGranted ? (
                  <button
                    type="button"
                    onClick={handleTestNotif}
                    className="px-3.5 py-2 rounded-full bg-emerald-500/15 text-emerald-600 text-xs font-semibold transition shrink-0 jelly-press cursor-pointer"
                  >
                    Tes Notif ✓
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleToggleNotif}
                    className="px-3.5 py-2 rounded-full bg-sky-500 text-white shadow-sm text-xs font-semibold transition shrink-0 jelly-press cursor-pointer"
                  >
                    Izinkan
                  </button>
                )}
              </div>
              {notifNote && (
                <div
                  className={`text-[11px] px-3 py-2 rounded-[16px] leading-relaxed ${
                    notifGranted
                      ? 'bg-emerald-500/12 text-emerald-600'
                      : 'bg-amber-500/12 text-amber-600'
                  }`}
                >
                  {notifNote}
                </div>
              )}
            </div>
          </div>

          {(lumoPin || supabaseUuid) && (
            <div className="jelly-glass rounded-[22px] p-3.5 space-y-2 text-[11px]">
              {lumoPin && (
                <div className="flex items-center justify-between gap-2">
                  <span className="opacity-65">ID Lyinqi Chat</span>
                  <span className="font-mono font-semibold text-sky-600 dark:text-sky-400">{lumoPin}</span>
                </div>
              )}
              {supabaseUuid && (
                <div className="flex items-center justify-between gap-2">
                  <span className="opacity-65 shrink-0">UUID Akun</span>
                  <span className="font-mono opacity-80 truncate max-w-[200px]" title={supabaseUuid}>
                    {supabaseUuid}
                  </span>
                </div>
              )}
            </div>
          )}

          <button onClick={handleSave} className="ios-btn-primary w-full">
            Simpan Perubahan
          </button>

          {onSignOut && (
            <button
              type="button"
              onClick={onSignOut}
              className="w-full min-h-[44px] py-3 rounded-full bg-rose-500/12 hover:bg-rose-500/20 text-rose-600 text-xs font-bold transition cursor-pointer"
            >
              Keluar dari Akun Google
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
