// Supabase Edge Function: send-push
// Mengirim Push Notification berprioritas tinggi ke FCM HTTP v1 (Android APK saat ditutup)
// dan menyimpan fallback notifikasi panggilan & chat saat perangkat penerima sedang offline.
//
// Secret yang dibutuhkan di Supabase Edge Functions:
// - FIREBASE_SERVICE_ACCOUNT_JSON (isi JSON Service Account dari Firebase Console)
// - SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY (otomatis tersedia di Supabase Edge Functions)

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

interface PushRequestBody {
  recipientPin: string;
  senderPin: string;
  senderName: string;
  eventType: 'CHAT' | 'GROUP_CHAT' | 'WEBRTC_OFFER' | 'CALL_END';
  title?: string;
  body?: string;
  groupId?: string;
  timestamp?: number;
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function base64UrlEncode(input: Uint8Array | string): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function getFirebaseAccessToken(serviceAccount: {
  client_email: string;
  private_key: string;
}): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: serviceAccount.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );

  const pem = serviceAccount.private_key
    .replace('-----BEGIN PRIVATE KEY-----', '')
    .replace('-----END PRIVATE KEY-----', '')
    .replace(/\s+/g, '');
  const keyBytes = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const cryptoKey = await crypto.subtle.importKey(
    'pkcs8',
    keyBytes.buffer,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    new TextEncoder().encode(`${header}.${payload}`)
  );
  const jwt = `${header}.${payload}.${base64UrlEncode(new Uint8Array(signature))}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });
  const tokenJson = await tokenRes.json();
  if (!tokenRes.ok || !tokenJson.access_token) {
    throw new Error(`FCM OAuth error: ${JSON.stringify(tokenJson)}`);
  }
  return tokenJson.access_token as string;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(JSON.stringify({ error: 'Supabase env missing' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const userClient = createClient(supabaseUrl, anonKey || serviceRoleKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: authData, error: authErr } = await userClient.auth.getUser();
    if (authErr || !authData?.user) {
      return new Response(JSON.stringify({ error: 'Invalid user token' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body = (await req.json()) as PushRequestBody;
    if (!body?.recipientPin || !body?.eventType) {
      return new Response(JSON.stringify({ error: 'Invalid push payload' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const { data: tokens, error: tokenErr } = await adminClient
      .from('device_push_tokens')
      .select('id, platform, token')
      .eq('lumo_pin', body.recipientPin);

    if (tokenErr || !tokens || tokens.length === 0) {
      return new Response(JSON.stringify({ sent: 0, reason: 'no_tokens' }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const rawServiceAccount = Deno.env.get('FIREBASE_SERVICE_ACCOUNT_JSON') || '';
    if (!rawServiceAccount) {
      return new Response(JSON.stringify({ sent: 0, reason: 'fcm_not_configured' }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const serviceAccount = JSON.parse(rawServiceAccount);
    const accessToken = await getFirebaseAccessToken(serviceAccount);
    const projectId = serviceAccount.project_id as string;

    const isCall = body.eventType === 'WEBRTC_OFFER';
    const notifTitle =
      body.title ||
      (isCall ? `Panggilan Suara Masuk · ${body.senderName}` : body.senderName || 'Pesan Lyinqi Chat');
    const notifBody =
      body.body || (isCall ? 'Ketuk untuk mengangkat panggilan suara Lyinqi Chat' : 'Pesan baru masuk');

    let sentCount = 0;
    const staleIds: string[] = [];

    for (const row of tokens) {
      if (row.platform !== 'android_fcm' && row.platform !== 'web_fcm') continue;

      const fcmMessage = {
        message: {
          token: row.token,
          notification: {
            title: notifTitle,
            body: notifBody,
          },
          data: {
            eventType: String(body.eventType),
            senderPin: String(body.senderPin || ''),
            senderName: String(body.senderName || ''),
            groupId: String(body.groupId || ''),
            timestamp: String(body.timestamp || Date.now()),
          },
          android: {
            priority: 'high',
            ttl: isCall ? '45s' : '86400s',
            notification: {
              channel_id: isCall ? 'lumo_calls' : 'lumo_messages',
              sound: 'default',
              default_vibrate_timings: true,
              visibility: 'PUBLIC',
              notification_priority: isCall ? 'PRIORITY_MAX' : 'PRIORITY_HIGH',
            },
          },
          webpush: {
            headers: {
              Urgency: 'high',
            },
            notification: {
              title: notifTitle,
              body: notifBody,
              icon: '/logo.png',
              requireInteraction: isCall,
            },
          },
        },
      };

      const res = await fetch(
        `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(fcmMessage),
        }
      );

      if (res.ok) {
        sentCount += 1;
      } else {
        const errText = await res.text();
        if (errText.includes('UNREGISTERED') || errText.includes('NOT_FOUND')) {
          staleIds.push(row.id);
        }
      }
    }

    if (staleIds.length > 0) {
      await adminClient.from('device_push_tokens').delete().in('id', staleIds);
    }

    return new Response(JSON.stringify({ sent: sentCount }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
