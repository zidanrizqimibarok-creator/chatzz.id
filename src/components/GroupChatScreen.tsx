import React, { useState, useRef, useEffect } from 'react';
import { GroupRoom, Contact, Message, MessageReply, PinnedMessageInfo, PollData } from '../types';
import { WallpaperModal, WALLPAPER_PRESETS } from './Modals/WallpaperModal';
import { DeleteMessageModal } from './Modals/DeleteMessageModal';
import { GroupInfoModal } from './Modals/GroupInfoModal';
import { PollModal } from './Modals/PollModal';
import { ShareContactModal } from './Modals/ShareContactModal';
import { ForwardModal } from './Modals/ForwardModal';
import { RichMessageText } from './RichMessageText';
import { EmojiSticker } from './EmojiSticker';
import { EmojiEffectOverlay } from './EmojiEffectOverlay';
import { PollMessageCard, parsePollMessage } from './PollMessageCard';
import { ContactCardBubble, parseContactCardMessage } from './ContactCardBubble';
import { AvatarView } from './AvatarView';
import {
  CanvasEmojiEffectSpec,
  detectCanvasEmojiEffect,
  parseEmojiSticker,
} from '../utils/emojiSticker';
import { formatClockTime, formatDayHeader, shouldShowTimeSeparator } from '../utils/dateTime';

interface Props {
  myPin: string;
  myName: string;
  group: GroupRoom;
  contacts: Contact[];
  groups?: GroupRoom[];
  messages: Message[];
  onlinePeers?: Record<string, { name?: string; avatarUrl?: string; status: string; lastSeen: number }>;
  typingMembers?: { pin: string; name: string }[];
  pinnedMessage?: PinnedMessageInfo | null;
  onBack: () => void;
  onSendMessage: (text: string, caption?: string, replyTo?: MessageReply) => void;
  onEditMessage?: (timestamp: number, newText: string) => void;
  onSendTypingStatus?: (isTyping: boolean) => void;
  onVotePoll?: (msgTimestamp: number, pollId: string, optionId: string) => void;
  onPinMessage?: (msg: Message | null) => void;
  onToggleStar: (timestamp: number) => void;
  onToggleReaction: (timestamp: number, emoji: string) => void;
  onDeleteMessageForMe: (timestamp: number) => void;
  onDeleteMessageForEveryone?: (timestamp: number) => void;
  onClearGroupHistory: () => void;
  onUpdateGroupName: (groupId: string, newName: string) => void;
  onAddMembers: (groupId: string, newPins: string[]) => void;
  onRemoveMember: (groupId: string, pinToRemove: string) => void;
  onLeaveGroup: (groupId: string) => void;
  onSelectDirectContact: (contact: Contact) => void;
  onSelectSharedContact?: (pin: string, name: string) => void;
  onEditMemberNickname?: (pin: string, currentName: string) => void;
  onToggleMuteGroup?: (groupId: string) => void;
  onForwardMessage?: (text: string, targetPins: string[], targetGroupIds: string[]) => void;
  onOpenPin?: (pin: string) => void;
  onOpenUrl?: (url: string) => void;
  onShowToast: (title: string, body: string) => void;
  onCopyPin: (pin: string) => void;
}

const QUICK_GROUP_REPLIES = [
  'Halo semua! 👋',
  'Ada kabar apa hari ini? 🤔',
  'Siap gas! 🚀',
  'Oke mantap 👍',
  'Lagi otw ya 🛵',
];

const MEMBER_COLOR_CLASSES = [
  'text-rose-500',
  'text-emerald-600',
  'text-indigo-500',
  'text-amber-600',
  'text-purple-600',
  'text-sky-600',
];

function getMemberColorClass(pin: string) {
  let hash = 0;
  for (let i = 0; i < pin.length; i++) {
    hash = (hash << 5) - hash + pin.charCodeAt(i);
    hash |= 0;
  }
  return MEMBER_COLOR_CLASSES[Math.abs(hash) % MEMBER_COLOR_CLASSES.length];
}

