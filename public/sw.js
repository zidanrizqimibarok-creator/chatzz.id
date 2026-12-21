// Service Worker for Lyinqi Chat — Background Messages & Incoming Call Notifications
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    try {
      payload = { body: event.data ? event.data.text() : 'Pesan baru masuk di Lyinqi Chat' };
    } catch {
      payload = {};
    }
  }

  const data = payload.data || payload || {};
  const notif = payload.notification || {};
  const isCall = data.eventType === 'WEBRTC_OFFER';
  const title =
    notif.title ||
    data.title ||
    (isCall ? `Panggilan Suara · ${data.senderName || 'Lyinqi Chat'}` : data.senderName || 'Lyinqi Chat');
  const body =
    notif.body ||
    data.body ||
    (isCall ? 'Ketuk untuk mengangkat panggilan suara masuk' : 'Ada pesan baru untuk Anda');

  const options = {
    body,
    icon: '/logo.png',
    badge: '/logo.png',
    tag: isCall
      ? `lumo_call_${data.senderPin || 'incoming'}`
      : `lumo_msg_${data.groupId || data.senderPin || Date.now()}`,
    renotify: true,
    requireInteraction: isCall,
    vibrate: isCall ? [350, 200, 350, 200, 350] : [180, 100, 180],
    data: {
      pin: data.senderPin || data.pin || '',
      groupId: data.groupId || '',
      eventType: data.eventType || 'CHAT',
      action: isCall ? 'incoming_call' : 'open_chat',
    },
    actions: isCall
      ? [
          { action: 'answer_call', title: 'Buka & Angkat' },
          { action: 'dismiss_call', title: 'Tutup' },
        ]
      : [{ action: 'open_chat', title: 'Buka Obrolan' }],
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  const notifData = event.notification.data || {};
  event.notification.close();

  if (event.action === 'dismiss_call') {
    return;
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.postMessage({
            type: 'LUMO_NOTIF_CLICK',
            data: notifData,
          });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        const params = new URLSearchParams();
        if (notifData.pin) params.set('openPin', notifData.pin);
        if (notifData.groupId) params.set('openGroup', notifData.groupId);
        const query = params.toString();
        return self.clients.openWindow(query ? `/?${query}` : '/');
      }
      return undefined;
    })
  );
});
