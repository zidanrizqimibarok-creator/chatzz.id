/**
 * LocalVault Backup Engine
 * - Automatic incremental change tracking in sync_queue & backups
 * - Low-RAM batched snapshot collection & streaming restore across IndexedDB + local caches
 * - Encrypted file backup export & restore via AES-256-GCM
 */

import {
  dbGetAll,
  dbPut,
  dbPutBatch,
  dbIterateBatches,
  dbClear,
  LocalVaultAccount,
  LocalVaultDevice,
} from './database';
import { encryptData, decryptData, generateDeviceId, EncryptedDataPackage } from './crypto';

export interface VaultBackupSnapshot {
  version: number;
  exportedAt: number;
  accountId: string;
  account: LocalVaultAccount;
  devices: LocalVaultDevice[];
  contacts: any[];
  conversations: any[];
  messages: any[];
  settings: any[];
  groups?: any[];
  groupMessages?: Record<string, any[]>;
  directMessagesCache?: Record<string, any[]>;
  pinnedMap?: Record<string, any>;
  disappearingMap?: Record<string, any>;
  profile?: {
    name?: string;
    status?: string;
    avatarId?: string;
    avatarUrl?: string;
    theme?: string;
    notifSound?: string;
    shareOnlineStatus?: boolean;
  };
}

export interface EncryptedVaultFile {
  app: 'LocalVault';
  fileType: 'encrypted-backup';
  version: number;
  accountId: string;
  exportedAt: number;
  payload: EncryptedDataPackage;
}

/**
 * Record an incremental change in LocalVault
 */
export async function trackVaultChange(
  entity: string,
  action: 'create' | 'update' | 'delete',
  entityId: string
): Promise<void> {
  try {
    await dbPut('sync_queue', {
      entity,
      action,
      entityId,
      timestamp: Date.now(),
    });
  } catch (err) {
    console.warn('[LocalVault] Failed to track change:', err);
  }
}

/**
 * Collect full account state using low-RAM cursor batches (yields to GC/UI)
 */
export async function collectVaultSnapshotStreaming(): Promise<VaultBackupSnapshot> {
  const accounts = await dbGetAll<LocalVaultAccount>('accounts');
  if (accounts.length === 0) {
    throw new Error('Tidak ada akun aktif di perangkat ini.');
  }

  const account = accounts[0];
  const devices = await dbGetAll<LocalVaultDevice>('devices');
  const contacts: any[] = [];
  const conversations: any[] = [];
  const messages: any[] = [];
  const settings: any[] = [];

  await dbIterateBatches('contacts', 40, (b) => {
    contacts.push(...b);
  });
  await dbIterateBatches('conversations', 40, (b) => {
    conversations.push(...b);
  });
  await dbIterateBatches('messages', 40, (b) => {
    messages.push(...b);
  });
  await dbIterateBatches('settings', 40, (b) => {
    settings.push(...b);
  });

  // Merge local contacts cache (preserving custom nicknames & mute/pin flags)
  try {
    const lsContacts = JSON.parse(localStorage.getItem('chatzz_user_contacts') || '[]');
    if (Array.isArray(lsContacts) && lsContacts.length > 0) {
      const contactMap = new Map<string, any>();
      contacts.forEach((c) => c?.pin && contactMap.set(c.pin, c));
      lsContacts.forEach((c: any) => {
        if (c?.pin) contactMap.set(c.pin, { ...(contactMap.get(c.pin) || {}), ...c });
      });
      contacts.length = 0;
      contacts.push(...contactMap.values());
    }
  } catch {}

  // Gather groups, group chats, direct chat caches, pinned & disappearing timers safely
  let groups: any[] = [];
  const groupMessages: Record<string, any[]> = {};
  const directMessagesCache: Record<string, any[]> = {};
  let pinnedMap: Record<string, any> = {};
  let disappearingMap: Record<string, any> = {};

  try {
    groups = JSON.parse(localStorage.getItem('chatzz_groups') || '[]');
  } catch {}
  try {
    pinnedMap = JSON.parse(localStorage.getItem('lumo_pinned_map') || '{}');
  } catch {}
  try {
    disappearingMap = JSON.parse(localStorage.getItem('lumo_disappearing_map') || '{}');
  } catch {}

  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;
      if (key.startsWith('chatzz_msg_')) {
        directMessagesCache[key] = JSON.parse(localStorage.getItem(key) || '[]');
      } else if (key.startsWith('chatzz_group_msg_')) {
        groupMessages[key] = JSON.parse(localStorage.getItem(key) || '[]');
      }
    }
  } catch {}

  const profile = {
    name: localStorage.getItem('chatzz_user_name') || account.username,
    status: localStorage.getItem('chatzz_user_status') || 'Tersedia di Lyinqi Chat',
    avatarId: localStorage.getItem('chatzz_avatar_id') || 'avatar_blue',
    avatarUrl: localStorage.getItem('chatzz_avatar_url') || '',
    theme: localStorage.getItem('chatzz_theme') || 'jelly-blue',
    notifSound: localStorage.getItem('chatzz_notif_sound') || 'lumo-chime',
    shareOnlineStatus: localStorage.getItem('chatzz_share_online') !== 'false',
  };

  return {
    version: 2,
    exportedAt: Date.now(),
    accountId: account.accountId,
    account,
    devices,
    contacts,
    conversations,
    messages,
    settings,
    groups,
    groupMessages,
    directMessagesCache,
    pinnedMap,
    disappearingMap,
    profile,
  };
}

