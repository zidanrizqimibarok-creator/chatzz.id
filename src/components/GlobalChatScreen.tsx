import React, { useState, useEffect, useRef } from 'react';
import { Contact, GlobalMessage, GroupRoom, MessageReply, PollData } from '../types';
import { EmojiSticker } from './EmojiSticker';
import { EmojiEffectOverlay } from './EmojiEffectOverlay';
import { PollModal } from './Modals/PollModal';
import { ShareContactModal } from './Modals/ShareContactModal';
import { ForwardModal } from './Modals/ForwardModal';
import { RichMessageText } from './RichMessageText';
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
  myAvatarId?: string;
  myAvatarUrl?: string;
  contacts?: Contact[];
  groups?: GroupRoom[];
  messages: GlobalMessage[];
  isConnected?: boolean;
  onlineCount?: number;
  onlinePeers?: Record<string, { name?: string; avatarUrl?: string; status: string; lastSeen: number }>;
  typingPeers?: { pin: string; name: string }[];
  onClose: () => void;
  onSelectDirectPin?: (pin: string) => void;
  onSaveContact?: (pin: string, suggestedName?: string) => void;
  onForwardMessage?: (text: string, targetPins: string[], targetGroupIds: string[]) => void;
  onSendGlobalMessage: (text: string, replyTo?: MessageReply) => void;
  onSendGlobalTyping?: (isTyping: boolean) => void;
  onEditGlobalMessage?: (messageId: string, newText: string) => void;
  onVoteGlobalPoll?: (messageId: string, pollId: string, optionId: string) => void;
  onToggleGlobalReaction?: (messageId: string, emoji: string) => void;
  onDeleteGlobalForMe?: (messageId: string) => void;
  onClearGlobalMessages?: () => void;
  onOpenUrl?: (url: string) => void;
}

const QUICK_PUBLIC_REPLIES = [
  'Halo semua! 👋',
  'Salam kenal dari Lyinqi Chat ✨',
  'Ada yang online? 👀',
  'Mantap! 👍',
  'Yuk chat pribadi 💬',
];

