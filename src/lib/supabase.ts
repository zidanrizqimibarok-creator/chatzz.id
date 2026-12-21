import { createClient, Session, SupabaseClient, User } from '@supabase/supabase-js';
import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { generateAccountId, generateDeviceId } from '../localvault/crypto';
import { getExistingAccount, LocalVaultSession } from '../localvault/auth';

export const LUMO_ANDROID_REDIRECT_URL = 'id.lumo.app://login-callback';
const SUPABASE_STORAGE_KEY = 'lumo_supabase_auth_token';
const GOOGLE_PROFILE_STORAGE_KEY = 'lumo_google_profile';
const SUPABASE_UUID_STORAGE_KEY = 'lumo_supabase_uuid';
const LOCALVAULT_SESSION_KEY = 'localvault_active_session';

export interface GoogleProfileSummary {
  uuid: string;
  email: string;
  fullName: string;
  avatarUrl: string;
  lumoPin: string;
  lastSignInAt?: string;
}

export interface SupabaseConfigStatus {
  isConfigured: boolean;
  urlValid: boolean;
  keyValid: boolean;
  secretKeyMisconfigured: boolean;
  missingReason: string;
  url: string;
  publishableKey: string;
}

function validateSafeUrl(raw?: string): { valid: boolean; value: string; isSecretMistake: boolean } {
  const val = (raw || '').trim();
  if (!val) return { valid: false, value: '', isSecretMistake: false };
  if (val.startsWith('sb_secret_') || val.includes('service_role')) {
    return { valid: false, value: '', isSecretMistake: true };
  }
  try {
    const parsed = new URL(val);
    if (parsed.protocol === 'https:' && parsed.hostname.includes('.')) {
      return { valid: true, value: parsed.origin, isSecretMistake: false };
    }
  } catch {
    return { valid: false, value: '', isSecretMistake: false };
  }
  return { valid: false, value: '', isSecretMistake: false };
}

function validateSafePublishableKey(raw?: string): { valid: boolean; value: string; isSecretMistake: boolean } {
  const val = (raw || '').trim();
  if (!val) return { valid: false, value: '', isSecretMistake: false };
  if (val.startsWith('sb_secret_') || val.includes('service_role')) {
    return { valid: false, value: '', isSecretMistake: true };
  }
  return { valid: val.length >= 20, value: val, isSecretMistake: false };
}

export function getSupabaseConfigStatus(): SupabaseConfigStatus {
  const envUrl =
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_URL) ||
    (typeof __LUMO_SUPABASE_URL__ !== 'undefined' ? __LUMO_SUPABASE_URL__ : '');
  const envKey =
    (typeof import.meta !== 'undefined' &&
      (import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env?.VITE_SUPABASE_ANON_KEY)) ||
    (typeof __LUMO_SUPABASE_PUBLISHABLE_KEY__ !== 'undefined' ? __LUMO_SUPABASE_PUBLISHABLE_KEY__ : '');

  const buildTimeSecretMistake =
    typeof __LUMO_SUPABASE_SECRET_URL_MISCONFIGURED__ !== 'undefined' &&
    Boolean(__LUMO_SUPABASE_SECRET_URL_MISCONFIGURED__);

  const urlCheck = validateSafeUrl(envUrl);
  const keyCheck = validateSafePublishableKey(envKey);
  const secretKeyMisconfigured =
    buildTimeSecretMistake || urlCheck.isSecretMistake || keyCheck.isSecretMistake;

  let missingReason = '';
  if (secretKeyMisconfigured) {
    missingReason =
      'SUPABASE_URL terdeteksi berisi Secret Key (sb_secret_...). Demi keamanan APK, Secret Key ditolak. Isi VITE_SUPABASE_URL dengan URL proyek Supabase (https://<project-ref>.supabase.co).';
  } else if (!urlCheck.valid && !keyCheck.valid) {
    missingReason =
      'Konfigurasi Supabase belum diisi (VITE_SUPABASE_URL dan VITE_SUPABASE_PUBLISHABLE_KEY).';
  } else if (!urlCheck.valid) {
    missingReason =
      'VITE_SUPABASE_URL belum valid atau belum diisi (harus format https://<project-ref>.supabase.co).';
  } else if (!keyCheck.valid) {
    missingReason = 'VITE_SUPABASE_PUBLISHABLE_KEY belum valid atau belum diisi.';
  }

  return {
    isConfigured: urlCheck.valid && keyCheck.valid && !secretKeyMisconfigured,
    urlValid: urlCheck.valid,
    keyValid: keyCheck.valid,
    secretKeyMisconfigured,
    missingReason,
    url: urlCheck.value,
    publishableKey: keyCheck.value,
  };
}

let cachedClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (cachedClient) return cachedClient;
  const status = getSupabaseConfigStatus();
  if (!status.isConfigured) return null;

  cachedClient = createClient(status.url, status.publishableKey, {
    auth: {
      flowType: 'pkce',
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      storageKey: SUPABASE_STORAGE_KEY,
    },
  });

  return cachedClient;
}

export function getOAuthRedirectUrl(): string {
  if (Capacitor.isNativePlatform()) {
    return LUMO_ANDROID_REDIRECT_URL;
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return LUMO_ANDROID_REDIRECT_URL;
}

export function extractGoogleUserProfile(user: User, lumoPin = ''): GoogleProfileSummary {
  const meta = (user.user_metadata || {}) as Record<string, any>;
  const email = user.email || meta.email || '';
  const fullName =
    (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
    (typeof meta.name === 'string' && meta.name.trim()) ||
    (email ? email.split('@')[0] : 'Pengguna Lyinqi');
  const avatarUrl =
    (typeof meta.avatar_url === 'string' && meta.avatar_url.trim()) ||
    (typeof meta.picture === 'string' && meta.picture.trim()) ||
    '';

  return {
    uuid: user.id,
    email,
    fullName,
    avatarUrl,
    lumoPin,
    lastSignInAt: user.last_sign_in_at,
  };
}

export function getSavedGoogleProfile(): GoogleProfileSummary | null {
  try {
    const raw = localStorage.getItem(GOOGLE_PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GoogleProfileSummary;
    if (!parsed?.uuid) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function signInWithGoogle(): Promise<void> {
  const status = getSupabaseConfigStatus();
  if (!status.isConfigured) {
    throw new Error(status.missingReason || 'Konfigurasi Supabase belum lengkap.');
  }
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Klien Supabase belum siap.');
  }

  const redirectTo = getOAuthRedirectUrl();
  const isNative = Capacitor.isNativePlatform();

  const { data, error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      skipBrowserRedirect: isNative,
      queryParams: {
        prompt: 'select_account',
      },
    },
  });

  if (error) {
    throw new Error(error.message || 'Gagal memulai login Google.');
  }

  if (isNative) {
    if (!data?.url) {
      throw new Error('URL autentikasi Google tidak diterima dari Supabase.');
    }
    await Browser.open({
      url: data.url,
      presentationStyle: 'popover',
    });
  }
}

export async function handleOAuthCallbackUrl(
  rawUrl: string
): Promise<{ session: Session | null; handled: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client || !rawUrl) return { session: null, handled: false };

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { session: null, handled: false };
  }
  const hashParams = new URLSearchParams(parsed.hash ? parsed.hash.replace(/^#/, '') : '');
  const queryParams = parsed.searchParams;

  const isCallback =
    rawUrl.startsWith(LUMO_ANDROID_REDIRECT_URL) ||
    queryParams.has('code') ||
    queryParams.has('error') ||
    hashParams.has('access_token') ||
    hashParams.has('error');

  if (!isCallback) {
    return { session: null, handled: false };
  }

  try {

    const errDesc =
      queryParams.get('error_description') ||
      hashParams.get('error_description') ||
      queryParams.get('error') ||
      hashParams.get('error');

    if (errDesc) {
      return { session: null, handled: true, error: decodeURIComponent(errDesc) };
    }

    const code = queryParams.get('code');
    if (code) {
      const { data, error } = await client.auth.exchangeCodeForSession(code);
      if (error) {
        return { session: null, handled: true, error: error.message };
      }
      return { session: data.session, handled: true };
    }

    const accessToken = hashParams.get('access_token');
    const refreshToken = hashParams.get('refresh_token');
    if (accessToken && refreshToken) {
      const { data, error } = await client.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });
      if (error) {
        return { session: null, handled: true, error: error.message };
      }
      return { session: data.session, handled: true };
    }

    return { session: null, handled: true };
  } catch (err: any) {
    return {
      session: null,
      handled: true,
      error: err?.message || 'Callback login Google tidak valid.',
    };
  } finally {
    if (Capacitor.isNativePlatform()) {
      Browser.close().catch(() => {});
    }
  }
}

export interface SyncedIdentityResult {
  profile: GoogleProfileSummary;
  vaultSession: LocalVaultSession;
  syncWarning?: string;
}

/**
 * Links the authenticated Supabase UUID (auth.users.id) with Lumo's local identity (myPin)
 * without overwriting or deleting existing local chat history & contacts.
 */
