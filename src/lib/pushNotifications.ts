import { Capacitor } from '@capacitor/core';
import { PushNotifications, Token, PushNotificationSchema, ActionPerformed } from '@capacitor/push-notifications';
import { getSupabaseClient, getSupabaseConfigStatus } from './supabase';
import { showIncomingCallNotification, showWebNotification } from '../utils/webNotification';

export type PushRegistrationState =
  | 'idle'
  | 'active_fcm'
  | 'active_web'
  | 'needs_permission'
  | 'needs_firebase_config'
  | 'unsupported';

let listenersInitialized = false;
let currentPushState: PushRegistrationState = 'idle';
let activeUserContext: { userId: string; lumoPin: string } | null = null;

function notifyPushState(state: PushRegistrationState) {
  currentPushState = state;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('lumo-push-state', { detail: state }));
  }
}

export function getPushRegistrationState(): PushRegistrationState {
  return currentPushState;
}

function getOrCreateDeviceId(): string {
  const existing = localStorage.getItem('chatzz_device_id');
  if (existing) return existing;
  const created = Math.random().toString(36).substring(2, 10);
  localStorage.setItem('chatzz_device_id', created);
  return created;
}

async function savePushTokenToSupabase(
  userId: string,
  lumoPin: string,
  platform: 'android_fcm' | 'web_push' | 'web_fcm',
  token: string,
  subscription?: Record<string, any>
): Promise<void> {
  const client = getSupabaseClient();
  if (!client || !userId || !lumoPin || !token) return;
  try {
    await client.from('device_push_tokens').upsert(
      {
        user_id: userId,
        lumo_pin: lumoPin,
        device_id: getOrCreateDeviceId(),
        platform,
        token,
        subscription: subscription || null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,device_id,platform' }
    );
  } catch {}
}

/**
 * Registers FCM on Android APK (when Firebase google-services.json is configured)
 * and Service Worker messaging on Web so tapping closed-app notifications opens
 * the exact chat or incoming call screen.
 */
export async function initBackgroundPush(userId: string, lumoPin: string): Promise<PushRegistrationState> {
  if (!userId || !lumoPin || lumoPin === 'LV-NEW-USER') {
    return 'idle';
  }
  activeUserContext = { userId, lumoPin };

  if (Capacitor.isNativePlatform()) {
    try {
      if (!listenersInitialized) {
        listenersInitialized = true;

        PushNotifications.addListener('registration', (token: Token) => {
          if (token?.value) {
            localStorage.setItem('lumo_fcm_token', token.value);
            notifyPushState('active_fcm');
            const ctx = activeUserContext || { userId, lumoPin };
            void savePushTokenToSupabase(ctx.userId, ctx.lumoPin, 'android_fcm', token.value);
          }
        }).catch(() => {});

        PushNotifications.addListener('registrationError', () => {
          notifyPushState('needs_firebase_config');
        }).catch(() => {});

        PushNotifications.addListener(
          'pushNotificationReceived',
          (notif: PushNotificationSchema) => {
            const data = (notif.data || {}) as Record<string, string>;
            const eventType = data.eventType || 'CHAT';
            if (eventType === 'WEBRTC_OFFER') {
              showIncomingCallNotification(
                data.senderName || notif.title || 'Lyinqi Chat',
                data.senderPin || ''
              );
            } else {
              showWebNotification(
                notif.title || data.senderName || 'Lyinqi Chat',
                notif.body || 'Pesan baru masuk',
                '/logo.png',
                { pin: data.senderPin || '', groupId: data.groupId || '' }
              );
            }
          }
        ).catch(() => {});

        PushNotifications.addListener(
          'pushNotificationActionPerformed',
          (action: ActionPerformed) => {
            const data = (action.notification?.data || {}) as Record<string, string>;
            if (data.senderPin || data.groupId) {
              window.dispatchEvent(
                new CustomEvent('lumo-open-chat', {
                  detail: {
                    pin: data.senderPin || undefined,
                    groupId: data.groupId || undefined,
                    eventType: data.eventType || undefined,
                  },
                })
              );
            }
          }
        ).catch(() => {});
      }

      const perm = await PushNotifications.checkPermissions();
      if (perm.receive === 'prompt' || perm.receive === 'prompt-with-rationale') {
        const req = await PushNotifications.requestPermissions();
        if (req.receive !== 'granted') {
          currentPushState = 'needs_permission';
          return currentPushState;
        }
      } else if (perm.receive !== 'granted') {
        currentPushState = 'needs_permission';
        return currentPushState;
      }

      await PushNotifications.register();
      const cachedToken = localStorage.getItem('lumo_fcm_token');
      if (cachedToken) {
        notifyPushState('active_fcm');
        void savePushTokenToSupabase(userId, lumoPin, 'android_fcm', cachedToken);
      } else if (currentPushState !== 'needs_firebase_config') {
        notifyPushState('idle');
      }
      return currentPushState;
    } catch {
      notifyPushState('needs_firebase_config');
      return currentPushState;
    }
  }

  // Web Browser Path
  if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.register('/sw.js');
      if ('Notification' in window && Notification.permission === 'granted') {
        currentPushState = 'active_web';
      } else {
        currentPushState = 'needs_permission';
      }
      const vapidKey =
        (typeof import.meta !== 'undefined' && import.meta.env?.VITE_WEB_PUSH_VAPID_PUBLIC_KEY) || '';
      if (vapidKey && 'pushManager' in reg && Notification.permission === 'granted') {
        let sub = await reg.pushManager.getSubscription();
        if (!sub) {
          const padding = '='.repeat((4 - (vapidKey.length % 4)) % 4);
          const base64 = (vapidKey + padding).replace(/-/g, '+').replace(/_/g, '/');
          const raw = atob(base64);
          const arr = new Uint8Array(raw.length);
          for (let i = 0; i < raw.length; i += 1) arr[i] = raw.charCodeAt(i);
          sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: arr,
          });
        }
        if (sub?.endpoint) {
          await savePushTokenToSupabase(
            userId,
            lumoPin,
            'web_push',
            sub.endpoint,
            sub.toJSON() as Record<string, any>
          );
          currentPushState = 'active_web';
        }
      }
      return currentPushState;
    } catch {
      currentPushState = 'unsupported';
      return currentPushState;
    }
  }

  currentPushState = 'unsupported';
  return currentPushState;
}

/**
 * Best-effort call to Supabase Edge Function `send-push` to wake up recipient's
 * closed APK / Web device via FCM HTTP v1. Silently no-ops if Edge Function isn't deployed yet.
 */
export async function dispatchPushNotification(params: {
  recipientPin: string;
  senderPin: string;
  senderName: string;
  eventType: 'CHAT' | 'GROUP_CHAT' | 'WEBRTC_OFFER' | 'CALL_END';
  title?: string;
  body?: string;
  groupId?: string;
  timestamp?: number;
}): Promise<void> {
  const client = getSupabaseClient();
  const cfg = getSupabaseConfigStatus();
  if (!client || !cfg.isConfigured || !params.recipientPin) return;

  try {
    const { data } = await client.auth.getSession();
    const accessToken = data.session?.access_token;
    if (!accessToken) return;

    await fetch(`${cfg.url}/functions/v1/send-push`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        apikey: cfg.publishableKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(params),
    });
  } catch {
    // Non-blocking best-effort delivery
  }
}