export const GlobalChatScreen: React.FC<Props> = ({
  myPin,
  myName,
  myAvatarId,
  myAvatarUrl,
  contacts = [],
  groups = [],
  messages,
  isConnected = false,
  onlineCount = 1,
  onlinePeers = {},
  typingPeers = [],
  onClose,
  onSelectDirectPin,
  onOpenUrl,
  onSaveContact,
  onForwardMessage,
  onSendGlobalMessage,
  onSendGlobalTyping,
  onEditGlobalMessage,
  onVoteGlobalPoll,
  onToggleGlobalReaction,
  onDeleteGlobalForMe,
  onClearGlobalMessages,
}) => {
  const [inputText, setInputText] = useState(() => localStorage.getItem('lumo_draft_public') || '');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showQuickReplies, setShowQuickReplies] = useState(false);
  const [showPlusMenu, setShowPlusMenu] = useState(false);
  const [isPollModalOpen, setIsPollModalOpen] = useState(false);
  const [isShareContactOpen, setIsShareContactOpen] = useState(false);
  const [forwardText, setForwardText] = useState<string | null>(null);
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [replyingTo, setReplyingTo] = useState<GlobalMessage | null>(null);
  const [editingMsg, setEditingMsg] = useState<GlobalMessage | null>(null);
  const [activeActionId, setActiveActionId] = useState<string | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [pinnedGlobal, setPinnedGlobal] = useState<GlobalMessage | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [clockText, setClockText] = useState(() => formatClockTime(Date.now()));
  const [canvasEffect, setCanvasEffect] = useState<CanvasEmojiEffectSpec | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const plusMenuRef = useRef<HTMLDivElement>(null);
  const focusKeepaliveRef = useRef<NodeJS.Timeout | null>(null);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const touchStartXRef = useRef<number | null>(null);
  const messageRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const lastSeenTsRef = useRef<number>(
    messages.length > 0 ? messages[messages.length - 1].timestamp : 0
  );
  const effectTimerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (inputText.trim()) {
      localStorage.setItem('lumo_draft_public', inputText);
    } else {
      localStorage.removeItem('lumo_draft_public');
    }
  }, [inputText]);

  useEffect(() => {
    const timer = setInterval(() => {
      setClockText(formatClockTime(Date.now()));
    }, 10000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (plusMenuRef.current && !plusMenuRef.current.contains(e.target as Node)) {
        setShowPlusMenu(false);
      }
    };
    if (showPlusMenu) document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [showPlusMenu]);

  const triggerCanvasEffectFromText = (text: string) => {
    const spec = detectCanvasEmojiEffect(text);
    if (!spec) return;
    setCanvasEffect(spec);
    if (effectTimerRef.current) clearTimeout(effectTimerRef.current);
    effectTimerRef.current = setTimeout(() => {
      setCanvasEffect(null);
    }, 1550);
  };

  useEffect(() => {
    if (messages.length === 0) return;
    const latest = messages[messages.length - 1];
    if (latest.timestamp > lastSeenTsRef.current) {
      lastSeenTsRef.current = latest.timestamp;
      triggerCanvasEffectFromText(latest.text);
    }
  }, [messages]);

  useEffect(() => {
    if (!showScrollBottom) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, typingPeers.length, showScrollBottom]);

  useEffect(() => {
    return () => {
      if (effectTimerRef.current) clearTimeout(effectTimerRef.current);
      if (focusKeepaliveRef.current) clearInterval(focusKeepaliveRef.current);
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      onSendGlobalTyping?.(false);
    };
  }, []);

  const handleInputFocus = () => {
    onSendGlobalTyping?.(true);
    if (focusKeepaliveRef.current) clearInterval(focusKeepaliveRef.current);
    focusKeepaliveRef.current = setInterval(() => {
      onSendGlobalTyping?.(true);
    }, 3500);
  };

  const handleInputBlur = () => {
    if (focusKeepaliveRef.current) {
      clearInterval(focusKeepaliveRef.current);
      focusKeepaliveRef.current = null;
    }
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    onSendGlobalTyping?.(false);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setInputText(e.target.value);
    onSendGlobalTyping?.(true);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      if (document.activeElement !== inputRef.current) {
        onSendGlobalTyping?.(false);
      }
    }, 2200);
  };

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distanceFromBottom > 180);
  };

  const scrollToMessage = (id?: string, ts?: number) => {
    const targetId = id || messages.find((m) => m.timestamp === ts)?.id;
    if (!targetId) return;
    const node = messageRefs.current[targetId];
    if (node) {
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedId(targetId);
      setTimeout(() => setHighlightedId(null), 1500);
    }
  };

  const dispatchMessage = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;

    if (editingMsg && onEditGlobalMessage) {
      onEditGlobalMessage(editingMsg.id, trimmed);
      setEditingMsg(null);
      setInputText('');
      localStorage.removeItem('lumo_draft_public');
      return;
    }

    const replyPayload: MessageReply | undefined = replyingTo
      ? {
          id: replyingTo.id,
          text: replyingTo.text,
          sender: replyingTo.senderPin,
          senderName: replyingTo.senderPin === myPin ? 'Anda' : replyingTo.senderName,
          timestamp: replyingTo.timestamp,
        }
      : undefined;

    onSendGlobalMessage(trimmed, replyPayload);
    triggerCanvasEffectFromText(trimmed);
    setInputText('');
    localStorage.removeItem('lumo_draft_public');
    setReplyingTo(null);
    setActiveActionId(null);
  };

  const handleSend = () => {
    dispatchMessage(inputText);
  };

  const handleCreatePoll = (poll: PollData) => {
    dispatchMessage(`[POLL]:${JSON.stringify(poll)}`);
  };

  const handleCopyText = (id: string, text: string) => {
    navigator.clipboard?.writeText(text).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    });
  };

  const startReply = (msg: GlobalMessage) => {
    setEditingMsg(null);
    setReplyingTo(msg);
    setActiveActionId(null);
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  const displayedMessages = messages.filter((m) => {
    if (!m) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    return (
      (m.text || '').toLowerCase().includes(q) ||
      (m.senderName || '').toLowerCase().includes(q) ||
      (m.senderPin || '').toLowerCase().includes(q)
    );
  });

  return (
    <div
      className="absolute inset-0 h-[var(--app-height,100vh)] z-40 flex flex-col overflow-hidden select-none animate-fade-in lumo-overlay-bg pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
      onClick={() => activeActionId && setActiveActionId(null)}
    >
      {/* WhatsApp / Telegram-inspired Clean Public Chat Header */}
      <div className="mx-1.5 sm:mx-2 mt-1.5 sm:mt-2 mb-1 h-14 jelly-bar rounded-[26px] px-2 sm:px-4 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <button
            onClick={onClose}
            className="min-h-[42px] min-w-[40px] px-2 rounded-full jelly-row text-sky-600 flex items-center gap-1 transition cursor-pointer shrink-0 jelly-press"
            title="Kembali"
          >
            <i className="fa-solid fa-chevron-left text-sm"></i>
            <span className="text-xs font-semibold hidden sm:inline">Obrolan</span>
          </button>

          <div className="w-9 h-9 rounded-full bg-gradient-to-br from-sky-400 to-indigo-500 text-white flex items-center justify-center shrink-0 shadow-sm border border-white/50">
            <i className="fa-solid fa-earth-asia text-sm"></i>
          </div>

          <div className="min-w-0">
            <h3 className="font-semibold text-[14px] leading-tight truncate">Ruang Publik</h3>
            <div className="flex items-center gap-1.5 text-[11px] leading-tight truncate">
              <span
                className={`font-semibold ${
                  isConnected ? 'text-emerald-600' : 'text-amber-500'
                }`}
              >
                {isConnected ? 'Online' : 'Menghubungkan...'}
              </span>
              <span className="opacity-35" aria-hidden="true">·</span>
              <span className="opacity-70 tabular-nums">{onlineCount} aktif</span>
              <span className="opacity-35" aria-hidden="true">·</span>
              <span className="opacity-65 font-mono tabular-nums">{clockText}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => setShowSearch(!showSearch)}
            className={`min-w-[38px] min-h-[38px] rounded-full flex items-center justify-center transition cursor-pointer jelly-press ${
              showSearch ? 'bg-sky-500 text-white' : 'jelly-row text-sky-600'
            }`}
            title="Cari di Ruang Publik"
          >
            <i className="fa-solid fa-magnifying-glass text-xs"></i>
          </button>

          {confirmClear ? (
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => {
                  onClearGlobalMessages?.();
                  setConfirmClear(false);
                }}
                className="px-3 py-1.5 rounded-full bg-rose-500 text-white text-xs font-semibold"
              >
                Hapus
              </button>
              <button
                onClick={() => setConfirmClear(false)}
                className="px-3 py-1.5 rounded-full jelly-glass text-xs font-semibold"
              >
                Batal
              </button>
            </div>
          ) : (
            <button
              onClick={() => setConfirmClear(true)}
              className="min-w-[38px] min-h-[38px] rounded-full jelly-row flex items-center justify-center opacity-70 hover:text-rose-500 hover:opacity-100 transition cursor-pointer jelly-press"
              title="Bersihkan Riwayat Lokal"
            >
              <i className="fa-solid fa-broom text-xs"></i>
            </button>
          )}
        </div>
      </div>

      {/* Pinned Global Capsule */}
      {pinnedGlobal && (
        <div
          onClick={() => scrollToMessage(pinnedGlobal.id, pinnedGlobal.timestamp)}
          className="mx-3 mb-1 px-4 py-2 jelly-glass rounded-full flex items-center justify-between gap-2 cursor-pointer shrink-0"
        >
          <div className="flex items-center gap-2 min-w-0 text-xs">
            <i className="fa-solid fa-thumbtack text-sky-500 text-[11px] shrink-0"></i>
            <span className="font-semibold text-sky-600 shrink-0">Disematkan:</span>
            <span className="truncate opacity-80">{pinnedGlobal.text}</span>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setPinnedGlobal(null);
            }}
            className="w-6 h-6 rounded-full hover:bg-white/60 flex items-center justify-center text-xs opacity-60"
          >
            &times;
          </button>
        </div>
      )}

      {/* Search Bar */}
      {showSearch && (
        <div className="mx-3 mb-1 px-3 py-2 jelly-glass rounded-full flex items-center gap-2 shrink-0">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari pesan atau nama di ruang publik..."
            className="flex-1 bg-transparent px-2 py-1 text-xs outline-none"
            autoFocus
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="text-xs text-sky-600 font-semibold px-2"
            >
              Hapus
            </button>
          )}
        </div>
      )}

      {/* Messages Feed Wrapper */}
      <div className="relative flex-1 flex flex-col overflow-hidden mx-1.5 rounded-[28px]">
        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          className="flex-1 overflow-y-auto px-3.5 py-3 space-y-2.5 relative"
        >
        <EmojiEffectOverlay effect={canvasEffect} />

        {displayedMessages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-4">
            <p className="text-xs opacity-70 font-medium jelly-glass px-5 py-2.5 rounded-full">
              {searchQuery ? 'Tidak ada pesan publik yang cocok.' : 'Belum ada pesan di Ruang Publik.'}
            </p>
          </div>
        ) : (
          displayedMessages.map((m, idx) => {
            const safeSenderPin = m.senderPin || 'UNKNOWN';
            const knownContact = contacts.find((c) => c.pin === safeSenderPin);
            const safeSenderName = knownContact
              ? knownContact.customNickname || knownContact.name
              : m.senderName || 'Pengguna Lyinqi';
            const safeText = typeof m.text === 'string' ? m.text : '';
            const isMe = safeSenderPin === myPin;
            const stickerInfo = parseEmojiSticker(safeText);
            const poll = parsePollMessage(safeText);
            const contactCard = parseContactCardMessage(safeText);
            const prevMsg = idx > 0 ? displayedMessages[idx - 1] : undefined;
            const showDateDivider = shouldShowTimeSeparator(prevMsg?.timestamp, m.timestamp);
            const peerInfo = onlinePeers[safeSenderPin];
            const isSenderOnline = isMe
              ? isConnected
              : peerInfo
              ? peerInfo.status === 'online'
              : safeSenderPin === 'LV-LUMO-0001';
            const isActionOpen = activeActionId === m.id;
            const isHighlighted = highlightedId === m.id;

            return (
              <React.Fragment key={m.id}>
                {showDateDivider && (
                  <div className="flex justify-center py-1.5">
                    <span className="text-[11px] font-medium opacity-75 tabular-nums jelly-glass px-3.5 py-1 rounded-full">
                      {formatDayHeader(m.timestamp)}
                    </span>
                  </div>
                )}

                <div
                  ref={(el) => {
                    messageRefs.current[m.id] = el;
                  }}
                  onTouchStart={(e) => {
                    touchStartXRef.current = e.touches[0].clientX;
                  }}
                  onTouchEnd={(e) => {
                    if (touchStartXRef.current !== null) {
                      const dx = e.changedTouches[0].clientX - touchStartXRef.current;
                      if (dx > 55) {
                        startReply(m);
                      }
                      touchStartXRef.current = null;
                    }
                  }}
                  className={`flex items-end gap-2 group transition-colors rounded-[24px] ${
                    isMe ? 'flex-row-reverse' : 'flex-row'
                  } ${isHighlighted ? 'bg-sky-400/15 p-1.5 -m-1.5' : ''}`}
                >
                  <div
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCopyText(m.id, safeSenderPin);
                    }}
                    className="cursor-pointer shrink-0"
                    title={`Salin ID: ${safeSenderPin}`}
                  >
                    <AvatarView
                      name={safeSenderName}
                      seed={safeSenderPin}
                      avatarUrl={
                        isMe
                          ? myAvatarUrl
                          : peerInfo?.avatarUrl || knownContact?.avatarUrl || m.senderAvatarUrl
                      }
                      avatarId={isMe ? myAvatarId : undefined}
                      size="xs"
                      showOnlineDot={true}
                      isOnline={isSenderOnline}
                    />
                  </div>

                  <div className={`max-w-[82%] sm:max-w-[68%] ${isMe ? 'items-end' : 'items-start'} flex flex-col relative`}>
                    {/* Sender Metadata */}
                    <div className="flex items-center gap-1.5 mb-0.5 px-2 flex-wrap">
                      <span className="text-[11px] font-semibold">
                        {isMe ? 'Anda' : safeSenderName}
                      </span>
                      <span className="text-[10px] font-mono opacity-60">{safeSenderPin}</span>
                      {copiedId === m.id && (
                        <span className="text-[10px] text-emerald-600 font-semibold">Disalin ✓</span>
                      )}
                      {!isMe && onSelectDirectPin && safeSenderPin !== 'LV-LUMO-0001' && safeSenderPin !== 'UNKNOWN' && (
                        <>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectDirectPin(safeSenderPin);
                            }}
                            className="text-[10px] text-sky-600 font-semibold hover:underline"
                          >
                            Chat Pribadi
                          </button>
                          {onSaveContact && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                onSaveContact(safeSenderPin, safeSenderName);
                              }}
                              className="text-[10px] text-emerald-600 font-semibold hover:underline"
                            >
                              {knownContact ? 'Ubah Nama' : 'Simpan'}
                            </button>
                          )}
                        </>
                      )}
                    </div>

                    {/* Message Body */}
                    <div
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveActionId(isActionOpen ? null : m.id);
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        onToggleGlobalReaction?.(m.id, '❤️');
                      }}
                      className="relative cursor-pointer"
                    >
                      {stickerInfo.isSticker ? (
                        <div className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                          {m.replyTo && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                scrollToMessage(m.replyTo?.id, m.replyTo?.timestamp);
                              }}
                              className="mb-1 px-3 py-1.5 rounded-[20px] jelly-glass text-left text-xs max-w-full"
                            >
                              <div className="font-semibold text-[10px] text-sky-600">
                                ↩ {m.replyTo.senderName || m.replyTo.sender}
                              </div>
                              <div className="text-[11px] opacity-80 truncate">{m.replyTo.text}</div>
                            </button>
                          )}
                          <EmojiSticker
                            emojis={stickerInfo.emojis}
                            align={isMe ? 'right' : 'left'}
                            onReplay={(emos) => triggerCanvasEffectFromText(emos.join(''))}
                          />
                          <span className="text-[10px] opacity-75 px-2 mt-0.5 font-mono tabular-nums">
                            {m.time}
                          </span>
                        </div>
                      ) : (
                        <div
                          className={`px-4 py-2.5 text-[14px] sm:text-[13.5px] break-words ${
                            isMe ? 'modern-bubble-sent' : 'modern-bubble-received'
                          }`}
                        >
                          {m.replyTo && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                scrollToMessage(m.replyTo?.id, m.replyTo?.timestamp);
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
                                ↩ {m.replyTo.senderName || m.replyTo.sender}
                              </div>
                              <div className="text-[11px] truncate opacity-85 mt-0.5">
                                {m.replyTo.text}
                              </div>
                            </button>
                          )}

                          {poll ? (
                            <PollMessageCard
                              poll={poll}
                              myPin={myPin}
                              isMe={isMe}
                              onVote={(pollId, optionId) =>
                                onVoteGlobalPoll?.(m.id, pollId, optionId)
                              }
                            />
                          ) : contactCard ? (
                            <ContactCardBubble
                              card={contactCard}
                              isMe={isMe}
                              onStartChat={(pin) => onSelectDirectPin?.(pin)}
                            />
                          ) : (
                            <RichMessageText
                              text={safeText}
                              isMe={isMe}
                              onSelectPin={onSelectDirectPin}
                              onOpenUrl={onOpenUrl}
                            />
                          )}

                          <div
                            className={`flex items-center justify-end gap-1.5 mt-1 text-[10px] font-mono tabular-nums ${
                              isMe ? 'text-white/80' : 'opacity-65'
                            }`}
                          >
                            {m.isEdited && <span className="italic font-sans text-[9px]">diedit</span>}
                            <span>{m.time}</span>
                          </div>
                        </div>
                      )}

                      {/* Existing Reactions */}
                      {m.reactions && Object.keys(m.reactions).length > 0 && (
                        <div className={`flex flex-wrap gap-1 mt-1 ${isMe ? 'justify-end' : 'justify-start'}`}>
                          {Object.entries(m.reactions).map(([emoji, users]) => {
                            if (!users || users.length === 0) return null;
                            const hasMine = users.includes(myPin);
                            return (
                              <button
                                key={emoji}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleGlobalReaction?.(m.id, emoji);
                                }}
                                className={`text-[10px] px-2.5 py-0.5 rounded-full flex items-center gap-1 transition ${
                                  hasMine
                                    ? 'bg-sky-500 text-white font-semibold'
                                    : 'jelly-glass'
                                }`}
                              >
                                <span>{emoji}</span>
                                <span className="tabular-nums">{users.length}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Floating Liquid Glass Action & Reaction Bar */}
                      {isActionOpen && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className={`mt-1.5 jelly-glass rounded-[26px] p-2.5 z-30 animate-fade-in-slide space-y-2 min-w-[240px] ${
                            isMe ? 'self-end' : 'self-start'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 px-1 pb-2 border-b border-slate-400/15">
                            {['❤️', '👍', '😂', '☺️', '😮', '😢', '🔥'].map((emoji) => (
                              <button
                                key={emoji}
                                type="button"
                                onClick={() => {
                                  onToggleGlobalReaction?.(m.id, emoji);
                                  setActiveActionId(null);
                                }}
                                className="w-8 h-8 rounded-full hover:bg-white/60 active:scale-125 flex items-center justify-center text-base transition"
                              >
                                {emoji}
                              </button>
                            ))}
                          </div>

                          <div className="flex items-center gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => startReply(m)}
                              className="px-3 py-1.5 rounded-full bg-white/65 hover:bg-white text-[11px] font-semibold text-slate-800 flex items-center gap-1"
                            >
                              <i className="fa-solid fa-reply text-sky-500"></i>
                              <span>Balas</span>
                            </button>
                            {!poll && (
                              <button
                                type="button"
                                onClick={() => {
                                  handleCopyText(m.id, safeText);
                                  setActiveActionId(null);
                                }}
                                className="px-3 py-1.5 rounded-full bg-white/65 hover:bg-white text-[11px] font-semibold text-slate-800 flex items-center gap-1"
                              >
                                <i className="fa-regular fa-copy opacity-65"></i>
                                <span>Salin</span>
                              </button>
                            )}
                            {!poll && onForwardMessage && (
                              <button
                                type="button"
                                onClick={() => {
                                  setForwardText(safeText);
                                  setActiveActionId(null);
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
                                setPinnedGlobal(m);
                                setActiveActionId(null);
                              }}
                              className="px-3 py-1.5 rounded-full bg-white/65 hover:bg-white text-[11px] font-semibold text-slate-800 flex items-center gap-1"
                            >
                              <i className="fa-solid fa-thumbtack text-sky-500"></i>
                              <span>Sematkan</span>
                            </button>
                            {isMe && !stickerInfo.isSticker && !poll && onEditGlobalMessage && (
                              <button
                                type="button"
                                onClick={() => {
                                  setReplyingTo(null);
                                  setEditingMsg(m);
                                  setInputText(safeText);
                                  setActiveActionId(null);
                                  setTimeout(() => inputRef.current?.focus(), 50);
                                }}
                                className="px-3 py-1.5 rounded-full bg-white/65 hover:bg-white text-[11px] font-semibold text-slate-800 flex items-center gap-1"
                              >
                                <i className="fa-solid fa-pen text-indigo-500"></i>
                                <span>Edit</span>
                              </button>
                            )}
                            {onDeleteGlobalForMe && (
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteGlobalForMe(m.id);
                                  setActiveActionId(null);
                                }}
                                className="px-3 py-1.5 rounded-full bg-rose-500/15 hover:bg-rose-500/25 text-[11px] font-semibold text-rose-600 flex items-center gap-1"
                              >
                                <i className="fa-regular fa-trash-can"></i>
                                <span>Hapus</span>
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </React.Fragment>
            );
          })
        )}

        {typingPeers.length > 0 && (
          <div className="flex items-start pt-1 animate-fade-in-slide">
            <div className="modern-bubble-received px-4 py-2.5 inline-flex items-center gap-2">
              <div className="inline-flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-bounce [animation-delay:0ms]" />
                <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-bounce [animation-delay:150ms]" />
                <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-bounce [animation-delay:300ms]" />
              </div>
              <span className="text-[11px] font-semibold opacity-70">
                {typingPeers.map((t) => t.name).join(', ')} typing...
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
              Membalas {replyingTo.senderPin === myPin ? 'Anda' : replyingTo.senderName}
            </div>
            <div className="opacity-75 truncate text-[11px] mt-0.5">{replyingTo.text}</div>
          </div>
          <button
            onClick={() => setReplyingTo(null)}
            className="w-7 h-7 rounded-full hover:bg-white/50 flex items-center justify-center text-sm font-bold ml-2"
          >
            &times;
          </button>
        </div>
      )}

      {/* Edit Banner */}
      {editingMsg && (
        <div className="mx-3 mb-1 px-4 py-2 jelly-glass rounded-[22px] flex items-center justify-between shrink-0">
          <div className="text-xs text-sky-600 flex items-center gap-1.5 font-semibold">
            <i className="fa-solid fa-pen text-[10px]"></i>
            <span>Mengedit Pesan Publik</span>
          </div>
          <button
            onClick={() => {
              setEditingMsg(null);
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
          {QUICK_PUBLIC_REPLIES.map((text) => (
            <button
              key={text}
              onClick={() => {
                dispatchMessage(text);
                setShowQuickReplies(false);
              }}
              className="px-3.5 py-1.5 bg-white/75 hover:bg-white rounded-full text-xs text-slate-900 font-medium whitespace-nowrap transition shrink-0"
            >
              {text}
            </button>
          ))}
        </div>
      )}

      {/* Floating Liquid Glass Jelly Composer */}
      <div className="mx-2 mb-2 px-2.5 py-2 jelly-bar rounded-[30px] flex items-center gap-2 relative shrink-0">
        <div className="relative" ref={plusMenuRef}>
          <button
            type="button"
            onClick={() => setShowPlusMenu(!showPlusMenu)}
            className={`w-10 h-10 rounded-full flex items-center justify-center transition shrink-0 cursor-pointer jelly-press ${
              showPlusMenu ? 'bg-sky-500 text-white' : 'jelly-glass text-sky-600'
            }`}
            title="Menu Publik"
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
            onChange={handleInputChange}
            onKeyDown={(e) => e.key === 'Enter' && handleSend()}
            placeholder={replyingTo ? 'Tulis balasan...' : 'Tulis pesan publik...'}
            className="flex-1 min-w-0 bg-transparent text-[14px] sm:text-xs outline-none placeholder:opacity-55 py-1.5"
          />
          <button
            onClick={handleSend}
            disabled={!inputText.trim()}
            className={`w-8 h-8 rounded-full flex items-center justify-center transition shrink-0 ${
              inputText.trim()
                ? 'bg-sky-500 hover:bg-sky-600 text-white cursor-pointer shadow-sm'
                : 'bg-slate-400/25 text-white cursor-not-allowed'
            }`}
            title="Kirim Pesan"
          >
            <i className="fa-solid fa-arrow-up text-xs"></i>
          </button>
        </div>
      </div>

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
          dispatchMessage(
            `[CONTACT]:${JSON.stringify({ pin: c.pin, name: c.customNickname || c.name })}`
          );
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
