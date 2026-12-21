import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

let originalTitle = (typeof document !== 'undefined' && document.title) || 'Lyinqi Chat';
let blinkInterval: ReturnType<typeof setInterval> | null = null;
let unreadCounter = 0;
let nativeChannelReady = false;
let nativeListenerAttached = false;
let nativeNotifSeq = Math.floor(Date.now() % 1000000);

export type NotificationStatusKind = NotificationPermission | 'unsupported';

export interface NotificationRequestResult {
  granted: boolean;
  permission: NotificationStatusKind;
  reason:
    | 'granted'
    | 'denied_by_system'
    | 'iframe_blocked'
    | 'insecure_context'
    | 'unsupported'
    | 'dismissed';
  message: string;
}

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function isEmbeddedFrame(): boolean {
  if (typeof window === 'undefined' || isNativeApp()) return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function getNotificationStatus(): NotificationStatusKind {
  if (isNativeApp()) {
    return (localStorage.getItem('lumo_native_notif_perm') as NotificationStatusKind) || 'default';
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function getNotificationStatusAsync(): Promise<NotificationStatusKind> {
  if (isNativeApp()) {
    try {
      const check = await LocalNotifications.checkPermissions();
      const mapped: NotificationStatusKind =
        check.display === 'granted'
          ? 'granted'
          : check.display === 'denied'
          ? 'denied'
          : 'default';
      localStorage.setItem('lumo_native_notif_perm', mapped);
      return mapped;
    } catch {
      return getNotificationStatus();
    }
  }
  return getNotificationStatus();
}

async function ensureNativeChannel(): Promise<void> {
  if (!isNativeApp() || nativeChannelReady) return;
  try {
    await LocalNotifications.createChannel({
      id: 'lumo_messages',
      name: 'Pesan Lyinqi Chat',
      description: 'Notifikasi pesan masuk langsung dari Lyinqi Chat',
      importance: 5,
      visibility: 1,
      vibration: true,
      lights: true,
      lightColor: '#0284c7',
      sound: 'default',
    });
    await LocalNotifications.createChannel({
      id: 'lumo_calls',
      name: 'Panggilan Suara Lyinqi Chat',
      description: 'Notifikasi panggilan suara masuk prioritas tinggi',
      importance: 5,
      visibility: 1,
      vibration: true,
      lights: true,
      lightColor: '#10b981',
      sound: 'default',
    });
    nativeChannelReady = true;
  } catch {}
}

export async function initNotifications(): Promise<void> {
  if (isNativeApp()) {
    await ensureNativeChannel();
    await getNotificationStatusAsync();
    if (!nativeListenerAttached) {
      nativeListenerAttached = true;
      try {
        LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
          const extra = event.notification?.extra as
            | { pin?: string; groupId?: string; eventType?: string }
            | undefined;
          if (extra && (extra.pin || extra.groupId)) {
            window.dispatchEvent(new CustomEvent('lumo-open-chat', { detail: extra }));
          }
          stopTitleBlink();
        });
      } catch {}
    }
    return;
  }

  if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
    if (window.isSecureContext) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data?.type === 'LUMO_NOTIF_CLICK' && event.data?.data) {
        window.dispatchEvent(new CustomEvent('lumo-open-chat', { detail: event.data.data }));
      }
    });
  }
}