export async function resolveAndSyncLumoIdentity(user: User): Promise<SyncedIdentityResult> {
  const client = getSupabaseClient();
  const baseProfile = extractGoogleUserProfile(user);

  const existingLocalAcc = await getExistingAccount().catch(() => null);
  const storedPin = (localStorage.getItem('chatzz_permanent_device_id') || '').trim();
  const prevUuid = (localStorage.getItem(SUPABASE_UUID_STORAGE_KEY) || '').trim();

  const validExistingLocalPin =
    (storedPin && storedPin !== 'LV-NEW-USER' && storedPin !== 'LV-AUTO-USER' ? storedPin : '') ||
    (existingLocalAcc?.accountId &&
    existingLocalAcc.accountId !== 'LV-NEW-USER' &&
    existingLocalAcc.accountId !== 'LV-AUTO-USER'
      ? existingLocalAcc.accountId
      : '');

  let resolvedPin = validExistingLocalPin;
  let syncWarning: string | undefined;

  if (client) {
    try {
      const { data: remoteProfile, error: selectErr } = await client
        .from('profiles')
        .select('id, lumo_pin, full_name, avatar_url')
        .eq('id', user.id)
        .maybeSingle();

      if (!selectErr && remoteProfile?.lumo_pin && !resolvedPin) {
        resolvedPin = String(remoteProfile.lumo_pin).trim().toUpperCase();
      } else if (selectErr && selectErr.code !== 'PGRST116') {
        syncWarning = `Profil cloud belum tersinkron: ${selectErr.message}`;
      }
    } catch (err: any) {
      syncWarning = err?.message || 'Gagal membaca profil Supabase.';
    }
  }

  if (!resolvedPin) {
    resolvedPin = generateAccountId();
  }

  const profile: GoogleProfileSummary = {
    ...baseProfile,
    lumoPin: resolvedPin,
  };

  if (client) {
    try {
      const { error: upsertErr } = await client.from('profiles').upsert(
        {
          id: user.id,
          email: profile.email || null,
          full_name: profile.fullName,
          avatar_url: profile.avatarUrl || null,
          lumo_pin: resolvedPin,
          auth_provider: 'google',
          last_sign_in_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );
      if (upsertErr) {
        syncWarning = `Profil tersimpan lokal, namun gagal sinkron ke tabel profiles (${upsertErr.message}).`;
      }
    } catch (err: any) {
      syncWarning = err?.message || 'Gagal menyimpan profil ke Supabase.';
    }
  }

  // Persist Lumo identity & link Supabase UUID without wiping chat history or contacts
  localStorage.setItem(SUPABASE_UUID_STORAGE_KEY, user.id);
  localStorage.setItem(GOOGLE_PROFILE_STORAGE_KEY, JSON.stringify(profile));
  localStorage.setItem('chatzz_permanent_device_id', resolvedPin);

  const isSwitchingAccount = Boolean(prevUuid && prevUuid !== user.id);
  const existingName = (localStorage.getItem('chatzz_user_name') || '').trim();
  if (!existingName || isSwitchingAccount) {
    localStorage.setItem('chatzz_user_name', profile.fullName);
  }
  const existingAvatar = (localStorage.getItem('chatzz_avatar_url') || '').trim();
  if ((!existingAvatar || isSwitchingAccount) && profile.avatarUrl) {
    localStorage.setItem('chatzz_avatar_url', profile.avatarUrl);
  }

  const deviceId =
    localStorage.getItem('chatzz_device_id') ||
    (() => {
      const id = generateDeviceId();
      localStorage.setItem('chatzz_device_id', id);
      return id;
    })();

  const vaultSession: LocalVaultSession = {
    accountId: resolvedPin,
    username: localStorage.getItem('chatzz_user_name') || profile.fullName,
    deviceId,
    deviceName: Capacitor.isNativePlatform() ? 'Android Lyinqi Chat' : 'Web Browser',
    unlockedAt: Date.now(),
  };

  localStorage.setItem(LOCALVAULT_SESSION_KEY, JSON.stringify(vaultSession));
  sessionStorage.setItem(LOCALVAULT_SESSION_KEY, JSON.stringify(vaultSession));

  return { profile, vaultSession, syncWarning };
}

/**
 * Signs out of Supabase Auth while preserving local chat history & contacts.
 */
export async function signOutGoogle(): Promise<void> {
  const client = getSupabaseClient();
  if (client) {
    try {
      await client.auth.signOut();
    } catch {
      // Always clear local auth session even if offline
    }
  }
  try {
    localStorage.removeItem(GOOGLE_PROFILE_STORAGE_KEY);
    localStorage.removeItem(SUPABASE_UUID_STORAGE_KEY);
    localStorage.removeItem(LOCALVAULT_SESSION_KEY);
    sessionStorage.removeItem(LOCALVAULT_SESSION_KEY);
  } catch {}
}
