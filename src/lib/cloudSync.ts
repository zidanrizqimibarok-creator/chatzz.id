import { Contact, GroupRoom, Message } from '../types';
import { getSupabaseClient } from './supabase';

export interface CloudHydrationPayload {
  contacts: Contact[];
  groups: GroupRoom[];
  messagesByKey: Record<string, Message[]>;
  pendingDeliveries: Array<{
    id: string;
    sender_pin: string;
    recipient_pin: string;
    event_type: string;
    payload: any;
  }>;
}

/**
 * Pulls contacts, groups, chat messages, and undelivered offline queue rows
 * linked to the authenticated Google user (auth.uid()), so switching between
 * Web and Android APK or reinstalling never loses contacts, groups, or history.
 */
export async function hydrateCloudAccountData(
  userId: string,
  myPin: string
): Promise<CloudHydrationPayload> {
  const empty: CloudHydrationPayload = {
    contacts: [],
    groups: [],
    messagesByKey: {},
    pendingDeliveries: [],
  };
  const client = getSupabaseClient();
  if (!client || !userId || !myPin) return empty;

  try {
    const [contactsRes, groupsRes, msgsRes, pendingRes] = await Promise.all([
      client
        .from('user_contacts')
        .select('*')
        .eq('owner_id', userId),
      client
        .from('user_groups')
        .select('*')
        .eq('owner_id', userId),
      client
        .from('cloud_messages')
        .select('conversation_key, payload, msg_timestamp')
        .eq('owner_id', userId)
        .order('msg_timestamp', { ascending: true })
        .limit(1500),
      client
        .from('pending_deliveries')
        .select('id, sender_pin, recipient_pin, event_type, payload')
        .eq('recipient_pin', myPin)
        .order('created_at', { ascending: true })
        .limit(300),
    ]);

    const contacts: Contact[] = Array.isArray(contactsRes.data)
      ? contactsRes.data.map((row: any) => ({
          pin: String(row.contact_pin),
          name: String(row.contact_name || `User_${String(row.contact_pin).slice(2, 6)}`),
          customNickname: row.custom_nickname || '',
          avatarUrl: row.avatar_url || undefined,
          isPinned: !!row.is_pinned,
          isMuted: !!row.is_muted,
          isArchived: !!row.is_archived,
          isBlocked: !!row.is_blocked,
          lastActivity: Number(row.last_activity) || 0,
          isOnline: false,
        }))
      : [];

    const groups: GroupRoom[] = Array.isArray(groupsRes.data)
      ? groupsRes.data.map((row: any) => ({
          id: String(row.group_id),
          name: String(row.name || 'Grup Lyinqi Chat'),
          members: Array.isArray(row.members) ? row.members : [],
          creatorPin: String(row.created_by || myPin),
          createdAt: Number(row.created_at_ms) || Date.now(),
          avatar: row.avatar_url || undefined,
          isMuted: !!row.is_muted,
        }))
      : [];

    const messagesByKey: Record<string, Message[]> = {};
    if (Array.isArray(msgsRes.data)) {
      for (const row of msgsRes.data) {
        const key = String(row.conversation_key || '');
        if (!key || !row.payload) continue;
        if (!messagesByKey[key]) messagesByKey[key] = [];
        messagesByKey[key].push(row.payload as Message);
      }
    }

    const pendingDeliveries = Array.isArray(pendingRes.data)
      ? pendingRes.data.map((row: any) => ({
          id: String(row.id),
          sender_pin: String(row.sender_pin),
          recipient_pin: String(row.recipient_pin),
          event_type: String(row.event_type),
          payload: row.payload,
        }))
      : [];

    return { contacts, groups, messagesByKey, pendingDeliveries };
  } catch {
    return empty;
  }
}

export async function syncContactToCloud(
  userId: string,
  ownerPin: string,
  contact: Contact
): Promise<void> {
  const client = getSupabaseClient();
  if (!client || !userId || !ownerPin || !contact?.pin) return;
  try {
    await client.from('user_contacts').upsert(
      {
        owner_id: userId,
        owner_pin: ownerPin,
        contact_pin: contact.pin,
        contact_name: contact.name,
        custom_nickname: contact.customNickname || '',
        avatar_url:
          contact.avatarUrl && contact.avatarUrl.length <= 250000 ? contact.avatarUrl : null,
        is_pinned: !!contact.isPinned,
        is_muted: !!contact.isMuted,
        is_archived: !!contact.isArchived,
        is_blocked: !!contact.isBlocked,
        last_activity: contact.lastActivity || Date.now(),
      },
      { onConflict: 'owner_id,contact_pin' }
    );
  } catch {}
}

export async function deleteContactFromCloud(userId: string, contactPin: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client || !userId || !contactPin) return;
  try {
    await client
      .from('user_contacts')
      .delete()
      .eq('owner_id', userId)
      .eq('contact_pin', contactPin);
  } catch {}
}