export async function requestNotificationPermissionDetailed(): Promise<NotificationRequestResult> {
  // 1. Native Android APK Path via Capacitor LocalNotifications
  if (isNativeApp()) {
    try {
      await ensureNativeChannel();
      const current = await LocalNotifications.checkPermissions();
      if (current.display === 'granted') {
        localStorage.setItem('lumo_native_notif_perm', 'granted');
        return {
          granted: true,
          permission: 'granted',
          reason: 'granted',
          message: 'Notifikasi aplikasi Lyinqi Chat sudah aktif di perangkat Anda!',
        };
      }

      const requested = await LocalNotifications.requestPermissions();
      if (requested.display === 'granted') {
        localStorage.setItem('lumo_native_notif_perm', 'granted');
        return {
          granted: true,
          permission: 'granted',
          reason: 'granted',
          message: 'Notifikasi Lyinqi Chat berhasil diaktifkan di HP Anda!',
        };
      }

      localStorage.setItem('lumo_native_notif_perm', 'denied');
      return {
        granted: false,
        permission: 'denied',
        reason: 'denied_by_system',
        message:
          'Izin notifikasi ditolak sistem Android. Buka Setelan HP → Aplikasi → Lyinqi Chat → Notifikasi → aktifkan Izinkan Notifikasi.',
      };
    } catch {
      return {
        granted: false,
        permission: 'denied',
        reason: 'denied_by_system',
        message: 'Pastikan izin Notifikasi diaktifkan di Setelan Aplikasi Lyinqi Chat pada HP Anda.',
      };
    }
  }

  // 2. Web Browser Path
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return {
      granted: false,
      permission: 'unsupported',
      reason: 'unsupported',
      message: 'Perangkat ini memakai notifikasi suara & banner di dalam Lyinqi Chat.',
    };
  }

  if (!window.isSecureContext) {
    return {
      granted: false,
      permission: Notification.permission,
      reason: 'insecure_context',
      message: 'Notifikasi sistem web membutuhkan koneksi HTTPS yang aman.',
    };
  }

  if (Notification.permission === 'granted') {
    return {
      granted: true,
      permission: 'granted',
      reason: 'granted',
      message: 'Notifikasi pesan Lyinqi Chat sudah aktif!',
    };
  }

  if (Notification.permission === 'denied') {
    const inFrame = isEmbeddedFrame();
    return {
      granted: false,
      permission: 'denied',
      reason: inFrame ? 'iframe_blocked' : 'denied_by_system',
      message: inFrame
        ? 'Tampilan tersemat membatasi pop-up izin. Buka Lyinqi Chat di tab penuh atau aktifkan izin Notifikasi di pengaturan situs browser.'
        : 'Izin notifikasi diblokir browser. Buka pengaturan situs di bilah alamat → Notifikasi → ubah ke Izinkan.',
    };
  }

  const startedAt = Date.now();

  const res = await new Promise<NotificationPermission>((resolve) => {
    try {
      let settled = false;
      const done = (perm: NotificationPermission) => {
        if (settled) return;
        settled = true;
        resolve(perm);
      };
      const maybePromise = Notification.requestPermission((cbPerm) => done(cbPerm));
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(done).catch(() => done(Notification.permission));
      }
      setTimeout(() => done(Notification.permission), 4000);
    } catch {
      resolve(Notification.permission);
    }
  });

  if (res === 'granted') {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
    return {
      granted: true,
      permission: 'granted',
      reason: 'granted',
      message: 'Notifikasi Lyinqi Chat berhasil diaktifkan!',
    };
  }

  const elapsed = Date.now() - startedAt;
  const inFrame = isEmbeddedFrame();

  if (res === 'denied' && inFrame && elapsed < 180) {
    return {
      granted: false,
      permission: res,
      reason: 'iframe_blocked',
      message: 'Pop-up izin dibatasi mode pratinjau. Buka Lyinqi Chat di tab penuh atau izinkan notifikasi dari ikon gembok/pengaturan situs.',
    };
  }

  if (res === 'denied') {
    return {
      granted: false,
      permission: 'denied',
      reason: 'denied_by_system',
      message: 'Izin notifikasi diblokir. Buka Pengaturan Situs → Notifikasi → pilih Izinkan, lalu coba lagi.',
    };
  }

  return {
    granted: false,
    permission: res,
    reason: inFrame ? 'iframe_blocked' : 'dismissed',
    message: 'Pop-up izin ditutup sebelum dikonfirmasi. Ketuk Izinkan lagi lalu pilih Izinkan.',
  };
}

export async function requestNotificationPermission(): Promise<boolean> {
  const result = await requestNotificationPermissionDetailed();
  return result.granted;
}

export function showWebNotification(
  title: string,
  body: string,
  icon = '/logo.png',
  meta?: { pin?: string; groupId?: string }
) {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate([120, 70, 120]);
    } catch {}
  }

  // Native Android APK Notification
  if (isNativeApp()) {
    nativeNotifSeq = (nativeNotifSeq + 1) % 2000000000;
    const notifId = Math.max(1, nativeNotifSeq);
    const cleanBody =
      body.startsWith('[AUDIO]:')
        ? '🎤 Pesan Suara'
        : body.startsWith('[POLL]:')
        ? '📊 Polling Baru'
        : body.startsWith('[CONTACT]:')
        ? '🪪 Kartu Kontak'
        : body || 'Pesan baru masuk';

    ensureNativeChannel()
      .then(() =>
        LocalNotifications.schedule({
          notifications: [
            {
              id: notifId,
              title,
              body: cleanBody,
              channelId: 'lumo_messages',
              smallIcon: 'ic_stat_lumo',
              iconColor: '#0284c7',
              autoCancel: true,
              extra: meta || {},
            },
          ],
        })
      )
      .catch(() => {});
    return;
  }

  // Web Browser Notification
  if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') {
    return;
  }

  const cleanBody =
    body.startsWith('[AUDIO]:')
      ? '🎤 Pesan Suara'
      : body.startsWith('[POLL]:')
      ? '📊 Polling Baru'
      : body.startsWith('[CONTACT]:')
      ? '🪪 Kartu Kontak'
      : body || 'Pesan baru masuk';

  const tag = 'lumo-msg-' + Date.now();
  try {
    const notif = new Notification(title, {
      body: cleanBody,
      icon,
      badge: icon,
      tag,
    });
    notif.onclick = () => {
      try {
        window.focus();
        if (meta && (meta.pin || meta.groupId)) {
          window.dispatchEvent(new CustomEvent('lumo-open-chat', { detail: meta }));
        }
        notif.close();
      } catch {}
      stopTitleBlink();
    };
  } catch {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistration()
        .then((reg) => {
          if (reg) {
            return reg.showNotification(title, {
              body: cleanBody,
              icon,
              badge: icon,
              tag,
            });
          }
          return undefined;
        })
        .catch(() => {});
    }
  }
}

