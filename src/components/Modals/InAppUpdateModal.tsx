import React, { useState, useEffect, useCallback } from 'react';
import {
  LUMO_APK_VERSION_CODE,
  LUMO_APP_VERSION,
  LUMO_DEFAULT_APK_URL,
  LUMO_GITHUB_ACTIONS_URL,
  LUMO_GITHUB_RELEASES_URL,
} from '../../config/version';
import { LUMO_CHAT_SERVER_MAINTENANCE } from '../../config/serverStatus';
import { isNativeApp } from '../../utils/webNotification';

// Sumber pembaruan hanya dari repositori GitHub resmi Lumo (anti-spoofing)
const TRUSTED_GITHUB_VERSION_URLS = [
  'https://raw.githubusercontent.com/zidanrizqimibarok-creator/chatzz.id/main/public/version.json',
  'https://raw.githubusercontent.com/zidanrizqimibarok-creator/chatzz/main/public/version.json',
];

const TRUSTED_APK_PREFIXES = [
  'https://github.com/zidanrizqimibarok-creator/chatzz.id/',
  'https://github.com/zidanrizqimibarok-creator/chatzz/',
];

export interface RemoteVersionData {
  version?: string;
  apkVersionCode?: number;
  apkDownloadUrl?: string;
  actionsUrl?: string;
  notes?: string;
  timestamp?: number;
}

export interface UpdateCheckStatus {
  checking: boolean;
  found: boolean;
  currentVersion: string;
  remoteVersion?: string;
  apkDownloadUrl?: string;
  actionsUrl?: string;
  releasesUrl?: string;
  message: string;
}

interface Props {
  onShowToast: (title: string, body: string) => void;
}