export const GroupChatScreen: React.FC<Props> = ({
  myPin,
  myName,
  group,
  contacts,
  groups = [],
  messages,
  onlinePeers = {},
  typingMembers = [],
  pinnedMessage = null,
  onBack,
  onSendMessage,
  onEditMessage,
  onSendTypingStatus,
  onVotePoll,
  onPinMessage,
  onToggleStar,
  onToggleReaction,
  onDeleteMessageForMe,
  onDeleteMessageForEveryone,
  onUpdateGroupName,
  onAddMembers,
  onRemoveMember,
  onLeaveGroup,
  onSelectDirectContact,
  onSelectSharedContact,
  onEditMemberNickname,
  onToggleMuteGroup,
  onForwardMessage,
  onOpenPin,
  onOpenUrl,
  onShowToast,
  onCopyPin,
}) => {
  const draftKey = `lumo_draft_grp_${group.id}`;
  const [inputText, setInputText] = useState(() => localStorage.getItem(draftKey) || '');
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [onlyStarred, setOnlyStarred] = useState(false);
  const [showQuickReplies, setShowQuickReplies] = useState(false);
  const [showPlusMenu, setShowPlusMenu] = useState(false);
  const [isPollModalOpen, setIsPollModalOpen] = useState(false);
  const [isShareContactOpen, setIsShareContactOpen] = useState(false);
  const [forwardText, setForwardText] = useState<string | null>(null);
  const [clockText, setClockText] = useState(() => formatClockTime(Date.now()));
  const [canvasEffect, setCanvasEffect] = useState<CanvasEmojiEffectSpec | null>(null);

  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [editingMessage, setEditingMessage] = useState<Message | null>(null);
  const [selectedActionTs, setSelectedActionTs] = useState<number | null>(null);
  const [highlightedTs, setHighlightedTs] = useState<number | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const [wallpaperId, setWallpaperId] = useState<string>(() => {
    return (
      localStorage.getItem(`chatzz_wallpaper_${group.id}`) ||
      localStorage.getItem('chatzz_wallpaper') ||
      'jelly-aurora'
    );
  });
  const [isWallpaperModalOpen, setIsWallpaperModalOpen] = useState(false);
  const [isGroupInfoOpen, setIsGroupInfoOpen] = useState(false);
  const [messageToDelete, setMessageToDelete] = useState<Message | null>(null);

  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [playbackSpeed, setPlaybackSpeed] = useState<1 | 1.5 | 2>(1);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<NodeJS.Timeout | null>(null);
  const recordStreamRef = useRef<MediaStream | null>(null);
  const isRecordCancelledRef = useRef<boolean>(false);

  const [playingAudioTimestamp, setPlayingAudioTimestamp] = useState<number | null>(null);
  const activeAudioInstanceRef = useRef<HTMLAudioElement | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const plusMenuRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const focusKeepaliveRef = useRef<NodeJS.Timeout | null>(null);
  const touchStartXRef = useRef<number | null>(null);
  const messageRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const lastSeenMsgTsRef = useRef<number>(
    messages.length > 0 ? messages[messages.length - 1].timestamp : 0
  );
  const effectClearTimerRef = useRef<NodeJS.Timeout | null>(null);

  const activeWallpaper =
    WALLPAPER_PRESETS.find((wp) => wp.id === wallpaperId) || WALLPAPER_PRESETS[0];

  useEffect(() => {
    setInputText(localStorage.getItem(`lumo_draft_grp_${group.id}`) || '');
  }, [group.id]);

  useEffect(() => {
    if (inputText.trim()) {
      localStorage.setItem(`lumo_draft_grp_${group.id}`, inputText);
    } else {
      localStorage.removeItem(`lumo_draft_grp_${group.id}`);
    }
  }, [inputText, group.id]);

  useEffect(() => {
    const timer = setInterval(() => {
      setClockText(formatClockTime(Date.now()));
    }, 10000);
    return () => clearInterval(timer);
  }, []);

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
  }, [messages.length, typingMembers.length, showScrollBottom]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (plusMenuRef.current && !plusMenuRef.current.contains(e.target as Node)) {
        setShowPlusMenu(false);
      }
    };
    if (showPlusMenu) document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [showPlusMenu]);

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
      onSendTypingStatus?.(false);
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
    localStorage.setItem(`chatzz_wallpaper_${group.id}`, newWpId);
    onShowToast('Latar Diperbarui', 'Latar belakang grup berhasil diubah.');
  };

  const getMemberDisplayName = (pin: string, senderName?: string) => {
    if (pin === myPin) return 'Kamu';
    const c = contacts.find((contact) => contact.pin === pin);
    if (c) return c.customNickname || c.name;
    if (senderName) return senderName;
    return `User ${pin.substring(2, 6)}`;
  };

  const startReply = (msg: Message) => {
    setEditingMessage(null);
    setReplyingTo(msg);
    setSelectedActionTs(null);
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  const handleCopyText = (text: string) => {
    navigator.clipboard?.writeText(text).then(() => {
      onShowToast('Disalin', 'Teks pesan disalin.');
    });
  };

  const handleExportTxt = () => {
    const lines = messages
      .filter((m) => !m.deletedForEveryone)
      .map((m) => {
        const who = getMemberDisplayName(m.sender, m.senderName);
        return `[${m.time}] ${who}: ${m.text}`;
      });
    const blob = new Blob([`Transkrip Grup Lyinqi Chat "${group.name}"\n\n${lines.join('\n')}`], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lumo-grup-${group.name.replace(/\s+/g, '_')}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    onShowToast('Diekspor', 'Transkrip grup berhasil diunduh.');
  };

  const handleInputFocus = () => {
    onSendTypingStatus?.(true);
    if (focusKeepaliveRef.current) clearInterval(focusKeepaliveRef.current);
    focusKeepaliveRef.current = setInterval(() => {
      onSendTypingStatus?.(true);
    }, 3500);
  };

  const handleInputBlur = () => {
    if (focusKeepaliveRef.current) {
      clearInterval(focusKeepaliveRef.current);
      focusKeepaliveRef.current = null;
    }
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    onSendTypingStatus?.(false);
  };

  const handleSend = () => {
    const trimmed = inputText.trim();
    if (!trimmed) return;

    if (editingMessage && onEditMessage) {
      onEditMessage(editingMessage.timestamp, trimmed);
      setEditingMessage(null);
      setInputText('');
      localStorage.removeItem(draftKey);
      return;
    }

    const replyPayload: MessageReply | undefined = replyingTo
      ? {
          text: replyingTo.text.startsWith('[AUDIO]:') ? 'Pesan Suara' : replyingTo.text,
          sender: replyingTo.sender,
          senderName: getMemberDisplayName(replyingTo.sender, replyingTo.senderName),
          timestamp: replyingTo.timestamp,
        }
      : undefined;

    onSendMessage(trimmed, undefined, replyPayload);
    triggerCanvasEffectFromText(trimmed);
    setInputText('');
    localStorage.removeItem(draftKey);
    setReplyingTo(null);
    setSelectedActionTs(null);
  };

  const handleCreatePoll = (poll: PollData) => {
    onSendMessage(`[POLL]:${JSON.stringify(poll)}`);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      handleSend();
    }
  };

  const handleStartRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordStreamRef.current = stream;
      isRecordCancelledRef.current = false;

      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (!isRecordCancelledRef.current && e.data.size > 0) {
          audioChunksRef.current.push(e.data);
        }
      };

      mediaRecorder.onstop = () => {
        if (recordStreamRef.current) {
          recordStreamRef.current.getTracks().forEach((track) => track.stop());
          recordStreamRef.current = null;
        }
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
      onShowToast('Mikrofon Gagal', 'Izinkan akses mikrofon untuk merekam VN.');
    }
  };

  const handleStopRecording = (shouldSend = true) => {
    isRecordCancelledRef.current = !shouldSend;
    if (!shouldSend) {
      audioChunksRef.current = [];
    }
    if (recordTimerRef.current) clearInterval(recordTimerRef.current);

    if (mediaRecorderRef.current) {
      try {
        mediaRecorderRef.current.stop();
      } catch {}
    }
    if (recordStreamRef.current) {
      recordStreamRef.current.getTracks().forEach((track) => track.stop());
      recordStreamRef.current = null;
    }

    setIsRecording(false);
    setRecordSeconds(0);
    mediaRecorderRef.current = null;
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

    audio.onended = () => setPlayingAudioTimestamp(null);
    audio.onerror = () => {
      setPlayingAudioTimestamp(null);
      onShowToast('Pemutaran Gagal', 'Audio tidak dapat diputar.');
    };

    audio.play().catch(() => setPlayingAudioTimestamp(null));
  };

  let filteredMessages = messages;
  if (onlyStarred) {
    filteredMessages = filteredMessages.filter((m) => m.isStarred);
  }
  if (searchQuery.trim()) {
    const q = searchQuery.toLowerCase();
    filteredMessages = filteredMessages.filter((m) => {
      const textMatch = m.text.toLowerCase().includes(q);
      const senderMatch =
        m.sender.toLowerCase().includes(q) ||
        (m.senderName && m.senderName.toLowerCase().includes(q));
      return textMatch || senderMatch;
    });
  }

  const formatRecordTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const onlineMembersCount = group.members.filter((pin) => {
    if (pin === myPin) return true;
    const peer = onlinePeers[pin];
    if (peer) return peer.status === 'online';
    const c = contacts.find((ct) => ct.pin === pin);
    return !!c?.isOnline;
  }).length;

  return (
    <div
      className="absolute inset-0 h-[var(--app-height,100vh)] bg-transparent flex flex-col z-20 select-none"
      onClick={() => selectedActionTs && setSelectedActionTs(null)}
    >
      {/* WhatsApp / Telegram-inspired Clean Group Header */}
      <div className="mx-1.5 sm:mx-2 mt-1.5 sm:mt-2 mb-1 h-14 jelly-bar rounded-[26px] px-2 sm:px-3.5 flex items-center justify-between z-20 shrink-0">
        <div className="flex items-center gap-1.5 sm:gap-2 overflow-hidden">
          <button
            onClick={onBack}
            className="min-h-[42px] min-w-[40px] px-2 rounded-full jelly-row text-sky-600 flex items-center gap-1 transition shrink-0 cursor-pointer jelly-press"
            title="Kembali"
          >
            <i className="fa-solid fa-chevron-left text-sm"></i>
            <span className="text-xs font-semibold hidden sm:inline">Obrolan</span>
          </button>

          <div
            onClick={() => setIsGroupInfoOpen(true)}
            className="flex items-center gap-2.5 cursor-pointer truncate"
          >
            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-emerald-400 to-teal-600 flex items-center justify-center text-white text-xs font-bold shrink-0 border border-white/50 shadow-sm">
              <i className="fa-solid fa-users"></i>
            </div>

            <div className="truncate">
              <h3 className="font-semibold text-[14px] leading-tight truncate flex items-center gap-1.5">
                <span className="truncate">{group.name}</span>
                {group.isMuted && (
                  <i className="fa-solid fa-bell-slash text-[10px] opacity-55 shrink-0" title="Dibisukan"></i>
                )}
              </h3>
              <p className="text-[11px] opacity-75 truncate flex items-center gap-1.5">
                {typingMembers.length > 0 ? (
                  <span className="text-sky-600 font-bold">
                    {typingMembers[0].name} typing...
                  </span>
                ) : (
                  <>
                    <span className="tabular-nums">{group.members.length} anggota</span>
                    <span className="opacity-35" aria-hidden="true">·</span>
                    <span className="text-emerald-600 font-semibold tabular-nums">
                      {onlineMembersCount} online
                    </span>
                    <span className="opacity-35 hidden sm:inline" aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums hidden sm:inline">{clockText}</span>
                  </>
                )}
              </p>
            </div>
          </div>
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
            onClick={() => setShowSearch(!showSearch)}
            className={`min-h-[38px] min-w-[38px] rounded-full flex items-center justify-center transition cursor-pointer jelly-press ${
              showSearch ? 'bg-sky-500 text-white' : 'jelly-row text-sky-600'
            }`}
            title="Cari Pesan"
          >
            <i className="fa-solid fa-magnifying-glass text-xs"></i>
          </button>

          <button
            onClick={() => setIsWallpaperModalOpen(true)}
            className="min-h-[38px] min-w-[38px] rounded-full jelly-row text-sky-600 flex items-center justify-center transition cursor-pointer jelly-press"
            title="Latar Obrolan"
          >
            <i className="fa-regular fa-image text-xs"></i>
          </button>

          <button
            onClick={() => setIsGroupInfoOpen(true)}
            className="min-h-[38px] min-w-[38px] rounded-full jelly-row text-sky-600 flex items-center justify-center transition cursor-pointer jelly-press"
            title="Info Grup"
          >
            <i className="fa-solid fa-circle-info text-sm"></i>
          </button>
        </div>
      </div>

      {/* Pinned Banner */}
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
              className="w-6 h-6 rounded-full hover:bg-white/60 flex items-center justify-center text-xs opacity-60"
            >
              &times;
            </button>
          )}
        </div>
      )}

      {showSearch && (
        <div className="mx-3 mb-1 px-3 py-2 jelly-glass rounded-full flex items-center gap-2 text-xs shrink-0">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari pesan di grup..."
            className="flex-1 bg-transparent px-2 py-1 text-xs outline-none"
            autoFocus
          />
          <button
            onClick={handleExportTxt}
            className="px-3 py-1 rounded-full bg-sky-500/15 text-sky-600 font-semibold text-[11px]"
          >
            Ekspor .txt
          </button>
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="text-sky-600 text-xs px-2 font-semibold"
            >
              Hapus
            </button>
          )}
        </div>
      )}

      {/* Messages Flow Wrapper */}
      <div
        className="relative flex-1 flex flex-col overflow-hidden rounded-[28px] mx-1.5"
        style={activeWallpaper.style}
      >
        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          className="flex-1 overflow-y-auto px-3.5 py-3 space-y-2.5 relative"
        >
        <EmojiEffectOverlay effect={canvasEffect} />

        {filteredMessages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-4">
            <p className="text-xs font-medium opacity-70 jelly-glass px-5 py-2.5 rounded-full">
              {onlyStarred
                ? 'Belum ada pesan berbintang di grup.'
                : searchQuery
                ? 'Tidak ada pesan yang cocok.'
                : `Mulai obrolan di ${group.name}`}
            </p>
          </div>
        ) : (
          filteredMessages.map((msg, index) => {
            const isMe = msg.sender === myPin;
            const isLegacyImage = msg.text.startsWith('[IMG]:') || msg.text.startsWith('[IMAGE]:');
            const isAudio = msg.text.startsWith('[AUDIO]:');
            const audioSrc = isAudio ? msg.text.substring(8) : '';
            const poll = !msg.deletedForEveryone ? parsePollMessage(msg.text) : null;
            const contactCard = !msg.deletedForEveryone ? parseContactCardMessage(msg.text) : null;
            const memberColor = getMemberColorClass(msg.sender);
            const senderDisplayName = getMemberDisplayName(msg.sender, msg.senderName);
            const sticker = !msg.deletedForEveryone
              ? parseEmojiSticker(msg.text)
              : { isSticker: false, emojis: [], count: 0 };
            const prevMsg = index > 0 ? filteredMessages[index - 1] : undefined;
            const showDateDivider = shouldShowTimeSeparator(prevMsg?.timestamp, msg.timestamp);
            const isActionOpen = selectedActionTs === msg.timestamp;
            const isHighlighted = highlightedTs === msg.timestamp;

            return (
              <React.Fragment key={msg.id || `${msg.sender}_${msg.timestamp}_${index}`}>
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
                  className={`flex flex-col transition-colors rounded-[24px] ${
                    isMe ? 'items-end' : 'items-start'
                  } group ${isHighlighted ? 'bg-sky-400/15 p-1.5 -m-1.5' : ''}`}
                >
                  {!isMe && (
                    <div className="flex items-center gap-1.5 ml-1.5 mb-0.5">
                      <AvatarView
                        name={senderDisplayName}
                        seed={msg.sender}
                        avatarUrl={
                          onlinePeers[msg.sender]?.avatarUrl ||
                          contacts.find((c) => c.pin === msg.sender)?.avatarUrl
                        }
                        size="xs"
                        className="scale-75 origin-left"
                      />
                      <span className={`text-[11px] font-semibold -ml-1 ${memberColor}`}>
                        {senderDisplayName}
                      </span>
                    </div>
                  )}

                  {sticker.isSticker ? (
                    <div
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedActionTs(isActionOpen ? null : msg.timestamp);
                      }}
                      className={`flex flex-col cursor-pointer ${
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
                      <div className="flex items-center gap-1 text-[10px] opacity-75 font-mono tabular-nums px-2 mt-0.5">
                        <span>{msg.time}</span>
                        {isMe && (
                          <span className={`font-bold ${msg.status === 'R' ? 'text-sky-500' : 'opacity-70'}`}>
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
                          setSelectedActionTs(isActionOpen ? null : msg.timestamp);
                        }
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        if (!msg.deletedForEveryone) {
                          onToggleReaction(msg.timestamp, '❤️');
                        }
                      }}
                      className={`relative max-w-[82%] sm:max-w-[68%] px-4 py-2.5 cursor-pointer ${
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
                      ) : poll ? (
                        <PollMessageCard
                          poll={poll}
                          myPin={myPin}
                          isMe={isMe}
                          onVote={(pollId, optionId) =>
                            onVotePoll?.(msg.timestamp, pollId, optionId)
                          }
                        />
                      ) : contactCard ? (
                        <ContactCardBubble
                          card={contactCard}
                          isMe={isMe}
                          onStartChat={onSelectSharedContact}
                        />
                      ) : isLegacyImage ? (
                        <span className="italic text-xs flex items-center gap-1.5 opacity-75">
                          <i className="fa-regular fa-image text-[11px]"></i> Media foto
                        </span>
                      ) : isAudio ? (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="flex items-center gap-2.5 py-0.5 pr-1 min-w-[195px]"
                        >
                          <button
                            onClick={() => handlePlayAudio(msg.timestamp, audioSrc)}
                            className={`w-9 h-9 rounded-full flex items-center justify-center text-xs transition ${
                              isMe ? 'bg-white text-sky-600' : 'bg-sky-500 text-white'
                            }`}
                          >
                            <i
                              className={`fa-solid ${
                                playingAudioTimestamp === msg.timestamp ? 'fa-pause' : 'fa-play'
                              }`}
                            ></i>
                          </button>
                          <span className="text-[11px] opacity-85 flex-1">Pesan Suara</span>
                          <button
                            type="button"
                            onClick={cyclePlaybackSpeed}
                            className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold transition ${
                              isMe ? 'bg-white/20 text-white' : 'bg-sky-500/15 text-sky-600'
                            }`}
                          >
                            {playbackSpeed}x
                          </button>
                        </div>
                      ) : (
                        <RichMessageText
                          text={msg.text}
                          isMe={isMe}
                          onSelectPin={onOpenPin}
                          onOpenUrl={onOpenUrl}
                        />
                      )}

                      <div
                        className={`flex items-center justify-end gap-1.5 mt-1 text-[10px] font-mono tabular-nums ${
                          isMe ? 'text-white/80' : 'opacity-65'
                        }`}
                      >
                        {msg.isStarred && (
                          <i className={`fa-solid fa-star text-[9px] ${isMe ? 'text-white' : 'text-amber-500'}`}></i>
                        )}
                        {msg.isEdited && <span className="italic font-sans text-[9px]">diedit</span>}
                        <span>{msg.time}</span>
                        {isMe && (
                          <span className="font-bold font-sans">
                            {msg.status === 'R' ? '✓✓' : '✓'}
                          </span>
                        )}
                      </div>

                      {msg.reactions && Object.keys(msg.reactions).length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1.5">
                          {Object.entries(msg.reactions).map(([emoji, users]) => {
                            if (users.length === 0) return null;
                            const hasReacted = users.includes(myPin);
                            return (
                              <button
                                key={emoji}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleReaction(msg.timestamp, emoji);
                                }}
                                className={`px-2.5 py-0.5 rounded-full text-[10px] flex items-center gap-1 transition ${
                                  hasReacted
                                    ? 'bg-white text-slate-900 font-semibold shadow-xs'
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

                  {/* Group Action Bar */}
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
                                setSelectedActionTs(null);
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
                        {!isAudio && !isLegacyImage && !poll && (
                          <button
                            type="button"
                            onClick={() => {
                              handleCopyText(msg.text);
                              setSelectedActionTs(null);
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
                              setSelectedActionTs(null);
                            }}
                            className="px-3 py-1.5 rounded-full bg-white/65 hover:bg-white text-[11px] font-semibold text-slate-800 flex items-center gap-1"
                          >
                            <i className="fa-solid fa-thumbtack text-sky-500"></i>
                            <span>Sematkan</span>
                          </button>
                        )}
                        {isMe && !isAudio && !isLegacyImage && !poll && !sticker.isSticker && onEditMessage && (
                          <button
                            type="button"
                            onClick={() => {
                              setReplyingTo(null);
                              setEditingMessage(msg);
                              setInputText(msg.text);
                              setSelectedActionTs(null);
                              setTimeout(() => inputRef.current?.focus(), 50);
                            }}
                            className="px-3 py-1.5 rounded-full bg-white/65 hover:bg-white text-[11px] font-semibold text-slate-800 flex items-center gap-1"
                          >
                            <i className="fa-solid fa-pen text-indigo-500"></i>
                            <span>Edit</span>
                          </button>
                        )}
                        {onForwardMessage && !isLegacyImage && !poll && (
                          <button
                            type="button"
                            onClick={() => {
                              setForwardText(msg.text);
                              setSelectedActionTs(null);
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
                            setSelectedActionTs(null);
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
                            setSelectedActionTs(null);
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

        {typingMembers.length > 0 && (
          <div className="flex items-start pt-1 animate-fade-in-slide">
            <div className="modern-bubble-received px-4 py-2.5 inline-flex items-center gap-2">
              <div className="inline-flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-bounce [animation-delay:0ms]" />
                <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-bounce [animation-delay:150ms]" />
                <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-bounce [animation-delay:300ms]" />
              </div>
              <span className="text-[11px] font-semibold opacity-70">
                {typingMembers.map((t) => t.name).join(', ')} typing...
              </span>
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
              Membalas {getMemberDisplayName(replyingTo.sender, replyingTo.senderName)}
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
            <span>Mengedit Pesan Grup</span>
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

      {showQuickReplies && (
        <div className="mx-3 mb-1 px-3 py-2 jelly-glass rounded-full flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0">
          {QUICK_GROUP_REPLIES.map((reply, i) => (
            <button
              key={i}
              onClick={() => {
                onSendMessage(reply);
                triggerCanvasEffectFromText(reply);
                setShowQuickReplies(false);
              }}
              className="text-xs bg-white/75 hover:bg-white text-slate-900 font-medium px-3.5 py-1.5 rounded-full whitespace-nowrap transition shrink-0"
            >
              {reply}
            </button>
          ))}
        </div>
      )}

      {/* Floating Liquid Glass Jelly Composer */}
      <div className="mx-2 mb-2 px-2.5 py-2 jelly-bar rounded-[30px] flex items-center gap-2 shrink-0">
        {isRecording ? (
          <div className="flex-1 bg-rose-500/12 rounded-full px-4 py-1.5 flex items-center justify-between text-rose-600">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold">Merekam...</span>
              <span className="font-mono text-xs font-bold tabular-nums">{formatRecordTime(recordSeconds)}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => handleStopRecording(false)}
                className="px-2.5 py-1 opacity-70 text-xs font-semibold"
              >
                Batal
              </button>
              <button
                onClick={() => handleStopRecording(true)}
                className="ios-btn-primary min-h-[34px] px-4 py-1"
              >
                Kirim
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="relative" ref={plusMenuRef}>
              <button
                type="button"
                onClick={() => setShowPlusMenu(!showPlusMenu)}
                className={`w-10 h-10 rounded-full flex items-center justify-center transition shrink-0 cursor-pointer jelly-press ${
                  showPlusMenu ? 'bg-sky-500 text-white' : 'jelly-glass text-sky-600'
                }`}
                title="Menu Grup"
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
                      setIsPollModalOpen(true);
                    }}
                    className="w-full px-4 py-2.5 text-left text-xs font-medium jelly-row flex items-center gap-2.5"
                  >
                    <i className="fa-solid fa-square-poll-vertical text-indigo-500 w-4"></i>
                    <span>Buat Polling</span>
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
                onChange={(e) => {
                  setInputText(e.target.value);
                  onSendTypingStatus?.(true);
                }}
                onKeyDown={handleKeyDown}
                placeholder={replyingTo ? 'Tulis balasan grup...' : 'Tulis pesan grup...'}
                className="flex-1 min-w-0 bg-transparent text-[14px] sm:text-xs outline-none placeholder:opacity-55 py-1.5"
              />

              {inputText.trim() ? (
                <button
                  onClick={handleSend}
                  className="w-8 h-8 rounded-full bg-sky-500 hover:bg-sky-600 text-white flex items-center justify-center active:scale-95 transition shrink-0 cursor-pointer shadow-sm"
                  title="Kirim"
                >
                  <i className="fa-solid fa-arrow-up text-xs"></i>
                </button>
              ) : (
                <button
                  onClick={handleStartRecording}
                  disabled={isRecording}
                  className="w-8 h-8 rounded-full opacity-70 hover:text-sky-600 hover:opacity-100 flex items-center justify-center transition shrink-0 cursor-pointer"
                  title="Pesan Suara"
                >
                  <i className="fa-solid fa-microphone text-xs"></i>
                </button>
              )}
            </div>
          </>
        )}
      </div>

      <GroupInfoModal
        isOpen={isGroupInfoOpen}
        group={group}
        myPin={myPin}
        contacts={contacts}
        onClose={() => setIsGroupInfoOpen(false)}
        onUpdateGroupName={onUpdateGroupName}
        onAddMembers={onAddMembers}
        onRemoveMember={onRemoveMember}
        onLeaveGroup={onLeaveGroup}
        onEditMemberNickname={onEditMemberNickname}
        onToggleMuteGroup={onToggleMuteGroup}
        onSelectDirectChat={(pin) => {
          const contact = contacts.find((c) => c.pin === pin);
          if (contact) {
            onSelectDirectContact(contact);
          } else if (onOpenPin) {
            onOpenPin(pin);
          } else {
            onShowToast('Kontak Belum Disimpan', `ID ${pin} belum tersimpan di kontak.`);
          }
        }}
        onCopyPin={onCopyPin}
      />

      <WallpaperModal
        isOpen={isWallpaperModalOpen}
        activeWallpaperId={wallpaperId}
        onClose={() => setIsWallpaperModalOpen(false)}
        onSelectWallpaper={handleSelectWallpaper}
      />

      <PollModal
        isOpen={isPollModalOpen}
        creatorPin={myPin}
        creatorName={myName}
        onClose={() => setIsPollModalOpen(false)}
        onCreatePoll={handleCreatePoll}
      />

      <ShareContactModal
        isOpen={isShareContactOpen}
        contacts={contacts}
        onClose={() => setIsShareContactOpen(false)}
        onShareContact={(c) => {
          onSendMessage(
            `[CONTACT]:${JSON.stringify({ pin: c.pin, name: c.customNickname || c.name })}`
          );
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
            if (onDeleteMessageForEveryone) {
              onDeleteMessageForEveryone(messageToDelete.timestamp);
            } else {
              onDeleteMessageForMe(messageToDelete.timestamp);
            }
            setMessageToDelete(null);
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