/**
 * Restore a VaultBackupSnapshot in RAM-friendly batches & assign a new Device ID if migrating
 */
export async function restoreVaultSnapshotStreaming(
  snapshot: VaultBackupSnapshot,
  options: { generateNewDevice?: boolean; deviceName?: string } = {}
): Promise<{ account: LocalVaultAccount; device: LocalVaultDevice }> {
  if (!snapshot.account || !snapshot.accountId) {
    throw new Error('Data akun tidak lengkap.');
  }

  // 1. Replace single-account vault atomically
  await dbClear('accounts');
  await dbClear('devices');
  await dbPut('accounts', snapshot.account);

  const now = Date.now();
  const autoDeviceName =
    options.deviceName ||
    (typeof navigator !== 'undefined' && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)
      ? 'Smartphone'
      : 'Desktop Browser');

  const deviceRecord: LocalVaultDevice =
    !options.generateNewDevice && snapshot.devices && snapshot.devices.length > 0
      ? { ...snapshot.devices[0], accountId: snapshot.account.accountId, lastActive: now }
      : {
          deviceId: generateDeviceId(),
          accountId: snapshot.account.accountId,
          deviceName: autoDeviceName,
          registeredAt: now,
          lastActive: now,
        };

  await dbPut('devices', deviceRecord);

  // 2. Restore contacts in batched transactions
  await dbClear('contacts');
  if (snapshot.contacts && snapshot.contacts.length > 0) {
    await dbPutBatch('contacts', snapshot.contacts, 50);
  }

  // 3. Restore IndexedDB messages & conversations in batched transactions
  await dbClear('conversations');
  if (snapshot.conversations && snapshot.conversations.length > 0) {
    await dbPutBatch('conversations', snapshot.conversations, 50);
  }

  await dbClear('messages');
  if (snapshot.messages && snapshot.messages.length > 0) {
    await dbPutBatch('messages', snapshot.messages, 50);
  }

  // 4. Restore settings
  await dbClear('settings');
  if (snapshot.settings && snapshot.settings.length > 0) {
    await dbPutBatch('settings', snapshot.settings, 50);
  }

  // 5. Clear stale local caches & populate restored caches
  try {
    const staleKeys: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && (k.startsWith('chatzz_msg_') || k.startsWith('chatzz_group_msg_'))) {
        staleKeys.push(k);
      }
    }
    staleKeys.forEach((k) => localStorage.removeItem(k));

    localStorage.setItem('chatzz_user_contacts', JSON.stringify(snapshot.contacts || []));
    localStorage.setItem('chatzz_groups', JSON.stringify(snapshot.groups || []));
    localStorage.setItem('lumo_pinned_map', JSON.stringify(snapshot.pinnedMap || {}));
    localStorage.setItem('lumo_disappearing_map', JSON.stringify(snapshot.disappearingMap || {}));

    if (snapshot.directMessagesCache) {
      Object.entries(snapshot.directMessagesCache).forEach(([k, val]) => {
        if (k.startsWith('chatzz_msg_') && Array.isArray(val)) {
          localStorage.setItem(k, JSON.stringify(val));
        }
      });
    }

    if (snapshot.groupMessages) {
      Object.entries(snapshot.groupMessages).forEach(([k, val]) => {
        if (k.startsWith('chatzz_group_msg_') && Array.isArray(val)) {
          localStorage.setItem(k, JSON.stringify(val));
        }
      });
    }

    if (snapshot.profile) {
      if (snapshot.profile.name) localStorage.setItem('chatzz_user_name', snapshot.profile.name);
      if (snapshot.profile.status) localStorage.setItem('chatzz_user_status', snapshot.profile.status);
      if (snapshot.profile.avatarId) localStorage.setItem('chatzz_avatar_id', snapshot.profile.avatarId);
      if (typeof snapshot.profile.avatarUrl === 'string') {
        if (snapshot.profile.avatarUrl) localStorage.setItem('chatzz_avatar_url', snapshot.profile.avatarUrl);
        else localStorage.removeItem('chatzz_avatar_url');
      }
      if (snapshot.profile.theme) localStorage.setItem('chatzz_theme', snapshot.profile.theme);
      if (snapshot.profile.notifSound) localStorage.setItem('chatzz_notif_sound', snapshot.profile.notifSound);
      if (typeof snapshot.profile.shareOnlineStatus === 'boolean') {
        localStorage.setItem('chatzz_share_online', snapshot.profile.shareOnlineStatus ? 'true' : 'false');
      }
    }
  } catch {}

  localStorage.setItem(
    'localvault_active_session',
    JSON.stringify({
      accountId: snapshot.account.accountId,
      username: snapshot.account.username,
      deviceId: deviceRecord.deviceId,
      deviceName: deviceRecord.deviceName,
      unlockedAt: now,
    })
  );
  sessionStorage.setItem(
    'localvault_active_session',
    JSON.stringify({
      accountId: snapshot.account.accountId,
      username: snapshot.account.username,
      deviceId: deviceRecord.deviceId,
      deviceName: deviceRecord.deviceName,
      unlockedAt: now,
    })
  );

  return { account: snapshot.account, device: deviceRecord };
}