function compareSemver(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

function sanitizeGithubUrl(url: string | undefined, fallback: string): string {
  if (!url || typeof url !== 'string') return fallback;
  return TRUSTED_APK_PREFIXES.some((prefix) => url.startsWith(prefix)) ? url : fallback;
}

function pickHigherCandidate(
  a: RemoteVersionData | null,
  b: RemoteVersionData | null
): RemoteVersionData | null {
  if (!a?.version) return b;
  if (!b?.version) return a;
  const semCmp = compareSemver(b.version, a.version);
  if (semCmp > 0) return b;
  if (semCmp < 0) return a;
  const codeA = a.apkVersionCode || 0;
  const codeB = b.apkVersionCode || 0;
  return codeB > codeA ? b : a;
}

function emitUpdateStatus(status: UpdateCheckStatus) {
  window.dispatchEvent(new CustomEvent<UpdateCheckStatus>('lumo-update-status', { detail: status }));
}

export const InAppUpdateModal: React.FC<Props> = ({ onShowToast }) => {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [latestVersion, setLatestVersion] = useState('');
  const [remoteApkCode, setRemoteApkCode] = useState<number>(LUMO_APK_VERSION_CODE);
  const [apkDownloadUrl, setApkDownloadUrl] = useState(LUMO_DEFAULT_APK_URL);
  const [actionsUrl, setActionsUrl] = useState(LUMO_GITHUB_ACTIONS_URL);
  const [releaseNotes, setReleaseNotes] = useState('');

  const checkForUpdates = useCallback(
    async (isManual = false) => {
      if (LUMO_CHAT_SERVER_MAINTENANCE) {
        return;
      }
      if (isManual) {
        emitUpdateStatus({
          checking: true,
          found: false,
          currentVersion: LUMO_APP_VERSION,
          apkDownloadUrl: LUMO_DEFAULT_APK_URL,
          actionsUrl: LUMO_GITHUB_ACTIONS_URL,
          releasesUrl: LUMO_GITHUB_RELEASES_URL,
          message: 'Memeriksa rilis terbaru dari GitHub...',
        });
      }

      try {
        let bestData: RemoteVersionData | null = null;

        const results = await Promise.all(
          TRUSTED_GITHUB_VERSION_URLS.map(async (url) => {
            try {
              const res = await fetch(`${url}?t=${Date.now()}`, { cache: 'no-store' });
              if (!res.ok) return null;
              return (await res.json()) as RemoteVersionData;
            } catch {
              return null;
            }
          })
        );

        for (const candidate of results) {
          bestData = pickHigherCandidate(bestData, candidate);
        }

        if (!bestData || !bestData.version) {
          try {
            const localRes = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
            if (localRes.ok) {
              bestData = pickHigherCandidate(bestData, await localRes.json());
            }
          } catch {}
        }

        if (bestData?.version) {
          const isNewerSemver = compareSemver(bestData.version, LUMO_APP_VERSION) > 0;
          const isNewerApk =
            typeof bestData.apkVersionCode === 'number' &&
            bestData.apkVersionCode > LUMO_APK_VERSION_CODE;

          const safeApkUrl = sanitizeGithubUrl(bestData.apkDownloadUrl, LUMO_DEFAULT_APK_URL);
          const safeActionsUrl = sanitizeGithubUrl(bestData.actionsUrl, LUMO_GITHUB_ACTIONS_URL);

          if (isNewerSemver || isNewerApk) {
            setLatestVersion(bestData.version);
            if (typeof bestData.apkVersionCode === 'number') {
              setRemoteApkCode(bestData.apkVersionCode);
            }
            setApkDownloadUrl(safeApkUrl);
            setActionsUrl(safeActionsUrl);
            setReleaseNotes(bestData.notes || '');
            setUpdateAvailable(true);

            if (isManual) {
              emitUpdateStatus({
                checking: false,
                found: true,
                currentVersion: LUMO_APP_VERSION,
                remoteVersion: bestData.version,
                apkDownloadUrl: safeApkUrl,
                actionsUrl: safeActionsUrl,
                releasesUrl: LUMO_GITHUB_RELEASES_URL,
                message: `Pembaruan v${bestData.version} tersedia di GitHub!`,
              });
            }
            return;
          }

          if (isManual) {
            const msg = `Versi terpasang v${LUMO_APP_VERSION} sudah paling baru (GitHub: v${bestData.version}).`;
            emitUpdateStatus({
              checking: false,
              found: false,
              currentVersion: LUMO_APP_VERSION,
              remoteVersion: bestData.version,
              apkDownloadUrl: safeApkUrl,
              actionsUrl: safeActionsUrl,
              releasesUrl: LUMO_GITHUB_RELEASES_URL,
              message: msg,
            });
            onShowToast('Aplikasi Terkini', `Lyinqi Chat v${LUMO_APP_VERSION} sudah paling baru.`);
          }
          return;
        }

        if (isManual) {
          const msg = `Tidak dapat membaca rilis GitHub saat ini. Versi terpasang: v${LUMO_APP_VERSION}.`;
          emitUpdateStatus({
            checking: false,
            found: false,
            currentVersion: LUMO_APP_VERSION,
            apkDownloadUrl: LUMO_DEFAULT_APK_URL,
            actionsUrl: LUMO_GITHUB_ACTIONS_URL,
            releasesUrl: LUMO_GITHUB_RELEASES_URL,
            message: msg,
          });
          onShowToast('Pemeriksaan Selesai', `Versi terpasang: v${LUMO_APP_VERSION}.`);
        }
      } catch {
        if (isManual) {
          const msg = `Gagal memeriksa pembaruan (cek koneksi internet). Versi saat ini: v${LUMO_APP_VERSION}.`;
          emitUpdateStatus({
            checking: false,
            found: false,
            currentVersion: LUMO_APP_VERSION,
            apkDownloadUrl: LUMO_DEFAULT_APK_URL,
            actionsUrl: LUMO_GITHUB_ACTIONS_URL,
            releasesUrl: LUMO_GITHUB_RELEASES_URL,
            message: msg,
          });
          onShowToast('Pemeriksaan Selesai', `Lyinqi Chat berada di versi v${LUMO_APP_VERSION}.`);
        }
      }
    },
    [onShowToast]
  );

  useEffect(() => {
    if (LUMO_CHAT_SERVER_MAINTENANCE) return;
    checkForUpdates(false);
    const interval = setInterval(() => checkForUpdates(false), 20 * 60 * 1000);

    const handleManualTrigger = () => checkForUpdates(true);
    window.addEventListener('lumo-check-update', handleManualTrigger);

    return () => {
      clearInterval(interval);
      window.removeEventListener('lumo-check-update', handleManualTrigger);
    };
  }, [checkForUpdates]);

  const handleApplyWebOta = async () => {
    onShowToast('Memperbarui Lyinqi Chat', 'Menerapkan pembaruan terbaru...');
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        for (const reg of registrations) {
          await reg.unregister();
        }
      }
    } catch {}

    setTimeout(() => {
      window.location.reload();
    }, 650);
  };

  if (LUMO_CHAT_SERVER_MAINTENANCE || !updateAvailable) return null;

  const nativeApk = isNativeApp();
  const needsApkUpgrade = nativeApk && remoteApkCode > LUMO_APK_VERSION_CODE;

  return (
    <div className="ios-backdrop !z-[95]">
      <div className="ios-sheet p-6 text-center space-y-4">
        <div className="w-16 h-16 rounded-full bg-gradient-to-br from-sky-400 to-blue-600 flex items-center justify-center text-white text-2xl mx-auto shadow-lg">
          <i className="fa-solid fa-cloud-arrow-down"></i>
        </div>

        <div className="space-y-1.5">
          <h3 className="font-bold text-lg">Pembaruan Lyinqi Chat Tersedia!</h3>
          <p className="text-xs opacity-75 leading-relaxed">
            Versi baru <strong>v{latestVersion}</strong> telah tersedia di GitHub resmi Lyinqi Chat.{' '}
            {needsApkUpgrade
              ? 'Unduh & pasang langsung di HP Anda—tanda tangan konsisten menjaga data chat tetap aman.'
              : 'Muat ulang aplikasi sekarang untuk menerapkan pembaruan terbaru.'}
          </p>
          {releaseNotes && (
            <div className="mt-2 rounded-[16px] bg-slate-500/10 px-3.5 py-2.5 text-[11px] opacity-85 text-left leading-relaxed">
              {releaseNotes}
            </div>
          )}
        </div>

        <div className="space-y-2 pt-1">
          {needsApkUpgrade ? (
            <>
              <button
                type="button"
                onClick={() => {
                  try {
                    if ((window as any).Capacitor && (window as any).Capacitor.Plugins?.Browser) {
                      (window as any).Capacitor.Plugins.Browser.open({ url: apkDownloadUrl });
                    } else {
                      window.open(apkDownloadUrl, '_system') || window.open(apkDownloadUrl, '_blank');
                    }
                  } catch {
                    window.open(apkDownloadUrl, '_blank');
                  }
                  onShowToast('Mulai Mengunduh', 'Membuka tautan unduhan APK di browser eksternal...');
                }}
                className="ios-btn-primary w-full cursor-pointer"
              >
                <i className="fa-solid fa-download text-xs"></i>
                <span>Unduh Update APK v{latestVersion}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(apkDownloadUrl).then(() => {
                    onShowToast('Tautan Disalin', 'URL APK disalin ke clipboard.');
                  });
                }}
                className="ios-btn-secondary w-full"
              >
                <i className="fa-regular fa-copy text-xs"></i>
                <span>Salin Tautan APK</span>
              </button>
              <a
                href={actionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] text-sky-600 dark:text-sky-400 font-semibold hover:underline block pt-1"
              >
                Buka Build GitHub Actions →
              </a>
            </>
          ) : (
            <button
              type="button"
              onClick={handleApplyWebOta}
              className="ios-btn-primary w-full"
            >
              <i className="fa-solid fa-rotate text-xs"></i>
              <span>Perbarui Sekarang</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setUpdateAvailable(false)}
            className="w-full py-2 text-xs font-semibold opacity-65 hover:opacity-100"
          >
            Nanti Saja
          </button>
        </div>
      </div>
    </div>
  );
};