export async function syncGroupToCloud(userId: string, group: GroupRoom): Promise<void> {
  const client = getSupabaseClient();
  if (!client || !userId || !group?.id) return;
  try {
    await client.from('user_groups').upsert(
      {
        owner_id: userId,
        group_id: group.id,
        name: group.name,
        members: group.members || [],
        created_by: group.creatorPin || '',
        avatar_url: group.avatar && group.avatar.length <= 250000 ? group.avatar : null,
        is_muted: !!group.isMuted,
        created_at_ms: group.createdAt || Date.now(),
      },
      { onConflict: 'owner_id,group_id' }
    );
  } catch {}
}

export async function deleteGroupFromCloud(userId: string, groupId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client || !userId || !groupId) return;
  try {
    await client.from('user_groups').delete().eq('owner_id', userId).eq('group_id', groupId);
  } catch {}
}

export async function syncMessageToCloud(
  userId: string,
  conversationKey: string,
  msg: Message,
  meta: { senderPin: string; recipientPin?: string; groupId?: string }
): Promise<void> {
  const client = getSupabaseClient();
  if (!client || !userId || !conversationKey || !msg) return;
  const msgUid = msg.id || `${msg.sender}_${msg.timestamp}`;
  try {
    await client.from('cloud_messages').upsert(
      {
        owner_id: userId,
        msg_uid: msgUid,
        conversation_key: conversationKey,
        sender_pin: meta.senderPin,
        recipient_pin: meta.recipientPin || null,
        group_id: meta.groupId || null,
        msg_timestamp: msg.timestamp || Date.now(),
        payload: msg,
      },
      { onConflict: 'owner_id,conversation_key,msg_uid' }
    );
  } catch {}
}

export async function enqueuePendingDelivery(
  senderId: string,
  senderPin: string,
  recipientPin: string,
  eventType: string,
  payload: any
): Promise<void> {
  const client = getSupabaseClient();
  if (!client || !senderId || !senderPin || !recipientPin) return;
  try {
    await client.from('pending_deliveries').insert({
      sender_id: senderId,
      sender_pin: senderPin,
      recipient_pin: recipientPin,
      event_type: eventType,
      payload,
    });
  } catch {}
}

export async function ackPendingDeliveries(ids: string[]): Promise<void> {
  const client = getSupabaseClient();
  if (!client || ids.length === 0) return;
  try {
    await client.from('pending_deliveries').delete().in('id', ids);
  } catch {}
}

/**
 * Performs initial backfill of any existing local contacts/groups/messages
 * to Supabase when the user signs in with Google so local history is preserved across devices.
 */
export async function backfillLocalStateToCloud(
  userId: string,
  myPin: string,
  contacts: Contact[],
  groups: GroupRoom[]
): Promise<void> {
  const client = getSupabaseClient();
  if (!client || !userId || !myPin) return;

  try {
    if (contacts.length > 0) {
      const contactRows = contacts.map((c) => ({
        owner_id: userId,
        owner_pin: myPin,
        contact_pin: c.pin,
        contact_name: c.name,
        custom_nickname: c.customNickname || '',
        avatar_url: c.avatarUrl && c.avatarUrl.length <= 250000 ? c.avatarUrl : null,
        is_pinned: !!c.isPinned,
        is_muted: !!c.isMuted,
        is_archived: !!c.isArchived,
        is_blocked: !!c.isBlocked,
        last_activity: c.lastActivity || 0,
      }));
      await client
        .from('user_contacts')
        .upsert(contactRows, { onConflict: 'owner_id,contact_pin' });
    }

    if (groups.length > 0) {
      const groupRows = groups.map((g) => ({
        owner_id: userId,
        group_id: g.id,
        name: g.name,
        members: g.members || [],
        created_by: g.creatorPin || myPin,
        avatar_url: g.avatar && g.avatar.length <= 250000 ? g.avatar : null,
        is_muted: !!g.isMuted,
        created_at_ms: g.createdAt || Date.now(),
      }));
      await client
        .from('user_groups')
        .upsert(groupRows, { onConflict: 'owner_id,group_id' });
    }

    // Backfill recent 1-on-1 & group messages from localStorage (skip oversized base64 media > 300KB)
    const messageRows: any[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key) continue;
      if (!key.startsWith('chatzz_msg_') && !key.startsWith('chatzz_group_msg_')) continue;
      try {
        const list: Message[] = JSON.parse(localStorage.getItem(key) || '[]');
        const recent = list.slice(-60);
        for (const msg of recent) {
          const serializedLen = JSON.stringify(msg).length;
          if (serializedLen > 300000) continue;
          const msgUid = msg.id || `${msg.sender}_${msg.timestamp}`;
          messageRows.push({
            owner_id: userId,
            msg_uid: msgUid,
            conversation_key: key,
            sender_pin: msg.sender,
            group_id: key.startsWith('chatzz_group_msg_')
              ? key.replace('chatzz_group_msg_', '')
              : null,
            msg_timestamp: msg.timestamp || Date.now(),
            payload: msg,
          });
        }
      } catch {}
    }

    if (messageRows.length > 0) {
      for (let i = 0; i < messageRows.length; i += 100) {
        const batch = messageRows.slice(i, i + 100);
        await client
          .from('cloud_messages')
          .upsert(batch, { onConflict: 'owner_id,conversation_key,msg_uid' });
      }
    }
  } catch {}
}
