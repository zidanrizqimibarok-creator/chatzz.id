/**
 * LocalVault Auth Engine (Hardened Single-Account Mode)
 * - Strictly 1 bound account per device/browser
 * - PBKDF2 (100,000 iterations, SHA-256) password hashing & constant-time verification
 * - Escalating brute-force lockout protection (3 -> 30s, 5 -> 120s, 7+ -> 300s)
 * - Session-to-IndexedDB integrity verification
 * - Recovery key password reset
 */

import {
  LocalVaultAccount,
  LocalVaultDevice,
  LocalVaultSecurity,
  dbGet,
  dbPut,
  dbGetAll,
  dbClear,
} from './database';
import {
  generateAccountId,
  generateDeviceId,
  generateSalt,
  generateRecoveryKey,
  hashPassword,
  verifyPassword,
  constantTimeEqual,
} from './crypto';

export interface LocalVaultSession {
  accountId: string;
  username: string;
  deviceId: string;
  deviceName: string;
  unlockedAt: number;
}

const SESSION_STORAGE_KEY = 'localvault_active_session';
const FAIL_COUNT_KEY = 'lumo_lv_fail_count';
const LOCK_UNTIL_KEY = 'lumo_lv_lock_until';

export function getLoginLockRemainingSeconds(): number {
  try {
    const lockUntil = Number(localStorage.getItem(LOCK_UNTIL_KEY) || '0');
    if (!lockUntil) return 0;
    const diff = lockUntil - Date.now();
    if (diff <= 0) {
      localStorage.removeItem(LOCK_UNTIL_KEY);
      return 0;
    }
    return Math.ceil(diff / 1000);
  } catch {
    return 0;
  }
}

export function getPasswordStrength(password: string): {
  score: 0 | 1 | 2 | 3;
  label: string;
  colorClass: string;
} {
  if (!password) {
    return { score: 0, label: 'Kosong', colorClass: 'bg-slate-300/60' };
  }
  let points = 0;
  if (password.length >= 8) points += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) points += 1;
  if (/\d/.test(password)) points += 1;
  if (/[^A-Za-z0-9]/.test(password) && password.length >= 10) points += 1;

  if (points <= 1) return { score: 1, label: 'Lemah', colorClass: 'bg-rose-500' };
  if (points === 2) return { score: 2, label: 'Sedang', colorClass: 'bg-amber-500' };
  return { score: 3, label: 'Kuat', colorClass: 'bg-emerald-500' };
}

export function validateStrictPassword(password: string): string | null {
  if (password.length < 8) {
    return 'Kata sandi wajib minimal 8 karakter.';
  }
  if (!/[A-Z]/.test(password)) {
    return 'Kata sandi harus menyertakan minimal 1 huruf besar (A-Z).';
  }
  if (!/[a-z]/.test(password)) {
    return 'Kata sandi harus menyertakan minimal 1 huruf kecil (a-z).';
  }
  if (!/\d/.test(password)) {
    return 'Kata sandi harus menyertakan minimal 1 angka (0-9).';
  }
  return null;
}

/**
 * Sign up a new local account (Strictly 1 account allowed per device)
 */
export async function signUp(
  username: string,
  password: string,
  deviceName = 'Browser Device'
): Promise<{
  account: LocalVaultAccount;
  device: LocalVaultDevice;
  recoveryKey: string;
  session: LocalVaultSession;
}> {
  const existing = await getExistingAccount();
  if (existing) {
    throw new Error(
      `Perangkat ini sudah terikat dengan akun ${existing.accountId}. Satu perangkat hanya boleh memiliki satu akun.`
    );
  }

  const trimmedUser = username.trim();
  if (!trimmedUser || trimmedUser.length < 3) {
    throw new Error('Username minimal 3 karakter.');
  }

  const pwdError = validateStrictPassword(password);
  if (pwdError) throw new Error(pwdError);

  const accountId = generateAccountId();
  const deviceId = generateDeviceId();
  const salt = generateSalt(16);
  const passwordHash = await hashPassword(password, salt);
  const recoveryKey = generateRecoveryKey();
  const now = Date.now();

  const account: LocalVaultAccount = {
    accountId,
    username: trimmedUser,
    passwordHash,
    passwordSalt: salt,
    createdAt: now,
    accountVersion: 1,
  };

  const device: LocalVaultDevice = {
    deviceId,
    accountId,
    deviceName: deviceName.trim() || 'Perangkat Lyinqi Chat',
    registeredAt: now,
    lastActive: now,
  };

  const security: LocalVaultSecurity = {
    id: 'primary',
    accountId,
    recoveryKey,
    createdAt: now,
  };

  await dbPut('accounts', account);
  await dbPut('devices', device);
  await dbPut('security', security);

  const session: LocalVaultSession = {
    accountId,
    username: trimmedUser,
    deviceId,
    deviceName: device.deviceName,
    unlockedAt: now,
  };

  localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));

  return { account, device, recoveryKey, session };
}

