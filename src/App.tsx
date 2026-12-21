import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import mqtt, { MqttClient } from 'mqtt';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import type { RealtimeChannel, Session } from '@supabase/supabase-js';
import {
  Contact,
  Message,
  Presence,
  Story,
  ScheduledMessage,
  CenterCommand,
  ToastInfo,
  AppTheme,
  NotificationSound,
  GroupRoom,
  GlobalMessage,
  MessageReply,
  DisappearingTimer,
  AutoLockOption,
  PinnedMessageInfo,
  PollData,
} from './types';
import { playMessageSound } from './utils/sound';
import { formatClockTime } from './utils/dateTime';
import { parseEmojiSticker } from './utils/emojiSticker';
import { parsePollMessage } from './components/PollMessageCard';
import { BootScreen } from './components/BootScreen';
import { Header } from './components/Header';
import { ContactsScreen } from './components/ContactsScreen';
import { ChatScreen } from './components/ChatScreen';
import { GroupChatScreen } from './components/GroupChatScreen';
import { GlobalChatScreen } from './components/GlobalChatScreen';
import {
  initNotifications,
  showWebNotification,
  showIncomingCallNotification,
  clearIncomingCallNotification,
  startTitleBlink,
} from './utils/webNotification';
import {
  getCurrentSession,
  getExistingAccount,
  getRecoveryKey,
  logout,
  LocalVaultSession,
} from './localvault/auth';
import { LocalVaultAccount, dbPut, dbGetAll, dbDelete, dbClear } from './localvault/database';
import { trackVaultChange } from './localvault/backup';
import { LumoLogo } from './components/LumoLogo';
import { GoogleAuthScreen } from './components/Auth/GoogleAuthScreen';
import {
  getSupabaseClient,
  getSupabaseConfigStatus,
  getSavedGoogleProfile,
  GoogleProfileSummary,
  handleOAuthCallbackUrl,
  resolveAndSyncLumoIdentity,
  signInWithGoogle,
  signOutGoogle,
} from './lib/supabase';
import {
  hydrateCloudAccountData,
  backfillLocalStateToCloud,
  syncContactToCloud,
  deleteContactFromCloud,
  syncGroupToCloud,
  deleteGroupFromCloud,
  syncMessageToCloud,
  enqueuePendingDelivery,
  ackPendingDeliveries,
} from './lib/cloudSync';
import {
  initBackgroundPush,
  dispatchPushNotification,
  PushRegistrationState,
} from './lib/pushNotifications';
import { LocalVaultAuthModal } from './components/LocalVault/LocalVaultAuthModal';
import { DeviceTransferModal } from './components/LocalVault/DeviceTransferModal';
import { EncryptedBackupModal } from './components/LocalVault/EncryptedBackupModal';
import { VoiceCallModal } from './components/VoiceCallModal';
import { MaintenanceOverlay } from './components/MaintenanceOverlay';
import { LUMO_CHAT_SERVER_MAINTENANCE } from './config/serverStatus';
import { Toast } from './components/Toast';
import { AddContactModal } from './components/Modals/AddContactModal';
import { ProfileModal } from './components/Modals/ProfileModal';
import { StoryModal } from './components/Modals/StoryModal';
import { ScheduleModal } from './components/Modals/ScheduleModal';
import { ToolsModal } from './components/Modals/ToolsModal';
import { DebugModal } from './components/Modals/DebugModal';
import { QrScannerModal } from './components/Modals/QrScannerModal';
import { BroadcastModal } from './components/Modals/BroadcastModal';
import { NicknameModal } from './components/Modals/NicknameModal';
import { GroupChatModal } from './components/Modals/GroupChatModal';
import { NowPlayingModal } from './components/Modals/NowPlayingModal';
import { AvatarPickerModal } from './components/Modals/AvatarPickerModal';
import { NotificationSoundModal } from './components/Modals/NotificationSoundModal';
import { StatsModal } from './components/Modals/StatsModal';
import { PasscodeModal } from './components/Modals/PasscodeModal';
import { ConfirmModal } from './components/Modals/ConfirmModal';
import { StoryViewModal } from './components/Modals/StoryViewModal';
import { InAppUpdateModal } from './components/Modals/InAppUpdateModal';
import { LyinqboBrowser } from './components/LyinqboBrowser';

const RTC_CONFIG = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };

export default function App() {
  // Supabase Google Auth State
  const supabaseConfigStatus = useMemo(() => getSupabaseConfigStatus(), []);
  const [supabaseSession, setSupabaseSession] = useState<Session | null>(null);
  const [googleProfile, setGoogleProfile] = useState<GoogleProfileSummary | null>(() =>
    getSavedGoogleProfile()
  );
  const [isAuthChecking, setIsAuthChecking] = useState<boolean>(true);
  const [isGoogleAuthBusy, setIsGoogleAuthBusy] = useState<boolean>(false);
  const [authErrorMsg, setAuthErrorMsg] = useState<string>('');
  const [authSessionNotice, setAuthSessionNotice] = useState<string>('');
  const [isLogoutConfirmOpen, setIsLogoutConfirmOpen] = useState<boolean>(false);
  const manualSignOutRef = useRef<boolean>(false);

  // LocalVault Identity & Session State
  const [vaultSession, setVaultSession] = useState<LocalVaultSession | null>(() => getCurrentSession());
  const [existingAccount, setExistingAccount] = useState<LocalVaultAccount | null>(null);
  const [isVaultAuthOpen, setIsVaultAuthOpen] = useState<boolean>(false);
  const [isDeviceTransferOpen, setIsDeviceTransferOpen] = useState<boolean>(false);
  const [isEncryptedBackupOpen, setIsEncryptedBackupOpen] = useState<boolean>(false);
  const [recoveryKeyDisplay, setRecoveryKeyDisplay] = useState<string | null>(null);

  // Device & Profile State
  const [myPin, setMyPin] = useState<string>(() => {
    const session = getCurrentSession();
    if (session) return session.accountId;
    return localStorage.getItem('chatzz_permanent_device_id') || '';
  });

  const [myName, setMyName] = useState<string>(() => {
    return (
      localStorage.getItem('chatzz_user_name') ||
      (myPin ? `User_${myPin.substring(2, 6)}` : 'Pengguna Lyinqi')
    );
  });
  const [myStatus, setMyStatus] = useState<string>(() => {
    return localStorage.getItem('chatzz_user_status') || 'Tersedia di Lyinqi Chat';
  });
  const [myPresence, setMyPresence] = useState<Presence>(() => {
    return (localStorage.getItem('chatzz_user_presence') as Presence) || 'online';
  });
  const [theme, setTheme] = useState<AppTheme>(() => {
    const saved = localStorage.getItem('chatzz_app_theme') as AppTheme;
    const allowed: AppTheme[] = [
      'jelly-blue',
      'jelly-aqua',
      'jelly-mint',
      'jelly-dark',
      'jelly-rose',
      'telegram-blue',
      'whatsapp-emerald',
      'telegram-dark',
      'ios-slate',
      'sakura-blush',
    ];
    if (saved && allowed.includes(saved)) {
      return saved;
    }
    return 'jelly-blue';
  });
  const [shareOnlineStatus, setShareOnlineStatus] = useState<boolean>(() => {
    return localStorage.getItem('chatzz_share_online') !== 'false';
  });
  const [autoLockOption, setAutoLockOption] = useState<AutoLockOption>(() => {
    const raw = localStorage.getItem('lumo_autolock');
    if (raw === 'hide') return 'hide';
    if (raw === '60') return 60;
    if (raw === '300') return 300;
    return 0;
  });
  const [avatarId, setAvatarId] = useState<string>(() => {
    return localStorage.getItem('chatzz_avatar_id') || 'robot';
  });
  const [myAvatarUrl, setMyAvatarUrl] = useState<string>(() => {
    return localStorage.getItem('chatzz_avatar_url') || '';
  });
  const [nowPlaying, setNowPlaying] = useState<string>(() => {
    return localStorage.getItem('chatzz_now_playing') || '';
  });
  const [notifSound, setNotifSound] = useState<NotificationSound>(() => {
    return (localStorage.getItem('chatzz_notif_sound') as NotificationSound) || 'lumo-chime';
  });

  // App Lock State
  const [passcode, setPasscode] = useState<string>(() => {
    return localStorage.getItem('chatzz_passcode') || '';
  });
  const [isAppLocked, setIsAppLocked] = useState<boolean>(() => {
    return !!localStorage.getItem('chatzz_passcode');
  });
  const [isSettingUpPasscode, setIsSettingUpPasscode] = useState<boolean>(false);

  // App System & Overlay States
  const [isBooting, setIsBooting] = useState<boolean>(true);
  const [isMaintenance, setIsMaintenance] = useState<boolean>(() => {
    if (!LUMO_CHAT_SERVER_MAINTENANCE) {
      try {
        localStorage.removeItem('chatzz_server_shutdown');
      } catch {}
      return false;
    }
    return true;
  });
  const [toast, setToast] = useState<ToastInfo | null>(null);
  const [debugLogs, setDebugLogs] = useState<string[]>([]);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const userExitedFullscreenRef = useRef<boolean>(false);
  const [chatSyncTick, setChatSyncTick] = useState<number>(0);
  const bumpChatSync = useCallback(() => setChatSyncTick((t) => t + 1), []);

  // MQTT & Supabase Realtime Connection States
  const [mqttStatus, setMqttStatus] = useState<'connecting' | 'connected' | 'error'>('connecting');
  const [realtimeStatus, setRealtimeStatus] = useState<'connecting' | 'connected' | 'error'>('connecting');
  const [mqttStatusText, setMqttStatusText] = useState<string>('Connecting WSS...');
  const [mqttReconnectNonce, setMqttReconnectNonce] = useState<number>(0);
  const [pushState, setPushState] = useState<PushRegistrationState>('idle');
  const mqttClientRef = useRef<MqttClient | null>(null);
  const supabasePresenceChannelRef = useRef<RealtimeChannel | null>(null);
  const globalBcRef = useRef<BroadcastChannel | null>(null);
  const processedMessageIdsRef = useRef<Set<string>>(new Set());
  const handledOAuthCodeRef = useRef<string>('');

  // Contacts, Groups, Presence & Active Conversation
  const [contacts, setContacts] = useState<Contact[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('chatzz_user_contacts') || '[]');
    } catch {
      return [];
    }
  });

  const [groups, setGroups] = useState<GroupRoom[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('chatzz_groups') || '[]');
    } catch {
      return [];
    }
  });

  const [onlinePeers, setOnlinePeers] = useState<
    Record<
      string,
      {
        name?: string;
        avatarUrl?: string;
        status: Presence;
        lastSeen: number;
        receivedAt?: number;
        lastPresenceTs?: number;
      }
    >
  >({});

  const [globalMessages, setGlobalMessages] = useState<GlobalMessage[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('chatzz_global_messages') || '[]');
      if (Array.isArray(saved) && saved.length > 0) {
        const sanitized = saved
          .filter((item): item is Record<string, any> => Boolean(item && typeof item === 'object'))
          .map((item, idx) => {
            const ts = typeof item.timestamp === 'number' && Number.isFinite(item.timestamp)
              ? item.timestamp
              : Date.now() + idx;
            return {
              ...item,
              id: typeof item.id === 'string' && item.id ? item.id : `pub_${ts}_${idx}`,
              senderPin: typeof item.senderPin === 'string' && item.senderPin ? item.senderPin : 'UNKNOWN',
              senderName: typeof item.senderName === 'string' && item.senderName ? item.senderName : 'Pengguna Lyinqi',
              text: typeof item.text === 'string' ? item.text : '',
              time: typeof item.time === 'string' && item.time ? item.time : formatClockTime(ts),
              timestamp: ts,
            } as GlobalMessage;
          })
          .filter((item) => item.text.length > 0);
        if (sanitized.length > 0) return sanitized;
      }
    } catch {}
    const now = Date.now();
    return [
      {
        id: 'welcome_lumo_pub',
        senderPin: 'LV-LUMO-0001',
        senderName: 'Lyinqi Publik',
        text: 'Selamat datang di Ruang Publik Lyinqi Chat! Semua pengguna bisa menyapa, membalas chat, dan mengirim stiker emoji animasi di sini.',
        time: formatClockTime(now),
        timestamp: now,
      },
    ];
  });

  const [activeContactPin, setActiveContactPin] = useState<string | null>(null);
  const [activeMessages, setActiveMessages] = useState<Message[]>([]);
  const [activeGroup, setActiveGroup] = useState<GroupRoom | null>(null);
  const [activeGroupMessages, setActiveGroupMessages] = useState<Message[]>([]);
  const [isGlobalOpen, setIsGlobalOpen] = useState<boolean>(false);
  const [isBrowserOpen, setIsBrowserOpen] = useState<boolean>(false);
  const [browserInitialUrl, setBrowserInitialUrl] = useState<string | null>(null);
  const [browserOpenNonce, setBrowserOpenNonce] = useState<number>(0);
  const browserBackHandlerRef = useRef<(() => boolean) | null>(null);
  const [isPartnerTyping, setIsPartnerTyping] = useState<boolean>(false);
  const partnerTypingClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [groupTypingMap, setGroupTypingMap] = useState<
    Record<string, Record<string, { name: string; ts: number }>>
  >({});
  const [globalTypingMap, setGlobalTypingMap] = useState<
    Record<string, { name: string; ts: number }>
  >({});

  // Pinned messages & disappearing timers per conversation
  const [pinnedMap, setPinnedMap] = useState<Record<string, PinnedMessageInfo | null>>(() => {
    try {
      return JSON.parse(localStorage.getItem('lumo_pinned_map') || '{}');
    } catch {
      return {};
    }
  });
  const [disappearingMap, setDisappearingMap] = useState<Record<string, DisappearingTimer>>(() => {
    try {
      return JSON.parse(localStorage.getItem('lumo_disappearing_map') || '{}');
    } catch {
      return {};
    }
  });

  // Modals Visibility
  const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState<boolean>(false);
  const [isStoryModalOpen, setIsStoryModalOpen] = useState<boolean>(false);
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState<boolean>(false);
  const [isToolsModalOpen, setIsToolsModalOpen] = useState<boolean>(false);
  const [isDebugModalOpen, setIsDebugModalOpen] = useState<boolean>(false);
  const [isQrScannerOpen, setIsQrScannerOpen] = useState<boolean>(false);
  const [isBroadcastModalOpen, setIsBroadcastModalOpen] = useState<boolean>(false);
  const [isGroupModalOpen, setIsGroupModalOpen] = useState<boolean>(false);
  const [isNowPlayingModalOpen, setIsNowPlayingModalOpen] = useState<boolean>(false);
  const [isAvatarPickerOpen, setIsAvatarPickerOpen] = useState<boolean>(false);
  const [isSoundModalOpen, setIsSoundModalOpen] = useState<boolean>(false);
  const [isStatsModalOpen, setIsStatsModalOpen] = useState<boolean>(false);
  const [contactToDelete, setContactToDelete] = useState<string | null>(null);
  const [isClearCacheConfirmOpen, setIsClearCacheConfirmOpen] = useState<boolean>(false);
  const [viewingStory, setViewingStory] = useState<Story | null>(null);
  const [editingContact, setEditingContact] = useState<{
    pin: string;
    current: string;
    originalName?: string;
  } | null>(null);
  const [copiedRecoveryKey, setCopiedRecoveryKey] = useState<boolean>(false);

  // Stories
  const [stories, setStories] = useState<Story[]>([]);

  // WebRTC Voice Call States
  const [isCallModalOpen, setIsCallModalOpen] = useState<boolean>(false);
  const [isIncomingCall, setIsIncomingCall] = useState<boolean>(false);
  const [callerTitle, setCallerTitle] = useState<string>('');
  const [callerSubtitle, setCallerSubtitle] = useState<string>('');
  const [callSeconds, setCallSeconds] = useState<number>(0);
  const [isMicMuted, setIsMicMuted] = useState<boolean>(false);
  const [isSpeakerOn, setIsSpeakerOn] = useState<boolean>(true);

  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const callTimerRef = useRef<NodeJS.Timeout | null>(null);
  const incomingOfferRef = useRef<RTCSessionDescriptionInit | null>(null);
  const callPartnerPinRef = useRef<string | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);

  const pushLog = useCallback((text: string) => {
    const time = new Date().toLocaleTimeString();
    setDebugLogs((prev) => [...prev.slice(-100), `[${time}] ${text}`]);
  }, []);

  const showToast = useCallback((title: string, body: string) => {
    const id = Math.random().toString();
    setToast({ id, title, body });
    setTimeout(() => {
      setToast((cur) => (cur?.id === id ? null : cur));
    }, 3000);
  }, []);

  // Keep document.body theme class & accurate dynamic viewport variables synced for all browsers & modals
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const classes = Array.from(document.body.classList).filter((c) => c.startsWith('theme-'));
    classes.forEach((c) => document.body.classList.remove(c));
    document.body.classList.add(`theme-${theme}`);
  }, [theme]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const syncViewportMetrics = () => {
      const vv = window.visualViewport;
      const vw = vv ? vv.width : window.innerWidth;
      const vh = vv ? vv.height : window.innerHeight;
      document.documentElement.style.setProperty('--app-width', `${Math.round(vw)}px`);
      document.documentElement.style.setProperty('--app-height', `${Math.round(vh)}px`);
      document.documentElement.dataset.device = vw < 768 ? 'phone' : 'desktop';
    };
    syncViewportMetrics();
    window.addEventListener('resize', syncViewportMetrics, { passive: true });
    window.addEventListener('orientationchange', syncViewportMetrics, { passive: true });
    window.visualViewport?.addEventListener('resize', syncViewportMetrics, { passive: true });
    window.visualViewport?.addEventListener('scroll', syncViewportMetrics, { passive: true });
    return () => {
      window.removeEventListener('resize', syncViewportMetrics);
      window.removeEventListener('orientationchange', syncViewportMetrics);
      window.visualViewport?.removeEventListener('resize', syncViewportMetrics);
      window.visualViewport?.removeEventListener('scroll', syncViewportMetrics);
    };
  }, []);

  const getFullscreenElement = useCallback((): Element | null => {
    if (typeof document === 'undefined') return null;
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      mozFullScreenElement?: Element | null;
      msFullscreenElement?: Element | null;
    };
    return (
      doc.fullscreenElement ||
      doc.webkitFullscreenElement ||
      doc.mozFullScreenElement ||
      doc.msFullscreenElement ||
      null
    );
  }, []);

  const tryRequestFullscreen = useCallback(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    if (userExitedFullscreenRef.current || getFullscreenElement()) return;
    const el = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
      mozRequestFullScreen?: () => Promise<void> | void;
      msRequestFullscreen?: () => Promise<void> | void;
    };
    const lockUprightPhone = () => {
      try {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const ori = (window.screen as any)?.orientation;
        if (ori && typeof ori.lock === 'function' && Math.min(vw, vh) < 640 && vh >= vw) {
          Promise.resolve(ori.lock('portrait-primary')).catch(() => {});
        }
      } catch {}
    };

    try {
      if (typeof el.requestFullscreen === 'function') {
        el.requestFullscreen()
          .then(lockUprightPhone)
          .catch(() => {});
      } else if (typeof el.webkitRequestFullscreen === 'function') {
        Promise.resolve(el.webkitRequestFullscreen()).then(lockUprightPhone).catch(() => {});
      } else if (typeof el.mozRequestFullScreen === 'function') {
        Promise.resolve(el.mozRequestFullScreen()).then(lockUprightPhone).catch(() => {});
      } else if (typeof el.msRequestFullscreen === 'function') {
        Promise.resolve(el.msRequestFullscreen()).then(lockUprightPhone).catch(() => {});
      }
    } catch {}
  }, [getFullscreenElement]);

  // Cross-browser Auto Full Screen on boot completion and first interaction + manual toggle
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const syncFsState = () => {
      const active = !!getFullscreenElement();
      setIsFullscreen(active);
      if (active) {
        window.removeEventListener('pointerdown', tryRequestFullscreen);
        window.removeEventListener('keydown', tryRequestFullscreen);
      } else {
        try {
          (window.screen as any)?.orientation?.unlock?.();
        } catch {}
      }
    };
    document.addEventListener('fullscreenchange', syncFsState);
    document.addEventListener('webkitfullscreenchange', syncFsState);
    document.addEventListener('mozfullscreenchange', syncFsState);
    document.addEventListener('MSFullscreenChange', syncFsState);

    tryRequestFullscreen();
    if (!getFullscreenElement() && !userExitedFullscreenRef.current) {
      window.addEventListener('pointerdown', tryRequestFullscreen, { passive: true });
      window.addEventListener('keydown', tryRequestFullscreen, { passive: true });
    }

    return () => {
      document.removeEventListener('fullscreenchange', syncFsState);
      document.removeEventListener('webkitfullscreenchange', syncFsState);
      document.removeEventListener('mozfullscreenchange', syncFsState);
      document.removeEventListener('MSFullscreenChange', syncFsState);
      window.removeEventListener('pointerdown', tryRequestFullscreen);
      window.removeEventListener('keydown', tryRequestFullscreen);
    };
  }, [getFullscreenElement, tryRequestFullscreen]);

  const handleToggleFullscreen = useCallback(() => {
    if (typeof document === 'undefined') return;
    const doc = document as Document & {
      webkitExitFullscreen?: () => Promise<void> | void;
      mozCancelFullScreen?: () => Promise<void> | void;
      msExitFullscreen?: () => Promise<void> | void;
    };
    if (getFullscreenElement()) {
      userExitedFullscreenRef.current = true;
      try {
        (window.screen as any)?.orientation?.unlock?.();
      } catch {}
      if (typeof doc.exitFullscreen === 'function') {
        doc.exitFullscreen().catch(() => {});
      } else if (typeof doc.webkitExitFullscreen === 'function') {
        Promise.resolve(doc.webkitExitFullscreen()).catch(() => {});
      } else if (typeof doc.mozCancelFullScreen === 'function') {
        Promise.resolve(doc.mozCancelFullScreen()).catch(() => {});
      } else if (typeof doc.msExitFullscreen === 'function') {
        Promise.resolve(doc.msExitFullscreen()).catch(() => {});
      }
    } else {
      userExitedFullscreenRef.current = false;
      tryRequestFullscreen();
    }
  }, [getFullscreenElement, tryRequestFullscreen]);

  const syncFromLocalVaultDB = useCallback(async (overrideSession?: LocalVaultSession | null) => {
    try {
      const acc = await getExistingAccount();
      setExistingAccount(acc);
      const sess = overrideSession !== undefined ? overrideSession : getCurrentSession();
      if (sess) {
        setVaultSession(sess);
        setMyPin(sess.accountId);
        localStorage.setItem('chatzz_permanent_device_id', sess.accountId);
        setMyName((prev) => {
          const savedName = localStorage.getItem('chatzz_user_name');
          const resolved = savedName || sess.username || prev;
          if (!savedName && sess.username) {
            localStorage.setItem('chatzz_user_name', sess.username);
          }
          return resolved;
        });
        setIsVaultAuthOpen(false);
      }

      // Hydrate profile & preferences from restored storage without requiring page reload
      const savedStatus = localStorage.getItem('chatzz_user_status');
      if (savedStatus) setMyStatus(savedStatus);
      const savedAvatar = localStorage.getItem('chatzz_avatar_id');
      if (savedAvatar) setAvatarId(savedAvatar);
      const savedAvatarUrl = localStorage.getItem('chatzz_avatar_url') || '';
      setMyAvatarUrl(savedAvatarUrl);
      const savedSound = localStorage.getItem('chatzz_notif_sound') as NotificationSound | null;
      if (savedSound) setNotifSound(savedSound);
      setShareOnlineStatus(localStorage.getItem('chatzz_share_online') !== 'false');
      const savedTheme = localStorage.getItem('chatzz_app_theme') as AppTheme | null;
      if (savedTheme) setTheme(savedTheme);

      try {
        const storedGroups: GroupRoom[] = JSON.parse(localStorage.getItem('chatzz_groups') || '[]');
        if (Array.isArray(storedGroups)) setGroups(storedGroups);
      } catch {}
      try {
        setPinnedMap(JSON.parse(localStorage.getItem('lumo_pinned_map') || '{}'));
      } catch {}
      try {
        setDisappearingMap(JSON.parse(localStorage.getItem('lumo_disappearing_map') || '{}'));
      } catch {}

      // Sync Contacts from IndexedDB + localStorage
      const vaultContacts = await dbGetAll<Contact>('contacts');
      const localContactsRaw: Contact[] = (() => {
        try {
          return JSON.parse(localStorage.getItem('chatzz_user_contacts') || '[]');
        } catch {
          return [];
        }
      })();
      if (vaultContacts.length > 0 || localContactsRaw.length > 0) {
        const map = new Map<string, Contact>();
        localContactsRaw.forEach((c) => c.pin && map.set(c.pin, c));
        vaultContacts.forEach((vc) => {
          if (vc.pin) map.set(vc.pin, vc);
        });
        const merged = Array.from(map.values());
        setContacts(merged);
        localStorage.setItem('chatzz_user_contacts', JSON.stringify(merged));
      }

      // Sync Stored Messages from IndexedDB to localStorage cache
      const vaultMsgs = await dbGetAll<any>('messages');
      if (vaultMsgs.length > 0) {
        const groupedByConv: Record<string, Message[]> = {};
        vaultMsgs.forEach((vm) => {
          const convId = vm.conversationId as string | undefined;
          const payloadMsg = (vm.payload || {
            sender: vm.senderId,
            senderName: vm.senderName,
            text: vm.text,
            timestamp: vm.timestamp,
            time: new Date(vm.timestamp || Date.now()).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            }),
            status: vm.status || 'S',
          }) as Message;
          if (!convId) return;
          if (!groupedByConv[convId]) groupedByConv[convId] = [];
          groupedByConv[convId].push(payloadMsg);
        });

        Object.entries(groupedByConv).forEach(([convId, incomingList]) => {
          const storageKey = convId.startsWith('group_')
            ? `chatzz_group_msg_${convId.replace('group_', '')}`
            : `chatzz_msg_${convId}`;
          const existingList: Message[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
          const seenTs = new Set(existingList.map((m) => `${m.sender}_${m.timestamp}`));
          const merged = [...existingList];
          incomingList.forEach((m) => {
            const key = `${m.sender}_${m.timestamp}`;
            if (!seenTs.has(key)) {
              merged.push(m);
              seenTs.add(key);
            }
          });
          merged.sort((a, b) => a.timestamp - b.timestamp);
          localStorage.setItem(storageKey, JSON.stringify(merged));
        });
      }
      bumpChatSync();
    } catch (err) {
      console.warn('[LocalVault] Sync error:', err);
    }
  }, [bumpChatSync]);

  // Initialize Supabase Google Auth + Session Persistence + Android OAuth Deep Link + LocalVault Hydration
  useEffect(() => {
    let active = true;
    const client = getSupabaseClient();

    const applyAuthenticatedSession = async (session: Session) => {
      if (!active) return;
      setSupabaseSession(session);
      setAuthErrorMsg('');
      setAuthSessionNotice('');

      const synced = await resolveAndSyncLumoIdentity(session.user);
      if (!active) return;

      setGoogleProfile(synced.profile);
      setVaultSession(synced.vaultSession);
      setMyPin(synced.profile.lumoPin);
      setMyName(localStorage.getItem('chatzz_user_name') || synced.profile.fullName);
      const savedAvatar = localStorage.getItem('chatzz_avatar_url') || synced.profile.avatarUrl || '';
      setMyAvatarUrl(savedAvatar);
      setIsVaultAuthOpen(false);

      await syncFromLocalVaultDB(synced.vaultSession);

      // Register FCM / Web Push device token linked to Google account & Lumo PIN
      initBackgroundPush(session.user.id, synced.profile.lumoPin)
        .then((st) => {
          if (active) setPushState(st);
        })
        .catch(() => {});

      // Hydrate contacts, groups, chat history, and offline pending queue from Supabase Cloud
      hydrateCloudAccountData(session.user.id, synced.profile.lumoPin)
        .then((cloud) => {
          if (!active) return;

          if (cloud.contacts.length > 0) {
            setContacts((prev) => {
              const map = new Map<string, Contact>();
              prev.forEach((c) => map.set(c.pin, c));
              cloud.contacts.forEach((c) => {
                const existing = map.get(c.pin);
                map.set(
                  c.pin,
                  existing
                    ? {
                        ...c,
                        ...existing,
                        customNickname: existing.customNickname || c.customNickname,
                        avatarUrl: existing.avatarUrl || c.avatarUrl,
                        lastActivity: Math.max(existing.lastActivity || 0, c.lastActivity || 0),
                      }
                    : c
                );
              });
              const merged = Array.from(map.values());
              try {
                localStorage.setItem('chatzz_user_contacts', JSON.stringify(merged));
              } catch {}
              return merged;
            });
          }

          if (cloud.groups.length > 0) {
            setGroups((prev) => {
              const map = new Map<string, GroupRoom>();
              prev.forEach((g) => map.set(g.id, g));
              cloud.groups.forEach((g) => {
                if (!map.has(g.id)) map.set(g.id, g);
              });
              const merged = Array.from(map.values());
              try {
                localStorage.setItem('chatzz_groups', JSON.stringify(merged));
              } catch {}
              return merged;
            });
          }

          const convEntries = Object.entries(cloud.messagesByKey);
          if (convEntries.length > 0) {
            convEntries.forEach(([storageKey, cloudMsgs]) => {
              try {
                const localMsgs: Message[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
                const merged: Message[] = [...localMsgs];
                const seen = new Set(
                  localMsgs.map((m) => m.id || `${m.sender}_${m.timestamp}`)
                );
                cloudMsgs.forEach((m) => {
                  const uid = m.id || `${m.sender}_${m.timestamp}`;
                  if (!seen.has(uid)) {
                    merged.push(m);
                    seen.add(uid);
                  }
                });
                merged.sort((a, b) => a.timestamp - b.timestamp);
                localStorage.setItem(storageKey, JSON.stringify(merged));
              } catch {}
            });
            bumpChatSync();
          }

          if (cloud.pendingDeliveries.length > 0) {
            const ackIds: string[] = [];
            cloud.pendingDeliveries.forEach((row) => {
              ackIds.push(row.id);
              if (row.payload?.type === 'GROUP_CHAT' || row.event_type === 'GROUP_CHAT') {
                callbacksRef.current.handleIncomingGroupMessage(
                  `chatzz/group/${row.payload?.groupId || ''}/room`,
                  row.payload
                );
              } else {
                callbacksRef.current.handleIncomingMessage(row.payload);
              }
            });
            void ackPendingDeliveries(ackIds);
          }

          // Backfill local-only items to cloud once merged
          void backfillLocalStateToCloud(
            session.user.id,
            synced.profile.lumoPin,
            stateRef.current.contacts,
            stateRef.current.groups
          );
        })
        .catch(() => {});

      if (synced.syncWarning) {
        pushLog(`Supabase Sync: ${synced.syncWarning}`);
      }
    };

    const initAuthAndVault = async () => {
      try {
        const acc = await getExistingAccount();
        if (active) setExistingAccount(acc);

        if (!client) {
          if (active) {
            setSupabaseSession(null);
            setIsAuthChecking(false);
          }
          return;
        }

        // Handle web PKCE / implicit redirect callback cleanly if URL contains code, access_token, or error
        if (
          typeof window !== 'undefined' &&
          (window.location.search.includes('code=') ||
            window.location.search.includes('error=') ||
            window.location.hash.includes('access_token=') ||
            window.location.hash.includes('error='))
        ) {
          const currentHref = window.location.href;
          if (handledOAuthCodeRef.current !== currentHref) {
            handledOAuthCodeRef.current = currentHref;
            const cbResult = await handleOAuthCallbackUrl(currentHref);
            window.history.replaceState({}, document.title, window.location.pathname);
            if (cbResult.error && active) {
              setAuthErrorMsg(cbResult.error);
            }
          }
        }

        const { data, error } = await client.auth.getSession();
        if (!active) return;

        if (error) {
          setSupabaseSession(null);
          setGoogleProfile(null);
          setAuthSessionNotice('Sesi login Anda telah kedaluwarsa. Silakan masuk kembali dengan Google.');
        } else if (data.session?.user) {
          await applyAuthenticatedSession(data.session);
        } else {
          setSupabaseSession(null);
        }
      } catch (err: any) {
        if (active) {
          setAuthErrorMsg(err?.message || 'Gagal memeriksa sesi login.');
        }
      } finally {
        if (active) {
          setIsAuthChecking(false);
          setIsGoogleAuthBusy(false);
        }
      }
    };

    initAuthAndVault();

    if (!client) {
      return () => {
        active = false;
      };
    }

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange(async (event, session) => {
      if (!active) return;

      if (event === 'SIGNED_OUT') {
        setSupabaseSession(null);
        setGoogleProfile(null);
        setVaultSession(null);
        if (mqttClientRef.current) {
          mqttClientRef.current.end(true);
          mqttClientRef.current = null;
        }
        if (!manualSignOutRef.current) {
          setAuthSessionNotice(
            'Sesi login Anda telah kedaluwarsa atau dicabut. Masuk lagi dengan Google — riwayat chat tetap aman.'
          );
        }
        manualSignOutRef.current = false;
        setIsGoogleAuthBusy(false);
        return;
      }

      if (
        session?.user &&
        (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED')
      ) {
        if (typeof window !== 'undefined' && window.location.search.includes('code=')) {
          window.history.replaceState({}, document.title, window.location.pathname);
        }
        await applyAuthenticatedSession(session);
        setIsGoogleAuthBusy(false);
        setIsAuthChecking(false);
      }
    });

    // Native Android OAuth deep-link callback listener (id.lumo.app://login-callback)
    let urlListenerHandle: { remove: () => Promise<void> } | null = null;
    CapacitorApp.addListener('appUrlOpen', async ({ url }) => {
      if (!active || !url) return;
      setIsGoogleAuthBusy(true);
      const res = await handleOAuthCallbackUrl(url);
      if (!active) return;
      if (res.error) {
        setAuthErrorMsg(res.error);
        setIsGoogleAuthBusy(false);
      } else if (res.session?.user) {
        await applyAuthenticatedSession(res.session);
        setIsGoogleAuthBusy(false);
      } else if (res.handled) {
        setIsGoogleAuthBusy(false);
      }
    })
      .then((handle) => {
        urlListenerHandle = handle;
      })
      .catch(() => {});

    // Verify/refresh Supabase session when app returns to foreground
    let appStateAuthHandle: { remove: () => Promise<void> } | null = null;
    const checkSessionValidity = async () => {
      try {
        const { data, error } = await client.auth.getSession();
        if (!active) return;
        if (error || !data.session) {
          if (localStorage.getItem('lumo_supabase_uuid')) {
            setSupabaseSession(null);
            setGoogleProfile(null);
            setVaultSession(null);
            setAuthSessionNotice('Sesi login Anda telah kedaluwarsa. Silakan masuk kembali dengan Google.');
          }
          return;
        }
        const expiresAtMs = (data.session.expires_at || 0) * 1000;
        if (expiresAtMs && expiresAtMs - Date.now() < 120_000) {
          const { error: refreshErr } = await client.auth.refreshSession();
          if (refreshErr && active) {
            setSupabaseSession(null);
            setGoogleProfile(null);
            setVaultSession(null);
            setAuthSessionNotice('Sesi login kedaluwarsa. Silakan masuk kembali dengan Google.');
          }
        }
      } catch {}
    };

    CapacitorApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) void checkSessionValidity();
    })
      .then((handle) => {
        appStateAuthHandle = handle;
      })
      .catch(() => {});

    return () => {
      active = false;
      subscription.unsubscribe();
      urlListenerHandle?.remove().catch(() => {});
      appStateAuthHandle?.remove().catch(() => {});
    };
  }, [syncFromLocalVaultDB, pushLog]);

  // Check URL query for ?addPin=... or ?openPin=... / ?openGroup=... from Service Worker notification clicks
  useEffect(() => {
    if (typeof window === 'undefined' || !myPin) return;
    try {
      const search = new URLSearchParams(window.location.search);
      const addPin = search.get('addPin');
      const openPin = search.get('openPin');
      const openGroup = search.get('openGroup');

      if (addPin && addPin.toUpperCase() !== myPin) {
        const cleanPin = addPin.toUpperCase().trim();
        handleAddContact(cleanPin);
        window.history.replaceState({}, document.title, window.location.pathname);
      } else if (openGroup) {
        const targetGroup = stateRef.current.groups.find((g) => g.id === openGroup);
        if (targetGroup) {
          setIsGlobalOpen(false);
          navAndBackRef.current.handleSelectGroup(targetGroup);
        }
        window.history.replaceState({}, document.title, window.location.pathname);
      } else if (openPin && openPin.toUpperCase() !== myPin) {
        setIsGlobalOpen(false);
        navAndBackRef.current.handleOpenOrAddPin(openPin.toUpperCase().trim());
        window.history.replaceState({}, document.title, window.location.pathname);
      }
    } catch {}
  }, [myPin]);

  // Auto-Lock Timer Enforcement (Idle 1m / 5m / On Tab Hide)
  useEffect(() => {
    if (!autoLockOption || !vaultSession) return;

    const triggerVaultLock = () => {
      if (passcode) {
        setIsAppLocked(true);
      } else if (existingAccount) {
        logout();
        setVaultSession(null);
        setIsVaultAuthOpen(true);
      }
    };

    if (autoLockOption === 'hide') {
      const onVis = () => {
        if (document.visibilityState === 'hidden') {
          triggerVaultLock();
        }
      };
      document.addEventListener('visibilitychange', onVis);
      return () => document.removeEventListener('visibilitychange', onVis);
    }

    const ms = Number(autoLockOption) * 1000;
    if (!ms || Number.isNaN(ms)) return;

    let timer = setTimeout(triggerVaultLock, ms);
    const resetTimer = () => {
      clearTimeout(timer);
      timer = setTimeout(triggerVaultLock, ms);
    };
    window.addEventListener('pointerdown', resetTimer, { passive: true });
    window.addEventListener('keydown', resetTimer, { passive: true });
    window.addEventListener('touchstart', resetTimer, { passive: true });

    return () => {
      clearTimeout(timer);
      window.removeEventListener('pointerdown', resetTimer);
      window.removeEventListener('keydown', resetTimer);
      window.removeEventListener('touchstart', resetTimer);
    };
  }, [autoLockOption, vaultSession]);

  // Automatic Online & Last Seen Presence Tracking (Immune to brief WebView blur & remote clock skew)
  useEffect(() => {
    if (!vaultSession || !myPin || myPin === 'LV-NEW-USER') return;

    let offlineDebounceTimer: ReturnType<typeof setTimeout> | null = null;
    const cancelPendingOffline = () => {
      if (offlineDebounceTimer) {
        clearTimeout(offlineDebounceTimer);
        offlineDebounceTimer = null;
      }
    };

    const broadcastPresence = (isOnline: boolean) => {
      if (isOnline) cancelPendingOffline();
      const reallyOnline = isOnline && (typeof navigator === 'undefined' || navigator.onLine !== false);
      const status: Presence = !shareOnlineStatus ? 'hidden' : reallyOnline ? 'online' : 'offline';
      setMyPresence(status);

      const now = Date.now();
      const payload = {
        type: 'PRESENCE_UPDATE',
        sender: myPin,
        pin: myPin,
        name: myName,
        avatarUrl: myAvatarUrl || undefined,
        status,
        lastSeen: now,
        timestamp: now,
      };

      if (mqttClientRef.current?.connected) {
        mqttClientRef.current.publish(`chatzz/presence/${myPin}`, JSON.stringify(payload), {
          qos: 1,
          retain: true,
        });
      }
      try {
        globalBcRef.current?.postMessage({ topic: 'presence', data: payload });
      } catch {}
    };

    const scheduleDelayedOffline = () => {
      cancelPendingOffline();
      offlineDebounceTimer = setTimeout(() => {
        if (document.visibilityState === 'hidden') {
          broadcastPresence(false);
        }
      }, 3500);
    };

    const requestPeersPresence = () => {
      const pingPayload = {
        type: 'PRESENCE_PING',
        sender: myPin,
        name: myName,
        avatarUrl: myAvatarUrl || undefined,
        timestamp: Date.now(),
      };
      if (mqttClientRef.current?.connected) {
        mqttClientRef.current.publish('chatzz/public/global_lounge', JSON.stringify(pingPayload), {
          qos: 0,
        });
        stateRef.current.contacts.forEach((c) => {
          mqttClientRef.current?.publish(`chatzz/user/${c.pin}/inbox`, JSON.stringify(pingPayload), {
            qos: 0,
          });
        });
      }
      try {
        globalBcRef.current?.postMessage({ topic: 'presence', data: pingPayload });
      } catch {}
    };

    const handleVisibility = () => {
      const visible = document.visibilityState === 'visible';
      if (visible) {
        if (mqttClientRef.current && !mqttClientRef.current.connected) {
          try {
            mqttClientRef.current.reconnect();
          } catch {}
        }
        broadcastPresence(true);
        requestPeersPresence();
      } else {
        scheduleDelayedOffline();
      }
    };
    const handleOnline = () => {
      if (mqttClientRef.current && !mqttClientRef.current.connected) {
        try {
          mqttClientRef.current.reconnect();
        } catch {}
      }
      broadcastPresence(true);
      requestPeersPresence();
    };
    const handleOffline = () => {
      cancelPendingOffline();
      broadcastPresence(false);
    };
    const handleUnload = () => {
      cancelPendingOffline();
      broadcastPresence(false);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);
    window.addEventListener('focus', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('beforeunload', handleUnload);

    let appStateHandle: { remove: () => Promise<void> } | null = null;
    let effectDisposed = false;
    try {
      CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) {
          if (mqttClientRef.current && !mqttClientRef.current.connected) {
            try {
              mqttClientRef.current.reconnect();
            } catch {}
          }
          broadcastPresence(true);
          requestPeersPresence();
          if (stateRef.current.activeContactPin) {
            callbacksRef.current.markConversationAsRead(stateRef.current.activeContactPin);
          }
          if (stateRef.current.activeGroup) {
            callbacksRef.current.sendGroupReadACK(stateRef.current.activeGroup.id);
          }
        } else {
          scheduleDelayedOffline();
        }
      }).then((h) => {
        if (effectDisposed) {
          h.remove().catch(() => {});
        } else {
          appStateHandle = h;
        }
      });
    } catch {}

    broadcastPresence(document.visibilityState !== 'hidden');
    if (document.visibilityState !== 'hidden') {
      requestPeersPresence();
    }

    let beatCount = 0;
    const heartbeatTimer = setInterval(() => {
      if (document.visibilityState !== 'hidden' && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        broadcastPresence(true);
        beatCount += 1;
        if (beatCount % 2 === 0) {
          requestPeersPresence();
        }
      }
    }, 20000);

    return () => {
      effectDisposed = true;
      cancelPendingOffline();
      clearInterval(heartbeatTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('focus', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('pagehide', handleUnload);
      window.removeEventListener('beforeunload', handleUnload);
      appStateHandle?.remove().catch(() => {});
    };
  }, [myPin, myName, myAvatarUrl, shareOnlineStatus, mqttStatus, vaultSession?.accountId]);

  // Explicit presence topic subscriptions & live ping per contact/group member
  useEffect(() => {
    if (!mqttClientRef.current?.connected || !myPin) return;
    const pins = new Set<string>();
    contacts.forEach((c) => pins.add(c.pin));
    groups.forEach((g) => g.members.forEach((m) => pins.add(m)));
    pins.delete(myPin);
    const pingPayload = JSON.stringify({
      type: 'PRESENCE_PING',
      sender: myPin,
      name: stateRef.current.myName,
      avatarUrl: stateRef.current.myAvatarUrl || undefined,
      timestamp: Date.now(),
    });
    pins.forEach((pin) => {
      mqttClientRef.current?.subscribe(`chatzz/presence/${pin}`, { qos: 1 });
      mqttClientRef.current?.publish(`chatzz/user/${pin}/inbox`, pingPayload, { qos: 0 });
    });
  }, [contacts.length, groups.length, mqttStatus, myPin]);

  // Sweep stale online peers (>90s by local receipt time) & expired group typing indicators (>7s)
  useEffect(() => {
    const sweepTimer = setInterval(() => {
      const now = Date.now();
      setOnlinePeers((prev) => {
        let changed = false;
        const next = { ...prev };
        Object.entries(next).forEach(([pin, info]) => {
          const lastHeardLocal = info.receivedAt ?? info.lastSeen;
          if (info.status === 'online' && now - lastHeardLocal > 90000) {
            next[pin] = { ...info, status: 'offline' };
            changed = true;
          }
        });
        return changed ? next : prev;
      });

      setGroupTypingMap((prev) => {
        let changed = false;
        const next: Record<string, Record<string, { name: string; ts: number }>> = {};
        Object.entries(prev).forEach(([grpId, members]) => {
          const kept: Record<string, { name: string; ts: number }> = {};
          Object.entries(members).forEach(([pin, info]) => {
            if (now - info.ts <= 7000) {
              kept[pin] = info;
            } else {
              changed = true;
            }
          });
          if (Object.keys(kept).length > 0) {
            next[grpId] = kept;
          } else if (Object.keys(members).length > 0) {
            changed = true;
          }
        });
        return changed ? next : prev;
      });

      setGlobalTypingMap((prev) => {
        let changed = false;
        const next: Record<string, { name: string; ts: number }> = {};
        Object.entries(prev).forEach(([pin, info]) => {
          if (now - info.ts <= 7000) {
            next[pin] = info;
          } else {
            changed = true;
          }
        });
        return changed ? next : prev;
      });
    }, 5000);
    return () => clearInterval(sweepTimer);
  }, []);

  // Periodic Disappearing Messages Reaper (every 5s)
  useEffect(() => {
    if (!myPin) return;
    const reaper = setInterval(() => {
      const now = Date.now();
      let changedAny = false;
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key || !key.startsWith('chatzz_msg_')) continue;
        try {
          const msgs: Message[] = JSON.parse(localStorage.getItem(key) || '[]');
          const filtered = msgs.filter((m) => !m.expiresAt || m.expiresAt > now);
          if (filtered.length !== msgs.length) {
            localStorage.setItem(key, JSON.stringify(filtered));
            changedAny = true;
          }
        } catch {}
      }
      if (changedAny) {
        if (stateRef.current.activeContactPin) {
          const activeKey = `chatzz_msg_${[myPin, stateRef.current.activeContactPin].sort().join('_')}`;
          try {
            setActiveMessages(JSON.parse(localStorage.getItem(activeKey) || '[]'));
          } catch {}
        }
        bumpChatSync();
      }
    }, 5000);
    return () => clearInterval(reaper);
  }, [myPin, bumpChatSync]);

  // Theme Setter
  const handleSelectTheme = (newTheme: AppTheme) => {
    setTheme(newTheme);
    localStorage.setItem('chatzz_app_theme', newTheme);
    showToast('Tema Diperbarui', `Tema diubah.`);
  };

  // Avatar & Profile Photo Setters
  const publishUpdatedProfilePresence = useCallback(
    (nextName: string, nextAvatarUrl: string) => {
      if (!myPin || !mqttClientRef.current?.connected) return;
      const now = Date.now();
      const status: Presence = !shareOnlineStatus
        ? 'hidden'
        : document.visibilityState === 'visible'
        ? 'online'
        : 'offline';
      const payload = {
        type: 'PRESENCE_UPDATE',
        sender: myPin,
        pin: myPin,
        name: nextName,
        avatarUrl: nextAvatarUrl || '',
        status,
        lastSeen: now,
        timestamp: now,
      };
      mqttClientRef.current.publish(`chatzz/presence/${myPin}`, JSON.stringify(payload), {
        qos: 1,
        retain: true,
      });
      try {
        globalBcRef.current?.postMessage({ topic: 'presence', data: payload });
      } catch {}
    },
    [myPin, shareOnlineStatus]
  );

  const handleSelectAvatar = (avId: string) => {
    setAvatarId(avId);
    localStorage.setItem('chatzz_avatar_id', avId);
    showToast('Avatar Diperbarui', 'Ikon avatar berhasil dipasang.');
  };

  const handleSaveProfilePhoto = (photoDataUrl: string) => {
    setMyAvatarUrl(photoDataUrl);
    if (photoDataUrl) {
      localStorage.setItem('chatzz_avatar_url', photoDataUrl);
      showToast('Foto Profil Disimpan', 'Foto profil baru Anda kini tampil di kontak.');
    } else {
      localStorage.removeItem('chatzz_avatar_url');
      showToast('Foto Profil Dihapus', 'Kembali menggunakan avatar bawaan.');
    }
    publishUpdatedProfilePresence(myName, photoDataUrl);
  };

  // Sound Setter
  const handleSelectSound = (sound: NotificationSound) => {
    setNotifSound(sound);
    localStorage.setItem('chatzz_notif_sound', sound);
    showToast('Nada Dering Diperbarui', 'Suara notifikasi berhasil disimpan.');
  };

  // Now Playing Setter
  const handleSaveNowPlaying = (songTitle: string) => {
    setNowPlaying(songTitle);
    localStorage.setItem('chatzz_now_playing', songTitle);
    showToast(songTitle ? 'Status Musik Dipasang' : 'Status Musik Dihapus', songTitle || '');

    // Broadcast song status to contacts
    if (mqttClientRef.current?.connected) {
      contacts.forEach((c) => {
        mqttClientRef.current?.publish(
          `chatzz/user/${c.pin}/inbox`,
          JSON.stringify({
            type: 'NOW_PLAYING',
            sender: myPin,
            nowPlaying: songTitle,
          }),
          { qos: 0 }
        );
      });
    }
  };

  // Load Stories
  const loadStories = useCallback(() => {
    try {
      const myStories: Story[] = JSON.parse(localStorage.getItem('chatzz_my_stories') || '[]');
      const receivedStories: Story[] = JSON.parse(
        localStorage.getItem('chatzz_received_stories') || '[]'
      );
      const now = Date.now();
      const valid = [...myStories, ...receivedStories].filter((s) => {
        if (s.expiresAt <= now) return false;
        if (s.sender !== myPin && s.excludedPins && s.excludedPins.includes(myPin)) return false;
        return true;
      });
      setStories(valid);
    } catch {
      setStories([]);
    }
  }, [myPin]);

  useEffect(() => {
    loadStories();
  }, [loadStories]);

  // Load Messages for Active Conversation
  const loadActiveMessages = useCallback(() => {
    if (!activeContactPin) {
      setActiveMessages([]);
      return;
    }
    const storageKey = `chatzz_msg_${[myPin, activeContactPin].sort().join('_')}`;
    try {
      const msgs: Message[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
      setActiveMessages(msgs);
    } catch {
      setActiveMessages([]);
    }
  }, [activeContactPin, myPin]);

  useEffect(() => {
    loadActiveMessages();
  }, [loadActiveMessages]);

  // Load Messages for Active Group
  const loadActiveGroupMessages = useCallback(() => {
    if (!activeGroup) {
      setActiveGroupMessages([]);
      return;
    }
    const storageKey = `chatzz_group_msg_${activeGroup.id}`;
    try {
      const msgs: Message[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
      setActiveGroupMessages(msgs);
    } catch {
      setActiveGroupMessages([]);
    }
  }, [activeGroup]);

  useEffect(() => {
    loadActiveGroupMessages();
  }, [loadActiveGroupMessages]);

  // Auto-Reply Function
  const triggerAutoReply = useCallback(
    (targetPin: string) => {
      const autoText = `[Auto-Reply]: Halo, saya sedang ${myPresence.toUpperCase()} saat ini. Pesan akan dibaca segera.`;
      const now = Date.now();
      const timeStr = new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const payload = {
        type: 'CHAT',
        sender: myPin,
        senderName: myName,
        text: autoText,
        time: timeStr,
        timestamp: now,
      };
      if (mqttClientRef.current?.connected) {
        mqttClientRef.current.publish(`chatzz/user/${targetPin}/inbox`, JSON.stringify(payload), {
          qos: 1,
        });
      }
    },
    [myPin, myName, myPresence]
  );

  // Send ACK_READ for 1-on-1 messages (MQTT inbox + retained mailbox + BroadcastChannel)
  const sendReadACK = useCallback(
    (targetPin: string) => {
      const currentPin = stateRef.current.myPin || myPin;
      const payload = { type: 'ACK_READ', sender: currentPin, timestamp: Date.now() };
      if (mqttClientRef.current?.connected) {
        mqttClientRef.current.publish(`chatzz/user/${targetPin}/inbox`, JSON.stringify(payload), {
          qos: 1,
        });
        mqttClientRef.current.publish(
          `chatzz/mailbox/${targetPin}/ack_${currentPin}`,
          JSON.stringify(payload),
          { qos: 1, retain: true }
        );
      }
      try {
        globalBcRef.current?.postMessage({ topic: 'inbox', targetPin, data: payload });
      } catch {}
    },
    [myPin]
  );

  // Send GROUP_ACK_READ for group messages
  const sendGroupReadACK = useCallback(
    (groupId: string) => {
      const currentPin = stateRef.current.myPin || myPin;
      const payload = {
        type: 'GROUP_ACK_READ',
        groupId,
        sender: currentPin,
        timestamp: Date.now(),
      };
      if (mqttClientRef.current?.connected) {
        mqttClientRef.current.publish(`chatzz/group/${groupId}/room`, JSON.stringify(payload), {
          qos: 0,
        });
      }
      try {
        globalBcRef.current?.postMessage({ topic: 'group', groupId, data: payload });
      } catch {}
    },
    [myPin]
  );

  // Mark incoming messages in a 1-on-1 conversation as read ('R') and notify sender
  const markConversationAsRead = useCallback(
    (partnerPin: string) => {
      const currentPin = stateRef.current.myPin || myPin;
      const storageKey = `chatzz_msg_${[currentPin, partnerPin].sort().join('_')}`;
      try {
        const msgs: Message[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
        let changed = false;
        const updated = msgs.map((m) => {
          if (m.sender === partnerPin && m.status !== 'R') {
            changed = true;
            return { ...m, status: 'R' as const };
          }
          return m;
        });
        if (changed) {
          localStorage.setItem(storageKey, JSON.stringify(updated));
          if (stateRef.current.activeContactPin === partnerPin) {
            setActiveMessages(updated);
          }
          bumpChatSync();
        }
      } catch {}
      setContacts((prev) => {
        const hasUnread = prev.some((c) => c.pin === partnerPin && (c.unreadCount || 0) > 0);
        if (!hasUnread) return prev;
        const next = prev.map((c) => (c.pin === partnerPin ? { ...c, unreadCount: 0 } : c));
        try {
          localStorage.setItem('chatzz_user_contacts', JSON.stringify(next));
        } catch {}
        return next;
      });
      sendReadACK(partnerPin);
    },
    [myPin, sendReadACK, bumpChatSync]
  );

  // Call Session Cleanup
  const closeCallSession = useCallback(() => {
    clearIncomingCallNotification(callPartnerPinRef.current || undefined);
    if (callTimerRef.current) {
      clearInterval(callTimerRef.current);
      callTimerRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (peerConnectionRef.current) {
      peerConnectionRef.current.close();
      peerConnectionRef.current = null;
    }
    incomingOfferRef.current = null;
    callPartnerPinRef.current = null;
    setIsCallModalOpen(false);
    setIsIncomingCall(false);
    setCallSeconds(0);
  }, []);

  const startCallTimer = useCallback(() => {
    setCallSeconds(0);
    if (callTimerRef.current) clearInterval(callTimerRef.current);
    callTimerRef.current = setInterval(() => {
      setCallSeconds((prev) => prev + 1);
    }, 1000);
  }, []);

  const createPeerConnection = useCallback(
    (targetPin: string) => {
      const pc = new RTCPeerConnection(RTC_CONFIG);
      peerConnectionRef.current = pc;

      pc.onicecandidate = (event) => {
        if (!event.candidate) return;
        const icePayload = {
          type: 'WEBRTC_ICE',
          sender: myPin,
          candidate: event.candidate,
        };
        if (mqttClientRef.current?.connected) {
          mqttClientRef.current.publish(
            `chatzz/user/${targetPin}/inbox`,
            JSON.stringify(icePayload),
            { qos: 1 }
          );
        }
        const sb = getSupabaseClient();
        if (sb) {
          void sb.channel(`lumo:inbox:${targetPin}`).send({
            type: 'broadcast',
            event: 'lumo_signal',
            payload: icePayload,
          });
        }
      };

      pc.ontrack = (event) => {
        if (remoteAudioRef.current) {
          remoteAudioRef.current.srcObject = event.streams[0];
          remoteAudioRef.current.play().catch(() => {});
        }
      };

      return pc;
    },
    [myPin]
  );

  // Handle Center Commands
  const handleCenterCommand = useCallback(
    (cmd: CenterCommand) => {
      pushLog(`CENTER CMD: ${cmd.action}`);
      if (cmd.action === 'SHUTDOWN' || cmd.action === 'MAINTENANCE') {
        localStorage.setItem('chatzz_server_shutdown', 'true');
        setIsMaintenance(true);
      } else if (cmd.action === 'RESTORE' || cmd.action === 'START') {
        localStorage.removeItem('chatzz_server_shutdown');
        setIsMaintenance(false);
      } else if (cmd.action === 'ANNOUNCEMENT') {
        showToast('Pengumuman Pusat', cmd.text || 'Pesan dari Administrator');
      }
    },
    [pushLog, showToast]
  );

  // Incoming Message Handler (reads stateRef directly so live callbacks never have stale state)
  const handleIncomingMessage = useCallback(
    (data: any) => {
      if (!data || !data.type) return;
      const currentPin = stateRef.current.myPin;
      const currentContacts = stateRef.current.contacts;
      const currentActiveContactPin = stateRef.current.activeContactPin;
      const currentPresence = stateRef.current.myPresence;
      const currentNotifSound = stateRef.current.notifSound;

      if (data.sender && data.sender === currentPin) return;

      const ephemeralTypes = new Set([
        'TYPING',
        'PRESENCE_UPDATE',
        'PRESENCE_PING',
        'ACK_READ',
        'ONLINE_SYNC',
      ]);

      // Deduplicate durable messages across pipes without suppressing ephemeral/control signals
      if (!ephemeralTypes.has(data.type) && data.sender && (data.id || data.timestamp)) {
        const msgIdKey = data.id || `${data.timestamp}_${data.text || ''}`;
        const dedupeKey = `${data.sender}_${msgIdKey}_${data.type}`;
        if (processedMessageIdsRef.current.has(dedupeKey)) {
          return;
        }
        processedMessageIdsRef.current.add(dedupeKey);
        if (processedMessageIdsRef.current.size > 2500) {
          const keys = Array.from(processedMessageIdsRef.current);
          keys.slice(0, 500).forEach((k) => processedMessageIdsRef.current.delete(k));
        }
      }

      const now = Date.now();
      pushLog(`INBOX [${data.type}] from ${data.sender || 'system'}`);

      const senderContact = currentContacts.find((c) => c.pin === data.sender);
      if (senderContact && senderContact.isBlocked) return;

      if (data.type === 'PRESENCE_PING' && data.sender) {
        const incomingTs = Number(data.timestamp) || now;
        setOnlinePeers((prev) => ({
          ...prev,
          [data.sender]: {
            name: data.name || prev[data.sender]?.name,
            avatarUrl:
              typeof data.avatarUrl === 'string' ? data.avatarUrl : prev[data.sender]?.avatarUrl,
            status: 'online',
            lastSeen: now,
            receivedAt: now,
            lastPresenceTs: Math.max(incomingTs, prev[data.sender]?.lastPresenceTs || 0),
          },
        }));
        const myStatusNow: Presence = !stateRef.current.shareOnlineStatus
          ? 'hidden'
          : typeof navigator === 'undefined' || navigator.onLine !== false
          ? 'online'
          : 'offline';
        const replyPayload = {
          type: 'PRESENCE_UPDATE',
          sender: currentPin,
          pin: currentPin,
          name: stateRef.current.myName,
          avatarUrl: stateRef.current.myAvatarUrl || undefined,
          status: myStatusNow,
          lastSeen: now,
          timestamp: now,
        };
        if (mqttClientRef.current?.connected) {
          mqttClientRef.current.publish(`chatzz/presence/${currentPin}`, JSON.stringify(replyPayload), {
            qos: 1,
            retain: true,
          });
          mqttClientRef.current.publish(
            `chatzz/user/${data.sender}/inbox`,
            JSON.stringify(replyPayload),
            { qos: 0 }
          );
        }
        try {
          globalBcRef.current?.postMessage({ topic: 'presence', data: replyPayload });
        } catch {}
        return;
      }

      if (data.type === 'WEBRTC_OFFER') {
        const callerName = data.senderName || `User_${data.sender.substring(2, 6)}`;
        callPartnerPinRef.current = data.sender;
        incomingOfferRef.current = data.offer;
        setCallerTitle(callerName);
        setCallerSubtitle(`Panggilan Masuk (ID: ${data.sender})`);
        setIsIncomingCall(true);
        setIsCallModalOpen(true);
        playMessageSound(currentNotifSound);
        showIncomingCallNotification(callerName, data.sender);
        if (typeof document !== 'undefined' && document.hidden) {
          startTitleBlink(`Panggilan Masuk · ${callerName}`);
        }
        return;
      }

      if (data.type === 'WEBRTC_ANSWER') {
        if (peerConnectionRef.current && data.answer) {
          peerConnectionRef.current.setRemoteDescription(new RTCSessionDescription(data.answer));
        }
        return;
      }

      if (data.type === 'WEBRTC_ICE') {
        if (peerConnectionRef.current && data.candidate) {
          peerConnectionRef.current.addIceCandidate(new RTCIceCandidate(data.candidate));
        }
        return;
      }

      if (data.type === 'CALL_END') {
        closeCallSession();
        showToast('Panggilan Berakhir', 'Telepon ditutup.');
        return;
      }

      if (data.type === 'TYPING') {
        if (data.sender) {
          setOnlinePeers((prev) => ({
            ...prev,
            [data.sender]: {
              ...prev[data.sender],
              status: 'online',
              lastSeen: now,
              receivedAt: now,
            },
          }));
        }
        if (currentActiveContactPin === data.sender) {
          const nextTyping = !!data.isTyping;
          setIsPartnerTyping(nextTyping);
          if (partnerTypingClearTimerRef.current) {
            clearTimeout(partnerTypingClearTimerRef.current);
            partnerTypingClearTimerRef.current = null;
          }
          if (nextTyping) {
            partnerTypingClearTimerRef.current = setTimeout(() => {
              setIsPartnerTyping(false);
            }, 7000);
          }
        }
        return;
      }

      if (data.type === 'NOW_PLAYING') {
        setContacts((prev) =>
          prev.map((c) => (c.pin === data.sender ? { ...c, nowPlaying: data.nowPlaying } : c))
        );
        return;
      }

      if (data.type === 'DELETE_MSG') {
        const partnerPin = data.sender;
        const storageKey = `chatzz_msg_${[currentPin, partnerPin].sort().join('_')}`;
        let msgs: Message[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
        msgs = msgs.map((m) =>
          m.timestamp === data.messageTimestamp ? { ...m, deletedForEveryone: true } : m
        );
        localStorage.setItem(storageKey, JSON.stringify(msgs));
        if (currentActiveContactPin === partnerPin) {
          setActiveMessages(msgs);
        }
        bumpChatSync();
        return;
      }

      if (data.type === 'REACTION') {
        const partnerPin = data.sender;
        const storageKey = `chatzz_msg_${[currentPin, partnerPin].sort().join('_')}`;
        let msgs: Message[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
        let updated = false;

        msgs = msgs.map((m) => {
          if (m.timestamp === data.messageTimestamp) {
            updated = true;
            const currentReactions: Record<string, string[]> = m.reactions ? { ...m.reactions } : {};
            const userList = currentReactions[data.emoji] ? [...currentReactions[data.emoji]] : [];
            if (userList.includes(partnerPin)) {
              currentReactions[data.emoji] = userList.filter((p) => p !== partnerPin);
            } else {
              currentReactions[data.emoji] = [...userList, partnerPin];
            }
            return { ...m, reactions: currentReactions };
          }
          return m;
        });

        if (updated) {
          localStorage.setItem(storageKey, JSON.stringify(msgs));
          if (currentActiveContactPin === partnerPin) {
            setActiveMessages([...msgs]);
          }
          bumpChatSync();
        }
        return;
      }

      if (data.type === 'PRESENCE_UPDATE') {
        const senderPin = data.sender || data.pin;
        if (senderPin && senderPin !== currentPin) {
          const nextStatus: Presence = (data.status as Presence) || 'offline';
          const isOnline = nextStatus === 'online';
          const incomingTs = Number(data.timestamp || data.lastSeen) || 0;
          const lastSeenVal = data.lastSeen || now;
          const nextAvatar =
            typeof data.avatarUrl === 'string' ? data.avatarUrl : undefined;
          let ignoredStale = false;
          setOnlinePeers((prev) => {
            const prevEntry = prev[senderPin];
            if (prevEntry?.lastPresenceTs && incomingTs && incomingTs < prevEntry.lastPresenceTs - 5000) {
              ignoredStale = true;
              return prev;
            }
            return {
              ...prev,
              [senderPin]: {
                name: data.name || prevEntry?.name,
                avatarUrl: nextAvatar !== undefined ? nextAvatar : prevEntry?.avatarUrl,
                status: nextStatus,
                lastSeen: lastSeenVal,
                receivedAt: now,
                lastPresenceTs: Math.max(incomingTs, prevEntry?.lastPresenceTs || 0),
              },
            };
          });
          if (ignoredStale) return;
          setContacts((prev) => {
            let changed = false;
            const nextContacts = prev.map((c) => {
              if (c.pin !== senderPin) return c;
              const resolvedAvatar = nextAvatar !== undefined ? nextAvatar : c.avatarUrl;
              const resolvedName = data.name || c.name;
              if (
                c.isOnline !== isOnline ||
                c.lastSeen !== lastSeenVal ||
                c.avatarUrl !== resolvedAvatar ||
                c.name !== resolvedName
              ) {
                changed = true;
              }
              return {
                ...c,
                name: resolvedName,
                avatarUrl: resolvedAvatar,
                isOnline,
                lastSeen: lastSeenVal,
              };
            });
            if (changed && nextAvatar !== undefined) {
              try {
                localStorage.setItem('chatzz_user_contacts', JSON.stringify(nextContacts));
              } catch {}
            }
            return nextContacts;
          });
        }
        return;
      }

      if (data.type === 'EDIT_MSG') {
        const partnerPin = data.sender;
        const storageKey = `chatzz_msg_${[currentPin, partnerPin].sort().join('_')}`;
        let msgs: Message[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
        msgs = msgs.map((m) =>
          m.timestamp === data.messageTimestamp
            ? { ...m, text: data.newText, isEdited: true, editedAt: Date.now() }
            : m
        );
        localStorage.setItem(storageKey, JSON.stringify(msgs));
        if (currentActiveContactPin === partnerPin) {
          setActiveMessages(msgs);
        }
        bumpChatSync();
        return;
      }

      if (data.type === 'STORY_SHARE') {
        try {
          const recStories: Story[] = JSON.parse(
            localStorage.getItem('chatzz_received_stories') || '[]'
          );
          if (!recStories.some((s) => s.timestamp === data.timestamp)) {
            recStories.push(data);
            localStorage.setItem('chatzz_received_stories', JSON.stringify(recStories));
            loadStories();
          }
        } catch {}
        return;
      }

      if (data.type === 'ACK_READ') {
        if (data.sender) {
          setOnlinePeers((prev) => ({
            ...prev,
            [data.sender]: {
              ...prev[data.sender],
              status: 'online',
              lastSeen: now,
              receivedAt: now,
            },
          }));
        }
        const storageKey = `chatzz_msg_${[currentPin, data.sender].sort().join('_')}`;
        let msgs: Message[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
        let updated = false;
        msgs.forEach((m) => {
          if (m.sender === currentPin && m.status === 'S') {
            m.status = 'R';
            updated = true;
          }
        });
        if (updated) {
          localStorage.setItem(storageKey, JSON.stringify(msgs));
          if (currentActiveContactPin === data.sender) {
            setActiveMessages([...msgs]);
          }
          bumpChatSync();
        }
        return;
      }

      if (data.type === 'CHAT') {
        const partnerPin = data.sender;
        let updatedContacts = [...currentContacts];
        let contactObj = updatedContacts.find((c) => c.pin === partnerPin);

        if (!contactObj) {
          contactObj = {
            pin: partnerPin,
            name: data.senderName || `User_${partnerPin.substring(2, 6)}`,
            lastActivity: now,
            isBlocked: false,
            isOnline: true,
            lastSeen: now,
          };
          updatedContacts.push(contactObj);
        } else {
          contactObj = {
            ...contactObj,
            lastActivity: now,
            isOnline: true,
            lastSeen: now,
            name: data.senderName || contactObj.name,
          };
          updatedContacts = updatedContacts.map((c) => (c.pin === partnerPin ? contactObj! : c));
        }

        setOnlinePeers((prev) => ({
          ...prev,
          [partnerPin]: {
            ...prev[partnerPin],
            name: contactObj!.name,
            status: 'online',
            lastSeen: now,
            receivedAt: now,
          },
        }));
        setContacts(updatedContacts);
        localStorage.setItem('chatzz_user_contacts', JSON.stringify(updatedContacts));
        dbPut('contacts', contactObj).catch(() => {});

        const storageKey = `chatzz_msg_${[currentPin, partnerPin].sort().join('_')}`;
        let msgs: Message[] = JSON.parse(localStorage.getItem(storageKey) || '[]');

        const isDup = msgs.some((m) =>
          data.id && m.id ? m.id === data.id : m.timestamp === data.timestamp && m.sender === partnerPin
        );
        if (!isDup) {
          const isChatActiveVisible =
            currentActiveContactPin === partnerPin && document.visibilityState === 'visible';
          const initialReadStatus: 'R' | 'S' = isChatActiveVisible ? 'R' : 'S';

          const newMsg: Message = {
            id: data.id || `msg_${data.timestamp || now}_${partnerPin}`,
            sender: partnerPin,
            text: data.text || '',
            caption: data.caption,
            replyTo: data.replyTo,
            time: data.time || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            timestamp: data.timestamp || now,
            expiresAt: data.expiresAt,
            isBroadcast: !!data.isBroadcast,
            status: initialReadStatus,
          };
          msgs.push(newMsg);
          localStorage.setItem(storageKey, JSON.stringify(msgs));

          dbPut('messages', {
            id: newMsg.id || `msg_${newMsg.timestamp}_${partnerPin}`,
            conversationId: [currentPin, partnerPin].sort().join('_'),
            senderId: partnerPin,
            senderName: contactObj.name,
            text: newMsg.text,
            timestamp: newMsg.timestamp,
            status: initialReadStatus,
            payload: newMsg,
          }).catch(() => {});
          trackVaultChange('messages', 'create', newMsg.id || `msg_${newMsg.timestamp}_${partnerPin}`);
          if (supabaseUserId) {
            void syncMessageToCloud(supabaseUserId, storageKey, newMsg, {
              senderPin: partnerPin,
              recipientPin: currentPin,
            });
            void syncContactToCloud(supabaseUserId, currentPin, contactObj);
          }

          if (currentActiveContactPin === partnerPin) {
            setIsPartnerTyping(false);
            setActiveMessages((prev) =>
              prev.some((m) =>
                m.id && newMsg.id
                  ? m.id === newMsg.id
                  : m.timestamp === newMsg.timestamp && m.sender === newMsg.sender
              )
                ? prev
                : [...prev, newMsg]
            );
            if (isChatActiveVisible) {
              sendReadACK(partnerPin);
            }
          }

          bumpChatSync();
          if (!contactObj.isMuted) {
            playMessageSound(currentNotifSound);
            showToast(contactObj.customNickname || contactObj.name, data.text);

            if (document.hidden || !isChatActiveVisible) {
              showWebNotification(
                contactObj.customNickname || contactObj.name,
                data.text,
                '/logo.png',
                { pin: partnerPin }
              );
              if (document.hidden) {
                startTitleBlink(contactObj.customNickname || contactObj.name);
              }
            }
          }

          // Anti-loop auto reply
          const isAutoReplyText = data.text?.startsWith('[Auto-Reply]');
          if (
            currentPresence !== 'online' &&
            currentActiveContactPin !== partnerPin &&
            !isAutoReplyText &&
            !data.isBroadcast
          ) {
            triggerAutoReply(partnerPin);
          }
        }
      }
    },
    [
      pushLog,
      closeCallSession,
      showToast,
      loadStories,
      sendReadACK,
      triggerAutoReply,
      bumpChatSync,
    ]
  );

  // Incoming Group Handler (reads stateRef directly so live group messages & checkmarks never fail)
  const handleIncomingGroupMessage = useCallback(
    (topic: string, data: any) => {
      if (!data || !data.type) return;
      const groupId = data.groupId || topic.split('/')[2];
      if (!groupId) return;

      const currentPin = stateRef.current.myPin;
      const currentActiveGroup = stateRef.current.activeGroup;
      const currentNotifSound = stateRef.current.notifSound;

      if (data.type === 'GROUP_INVITE' && data.group) {
        const members = Array.isArray(data.group.members) ? data.group.members : [];
        if (!members.includes(currentPin)) return;
        setGroups((prev) => {
          if (prev.some((g) => g.id === data.group.id)) return prev;
          const updated = [...prev, data.group];
          localStorage.setItem('chatzz_groups', JSON.stringify(updated));
          return updated;
        });
        if (mqttClientRef.current?.connected) {
          mqttClientRef.current.subscribe(`chatzz/group/${data.group.id}/room`, { qos: 1 });
        }
        showToast('Grup Baru Ditambahkan', `Kamu bergabung ke grup ${data.group.name}.`);
        return;
      }

      // Enforce membership isolation: ignore group events for rooms the user does not belong to
      const isMemberGroup = stateRef.current.groups.some((g) => g.id === groupId);
      if (!isMemberGroup) return;

      const ephemeralGroupTypes = new Set(['GROUP_TYPING', 'GROUP_ACK_READ']);

      if (!ephemeralGroupTypes.has(data.type) && data.sender && (data.id || data.timestamp)) {
        const msgIdKey = data.id || `${data.timestamp}_${data.text || ''}`;
        const dedupeKey = `group_${groupId}_${data.sender}_${msgIdKey}_${data.type}`;
        if (processedMessageIdsRef.current.has(dedupeKey)) {
          return;
        }
        processedMessageIdsRef.current.add(dedupeKey);
      }

      pushLog(`GROUP [${data.type}] in ${groupId} from ${data.sender || 'system'}`);

      if (data.type === 'GROUP_TYPING') {
        if (!data.sender || data.sender === currentPin) return;
        setGroupTypingMap((prev) => {
          const curRoom = { ...(prev[groupId] || {}) };
          if (data.isTyping) {
            curRoom[data.sender] = {
              name: data.senderName || `User_${data.sender.slice(2, 6)}`,
              ts: Date.now(),
            };
          } else {
            delete curRoom[data.sender];
          }
          return { ...prev, [groupId]: curRoom };
        });
        return;
      }

      if (data.type === 'GROUP_ACK_READ') {
        if (!data.sender || data.sender === currentPin) return;
        const storageKey = `chatzz_group_msg_${groupId}`;
        const msgs: Message[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
        let changed = false;
        const updated = msgs.map((m) => {
          if (m.sender === currentPin && m.status === 'S') {
            changed = true;
            return { ...m, status: 'R' as const };
          }
          return m;
        });
        if (changed) {
          localStorage.setItem(storageKey, JSON.stringify(updated));
          if (currentActiveGroup && currentActiveGroup.id === groupId) {
            setActiveGroupMessages(updated);
          }
          bumpChatSync();
        }
        return;
      }

      if (data.type === 'GROUP_POLL_VOTE') {
        if (data.voterPin === currentPin) return;
        const storageKey = `chatzz_group_msg_${groupId}`;
        let msgs: Message[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
        let changed = false;
        msgs = msgs.map((m) => {
          if (m.timestamp === data.messageTimestamp) {
            const parsed = parsePollMessage(m.text);
            if (parsed && parsed.id === data.pollId) {
              changed = true;
              const already = parsed.options.find((o) => o.id === data.optionId)?.votes.includes(data.voterPin);
              const nextPoll: PollData = {
                ...parsed,
                options: parsed.options.map((opt) => {
                  if (opt.id === data.optionId) {
                    return {
                      ...opt,
                      votes: already
                        ? opt.votes.filter((v) => v !== data.voterPin)
                        : [...opt.votes, data.voterPin],
                    };
                  }
                  if (!parsed.allowMultiple) {
                    return { ...opt, votes: opt.votes.filter((v) => v !== data.voterPin) };
                  }
                  return opt;
                }),
              };
              return { ...m, text: `[POLL]:${JSON.stringify(nextPoll)}` };
            }
          }
          return m;
        });
        if (changed) {
          localStorage.setItem(storageKey, JSON.stringify(msgs));
          if (currentActiveGroup && currentActiveGroup.id === groupId) {
            setActiveGroupMessages(msgs);
          }
          bumpChatSync();
        }
        return;
      }

      if (data.type === 'GROUP_NAME_UPDATE') {
        setGroups((prev) => {
          const updated = prev.map((g) => (g.id === groupId ? { ...g, name: data.newName } : g));
          localStorage.setItem('chatzz_groups', JSON.stringify(updated));
          return updated;
        });
        setActiveGroup((prev) => (prev && prev.id === groupId ? { ...prev, name: data.newName } : prev));
        return;
      }

      if (data.type === 'GROUP_MEMBER_UPDATE') {
        setGroups((prev) => {
          const updated = prev.map((g) => (g.id === groupId ? { ...g, members: data.members } : g));
          localStorage.setItem('chatzz_groups', JSON.stringify(updated));
          return updated;
        });
        setActiveGroup((prev) => (prev && prev.id === groupId ? { ...prev, members: data.members } : prev));
        return;
      }

      if (data.type === 'GROUP_EDIT_MSG') {
        const storageKey = `chatzz_group_msg_${groupId}`;
        let msgs: Message[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
        msgs = msgs.map((m) =>
          m.timestamp === data.messageTimestamp
            ? { ...m, text: data.newText, isEdited: true, editedAt: Date.now() }
            : m
        );
        localStorage.setItem(storageKey, JSON.stringify(msgs));
        if (currentActiveGroup && currentActiveGroup.id === groupId) {
          setActiveGroupMessages(msgs);
        }
        bumpChatSync();
        return;
      }

      if (data.type === 'GROUP_DELETE_MSG') {
        const storageKey = `chatzz_group_msg_${groupId}`;
        let msgs: Message[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
        msgs = msgs.map((m) =>
          m.timestamp === data.messageTimestamp ? { ...m, deletedForEveryone: true } : m
        );
        localStorage.setItem(storageKey, JSON.stringify(msgs));
        if (currentActiveGroup && currentActiveGroup.id === groupId) {
          setActiveGroupMessages(msgs);
        }
        bumpChatSync();
        return;
      }

      if (data.type === 'GROUP_REACTION') {
        const storageKey = `chatzz_group_msg_${groupId}`;
        let msgs: Message[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
        let updated = false;

        msgs = msgs.map((m) => {
          if (m.timestamp === data.messageTimestamp) {
            updated = true;
            const currentReactions: Record<string, string[]> = m.reactions ? { ...m.reactions } : {};
            const userList = currentReactions[data.emoji] ? [...currentReactions[data.emoji]] : [];
            if (userList.includes(data.sender)) {
              currentReactions[data.emoji] = userList.filter((p) => p !== data.sender);
            } else {
              currentReactions[data.emoji] = [...userList, data.sender];
            }
            return { ...m, reactions: currentReactions };
          }
          return m;
        });

        if (updated) {
          localStorage.setItem(storageKey, JSON.stringify(msgs));
          if (currentActiveGroup && currentActiveGroup.id === groupId) {
            setActiveGroupMessages(msgs);
          }
          bumpChatSync();
        }
        return;
      }

      if (data.type === 'GROUP_CHAT') {
        if (data.sender === currentPin) return;

        const storageKey = `chatzz_group_msg_${groupId}`;
        const msgs: Message[] = JSON.parse(localStorage.getItem(storageKey) || '[]');

        const isDupGrp = msgs.some((m) =>
          data.id && m.id ? m.id === data.id : m.timestamp === data.timestamp && m.sender === data.sender
        );
        if (!isDupGrp) {
          const isGroupOpenVisible =
            currentActiveGroup?.id === groupId && document.visibilityState === 'visible';
          const newMsg: Message = {
            id: data.id || `msg_grp_${groupId}_${data.timestamp || Date.now()}_${data.sender}`,
            sender: data.sender,
            senderName: data.senderName,
            groupId,
            text: data.text || '',
            caption: data.caption,
            replyTo: data.replyTo,
            time: data.time || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            timestamp: data.timestamp || Date.now(),
            status: isGroupOpenVisible ? 'R' : 'S',
          };
          msgs.push(newMsg);
          localStorage.setItem(storageKey, JSON.stringify(msgs));

          dbPut('messages', {
            id: newMsg.id || `msg_grp_${groupId}_${newMsg.timestamp}_${data.sender}`,
            conversationId: `group_${groupId}`,
            senderId: data.sender,
            senderName: data.senderName || data.sender,
            text: newMsg.text,
            timestamp: newMsg.timestamp,
            status: isGroupOpenVisible ? 'R' : 'S',
            payload: newMsg,
          }).catch(() => {});
          trackVaultChange('messages', 'create', newMsg.id || `msg_grp_${groupId}_${newMsg.timestamp}`);
          if (supabaseUserId) {
            void syncMessageToCloud(supabaseUserId, storageKey, newMsg, {
              senderPin: data.sender,
              groupId,
            });
          }

          if (currentActiveGroup && currentActiveGroup.id === groupId) {
            setActiveGroupMessages((prev) =>
              prev.some((m) =>
                m.id && newMsg.id
                  ? m.id === newMsg.id
                  : m.timestamp === newMsg.timestamp && m.sender === newMsg.sender
              )
                ? prev
                : [...prev, newMsg]
            );
            if (isGroupOpenVisible) {
              sendGroupReadACK(groupId);
            }
          }

          bumpChatSync();
          const groupObj = stateRef.current.groups.find((g) => g.id === groupId);
          if (!groupObj?.isMuted) {
            playMessageSound(currentNotifSound);
            showToast(data.groupName || 'Grup Lyinqi Chat', `${data.senderName || data.sender}: ${data.text}`);

            if (document.hidden || !isGroupOpenVisible) {
              showWebNotification(
                data.groupName ? `[${data.groupName}] ${data.senderName || data.sender}` : data.senderName || data.sender,
                data.text,
                '/logo.png',
                { groupId }
              );
              if (document.hidden) {
                startTitleBlink(data.groupName || data.senderName || 'Grup');
              }
            }
          }
        }
      }
    },
    [pushLog, showToast, sendGroupReadACK, bumpChatSync]
  );

  // Incoming Retained Mailbox Message Handler (Syncs offline messages when coming back online)
  const handleMailboxMessage = useCallback(
    (topic: string, data: any) => {
      if (mqttClientRef.current?.connected) {
        mqttClientRef.current.publish(topic, '', { retain: true, qos: 1 });
      }

      if (!data || !data.type) return;
      pushLog(`MAILBOX SYNC: [${data.type}] from ${data.sender || 'unknown'}`);

      if (
        data.type === 'GROUP_CHAT' ||
        data.type === 'GROUP_INVITE' ||
        data.type === 'GROUP_REACTION' ||
        data.type === 'GROUP_POLL_VOTE'
      ) {
        handleIncomingGroupMessage(topic, data);
      } else {
        handleIncomingMessage(data);
      }
    },
    [handleIncomingGroupMessage, handleIncomingMessage, pushLog]
  );

  // Incoming Public Lounge Event Handler (shared across MQTT & BroadcastChannel)
  const handleIncomingGlobalEvent = useCallback(
    (data: any) => {
      if (!data) return;
      const currentPin = stateRef.current.myPin;

      if (data.type === 'PRESENCE_PING') {
        if (data.sender && data.sender !== currentPin) {
          callbacksRef.current.handleIncomingMessage(data);
        }
        return;
      }

      if (data.type === 'GLOBAL_TYPING' && data.senderPin) {
        if (data.senderPin === currentPin) return;
        setGlobalTypingMap((prev) => {
          const next = { ...prev };
          if (data.isTyping) {
            next[data.senderPin] = {
              name: data.senderName || `User_${data.senderPin.slice(2, 6)}`,
              ts: Date.now(),
            };
          } else {
            delete next[data.senderPin];
          }
          return next;
        });
        return;
      }

      if (data.type === 'GLOBAL_POLL_VOTE' && data.messageId && data.pollId && data.optionId && data.voterPin) {
        if (data.voterPin === currentPin) return;
        setGlobalMessages((prev) => {
          const updated = prev.map((m) => {
            if (m.id !== data.messageId) return m;
            const parsed = parsePollMessage(m.text);
            if (!parsed || parsed.id !== data.pollId) return m;
            const already = parsed.options.find((o) => o.id === data.optionId)?.votes.includes(data.voterPin);
            const nextPoll: PollData = {
              ...parsed,
              options: parsed.options.map((opt) => {
                if (opt.id === data.optionId) {
                  return {
                    ...opt,
                    votes: already
                      ? opt.votes.filter((v) => v !== data.voterPin)
                      : [...opt.votes, data.voterPin],
                  };
                }
                if (!parsed.allowMultiple) {
                  return { ...opt, votes: opt.votes.filter((v) => v !== data.voterPin) };
                }
                return opt;
              }),
            };
            return { ...m, text: `[POLL]:${JSON.stringify(nextPoll)}` };
          });
          try {
            localStorage.setItem('chatzz_global_messages', JSON.stringify(updated.slice(-150)));
          } catch {}
          return updated;
        });
        return;
      }

      if (data.type === 'GLOBAL_REACTION' && data.messageId && data.emoji && data.senderPin) {
        setGlobalMessages((prev) => {
          const updated = prev.map((m) => {
            if (m.id !== data.messageId) return m;
            const currentReactions = m.reactions ? { ...m.reactions } : {};
            const list = currentReactions[data.emoji] ? [...currentReactions[data.emoji]] : [];
            if (list.includes(data.senderPin)) {
              currentReactions[data.emoji] = list.filter((p) => p !== data.senderPin);
            } else {
              currentReactions[data.emoji] = [...list, data.senderPin];
            }
            return { ...m, reactions: currentReactions };
          });
          try {
            localStorage.setItem('chatzz_global_messages', JSON.stringify(updated.slice(-150)));
          } catch {}
          return updated;
        });
        return;
      }

      if (data.type === 'GLOBAL_EDIT' && data.messageId && typeof data.newText === 'string') {
        setGlobalMessages((prev) => {
          const updated = prev.map((m) =>
            m.id === data.messageId
              ? { ...m, text: data.newText, isEdited: true, editedAt: data.editedAt || Date.now() }
              : m
          );
          try {
            localStorage.setItem('chatzz_global_messages', JSON.stringify(updated.slice(-150)));
          } catch {}
          return updated;
        });
        return;
      }

      if (!data.id || !data.text) return;

      if (data.senderPin && data.senderPin !== currentPin) {
        setOnlinePeers((prev) => ({
          ...prev,
          [data.senderPin]: {
            name: data.name || data.senderName || prev[data.senderPin]?.name,
            avatarUrl:
              typeof data.senderAvatarUrl === 'string'
                ? data.senderAvatarUrl
                : prev[data.senderPin]?.avatarUrl,
            status: 'online',
            lastSeen: Date.now(),
          },
        }));
      }

      setGlobalMessages((prev) => {
        if (prev.some((m) => m.id === data.id)) return prev;
        const msgObj: GlobalMessage = {
          id: data.id,
          senderPin: data.senderPin || 'UNKNOWN',
          senderName: data.senderName || 'Pengguna Lyinqi',
          senderAvatarUrl: data.senderAvatarUrl,
          text: data.text,
          time: data.time || formatClockTime(data.timestamp || Date.now()),
          timestamp: data.timestamp || Date.now(),
          replyTo: data.replyTo,
          reactions: data.reactions,
          isEdited: data.isEdited,
          editedAt: data.editedAt,
        };
        const next = [...prev, msgObj].slice(-150);
        try {
          localStorage.setItem('chatzz_global_messages', JSON.stringify(next));
        } catch {}
        return next;
      });
    },
    []
  );

  // Maintain current state and callbacks in refs synchronously so live listeners NEVER read stale closures
  const stateRef = useRef({
    myPin,
    myName,
    myAvatarUrl,
    myPresence,
    notifSound,
    shareOnlineStatus,
    contacts,
    groups,
    activeContactPin,
    activeGroup,
  });
  stateRef.current = {
    myPin,
    myName,
    myAvatarUrl,
    myPresence,
    notifSound,
    shareOnlineStatus,
    contacts,
    groups,
    activeContactPin,
    activeGroup,
  };

  const callbacksRef = useRef({
    handleCenterCommand,
    handleMailboxMessage,
    handleIncomingGroupMessage,
    handleIncomingMessage,
    handleIncomingGlobalEvent,
    markConversationAsRead,
    sendGroupReadACK,
  });
  callbacksRef.current = {
    handleCenterCommand,
    handleMailboxMessage,
    handleIncomingGroupMessage,
    handleIncomingMessage,
    handleIncomingGlobalEvent,
    markConversationAsRead,
    sendGroupReadACK,
  };

  // Dynamic Group Subscription (subscribes to new rooms without reconnecting MQTT)
  useEffect(() => {
    if (mqttClientRef.current?.connected) {
      groups.forEach((g) => {
        mqttClientRef.current?.subscribe(`chatzz/group/${g.id}/room`, { qos: 1 });
      });
    }
  }, [groups]);

  // Cross-tab BroadcastChannel for instant 1:1, Group, Public Chat & Presence sync across local windows
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const bc = new BroadcastChannel('lumo_global_lounge_bc');
    globalBcRef.current = bc;
    bc.onmessage = (ev) => {
      const msg = ev.data;
      if (!msg || !msg.data) return;
      if (msg.topic === 'global') {
        callbacksRef.current.handleIncomingGlobalEvent(msg.data);
      } else if (msg.topic === 'inbox') {
        if (!msg.targetPin || msg.targetPin === stateRef.current.myPin) {
          callbacksRef.current.handleIncomingMessage(msg.data);
        }
      } else if (msg.topic === 'group') {
        if (msg.groupId) {
          callbacksRef.current.handleIncomingGroupMessage(`chatzz/group/${msg.groupId}/room`, msg.data);
        }
      } else if (msg.topic === 'presence') {
        const d = msg.data;
        const senderPin = d.sender || d.pin;
        if (senderPin && senderPin !== stateRef.current.myPin) {
          if (d.type === 'PRESENCE_PING') {
            callbacksRef.current.handleIncomingMessage(d);
            return;
          }
          setOnlinePeers((prev) => ({
            ...prev,
            [senderPin]: {
              name: d.name || prev[senderPin]?.name,
              avatarUrl:
                typeof d.avatarUrl === 'string' ? d.avatarUrl : prev[senderPin]?.avatarUrl,
              status: (d.status as Presence) || 'online',
              lastSeen: d.lastSeen || Date.now(),
            },
          }));
          callbacksRef.current.handleIncomingMessage(d);
        }
      }
    };
    return () => {
      bc.close();
      globalBcRef.current = null;
    };
  }, []);

  // Mark open chat read automatically when tab returns to visible
  useEffect(() => {
    const handleReadOnVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (stateRef.current.activeContactPin) {
        callbacksRef.current.markConversationAsRead(stateRef.current.activeContactPin);
      }
      if (stateRef.current.activeGroup) {
        callbacksRef.current.sendGroupReadACK(stateRef.current.activeGroup.id);
      }
    };
    document.addEventListener('visibilitychange', handleReadOnVisible);
    return () => document.removeEventListener('visibilitychange', handleReadOnVisible);
  }, []);

  const supabaseUserId = supabaseSession?.user?.id || '';
  const vaultAccountId = vaultSession?.accountId || '';

  // Initialize Persistent MQTT (only connects once LocalVault session is verified/unlocked AND not in maintenance)
  useEffect(() => {
    if (isMaintenance) {
      if (mqttClientRef.current) {
        mqttClientRef.current.end(true);
        mqttClientRef.current = null;
      }
      setMqttStatus('error');
      setMqttStatusText('Lyinqi Chat sedang dalam pemeliharaan');
      return;
    }
    if (!supabaseUserId || !vaultAccountId || !myPin || myPin === 'LV-NEW-USER') {
      if (mqttClientRef.current) {
        mqttClientRef.current.end(true);
        mqttClientRef.current = null;
      }
      setMqttStatus('connecting');
      setMqttStatusText('Menunggu Login Google...');
      return;
    }
    setMqttStatus('connecting');
    setMqttStatusText('Menghubungkan ke Jaringan Lyinqi Chat...');
    const brokerUrl = 'wss://broker.emqx.io:8084/mqtt';
    const savedDeviceId =
      localStorage.getItem('chatzz_device_id') ||
      (() => {
        const d = Math.random().toString(36).substring(2, 9);
        localStorage.setItem('chatzz_device_id', d);
        return d;
      })();
    const clientId =
      'lumo_' +
      myPin +
      '_' +
      (Capacitor.isNativePlatform() ? 'apk' : 'web') +
      '_' +
      savedDeviceId;
    const client = mqtt.connect(brokerUrl, {
      clientId,
      keepalive: 15,
      clean: false,
      reconnectPeriod: 1500,
      connectTimeout: 8000,
      will: {
        topic: `chatzz/presence/${myPin}`,
        payload: JSON.stringify({
          type: 'PRESENCE_UPDATE',
          sender: myPin,
          pin: myPin,
          name: stateRef.current.myName || myName,
          avatarUrl: stateRef.current.myAvatarUrl || undefined,
          status: 'offline',
          lastSeen: Date.now(),
          timestamp: Date.now(),
        }),
        qos: 1,
        retain: true,
      },
    });
    mqttClientRef.current = client;

    client.on('connect', () => {
      setMqttStatus('connected');
      setMqttStatusText('Terhubung ke Jaringan Lyinqi Chat');
      pushLog('Jaringan Lyinqi Chat Terhubung Aman (Online)');

      // Subscribe to personal inbox and mailbox (avoid global presence/+ flood that slows down mobile)
      client.subscribe(`chatzz/user/${myPin}/inbox`, { qos: 1 });
      client.subscribe(`chatzz/mailbox/${myPin}/#`, { qos: 1 });
      client.subscribe('chatzz/center/control/broadcast', { qos: 0 });
      client.subscribe(`chatzz/center/control/${myPin}`, { qos: 0 });
      client.subscribe('chatzz/public/global_lounge', { qos: 1 });
      client.subscribe('chatzz/public/global_lounge/latest', { qos: 1 });

      // Explicit presence subscriptions for all saved contacts & group members
      const peerPins = new Set<string>();
      stateRef.current.contacts.forEach((c) => peerPins.add(c.pin));
      stateRef.current.groups.forEach((g) => g.members.forEach((m) => peerPins.add(m)));
      peerPins.delete(myPin);
      peerPins.forEach((p) => client.subscribe(`chatzz/presence/${p}`, { qos: 1 }));

      // Explicit per-group subscriptions only (prevents cross-group wildcard leaks)
      stateRef.current.groups.forEach((g) => {
        client.subscribe(`chatzz/group/${g.id}/room`, { qos: 1 });
      });

      // Broadcast retained PRESENCE_UPDATE immediately on connect
      const initialPresenceStatus: Presence = !stateRef.current.shareOnlineStatus
        ? 'hidden'
        : typeof navigator === 'undefined' || navigator.onLine !== false
        ? 'online'
        : 'offline';
      client.publish(
        `chatzz/presence/${myPin}`,
        JSON.stringify({
          type: 'PRESENCE_UPDATE',
          sender: myPin,
          pin: myPin,
          name: stateRef.current.myName,
          avatarUrl: stateRef.current.myAvatarUrl || undefined,
          status: initialPresenceStatus,
          lastSeen: Date.now(),
          timestamp: Date.now(),
        }),
        { qos: 1, retain: true }
      );

      // Broadcast ONLINE sync & PRESENCE_PING to discover active peers
      client.publish(
        `chatzz/presence/${myPin}_sync`,
        JSON.stringify({
          type: 'ONLINE_SYNC',
          sender: myPin,
          name: stateRef.current.myName,
          avatarUrl: stateRef.current.myAvatarUrl || undefined,
          timestamp: Date.now(),
        }),
        { qos: 1 }
      );
      client.publish(
        'chatzz/public/global_lounge',
        JSON.stringify({
          type: 'PRESENCE_PING',
          sender: myPin,
          name: stateRef.current.myName,
          avatarUrl: stateRef.current.myAvatarUrl || undefined,
          timestamp: Date.now(),
        }),
        { qos: 0 }
      );

      // Flush offline pending outbox if any
      try {
        const outbox: Array<{ targetPin: string; payload: any; now: number }> = JSON.parse(
          localStorage.getItem('chatzz_pending_outbox') || '[]'
        );
        if (outbox.length > 0) {
          outbox.forEach((item) => {
            client.publish(`chatzz/user/${item.targetPin}/inbox`, JSON.stringify(item.payload), {
              qos: 1,
            });
            client.publish(
              `chatzz/mailbox/${item.targetPin}/msg_${item.now}_${myPin}`,
              JSON.stringify(item.payload),
              { qos: 1, retain: true }
            );
            client.publish(
              `chatzz/mailbox/${item.targetPin}/latest_${myPin}`,
              JSON.stringify(item.payload),
              { qos: 1, retain: true }
            );
          });
          localStorage.removeItem('chatzz_pending_outbox');
          pushLog(`Flushed ${outbox.length} pending outbox messages.`);
        }
      } catch {
        // ignore outbox error
      }
    });

    let disconnectedSince = Date.now();

    client.on('reconnect', () => {
      setMqttStatus('connecting');
      setMqttStatusText('Menghubungkan ulang...');
    });

    client.on('offline', () => {
      disconnectedSince = Date.now();
      setMqttStatus('connecting');
      setMqttStatusText('Menunggu koneksi...');
    });

    client.on('close', () => {
      if (!client.connected) {
        disconnectedSince = disconnectedSince || Date.now();
        setMqttStatus(typeof navigator !== 'undefined' && navigator.onLine === false ? 'error' : 'connecting');
        setMqttStatusText('Menghubungkan ulang...');
      }
    });

    client.on('error', (err) => {
      setMqttStatus('error');
      setMqttStatusText('Gangguan Jaringan');
      pushLog(`MQTT Error: ${err.message}`);
    });

    client.on('message', (topic, payload) => {
      try {
        if (!payload || payload.length === 0) return;
        const payloadStr = payload.toString().trim();
        if (!payloadStr) return;
        const data = JSON.parse(payloadStr);

        if (topic.startsWith('chatzz/presence/')) {
          const senderPin = data.sender || data.pin;
          if (senderPin && senderPin !== myPin) {
            const now = Date.now();
            const incomingTs = Number(data.timestamp || data.lastSeen) || 0;
            const peerStatus: Presence =
              data.type === 'ONLINE_SYNC' ? 'online' : (data.status as Presence) || 'offline';

            let shouldProcess = true;
            setOnlinePeers((prev) => {
              const prevEntry = prev[senderPin];
              if (
                prevEntry?.lastPresenceTs &&
                incomingTs &&
                incomingTs < prevEntry.lastPresenceTs - 5000
              ) {
                shouldProcess = false;
                return prev;
              }
              return {
                ...prev,
                [senderPin]: {
                  name: data.name || prevEntry?.name,
                  avatarUrl:
                    typeof data.avatarUrl === 'string'
                      ? data.avatarUrl
                      : prevEntry?.avatarUrl,
                  status: peerStatus,
                  lastSeen: data.lastSeen || data.timestamp || now,
                  receivedAt: now,
                  lastPresenceTs: Math.max(incomingTs, prevEntry?.lastPresenceTs || 0),
                },
              };
            });

            if (!shouldProcess) return;

            if (data.type === 'PRESENCE_UPDATE') {
              callbacksRef.current.handleIncomingMessage(data);
            } else if (data.type === 'ONLINE_SYNC') {
              callbacksRef.current.handleIncomingMessage({
                type: 'PRESENCE_UPDATE',
                sender: senderPin,
                pin: senderPin,
                name: data.name,
                status: 'online',
                lastSeen: data.timestamp || now,
                timestamp: now,
              });
              // A contact just came online! Resend any unacknowledged messages with status 'S'
              try {
                const storageKey = `chatzz_msg_${[myPin, senderPin].sort().join('_')}`;
                const msgs: Message[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
                const unacked = msgs.filter((m) => m.sender === myPin && m.status === 'S');
                if (unacked.length > 0) {
                  unacked.forEach((m) => {
                    const retryPayload = {
                      type: 'CHAT',
                      sender: myPin,
                      senderName: stateRef.current.myName,
                      text: m.text,
                      caption: m.caption,
                      replyTo: m.replyTo,
                      time: m.time,
                      timestamp: m.timestamp,
                    };
                    client.publish(`chatzz/user/${senderPin}/inbox`, JSON.stringify(retryPayload), {
                      qos: 1,
                    });
                    client.publish(
                      `chatzz/mailbox/${senderPin}/latest_${myPin}`,
                      JSON.stringify(retryPayload),
                      { qos: 1, retain: true }
                    );
                  });
                }
              } catch {}
            }
          }
          return;
        }

        if (topic === 'chatzz/public/global_lounge' || topic === 'chatzz/public/global_lounge/latest') {
          callbacksRef.current.handleIncomingGlobalEvent(data);
          return;
        }

        if (topic.includes('chatzz/center/control/')) {
          callbacksRef.current.handleCenterCommand(data);
        } else if (topic.startsWith(`chatzz/mailbox/${myPin}/`)) {
          callbacksRef.current.handleMailboxMessage(topic, data);
        } else if (topic.startsWith('chatzz/group/')) {
          callbacksRef.current.handleIncomingGroupMessage(topic, data);
        } else {
          callbacksRef.current.handleIncomingMessage(data);
        }
      } catch (e: any) {
        pushLog(`Parse error on topic ${topic}: ${e.message}`);
      }
    });

    const mqttWatchdog = setInterval(() => {
      if (client.connected) {
        disconnectedSince = 0;
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return;
      }
      if (!disconnectedSince) {
        disconnectedSince = Date.now();
      }
      if (document.visibilityState !== 'hidden') {
        if (!client.reconnecting) {
          try {
            client.reconnect();
          } catch {}
        }
        if (Date.now() - disconnectedSince > 16000) {
          disconnectedSince = Date.now();
          setMqttReconnectNonce((n) => n + 1);
        }
      }
    }, 5000);

    return () => {
      clearInterval(mqttWatchdog);
      client.end(true);
      mqttClientRef.current = null;
    };
  }, [myPin, vaultAccountId, supabaseUserId, isMaintenance, mqttReconnectNonce, pushLog]);

  // Supabase Realtime Engine (WSS 443): Sub-second Presence, Instant Delivery, & Offline Queue Listener
  useEffect(() => {
    const sb = getSupabaseClient();
    if (!sb || !supabaseUserId || !myPin || myPin === 'LV-NEW-USER' || isMaintenance) {
      setRealtimeStatus('connecting');
      return;
    }

    setRealtimeStatus('connecting');
    const presenceChannel = sb.channel('lumo:presence', {
      config: { presence: { key: myPin } },
    });
    supabasePresenceChannelRef.current = presenceChannel;

    presenceChannel.on('presence', { event: 'sync' }, () => {
      const state = presenceChannel.presenceState<any>();
      const now = Date.now();
      setOnlinePeers((prev) => {
        const next = { ...prev };
        const activePins = new Set<string>();
        Object.entries(state).forEach(([key, metas]) => {
          if (!key || key === myPin) return;
          const meta = Array.isArray(metas) && metas.length > 0 ? metas[0] : null;
          const peerStatus: Presence = (meta?.status as Presence) || 'online';
          if (peerStatus === 'online') activePins.add(key);
          next[key] = {
            ...next[key],
            name: meta?.name || next[key]?.name,
            avatarUrl: meta?.avatarUrl || next[key]?.avatarUrl,
            status: peerStatus,
            lastSeen: now,
            receivedAt: now,
            lastPresenceTs: now,
          };
        });
        return next;
      });
    });

    presenceChannel.on('presence', { event: 'leave' }, ({ key }) => {
      if (!key || key === myPin) return;
      const now = Date.now();
      setOnlinePeers((prev) => ({
        ...prev,
        [key]: {
          ...prev[key],
          status: 'offline',
          lastSeen: now,
          receivedAt: now,
        },
      }));
    });

    presenceChannel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        setRealtimeStatus('connected');
        void presenceChannel.track({
          pin: myPin,
          name: stateRef.current.myName,
          avatarUrl: stateRef.current.myAvatarUrl || '',
          status: stateRef.current.shareOnlineStatus ? 'online' : 'hidden',
          ts: Date.now(),
        });
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        setRealtimeStatus('error');
      }
    });

    const inboxChannel = sb
      .channel(`lumo:inbox:${myPin}`)
      .on('broadcast', { event: 'lumo_signal' }, ({ payload }) => {
        if (!payload) return;
        if (payload.type === 'GROUP_CHAT' || payload.type === 'GROUP_TYPING' || payload.type === 'GROUP_ACK_READ') {
          callbacksRef.current.handleIncomingGroupMessage(
            `chatzz/group/${payload.groupId || ''}/room`,
            payload
          );
        } else {
          callbacksRef.current.handleIncomingMessage(payload);
        }
      })
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'pending_deliveries',
          filter: `recipient_pin=eq.${myPin}`,
        },
        (change) => {
          const row = change.new as any;
          if (!row?.payload) return;
          if (row.event_type === 'GROUP_CHAT' || row.payload.type === 'GROUP_CHAT') {
            callbacksRef.current.handleIncomingGroupMessage(
              `chatzz/group/${row.payload.groupId || ''}/room`,
              row.payload
            );
          } else {
            callbacksRef.current.handleIncomingMessage(row.payload);
          }
          if (row.id) void ackPendingDeliveries([String(row.id)]);
        }
      )
      .subscribe();

    return () => {
      supabasePresenceChannelRef.current = null;
      void sb.removeChannel(presenceChannel);
      void sb.removeChannel(inboxChannel);
    };
  }, [myPin, supabaseUserId, isMaintenance]);

  // Keep Supabase Realtime presence updated when shareOnlineStatus or name/avatar changes
  useEffect(() => {
    const ch = supabasePresenceChannelRef.current;
    if (!ch || realtimeStatus !== 'connected' || !myPin) return;
    void ch.track({
      pin: myPin,
      name: myName,
      avatarUrl: myAvatarUrl || '',
      status: shareOnlineStatus ? 'online' : 'hidden',
      ts: Date.now(),
    });
  }, [myPin, myName, myAvatarUrl, shareOnlineStatus, realtimeStatus]);

  // Periodic Check for Scheduled Messages
  useEffect(() => {
    const interval = setInterval(() => {
      try {
        const scheduledList: ScheduledMessage[] = JSON.parse(
          localStorage.getItem('chatzz_scheduled_msgs') || '[]'
        );
        if (scheduledList.length === 0) return;

        const now = Date.now();
        const remaining: ScheduledMessage[] = [];

        scheduledList.forEach((item) => {
          if (now >= item.targetTime) {
            const timeStr = new Date(now).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            });
            const payload = {
              type: 'CHAT',
              sender: myPin,
              senderName: myName,
              text: item.text,
              time: timeStr,
              timestamp: now,
            };

            const targetContact = contacts.find((c) => c.pin === item.targetPin);
            const isBlocked = targetContact && targetContact.isBlocked;
            const messageStatus: 'S' | 'NS' = isBlocked ? 'NS' : 'S';

            const storageKey = `chatzz_msg_${[myPin, item.targetPin].sort().join('_')}`;
            const msgs: Message[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
            const newMsg: Message = {
              sender: myPin,
              text: item.text,
              time: timeStr,
              timestamp: now,
              status: messageStatus,
            };
            msgs.push(newMsg);
            localStorage.setItem(storageKey, JSON.stringify(msgs));

            if (!isBlocked && mqttClientRef.current?.connected) {
              mqttClientRef.current.publish(
                `chatzz/user/${item.targetPin}/inbox`,
                JSON.stringify(payload),
                { qos: 1 }
              );
            }
            try {
              globalBcRef.current?.postMessage({ topic: 'inbox', targetPin: item.targetPin, data: payload });
            } catch {}
            showToast('Pesan Terjadwal', isBlocked ? 'Kontak diblokir (NS)' : 'Pesan terkirim otomatis.');
            if (activeContactPin === item.targetPin) {
              setActiveMessages((prev) => [...prev, newMsg]);
            }
            bumpChatSync();
          } else {
            remaining.push(item);
          }
        });

        localStorage.setItem('chatzz_scheduled_msgs', JSON.stringify(remaining));
      } catch {}
    }, 3000);

    return () => clearInterval(interval);
  }, [myPin, myName, contacts, activeContactPin, showToast, bumpChatSync]);

  // Copy PIN
  const handleCopyMyPin = () => {
    navigator.clipboard.writeText(myPin).then(() => {
      showToast('PIN Disalin', `PIN ${myPin} disalin.`);
    });
  };

  // Add Contact (supports WhatsApp-style optional custom saved name)
  const handleAddContact = (pin: string, customName?: string) => {
    if (pin === myPin) {
      showToast('Gagal Menambah', 'Tidak bisa menambah PIN milik sendiri!');
      return;
    }
    const existing = contacts.find((c) => c.pin === pin);
    if (existing) {
      if (customName && customName.trim()) {
        const nextContact: Contact = { ...existing, customNickname: customName.trim() };
        const updated = contacts.map((c) => (c.pin === pin ? nextContact : c));
        setContacts(updated);
        localStorage.setItem('chatzz_user_contacts', JSON.stringify(updated));
        dbPut('contacts', nextContact).catch(() => {});
        trackVaultChange('contacts', 'update', pin);
        if (supabaseUserId) void syncContactToCloud(supabaseUserId, myPin, nextContact);
        setIsAddModalOpen(false);
        showToast('Nama Kontak Diperbarui', `${pin} disimpan sebagai "${customName.trim()}".`);
        return;
      }
      showToast('Kontak Sudah Ada', `PIN ${pin} sudah tersimpan di kontak.`);
      return;
    }
    const cleanCustom = customName?.trim() || '';
    const newContact: Contact = {
      pin,
      name: `User_${pin.substring(2, 6)}`,
      customNickname: cleanCustom,
      lastActivity: Date.now(),
      isBlocked: false,
    };
    const updated = [...contacts, newContact];
    setContacts(updated);
    localStorage.setItem('chatzz_user_contacts', JSON.stringify(updated));
    dbPut('contacts', newContact).catch(() => {});
    trackVaultChange('contacts', 'create', pin);
    if (supabaseUserId) void syncContactToCloud(supabaseUserId, myPin, newContact);
    setIsAddModalOpen(false);
    showToast(
      'Kontak Disimpan',
      cleanCustom ? `Kontak "${cleanCustom}" (${pin}) disimpan.` : `ID ${pin} disimpan.`
    );
  };

  // Delete Contact
  const handleDeleteContact = (pin: string) => {
    setContactToDelete(pin);
  };

  const confirmDeleteContact = () => {
    if (!contactToDelete) return;
    const pin = contactToDelete;
    const updated = contacts.filter((c) => c.pin !== pin);
    setContacts(updated);
    localStorage.setItem('chatzz_user_contacts', JSON.stringify(updated));
    dbDelete('contacts', pin).catch(() => {});
    trackVaultChange('contacts', 'delete', pin);
    if (supabaseUserId) void deleteContactFromCloud(supabaseUserId, pin);
    if (activeContactPin === pin) {
      setActiveContactPin(null);
    }
    showToast('Kontak Dihapus', `ID ${pin} berhasil dihapus.`);
    setContactToDelete(null);
  };

  // Toggle Pinned Contact
  const handleTogglePinContact = (pin: string) => {
    const updated = contacts.map((c) => {
      if (c.pin === pin) {
        const next = { ...c, isPinned: !c.isPinned };
        dbPut('contacts', next).catch(() => {});
        if (supabaseUserId) void syncContactToCloud(supabaseUserId, myPin, next);
        return next;
      }
      return c;
    });
    setContacts(updated);
    localStorage.setItem('chatzz_user_contacts', JSON.stringify(updated));
    trackVaultChange('contacts', 'update', pin);
  };

  // Toggle Mute Contact Notifications
  const handleToggleMuteContact = (pin: string) => {
    let nowMuted = false;
    const updated = contacts.map((c) => {
      if (c.pin === pin) {
        nowMuted = !c.isMuted;
        const next = { ...c, isMuted: nowMuted };
        dbPut('contacts', next).catch(() => {});
        if (supabaseUserId) void syncContactToCloud(supabaseUserId, myPin, next);
        return next;
      }
      return c;
    });
    setContacts(updated);
    localStorage.setItem('chatzz_user_contacts', JSON.stringify(updated));
    trackVaultChange('contacts', 'update', pin);
    showToast(
      nowMuted ? 'Kontak Dibisukan' : 'Notifikasi Aktif',
      nowMuted ? 'Suara & pop-up pesan untuk kontak ini dimatikan.' : 'Notifikasi kontak diaktifkan kembali.'
    );
  };

  // Toggle Mute Group Notifications
  const handleToggleMuteGroup = (groupId: string) => {
    let nowMuted = false;
    const updated = groups.map((g) => {
      if (g.id === groupId) {
        nowMuted = !g.isMuted;
        const next = { ...g, isMuted: nowMuted };
        if (supabaseUserId) void syncGroupToCloud(supabaseUserId, next);
        return next;
      }
      return g;
    });
    setGroups(updated);
    localStorage.setItem('chatzz_groups', JSON.stringify(updated));
    setActiveGroup((prev) => (prev && prev.id === groupId ? { ...prev, isMuted: nowMuted } : prev));
    showToast(
      nowMuted ? 'Grup Dibisukan' : 'Notifikasi Grup Aktif',
      nowMuted ? 'Notifikasi untuk grup ini dibisukan.' : 'Notifikasi grup diaktifkan kembali.'
    );
  };

  // Toggle Archive Contact
  const handleToggleArchiveContact = (pin: string) => {
    let wasArchived = false;
    const updated = contacts.map((c) => {
      if (c.pin === pin) {
        wasArchived = !!c.isArchived;
        const next = { ...c, isArchived: !c.isArchived };
        dbPut('contacts', next).catch(() => {});
        if (supabaseUserId) void syncContactToCloud(supabaseUserId, myPin, next);
        return next;
      }
      return c;
    });
    setContacts(updated);
    localStorage.setItem('chatzz_user_contacts', JSON.stringify(updated));
    trackVaultChange('contacts', 'update', pin);
    if (!wasArchived && activeContactPin === pin) {
      setActiveContactPin(null);
    }
    showToast(
      !wasArchived ? 'Obrolan Diarsipkan' : 'Kembali dari Arsip',
      !wasArchived ? 'Kontak dipindahkan ke tab Arsip.' : 'Kontak tampil di daftar utama.'
    );
  };

  // Mark Contact Unread (sets last incoming msg back to 'S' so unread badge renders immediately)
  const handleMarkUnreadContact = (pin: string) => {
    const key = `chatzz_msg_${[myPin, pin].sort().join('_')}`;
    try {
      const msgs: Message[] = JSON.parse(localStorage.getItem(key) || '[]');
      let updatedFlag = false;
      for (let i = msgs.length - 1; i >= 0; i--) {
        if (msgs[i].sender === pin) {
          msgs[i].status = 'S';
          updatedFlag = true;
          break;
        }
      }
      if (updatedFlag) {
        localStorage.setItem(key, JSON.stringify(msgs));
        bumpChatSync();
        showToast('Ditandai Belum Dibaca', 'Lencana belum dibaca diaktifkan.');
      } else {
        showToast('Belum Ada Pesan Masuk', 'Belum ada pesan dari kontak ini untuk ditandai.');
      }
    } catch {}
  };

  // Mark All Conversations & Groups Read
  const handleMarkAllRead = () => {
    contacts.forEach((c) => {
      const key = `chatzz_msg_${[myPin, c.pin].sort().join('_')}`;
      try {
        const msgs: Message[] = JSON.parse(localStorage.getItem(key) || '[]');
        let changed = false;
        const next = msgs.map((m) => {
          if (m.sender === c.pin && m.status !== 'R') {
            changed = true;
            return { ...m, status: 'R' as const };
          }
          return m;
        });
        if (changed) {
          localStorage.setItem(key, JSON.stringify(next));
          sendReadACK(c.pin);
        }
      } catch {}
    });

    groups.forEach((g) => {
      const key = `chatzz_group_msg_${g.id}`;
      try {
        const msgs: Message[] = JSON.parse(localStorage.getItem(key) || '[]');
        let changed = false;
        const next = msgs.map((m) => {
          if (m.sender !== myPin && m.status !== 'R') {
            changed = true;
            return { ...m, status: 'R' as const };
          }
          return m;
        });
        if (changed) {
          localStorage.setItem(key, JSON.stringify(next));
          sendGroupReadACK(g.id);
        }
      } catch {}
    });

    const clearedContacts = contacts.map((c) => ({ ...c, unreadCount: 0 }));
    setContacts(clearedContacts);
    localStorage.setItem('chatzz_user_contacts', JSON.stringify(clearedContacts));
    bumpChatSync();
    showToast('Semua Dibaca', 'Semua pesan yang belum dibaca sudah ditandai terbaca.');
  };

  // Pin / Unpin message inside 1:1 or group conversation
  const handlePinChatMessage = (msg: Message | null) => {
    if (!activeContactPin) return;
    const convKey = [myPin, activeContactPin].sort().join('_');
    const pinInfo: PinnedMessageInfo | null = msg
      ? {
          id: msg.id || String(msg.timestamp),
          text: msg.text,
          sender: msg.sender,
          senderName: msg.sender === myPin ? myName : undefined,
          timestamp: msg.timestamp,
        }
      : null;
    setPinnedMap((prev) => {
      const next = { ...prev, [convKey]: pinInfo };
      try {
        localStorage.setItem('lumo_pinned_map', JSON.stringify(next));
      } catch {}
      return next;
    });
    showToast(msg ? 'Pesan Disematkan' : 'Sematkan Dilepas', msg ? 'Ditampilkan di banner atas chat.' : 'Banner pesan disematkan dihapus.');
  };

  const handlePinGroupMessage = (msg: Message | null) => {
    if (!activeGroup) return;
    const convKey = `grp_${activeGroup.id}`;
    const pinInfo: PinnedMessageInfo | null = msg
      ? {
          id: msg.id || String(msg.timestamp),
          text: msg.text,
          sender: msg.sender,
          senderName: msg.sender === myPin ? myName : msg.senderName,
          timestamp: msg.timestamp,
        }
      : null;
    setPinnedMap((prev) => {
      const next = { ...prev, [convKey]: pinInfo };
      try {
        localStorage.setItem('lumo_pinned_map', JSON.stringify(next));
      } catch {}
      return next;
    });
    showToast(msg ? 'Pesan Grup Disematkan' : 'Sematkan Dilepas', msg ? 'Pesan penting disematkan di atas grup.' : 'Banner disematkan dihapus.');
  };

  // Disappearing message timer per 1:1 chat
  const handleSetDisappearingTimer = (sec: DisappearingTimer) => {
    if (!activeContactPin) return;
    const convKey = [myPin, activeContactPin].sort().join('_');
    setDisappearingMap((prev) => {
      const next = { ...prev, [convKey]: sec };
      try {
        localStorage.setItem('lumo_disappearing_map', JSON.stringify(next));
      } catch {}
      return next;
    });
    const labels: Record<DisappearingTimer, string> = {
      0: 'Mati',
      30: '30 Detik',
      300: '5 Menit',
      86400: '24 Jam',
    };
    showToast('Pesan Sementara', sec === 0 ? 'Mode pesan sementara dimatikan.' : `Pesan baru hilang otomatis setelah ${labels[sec]}.`);
  };

  // Save Nickname / Save New Contact Custom Name freely like WhatsApp
  const handleSaveNickname = (pin: string, newNickname: string) => {
    const clean = newNickname.trim();
    const exists = contacts.some((c) => c.pin === pin);
    let updated: Contact[];
    if (exists) {
      updated = contacts.map((c) => {
        if (c.pin === pin) {
          const next = { ...c, customNickname: clean };
          dbPut('contacts', next).catch(() => {});
          return next;
        }
        return c;
      });
      trackVaultChange('contacts', 'update', pin);
    } else {
      const newContact: Contact = {
        pin,
        name: clean || `User_${pin.substring(2, 6)}`,
        customNickname: clean,
        lastActivity: Date.now(),
        isBlocked: false,
      };
      updated = [...contacts, newContact];
      dbPut('contacts', newContact).catch(() => {});
      trackVaultChange('contacts', 'create', pin);
    }
    setContacts(updated);
    localStorage.setItem('chatzz_user_contacts', JSON.stringify(updated));
    showToast(
      'Nama Kontak Disimpan',
      clean ? `Kontak disimpan sebagai "${clean}".` : 'Menggunakan nama profil asli kontak.'
    );
  };

  // Open WhatsApp-style rename modal from group members, public chat, or active chat
  const handleOpenSaveOrRenameModal = (pin: string, suggestedName?: string) => {
    if (!pin || pin === myPin) {
      showToast('Info ID', 'Itu adalah ID Lyinqi Chat kamu sendiri.');
      return;
    }
    const existing = contacts.find((c) => c.pin === pin);
    if (!existing) {
      const created: Contact = {
        pin,
        name: suggestedName || `User_${pin.substring(2, 6)}`,
        customNickname: '',
        lastActivity: Date.now(),
        isBlocked: false,
      };
      const updated = [...contacts, created];
      setContacts(updated);
      localStorage.setItem('chatzz_user_contacts', JSON.stringify(updated));
      dbPut('contacts', created).catch(() => {});
      trackVaultChange('contacts', 'create', pin);
      setEditingContact({ pin, current: suggestedName || '', originalName: created.name });
      return;
    }
    setEditingContact({
      pin,
      current: existing.customNickname || existing.name,
      originalName: existing.name,
    });
  };

  // Forward a message to multiple selected contacts and/or groups
  const handleForwardMessage = (text: string, targetPins: string[], targetGroupIds: string[]) => {
    const nowBase = Date.now();
    let count = 0;

    targetPins.forEach((pin, idx) => {
      const ts = nowBase + idx;
      const timeStr = new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const convKey = [myPin, pin].sort().join('_');
      const msgId = `msg_fwd_${ts}_${Math.random().toString(36).slice(2, 6)}`;
      const newMsg: Message = { id: msgId, sender: myPin, text, time: timeStr, timestamp: ts, status: 'S' };
      const storageKey = `chatzz_msg_${convKey}`;
      const existingMsgs: Message[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
      existingMsgs.push(newMsg);
      localStorage.setItem(storageKey, JSON.stringify(existingMsgs));
      if (activeContactPin === pin) {
        setActiveMessages((prev) => [...prev, newMsg]);
      }

      const payload = { id: msgId, type: 'CHAT', sender: myPin, senderName: myName, text, time: timeStr, timestamp: ts };
      try {
        globalBcRef.current?.postMessage({ topic: 'inbox', targetPin: pin, data: payload });
      } catch {}
      if (mqttClientRef.current?.connected) {
        mqttClientRef.current.publish(`chatzz/user/${pin}/inbox`, JSON.stringify(payload), { qos: 1 });
        mqttClientRef.current.publish(`chatzz/mailbox/${pin}/msg_${ts}_${myPin}`, JSON.stringify(payload), { qos: 1, retain: true });
      }
      dbPut('messages', {
        id: msgId,
        conversationId: convKey,
        senderId: myPin,
        senderName: myName,
        text,
        timestamp: ts,
        status: 'S',
        payload: newMsg,
      }).catch(() => {});
      count++;
    });

    targetGroupIds.forEach((gid, idx) => {
      const grp = groups.find((g) => g.id === gid);
      if (!grp) return;
      const ts = nowBase + targetPins.length + idx;
      const timeStr = new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const msgId = `msg_gfwd_${ts}_${Math.random().toString(36).slice(2, 6)}`;
      const newMsg: Message = { id: msgId, sender: myPin, senderName: myName, groupId: gid, text, time: timeStr, timestamp: ts, status: 'S' };
      const storageKey = `chatzz_group_msg_${gid}`;
      const existingMsgs: Message[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
      existingMsgs.push(newMsg);
      localStorage.setItem(storageKey, JSON.stringify(existingMsgs));
      if (activeGroup?.id === gid) {
        setActiveGroupMessages((prev) => [...prev, newMsg]);
      }

      const payload = { id: msgId, type: 'GROUP_CHAT', groupId: gid, groupName: grp.name, sender: myPin, senderName: myName, text, time: timeStr, timestamp: ts };
      try {
        globalBcRef.current?.postMessage({ topic: 'group', groupId: gid, data: payload });
      } catch {}
      if (mqttClientRef.current?.connected) {
        mqttClientRef.current.publish(`chatzz/group/${gid}/room`, JSON.stringify(payload), { qos: 1 });
        grp.members.forEach((mPin) => {
          if (mPin !== myPin) {
            mqttClientRef.current?.publish(`chatzz/mailbox/${mPin}/grp_${gid}_${ts}`, JSON.stringify(payload), { qos: 1, retain: true });
          }
        });
      }
      dbPut('messages', {
        id: msgId,
        conversationId: `group_${gid}`,
        senderId: myPin,
        senderName: myName,
        text,
        timestamp: ts,
        status: 'S',
        payload: newMsg,
      }).catch(() => {});
      count++;
    });

    bumpChatSync();
    showToast('Pesan Diteruskan', `Diteruskan ke ${count} tujuan.`);
  };

  // Save Profile & Photo
  const handleSaveProfile = (
    name: string,
    status: string,
    presence: Presence,
    shareOnline: boolean = true,
    nextAvatarUrl?: string
  ) => {
    setMyName(name);
    setMyStatus(status);
    setMyPresence(presence);
    setShareOnlineStatus(shareOnline);
    localStorage.setItem('chatzz_user_name', name);
    localStorage.setItem('chatzz_user_status', status);
    localStorage.setItem('chatzz_user_presence', presence);
    localStorage.setItem('chatzz_share_online', shareOnline ? 'true' : 'false');

    const resolvedAvatarUrl = nextAvatarUrl !== undefined ? nextAvatarUrl : myAvatarUrl;
    if (nextAvatarUrl !== undefined) {
      setMyAvatarUrl(nextAvatarUrl);
      if (nextAvatarUrl) {
        localStorage.setItem('chatzz_avatar_url', nextAvatarUrl);
      } else {
        localStorage.removeItem('chatzz_avatar_url');
      }
    }

    publishUpdatedProfilePresence(name, resolvedAvatarUrl);

    if (supabaseSession?.user) {
      const client = getSupabaseClient();
      if (client) {
        const cloudAvatar =
          resolvedAvatarUrl && resolvedAvatarUrl.length <= 250000 ? resolvedAvatarUrl : undefined;
        void client
          .from('profiles')
          .update({
            full_name: name,
            ...(cloudAvatar !== undefined ? { avatar_url: cloudAvatar } : {}),
            updated_at: new Date().toISOString(),
          })
          .eq('id', supabaseSession.user.id);
      }
    }

    setIsProfileModalOpen(false);
    showToast('Profil Disimpan', 'Profil dan foto berhasil diperbarui.');
  };

  const handleContinueWithGoogle = async () => {
    setAuthErrorMsg('');
    setAuthSessionNotice('');
    try {
      setIsGoogleAuthBusy(true);
      await signInWithGoogle();
    } catch (err: any) {
      setIsGoogleAuthBusy(false);
      setAuthErrorMsg(err?.message || 'Gagal memulai autentikasi Google.');
    }
  };

  const handleRequestSignOut = () => {
    setIsToolsModalOpen(false);
    setIsProfileModalOpen(false);
    setIsLogoutConfirmOpen(true);
  };

  const confirmSignOutGoogle = async () => {
    setIsLogoutConfirmOpen(false);
    manualSignOutRef.current = true;
    setAuthErrorMsg('');
    setAuthSessionNotice('');
    if (mqttClientRef.current) {
      mqttClientRef.current.end(true);
      mqttClientRef.current = null;
    }
    await signOutGoogle();
    setSupabaseSession(null);
    setGoogleProfile(null);
    setVaultSession(null);
    showToast('Keluar Berhasil', 'Anda keluar dari akun Google. Riwayat obrolan lokal tetap tersimpan.');
  };

  // Create Group Room
  const handleCreateGroup = (name: string, memberPins: string[]) => {
    const newGroup: GroupRoom = {
      id: `GRP_${Date.now()}`,
      name,
      members: [myPin, ...memberPins],
      createdAt: Date.now(),
      creatorPin: myPin,
    };
    const updated = [...groups, newGroup];
    setGroups(updated);
    localStorage.setItem('chatzz_groups', JSON.stringify(updated));
    if (supabaseUserId) void syncGroupToCloud(supabaseUserId, newGroup);

    const sb = getSupabaseClient();
    memberPins.forEach((targetPin) => {
      const invitePayload = {
        type: 'GROUP_INVITE',
        group: newGroup,
        invitedBy: myPin,
        timestamp: Date.now(),
      };
      if (mqttClientRef.current?.connected) {
        mqttClientRef.current.subscribe(`chatzz/group/${newGroup.id}/room`, { qos: 1 });
        mqttClientRef.current?.publish(
          `chatzz/user/${targetPin}/inbox`,
          JSON.stringify(invitePayload),
          { qos: 1 }
        );
        mqttClientRef.current?.publish(
          `chatzz/mailbox/${targetPin}/invite_${newGroup.id}`,
          JSON.stringify(invitePayload),
          { qos: 1, retain: true }
        );
      }
      if (sb && supabaseUserId) {
        void sb.channel(`lumo:inbox:${targetPin}`).send({
          type: 'broadcast',
          event: 'lumo_signal',
          payload: invitePayload,
        });
        void enqueuePendingDelivery(supabaseUserId, myPin, targetPin, 'GROUP_INVITE', invitePayload);
      }
    });

    showToast('Grup Dibuat', `Grup ${name} berhasil dibuat dengan ${memberPins.length} anggota.`);
    setActiveContactPin(null);
    setActiveGroup(newGroup);
    setActiveGroupMessages([]);
  };

  // Group Chat Message Actions
  const handleSendGroupMessage = (text: string, caption?: string, replyTo?: MessageReply) => {
    if (!activeGroup) return;
    const now = Date.now();
    const msgId = `msg_grp_${activeGroup.id}_${now}_${Math.random().toString(36).slice(2, 7)}`;
    const timeStr = new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const newMsg: Message = {
      id: msgId,
      sender: myPin,
      senderName: myName,
      groupId: activeGroup.id,
      text,
      caption,
      replyTo,
      time: timeStr,
      timestamp: now,
      status: 'S',
    };

    const storageKey = `chatzz_group_msg_${activeGroup.id}`;
    const msgs: Message[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
    msgs.push(newMsg);
    localStorage.setItem(storageKey, JSON.stringify(msgs));
    setActiveGroupMessages((prev) => [...prev, newMsg]);

    const payload = {
      id: msgId,
      type: 'GROUP_CHAT',
      groupId: activeGroup.id,
      groupName: activeGroup.name,
      sender: myPin,
      senderName: myName,
      text,
      caption,
      replyTo,
      time: timeStr,
      timestamp: now,
    };

    if (mqttClientRef.current?.connected) {
      mqttClientRef.current.publish(`chatzz/group/${activeGroup.id}/room`, JSON.stringify(payload), {
        qos: 1,
      });

      // Retained mailbox for offline delivery to all group members
      activeGroup.members.forEach((memberPin) => {
        if (memberPin !== myPin) {
          mqttClientRef.current?.publish(
            `chatzz/mailbox/${memberPin}/grp_${activeGroup.id}_${now}`,
            JSON.stringify(payload),
            { qos: 1, retain: true }
          );
        }
      });
    }

    const sb = getSupabaseClient();
    activeGroup.members.forEach((memberPin) => {
      if (memberPin === myPin) return;
      if (sb) {
        void sb.channel(`lumo:inbox:${memberPin}`).send({
          type: 'broadcast',
          event: 'lumo_signal',
          payload,
        });
      }
      if (supabaseUserId) {
        void enqueuePendingDelivery(supabaseUserId, myPin, memberPin, 'GROUP_CHAT', payload);
        void dispatchPushNotification({
          recipientPin: memberPin,
          senderPin: myPin,
          senderName: `[${activeGroup.name}] ${myName}`,
          eventType: 'GROUP_CHAT',
          body: caption || text,
          groupId: activeGroup.id,
          timestamp: now,
        });
      }
    });

    try {
      globalBcRef.current?.postMessage({ topic: 'group', groupId: activeGroup.id, data: payload });
    } catch {}

    bumpChatSync();

    // Persist to LocalVault IndexedDB & Cloud
    dbPut('messages', {
      id: msgId,
      conversationId: `group_${activeGroup.id}`,
      senderId: myPin,
      senderName: myName,
      text,
      timestamp: now,
      status: 'S',
      payload: newMsg,
    }).catch(() => {});
    if (supabaseUserId) {
      void syncMessageToCloud(supabaseUserId, storageKey, newMsg, {
        senderPin: myPin,
        groupId: activeGroup.id,
      });
    }
    trackVaultChange('messages', 'create', msgId);
  };

  const handleSendGroupTypingStatus = (isTyping: boolean) => {
    if (!activeGroup) return;
    const payload = {
      type: 'GROUP_TYPING',
      groupId: activeGroup.id,
      sender: myPin,
      senderName: myName,
      isTyping,
      timestamp: Date.now(),
    };
    if (mqttClientRef.current?.connected) {
      mqttClientRef.current.publish(`chatzz/group/${activeGroup.id}/room`, JSON.stringify(payload), {
        qos: 0,
      });
    }
    try {
      globalBcRef.current?.postMessage({ topic: 'group', groupId: activeGroup.id, data: payload });
    } catch {}
  };

  const handleVoteGroupPoll = (msgTimestamp: number, pollId: string, optionId: string) => {
    if (!activeGroup) return;
    const storageKey = `chatzz_group_msg_${activeGroup.id}`;
    let msgs: Message[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
    let changed = false;
    msgs = msgs.map((m) => {
      if (m.timestamp === msgTimestamp) {
        const parsed = parsePollMessage(m.text);
        if (parsed && parsed.id === pollId) {
          changed = true;
          const already = parsed.options.find((o) => o.id === optionId)?.votes.includes(myPin);
          const nextPoll: PollData = {
            ...parsed,
            options: parsed.options.map((opt) => {
              if (opt.id === optionId) {
                return {
                  ...opt,
                  votes: already ? opt.votes.filter((v) => v !== myPin) : [...opt.votes, myPin],
                };
              }
              if (!parsed.allowMultiple) {
                return { ...opt, votes: opt.votes.filter((v) => v !== myPin) };
              }
              return opt;
            }),
          };
          return { ...m, text: `[POLL]:${JSON.stringify(nextPoll)}` };
        }
      }
      return m;
    });

    if (changed) {
      localStorage.setItem(storageKey, JSON.stringify(msgs));
      setActiveGroupMessages(msgs);
      bumpChatSync();
      const votePayload = {
        type: 'GROUP_POLL_VOTE',
        groupId: activeGroup.id,
        messageTimestamp: msgTimestamp,
        pollId,
        optionId,
        voterPin: myPin,
        timestamp: Date.now(),
      };
      if (mqttClientRef.current?.connected) {
        mqttClientRef.current.publish(`chatzz/group/${activeGroup.id}/room`, JSON.stringify(votePayload), {
          qos: 1,
        });
      }
      try {
        globalBcRef.current?.postMessage({ topic: 'group', groupId: activeGroup.id, data: votePayload });
      } catch {}
    }
  };

  const handleGroupToggleStar = (timestamp: number) => {
    if (!activeGroup) return;
    const storageKey = `chatzz_group_msg_${activeGroup.id}`;
    const msgs: Message[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
    let isNowStarred = false;

    const updated = msgs.map((m) => {
      if (m.timestamp === timestamp) {
        isNowStarred = !m.isStarred;
        return { ...m, isStarred: isNowStarred };
      }
      return m;
    });

    localStorage.setItem(storageKey, JSON.stringify(updated));
    setActiveGroupMessages(updated);
    showToast(
      isNowStarred ? 'Pesan Berbintang' : 'Bintang Dihapus',
      isNowStarred ? 'Pesan disimpan di pesan berbintang.' : 'Tanda bintang dihapus.'
    );
  };

  const handleGroupToggleReaction = (timestamp: number, emoji: string) => {
    if (!activeGroup) return;
    const storageKey = `chatzz_group_msg_${activeGroup.id}`;
    let msgs: Message[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
    let updated = false;

    msgs = msgs.map((m) => {
      if (m.timestamp === timestamp) {
        updated = true;
        const currentReactions: Record<string, string[]> = m.reactions ? { ...m.reactions } : {};
        const userList = currentReactions[emoji] ? [...currentReactions[emoji]] : [];

        if (userList.includes(myPin)) {
          currentReactions[emoji] = userList.filter((p) => p !== myPin);
        } else {
          currentReactions[emoji] = [...userList, myPin];
        }
        return { ...m, reactions: currentReactions };
      }
      return m;
    });

    if (updated) {
      localStorage.setItem(storageKey, JSON.stringify(msgs));
      setActiveGroupMessages(msgs);

      if (mqttClientRef.current?.connected) {
        mqttClientRef.current.publish(
          `chatzz/group/${activeGroup.id}/room`,
          JSON.stringify({
            type: 'GROUP_REACTION',
            groupId: activeGroup.id,
            sender: myPin,
            messageTimestamp: timestamp,
            emoji,
          }),
          { qos: 1 }
        );
      }
    }
  };

  const handleGroupEditMessage = (timestamp: number, newText: string) => {
    if (!activeGroup) return;
    const storageKey = `chatzz_group_msg_${activeGroup.id}`;
    let msgs: Message[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
    msgs = msgs.map((m) =>
      m.timestamp === timestamp ? { ...m, text: newText, isEdited: true, editedAt: Date.now() } : m
    );
    localStorage.setItem(storageKey, JSON.stringify(msgs));
    setActiveGroupMessages(msgs);

    if (mqttClientRef.current?.connected) {
      mqttClientRef.current.publish(
        `chatzz/group/${activeGroup.id}/room`,
        JSON.stringify({
          type: 'GROUP_EDIT_MSG',
          groupId: activeGroup.id,
          sender: myPin,
          messageTimestamp: timestamp,
          newText,
        }),
        { qos: 1 }
      );
    }
    showToast('Pesan Diperbarui', 'Pesan grup berhasil diedit.');
  };

  const handleGroupDeleteMessageForEveryone = (timestamp: number) => {
    if (!activeGroup) return;
    const storageKey = `chatzz_group_msg_${activeGroup.id}`;
    let msgs: Message[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
    msgs = msgs.map((m) =>
      m.timestamp === timestamp ? { ...m, deletedForEveryone: true } : m
    );
    localStorage.setItem(storageKey, JSON.stringify(msgs));
    setActiveGroupMessages(msgs);

    if (mqttClientRef.current?.connected) {
      mqttClientRef.current.publish(
        `chatzz/group/${activeGroup.id}/room`,
        JSON.stringify({
          type: 'GROUP_DELETE_MSG',
          groupId: activeGroup.id,
          sender: myPin,
          messageTimestamp: timestamp,
        }),
        { qos: 1 }
      );
    }
    showToast('Pesan Ditarik', 'Pesan grup ditarik untuk semua anggota.');
  };

  const handleGroupDeleteMessageForMe = (timestamp: number) => {
    if (!activeGroup) return;
    const grpId = activeGroup.id;
    const convId = `group_${grpId}`;
    const storageKey = `chatzz_group_msg_${grpId}`;
    let msgs: Message[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
    msgs = msgs.filter((m) => m.timestamp !== timestamp);
    localStorage.setItem(storageKey, JSON.stringify(msgs));
    setActiveGroupMessages(msgs);
    dbGetAll<any>('messages')
      .then((all) =>
        Promise.all(
          all
            .filter((vm) => vm.conversationId === convId && vm.timestamp === timestamp)
            .map((vm) => dbDelete('messages', vm.id))
        )
      )
      .catch(() => {});
    bumpChatSync();
    showToast('Pesan Dihapus', 'Pesan grup dihapus dari riwayat lokal.');
  };

  const handleClearGroupHistory = () => {
    if (!activeGroup) return;
    const grpId = activeGroup.id;
    const convId = `group_${grpId}`;
    localStorage.removeItem(`chatzz_group_msg_${grpId}`);
    setActiveGroupMessages([]);
    setPinnedMap((prev) => {
      if (!prev[`grp_${grpId}`]) return prev;
      const next = { ...prev };
      delete next[`grp_${grpId}`];
      try {
        localStorage.setItem('lumo_pinned_map', JSON.stringify(next));
      } catch {}
      return next;
    });
    dbGetAll<any>('messages')
      .then((all) =>
        Promise.all(
          all.filter((vm) => vm.conversationId === convId).map((vm) => dbDelete('messages', vm.id))
        )
      )
      .catch(() => {});
    bumpChatSync();
    showToast('Riwayat Grup Dikosongkan', 'Semua pesan di grup ini telah dibersihkan.');
  };

  const handleUpdateGroupName = (groupId: string, newName: string) => {
    const updated = groups.map((g) => (g.id === groupId ? { ...g, name: newName } : g));
    setGroups(updated);
    localStorage.setItem('chatzz_groups', JSON.stringify(updated));
    if (activeGroup && activeGroup.id === groupId) {
      setActiveGroup({ ...activeGroup, name: newName });
    }
    if (mqttClientRef.current?.connected) {
      mqttClientRef.current.publish(
        `chatzz/group/${groupId}/room`,
        JSON.stringify({ type: 'GROUP_NAME_UPDATE', groupId, newName }),
        { qos: 1 }
      );
    }
    showToast('Nama Grup Diperbarui', `Nama grup diubah menjadi ${newName}.`);
  };

  const handleAddMembersToGroup = (groupId: string, newPins: string[]) => {
    const existingGroup = groups.find((g) => g.id === groupId);
    if (!existingGroup) return;

    const newMembers = Array.from(new Set([...existingGroup.members, ...newPins]));
    const updatedGroup: GroupRoom = { ...existingGroup, members: newMembers };
    const updated = groups.map((g) => (g.id === groupId ? updatedGroup : g));

    setGroups(updated);
    localStorage.setItem('chatzz_groups', JSON.stringify(updated));

    if (activeGroup && activeGroup.id === groupId) {
      setActiveGroup(updatedGroup);
    }
    if (mqttClientRef.current?.connected) {
      mqttClientRef.current.publish(
        `chatzz/group/${groupId}/room`,
        JSON.stringify({ type: 'GROUP_MEMBER_UPDATE', groupId, members: updatedGroup.members }),
        { qos: 1 }
      );
      newPins.forEach((pin) => {
        const invitePayload = {
          type: 'GROUP_INVITE',
          group: updatedGroup,
          invitedBy: myPin,
          timestamp: Date.now(),
        };
        mqttClientRef.current?.publish(`chatzz/user/${pin}/inbox`, JSON.stringify(invitePayload), {
          qos: 1,
        });
        mqttClientRef.current?.publish(
          `chatzz/mailbox/${pin}/invite_${groupId}`,
          JSON.stringify(invitePayload),
          { qos: 1, retain: true }
        );
      });
    }
    showToast('Anggota Ditambahkan', `${newPins.length} anggota baru berhasil ditambahkan.`);
  };

  const handleRemoveMemberFromGroup = (groupId: string, pinToRemove: string) => {
    const updated = groups.map((g) => {
      if (g.id === groupId) {
        return { ...g, members: g.members.filter((p) => p !== pinToRemove) };
      }
      return g;
    });
    setGroups(updated);
    localStorage.setItem('chatzz_groups', JSON.stringify(updated));
    if (activeGroup && activeGroup.id === groupId) {
      setActiveGroup({ ...activeGroup, members: activeGroup.members.filter((p) => p !== pinToRemove) });
    }
    if (mqttClientRef.current?.connected) {
      mqttClientRef.current.publish(
        `chatzz/group/${groupId}/room`,
        JSON.stringify({
          type: 'GROUP_MEMBER_UPDATE',
          groupId,
          members: updated.find((g) => g.id === groupId)?.members || [],
        }),
        { qos: 1 }
      );
    }
    showToast('Anggota Dikeluarkan', `PIN ${pinToRemove} telah dikeluarkan dari grup.`);
  };

  const handleLeaveGroup = (groupId: string) => {
    const updated = groups.filter((g) => g.id !== groupId);
    setGroups(updated);
    localStorage.setItem('chatzz_groups', JSON.stringify(updated));
    if (supabaseUserId) void deleteGroupFromCloud(supabaseUserId, groupId);
    if (activeGroup && activeGroup.id === groupId) {
      setActiveGroup(null);
      setActiveGroupMessages([]);
    }
    showToast('Keluar dari Grup', 'Kamu telah keluar dari grup.');
  };

  // Open 1-on-1 Contact Chat (mutually exclusive with group chat, marks incoming read + sends ACK_READ)
  const handleSelectContact = useCallback(
    (contact: Contact) => {
      setActiveGroup(null);
      setActiveGroupMessages([]);
      setActiveContactPin(contact.pin);
      setIsPartnerTyping(false);
      markConversationAsRead(contact.pin);
      if (mqttClientRef.current?.connected && stateRef.current.myPin) {
        mqttClientRef.current.publish(
          `chatzz/user/${contact.pin}/inbox`,
          JSON.stringify({
            type: 'PRESENCE_PING',
            sender: stateRef.current.myPin,
            name: stateRef.current.myName,
            avatarUrl: stateRef.current.myAvatarUrl || undefined,
            timestamp: Date.now(),
          }),
          { qos: 0 }
        );
      }
    },
    [markConversationAsRead]
  );

  // Open or auto-add a Shared Contact Card PIN and switch directly to that 1:1 chat
  const handleOpenOrAddPin = useCallback(
    (pin: string, name?: string) => {
      if (!pin || pin === myPin) {
        showToast('Info ID', 'Itu adalah ID Lyinqi Chat kamu sendiri.');
        return;
      }
      const existing = contacts.find((c) => c.pin === pin);
      if (existing) {
        handleSelectContact(existing);
        return;
      }
      const newContact: Contact = {
        pin,
        name: name || `User_${pin.substring(2, 6)}`,
        customNickname: '',
        lastActivity: Date.now(),
        isBlocked: false,
      };
      const updated = [...contacts, newContact];
      setContacts(updated);
      localStorage.setItem('chatzz_user_contacts', JSON.stringify(updated));
      dbPut('contacts', newContact).catch(() => {});
      trackVaultChange('contacts', 'create', pin);
      showToast('Kontak Ditambahkan', `${newContact.name} (${pin}) disimpan.`);
      handleSelectContact(newContact);
    },
    [contacts, myPin, handleSelectContact, showToast]
  );

  // Open Group Chat (mutually exclusive with 1-on-1 contact chat, broadcasts GROUP_ACK_READ)
  const handleSelectGroup = useCallback(
    (group: GroupRoom) => {
      setActiveContactPin(null);
      setIsPartnerTyping(false);
      setActiveGroup(group);
      try {
        const groupMsgs: Message[] = JSON.parse(
          localStorage.getItem(`chatzz_group_msg_${group.id}`) || '[]'
        );
        setActiveGroupMessages(groupMsgs);
      } catch {
        setActiveGroupMessages([]);
      }
      sendGroupReadACK(group.id);
    },
    [sendGroupReadACK]
  );

  const navAndBackRef = useRef({
    handleOpenOrAddPin,
    handleSelectGroup,
    isGlobalOpen,
    isBrowserOpen,
    activeContactPin,
    activeGroup,
    hasModalOpen:
      isAddModalOpen ||
      isProfileModalOpen ||
      isStoryModalOpen ||
      isScheduleModalOpen ||
      isToolsModalOpen ||
      isDebugModalOpen ||
      isQrScannerOpen ||
      isBroadcastModalOpen ||
      isGroupModalOpen ||
      isNowPlayingModalOpen ||
      isAvatarPickerOpen ||
      isSoundModalOpen ||
      isStatsModalOpen ||
      isDeviceTransferOpen ||
      isEncryptedBackupOpen ||
      !!contactToDelete ||
      isClearCacheConfirmOpen ||
      !!viewingStory ||
      !!editingContact ||
      !!recoveryKeyDisplay ||
      isSettingUpPasscode,
    closeModals: () => {
      setIsAddModalOpen(false);
      setIsProfileModalOpen(false);
      setIsStoryModalOpen(false);
      setIsScheduleModalOpen(false);
      setIsToolsModalOpen(false);
      setIsDebugModalOpen(false);
      setIsQrScannerOpen(false);
      setIsBroadcastModalOpen(false);
      setIsGroupModalOpen(false);
      setIsNowPlayingModalOpen(false);
      setIsAvatarPickerOpen(false);
      setIsSoundModalOpen(false);
      setIsStatsModalOpen(false);
      setIsDeviceTransferOpen(false);
      setIsEncryptedBackupOpen(false);
      setContactToDelete(null);
      setIsClearCacheConfirmOpen(false);
      setViewingStory(null);
      setEditingContact(null);
      setRecoveryKeyDisplay(null);
      setIsSettingUpPasscode(false);
    },
  });
  navAndBackRef.current = {
    handleOpenOrAddPin,
    handleSelectGroup,
    isGlobalOpen,
    isBrowserOpen,
    activeContactPin,
    activeGroup,
    hasModalOpen:
      isAddModalOpen ||
      isProfileModalOpen ||
      isStoryModalOpen ||
      isScheduleModalOpen ||
      isToolsModalOpen ||
      isDebugModalOpen ||
      isQrScannerOpen ||
      isBroadcastModalOpen ||
      isGroupModalOpen ||
      isNowPlayingModalOpen ||
      isAvatarPickerOpen ||
      isSoundModalOpen ||
      isStatsModalOpen ||
      isDeviceTransferOpen ||
      isEncryptedBackupOpen ||
      !!contactToDelete ||
      isClearCacheConfirmOpen ||
      !!viewingStory ||
      !!editingContact ||
      !!recoveryKeyDisplay ||
      isSettingUpPasscode,
    closeModals: () => {
      setIsAddModalOpen(false);
      setIsProfileModalOpen(false);
      setIsStoryModalOpen(false);
      setIsScheduleModalOpen(false);
      setIsToolsModalOpen(false);
      setIsDebugModalOpen(false);
      setIsQrScannerOpen(false);
      setIsBroadcastModalOpen(false);
      setIsGroupModalOpen(false);
      setIsNowPlayingModalOpen(false);
      setIsAvatarPickerOpen(false);
      setIsSoundModalOpen(false);
      setIsStatsModalOpen(false);
      setIsDeviceTransferOpen(false);
      setIsEncryptedBackupOpen(false);
      setContactToDelete(null);
      setIsClearCacheConfirmOpen(false);
      setViewingStory(null);
      setEditingContact(null);
      setRecoveryKeyDisplay(null);
      setIsSettingUpPasscode(false);
    },
  };

  // Initialize Native/Web Notifications, Notification-Tap Deep Linking, and Android Hardware Back Button
  useEffect(() => {
    initNotifications().catch(() => {});

    const handleOpenFromNotif = (ev: Event) => {
      const detail = (ev as CustomEvent<{ pin?: string; groupId?: string }>).detail;
      if (!detail) return;
      if (detail.groupId) {
        const targetGroup = stateRef.current.groups.find((g) => g.id === detail.groupId);
        if (targetGroup) {
          setIsGlobalOpen(false);
          navAndBackRef.current.handleSelectGroup(targetGroup);
        }
      } else if (detail.pin) {
        setIsGlobalOpen(false);
        navAndBackRef.current.handleOpenOrAddPin(detail.pin);
      }
    };
    window.addEventListener('lumo-open-chat', handleOpenFromNotif);

    const handlePushStateEvent = (ev: Event) => {
      const next = (ev as CustomEvent<PushRegistrationState>).detail;
      if (next) setPushState(next);
    };
    window.addEventListener('lumo-push-state', handlePushStateEvent);

    let backHandle: { remove: () => Promise<void> } | null = null;
    let disposed = false;
    try {
      CapacitorApp.addListener('backButton', () => {
        const nav = navAndBackRef.current;
        if (nav.isBrowserOpen) {
          if (browserBackHandlerRef.current) {
            browserBackHandlerRef.current();
          } else {
            setIsBrowserOpen(false);
          }
          return;
        }
        if (nav.hasModalOpen) {
          nav.closeModals();
          return;
        }
        if (nav.isGlobalOpen) {
          setIsGlobalOpen(false);
          return;
        }
        if (nav.activeGroup) {
          setActiveGroup(null);
          setActiveGroupMessages([]);
          return;
        }
        if (nav.activeContactPin) {
          setActiveContactPin(null);
          setIsPartnerTyping(false);
          return;
        }
        CapacitorApp.minimizeApp().catch(() => {});
      }).then((h) => {
        if (disposed) {
          h.remove().catch(() => {});
        } else {
          backHandle = h;
        }
      });
    } catch {}

    return () => {
      disposed = true;
      window.removeEventListener('lumo-open-chat', handleOpenFromNotif);
      window.removeEventListener('lumo-push-state', handlePushStateEvent);
      backHandle?.remove().catch(() => {});
    };
  }, []);

  // Block Contact
  const handleToggleBlock = () => {
    if (!activeContactPin) return;
    const updated = contacts.map((c) => {
      if (c.pin === activeContactPin) {
        const nextBlocked = !c.isBlocked;
        showToast(
          nextBlocked ? 'Kontak Diblokir' : 'Blokir Dibuka',
          `Kontak ${c.customNickname || c.name} ${nextBlocked ? 'diblokir.' : 'dibuka.'}`
        );
        return { ...c, isBlocked: nextBlocked };
      }
      return c;
    });
    setContacts(updated);
    localStorage.setItem('chatzz_user_contacts', JSON.stringify(updated));
  };

  // Send Message (supports replies, quotes, disappearing timer & instant BroadcastChannel + MQTT)
  const handleSendMessage = (
    text: string,
    isBroadcast = false,
    caption?: string,
    replyTo?: any
  ) => {
    if (!activeContactPin) return;
    const now = Date.now();
    const msgId = `msg_${now}_${Math.random().toString(36).slice(2, 7)}`;
    const timeStr = new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const convKey = [myPin, activeContactPin].sort().join('_');
    const disTimer = disappearingMap[convKey] || 0;
    const expiresAt = disTimer > 0 ? now + disTimer * 1000 : undefined;

    const targetContact = contacts.find((c) => c.pin === activeContactPin);
    const isBlocked = targetContact && targetContact.isBlocked;
    const messageStatus: 'S' | 'NS' = isBlocked ? 'NS' : 'S';

    const payload = {
      id: msgId,
      type: 'CHAT',
      sender: myPin,
      senderName: myName,
      text,
      caption,
      replyTo,
      time: timeStr,
      timestamp: now,
      expiresAt,
      isBroadcast,
    };

    const storageKey = `chatzz_msg_${convKey}`;
    const msgs: Message[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
    const newMsg: Message = {
      id: msgId,
      sender: myPin,
      text,
      caption,
      replyTo,
      time: timeStr,
      timestamp: now,
      expiresAt,
      isBroadcast,
      status: messageStatus,
    };
    msgs.push(newMsg);
    localStorage.setItem(storageKey, JSON.stringify(msgs));
    setActiveMessages((prev) => [...prev, newMsg]);

    if (!isBlocked) {
      try {
        globalBcRef.current?.postMessage({ topic: 'inbox', targetPin: activeContactPin, data: payload });
      } catch {}
    }

    if (!isBlocked) {
      const sb = getSupabaseClient();
      if (sb) {
        void sb.channel(`lumo:inbox:${activeContactPin}`).send({
          type: 'broadcast',
          event: 'lumo_signal',
          payload,
        });
      }
      if (supabaseUserId) {
        void enqueuePendingDelivery(supabaseUserId, myPin, activeContactPin, 'CHAT', payload);
        void dispatchPushNotification({
          recipientPin: activeContactPin,
          senderPin: myPin,
          senderName: myName,
          eventType: 'CHAT',
          body: caption || text,
          timestamp: now,
        });
      }

      if (mqttClientRef.current?.connected) {
        mqttClientRef.current.publish(`chatzz/user/${activeContactPin}/inbox`, JSON.stringify(payload), {
          qos: 1,
        });
        mqttClientRef.current.publish(
          `chatzz/mailbox/${activeContactPin}/msg_${now}_${myPin}`,
          JSON.stringify(payload),
          { qos: 1, retain: true }
        );
        mqttClientRef.current.publish(
          `chatzz/mailbox/${activeContactPin}/latest_${myPin}`,
          JSON.stringify(payload),
          { qos: 1, retain: true }
        );
      } else if (realtimeStatus !== 'connected') {
        try {
          const outbox = JSON.parse(localStorage.getItem('chatzz_pending_outbox') || '[]');
          outbox.push({ targetPin: activeContactPin, payload, now });
          localStorage.setItem('chatzz_pending_outbox', JSON.stringify(outbox));
          showToast('Tersimpan di Outbox', 'Pesan akan terkirim otomatis saat koneksi terhubung.');
        } catch {}
      }
    } else if (isBlocked) {
      showToast('Gagal', 'Kontak diblokir (NS).');
    }

    bumpChatSync();

    // Persist to LocalVault IndexedDB & Cloud
    dbPut('messages', {
      id: msgId,
      conversationId: convKey,
      senderId: myPin,
      senderName: myName,
      text,
      timestamp: now,
      status: messageStatus,
      payload: newMsg,
    }).catch(() => {});
    trackVaultChange('messages', 'create', msgId);
    if (supabaseUserId) {
      void syncMessageToCloud(supabaseUserId, storageKey, newMsg, {
        senderPin: myPin,
        recipientPin: activeContactPin,
      });
    }

    if (targetContact) {
      const nextContact = { ...targetContact, lastActivity: now };
      const updated = contacts.map((c) =>
        c.pin === activeContactPin ? nextContact : c
      );
      setContacts(updated);
      localStorage.setItem('chatzz_user_contacts', JSON.stringify(updated));
      if (supabaseUserId) void syncContactToCloud(supabaseUserId, myPin, nextContact);
    }
  };

  // Edit Sent Message
  const handleEditMessage = (timestamp: number, newText: string) => {
    if (!activeContactPin) return;
    const storageKey = `chatzz_msg_${[myPin, activeContactPin].sort().join('_')}`;
    let msgs: Message[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
    msgs = msgs.map((m) =>
      m.timestamp === timestamp ? { ...m, text: newText, isEdited: true, editedAt: Date.now() } : m
    );
    localStorage.setItem(storageKey, JSON.stringify(msgs));
    setActiveMessages(msgs);

    const payload = {
      type: 'EDIT_MSG',
      sender: myPin,
      messageTimestamp: timestamp,
      newText,
    };
    if (mqttClientRef.current?.connected) {
      mqttClientRef.current.publish(`chatzz/user/${activeContactPin}/inbox`, JSON.stringify(payload), {
        qos: 1,
      });
    }
    showToast('Pesan Diperbarui', 'Pesan berhasil diedit.');
  };

  // Delete message for everyone (Unsend)
  const handleDeleteMessageForEveryone = (timestamp: number) => {
    if (!activeContactPin) return;
    const storageKey = `chatzz_msg_${[myPin, activeContactPin].sort().join('_')}`;
    let msgs: Message[] = JSON.parse(localStorage.getItem(storageKey) || '[]');

    msgs = msgs.map((m) =>
      m.timestamp === timestamp ? { ...m, deletedForEveryone: true } : m
    );
    localStorage.setItem(storageKey, JSON.stringify(msgs));
    setActiveMessages(msgs);

    if (mqttClientRef.current?.connected) {
      mqttClientRef.current.publish(
        `chatzz/user/${activeContactPin}/inbox`,
        JSON.stringify({
          type: 'DELETE_MSG',
          sender: myPin,
          messageTimestamp: timestamp,
        }),
        { qos: 1 }
      );
    }
    showToast('Pesan Ditarik', 'Pesan ditarik untuk semua orang.');
  };

  // Delete message for me only
  const handleDeleteMessageForMe = (timestamp: number) => {
    if (!activeContactPin) return;
    const convKey = [myPin, activeContactPin].sort().join('_');
    const storageKey = `chatzz_msg_${convKey}`;
    let msgs: Message[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
    msgs = msgs.filter((m) => m.timestamp !== timestamp);
    localStorage.setItem(storageKey, JSON.stringify(msgs));
    setActiveMessages(msgs);
    dbGetAll<any>('messages')
      .then((all) =>
        Promise.all(
          all
            .filter((vm) => vm.conversationId === convKey && vm.timestamp === timestamp)
            .map((vm) => dbDelete('messages', vm.id))
        )
      )
      .catch(() => {});
    bumpChatSync();
    showToast('Pesan Dihapus', 'Pesan dihapus dari riwayat lokal.');
  };

  // Clear 1-on-1 chat history
  const handleClearChatHistory = () => {
    if (!activeContactPin) return;
    const convKey = [myPin, activeContactPin].sort().join('_');
    const storageKey = `chatzz_msg_${convKey}`;
    localStorage.removeItem(storageKey);
    setActiveMessages([]);
    setPinnedMap((prev) => {
      if (!prev[convKey]) return prev;
      const next = { ...prev };
      delete next[convKey];
      try {
        localStorage.setItem('lumo_pinned_map', JSON.stringify(next));
      } catch {}
      return next;
    });
    dbGetAll<any>('messages')
      .then((all) =>
        Promise.all(
          all.filter((vm) => vm.conversationId === convKey).map((vm) => dbDelete('messages', vm.id))
        )
      )
      .catch(() => {});
    bumpChatSync();
    showToast('Riwayat Chat Dikosongkan', 'Semua pesan dengan kontak ini telah dibersihkan.');
  };

  // Public Chat Handlers (Live MQTT + BroadcastChannel + Local Persistence)
  const handleSendGlobalMessage = (text: string, replyTo?: MessageReply) => {
    const now = Date.now();
    const msgObj: GlobalMessage = {
      id: `gm_${now}_${Math.random().toString(36).substring(2, 7)}`,
      senderPin: myPin,
      senderName: myName,
      senderAvatarUrl: myAvatarUrl || undefined,
      text,
      time: formatClockTime(now),
      timestamp: now,
      replyTo,
    };

    handleIncomingGlobalEvent(msgObj);
    try {
      globalBcRef.current?.postMessage({ topic: 'global', data: msgObj });
    } catch {}

    if (mqttClientRef.current?.connected) {
      const payloadStr = JSON.stringify(msgObj);
      mqttClientRef.current.publish('chatzz/public/global_lounge', payloadStr, { qos: 1 });
      mqttClientRef.current.publish('chatzz/public/global_lounge/latest', payloadStr, {
        qos: 1,
        retain: true,
      });
    } else {
      mqttClientRef.current?.reconnect?.();
      showToast('Koneksi Menghubungkan Ulang', 'Pesan publik disimpan lokal sambil menunggu jaringan.');
    }
  };

  const handleEditGlobalMessage = (messageId: string, newText: string) => {
    const editPayload = {
      type: 'GLOBAL_EDIT',
      messageId,
      senderPin: myPin,
      newText,
      editedAt: Date.now(),
    };
    handleIncomingGlobalEvent(editPayload);
    try {
      globalBcRef.current?.postMessage({ topic: 'global', data: editPayload });
    } catch {}
    if (mqttClientRef.current?.connected) {
      mqttClientRef.current.publish('chatzz/public/global_lounge', JSON.stringify(editPayload), {
        qos: 1,
      });
    }
    showToast('Pesan Diperbarui', 'Pesan publik berhasil diedit.');
  };

  const handleToggleGlobalReaction = (messageId: string, emoji: string) => {
    const reactPayload = {
      type: 'GLOBAL_REACTION',
      messageId,
      senderPin: myPin,
      emoji,
    };
    handleIncomingGlobalEvent(reactPayload);
    try {
      globalBcRef.current?.postMessage({ topic: 'global', data: reactPayload });
    } catch {}
    if (mqttClientRef.current?.connected) {
      mqttClientRef.current.publish('chatzz/public/global_lounge', JSON.stringify(reactPayload), {
        qos: 1,
      });
    }
  };

  const handleDeleteGlobalForMe = (messageId: string) => {
    setGlobalMessages((prev) => {
      const updated = prev.filter((m) => m.id !== messageId);
      try {
        localStorage.setItem('chatzz_global_messages', JSON.stringify(updated));
      } catch {}
      return updated;
    });
    showToast('Pesan Dihapus', 'Pesan publik dihapus dari tampilan perangkat ini.');
  };

  const handleClearGlobalMessages = () => {
    const now = Date.now();
    const resetList: GlobalMessage[] = [
      {
        id: `gm_reset_${now}`,
        senderPin: 'LV-LUMO-0001',
        senderName: 'Lyinqi Publik',
        text: 'Riwayat tampilan Ruang Publik dibersihkan. Silakan mulai obrolan baru!',
        time: formatClockTime(now),
        timestamp: now,
      },
    ];
    setGlobalMessages(resetList);
    try {
      localStorage.setItem('chatzz_global_messages', JSON.stringify(resetList));
    } catch {}
    showToast('Ruang Publik Dikosongkan', 'Riwayat lokal Ruang Publik berhasil dibersihkan.');
  };

  const handleVoteGlobalPoll = (messageId: string, pollId: string, optionId: string) => {
    setGlobalMessages((prev) => {
      const updated = prev.map((m) => {
        if (m.id !== messageId) return m;
        const parsed = parsePollMessage(m.text);
        if (!parsed || parsed.id !== pollId) return m;
        const already = parsed.options.find((o) => o.id === optionId)?.votes.includes(myPin);
        const nextPoll: PollData = {
          ...parsed,
          options: parsed.options.map((opt) => {
            if (opt.id === optionId) {
              return {
                ...opt,
                votes: already ? opt.votes.filter((v) => v !== myPin) : [...opt.votes, myPin],
              };
            }
            if (!parsed.allowMultiple) {
              return { ...opt, votes: opt.votes.filter((v) => v !== myPin) };
            }
            return opt;
          }),
        };
        return { ...m, text: `[POLL]:${JSON.stringify(nextPoll)}` };
      });
      try {
        localStorage.setItem('chatzz_global_messages', JSON.stringify(updated.slice(-150)));
      } catch {}
      return updated;
    });

    const votePayload = {
      type: 'GLOBAL_POLL_VOTE',
      messageId,
      pollId,
      optionId,
      voterPin: myPin,
      timestamp: Date.now(),
    };
    try {
      globalBcRef.current?.postMessage({ topic: 'global', data: votePayload });
    } catch {}
    if (mqttClientRef.current?.connected) {
      mqttClientRef.current.publish('chatzz/public/global_lounge', JSON.stringify(votePayload), {
        qos: 1,
      });
    }
  };

  // Send typing status (MQTT + BroadcastChannel)
  const handleSendTypingStatus = (isTyping: boolean) => {
    if (!activeContactPin) return;
    const payload = {
      type: 'TYPING',
      sender: myPin,
      isTyping,
    };
    if (mqttClientRef.current?.connected) {
      mqttClientRef.current.publish(
        `chatzz/user/${activeContactPin}/inbox`,
        JSON.stringify(payload),
        { qos: 0 }
      );
    }
    try {
      globalBcRef.current?.postMessage({ topic: 'inbox', targetPin: activeContactPin, data: payload });
    } catch {}
  };

  const handleSendGlobalTyping = (isTyping: boolean) => {
    if (!myPin) return;
    const payload = {
      type: 'GLOBAL_TYPING',
      senderPin: myPin,
      senderName: myName,
      isTyping,
      timestamp: Date.now(),
    };
    if (mqttClientRef.current?.connected) {
      mqttClientRef.current.publish('chatzz/public/global_lounge', JSON.stringify(payload), {
        qos: 0,
      });
    }
    try {
      globalBcRef.current?.postMessage({ topic: 'global', data: payload });
    } catch {}
  };

  // Send Broadcast (BC)
  const handleSendBroadcast = (text: string) => {
    const unblockedContacts = contacts.filter((c) => !c.isBlocked);
    if (unblockedContacts.length === 0) {
      showToast('Pesan Siaran Gagal', 'Tidak ada kontak aktif untuk dikirim.');
      return;
    }

    const now = Date.now();
    const timeStr = new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const bcText = text.startsWith('[BC]:') ? text : `[BC]: ${text}`;

    unblockedContacts.forEach((contact) => {
      const payload = {
        type: 'CHAT',
        sender: myPin,
        senderName: myName,
        text: bcText,
        time: timeStr,
        timestamp: now,
        isBroadcast: true,
      };

      const storageKey = `chatzz_msg_${[myPin, contact.pin].sort().join('_')}`;
      const msgs: Message[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
      const newMsg: Message = {
        sender: myPin,
        text: bcText,
        time: timeStr,
        timestamp: now,
        isBroadcast: true,
        status: 'S',
      };
      msgs.push(newMsg);
      localStorage.setItem(storageKey, JSON.stringify(msgs));

      if (mqttClientRef.current?.connected) {
        mqttClientRef.current.publish(
          `chatzz/user/${contact.pin}/inbox`,
          JSON.stringify(payload),
          { qos: 1 }
        );
        mqttClientRef.current.publish(
          `chatzz/mailbox/${contact.pin}/msg_${now}_${myPin}`,
          JSON.stringify(payload),
          { qos: 1, retain: true }
        );
      }
      try {
        globalBcRef.current?.postMessage({ topic: 'inbox', targetPin: contact.pin, data: payload });
      } catch {}
    });

    if (activeContactPin) {
      loadActiveMessages();
    }
    bumpChatSync();

    setIsBroadcastModalOpen(false);
    showToast('Pesan Siaran Terkirim', `BC berhasil dikirim ke ${unblockedContacts.length} kontak.`);
  };

  // Toggle Star
  const handleToggleStar = (timestamp: number) => {
    if (!activeContactPin) return;
    const storageKey = `chatzz_msg_${[myPin, activeContactPin].sort().join('_')}`;
    const msgs: Message[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
    let isNowStarred = false;

    const updated = msgs.map((m) => {
      if (m.timestamp === timestamp) {
        isNowStarred = !m.isStarred;
        return { ...m, isStarred: isNowStarred };
      }
      return m;
    });

    localStorage.setItem(storageKey, JSON.stringify(updated));
    setActiveMessages(updated);
    showToast(
      isNowStarred ? 'Pesan Berbintang' : 'Bintang Dihapus',
      isNowStarred ? 'Pesan disimpan di pesan berbintang.' : 'Tanda bintang dihapus.'
    );
  };

  // Toggle Reaction
  const handleToggleReaction = (timestamp: number, emoji: string) => {
    if (!activeContactPin) return;
    const storageKey = `chatzz_msg_${[myPin, activeContactPin].sort().join('_')}`;
    let msgs: Message[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
    let updated = false;

    msgs = msgs.map((m) => {
      if (m.timestamp === timestamp) {
        updated = true;
        const currentReactions: Record<string, string[]> = m.reactions ? { ...m.reactions } : {};
        const userList = currentReactions[emoji] ? [...currentReactions[emoji]] : [];

        if (userList.includes(myPin)) {
          currentReactions[emoji] = userList.filter((p) => p !== myPin);
        } else {
          currentReactions[emoji] = [...userList, myPin];
        }
        return { ...m, reactions: currentReactions };
      }
      return m;
    });

    if (updated) {
      localStorage.setItem(storageKey, JSON.stringify(msgs));
      setActiveMessages(msgs);

      const reactPayload = {
        type: 'REACTION',
        sender: myPin,
        senderName: myName,
        messageTimestamp: timestamp,
        emoji,
      };
      if (mqttClientRef.current?.connected) {
        mqttClientRef.current.publish(
          `chatzz/user/${activeContactPin}/inbox`,
          JSON.stringify(reactPayload),
          { qos: 1 }
        );
      }
      try {
        globalBcRef.current?.postMessage({ topic: 'inbox', targetPin: activeContactPin, data: reactPayload });
      } catch {}
    }
  };

  // Save Scheduled Message
  const handleSaveScheduled = (timeVal: string, text: string) => {
    if (!activeContactPin) return;
    const targetTime = new Date(timeVal).getTime();
    const scheduledList: ScheduledMessage[] = JSON.parse(
      localStorage.getItem('chatzz_scheduled_msgs') || '[]'
    );
    scheduledList.push({
      targetPin: activeContactPin,
      text,
      targetTime,
      timeStr: new Date(targetTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    });
    localStorage.setItem('chatzz_scheduled_msgs', JSON.stringify(scheduledList));
    setIsScheduleModalOpen(false);
    showToast('Berhasil Dijadwalkan', 'Pesan akan terkirim otomatis pada waktu yang ditentukan.');
  };

  // Publish Story
  const handlePublishStory = (text: string, excludedPins?: string[]) => {
    const now = Date.now();
    const storyObj: Story = {
      sender: myPin,
      senderName: myName,
      text,
      timestamp: now,
      expiresAt: now + 24 * 60 * 60 * 1000,
      excludedPins: excludedPins || [],
    };
    const myStories: Story[] = JSON.parse(localStorage.getItem('chatzz_my_stories') || '[]');
    myStories.push(storyObj);
    localStorage.setItem('chatzz_my_stories', JSON.stringify(myStories));
    setIsStoryModalOpen(false);
    loadStories();
    showToast(
      'Status Diposting',
      excludedPins && excludedPins.length > 0
        ? `Status aktif 24 jam (${excludedPins.length} kontak dikecualikan).`
        : 'Status aktif 24 jam.'
    );

    if (mqttClientRef.current?.connected) {
      contacts.forEach((c) => {
        if (excludedPins && excludedPins.includes(c.pin)) return;
        mqttClientRef.current?.publish(
          `chatzz/user/${c.pin}/inbox`,
          JSON.stringify({ type: 'STORY_SHARE', ...storyObj }),
          { qos: 0 }
        );
      });
    }
  };

  // Export Backup
  const handleExportBackup = () => {
    const backupData: Record<string, string | null> = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k) backupData[k] = localStorage.getItem(k);
    }
    const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lumo_backup_${myPin}.json`;
    a.click();
    showToast('Backup Selesai', 'File backup `.json` diunduh.');
  };

  // Clear Cache
  const handleClearCache = () => {
    setIsClearCacheConfirmOpen(true);
  };

  const confirmClearCache = () => {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && (k.startsWith('chatzz_msg_') || k.startsWith('chatzz_group_msg_'))) {
        localStorage.removeItem(k);
      }
    }
    localStorage.removeItem('lumo_pinned_map');
    setPinnedMap({});
    setActiveMessages([]);
    setActiveGroupMessages([]);
    dbClear('messages').catch(() => {});
    bumpChatSync();
    showToast('Cache Dibersihkan', 'Riwayat chat dan grup dikosongkan.');
    setIsClearCacheConfirmOpen(false);
  };

  // Voice Call Actions
  const handleStartVoiceCall = async () => {
    if (!activeContactPin) return;
    const targetContact = contacts.find((c) => c.pin === activeContactPin);
    if (targetContact && targetContact.isBlocked) {
      showToast('Panggilan Ditolak', 'Kontak ini sedang diblokir.');
      return;
    }

    callPartnerPinRef.current = activeContactPin;
    setCallerTitle('Memanggil...');
    setCallerSubtitle(`PIN: ${activeContactPin}`);
    setIsIncomingCall(false);
    setIsCallModalOpen(true);
    startCallTimer();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      localStreamRef.current = stream;
      const pc = createPeerConnection(activeContactPin);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      const offerPayload = {
        type: 'WEBRTC_OFFER',
        sender: myPin,
        senderName: myName,
        offer,
        timestamp: Date.now(),
      };
      if (mqttClientRef.current?.connected) {
        mqttClientRef.current.publish(
          `chatzz/user/${activeContactPin}/inbox`,
          JSON.stringify(offerPayload),
          { qos: 1 }
        );
      }
      const sb = getSupabaseClient();
      if (sb) {
        void sb.channel(`lumo:inbox:${activeContactPin}`).send({
          type: 'broadcast',
          event: 'lumo_signal',
          payload: offerPayload,
        });
      }
      if (supabaseUserId) {
        void enqueuePendingDelivery(supabaseUserId, myPin, activeContactPin, 'WEBRTC_OFFER', offerPayload);
        void dispatchPushNotification({
          recipientPin: activeContactPin,
          senderPin: myPin,
          senderName: myName,
          eventType: 'WEBRTC_OFFER',
          title: `Panggilan Suara Masuk · ${myName}`,
          body: 'Ketuk untuk mengangkat telepon Lyinqi Chat',
          timestamp: Date.now(),
        });
      }
    } catch {
      showToast('Panggilan Gagal', 'Akses mikrofon ditolak atau tidak tersedia.');
      closeCallSession();
    }
  };

  const handleAcceptCall = async () => {
    if (!callPartnerPinRef.current || !incomingOfferRef.current) return;
    clearIncomingCallNotification(callPartnerPinRef.current);
    setIsIncomingCall(false);
    setCallerTitle('Terhubung');
    startCallTimer();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      localStreamRef.current = stream;
      const pc = createPeerConnection(callPartnerPinRef.current);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      await pc.setRemoteDescription(new RTCSessionDescription(incomingOfferRef.current));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      const answerPayload = {
        type: 'WEBRTC_ANSWER',
        sender: myPin,
        answer,
      };
      if (mqttClientRef.current?.connected) {
        mqttClientRef.current.publish(
          `chatzz/user/${callPartnerPinRef.current}/inbox`,
          JSON.stringify(answerPayload),
          { qos: 1 }
        );
      }
      const sb = getSupabaseClient();
      if (sb) {
        void sb.channel(`lumo:inbox:${callPartnerPinRef.current}`).send({
          type: 'broadcast',
          event: 'lumo_signal',
          payload: answerPayload,
        });
      }
    } catch {
      closeCallSession();
    }
  };

  const handleRejectCall = () => {
    const endPayload = { type: 'CALL_END', sender: myPin };
    if (callPartnerPinRef.current) {
      if (mqttClientRef.current?.connected) {
        mqttClientRef.current.publish(
          `chatzz/user/${callPartnerPinRef.current}/inbox`,
          JSON.stringify(endPayload),
          { qos: 1 }
        );
      }
      const sb = getSupabaseClient();
      if (sb) {
        void sb.channel(`lumo:inbox:${callPartnerPinRef.current}`).send({
          type: 'broadcast',
          event: 'lumo_signal',
          payload: endPayload,
        });
      }
    }
    closeCallSession();
  };

  const handleEndCall = () => {
    const endPayload = { type: 'CALL_END', sender: myPin };
    if (callPartnerPinRef.current) {
      if (mqttClientRef.current?.connected) {
        mqttClientRef.current.publish(
          `chatzz/user/${callPartnerPinRef.current}/inbox`,
          JSON.stringify(endPayload),
          { qos: 1 }
        );
      }
      const sb = getSupabaseClient();
      if (sb) {
        void sb.channel(`lumo:inbox:${callPartnerPinRef.current}`).send({
          type: 'broadcast',
          event: 'lumo_signal',
          payload: endPayload,
        });
      }
    }
    closeCallSession();
  };

  const handleToggleMute = () => {
    if (!localStreamRef.current) return;
    const nextMuted = !isMicMuted;
    localStreamRef.current.getAudioTracks()[0].enabled = !nextMuted;
    setIsMicMuted(nextMuted);
  };

  const handleToggleSpeaker = () => {
    const nextSpeaker = !isSpeakerOn;
    if (remoteAudioRef.current) {
      remoteAudioRef.current.volume = nextSpeaker ? 1.0 : 0.2;
    }
    setIsSpeakerOn(nextSpeaker);
  };

  const activeContact = contacts.find((c) => c.pin === activeContactPin);
  const activeConvKey = activeContactPin ? [myPin, activeContactPin].sort().join('_') : '';
  const activePinnedMsg = activeConvKey ? pinnedMap[activeConvKey] || null : null;
  const activeDisappearingTimer: DisappearingTimer = activeConvKey
    ? disappearingMap[activeConvKey] || 0
    : 0;
  const activeGroupPinnedMsg = activeGroup ? pinnedMap[`grp_${activeGroup.id}`] || null : null;
  const activeGroupTypingMembers = activeGroup
    ? Object.entries(groupTypingMap[activeGroup.id] || {}).map(([pin, info]) => ({
        pin,
        name: info.name,
      }))
    : [];
  const activeGlobalTypingPeers = Object.entries(globalTypingMap).map(([pin, info]) => ({
    pin,
    name: info.name,
  }));

  // Compute aggregate stats across ALL 1:1 conversations, groups, and public messages
  const { totalMessagesCount, totalStickersCount, totalVoiceNotesCount } = useMemo(() => {
    void chatSyncTick;
    let msgsTotal = 0;
    let stickersTotal = 0;
    let voiceTotal = 0;

    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || (!key.startsWith('chatzz_msg_') && !key.startsWith('chatzz_group_msg_'))) continue;
      try {
        const list: Message[] = JSON.parse(localStorage.getItem(key) || '[]');
        list.forEach((m) => {
          if (m.deletedForEveryone) return;
          msgsTotal += 1;
          if (m.text?.startsWith('[AUDIO]:')) voiceTotal += 1;
          else if (m.text && parseEmojiSticker(m.text).isSticker) stickersTotal += 1;
        });
      } catch {}
    }

    globalMessages.forEach((gm) => {
      msgsTotal += 1;
      if (gm.text && parseEmojiSticker(gm.text).isSticker) stickersTotal += 1;
    });

    return {
      totalMessagesCount: msgsTotal,
      totalStickersCount: stickersTotal,
      totalVoiceNotesCount: voiceTotal,
    };
  }, [chatSyncTick, globalMessages, isStatsModalOpen]);

  const onlinePeersCount = Object.entries(onlinePeers).filter(
    ([pin, p]) => pin !== myPin && p.status === 'online'
  ).length;
  const totalOnlineCount =
    onlinePeersCount +
    ((mqttStatus === 'connected' || realtimeStatus === 'connected') && shareOnlineStatus ? 1 : 0);

  return (
    <>
      {/* App Passcode Lock Screen */}
      {!isMaintenance && isAppLocked && (
        <PasscodeModal
          isOpen={isAppLocked}
          savedPasscode={passcode}
          onClose={() => {}}
          onSuccess={() => setIsAppLocked(false)}
        />
      )}

      {/* Passcode Setup Modal */}
      {!isMaintenance && isSettingUpPasscode && (
        <PasscodeModal
          isOpen={isSettingUpPasscode}
          isSettingUp={true}
          savedPasscode=""
          onClose={() => setIsSettingUpPasscode(false)}
          onSuccess={(newCode) => {
            if (newCode) {
              setPasscode(newCode);
              localStorage.setItem('chatzz_passcode', newCode);
              showToast('Kunci Sandi Diaktifkan', 'Aplikasi diamankan dengan 4-digit PIN.');
            } else {
              setPasscode('');
              localStorage.removeItem('chatzz_passcode');
              showToast('Kunci Sandi Dihapus', 'Aplikasi tidak lagi menggunakan PIN kunci.');
            }
            setIsSettingUpPasscode(false);
          }}
        />
      )}

      <div id="lumo-app" className={`app-window theme-${theme}`}>
        {/* Persistent Shutdown / Maintenance Overlay */}
        <MaintenanceOverlay isOpen={isMaintenance} />

        {/* Booting Progress Screen */}
        {!isMaintenance && isBooting && (
          <BootScreen
            onComplete={() => {
              setIsBooting(false);
              tryRequestFullscreen();
            }}
            onUserInteraction={tryRequestFullscreen}
          />
        )}

        {/* Google Sign-In Gate (v1.6) */}
        {!isMaintenance && !isBooting && !isAuthChecking && !supabaseSession && (
          <GoogleAuthScreen
            isOpen={true}
            isLoading={isGoogleAuthBusy}
            configStatus={supabaseConfigStatus}
            errorMessage={authErrorMsg}
            sessionNotice={authSessionNotice}
            hasLocalChats={contacts.length > 0 || groups.length > 0}
            onContinueWithGoogle={handleContinueWithGoogle}
            onOpenTransferModal={() => setIsDeviceTransferOpen(true)}
            onOpenBackupModal={() => setIsEncryptedBackupOpen(true)}
          />
        )}

        {/* Window Header (Hidden on mobile when inside a conversation for distraction-free WhatsApp/Telegram view) */}
        <Header
          pin={myPin}
          myName={myName}
          avatarId={avatarId}
          avatarUrl={myAvatarUrl}
          className={activeContact || activeGroup || isGlobalOpen ? 'hidden md:flex' : 'flex'}
          isOnline={shareOnlineStatus ? myPresence === 'online' : false}
          isConnected={mqttStatus === 'connected' || realtimeStatus === 'connected'}
          mqttStatus={
            mqttStatus === 'connected' || realtimeStatus === 'connected'
              ? 'connected'
              : mqttStatus === 'error' && realtimeStatus === 'error'
              ? 'error'
              : 'connecting'
          }
          onlineCount={totalOnlineCount}
          isFullscreen={isFullscreen}
          onToggleFullscreen={handleToggleFullscreen}
          onCopyPin={handleCopyMyPin}
          onOpenQr={() => setIsQrScannerOpen(true)}
          onOpenBroadcast={() => setIsBroadcastModalOpen(true)}
          onOpenGlobal={() => setIsGlobalOpen(true)}
          onOpenBrowser={() => {
            setBrowserInitialUrl(null);
            setIsBrowserOpen(true);
          }}
          onOpenStory={() => setIsStoryModalOpen(true)}
          onOpenTools={() => setIsToolsModalOpen(true)}
          onOpenProfile={() => setIsProfileModalOpen(true)}
          onOpenDeviceTransfer={() => setIsDeviceTransferOpen(true)}
          onOpenEncryptedBackup={() => setIsEncryptedBackupOpen(true)}
          onLockAccount={
            existingAccount
              ? () => {
                  logout();
                  setVaultSession(null);
                  setIsVaultAuthOpen(true);
                  showToast('Aplikasi Dikunci', 'Masukkan kata sandi LocalVault untuk membuka kembali.');
                }
              : undefined
          }
          onSignOut={supabaseSession ? handleRequestSignOut : undefined}
        />

        {/* Main Content Area: Liquid Glass Jelly Responsive Split / Full-Screen View */}
        <div className="flex-1 overflow-hidden relative flex flex-row bg-transparent md:p-2 md:gap-2">
          {/* Left Pane: Contacts List */}
          <div
            className={`${
              activeContact || activeGroup ? 'hidden md:flex' : 'flex'
            } w-full md:w-80 lg:w-[360px] flex-col md:jelly-glass md:rounded-[30px] shrink-0 h-full relative overflow-hidden`}
          >
            <ContactsScreen
              myPin={myPin}
              name={myName}
              statusText={myStatus}
              presence={myPresence}
              avatarId={avatarId}
              avatarUrl={myAvatarUrl}
              nowPlaying={nowPlaying}
              stories={stories}
              contacts={contacts}
              groups={groups}
              onlinePeers={onlinePeers}
              chatSyncTick={chatSyncTick}
              onOpenProfile={() => setIsProfileModalOpen(true)}
              onOpenAvatarPicker={() => setIsAvatarPickerOpen(true)}
              onOpenNowPlaying={() => setIsNowPlayingModalOpen(true)}
              onOpenQr={() => setIsQrScannerOpen(true)}
              onOpenAddModal={() => setIsAddModalOpen(true)}
              onOpenBroadcast={() => setIsBroadcastModalOpen(true)}
              onOpenCreateGroup={() => setIsGroupModalOpen(true)}
              onOpenGlobal={() => setIsGlobalOpen(true)}
              onOpenStoryModal={() => setIsStoryModalOpen(true)}
              onSelectContact={handleSelectContact}
              onSelectGroup={handleSelectGroup}
              onDeleteContact={handleDeleteContact}
              onTogglePinContact={handleTogglePinContact}
              onToggleArchiveContact={handleToggleArchiveContact}
              onToggleMuteContact={handleToggleMuteContact}
              onMarkUnreadContact={handleMarkUnreadContact}
              onMarkAllRead={handleMarkAllRead}
              onEditNickname={(pin, current) => {
                const orig = contacts.find((c) => c.pin === pin)?.name;
                setEditingContact({ pin, current, originalName: orig });
              }}
              onViewStory={(s) => setViewingStory(s)}
            />
          </div>

          {/* Right Pane: Active Chat Screen, Group Chat Screen, or Desktop Welcome */}
          <div
            className={`${
              !activeContact && !activeGroup ? 'hidden md:flex' : 'flex'
            } flex-1 flex-col h-full relative overflow-hidden md:jelly-glass md:rounded-[30px]`}
          >
            {/* Screen: Private Chat */}
            {activeContact && !activeGroup && (
              <ChatScreen
                key={activeContact.pin}
                myPin={myPin}
                contact={activeContact}
                contacts={contacts}
                groups={groups}
                messages={activeMessages}
                isPartnerTyping={isPartnerTyping}
                onlinePeers={onlinePeers}
                pinnedMessage={activePinnedMsg}
                disappearingTimer={activeDisappearingTimer}
                onBack={() => {
                  setActiveContactPin(null);
                  setIsPartnerTyping(false);
                }}
                onToggleBlock={handleToggleBlock}
                onStartVoiceCall={handleStartVoiceCall}
                onSendMessage={handleSendMessage}
                onEditMessage={handleEditMessage}
                onToggleStar={handleToggleStar}
                onToggleReaction={handleToggleReaction}
                onPinMessage={handlePinChatMessage}
                onSetDisappearingTimer={handleSetDisappearingTimer}
                onSelectSharedContact={handleOpenOrAddPin}
                onEditNickname={() =>
                  setEditingContact({
                    pin: activeContact.pin,
                    current: activeContact.customNickname || activeContact.name,
                    originalName: activeContact.name,
                  })
                }
                onToggleMute={() => handleToggleMuteContact(activeContact.pin)}
                onTogglePinContact={() => handleTogglePinContact(activeContact.pin)}
                onForwardMessage={handleForwardMessage}
                onOpenPin={(pin) => handleOpenOrAddPin(pin)}
                onOpenUrl={(url) => {
                  setBrowserInitialUrl(url);
                  setBrowserOpenNonce((n) => n + 1);
                  setIsBrowserOpen(true);
                }}
                onCopyPin={(pin) => {
                  navigator.clipboard.writeText(pin).then(() => {
                    showToast('ID Disalin', `ID ${pin} disalin.`);
                  });
                }}
                onDeleteMessageForEveryone={handleDeleteMessageForEveryone}
                onDeleteMessageForMe={handleDeleteMessageForMe}
                onClearChatHistory={handleClearChatHistory}
                onSendTypingStatus={handleSendTypingStatus}
                onOpenSchedule={() => setIsScheduleModalOpen(true)}
                onShowToast={showToast}
              />
            )}

            {/* Screen: Group Chat */}
            {activeGroup && (
              <GroupChatScreen
                key={activeGroup.id}
                myPin={myPin}
                myName={myName}
                group={activeGroup}
                contacts={contacts}
                groups={groups}
                messages={activeGroupMessages}
                onlinePeers={onlinePeers}
                typingMembers={activeGroupTypingMembers}
                pinnedMessage={activeGroupPinnedMsg}
                onBack={() => {
                  setActiveGroup(null);
                  setActiveGroupMessages([]);
                }}
                onSendMessage={handleSendGroupMessage}
                onEditMessage={handleGroupEditMessage}
                onSendTypingStatus={handleSendGroupTypingStatus}
                onVotePoll={handleVoteGroupPoll}
                onPinMessage={handlePinGroupMessage}
                onToggleStar={handleGroupToggleStar}
                onToggleReaction={handleGroupToggleReaction}
                onDeleteMessageForMe={handleGroupDeleteMessageForMe}
                onDeleteMessageForEveryone={handleGroupDeleteMessageForEveryone}
                onClearGroupHistory={handleClearGroupHistory}
                onUpdateGroupName={handleUpdateGroupName}
                onAddMembers={handleAddMembersToGroup}
                onRemoveMember={handleRemoveMemberFromGroup}
                onLeaveGroup={handleLeaveGroup}
                onSelectDirectContact={(c) => {
                  setActiveGroup(null);
                  setActiveGroupMessages([]);
                  handleSelectContact(c);
                }}
                onSelectSharedContact={handleOpenOrAddPin}
                onEditMemberNickname={(pin, currentName) => handleOpenSaveOrRenameModal(pin, currentName)}
                onToggleMuteGroup={handleToggleMuteGroup}
                onForwardMessage={handleForwardMessage}
                onOpenPin={(pin) => handleOpenOrAddPin(pin)}
                onOpenUrl={(url) => {
                  setBrowserInitialUrl(url);
                  setBrowserOpenNonce((n) => n + 1);
                  setIsBrowserOpen(true);
                }}
                onShowToast={showToast}
                onCopyPin={(pin) => {
                  navigator.clipboard.writeText(pin).then(() => {
                    showToast('ID Disalin', `ID ${pin} disalin.`);
                  });
                }}
              />
            )}

            {/* Desktop Welcome State */}
            {!activeContact && !activeGroup && (
              <div className="hidden md:flex flex-1 flex-col items-center justify-center p-8 text-center select-none">
                <div className="jelly-glass rounded-[36px] p-8 max-w-sm flex flex-col items-center">
                  <LumoLogo size="xl" className="mb-4" />
                  <h3 className="font-bold text-xl tracking-tight mb-1.5">
                    Lyinqi Chat
                  </h3>
                  <p className="text-xs opacity-70 leading-relaxed mb-6">
                    Pilih obrolan di samping, ketik emoji di keyboard untuk memunculkan efek animasi jeli, atau gabung di Ruang Publik.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      onClick={() => setIsAddModalOpen(true)}
                      className="min-h-[44px] px-5 py-2.5 bg-gradient-to-br from-sky-400 to-blue-600 text-white rounded-full text-xs font-semibold shadow-sm transition jelly-press flex items-center gap-2 cursor-pointer"
                    >
                      <i className="fa-solid fa-plus text-xs"></i>
                      <span>Pesan Baru</span>
                    </button>
                    <button
                      onClick={() => setIsGlobalOpen(true)}
                      className="min-h-[44px] px-5 py-2.5 jelly-glass rounded-full text-xs font-semibold transition jelly-press flex items-center gap-2 cursor-pointer"
                    >
                      <i className="fa-solid fa-globe text-emerald-500 text-xs"></i>
                      <span>Ruang Publik ({totalOnlineCount} online)</span>
                    </button>
                    <button
                      onClick={() => {
                        setBrowserInitialUrl(null);
                        setIsBrowserOpen(true);
                      }}
                      className="min-h-[44px] px-5 py-2.5 jelly-glass rounded-full text-xs font-semibold transition jelly-press flex items-center gap-2 cursor-pointer"
                    >
                      <i className="fa-solid fa-compass text-blue-600 text-xs"></i>
                      <span>LYinqbo</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Screen: Global Chat (Full-Window Overlay inside #lumo-app) */}
        {isGlobalOpen && (
          <GlobalChatScreen
            myPin={myPin}
            myName={myName}
            myAvatarId={avatarId}
            myAvatarUrl={myAvatarUrl}
            contacts={contacts}
            groups={groups}
            messages={globalMessages}
            isConnected={mqttStatus === 'connected'}
            onlineCount={totalOnlineCount}
            onlinePeers={onlinePeers}
            typingPeers={activeGlobalTypingPeers}
            onClose={() => setIsGlobalOpen(false)}
            onSelectDirectPin={(pin) => {
              setIsGlobalOpen(false);
              handleOpenOrAddPin(pin);
            }}
            onSaveContact={(pin, suggestedName) => handleOpenSaveOrRenameModal(pin, suggestedName)}
            onForwardMessage={handleForwardMessage}
            onSendGlobalMessage={handleSendGlobalMessage}
            onSendGlobalTyping={handleSendGlobalTyping}
            onEditGlobalMessage={handleEditGlobalMessage}
            onVoteGlobalPoll={handleVoteGlobalPoll}
            onToggleGlobalReaction={handleToggleGlobalReaction}
            onDeleteGlobalForMe={handleDeleteGlobalForMe}
            onClearGlobalMessages={handleClearGlobalMessages}
            onOpenUrl={(url) => {
              setBrowserInitialUrl(url);
              setBrowserOpenNonce((n) => n + 1);
              setIsBrowserOpen(true);
            }}
          />
        )}
      </div>

      {/* Voice Call Screen Modal */}
      <VoiceCallModal
        isOpen={isCallModalOpen}
        isIncoming={isIncomingCall}
        callerTitle={callerTitle}
        callerSubtitle={callerSubtitle}
        callSeconds={callSeconds}
        isMuted={isMicMuted}
        isSpeakerOn={isSpeakerOn}
        remoteAudioRef={remoteAudioRef}
        onAccept={handleAcceptCall}
        onReject={handleRejectCall}
        onEndCall={handleEndCall}
        onToggleMute={handleToggleMute}
        onToggleSpeaker={handleToggleSpeaker}
      />

      {/* Modals */}
      <AddContactModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onAddContact={handleAddContact}
      />

      <ProfileModal
        isOpen={isProfileModalOpen}
        currentName={myName}
        currentStatus={myStatus}
        currentPresence={myPresence}
        currentAvatarId={avatarId}
        currentAvatarUrl={myAvatarUrl}
        shareOnlineStatus={shareOnlineStatus}
        googleEmail={googleProfile?.email || supabaseSession?.user?.email || ''}
        supabaseUuid={googleProfile?.uuid || supabaseSession?.user?.id || ''}
        lumoPin={myPin}
        onClose={() => setIsProfileModalOpen(false)}
        onSave={handleSaveProfile}
        onSignOut={supabaseSession ? handleRequestSignOut : undefined}
      />

      <StoryModal
        isOpen={isStoryModalOpen}
        contacts={contacts}
        onClose={() => setIsStoryModalOpen(false)}
        onPublishStory={handlePublishStory}
      />

      <ScheduleModal
        isOpen={isScheduleModalOpen}
        onClose={() => setIsScheduleModalOpen(false)}
        onSaveSchedule={handleSaveScheduled}
      />

      <ToolsModal
        isOpen={isToolsModalOpen}
        currentTheme={theme}
        hasPasscode={!!passcode}
        shareOnlineStatus={shareOnlineStatus}
        autoLockOption={autoLockOption}
        accountId={myPin}
        deviceId={vaultSession?.deviceId}
        accountName={myName}
        accountStatus={myStatus}
        avatarUrl={myAvatarUrl}
        googleEmail={googleProfile?.email || supabaseSession?.user?.email || ''}
        supabaseUuid={googleProfile?.uuid || supabaseSession?.user?.id || ''}
        pushState={pushState}
        onRefreshPush={async () => {
          if (supabaseSession?.user?.id && myPin) {
            const st = await initBackgroundPush(supabaseSession.user.id, myPin);
            setPushState(st);
          }
        }}
        onClose={() => setIsToolsModalOpen(false)}
        onOpenProfile={() => {
          setIsToolsModalOpen(false);
          setIsProfileModalOpen(true);
        }}
        onSelectTheme={handleSelectTheme}
        onToggleShareOnlineStatus={(val) => {
          setShareOnlineStatus(val);
          localStorage.setItem('chatzz_share_online', val ? 'true' : 'false');
        }}
        onSelectAutoLock={(opt) => {
          setAutoLockOption(opt);
          localStorage.setItem('lumo_autolock', String(opt));
          showToast('Penguncian Otomatis', 'Pengaturan kunci otomatis diperbarui.');
        }}
        onOpenBroadcast={() => setIsBroadcastModalOpen(true)}
        onOpenQr={() => setIsQrScannerOpen(true)}
        onOpenGroupChat={() => setIsGroupModalOpen(true)}
        onOpenPasscodeSetup={() => setIsSettingUpPasscode(true)}
        onOpenSoundModal={() => setIsSoundModalOpen(true)}
        onOpenNowPlaying={() => setIsNowPlayingModalOpen(true)}
        onOpenAvatarPicker={() => setIsAvatarPickerOpen(true)}
        onOpenStats={() => setIsStatsModalOpen(true)}
        onExportBackup={handleExportBackup}
        onClearCache={handleClearCache}
        onOpenDebug={() => setIsDebugModalOpen(true)}
        onOpenDeviceTransfer={() => {
          setIsToolsModalOpen(false);
          setIsDeviceTransferOpen(true);
        }}
        onOpenEncryptedBackup={() => {
          setIsToolsModalOpen(false);
          setIsEncryptedBackupOpen(true);
        }}
        onViewRecoveryKey={async () => {
          const key = await getRecoveryKey();
          setCopiedRecoveryKey(false);
          setRecoveryKeyDisplay(key || 'Kunci pemulihan belum tersedia.');
        }}
        onSignOut={supabaseSession ? handleRequestSignOut : undefined}
      />

      <DebugModal
        isOpen={isDebugModalOpen}
        logs={debugLogs}
        onClose={() => setIsDebugModalOpen(false)}
      />

      {/* Real QR Scanner & Generator Modal */}
      <QrScannerModal
        isOpen={isQrScannerOpen}
        myPin={myPin}
        myName={myName}
        onClose={() => setIsQrScannerOpen(false)}
        onAddContact={handleAddContact}
        onCopyPin={handleCopyMyPin}
      />

      <BroadcastModal
        isOpen={isBroadcastModalOpen}
        contactCount={contacts.filter((c) => !c.isBlocked).length}
        onClose={() => setIsBroadcastModalOpen(false)}
        onSendBroadcast={handleSendBroadcast}
      />

      <GroupChatModal
        isOpen={isGroupModalOpen}
        contacts={contacts.filter((c) => !c.isBlocked)}
        onClose={() => setIsGroupModalOpen(false)}
        onCreateGroup={handleCreateGroup}
      />

      <NowPlayingModal
        isOpen={isNowPlayingModalOpen}
        currentSong={nowPlaying}
        onClose={() => setIsNowPlayingModalOpen(false)}
        onSave={handleSaveNowPlaying}
      />

      <AvatarPickerModal
        isOpen={isAvatarPickerOpen}
        currentAvatar={avatarId}
        currentAvatarUrl={myAvatarUrl}
        userName={myName}
        onClose={() => setIsAvatarPickerOpen(false)}
        onSelect={handleSelectAvatar}
        onSelectPhoto={handleSaveProfilePhoto}
      />

      <NotificationSoundModal
        isOpen={isSoundModalOpen}
        currentSound={notifSound}
        onClose={() => setIsSoundModalOpen(false)}
        onSelect={handleSelectSound}
      />

      <StatsModal
        isOpen={isStatsModalOpen}
        onClose={() => setIsStatsModalOpen(false)}
        myPin={myPin}
        contactCount={contacts.length}
        totalMessages={totalMessagesCount}
        totalStickers={totalStickersCount}
        totalVoiceNotes={totalVoiceNotesCount}
      />

      <NicknameModal
        isOpen={!!editingContact}
        pin={editingContact?.pin || ''}
        currentNickname={editingContact?.current || ''}
        originalName={editingContact?.originalName}
        onClose={() => setEditingContact(null)}
        onSave={handleSaveNickname}
      />

      {/* LocalVault Identity, Transfer & Encrypted Backup Modals */}
      <LocalVaultAuthModal
        isOpen={isVaultAuthOpen && !isBooting}
        existingAccount={existingAccount}
        onAuthSuccess={async (session) => {
          await syncFromLocalVaultDB(session);
          showToast('Akun Terbuka', `Selamat datang di Lyinqi Chat, ${session.username}`);
        }}
        onAccountReset={() => {
          setExistingAccount(null);
          setVaultSession(null);
          setMyPin('LV-NEW-USER');
          setMyName('Pengguna Baru');
          setMyStatus('Tersedia di Lyinqi Chat');
          setMyAvatarUrl('');
          setContacts([]);
          setGroups([]);
          setActiveContactPin(null);
          setActiveGroup(null);
          setActiveMessages([]);
          setActiveGroupMessages([]);
          setIsGlobalOpen(false);
          setPinnedMap({});
          setDisappearingMap({});
          setStories([]);
          setPasscode('');
          setIsAppLocked(false);
          setAutoLockOption(0);
          setRecoveryKeyDisplay(null);
          bumpChatSync();
          showToast('Akun Direset', 'Silakan buat akun Lyinqi Chat baru.');
        }}
        onOpenTransferModal={() => setIsDeviceTransferOpen(true)}
        onOpenBackupModal={() => setIsEncryptedBackupOpen(true)}
      />

      <DeviceTransferModal
        isOpen={isDeviceTransferOpen}
        currentAccountId={myPin}
        onClose={() => setIsDeviceTransferOpen(false)}
        onTransferSuccess={async () => {
          setIsDeviceTransferOpen(false);
          await syncFromLocalVaultDB();
          loadActiveMessages();
          loadActiveGroupMessages();
          showToast('Transfer Selesai', 'Akun dan seluruh data berhasil dipindahkan ke perangkat ini.');
        }}
        onOldDeviceRevoked={() => {
          setIsDeviceTransferOpen(false);
          setExistingAccount(null);
          setVaultSession(null);
          setMyPin('LV-NEW-USER');
          setMyName('Pengguna Baru');
          setMyAvatarUrl('');
          setContacts([]);
          setGroups([]);
          setActiveContactPin(null);
          setActiveGroup(null);
          setActiveMessages([]);
          setActiveGroupMessages([]);
          setIsGlobalOpen(false);
          setPinnedMap({});
          setDisappearingMap({});
          setStories([]);
          setPasscode('');
          setIsAppLocked(false);
          setAutoLockOption(0);
          setRecoveryKeyDisplay(null);
          setIsVaultAuthOpen(true);
          bumpChatSync();
          showToast('Perangkat Lama Dicabut', 'Akun berhasil dipindahkan dan perangkat lama dibersihkan.');
        }}
      />

      <EncryptedBackupModal
        isOpen={isEncryptedBackupOpen}
        currentAccountId={myPin}
        onClose={() => setIsEncryptedBackupOpen(false)}
        onRestoreSuccess={async () => {
          setIsEncryptedBackupOpen(false);
          await syncFromLocalVaultDB();
          loadActiveMessages();
          loadActiveGroupMessages();
          showToast('Pemulihan Selesai', 'Cadangan terenkripsi .vault berhasil dipulihkan.');
        }}
      />

      {/* Master Recovery Key Viewer Modal */}
      {recoveryKeyDisplay && (
        <div className="ios-backdrop" onClick={(e) => e.target === e.currentTarget && setRecoveryKeyDisplay(null)}>
          <div className="ios-sheet p-5 space-y-4">
            <div className="w-10 h-1.5 bg-slate-400/30 rounded-full mx-auto sm:hidden -mt-1"></div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-amber-500/15 text-amber-600 flex items-center justify-center">
                  <i className="fa-solid fa-key text-sm"></i>
                </div>
                <div>
                  <h3 className="font-bold text-sm">Kunci Pemulihan Darurat</h3>
                  <p className="text-[11px] opacity-65">Simpan di tempat aman offline</p>
                </div>
              </div>
              <button
                onClick={() => setRecoveryKeyDisplay(null)}
                className="w-8 h-8 rounded-full jelly-glass flex items-center justify-center text-sm font-semibold jelly-press"
              >
                &times;
              </button>
            </div>

            <div className="jelly-glass rounded-[22px] p-3.5 font-mono text-xs break-all select-all">
              {recoveryKeyDisplay}
            </div>

            <div className="flex gap-2">
              <button
                onClick={() => {
                  navigator.clipboard.writeText(recoveryKeyDisplay);
                  setCopiedRecoveryKey(true);
                  setTimeout(() => setCopiedRecoveryKey(false), 2000);
                }}
                className="flex-1 ios-btn-secondary"
              >
                {copiedRecoveryKey ? 'Tersalin ✓' : 'Salin Kunci'}
              </button>
              <button
                onClick={() => setRecoveryKeyDisplay(null)}
                className="flex-1 ios-btn-primary"
              >
                Selesai
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Contact Confirmation */}
      <ConfirmModal
        isOpen={!!contactToDelete}
        title="Hapus Kontak"
        message={`Apakah kamu yakin ingin menghapus kontak dengan ID ${contactToDelete}? Riwayat chat lokal tetap tersimpan.`}
        confirmText="Hapus Kontak"
        cancelText="Batal"
        isDanger={true}
        onConfirm={confirmDeleteContact}
        onClose={() => setContactToDelete(null)}
      />

      {/* Clear Cache Confirmation */}
      <ConfirmModal
        isOpen={isClearCacheConfirmOpen}
        title="Bersihkan Cache & Riwayat"
        message="Apakah kamu yakin ingin menghapus seluruh riwayat percakapan lokal dari perangkat ini?"
        confirmText="Bersihkan Riwayat"
        cancelText="Batal"
        isDanger={true}
        onConfirm={confirmClearCache}
        onClose={() => setIsClearCacheConfirmOpen(false)}
      />

      {/* Google Account Sign-Out Confirmation */}
      <ConfirmModal
        isOpen={isLogoutConfirmOpen}
        title="Keluar dari Akun Google"
        message="Anda akan keluar dari sesi Google di perangkat ini. Riwayat obrolan, grup, dan kontak Lyinqi Chat Anda tetap tersimpan aman."
        confirmText="Keluar Akun"
        cancelText="Batal"
        isDanger={true}
        onConfirm={confirmSignOutGoogle}
        onClose={() => setIsLogoutConfirmOpen(false)}
      />

      {/* Story View Modal */}
      <StoryViewModal
        story={viewingStory}
        onClose={() => setViewingStory(null)}
      />

      {/* In-App OTA Update Modal (disabled during maintenance/closure) */}
      {!isMaintenance && <InAppUpdateModal onShowToast={showToast} />}

      {/* LYinqbo In-App Browser */}
      <LyinqboBrowser
        isOpen={isBrowserOpen}
        initialUrl={browserInitialUrl}
        openNonce={browserOpenNonce}
        hasActiveChat={!!activeContact || !!activeGroup || isGlobalOpen}
        activeChatLabel={
          activeContact
            ? activeContact.customNickname || activeContact.name
            : activeGroup
            ? activeGroup.name
            : isGlobalOpen
            ? 'Ruang Publik'
            : undefined
        }
        onClose={() => setIsBrowserOpen(false)}
        onShareUrlToChat={(url, title) => {
          const msgText = title && title !== url ? `${title}\n${url}` : url;
          if (activeContact && !activeGroup) {
            handleSendMessage(msgText);
            showToast('Tautan Terkirim', `Dikirim ke ${activeContact.customNickname || activeContact.name}.`);
          } else if (activeGroup) {
            handleSendGroupMessage(msgText);
            showToast('Tautan Terkirim', `Dikirim ke grup ${activeGroup.name}.`);
          } else if (isGlobalOpen) {
            handleSendGlobalMessage(msgText);
            showToast('Tautan Terkirim', 'Dikirim ke Ruang Publik.');
          }
        }}
        onShowToast={showToast}
        registerBackHandler={(fn) => {
          browserBackHandlerRef.current = fn;
        }}
      />

      {/* Toast Notification */}
      <Toast toast={toast} />
    </>
  );
}