/**
 * Summarize snapshot stats for transfer confirmation UI
 */
export function summarizeSnapshot(snapshot: VaultBackupSnapshot): {
  accountId: string;
  username: string;
  contactCount: number;
  groupCount: number;
  messageCount: number;
} {
  let directCount = snapshot.messages?.length || 0;
  if (directCount === 0 && snapshot.directMessagesCache) {
    directCount = Object.values(snapshot.directMessagesCache).reduce(
      (sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
      0
    );
  }
  const groupMsgCount = snapshot.groupMessages
    ? Object.values(snapshot.groupMessages).reduce(
        (sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
        0
      )
    : 0;

  return {
    accountId: snapshot.accountId,
    username: snapshot.account?.username || snapshot.profile?.name || 'Pengguna Lyinqi',
    contactCount: snapshot.contacts?.length || 0,
    groupCount: snapshot.groups?.length || 0,
    messageCount: directCount + groupMsgCount,
  };
}

/**
 * Create an Encrypted Local Backup (.vault file)
 */
export async function exportEncryptedBackup(password: string): Promise<string> {
  const snapshot = await collectVaultSnapshotStreaming();
  const encryptedPayload = await encryptData(snapshot, password);

  const vaultFile: EncryptedVaultFile = {
    app: 'LocalVault',
    fileType: 'encrypted-backup',
    version: 2,
    accountId: snapshot.accountId,
    exportedAt: Date.now(),
    payload: encryptedPayload,
  };

  // Compact JSON string reduces RAM footprint during export
  const fileJson = JSON.stringify(vaultFile);
  const blob = new Blob([fileJson], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `LocalVault_${snapshot.accountId}_${new Date().toISOString().slice(0, 10)}.vault`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  const summary = summarizeSnapshot(snapshot);
  await dbPut('backups', {
    id: `snap_${Date.now()}`,
    accountId: snapshot.accountId,
    createdAt: Date.now(),
    messageCount: summary.messageCount,
    contactCount: summary.contactCount,
  });

  return vaultFile.accountId;
}

/**
 * Build a File object for Web Share / Nearby Share / Bluetooth without storing in cloud
 */
export async function createEncryptedTransferFile(password: string): Promise<File> {
  const snapshot = await collectVaultSnapshotStreaming();
  const encryptedPayload = await encryptData(snapshot, password);

  const vaultFile: EncryptedVaultFile = {
    app: 'LocalVault',
    fileType: 'encrypted-backup',
    version: 2,
    accountId: snapshot.accountId,
    exportedAt: Date.now(),
    payload: encryptedPayload,
  };

  const fileName = `LyinqiTransfer_${snapshot.accountId}.vault`;
  return new File([JSON.stringify(vaultFile)], fileName, { type: 'application/json' });
}

/**
 * Parse and decrypt an Encrypted Backup file without yet applying it (for preview confirmation)
 */
export async function parseAndDecryptBackup(
  fileContent: string,
  password: string
): Promise<VaultBackupSnapshot> {
  let parsedFile: EncryptedVaultFile;
  try {
    parsedFile = JSON.parse(fileContent);
  } catch {
    throw new Error('Berkas cadangan tidak valid (bukan format terenkripsi LocalVault).');
  }

  if (parsedFile.app !== 'LocalVault' || !parsedFile.payload) {
    throw new Error('Format berkas tidak cocok dengan LocalVault.');
  }

  try {
    return await decryptData<VaultBackupSnapshot>(parsedFile.payload, password);
  } catch {
    throw new Error('Kata sandi salah atau berkas cadangan rusak.');
  }
}

/**
 * Restore from an Encrypted Backup file
 */
export async function restoreEncryptedBackup(
  fileContent: string,
  password: string
): Promise<VaultBackupSnapshot> {
  const snapshot = await parseAndDecryptBackup(fileContent, password);
  await restoreVaultSnapshotStreaming(snapshot, { generateNewDevice: false });
  return snapshot;
}
