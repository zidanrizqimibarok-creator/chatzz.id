import React, { useState, useRef, useEffect } from 'react';
import { Contact, DisappearingTimer, GroupRoom, Message, MessageReply, PinnedMessageInfo } from '../types';
import { WallpaperModal, WALLPAPER_PRESETS } from './Modals/WallpaperModal';
import { DeleteMessageModal } from './Modals/DeleteMessageModal';
import { ShareContactModal } from './Modals/ShareContactModal';
import { ContactInfoModal } from './Modals/ContactInfoModal';
import { ForwardModal } from './Modals/ForwardModal';
import { RichMessageText } from './RichMessageText';
import { EmojiSticker } from './EmojiSticker';
import { EmojiEffectOverlay } from './EmojiEffectOverlay';
import { ContactCardBubble, parseContactCardMessage } from './ContactCardBubble';
import { AvatarView } from './AvatarView';
import {
  CanvasEmojiEffectSpec,
  detectCanvasEmojiEffect,
  parseEmojiSticker,
} from '../utils/emojiSticker';
import {
  formatClockTime,
  formatDayHeader,
  formatLastSeen,
  shouldShowTimeSeparator,
} from '../utils/dateTime';

interface Props {
  myPin: string;
  contact: Contact;
  contacts: Contact[];
  groups?: GroupRoom[];
  messages: Message[];
  isPartnerTyping?: boolean;
  onlinePeers?: Record<string, { name?: string; avatarUrl?: string; status: string; lastSeen: number }>;
  pinnedMessage?: PinnedMessageInfo | null;
  disappearingTimer?: DisappearingTimer;
  onBack: () => void;
  onToggleBlock: () => void;
  onStartVoiceCall: () => void;
  onSendMessage: (
    text: string,
    isBroadcast?: boolean,
    caption?: string,
    replyTo?: MessageReply
  ) => void;
  onEditMessage?: (timestamp: number, newText: string) => void;
  onToggleStar: (timestamp: number) => void;
  onToggleReaction: (timestamp: number, emoji: string) => void;
  onPinMessage?: (msg: Message | null) => void;
  onSetDisappearingTimer?: (sec: DisappearingTimer) => void;
  onSelectSharedContact?: (pin: string, name: string) => void;
  onEditNickname?: () => void;
  onToggleMute?: () => void;
  onTogglePinContact?: () => void;
  onForwardMessage?: (text: string, targetPins: string[], targetGroupIds: string[]) => void;
  onOpenPin?: (pin: string) => void;
  onOpenUrl?: (url: string) => void;
  onCopyPin?: (pin: string) => void;
  onDeleteMessageForEveryone: (timestamp: number) => void;
  onDeleteMessageForMe: (timestamp: number) => void;
  onClearChatHistory?: () => void;
  onSendTypingStatus: (isTyping: boolean) => void;
  onOpenSchedule: () => void;
  onShowToast: (title: string, body: string) => void;
}

const QUICK_REPLIES = [
  'Lagi di jalan 🛵',
  'Siap, mantap! 👍',
  'Oke nanti dikabari ✨',
  'Sebentar ya 🙏',
  'Sampai ketemu! 👋',
];

const TIMER_LABELS: Record<DisappearingTimer, string> = {
  0: 'Mati',
  30: '30 Detik',
  300: '5 Menit',
  86400: '24 Jam',
};

