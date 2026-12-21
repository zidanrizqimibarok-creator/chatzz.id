import React, { useState, useEffect } from 'react';
import {
  signUp,
  login,
  resetPasswordWithRecoveryKey,
  resetLocalVaultForNewAccount,
  LocalVaultSession,
  getLoginLockRemainingSeconds,
  validateStrictPassword,
  getPasswordStrength,
} from '../../localvault/auth';
import { LocalVaultAccount } from '../../localvault/database';
import { LumoLogo } from '../LumoLogo';

interface Props {
  isOpen: boolean;
  existingAccount: LocalVaultAccount | null;
  onAuthSuccess: (session: LocalVaultSession) => void;
  onOpenTransferModal: () => void;
  onOpenBackupModal: () => void;
  onAccountReset?: () => void;
}

type AuthView = 'login' | 'signup' | 'recover';

export const LocalVaultAuthModal: React.FC<Props> = ({
  isOpen,
  existingAccount,
  onAuthSuccess,
  onOpenTransferModal,
  onOpenBackupModal,
  onAccountReset,
}) => {
  const [view, setView] = useState<AuthView>(existingAccount ? 'login' : 'signup');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [recoveryKeyInput, setRecoveryKeyInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [confirmResetAccount, setConfirmResetAccount] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [deviceName, setDeviceName] = useState(() => {
    if (typeof navigator !== 'undefined' && navigator.userAgent.includes('Mobile')) {
      return 'Smartphone';
    }
    return 'PC Browser';
  });

  const [lockSeconds, setLockSeconds] = useState<number>(() => getLoginLockRemainingSeconds());
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedId, setCopiedId] = useState(false);
  const [createdInfo, setCreatedInfo] = useState<{
    accountId: string;
    recoveryKey: string;
    session: LocalVaultSession;
  } | null>(null);

  useEffect(() => {
    if (existingAccount && view === 'signup') {
      setView('login');
    } else if (!existingAccount && view !== 'signup' && !createdInfo) {
      setView('signup');
    }
  }, [existingAccount, view, createdInfo]);

  useEffect(() => {
    if (lockSeconds <= 0) return;
    const timer = setInterval(() => {
      const left = getLoginLockRemainingSeconds();
      setLockSeconds(left);
      if (left <= 0) {
        setErrorMsg('');
        clearInterval(timer);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [lockSeconds]);

  if (!isOpen) return null;

  const strength = getPasswordStrength(password);

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (existingAccount) {
      setErrorMsg('Perangkat ini sudah terikat dengan 1 akun.');
      setView('login');
      return;
    }

    if (!username.trim() || username.trim().length < 3) {
      setErrorMsg('Username minimal 3 karakter.');
      return;
    }

    const pwdErr = validateStrictPassword(password);
    if (pwdErr) {
      setErrorMsg(pwdErr);
      return;
    }

    if (password !== confirmPassword) {
      setErrorMsg('Konfirmasi kata sandi tidak cocok.');
      return;
    }

    try {
      setIsLoading(true);
      const res = await signUp(username, password, deviceName);
      setCreatedInfo({
        accountId: res.account.accountId,
        recoveryKey: res.recoveryKey,
        session: res.session,
      });
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal mendaftarkan akun.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const currentLock = getLoginLockRemainingSeconds();
    if (currentLock > 0) {
      setLockSeconds(currentLock);
      setErrorMsg(`Akses dikunci sementara. Tunggu ${currentLock} detik.`);
      return;
    }

    if (!password) {
      setErrorMsg('Masukkan kata sandi akun.');
      return;
    }

    const accountQuery = existingAccount ? existingAccount.accountId : username;
    if (!accountQuery.trim()) {
      setErrorMsg('ID Akun atau Username harus diisi.');
      return;
    }

    try {
      setIsLoading(true);
      const session = await login(accountQuery, password);
      setPassword('');
      onAuthSuccess(session);
    } catch (err: any) {
      setLockSeconds(getLoginLockRemainingSeconds());
      setErrorMsg(err.message || 'Gagal masuk akun.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRecover = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const pwdErr = validateStrictPassword(password);
    if (pwdErr) {
      setErrorMsg(pwdErr);
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Konfirmasi kata sandi baru tidak cocok.');
      return;
    }

    try {
      setIsLoading(true);
      const session = await resetPasswordWithRecoveryKey(recoveryKeyInput, password);
      setPassword('');
      setConfirmPassword('');
      setRecoveryKeyInput('');
      setLockSeconds(0);
      onAuthSuccess(session);
    } catch (err: any) {
      setErrorMsg(err.message || 'Kunci pemulihan tidak valid.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetAndCreateNew = async () => {
    setErrorMsg('');
    try {
      setIsResetting(true);
      await resetLocalVaultForNewAccount();
      setUsername('');
      setPassword('');
      setConfirmPassword('');
      setRecoveryKeyInput('');
      setLockSeconds(0);
      setCreatedInfo(null);
      setConfirmResetAccount(false);
      onAccountReset?.();
      setView('signup');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal mereset akun lama.');
    } finally {
      setIsResetting(false);
    }
  };

  return (
    <div className="ios-backdrop z-50">
      <div className="ios-sheet p-6 overflow-y-auto">
        <div className="w-10 h-1.5 bg-slate-400/30 rounded-full mx-auto sm:hidden -mt-2 mb-4" />

        {/* Header Branding */}
        <div className="flex flex-col items-center text-center mb-5">
          <LumoLogo size="lg" className="mb-3" />
          <h2 className="text-lg font-bold tracking-tight">Lyinqi Chat</h2>
          <span className="mt-1 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold bg-sky-500/15 text-sky-500 border border-sky-400/25">
            <i className="fa-solid fa-shield-halved text-[10px]"></i>
            {existingAccount ? 'Akun Terikat · Mode 1 Akun Ketat' : 'Brankas Identitas Lokal Aman'}
          </span>
        </div>

        {errorMsg && (
          <div className="bg-rose-500/12 border border-rose-400/30 text-rose-500 text-xs p-3.5 rounded-[22px] mb-4 font-medium flex items-center gap-2">
            <i className="fa-solid fa-circle-exclamation shrink-0"></i>
            <span>{errorMsg}</span>
          </div>
        )}

        {createdInfo ? (
          <div className="space-y-3.5">
            <div className="bg-emerald-500/12 border border-emerald-400/25 p-4 rounded-[26px] space-y-1 text-center">
              <div className="w-10 h-10 rounded-full bg-emerald-500 text-white flex items-center justify-center mx-auto text-sm shadow-md">
                <i className="fa-solid fa-check"></i>
              </div>
              <h3 className="font-bold text-sm pt-1">Akun Siap Digunakan</h3>
              <p className="text-[11px] opacity-75">
                Akun ini terikat secara eksklusif di perangkat ini.
              </p>
            </div>

            <div className="jelly-glass p-3.5 rounded-[24px] space-y-1">
              <span className="text-[11px] opacity-70 font-medium block">ID Kontak Permanen</span>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-base font-bold text-sky-500">
                  {createdInfo.accountId}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(createdInfo.accountId);
                    setCopiedId(true);
                    setTimeout(() => setCopiedId(false), 2000);
                  }}
                  className="ios-btn-secondary min-h-[36px] px-3.5 py-1.5 text-xs"
                >
                  {copiedId ? 'Tersalin ✓' : 'Salin'}
                </button>
              </div>
            </div>

            <div className="bg-amber-500/12 border border-amber-400/30 p-3.5 rounded-[24px] space-y-1.5">
              <span className="text-[11px] text-amber-500 font-semibold block">
                Kunci Pemulihan Darurat (Simpan Baik-Baik)
              </span>
              <div className="font-mono text-xs jelly-glass p-3 rounded-[18px] break-all select-all">
                {createdInfo.recoveryKey}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onAuthSuccess(createdInfo.session)}
              className="ios-btn-primary w-full"
            >
              Masuk ke Lyinqi Chat
            </button>
          </div>
        ) : confirmResetAccount ? (
          <div className="space-y-4">
            <div className="bg-rose-500/12 border border-rose-400/30 p-4 rounded-[26px] space-y-2 text-center">
              <div className="w-11 h-11 rounded-full bg-rose-500 text-white flex items-center justify-center mx-auto text-base shadow-md">
                <i className="fa-solid fa-triangle-exclamation"></i>
              </div>
              <h3 className="font-bold text-sm pt-1">Lupa Sandi &amp; Buat Akun Baru?</h3>
              <p className="text-xs opacity-80 leading-relaxed">
                Akun lama{' '}
                <span className="font-mono font-semibold text-rose-600">
                  {existingAccount?.accountId || 'lokal'}
                </span>{' '}
                beserta kontak dan riwayat chat di perangkat ini akan dihapus agar kamu bisa membuat akun Lyinqi Chat baru.
              </p>
            </div>

            <div className="flex gap-2.5">
              <button
                type="button"
                disabled={isResetting}
                onClick={() => {
                  setErrorMsg('');
                  setConfirmResetAccount(false);
                }}
                className="ios-btn-secondary min-h-[44px] flex-1"
              >
                Kembali
              </button>
              <button
                type="button"
                disabled={isResetting}
                onClick={handleResetAndCreateNew}
                className="min-h-[44px] flex-1 px-4 py-2.5 rounded-[22px] bg-rose-500 hover:bg-rose-600 text-white text-xs font-semibold shadow-md transition-all active:scale-[0.98] disabled:opacity-50"
              >
                {isResetting ? 'Menghapus...' : 'Hapus & Buat Baru'}
              </button>
            </div>
          </div>
        ) : view === 'recover' ? (
          <form onSubmit={handleRecover} className="space-y-3">
            <div className="bg-sky-500/10 border border-sky-400/20 rounded-[22px] p-3 text-[11px] opacity-85">
              Masukkan Kunci Pemulihan 24-karakter Anda untuk mengatur ulang kata sandi akun tunggal.
            </div>

            <div>
              <label className="text-[11px] font-semibold opacity-70 block mb-1 px-2">
                Kunci Pemulihan Darurat
              </label>
              <input
                type="text"
                value={recoveryKeyInput}
                onChange={(e) => setRecoveryKeyInput(e.target.value)}
                placeholder="XXXXXX-XXXXXX-XXXXXX-XXXXXX"
                className="ios-input font-mono uppercase"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold opacity-70 block mb-1 px-2">
                Kata Sandi Baru (Min. 8 huruf besar/kecil & angka)
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Contoh: LyinqiAman2026"
                  className="ios-input pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center opacity-60 hover:opacity-100"
                >
                  <i className={`fa-solid ${showPassword ? 'fa-eye-slash' : 'fa-eye'} text-xs`}></i>
                </button>
              </div>
              {password && (
                <div className="mt-1.5 px-2 flex items-center gap-2">
                  <div className="flex-1 h-1.5 rounded-full bg-slate-300/40 overflow-hidden flex gap-1">
                    <div className={`h-full rounded-full transition-all ${strength.score >= 1 ? strength.colorClass : 'bg-transparent'} w-1/3`} />
                    <div className={`h-full rounded-full transition-all ${strength.score >= 2 ? strength.colorClass : 'bg-transparent'} w-1/3`} />
                    <div className={`h-full rounded-full transition-all ${strength.score >= 3 ? strength.colorClass : 'bg-transparent'} w-1/3`} />
                  </div>
                  <span className="text-[10px] font-semibold opacity-75">{strength.label}</span>
                </div>
              )}
            </div>

            <div>
              <label className="text-[11px] font-semibold opacity-70 block mb-1 px-2">
                Konfirmasi Kata Sandi Baru
              </label>
              <input
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Ulangi kata sandi baru..."
                className="ios-input"
              />
            </div>

            <button type="submit" disabled={isLoading} className="ios-btn-primary w-full">
              {isLoading ? 'Memverifikasi Kunci...' : 'Pulihkan & Buka Kunci'}
            </button>

            <button
              type="button"
              onClick={() => {
                setErrorMsg('');
                setView('login');
              }}
              className="ios-btn-secondary w-full"
            >
              Kembali ke Masuk Akun
            </button>

            <button
              type="button"
              onClick={() => {
                setErrorMsg('');
                setConfirmResetAccount(true);
              }}
              className="min-h-[44px] text-xs text-rose-600 font-semibold block w-full py-2 text-center hover:underline"
            >
              Lupa Sandi &amp; Kunci? Buat Akun Baru
            </button>
          </form>
        ) : view === 'login' || existingAccount ? (
          <form onSubmit={handleLogin} className="space-y-3">
            <div>
              <label className="text-[11px] font-semibold opacity-70 block mb-1 px-2">
                Akun Terikat
              </label>
              {existingAccount ? (
                <div className="jelly-glass px-4 py-3 rounded-[22px] text-xs flex items-center justify-between">
                  <span className="font-mono font-bold text-sky-600">{existingAccount.accountId}</span>
                  <span className="font-semibold truncate max-w-[140px]">
                    {existingAccount.username}
                  </span>
                </div>
              ) : (
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="LV-XXXX-XXXX atau username"
                  className="ios-input font-mono"
                />
              )}
            </div>

            <div>
              <label className="text-[11px] font-semibold opacity-70 block mb-1 px-2">
                Kata Sandi
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan kata sandi..."
                  disabled={lockSeconds > 0}
                  className="ios-input pr-11 disabled:opacity-50"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center opacity-60 hover:opacity-100"
                >
                  <i className={`fa-solid ${showPassword ? 'fa-eye-slash' : 'fa-eye'} text-xs`}></i>
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading || lockSeconds > 0}
              className="ios-btn-primary w-full mt-1"
            >
              {lockSeconds > 0
                ? `Terkunci (${lockSeconds}s)`
                : isLoading
                ? 'Memverifikasi...'
                : 'Buka Kunci Akun'}
            </button>

            {existingAccount && (
              <div className="pt-1 space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg('');
                    setPassword('');
                    setConfirmPassword('');
                    setView('recover');
                  }}
                  className="min-h-[44px] text-xs text-sky-600 font-semibold block w-full py-2 text-center hover:underline"
                >
                  Lupa Sandi? Pulihkan dengan Kunci Darurat
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg('');
                    setPassword('');
                    setConfirmPassword('');
                    setConfirmResetAccount(true);
                  }}
                  className="min-h-[44px] text-xs text-rose-600 font-semibold block w-full py-2 text-center hover:underline"
                >
                  Lupa Sandi &amp; Kunci? Buat Akun Baru
                </button>
              </div>
            )}

            {!existingAccount && (
              <div className="pt-3 border-t border-slate-400/15 space-y-2 text-center">
                <button
                  type="button"
                  onClick={onOpenTransferModal}
                  className="text-xs text-sky-600 font-semibold block w-full py-1 hover:underline"
                >
                  Pindah Akun dari Perangkat Lain (QR)
                </button>
                <button
                  type="button"
                  onClick={onOpenBackupModal}
                  className="text-xs opacity-70 hover:opacity-100 font-medium block w-full py-1"
                >
                  Pulihkan dari Cadangan (.vault)
                </button>
                <button
                  type="button"
                  onClick={() => setView('signup')}
                  className="text-xs font-semibold block w-full py-1"
                >
                  Buat Akun Baru
                </button>
              </div>
            )}
          </form>
        ) : (
          <form onSubmit={handleSignUp} className="space-y-3">
            <div>
              <label className="text-[11px] font-semibold opacity-70 block mb-1 px-2">
                Username
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Minimal 3 karakter..."
                maxLength={24}
                className="ios-input"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold opacity-70 block mb-1 px-2">
                Kata Sandi (Min. 8 huruf besar/kecil & angka)
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Contoh: LyinqiAman2026"
                  className="ios-input pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center opacity-60 hover:opacity-100"
                >
                  <i className={`fa-solid ${showPassword ? 'fa-eye-slash' : 'fa-eye'} text-xs`}></i>
                </button>
              </div>
              {password && (
                <div className="mt-1.5 px-2 flex items-center gap-2">
                  <div className="flex-1 h-1.5 rounded-full bg-slate-300/40 overflow-hidden flex gap-1">
                    <div className={`h-full rounded-full transition-all ${strength.score >= 1 ? strength.colorClass : 'bg-transparent'} w-1/3`} />
                    <div className={`h-full rounded-full transition-all ${strength.score >= 2 ? strength.colorClass : 'bg-transparent'} w-1/3`} />
                    <div className={`h-full rounded-full transition-all ${strength.score >= 3 ? strength.colorClass : 'bg-transparent'} w-1/3`} />
                  </div>
                  <span className="text-[10px] font-semibold opacity-75">{strength.label}</span>
                </div>
              )}
            </div>

            <div>
              <label className="text-[11px] font-semibold opacity-70 block mb-1 px-2">
                Konfirmasi Kata Sandi
              </label>
              <input
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Ulangi kata sandi..."
                className="ios-input"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold opacity-70 block mb-1 px-2">
                Nama Perangkat
              </label>
              <input
                type="text"
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                placeholder="Contoh: Ponsel Utama"
                className="ios-input"
              />
            </div>

            <p className="text-[11px] opacity-70 leading-normal px-2">
              Keamanan ketat: Perangkat ini hanya mengizinkan satu akun terikat secara lokal.
            </p>

            <button type="submit" disabled={isLoading} className="ios-btn-primary w-full">
              {isLoading ? 'Mengamankan Akun...' : 'Buat Akun Tunggal'}
            </button>

            <div className="pt-3 border-t border-slate-400/15 text-center space-y-2">
              <button
                type="button"
                onClick={onOpenTransferModal}
                className="text-xs text-sky-600 font-semibold block w-full py-1 hover:underline"
              >
                Pindah Akun dari Perangkat Lain (QR)
              </button>
              <button
                type="button"
                onClick={onOpenBackupModal}
                className="text-xs opacity-70 hover:opacity-100 font-medium block w-full py-1"
              >
                Pulihkan Cadangan (.vault)
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