export function showIncomingCallNotification(
  callerName: string,
  callerPin: string
): void {
  const CALL_NOTIF_ID = 990011;
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate([400, 200, 400, 200, 400]);
    } catch {}
  }

  if (isNativeApp()) {
    ensureNativeChannel()
      .then(() =>
        LocalNotifications.schedule({
          notifications: [
            {
              id: CALL_NOTIF_ID,
              title: `Panggilan Suara Masuk · ${callerName}`,
              body: 'Ketuk untuk membuka Lyinqi Chat dan mengangkat telepon',
              channelId: 'lumo_calls',
              smallIcon: 'ic_stat_lumo',
              iconColor: '#10b981',
              ongoing: true,
              autoCancel: true,
              extra: { pin: callerPin, eventType: 'WEBRTC_OFFER' },
            },
          ],
        })
      )
      .catch(() => {});
    return;
  }

  if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') {
    return;
  }

  const title = `Panggilan Suara Masuk · ${callerName}`;
  const body = 'Ketuk untuk membuka Lyinqi Chat dan mengangkat telepon';
  const tag = `lumo_call_${callerPin}`;

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker
      .getRegistration()
      .then((reg) => {
        if (reg) {
          return reg.showNotification(title, {
            body,
            icon: '/logo.png',
            badge: '/logo.png',
            tag,
            requireInteraction: true,
            data: { pin: callerPin, eventType: 'WEBRTC_OFFER' },
          });
        }
        const n = new Notification(title, { body, icon: '/logo.png', tag, requireInteraction: true });
        n.onclick = () => {
          window.focus();
          window.dispatchEvent(new CustomEvent('lumo-open-chat', { detail: { pin: callerPin } }));
          n.close();
        };
        return undefined;
      })
      .catch(() => {});
  } else {
    try {
      const n = new Notification(title, { body, icon: '/logo.png', tag, requireInteraction: true });
      n.onclick = () => {
        window.focus();
        window.dispatchEvent(new CustomEvent('lumo-open-chat', { detail: { pin: callerPin } }));
        n.close();
      };
    } catch {}
  }
}

export function clearIncomingCallNotification(callerPin?: string): void {
  const CALL_NOTIF_ID = 990011;
  if (isNativeApp()) {
    LocalNotifications.cancel({ notifications: [{ id: CALL_NOTIF_ID }] }).catch(() => {});
    return;
  }
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    navigator.serviceWorker
      .getRegistration()
      .then((reg) => reg?.getNotifications({ tag: callerPin ? `lumo_call_${callerPin}` : undefined }))
      .then((list) => list?.forEach((n) => n.close()))
      .catch(() => {});
  }
}

export function startTitleBlink(senderName: string, unreadCount = 1) {
  if (isNativeApp()) return;
  unreadCounter = unreadCount;
  if (blinkInterval) return;

  originalTitle = 'Lyinqi Chat';
  let toggle = false;

  blinkInterval = setInterval(() => {
    toggle = !toggle;
    if (toggle) {
      document.title = `(${unreadCounter}) Pesan Baru dari ${senderName}`;
    } else {
      document.title = originalTitle;
    }
  }, 1200);
}

export function stopTitleBlink() {
  if (blinkInterval) {
    clearInterval(blinkInterval);
    blinkInterval = null;
  }
  unreadCounter = 0;
  if (typeof document !== 'undefined') {
    document.title = 'Lyinqi Chat';
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('focus', () => {
    stopTitleBlink();
  });
}