/**
 * Login with bound Account ID or Username + Password (with escalating brute-force lockout)
 */
export async function login(accountIdOrUsername: string, password: string): Promise<LocalVaultSession> {
  const remainingLock = getLoginLockRemainingSeconds();
  if (remainingLock > 0) {
    throw new Error(`Akses dikunci sementara. Coba lagi dalam ${remainingLock} detik.`);
  }

  const query = accountIdOrUsername.trim().toUpperCase();
  if (!query) throw new Error('Masukkan ID Akun atau Username Anda.');

  const allAccounts = await dbGetAll<LocalVaultAccount>('accounts');
  if (allAccounts.length === 0) {
    throw new Error('Belum ada akun terdaftar pada perangkat ini.');
  }

  // Strictly bind to the single primary account on device
  const primaryAccount = allAccounts[0];
  if (
    primaryAccount.accountId.toUpperCase() !== query &&
    primaryAccount.username.toUpperCase() !== query
  ) {
    throw new Error('ID Akun tidak sesuai dengan akun tunggal yang terikat di perangkat ini.');
  }

  // Verify PBKDF2 password in constant time
  const isMatch = await verifyPassword(password, primaryAccount.passwordSalt, primaryAccount.passwordHash);
  if (!isMatch) {
    const prevFails = Number(localStorage.getItem(FAIL_COUNT_KEY) || '0') + 1;
    localStorage.setItem(FAIL_COUNT_KEY, String(prevFails));

    let lockDurationSec = 0;
    if (prevFails >= 7) {
      lockDurationSec = 300;
    } else if (prevFails >= 5) {
      lockDurationSec = 120;
    } else if (prevFails >= 3) {
      lockDurationSec = 30;
    }

    if (lockDurationSec > 0) {
      const lockUntil = Date.now() + lockDurationSec * 1000;
      localStorage.setItem(LOCK_UNTIL_KEY, String(lockUntil));
      throw new Error(`Kata sandi salah ${prevFails}x. Akses dikunci selama ${lockDurationSec} detik.`);
    }

    const untilFirstLock = 3 - prevFails;
    throw new Error(`Kata sandi salah. Sisa ${untilFirstLock}x sebelum penguncian sementara.`);
  }

  // Reset failed attempts on success
  localStorage.removeItem(FAIL_COUNT_KEY);
  localStorage.removeItem(LOCK_UNTIL_KEY);

  // Fetch or create Device ID for this browser
  const devices = await dbGetAll<LocalVaultDevice>('devices');
  let currentDevice = devices.find((d) => d.accountId === primaryAccount.accountId);

  const now = Date.now();
  if (!currentDevice) {
    currentDevice = {
      deviceId: generateDeviceId(),
      accountId: primaryAccount.accountId,
      deviceName: navigator.userAgent.includes('Mobile') ? 'Smartphone' : 'PC Browser',
      registeredAt: now,
      lastActive: now,
    };
  } else {
    currentDevice.lastActive = now;
  }

  await dbPut('devices', currentDevice);

  const session: LocalVaultSession = {
    accountId: primaryAccount.accountId,
    username: primaryAccount.username,
    deviceId: currentDevice.deviceId,
    deviceName: currentDevice.deviceName,
    unlockedAt: now,
  };

  localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  return session;
}

/**
 * Reset account password using Master Recovery Key (constant-time comparison)
 */
export async function resetPasswordWithRecoveryKey(
  recoveryKeyInput: string,
  newPassword: string
): Promise<LocalVaultSession> {
  const normalizedInput = recoveryKeyInput.trim().toUpperCase();
  if (!normalizedInput) {
    throw new Error('Masukkan Kunci Pemulihan Darurat Anda.');
  }

  const pwdError = validateStrictPassword(newPassword);
  if (pwdError) throw new Error(pwdError);

  const primaryAccount = await getExistingAccount();
  if (!primaryAccount) {
    throw new Error('Belum ada akun terdaftar pada perangkat ini.');
  }

  const sec = await dbGet<LocalVaultSecurity>('security', 'primary');
  if (!sec || !sec.recoveryKey) {
    throw new Error('Kunci Pemulihan tidak tersedia untuk akun ini.');
  }

  if (!constantTimeEqual(normalizedInput, sec.recoveryKey.trim().toUpperCase())) {
    throw new Error('Kunci Pemulihan tidak cocok.');
  }

  const newSalt = generateSalt(16);
  const newHash = await hashPassword(newPassword, newSalt);

  const updatedAccount: LocalVaultAccount = {
    ...primaryAccount,
    passwordSalt: newSalt,
    passwordHash: newHash,
  };

  await dbPut('accounts', updatedAccount);

  // Clear brute-force lockout counters
  localStorage.removeItem(FAIL_COUNT_KEY);
  localStorage.removeItem(LOCK_UNTIL_KEY);

  const devices = await dbGetAll<LocalVaultDevice>('devices');
  let currentDevice = devices.find((d) => d.accountId === primaryAccount.accountId);
  const now = Date.now();
  if (!currentDevice) {
    currentDevice = {
      deviceId: generateDeviceId(),
      accountId: primaryAccount.accountId,
      deviceName: navigator.userAgent.includes('Mobile') ? 'Smartphone' : 'PC Browser',
      registeredAt: now,
      lastActive: now,
    };
  } else {
    currentDevice.lastActive = now;
  }
  await dbPut('devices', currentDevice);

  const session: LocalVaultSession = {
    accountId: updatedAccount.accountId,
    username: updatedAccount.username,
    deviceId: currentDevice.deviceId,
    deviceName: currentDevice.deviceName,
    unlockedAt: now,
  };

  localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  return session;
}