export const ChatScreen: React.FC<Props> = ({
  myPin,
  contact,
  contacts,
  groups = [],
  messages,
  isPartnerTyping,
  onlinePeers = {},
  pinnedMessage = null,
  disappearingTimer = 0,
  onBack,
  onToggleBlock,
  onStartVoiceCall,
  onSendMessage,
  onEditMessage,
  onToggleStar,
  onToggleReaction,
  onPinMessage,
  onSetDisappearingTimer,
  onSelectSharedContact,
  onEditNickname,
  onToggleMute,
  onTogglePinContact,
  onForwardMessage,
  onOpenPin,
  onOpenUrl,
  onCopyPin,
  onDeleteMessageForEveryone,
  onDeleteMessageForMe,
  onClearChatHistory,
  onSendTypingStatus,
  onOpenSchedule,
  onShowToast,
}) => {
  const draftKey = `lumo_draft_${contact.pin}`;
  const [inputText, setInputText] = useState(() => localStorage.getItem(draftKey) || '');
  const [searchQuery, setShowSearchQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [onlyStarred, setOnlyStarred] = useState(false);
  const [showQuickReplies, setShowQuickReplies] = useState(false);
  const [showPlusMenu, setShowPlusMenu] = useState(false);
  const [showHeaderMenu, setShowHeaderMenu] = useState(false);
  const [isShareContactOpen, setIsShareContactOpen] = useState(false);
  const [isContactInfoOpen, setIsContactInfoOpen] = useState(false);
  const [forwardText, setForwardText] = useState<string | null>(null);
  const [clockText, setClockText] = useState(() => formatClockTime(Date.now()));
  const [canvasEffect, setCanvasEffect] = useState<CanvasEmojiEffectSpec | null>(null);

  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [editingMessage, setEditingMessage] = useState<Message | null>(null);

  const [wallpaperId, setWallpaperId] = useState<string>(() => {
    return (
      localStorage.getItem(`chatzz_wallpaper_${contact.pin}`) ||
      localStorage.getItem('chatzz_wallpaper') ||
      'jelly-aurora'
    );
  });
  const [isWallpaperModalOpen, setIsWallpaperModalOpen] = useState(false);
  const [messageToDelete, setMessageToDelete] = useState<Message | null>(null);
  const [selectedActionTimestamp, setSelectedActionTimestamp] = useState<number | null>(null);
  const [highlightedTs, setHighlightedTs] = useState<number | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  // Voice Note Recording & Speed State
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [playbackSpeed, setPlaybackSpeed] = useState<1 | 1.5 | 2>(1);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<NodeJS.Timeout | null>(null);
  const recordStreamRef = useRef<MediaStream | null>(null);
  const isRecordCancelledRef = useRef<boolean>(false);

  // Audio Playback Tracking
  const [playingAudioTimestamp, setPlayingAudioTimestamp] = useState<number | null>(null);
  const activeAudioInstanceRef = useRef<HTMLAudioElement | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const focusKeepaliveRef = useRef<NodeJS.Timeout | null>(null);
  const headerMenuRef = useRef<HTMLDivElement>(null);
  const plusMenuRef = useRef<HTMLDivElement>(null);
  const touchStartXRef = useRef<number | null>(null);
  const messageRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const lastSeenMsgTsRef = useRef<number>(
    messages.length > 0 ? messages[messages.length - 1].timestamp : 0
  );
  const effectClearTimerRef = useRef<NodeJS.Timeout | null>(null);

  const activeWallpaper =
    WALLPAPER_PRESETS.find((wp) => wp.id === wallpaperId) || WALLPAPER_PRESETS[0];

  const displayName = contact.customNickname || contact.name;
  const livePeer = onlinePeers[contact.pin];
  const isPeerOnline = livePeer ? livePeer.status === 'online' : !!contact.isOnline;
  const peerLastSeen = livePeer?.lastSeen || contact.lastSeen;

  // Load saved draft when switching contact
  useEffect(() => {
    setInputText(localStorage.getItem(`lumo_draft_${contact.pin}`) || '');
  }, [contact.pin]);

  // Persist draft automatically
  useEffect(() => {
    if (inputText.trim()) {
      localStorage.setItem(`lumo_draft_${contact.pin}`, inputText);
    } else {
      localStorage.removeItem(`lumo_draft_${contact.pin}`);
    }
  }, [inputText, contact.pin]);

  useEffect(() => {
    const timer = setInterval(() => {
      setClockText(formatClockTime(Date.now()));
    }, 10000);
    return () => clearInterval(timer);
  }, []);

  // Trigger natural canvas particle effect automatically whenever a new emoji-containing message appears
  const triggerCanvasEffectFromText = (text: string) => {
    const spec = detectCanvasEmojiEffect(text);
    if (!spec) return;
    setCanvasEffect(spec);
    if (effectClearTimerRef.current) clearTimeout(effectClearTimerRef.current);
    effectClearTimerRef.current = setTimeout(() => {
      setCanvasEffect(null);
    }, 1550);
  };

  useEffect(() => {
    if (messages.length === 0) return;
    const latest = messages[messages.length - 1];
    if (latest.timestamp > lastSeenMsgTsRef.current) {
      lastSeenMsgTsRef.current = latest.timestamp;
      if (!latest.deletedForEveryone) {
        triggerCanvasEffectFromText(latest.text);
      }
    }
  }, [messages]);

  useEffect(() => {
    if (!showScrollBottom) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, isPartnerTyping, showScrollBottom]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (headerMenuRef.current && !headerMenuRef.current.contains(e.target as Node)) {
        setShowHeaderMenu(false);
      }
      if (plusMenuRef.current && !plusMenuRef.current.contains(e.target as Node)) {
        setShowPlusMenu(false);
      }
    };
    if (showHeaderMenu || showPlusMenu) document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [showHeaderMenu, showPlusMenu]);

  useEffect(() => {
    return () => {
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      if (recordStreamRef.current) {
        recordStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (activeAudioInstanceRef.current) {
        activeAudioInstanceRef.current.pause();
      }
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      if (focusKeepaliveRef.current) clearInterval(focusKeepaliveRef.current);
      if (effectClearTimerRef.current) clearTimeout(effectClearTimerRef.current);
      onSendTypingStatus(false);
    };
  }, []);

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distanceFromBottom > 180);
  };

  const scrollToMessage = (ts?: number) => {
    if (!ts) return;
    const node = messageRefs.current[ts];
    if (node) {
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedTs(ts);
      setTimeout(() => setHighlightedTs(null), 1500);
    }
  };

  const handleSelectWallpaper = (newWpId: string) => {
    setWallpaperId(newWpId);
    localStorage.setItem(`chatzz_wallpaper_${contact.pin}`, newWpId);
    localStorage.setItem('chatzz_wallpaper', newWpId);
    onShowToast('Latar Diperbarui', 'Latar belakang obrolan berhasil diubah.');
  };

  const handleInputFocus = () => {
    onSendTypingStatus(true);
    if (focusKeepaliveRef.current) clearInterval(focusKeepaliveRef.current);
    focusKeepaliveRef.current = setInterval(() => {
      onSendTypingStatus(true);
    }, 3500);
  };

  const handleInputBlur = () => {
    if (focusKeepaliveRef.current) {
      clearInterval(focusKeepaliveRef.current);
      focusKeepaliveRef.current = null;
    }
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    onSendTypingStatus(false);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setInputText(e.target.value);
    onSendTypingStatus(true);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      if (document.activeElement !== inputRef.current) {
        onSendTypingStatus(false);
      }
    }, 2200);
  };

  const startReply = (msg: Message) => {
    setEditingMessage(null);
    setReplyingTo(msg);
    setSelectedActionTimestamp(null);
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  const handleCopyText = (text: string) => {
    navigator.clipboard?.writeText(text).then(() => {
      onShowToast('Disalin', 'Teks pesan disalin ke papan klip.');
    });
  };

  const handleExportTxt = () => {
    const lines = messages
      .filter((m) => !m.deletedForEveryone)
      .map((m) => {
        const who = m.sender === myPin ? 'Saya' : displayName;
        const body = m.text.startsWith('[AUDIO]:')
          ? '[Pesan Suara]'
          : m.text.startsWith('[CONTACT]:')
          ? '[Kartu Kontak]'
          : m.text;
        return `[${m.time}] ${who}: ${body}`;
      });
    const blob = new Blob(
      [`Transkrip Obrolan Lyinqi Chat dengan ${displayName} (${contact.pin})\n\n${lines.join('\n')}`],
      { type: 'text/plain;charset=utf-8' }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lumo-chat-${displayName.replace(/\s+/g, '_')}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    onShowToast('Diekspor', 'Riwayat obrolan diunduh sebagai file .txt');
  };

  const handleSend = () => {
    const trimmed = inputText.trim();
    if (!trimmed) return;

    if (editingMessage && onEditMessage) {
      onEditMessage(editingMessage.timestamp, trimmed);
      setEditingMessage(null);
    } else {
      const replyPayload: MessageReply | undefined = replyingTo
        ? {
            text: replyingTo.text.startsWith('[AUDIO]:') ? 'Pesan Suara' : replyingTo.text,
            sender: replyingTo.sender,
            senderName: replyingTo.sender === myPin ? 'Anda' : displayName,
            timestamp: replyingTo.timestamp,
          }
        : undefined;

      onSendMessage(trimmed, false, undefined, replyPayload);
      triggerCanvasEffectFromText(trimmed);
    }

    setInputText('');
    localStorage.removeItem(draftKey);
    setReplyingTo(null);
    setSelectedActionTimestamp(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      handleSend();
    }
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordStreamRef.current = stream;
      audioChunksRef.current = [];
      isRecordCancelledRef.current = false;

      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event) => {
        if (!isRecordCancelledRef.current && event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        if (isRecordCancelledRef.current || audioChunksRef.current.length === 0) {
          audioChunksRef.current = [];
          isRecordCancelledRef.current = false;
          return;
        }
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        if (audioBlob.size === 0) return;
        const reader = new FileReader();
        reader.onloadend = () => {
          const base64Audio = reader.result as string;
          if (base64Audio && !isRecordCancelledRef.current) {
            onSendMessage(`[AUDIO]:${base64Audio}`);
          }
        };
        reader.readAsDataURL(audioBlob);
      };

      mediaRecorder.start();
      setIsRecording(true);
      setRecordSeconds(0);
      recordTimerRef.current = setInterval(() => {
        setRecordSeconds((prev) => prev + 1);
      }, 1000);
    } catch {
      onShowToast('Gagal', 'Izin mikrofon diperlukan untuk merekam pesan suara.');
    }
  };

  const stopAndSendRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      isRecordCancelledRef.current = false;
      mediaRecorderRef.current.stop();
      if (recordStreamRef.current) {
        recordStreamRef.current.getTracks().forEach((t) => t.stop());
        recordStreamRef.current = null;
      }
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      setIsRecording(false);
      setRecordSeconds(0);
    }
  };

  const cancelRecording = () => {
    isRecordCancelledRef.current = true;
    audioChunksRef.current = [];
    if (mediaRecorderRef.current && isRecording) {
      try {
        mediaRecorderRef.current.stop();
      } catch {}
    }
    if (recordStreamRef.current) {
      recordStreamRef.current.getTracks().forEach((t) => t.stop());
      recordStreamRef.current = null;
    }
    if (recordTimerRef.current) clearInterval(recordTimerRef.current);
    setIsRecording(false);
    setRecordSeconds(0);
  };

  const cyclePlaybackSpeed = () => {
    const next: 1 | 1.5 | 2 = playbackSpeed === 1 ? 1.5 : playbackSpeed === 1.5 ? 2 : 1;
    setPlaybackSpeed(next);
    if (activeAudioInstanceRef.current) {
      activeAudioInstanceRef.current.playbackRate = next;
    }
  };

  const handlePlayAudio = (timestamp: number, base64Audio: string) => {
    if (playingAudioTimestamp === timestamp) {
      activeAudioInstanceRef.current?.pause();
      setPlayingAudioTimestamp(null);
      return;
    }

    if (activeAudioInstanceRef.current) {
      activeAudioInstanceRef.current.pause();
    }

    const audio = new Audio(base64Audio);
    audio.playbackRate = playbackSpeed;
    activeAudioInstanceRef.current = audio;
    setPlayingAudioTimestamp(timestamp);

    audio.onended = () => {
      setPlayingAudioTimestamp(null);
    };

    audio.play().catch(() => {
      setPlayingAudioTimestamp(null);
    });
  };

  const displayedMessages = messages.filter((m) => {
    if (onlyStarred && !m.isStarred) return false;
    if (searchQuery.trim()) {
      return m.text.toLowerCase().includes(searchQuery.toLowerCase().trim());
    }
    return true;
  });

  return (
    <div
      className="h-[var(--app-height,100vh)] flex-1 flex flex-col bg-transparent overflow-hidden relative select-none"
      onClick={() => selectedActionTimestamp && setSelectedActionTimestamp(null)}
    >
      {/* WhatsApp / Telegram-inspired Clean Chat Header */}
      <div className="mx-1.5 sm:mx-2 mt-1.5 sm:mt-2 mb-1 h-14 jelly-bar rounded-[26px] px-2 sm:px-3.5 flex items-center justify-between z-20 shrink-0">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <button
            onClick={onBack}
            className="min-h-[42px] min-w-[40px] px-2 rounded-full jelly-row text-sky-600 flex items-center gap-1 transition shrink-0 cursor-pointer jelly-press"
            title="Kembali"
          >
            <i className="fa-solid fa-chevron-left text-sm"></i>
            <span className="text-xs font-semibold hidden sm:inline">Obrolan</span>
          </button>

          <button
            type="button"
            onClick={() => setIsContactInfoOpen(true)}
            className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer hover:opacity-85 transition"
            title="Lihat Info & Ubah Nama Kontak"
          >
            <AvatarView
              name={displayName}
              seed={contact.pin}
              avatarUrl={livePeer?.avatarUrl || contact.avatarUrl}
              size="sm"
              showOnlineDot={true}
              isOnline={isPeerOnline}
            />

            <div className="min-w-0">
              <h3 className="font-semibold text-[14px] truncate leading-tight flex items-center gap-1.5">
                <span className="truncate">{displayName}</span>
                {contact.isMuted && (
                  <i className="fa-solid fa-bell-slash text-[10px] opacity-55 shrink-0" title="Dibisukan"></i>
                )}
                {disappearingTimer > 0 && (
                  <span
                    className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 font-semibold shrink-0"
                    title="Pesan menghilang aktif"
                  >
                    ⏳ {TIMER_LABELS[disappearingTimer]}
                  </span>
                )}
              </h3>

            <div className="text-[11px] leading-tight truncate flex items-center gap-1.5">
              {isPartnerTyping ? (
                <span className="text-sky-600 font-bold">typing...</span>
              ) : isPeerOnline ? (
                <>
                  <span className="text-emerald-600 font-semibold">Online</span>
                  <span className="opacity-35" aria-hidden="true">·</span>
                  <span className="opacity-65 font-mono tabular-nums">{clockText}</span>
                </>
              ) : peerLastSeen ? (
                <>
                  <span className="opacity-60 font-medium">Offline</span>
                  <span className="opacity-35" aria-hidden="true">·</span>
                  <span className="opacity-65 truncate">
                    Dilihat {formatLastSeen(peerLastSeen)}
                  </span>
                </>
              ) : (
                <>
                  <span className="opacity-60 font-medium">Offline</span>
                  <span className="opacity-35" aria-hidden="true">·</span>
                  <span className="opacity-65 font-mono tabular-nums">{clockText}</span>
                </>
              )}
            </div>
          </div>
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => setOnlyStarred((v) => !v)}
            className={`min-h-[38px] min-w-[38px] rounded-full flex items-center justify-center transition cursor-pointer jelly-press ${
              onlyStarred ? 'bg-amber-500 text-white' : 'jelly-row text-sky-600'
            }`}
            title="Pesan Berbintang"
          >
            <i className={`fa-${onlyStarred ? 'solid' : 'regular'} fa-star text-xs`}></i>
          </button>

          <button
            onClick={onStartVoiceCall}
            className="min-h-[38px] min-w-[38px] rounded-full jelly-row text-sky-600 flex items-center justify-center transition cursor-pointer jelly-press"
            title="Panggilan Suara"
          >
            <i className="fa-solid fa-phone text-sm"></i>
          </button>

          <div className="relative" ref={headerMenuRef}>
            <button
              onClick={() => setShowHeaderMenu(!showHeaderMenu)}
              className="min-h-[38px] min-w-[38px] rounded-full jelly-row text-sky-600 flex items-center justify-center transition cursor-pointer jelly-press"
              title="Opsi Obrolan"
            >
              <i className="fa-solid fa-ellipsis text-sm"></i>
            </button>

            {showHeaderMenu && (
              <div className="absolute right-0 top-12 w-56 jelly-glass rounded-[28px] py-2 z-30 animate-fade-in-slide shadow-2xl">
                <button
                  onClick={() => {
                    setIsContactInfoOpen(true);
                    setShowHeaderMenu(false);
                  }}
                  className="w-full px-4 py-2.5 text-left text-xs font-medium jelly-row flex items-center gap-2.5"
                >
                  <i className="fa-regular fa-address-card text-sky-500 w-4"></i>
                  <span>Info &amp; Ubah Nama</span>
                </button>
                {onToggleMute && (
                  <button
                    onClick={() => {
                      onToggleMute();
                      setShowHeaderMenu(false);
                    }}
                    className="w-full px-4 py-2.5 text-left text-xs font-medium jelly-row flex items-center gap-2.5"
                  >
                    <i className={`fa-solid ${contact.isMuted ? 'fa-bell text-emerald-500' : 'fa-bell-slash text-amber-500'} w-4`}></i>
                    <span>{contact.isMuted ? 'Bunyikan Notifikasi' : 'Bisukan Notifikasi'}</span>
                  </button>
                )}
                <button
                  onClick={() => {
                    setShowSearch(!showSearch);
                    setShowHeaderMenu(false);
                  }}
                  className="w-full px-4 py-2.5 text-left text-xs font-medium jelly-row flex items-center gap-2.5"
                >
                  <i className="fa-solid fa-magnifying-glass opacity-65 w-4"></i>
                  <span>{showSearch ? 'Tutup Pencarian' : 'Cari Pesan'}</span>
                </button>
                <button
                  onClick={() => {
                    setIsWallpaperModalOpen(true);
                    setShowHeaderMenu(false);
                  }}
                  className="w-full px-4 py-2.5 text-left text-xs font-medium jelly-row flex items-center gap-2.5"
                >
                  <i className="fa-regular fa-image opacity-65 w-4"></i>
                  <span>Latar Obrolan</span>
                </button>

                {onSetDisappearingTimer && (
                  <div className="px-4 py-2 space-y-1.5 border-y border-slate-400/15 my-1">
                    <div className="text-[10px] font-semibold opacity-65 uppercase tracking-wider">
                      Pesan Menghilang Otomatis
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {([0, 30, 300, 86400] as DisappearingTimer[]).map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => {
                            onSetDisappearingTimer(sec);
                            setShowHeaderMenu(false);
                          }}
                          className={`py-1 rounded-full text-[10px] font-semibold transition ${
                            disappearingTimer === sec
                              ? 'bg-sky-500 text-white'
                              : 'bg-white/50 hover:bg-white/80'
                          }`}
                        >
                          {sec === 0 ? 'Mati' : sec === 30 ? '30d' : sec === 300 ? '5m' : '24j'}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <button
                  onClick={() => {
                    handleExportTxt();
                    setShowHeaderMenu(false);
                  }}
                  className="w-full px-4 py-2.5 text-left text-xs font-medium jelly-row flex items-center gap-2.5"
                >
                  <i className="fa-solid fa-file-export text-sky-500 w-4"></i>
                  <span>Ekspor Chat (.txt)</span>
                </button>

                {onClearChatHistory && (
                  <button
                    onClick={() => {
                      onClearChatHistory();
                      setShowHeaderMenu(false);
                    }}
                    className="w-full px-4 py-2.5 text-left text-xs font-medium jelly-row flex items-center gap-2.5"
                  >
                    <i className="fa-solid fa-broom opacity-65 w-4"></i>
                    <span>Bersihkan Riwayat</span>
                  </button>
                )}
                <div className="my-1 border-t border-slate-400/15"></div>
                <button
                  onClick={() => {
                    onToggleBlock();
                    setShowHeaderMenu(false);
                  }}
                  className="w-full px-4 py-2.5 text-left text-xs font-medium hover:bg-rose-500/15 text-rose-600 flex items-center gap-2.5"
                >
                  <i className="fa-solid fa-ban w-4"></i>
                  <span>{contact.isBlocked ? 'Buka Blokir' : 'Blokir Kontak'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Pinned Message Floating Capsule */}
      {pinnedMessage && (
        <div
          onClick={() => scrollToMessage(pinnedMessage.timestamp)}
          className="mx-3 mb-1 px-4 py-2 jelly-glass rounded-full flex items-center justify-between gap-2 cursor-pointer z-10 shrink-0"
        >
          <div className="flex items-center gap-2 min-w-0 text-xs">
            <i className="fa-solid fa-thumbtack text-sky-500 text-[11px] shrink-0"></i>
            <span className="font-semibold text-sky-600 shrink-0">Disematkan:</span>
            <span className="truncate opacity-80">{pinnedMessage.text}</span>
          </div>
          {onPinMessage && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onPinMessage(null);
              }}
              className="w-6 h-6 rounded-full hover:bg-white/60 flex items-center justify-center text-xs opacity-60 hover:opacity-100"
              title="Lepas Sematan"
            >
              &times;
            </button>
          )}
        </div>
      )}

      {/* In-Chat Search Bar */}
      {showSearch && (
        <div className="mx-3 mb-1 px-3 py-2 jelly-glass rounded-full flex items-center gap-2 shrink-0">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setShowSearchQuery(e.target.value)}
            placeholder="Cari dalam percakapan..."
            className="flex-1 bg-transparent px-2 py-1 text-xs outline-none"
            autoFocus
          />
          {searchQuery && (
            <button
              onClick={() => setShowSearchQuery('')}
              className="text-xs text-sky-600 font-semibold px-2"
            >
              Hapus
            </button>
          )}
        </div>
      )}

      {/* Messages Canvas Wrapper */}
      <div
        className="relative flex-1 flex flex-col overflow-hidden rounded-[24px] sm:rounded-[28px] mx-1 sm:mx-1.5"
        style={activeWallpaper.style}
      >
        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          className="flex-1 overflow-y-auto overscroll-y-contain px-3 sm:px-3.5 py-3 space-y-2.5 relative"
        >
        <EmojiEffectOverlay effect={canvasEffect} />

        {displayedMessages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-4">
            <p className="text-xs opacity-70 font-medium jelly-glass px-5 py-2.5 rounded-full">
              {onlyStarred
                ? 'Belum ada pesan berbintang di obrolan ini.'
                : `Mulai obrolan dengan ${displayName}`}
            </p>
          </div>
        ) : (
          displayedMessages.map((msg, idx) => {
            const isMe = msg.sender === myPin;
            const sticker = !msg.deletedForEveryone
              ? parseEmojiSticker(msg.text)
              : { isSticker: false, emojis: [], count: 0 };
            const contactCard = !msg.deletedForEveryone
              ? parseContactCardMessage(msg.text)
              : null;
            const isLegacyImage = msg.text.startsWith('[IMAGE]:') || msg.text.startsWith('[IMG]:');
            const prevMsg = idx > 0 ? displayedMessages[idx - 1] : undefined;
            const showDateDivider = shouldShowTimeSeparator(prevMsg?.timestamp, msg.timestamp);
            const isActionOpen = selectedActionTimestamp === msg.timestamp;
            const isHighlighted = highlightedTs === msg.timestamp;

            return (
              <React.Fragment key={msg.id || `${msg.sender}_${msg.timestamp}_${idx}`}>
                {showDateDivider && (
                  <div className="flex justify-center py-1.5">
                    <span className="text-[11px] font-medium opacity-75 tabular-nums jelly-glass px-3.5 py-1 rounded-full">
                      {formatDayHeader(msg.timestamp)}
                    </span>
                  </div>
                )}

                <div
                  ref={(el) => {
                    messageRefs.current[msg.timestamp] = el;
                  }}
                  onTouchStart={(e) => {
                    touchStartXRef.current = e.touches[0].clientX;
                  }}
                  onTouchEnd={(e) => {
                    if (touchStartXRef.current !== null) {
                      const dx = e.changedTouches[0].clientX - touchStartXRef.current;
                      if (dx > 55 && !msg.deletedForEveryone) {
                        startReply(msg);
                      }
                      touchStartXRef.current = null;
                    }
                  }}
                  className={`flex flex-col group transition-colors rounded-[24px] ${
                    isMe ? 'items-end' : 'items-start'
                  } ${isHighlighted ? 'bg-sky-400/15 p-1.5 -m-1.5' : ''}`}
                >
                  {sticker.isSticker ? (
                    <div
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedActionTimestamp(isActionOpen ? null : msg.timestamp);
                      }}
                      className={`relative flex flex-col cursor-pointer ${
                        isMe ? 'items-end' : 'items-start'
                      }`}
                    >
                      {msg.replyTo && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            scrollToMessage(msg.replyTo?.timestamp);
                          }}
                          className="mb-1 px-3 py-1.5 rounded-[20px] jelly-glass text-left text-xs max-w-[72%]"
                        >
                          <div className="font-semibold text-[11px] text-sky-600">
                            ↩ {msg.replyTo.senderName || msg.replyTo.sender}
                          </div>
                          <div className="text-[11px] opacity-80 truncate">{msg.replyTo.text}</div>
                        </button>
                      )}

                      <EmojiSticker
                        emojis={sticker.emojis}
                        align={isMe ? 'right' : 'left'}
                        onReplay={(emos) => triggerCanvasEffectFromText(emos.join(''))}
                      />

                      <div className="flex items-center gap-1 text-[10px] opacity-75 font-mono tabular-nums px-2 mt-0.5 select-none">
                        <span>{msg.time}</span>
                        {isMe && (
                          <span
                            className={`font-bold ${
                              msg.status === 'R' ? 'text-sky-500' : 'opacity-70'
                            }`}
                          >
                            {msg.status === 'R' ? '✓✓' : '✓'}
                          </span>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!msg.deletedForEveryone) {
                          setSelectedActionTimestamp(isActionOpen ? null : msg.timestamp);
                        }
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        if (!msg.deletedForEveryone) {
                          onToggleReaction(msg.timestamp, '❤️');
                        }
                      }}
                      className={`relative max-w-[82%] sm:max-w-[68%] px-4 py-2.5 cursor-pointer transition-transform ${
                        isMe ? 'modern-bubble-sent' : 'modern-bubble-received'
                      }`}
                    >
                      {msg.replyTo && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            scrollToMessage(msg.replyTo?.timestamp);
                          }}
                          className={`w-full mb-1.5 px-3 py-1.5 rounded-[18px] text-left text-xs block transition ${
                            isMe
                              ? 'bg-white/18 hover:bg-white/25 text-white'
                              : 'bg-sky-500/10 hover:bg-sky-500/15'
                          }`}
                        >
                          <div
                            className={`font-semibold text-[10px] leading-tight ${
                              isMe ? 'text-white/95' : 'text-sky-600'
                            }`}
                          >
                            ↩ {msg.replyTo.senderName || msg.replyTo.sender}
                          </div>
                          <div className="text-[11px] truncate opacity-85 mt-0.5">
                            {msg.replyTo.text}
                          </div>
                        </button>
                      )}

                      {msg.deletedForEveryone ? (
                        <span className="italic text-xs flex items-center gap-1.5 opacity-75">
                          <i className="fa-solid fa-ban text-[11px]"></i> Pesan ditarik.
                        </span>
                      ) : contactCard ? (
                        <ContactCardBubble
                          card={contactCard}
                          isMe={isMe}
                          onStartChat={onSelectSharedContact}
                        />
                      ) : msg.text.startsWith('[AUDIO]:') ? (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="flex items-center gap-2.5 py-0.5 min-w-[195px]"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              handlePlayAudio(msg.timestamp, msg.text.replace('[AUDIO]:', ''))
                            }
                            className={`w-9 h-9 rounded-full flex items-center justify-center transition ${
                              isMe ? 'bg-white text-sky-600' : 'bg-sky-500 text-white'
                            }`}
                          >
                            <i
                              className={`fa-solid ${
                                playingAudioTimestamp === msg.timestamp ? 'fa-pause' : 'fa-play'
                              } text-xs ml-0.5`}
                            ></i>
                          </button>
                          <div className="flex-1">
                            <div className="flex items-center gap-1 h-3">
                              <span className={`w-1 h-2 rounded-full ${isMe ? 'bg-white/60' : 'bg-slate-400'}`}></span>
                              <span className={`w-1 h-3 rounded-full ${isMe ? 'bg-white' : 'bg-sky-500'}`}></span>
                              <span className={`w-1 h-3.5 rounded-full ${isMe ? 'bg-white' : 'bg-sky-500'}`}></span>
                              <span className={`w-1 h-2 rounded-full ${isMe ? 'bg-white/60' : 'bg-slate-400'}`}></span>
                              <span className={`w-1 h-3 rounded-full ${isMe ? 'bg-white' : 'bg-sky-500'}`}></span>
                            </div>
                            <span className="text-[10px] mt-0.5 block opacity-80">Pesan Suara</span>
                          </div>
                          <button
                            type="button"
                            onClick={cyclePlaybackSpeed}
                            className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold transition ${
                              isMe ? 'bg-white/20 text-white' : 'bg-sky-500/15 text-sky-600'
                            }`}
                            title="Kecepatan Putar"
                          >
                            {playbackSpeed}x
                          </button>
                        </div>
                      ) : isLegacyImage ? (
                        <span className="italic text-xs flex items-center gap-1.5 opacity-75">
                          <i className="fa-regular fa-image text-[11px]"></i> Media foto
                        </span>
                      ) : (
                        <RichMessageText
                          text={msg.text}
                          isMe={isMe}
                          onSelectPin={onOpenPin}
                          onOpenUrl={onOpenUrl}
                        />
                      )}

                      <div
                        className={`flex items-center justify-end gap-1.5 mt-1 text-[10px] font-mono tabular-nums select-none ${
                          isMe ? 'text-white/80' : 'opacity-65'
                        }`}
                      >
                        {msg.expiresAt && <i className="fa-regular fa-hourglass-half text-[9px]"></i>}
                        {msg.isStarred && (
                          <i
                            className={`fa-solid fa-star text-[9px] ${
                              isMe ? 'text-white' : 'text-amber-500'
                            }`}
                          ></i>
                        )}
                        {msg.isEdited && <span className="italic font-sans text-[9px]">diedit</span>}
                        <span>{msg.time}</span>
                        {isMe && (
                          <span
                            className={`font-bold text-[11px] font-sans ${
                              msg.status === 'R' ? 'text-white' : 'text-white/70'
                            }`}
                            title={msg.status === 'R' ? 'Dibaca' : 'Terkirim'}
                          >
                            {msg.status === 'R' ? '✓✓' : '✓'}
                          </span>
                        )}
                      </div>

                      {msg.reactions && Object.keys(msg.reactions).length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1.5">
                          {Object.entries(msg.reactions).map(([emoji, users]) => {
                            if (!users || users.length === 0) return null;
                            const isMine = users.includes(myPin);
                            return (
                              <button
                                key={emoji}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleReaction(msg.timestamp, emoji);
                                }}
                                className={`text-[10px] px-2.5 py-0.5 rounded-full flex items-center gap-1 transition ${
                                  isMine
                                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
                                    : 'bg-white/75 text-slate-700'
                                }`}
                              >
                                <span>{emoji}</span>
                                <span className="tabular-nums">{users.length}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Touch & Click Friendly Liquid Glass Tapback + Action Bar */}
                  {isActionOpen && !msg.deletedForEveryone && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="mt-1.5 jelly-glass rounded-[26px] p-2.5 z-30 animate-fade-in-slide space-y-2 max-w-[300px]"
                    >
                      {!sticker.isSticker && (
                        <div className="flex items-center justify-between gap-1 px-1 pb-2 border-b border-slate-400/15">
                          {['❤️', '👍', '😂', '☺️', '😮', '😢', '🔥'].map((emoji) => (
                            <button
                              key={emoji}
                              type="button"
                              onClick={() => {
                                onToggleReaction(msg.timestamp, emoji);
                                setSelectedActionTimestamp(null);
                              }}
                              className="w-8 h-8 rounded-full hover:bg-white/60 active:scale-125 flex items-center justify-center text-base transition"
                            >
                              {emoji}
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => startReply(msg)}
                          className="px-3 py-1.5 rounded-full bg-white/65 hover:bg-white text-[11px] font-semibold text-slate-800 flex items-center gap-1"
                        >
                          <i className="fa-solid fa-reply text-sky-500"></i>
                          <span>Balas</span>
                        </button>

                        {!msg.text.startsWith('[AUDIO]:') && !isLegacyImage && (
                          <button
                            type="button"
                            onClick={() => {
                              handleCopyText(msg.text);
                              setSelectedActionTimestamp(null);
                            }}
                            className="px-3 py-1.5 rounded-full bg-white/65 hover:bg-white text-[11px] font-semibold text-slate-800 flex items-center gap-1"
                          >
                            <i className="fa-regular fa-copy opacity-65"></i>
                            <span>Salin</span>
                          </button>
                        )}

                        {onPinMessage && (
                          <button
                            type="button"
                            onClick={() => {
                              onPinMessage(msg);
                              setSelectedActionTimestamp(null);
                            }}
                            className="px-3 py-1.5 rounded-full bg-white/65 hover:bg-white text-[11px] font-semibold text-slate-800 flex items-center gap-1"
                          >
                            <i className="fa-solid fa-thumbtack text-sky-500"></i>
                            <span>Sematkan</span>
                          </button>
                        )}

                        {isMe && !msg.text.startsWith('[AUDIO]:') && !isLegacyImage && !sticker.isSticker && onEditMessage && (
                          <button
                            type="button"
                            onClick={() => {
                              setReplyingTo(null);
                              setEditingMessage(msg);
                              setInputText(msg.text);
                              setSelectedActionTimestamp(null);
                              setTimeout(() => inputRef.current?.focus(), 50);
                            }}
                            className="px-3 py-1.5 rounded-full bg-white/65 hover:bg-white text-[11px] font-semibold text-slate-800 flex items-center gap-1"
                          >
                            <i className="fa-solid fa-pen text-indigo-500"></i>
                            <span>Edit</span>
                          </button>
                        )}

                        {onForwardMessage && !isLegacyImage && (
                          <button
                            type="button"
                            onClick={() => {
                              setForwardText(msg.text);
                              setSelectedActionTimestamp(null);
                            }}
                            className="px-3 py-1.5 rounded-full bg-white/65 hover:bg-white text-[11px] font-semibold text-slate-800 flex items-center gap-1"
                          >
                            <i className="fa-solid fa-share text-emerald-500"></i>
                            <span>Teruskan</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            onToggleStar(msg.timestamp);
                            setSelectedActionTimestamp(null);
                          }}
                          className="px-3 py-1.5 rounded-full bg-white/65 hover:bg-white text-[11px] font-semibold text-slate-800 flex items-center gap-1"
                        >
                          <i className={`fa-solid fa-star ${msg.isStarred ? 'text-amber-500' : 'opacity-55'}`}></i>
                          <span>Bintang</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setMessageToDelete(msg);
                            setSelectedActionTimestamp(null);
                          }}
                          className="px-3 py-1.5 rounded-full bg-rose-500/15 hover:bg-rose-500/25 text-[11px] font-semibold text-rose-600 flex items-center gap-1"
                        >
                          <i className="fa-regular fa-trash-can"></i>
                          <span>Hapus</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </React.Fragment>
            );
          })
        )}

        {/* Liquid Glass 3-Dot Typing Bubble */}
        {isPartnerTyping && (
          <div className="flex items-start pt-1 animate-fade-in-slide">
            <div className="modern-bubble-received px-4 py-2.5 inline-flex items-center gap-2">
              <div className="inline-flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-bounce [animation-delay:0ms]" />
                <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-bounce [animation-delay:150ms]" />
                <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-bounce [animation-delay:300ms]" />
              </div>
              <span className="text-[11px] font-semibold opacity-65">typing...</span>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
        </div>

        {showScrollBottom && (
          <button
            type="button"
            onClick={() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })}
            className="absolute bottom-3.5 right-3.5 w-10 h-10 rounded-full jelly-glass text-sky-600 flex items-center justify-center z-20 cursor-pointer jelly-press shadow-lg"
            title="Ke pesan terbaru"
          >
            <i className="fa-solid fa-chevron-down text-xs"></i>
          </button>
        )}
      </div>

      {/* Reply Banner */}
      {replyingTo && (
        <div className="mx-3 mb-1 px-4 py-2 jelly-glass rounded-[22px] flex items-center justify-between shrink-0">
          <div className="text-xs min-w-0">
            <div className="font-semibold text-[11px] text-sky-600">
              Membalas {replyingTo.sender === myPin ? 'Anda' : displayName}
            </div>
            <div className="opacity-75 truncate text-[11px] mt-0.5">
              {replyingTo.text.startsWith('[AUDIO]:') ? 'Pesan Suara' : replyingTo.text}
            </div>
          </div>
          <button
            onClick={() => setReplyingTo(null)}
            className="w-7 h-7 rounded-full hover:bg-white/50 flex items-center justify-center text-sm font-bold ml-2"
          >
            &times;
          </button>
        </div>
      )}

      {/* Edit Mode Banner */}
      {editingMessage && (
        <div className="mx-3 mb-1 px-4 py-2 jelly-glass rounded-[22px] flex items-center justify-between shrink-0">
          <div className="text-xs text-sky-600 flex items-center gap-1.5 font-semibold">
            <i className="fa-solid fa-pen text-[10px]"></i>
            <span>Mengedit Pesan</span>
          </div>
          <button
            onClick={() => {
              setEditingMessage(null);
              setInputText('');
            }}
            className="text-xs text-sky-600 font-semibold"
          >
            Batal
          </button>
        </div>
      )}

      {/* Quick Replies Tray */}
      {showQuickReplies && (
        <div className="mx-3 mb-1 px-3 py-2 jelly-glass rounded-full flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0">
          {QUICK_REPLIES.map((text) => (
            <button
              key={text}
              onClick={() => {
                onSendMessage(text);
                triggerCanvasEffectFromText(text);
                setShowQuickReplies(false);
              }}
              className="px-3.5 py-1.5 jelly-glass hover:brightness-105 rounded-full text-xs font-medium whitespace-nowrap transition shrink-0 jelly-press"
            >
              {text}
            </button>
          ))}
        </div>
      )}

      {/* Floating Liquid Glass Jelly Composer Bar (Keyboard Only for Emoji Effects) */}
      <div className="mx-2 mb-2 px-2.5 py-2 jelly-bar rounded-[30px] flex items-center gap-2 relative select-none shrink-0">
        {isRecording ? (
          <div className="flex-1 bg-rose-500/12 rounded-full px-4 py-1.5 flex items-center justify-between text-rose-600">
            <div className="flex items-center gap-2.5">
              <span className="font-semibold text-xs">Merekam...</span>
              <span className="font-mono text-xs font-bold tabular-nums">
                00:{recordSeconds.toString().padStart(2, '0')}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={cancelRecording}
                className="opacity-70 hover:opacity-100 text-xs px-2.5 py-1 font-semibold"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={stopAndSendRecording}
                className="ios-btn-primary min-h-[34px] px-4 py-1"
              >
                Kirim
              </button>
            </div>
          </div>
        ) : (
          <div className="relative flex items-center gap-2 w-full">
            <div className="relative" ref={plusMenuRef}>
              <button
                type="button"
                onClick={() => setShowPlusMenu(!showPlusMenu)}
                className={`w-10 h-10 rounded-full flex items-center justify-center transition shrink-0 cursor-pointer jelly-press ${
                  showPlusMenu ? 'bg-sky-500 text-white' : 'jelly-glass text-sky-600'
                }`}
                title="Menu Pesan"
              >
                <i className="fa-solid fa-plus text-sm"></i>
              </button>

              {showPlusMenu && (
                <div className="absolute bottom-14 left-0 w-52 jelly-glass rounded-[26px] py-2 z-30 animate-fade-in-slide shadow-2xl">
                  <button
                    type="button"
                    onClick={() => {
                      setShowQuickReplies(!showQuickReplies);
                      setShowPlusMenu(false);
                    }}
                    className="w-full px-4 py-2.5 text-left text-xs font-medium jelly-row flex items-center gap-2.5"
                  >
                    <i className="fa-solid fa-bolt text-sky-500 w-4"></i>
                    <span>Balasan Cepat</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowPlusMenu(false);
                      onOpenSchedule();
                    }}
                    className="w-full px-4 py-2.5 text-left text-xs font-medium jelly-row flex items-center gap-2.5"
                  >
                    <i className="fa-regular fa-clock text-indigo-500 w-4"></i>
                    <span>Jadwalkan Pesan</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowPlusMenu(false);
                      setIsShareContactOpen(true);
                    }}
                    className="w-full px-4 py-2.5 text-left text-xs font-medium jelly-row flex items-center gap-2.5"
                  >
                    <i className="fa-regular fa-address-card text-emerald-500 w-4"></i>
                    <span>Bagikan Kontak</span>
                  </button>
                </div>
              )}
            </div>

            <div className="flex-1 min-w-0 flex items-center jelly-glass rounded-full pl-4 pr-1.5 py-1 transition">
              <input
                ref={inputRef}
                type="text"
                value={inputText}
                onFocus={handleInputFocus}
                onBlur={handleInputBlur}
                onChange={handleInputChange}
                onKeyDown={handleKeyDown}
                placeholder={replyingTo ? 'Tulis balasan...' : 'Tulis pesan...'}
                className="flex-1 min-w-0 bg-transparent text-[14px] sm:text-xs outline-none placeholder:opacity-55 py-1.5"
              />

              {inputText.trim() ? (
                <button
                  type="button"
                  onClick={handleSend}
                  className="w-8 h-8 rounded-full bg-sky-500 hover:bg-sky-600 active:scale-95 text-white flex items-center justify-center transition shrink-0 cursor-pointer shadow-sm"
                  title="Kirim"
                >
                  <i className="fa-solid fa-arrow-up text-xs"></i>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={startRecording}
                  className="w-8 h-8 rounded-full opacity-70 hover:text-sky-600 hover:opacity-100 flex items-center justify-center transition shrink-0 cursor-pointer"
                  title="Pesan Suara"
                >
                  <i className="fa-solid fa-microphone text-xs"></i>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <WallpaperModal
        isOpen={isWallpaperModalOpen}
        activeWallpaperId={wallpaperId}
        onClose={() => setIsWallpaperModalOpen(false)}
        onSelectWallpaper={handleSelectWallpaper}
      />

      <ShareContactModal
        isOpen={isShareContactOpen}
        contacts={contacts}
        onClose={() => setIsShareContactOpen(false)}
        onShareContact={(c) => {
          const payload = `[CONTACT]:${JSON.stringify({
            pin: c.pin,
            name: c.customNickname || c.name,
          })}`;
          onSendMessage(payload);
        }}
      />

      <DeleteMessageModal
        isOpen={!!messageToDelete}
        isMyMessage={messageToDelete?.sender === myPin}
        messageText={messageToDelete?.text || ''}
        onClose={() => setMessageToDelete(null)}
        onDeleteForMe={() => {
          if (messageToDelete) {
            onDeleteMessageForMe(messageToDelete.timestamp);
            setMessageToDelete(null);
          }
        }}
        onDeleteForEveryone={() => {
          if (messageToDelete) {
            onDeleteMessageForEveryone(messageToDelete.timestamp);
            setMessageToDelete(null);
          }
        }}
      />

      <ContactInfoModal
        isOpen={isContactInfoOpen}
        contact={contact}
        isOnline={isPeerOnline}
        lastSeen={peerLastSeen}
        disappearingTimer={disappearingTimer}
        starredCount={messages.filter((m) => m.isStarred && !m.deletedForEveryone).length}
        onClose={() => setIsContactInfoOpen(false)}
        onEditNickname={() => onEditNickname?.()}
        onStartVoiceCall={onStartVoiceCall}
        onToggleMute={() => onToggleMute?.()}
        onTogglePin={() => onTogglePinContact?.()}
        onSetDisappearingTimer={(sec) => onSetDisappearingTimer?.(sec)}
        onToggleStarredFilter={() => setOnlyStarred((v) => !v)}
        onToggleBlock={onToggleBlock}
        onClearHistory={() => onClearChatHistory?.()}
        onCopyPin={(pin) => {
          if (onCopyPin) {
            onCopyPin(pin);
          } else {
            navigator.clipboard?.writeText(pin);
            onShowToast('ID Disalin', `ID ${pin} disalin.`);
          }
        }}
      />

      <ForwardModal
        isOpen={!!forwardText}
        messagePreview={forwardText || ''}
        contacts={contacts}
        groups={groups}
        onClose={() => setForwardText(null)}
        onForward={(targetPins, targetGroupIds) => {
          if (forwardText && onForwardMessage) {
            onForwardMessage(forwardText, targetPins, targetGroupIds);
          }
          setForwardText(null);
        }}
      />
    </div>
  );
};
