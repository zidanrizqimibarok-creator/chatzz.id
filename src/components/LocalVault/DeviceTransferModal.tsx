import React, { useState, useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import {
  createWebRTCSenderSession,
  acceptWebRTCSenderOffer,
  confirmAndApplyTransfer,
  prepareFileOrLegacyTransferPreview,
  SenderWebRTCSession,
  ReceiverWebRTCSession,
  TransferSummaryPreview,
} from '../../localvault/transfer';
import { createEncryptedTransferFile } from '../../localvault/backup';
import { resetLocalVaultForNewAccount } from '../../localvault/auth';

interface Props {
  isOpen: boolean;
  currentAccountId: string;
  onClose: () => void;
  onTransferSuccess: () => void;
  onOldDeviceRevoked?: () => void;
}

export const DeviceTransferModal: React.FC<Props> = ({
  isOpen,
  currentAccountId,
  onClose,
  onTransferSuccess,
  onOldDeviceRevoked,
}) => {
  const [activeTab, setActiveTab] = useState<'send' | 'receive'>('send');
  const [transferMethod, setTransferMethod] = useState<'p2p' | 'file'>('p2p');
  const [password, setPassword] = useState('');
  const [newDeviceName, setNewDeviceName] = useState(() =>
    typeof navigator !== 'undefined' && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)
      ? 'Smartphone Baru'
      : 'Desktop Baru'
  );

  // WebRTC Sender State
  const senderSessionRef = useRef<SenderWebRTCSession | null>(null);
  const [senderQrUrl, setSenderQrUrl] = useState('');
  const [senderOfferCode, setSenderOfferCode] = useState('');
  const [senderTransferId, setSenderTransferId] = useState('');
  const [expiresAt, setExpiresAt] = useState<number>(0);
  const [answerCodeInput, setAnswerCodeInput] = useState('');
  const [senderCompleted, setSenderCompleted] = useState(false);
  const [revokeOldConfirmed, setRevokeOldConfirmed] = useState(false);

  // WebRTC / File Receiver State
  const receiverSessionRef = useRef<ReceiverWebRTCSession | null>(null);
  const [offerInput, setOfferInput] = useState('');
  const [answerQrUrl, setAnswerQrUrl] = useState('');
  const [answerCodeText, setAnswerCodeText] = useState('');
  const [previewData, setPreviewData] = useState<TransferSummaryPreview | null>(null);
  const [isScanningReceiverQr, setIsScanningReceiverQr] = useState(false);
  const [cameraScanError, setCameraScanError] = useState('');
  const receiverVideoRef = useRef<HTMLVideoElement>(null);
  const receiverStreamRef = useRef<MediaStream | null>(null);

  // Common UX State
  const [statusText, setStatusText] = useState('');
  const [progress, setProgress] = useState<number>(0);
  const [timeLeft, setTimeLeft] = useState<number>(600);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const stopReceiverCamera = () => {
    if (receiverStreamRef.current) {
      receiverStreamRef.current.getTracks().forEach((t) => t.stop());
      receiverStreamRef.current = null;
    }
    setIsScanningReceiverQr(false);
  };

  const startReceiverCamera = async () => {
    setCameraScanError('');
    setIsScanningReceiverQr(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      receiverStreamRef.current = stream;
      if (receiverVideoRef.current) {
        receiverVideoRef.current.srcObject = stream;
        receiverVideoRef.current.play();
      }
      if ('BarcodeDetector' in window) {
        const detector = new (window as any).BarcodeDetector({ formats: ['qr_code'] });
        const scanFrame = async () => {
          if (!receiverStreamRef.current || !receiverVideoRef.current) return;
          try {
            const results = await detector.detect(receiverVideoRef.current);
            if (results && results.length > 0 && results[0].rawValue) {
              setOfferInput(results[0].rawValue);
              stopReceiverCamera();
              setSuccessMsg('QR Code pairing berhasil dipindai dari kamera!');
              return;
            }
          } catch {}
          if (receiverStreamRef.current) {
            requestAnimationFrame(scanFrame);
          }
        };
        requestAnimationFrame(scanFrame);
      }
    } catch {
      setCameraScanError('Kamera tidak dapat diakses atau izin ditolak.');
      setIsScanningReceiverQr(false);
    }
  };

  const handleScanQrImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const img = new Image();
      img.onload = async () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        if ('BarcodeDetector' in window) {
          try {
            const detector = new (window as any).BarcodeDetector({ formats: ['qr_code'] });
            const results = await detector.detect(canvas);
            if (results && results.length > 0 && results[0].rawValue) {
              setOfferInput(results[0].rawValue);
              setSuccessMsg('QR Code pairing berhasil dibaca dari gambar!');
              return;
            }
          } catch {}
        }
        setErrorMsg('Tidak dapat mendeteksi QR code dari gambar tersebut. Gunakan tempel teks kode pairing.');
      };
      img.src = ev.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  useEffect(() => {
    if (!expiresAt) return;
    const interval = setInterval(() => {
      const remaining = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
      setTimeLeft(remaining);
      if (remaining <= 0) {
        clearInterval(interval);
        senderSessionRef.current?.close();
        senderSessionRef.current = null;
        setSenderOfferCode('');
        setErrorMsg('Sesi transfer kadaluarsa (>10 menit). Buat sesi baru.');
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [expiresAt]);

  // Clean up WebRTC sessions on close/unmount
  useEffect(() => {
    if (!isOpen) {
      senderSessionRef.current?.close();
      senderSessionRef.current = null;
      receiverSessionRef.current?.close();
      receiverSessionRef.current = null;
      stopReceiverCamera();
      setSenderOfferCode('');
      setSenderQrUrl('');
      setAnswerQrUrl('');
      setAnswerCodeText('');
      setPreviewData(null);
      setProgress(0);
      setStatusText('');
      setErrorMsg('');
      setSuccessMsg('');
      setSenderCompleted(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleStartP2PSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    if (!password) {
      setErrorMsg('Masukkan kata sandi akun untuk enkripsi transfer AES-256-GCM.');
      return;
    }

    try {
      setIsLoading(true);
      senderSessionRef.current?.close();
      const session = await createWebRTCSenderSession(password, {
        onStatusChange: (msg) => setStatusText(msg),
        onProgress: (pct) => setProgress(pct),
        onCompleted: () => {
          setSenderCompleted(true);
          setSuccessMsg('Transfer P2P berhasil dikirim ke perangkat baru!');
        },
        onError: (err) => setErrorMsg(err),
      });
      senderSessionRef.current = session;
      setSenderTransferId(session.transferId);
      setExpiresAt(session.expiresAt);
      setSenderOfferCode(session.offerCode);

      try {
        const url = await QRCode.toDataURL(session.offerCode, {
          width: 240,
          margin: 1,
          errorCorrectionLevel: 'L',
          color: { dark: '#0f172a', light: '#ffffff' },
        });
        setSenderQrUrl(url);
      } catch {
        setSenderQrUrl('');
      }
      setStatusText('Siap pairing! Salin atau pindai kode di HP baru lalu tempel kode balasan di bawah.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal menyiapkan transfer langsung P2P.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleApplySenderAnswer = async () => {
    setErrorMsg('');
    if (!answerCodeInput.trim() || !senderSessionRef.current) {
      setErrorMsg('Tempelkan kode balasan dari perangkat baru.');
      return;
    }
    try {
      setIsLoading(true);
      await senderSessionRef.current.applyAnswerCode(answerCodeInput);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Kode balasan tidak valid.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleShareOfflineFile = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    if (!password) {
      setErrorMsg('Masukkan kata sandi akun terlebih dahulu.');
      return;
    }
    try {
      setIsLoading(true);
      const file = await createEncryptedTransferFile(password);
      const nav = navigator as Navigator & {
        canShare?: (data: ShareData) => boolean;
      };
      if (nav.share && (!nav.canShare || nav.canShare({ files: [file] }))) {
        await nav.share({
          title: 'LocalVault Transfer Akun',
          text: `Berkas transfer terenkripsi Lyinqi Chat (${currentAccountId})`,
          files: [file],
        });
        setSuccessMsg('Berkas dikirim melalui Nearby Share / Bluetooth!');
      } else {
        const url = URL.createObjectURL(file);
        const a = document.createElement('a');
        a.href = url;
        a.download = file.name;
        a.click();
        URL.revokeObjectURL(url);
        setSuccessMsg('Berkas .vault diunduh! Kirim lewat Bluetooth/Wi-Fi ke HP baru.');
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setErrorMsg(err?.message || 'Gagal menyiapkan berkas transfer.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleAcceptP2POffer = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    if (!offerInput.trim()) {
      setErrorMsg('Tempelkan kode pairing dari perangkat lama.');
      return;
    }
    if (!password) {
      setErrorMsg('Masukkan kata sandi akun.');
      return;
    }

    try {
      setIsLoading(true);
      // Support both v2 WebRTC offer AND v1 legacy/file JSON pasted directly!
      const parsed = JSON.parse(offerInput.trim());
      if (parsed.transferVersion === 1 || parsed.fileType === 'encrypted-backup') {
        const preview = await prepareFileOrLegacyTransferPreview(offerInput, password);
        setPreviewData(preview);
        setSuccessMsg('Data terverifikasi! Periksa ringkasan sebelum mengonfirmasi.');
        return;
      }

      receiverSessionRef.current?.close();
      const receiver = await acceptWebRTCSenderOffer(offerInput, password, {
        onStatusChange: (msg) => setStatusText(msg),
        onProgress: (pct) => setProgress(pct),
        onReadyPreview: (preview) => {
          setPreviewData(preview);
          setSuccessMsg('Aliran data diterima! Periksa ringkasan lalu konfirmasi pemulihan.');
        },
        onError: (err) => setErrorMsg(err),
      });
      receiverSessionRef.current = receiver;
      setAnswerCodeText(receiver.answerCode);
      try {
        const url = await QRCode.toDataURL(receiver.answerCode, {
          width: 220,
          margin: 1,
          errorCorrectionLevel: 'L',
          color: { dark: '#0f172a', light: '#ffffff' },
        });
        setAnswerQrUrl(url);
      } catch {
        setAnswerQrUrl('');
      }
      setStatusText('Kirimkan kode balasan ini ke perangkat lama agar aliran dimulai!');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal memproses kode pairing.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleReceiveFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg('');
    const file = e.target.files?.[0];
    if (!file) return;
    if (!password) {
      setErrorMsg('Masukkan kata sandi akun di atas terlebih dahulu sebelum memilih berkas.');
      return;
    }
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        setIsLoading(true);
        const content = ev.target?.result as string;
        const preview = await prepareFileOrLegacyTransferPreview(content, password);
        setPreviewData(preview);
        setSuccessMsg('Berkas terbaca & didekripsi lokal!');
      } catch (err: any) {
        setErrorMsg(err?.message || 'Kata sandi salah atau berkas tidak valid.');
      } finally {
        setIsLoading(false);
      }
    };
    reader.readAsText(file);
  };

  const handleConfirmImport = async () => {
    if (!previewData) return;
    try {
      setIsLoading(true);
      await confirmAndApplyTransfer(previewData.snapshot, newDeviceName);
      receiverSessionRef.current?.sendCompletionAck();
      setSuccessMsg(`Akun ${previewData.accountId} aktif dengan Device ID baru!`);
      setTimeout(() => {
        onTransferSuccess();
      }, 700);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal menerapkan data ke perangkat ini.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRevokeOldDevice = async () => {
    try {
      setIsLoading(true);
      await resetLocalVaultForNewAccount();
      setRevokeOldConfirmed(true);
      onOldDeviceRevoked?.();
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal mencabut akses perangkat lama.');
    } finally {
      setIsLoading(false);
    }
  };

  const formatTimer = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  return (
    <div className="ios-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="ios-sheet-wide p-5">
        <div className="w-10 h-1.5 bg-slate-400/30 rounded-full mx-auto sm:hidden -mt-2 mb-3"></div>

        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-400/20">
          <div>
            <h3 className="font-bold text-sm">Pindah Akun Tanpa Cloud</h3>
            <p className="text-[11px] opacity-65">
              WebRTC P2P langsung (16KB/potong) &amp; berkas offline AES-256
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-full jelly-glass flex items-center justify-center text-sm font-semibold jelly-press"
          >
            &times;
          </button>
        </div>

        {/* Mode Switch */}
        <div className="grid grid-cols-2 jelly-glass p-1 rounded-full my-3 shrink-0 gap-1">
          <button
            type="button"
            onClick={() => {
              setActiveTab('send');
              setErrorMsg('');
              setSuccessMsg('');
            }}
            className={`py-2 rounded-full text-xs font-semibold transition ${
              activeTab === 'send' ? 'bg-sky-500 text-white shadow-sm' : 'opacity-70 hover:opacity-100'
            }`}
          >
            Kirim dari Perangkat Ini
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('receive');
              setErrorMsg('');
              setSuccessMsg('');
            }}
            className={`py-2 rounded-full text-xs font-semibold transition ${
              activeTab === 'receive' ? 'bg-sky-500 text-white shadow-sm' : 'opacity-70 hover:opacity-100'
            }`}
          >
            Terima di Perangkat Baru
          </button>
        </div>

        {/* Sub-method selector (P2P Direct vs Offline File Share) */}
        <div className="flex items-center gap-2 mb-3">
          <button
            type="button"
            onClick={() => setTransferMethod('p2p')}
            className={`flex-1 py-1.5 px-3 rounded-full text-[11px] font-semibold transition ${
              transferMethod === 'p2p'
                ? 'bg-emerald-500/18 text-emerald-700 border border-emerald-500/30'
                : 'jelly-glass opacity-75'
            }`}
          >
            <i className="fa-solid fa-wifi mr-1"></i> Langsung P2P (QR / WebRTC)
          </button>
          <button
            type="button"
            onClick={() => setTransferMethod('file')}
            className={`flex-1 py-1.5 px-3 rounded-full text-[11px] font-semibold transition ${
              transferMethod === 'file'
                ? 'bg-indigo-500/18 text-indigo-700 border border-indigo-500/30'
                : 'jelly-glass opacity-75'
            }`}
          >
            <i className="fa-solid fa-share-nodes mr-1"></i> Bluetooth / Berkas Offline
          </button>
        </div>

        {errorMsg && (
          <div className="bg-rose-500/12 border border-rose-400/25 text-rose-600 text-xs p-3 rounded-[18px] mb-3 font-medium">
            {errorMsg}
          </div>
        )}

        {successMsg && (
          <div className="bg-emerald-500/12 border border-emerald-400/25 text-emerald-600 text-xs p-3 rounded-[18px] mb-3 font-medium">
            {successMsg}
          </div>
        )}

        {progress > 0 && progress < 100 && (
          <div className="mb-3 space-y-1">
            <div className="flex justify-between text-[11px] font-semibold">
              <span className="truncate opacity-80">{statusText || 'Memindahkan...'}</span>
              <span className="font-mono text-sky-600 tabular-nums">{progress}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-400/20 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-sky-400 to-emerald-500 transition-all duration-150"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto space-y-3 pr-0.5">
          {activeTab === 'send' ? (
            transferMethod === 'file' ? (
              <div className="space-y-3">
                <div className="jelly-glass rounded-[22px] p-3.5 text-xs opacity-85 leading-relaxed">
                  Cocok jika perangkat berjauhan atau berbeda Wi-Fi: buat berkas terenkripsi{' '}
                  <span className="font-mono font-semibold">.vault</span> secara bertahap (hemat RAM)
                  lalu kirim via Bluetooth, Nearby Share, atau USB tanpa lewat server cloud.
                </div>
                <div>
                  <label className="text-[11px] font-semibold opacity-70 block mb-1 px-2">
                    Kata Sandi Enkripsi Akun
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan kata sandi akun..."
                    className="ios-input"
                  />
                </div>
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={handleShareOfflineFile}
                  className="ios-btn-primary w-full"
                >
                  {isLoading ? 'Mengemas Berkas...' : 'Kirim via Nearby / Unduh .vault'}
                </button>
              </div>
            ) : senderOfferCode ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs px-1">
                  <span className="font-mono font-bold text-sky-600">{senderTransferId}</span>
                  <span className="font-mono font-bold text-amber-500">
                    Sisa {formatTimer(timeLeft)}
                  </span>
                </div>

                {statusText && (
                  <div className="text-[11px] opacity-80 jelly-glass px-3 py-2 rounded-[16px]">
                    {statusText}
                  </div>
                )}

                {senderQrUrl && (
                  <div className="text-center">
                    <div className="bg-white p-2.5 rounded-[22px] border border-white/70 shadow-sm inline-block">
                      <img src={senderQrUrl} alt="QR Pairing" className="w-40 h-40 mx-auto" />
                    </div>
                  </div>
                )}

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(senderOfferCode);
                      setSuccessMsg('Kode pairing disalin! Tempel di perangkat baru.');
                    }}
                    className="ios-btn-secondary flex-1"
                  >
                    <i className="fa-regular fa-copy text-xs"></i>
                    <span>Salin Kode Pairing</span>
                  </button>
                </div>

                {!senderCompleted ? (
                  <div className="jelly-glass rounded-[22px] p-3 space-y-2">
                    <label className="text-[11px] font-semibold opacity-75 block">
                      Langkah 2: Tempel Kode Balasan dari HP Baru
                    </label>
                    <textarea
                      rows={2}
                      value={answerCodeInput}
                      onChange={(e) => setAnswerCodeInput(e.target.value)}
                      placeholder="Tempelkan kode balasan WebRTC di sini..."
                      className="ios-input font-mono text-xs resize-none"
                    />
                    <button
                      type="button"
                      disabled={isLoading || !answerCodeInput.trim()}
                      onClick={handleApplySenderAnswer}
                      className="ios-btn-primary w-full"
                    >
                      Mulai Alirkan Data P2P
                    </button>
                  </div>
                ) : (
                  <div className="bg-amber-500/12 border border-amber-400/30 rounded-[22px] p-3.5 space-y-2.5">
                    <div className="text-xs font-bold text-amber-700">
                      Cabut Akses Perangkat Lama?
                    </div>
                    <p className="text-[11px] opacity-80 leading-relaxed">
                      Akun Anda sudah dipulihkan di perangkat baru dengan Device ID baru. Demi keamanan 1 akun ketat, Anda dapat menghapus akses dari perangkat lama ini.
                    </p>
                    <button
                      type="button"
                      disabled={isLoading || revokeOldConfirmed}
                      onClick={handleRevokeOldDevice}
                      className="ios-btn-danger w-full"
                    >
                      Cabut &amp; Bersihkan Perangkat Lama
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <form onSubmit={handleStartP2PSend} className="space-y-3">
                <div className="jelly-glass rounded-[22px] p-3.5 text-[11px] opacity-80 leading-relaxed">
                  Account ID (<span className="font-mono font-bold">{currentAccountId}</span>) tetap
                  sama, QR hanya berisi metadata pairing kecil tanpa membocorkan sandi atau isi chat.
                </div>
                <div>
                  <label className="text-[11px] font-semibold opacity-70 block mb-1 px-2">
                    Kata Sandi Akun
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan kata sandi..."
                    className="ios-input"
                  />
                </div>
                <button type="submit" disabled={isLoading} className="ios-btn-primary w-full">
                  {isLoading ? 'Membuka Jalur P2P...' : 'Buat Kode Pairing WebRTC'}
                </button>
              </form>
            )
          ) : previewData ? (
            /* Confirmation Preview Before Overwriting Account */
            <div className="space-y-3">
              <div className="jelly-glass rounded-[24px] p-4 space-y-2">
                <div className="text-xs font-bold text-sky-600">
                  Ringkasan Data Akun Siap Dipindahkan
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="bg-white/50 rounded-[16px] p-2.5">
                    <span className="text-[10px] opacity-65 block">Account ID (Tetap)</span>
                    <span className="font-mono font-bold text-sky-600">{previewData.accountId}</span>
                  </div>
                  <div className="bg-white/50 rounded-[16px] p-2.5">
                    <span className="text-[10px] opacity-65 block">Username</span>
                    <span className="font-semibold truncate block">{previewData.username}</span>
                  </div>
                  <div className="bg-white/50 rounded-[16px] p-2.5">
                    <span className="text-[10px] opacity-65 block">Kontak &amp; Grup</span>
                    <span className="font-mono font-bold tabular-nums">
                      {previewData.contactCount} kontak · {previewData.groupCount} grup
                    </span>
                  </div>
                  <div className="bg-white/50 rounded-[16px] p-2.5">
                    <span className="text-[10px] opacity-65 block">Riwayat Pesan</span>
                    <span className="font-mono font-bold tabular-nums">
                      {previewData.messageCount} pesan
                    </span>
                  </div>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold opacity-70 block mb-1 px-2">
                  Nama Perangkat Baru (Device ID baru akan dibuat otomatis)
                </label>
                <input
                  type="text"
                  value={newDeviceName}
                  onChange={(e) => setNewDeviceName(e.target.value)}
                  className="ios-input"
                />
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewData(null)}
                  className="ios-btn-secondary flex-1"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={handleConfirmImport}
                  className="ios-btn-primary flex-1"
                >
                  {isLoading ? 'Memulihkan...' : 'Konfirmasi Pemulihan'}
                </button>
              </div>
            </div>
          ) : transferMethod === 'file' ? (
            <div className="space-y-3">
              <div>
                <label className="text-[11px] font-semibold opacity-70 block mb-1 px-2">
                  Kata Sandi Akun
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Kata sandi akun lama..."
                  className="ios-input"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold opacity-70 block mb-1 px-2">
                  Pilih Berkas .vault dari Bluetooth / Penyimpanan
                </label>
                <input
                  type="file"
                  accept=".vault,.json"
                  onChange={handleReceiveFileUpload}
                  className="w-full jelly-glass rounded-[20px] px-3 py-2 text-xs file:mr-3 file:py-1.5 file:px-3.5 file:rounded-full file:border-0 file:text-xs file:font-semibold file:bg-sky-500 file:text-white cursor-pointer"
                />
              </div>
            </div>
          ) : answerCodeText ? (
            <div className="space-y-3 text-center">
              <p className="text-xs opacity-80">
                Salin atau pindai <strong>Kode Balasan</strong> ini di perangkat lama untuk mulai mengalirkan data:
              </p>
              {answerQrUrl && (
                <div className="bg-white p-2.5 rounded-[22px] border border-white/70 shadow-sm inline-block">
                  <img src={answerQrUrl} alt="QR Balasan" className="w-40 h-40 mx-auto" />
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(answerCodeText);
                  setSuccessMsg('Kode balasan disalin! Tempelkan di HP lama.');
                }}
                className="ios-btn-primary w-full"
              >
                <i className="fa-regular fa-copy text-xs"></i>
                <span>Salin Kode Balasan</span>
              </button>
            </div>
          ) : (
            <form onSubmit={handleAcceptP2POffer} className="space-y-3">
              <div>
                <label className="text-[11px] font-semibold opacity-70 block mb-1 px-2">
                  Kata Sandi Akun
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Kata sandi akun..."
                  className="ios-input"
                />
              </div>

              {/* Camera Scanner & Upload QR Options */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={startReceiverCamera}
                  className="ios-btn-secondary text-[11px] py-2 flex items-center justify-center gap-1.5"
                >
                  <i className="fa-solid fa-camera text-sky-500"></i>
                  <span>Pindai QR Kamera</span>
                </button>
                <label className="ios-btn-secondary text-[11px] py-2 flex items-center justify-center gap-1.5 cursor-pointer">
                  <i className="fa-regular fa-image text-emerald-500"></i>
                  <span>Unggah Foto QR</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleScanQrImage}
                    className="hidden"
                  />
                </label>
              </div>

              {isScanningReceiverQr && (
                <div className="relative w-full h-48 bg-slate-900 rounded-[22px] overflow-hidden flex items-center justify-center border border-sky-500/40">
                  <video
                    ref={receiverVideoRef}
                    playsInline
                    muted
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-6 border-2 border-dashed border-white/60 rounded-xl pointer-events-none" />
                  <button
                    type="button"
                    onClick={stopReceiverCamera}
                    className="absolute top-2.5 right-2.5 px-3 py-1 rounded-full bg-black/60 text-white text-[11px] font-semibold"
                  >
                    Tutup Kamera
                  </button>
                  {cameraScanError && (
                    <div className="absolute bottom-2 left-2 right-2 bg-rose-500/80 text-white text-[11px] p-2 rounded-xl text-center">
                      {cameraScanError}
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="text-[11px] font-semibold opacity-70 block mb-1 px-2">
                  Kode Pairing WebRTC / Kode Transfer
                </label>
                <textarea
                  rows={3}
                  value={offerInput}
                  onChange={(e) => setOfferInput(e.target.value)}
                  placeholder="Tempelkan kode pairing dari perangkat lama..."
                  className="ios-input font-mono text-xs resize-none"
                />
              </div>
              <button type="submit" disabled={isLoading} className="ios-btn-primary w-full">
                {isLoading ? 'Memproses...' : 'Buat Kode Balasan & Terima Data'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