/**
 * Verify that an active session in sessionStorage genuinely matches the bound IndexedDB account & device
 */
export async function verifyActiveSession(): Promise<LocalVaultSession | null> {
  const session = getCurrentSession();
  if (!session) return null;

  const account = await getExistingAccount();
  if (!account || account.accountId !== session.accountId) {
    logout();
    return null;
  }

  const devices = await dbGetAll<LocalVaultDevice>('devices');
  const device = devices.find(
    (d) => d.accountId === account.accountId && d.deviceId === session.deviceId
  );
  if (!device) {
    logout();
    return null;
  }

  return session;
}

/**
 * Check if the single bound account is registered in LocalVaultDB
 */
export async function getExistingAccount(): Promise<LocalVaultAccount | null> {
  const all = await dbGetAll<LocalVaultAccount>('accounts');
  return all.length > 0 ? all[0] : null;
}

/**
 * Get current active session
 */
export function getCurrentSession(): LocalVaultSession | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY) || sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) {
      const savedName = localStorage.getItem('chatzz_user_name');
      const savedPin = localStorage.getItem('chatzz_permanent_device_id');
      if (savedName || savedPin) {
        const fallbackSession: LocalVaultSession = {
          accountId: savedPin || 'LV-AUTO-USER',
          username: savedName || 'Lyinqi User',
          deviceId: localStorage.getItem('chatzz_device_id') || 'DEV-AUTO',
          deviceName: 'Lumo Device',
          unlockedAt: Date.now(),
        };
        localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(fallbackSession));
        return fallbackSession;
      }
      return null;
    }
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Logout / lock local session
 */
export function logout(): void {
  localStorage.removeItem(SESSION_STORAGE_KEY);
  sessionStorage.removeItem(SESSION_STORAGE_KEY);
}

/**
 * Get Master Recovery Key
 */
export async function getRecoveryKey(): Promise<string | null> {
  const sec = await dbGet<LocalVaultSecurity>('security', 'primary');
  return sec?.recoveryKey || null;
}

const VAULT_STORES = [
  'accounts',
  'devices',
  'contacts',
  'conversations',
  'messages',
  'media',
  'settings',
  'security',
  'backups',
  'sync_queue',
] as const;

const ACCOUNT_LOCAL_KEYS = [
  FAIL_COUNT_KEY,
  LOCK_UNTIL_KEY,
  'chatzz_permanent_device_id',
  'chatzz_device_id',
  'chatzz_user_name',
  'chatzz_user_status',
  'chatzz_user_presence',
  'chatzz_user_contacts',
  'chatzz_groups',
  'chatzz_passcode',
  'chatzz_pending_outbox',
  'chatzz_scheduled_msgs',
  'chatzz_my_stories',
  'chatzz_received_stories',
  'lumo_pinned_map',
  'lumo_disappearing_map',
  'chatzz_server_shutdown',
  'lumo_autolock',
];

/**
 * Wipe bound single-account data cleanly so a user who forgot both password
 * and recovery key can start fresh with a brand-new bound account.
 */
export async function resetLocalVaultForNewAccount(): Promise<void> {
  await Promise.all(VAULT_STORES.map((storeName) => dbClear(storeName)));
  logout();

  try {
    ACCOUNT_LOCAL_KEYS.forEach((k) => localStorage.removeItem(k));
    const dynamicKeys: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (
        k &&
        (k.startsWith('chatzz_msg_') ||
          k.startsWith('chatzz_group_msg_') ||
          k.startsWith('lumo_draft_'))
      ) {
        dynamicKeys.push(k);
      }
    }
    dynamicKeys.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore storage access errors in restricted modes
  }
}
