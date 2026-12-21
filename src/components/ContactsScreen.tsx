import React, { useState } from 'react';
import { Contact, Presence, Story, GroupRoom, Message } from '../types';
import { StoriesDrawer } from './StoriesDrawer';
import { AvatarView } from './AvatarView';
import { parseEmojiSticker } from '../utils/emojiSticker';
import { formatLastSeen } from '../utils/dateTime';

interface Props {
  myPin?: string;
  name: string;
  statusText: string;
  presence: Presence;
  avatarId?: string;
  avatarUrl?: string;
  nowPlaying?: string;
  stories: Story[];
  contacts: Contact[];
  groups: GroupRoom[];
  onlinePeers?: Record<string, { name?: string; avatarUrl?: string; status: string; lastSeen: number }>;
  chatSyncTick?: number;
  onOpenProfile: () => void;
  onOpenAvatarPicker: () => void;
  onOpenNowPlaying: () => void;
  onOpenQr: () => void;
  onOpenAddModal: () => void;
  onOpenBroadcast: () => void;
  onOpenCreateGroup: () => void;
  onOpenGlobal?: () => void;
  onOpenStoryModal?: () => void;
  onSelectContact: (contact: Contact) => void;
  onSelectGroup: (group: GroupRoom) => void;
  onDeleteContact: (pin: string) => void;
  onTogglePinContact: (pin: string) => void;
  onToggleArchiveContact?: (pin: string) => void;
  onToggleMuteContact?: (pin: string) => void;
  onMarkUnreadContact?: (pin: string) => void;
  onMarkAllRead?: () => void;
  onEditNickname: (pin: string, current: string) => void;
  onViewStory: (story: Story) => void;
}

export const ContactsScreen: React.FC<Props> = ({
  myPin,
  name,
  stories,
  contacts,
  groups,
  onlinePeers = {},
  chatSyncTick = 0,
  onOpenAddModal,
  onOpenCreateGroup,
  onOpenGlobal,
  onOpenStoryModal,
  onSelectContact,
  onSelectGroup,
  onDeleteContact,
  onTogglePinContact,
  onToggleArchiveContact,
  onToggleMuteContact,
  onMarkUnreadContact,
  onMarkAllRead,
  onEditNickname,
  onViewStory,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'unread' | 'groups' | 'archived'>('all');
  const [isStoriesDrawerOpen, setIsStoriesDrawerOpen] = useState(false);
  const [touchStartY, setTouchStartY] = useState<number | null>(null);
  const [openActionPin, setOpenActionPin] = useState<string | null>(null);

  const handleTouchStart = (e: React.TouchEvent) => {
    setTouchStartY(e.touches[0].clientY);
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartY === null) return;
    const diff = touchStartY - e.changedTouches[0].clientY;
    if (diff > 50) {
      setIsStoriesDrawerOpen(true);
    }
    setTouchStartY(null);
  };

  const getContactPreview = (pin: string) => {
    void chatSyncTick;
    if (!myPin) return { lastMessage: null, unreadCount: 0, draft: '' };
    try {
      const draft = localStorage.getItem(`lumo_draft_${pin}`) || '';
      const key = `chatzz_msg_${[myPin, pin].sort().join('_')}`;
      const msgs: Message[] = JSON.parse(localStorage.getItem(key) || '[]');
      if (!msgs || msgs.length === 0) return { lastMessage: null, unreadCount: 0, draft };
      const last = msgs[msgs.length - 1];
      const unreadCount = msgs.filter((m) => m.sender === pin && m.status !== 'R').length;
      return { lastMessage: last, unreadCount, draft };
    } catch {
      return { lastMessage: null, unreadCount: 0, draft: '' };
    }
  };

  const getGroupPreview = (groupId: string) => {
    void chatSyncTick;
    try {
      const draft = localStorage.getItem(`lumo_draft_grp_${groupId}`) || '';
      const key = `chatzz_group_msg_${groupId}`;
      const msgs: Message[] = JSON.parse(localStorage.getItem(key) || '[]');
      if (!msgs || msgs.length === 0) return { lastMessage: null, unreadCount: 0, draft };
      const last = msgs[msgs.length - 1];
      const unreadCount = msgs.filter((m) => m.sender !== myPin && m.status !== 'R').length;
      return { lastMessage: last, unreadCount, draft };
    } catch {
      return { lastMessage: null, unreadCount: 0, draft: '' };
    }
  };

  const renderSnippet = (m: Message | null, draft?: string) => {
    if (draft && draft.trim()) {
      return (
        <span className="text-amber-600 font-semibold">
          Draf: {draft.length > 28 ? `${draft.slice(0, 28)}...` : draft}
        </span>
      );
    }
    if (!m) return null;
    if (m.deletedForEveryone) return <span className="italic opacity-60">Pesan ditarik</span>;
    if (m.text.startsWith('[AUDIO]:')) {
      return (
        <span className="text-sky-600 font-medium inline-flex items-center gap-1">
          <i className="fa-solid fa-microphone text-[10px]"></i> Pesan Suara
        </span>
      );
    }
    if (m.text.startsWith('[POLL]:')) {
      return <span className="text-indigo-600 font-medium">📊 Polling Baru</span>;
    }
    if (m.text.startsWith('[CONTACT]:')) {
      return <span className="text-emerald-600 font-medium">🪪 Kartu Kontak</span>;
    }
    const stickerCheck = parseEmojiSticker(m.text);
    if (stickerCheck.isSticker) {
      return <span>{m.text} Stiker</span>;
    }
    return <span>{m.text.length > 34 ? `${m.text.substring(0, 34)}...` : m.text}</span>;
  };

  const filteredContacts = contacts.filter((c) => {
    if (filterType === 'archived') {
      if (!c.isArchived) return false;
    } else if (c.isArchived) {
      return false;
    }
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    const custom = (c.customNickname || '').toLowerCase();
    const profileName = (c.name || '').toLowerCase();
    return custom.includes(q) || profileName.includes(q) || c.pin.toLowerCase().includes(q);
  });

  const filteredGroups = groups.filter((g) => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return g.name.toLowerCase().includes(q);
  });

  const sortedContacts = [...filteredContacts].sort((a, b) => {
    if (a.isPinned && !b.isPinned) return -1;
    if (!a.isPinned && b.isPinned) return 1;
    return (b.lastActivity || 0) - (a.lastActivity || 0);
  });

  const visibleContacts = sortedContacts.filter((c) => {
    if (filterType === 'unread') {
      const prev = getContactPreview(c.pin);
      return prev.unreadCount > 0 || (c.unreadCount || 0) > 0;
    }
    if (filterType === 'groups') return false;
    return true;
  });

  const showEmptyState =
    (filterType === 'groups' && filteredGroups.length === 0) ||
    (filterType !== 'groups' &&
      visibleContacts.length === 0 &&
      (filterType !== 'all' || filteredGroups.length === 0));

  const archivedCount = contacts.filter((c) => c.isArchived).length;
  const activeContactCount = contacts.filter((c) => !c.isArchived).length;
  const totalUnreadChats =
    contacts.reduce((sum, c) => sum + getContactPreview(c.pin).unreadCount, 0) +
    groups.reduce((sum, g) => sum + getGroupPreview(g.id).unreadCount, 0);

  return (
    <div
      className="flex-1 flex flex-col bg-transparent overflow-hidden select-none"
      onClick={() => openActionPin && setOpenActionPin(null)}
    >
      {/* Liquid Glass Jelly Search & Segmented Pill Strip */}
      <div className="px-3 pt-2 pb-2.5 space-y-2.5">
        <div className="relative">
          <span className="absolute inset-y-0 left-0 flex items-center pl-4 pointer-events-none opacity-45">
            <i className="fa-solid fa-magnifying-glass text-xs"></i>
          </span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari obrolan atau ID Lyinqi Chat"
            className="w-full jelly-glass pl-10 pr-9 py-2.5 rounded-full text-[13px] outline-none transition placeholder:opacity-55"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute inset-y-0 right-0 flex items-center pr-4 opacity-55 hover:opacity-100 text-sm"
            >
              &times;
            </button>
          )}
        </div>

        {/* Liquid Jelly Segmented Control */}
        <div className="grid grid-cols-4 jelly-glass p-1 rounded-full gap-1">
          {[
            { id: 'all', label: `Semua (${activeContactCount})` },
            { id: 'unread', label: totalUnreadChats > 0 ? `Belum (${totalUnreadChats})` : 'Belum' },
            { id: 'groups', label: `Grup (${groups.length})` },
            { id: 'archived', label: `Arsip${archivedCount > 0 ? ` (${archivedCount})` : ''}` },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilterType(tab.id as any)}
              className={`py-1.5 px-1.5 rounded-full text-[11px] font-semibold transition truncate min-w-0 ${
                filterType === tab.id
                  ? 'bg-sky-500 text-white shadow-sm'
                  : 'opacity-70 hover:opacity-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {totalUnreadChats > 0 && onMarkAllRead && (
          <div className="flex justify-end px-1">
            <button
              type="button"
              onClick={onMarkAllRead}
              className="text-[11px] font-semibold text-sky-500 hover:opacity-80 flex items-center gap-1"
            >
              <i className="fa-solid fa-check-double text-[10px]"></i>
              <span>Tandai Semua Dibaca</span>
            </button>
          </div>
        )}
      </div>

      {/* Stories Jelly Row */}
      {stories.length > 0 && (
        <div className="mx-3 mb-2 px-3 py-2.5 jelly-glass rounded-[24px] flex items-center gap-3 overflow-x-auto no-scrollbar">
          {stories.map((story) => {
            const storyContact = contacts.find((c) => c.pin === story.sender);
            const storyAvatar = onlinePeers[story.sender]?.avatarUrl || storyContact?.avatarUrl;
            return (
              <div
                key={story.timestamp}
                onClick={() => onViewStory(story)}
                className="flex flex-col items-center gap-1 cursor-pointer shrink-0 jelly-press"
              >
                <div className="p-[2px] rounded-full ring-2 ring-sky-500 bg-white/50">
                  <AvatarView
                    name={story.senderName}
                    seed={story.sender}
                    avatarUrl={storyAvatar}
                    size="lg"
                  />
                </div>
                <span className="text-[10px] font-medium truncate max-w-[54px] text-center opacity-80">
                  {story.senderName}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* Conversation List */}
      <div className="flex-1 overflow-y-auto px-2.5 pb-2 space-y-2">
        {(filterType === 'all' || filterType === 'groups') && filteredGroups.length > 0 && (
          <div className="space-y-2">
            {filteredGroups.map((group) => {
              const preview = getGroupPreview(group.id);
              const onlineInGroup = group.members.filter((pin) => {
                if (pin === myPin) return true;
                const p = onlinePeers[pin];
                if (p) return p.status === 'online';
                return contacts.find((c) => c.pin === pin)?.isOnline;
              }).length;

              return (
                <div
                  key={group.id}
                  onClick={() => onSelectGroup(group)}
                  className="flex items-center gap-3 px-4 py-3 jelly-glass rounded-[26px] hover:brightness-105 transition cursor-pointer group jelly-press"
                >
                  <div className="w-12 h-12 rounded-full bg-gradient-to-br from-emerald-400 to-teal-600 flex items-center justify-center text-white font-bold text-sm shrink-0 shadow-sm border border-white/50">
                    <i className="fa-solid fa-users text-sm"></i>
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between mb-0.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <h4 className="font-semibold text-[14px] truncate">{group.name}</h4>
                        {group.isMuted && (
                          <i className="fa-solid fa-bell-slash text-[10px] opacity-55 shrink-0" title="Dibisukan"></i>
                        )}
                        <span className="text-[10px] font-semibold text-emerald-600 shrink-0 tabular-nums">
                          · {onlineInGroup} online
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 ml-2">
                        {preview.lastMessage && (
                          <span className="text-[11px] opacity-55 font-mono tabular-nums">
                            {preview.lastMessage.time}
                          </span>
                        )}
                        <i className="fa-solid fa-chevron-right text-[10px] opacity-35"></i>
                      </div>
                    </div>
                    <div className="flex items-center justify-between">
                      <p className="text-[12px] opacity-70 truncate pr-2">
                        {preview.lastMessage || preview.draft ? (
                          renderSnippet(preview.lastMessage, preview.draft)
                        ) : (
                          <span>{group.members.length} anggota</span>
                        )}
                      </p>
                      {preview.unreadCount > 0 && (
                        <span className="bg-sky-500 text-white font-semibold text-[11px] px-2 py-0.5 rounded-full min-w-[22px] text-center tabular-nums shadow-xs">
                          {preview.unreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {showEmptyState ? (
          <div className="py-12 flex flex-col items-center justify-center text-center p-4">
            <div className="jelly-glass rounded-[32px] p-7 flex flex-col items-center max-w-xs w-full">
              <div className="w-14 h-14 rounded-full bg-sky-500/12 flex items-center justify-center text-sky-600 mb-3">
                <i
                  className={`fa-regular ${
                    filterType === 'groups' ? 'fa-folder-open' : 'fa-comment-dots'
                  } text-2xl`}
                ></i>
              </div>
              <h4 className="font-semibold text-sm">
                {filterType === 'archived'
                  ? 'Tidak Ada Arsip'
                  : filterType === 'unread'
                  ? 'Semua Pesan Sudah Dibaca'
                  : filterType === 'groups'
                  ? 'Belum Ada Grup'
                  : 'Belum Ada Percakapan'}
              </h4>
              <p className="text-xs opacity-65 mt-1 leading-relaxed">
                {filterType === 'archived'
                  ? 'Obrolan yang Anda arsipkan akan muncul di sini.'
                  : filterType === 'groups'
                  ? 'Buat ruang grup untuk mengobrol bersama beberapa kontak sekaligus.'
                  : filterType === 'unread'
                  ? 'Tidak ada pesan belum dibaca saat ini.'
                  : 'Tambahkan kontak dengan ID Lyinqi Chat atau buka Ruang Publik untuk mengobrol bersama.'}
              </p>
              {filterType === 'all' && (
                <div className="flex items-center gap-2 mt-4">
                  <button
                    onClick={onOpenAddModal}
                    className="ios-btn-primary"
                  >
                    + Pesan Baru
                  </button>
                  {onOpenGlobal && (
                    <button
                      onClick={onOpenGlobal}
                      className="ios-btn-secondary"
                    >
                      Ruang Publik
                    </button>
                  )}
                </div>
              )}
              {filterType === 'groups' && (
                <button
                  onClick={onOpenCreateGroup}
                  className="ios-btn-primary mt-4"
                >
                  + Buat Grup
                </button>
              )}
            </div>
          </div>
        ) : (
          visibleContacts.map((contact) => {
              const displayName = contact.customNickname || contact.name;
              const preview = getContactPreview(contact.pin);
              const livePeer = onlinePeers[contact.pin];
              const isPeerOnline = livePeer ? livePeer.status === 'online' : !!contact.isOnline;
              const liveLastSeen = livePeer?.lastSeen || contact.lastSeen;
              const badgeUnread = Math.max(preview.unreadCount, contact.unreadCount || 0);
              const contactAvatar = livePeer?.avatarUrl || contact.avatarUrl;

              return (
                <div
                  key={contact.pin}
                  onClick={() => {
                    setOpenActionPin(null);
                    onSelectContact(contact);
                  }}
                  className="relative flex items-center gap-3 px-4 py-3 jelly-glass rounded-[26px] hover:brightness-105 transition cursor-pointer group"
                >
                  <AvatarView
                    name={displayName}
                    seed={contact.pin}
                    avatarUrl={contactAvatar}
                    size="lg"
                    showOnlineDot={true}
                    isOnline={isPeerOnline}
                  />

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between mb-0.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {contact.isPinned && (
                          <i className="fa-solid fa-thumbtack text-[10px] text-sky-500 shrink-0"></i>
                        )}
                        {contact.isMuted && (
                          <i className="fa-solid fa-bell-slash text-[10px] opacity-55 shrink-0" title="Notifikasi dibisukan"></i>
                        )}
                        <h4 className="font-semibold text-[14px] truncate">{displayName}</h4>
                        <span
                          className={`text-[10px] font-semibold shrink-0 ${
                            isPeerOnline ? 'text-emerald-600' : 'opacity-50'
                          }`}
                        >
                          · {isPeerOnline ? 'Online' : 'Offline'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 ml-2">
                        {preview.lastMessage && (
                          <span className="text-[11px] opacity-55 font-mono tabular-nums">
                            {preview.lastMessage.time}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1 text-[12px] opacity-75 truncate pr-2">
                        {!preview.draft && preview.lastMessage && preview.lastMessage.sender === myPin && (
                          <span
                            className={`text-[11px] ${
                              preview.lastMessage.status === 'R'
                                ? 'text-sky-500 font-bold'
                                : 'opacity-60'
                            }`}
                          >
                            {preview.lastMessage.status === 'R' ? '✓✓' : '✓'}
                          </span>
                        )}
                        <span className="truncate">
                          {preview.lastMessage || preview.draft ? (
                            renderSnippet(preview.lastMessage, preview.draft)
                          ) : liveLastSeen && !isPeerOnline ? (
                            <span>Dilihat {formatLastSeen(liveLastSeen)}</span>
                          ) : (
                            <span className="font-mono text-[11px] opacity-70">
                              ID: {contact.pin}
                            </span>
                          )}
                        </span>
                      </div>

                      {badgeUnread > 0 && (
                        <span className="bg-sky-500 text-white font-semibold text-[11px] px-2 py-0.5 rounded-full min-w-[22px] text-center tabular-nums shadow-xs">
                          {badgeUnread}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Touch & Desktop Contact Options Trigger */}
                  <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() =>
                        setOpenActionPin((prev) => (prev === contact.pin ? null : contact.pin))
                      }
                      className={`w-9 h-9 rounded-full flex items-center justify-center transition ${
                        openActionPin === contact.pin
                          ? 'bg-sky-500 text-white'
                          : 'opacity-55 hover:opacity-100 jelly-row'
                      }`}
                      title="Opsi Kontak"
                    >
                      <i className="fa-solid fa-ellipsis-vertical text-xs"></i>
                    </button>

                    {openActionPin === contact.pin && (
                      <div className="absolute right-0 top-10 w-48 jelly-glass rounded-[24px] py-1.5 z-40 shadow-2xl animate-fade-in-slide">
                        <button
                          type="button"
                          onClick={() => {
                            onTogglePinContact(contact.pin);
                            setOpenActionPin(null);
                          }}
                          className="w-full px-3.5 py-2 text-left text-xs font-medium jelly-row flex items-center gap-2.5"
                        >
                          <i className="fa-solid fa-thumbtack text-sky-500 w-3.5"></i>
                          <span>{contact.isPinned ? 'Lepas Sematan' : 'Sematkan'}</span>
                        </button>
                        {onMarkUnreadContact && badgeUnread === 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              onMarkUnreadContact(contact.pin);
                              setOpenActionPin(null);
                            }}
                            className="w-full px-3.5 py-2 text-left text-xs font-medium jelly-row flex items-center gap-2.5"
                          >
                            <i className="fa-solid fa-envelope-open-text text-sky-500 w-3.5"></i>
                            <span>Tandai Belum Dibaca</span>
                          </button>
                        )}
                        {onToggleArchiveContact && (
                          <button
                            type="button"
                            onClick={() => {
                              onToggleArchiveContact(contact.pin);
                              setOpenActionPin(null);
                            }}
                            className="w-full px-3.5 py-2 text-left text-xs font-medium jelly-row flex items-center gap-2.5"
                          >
                            <i className="fa-solid fa-box-archive text-indigo-500 w-3.5"></i>
                            <span>{contact.isArchived ? 'Keluarkan Arsip' : 'Arsipkan'}</span>
                          </button>
                        )}
                        {onToggleMuteContact && (
                          <button
                            type="button"
                            onClick={() => {
                              onToggleMuteContact(contact.pin);
                              setOpenActionPin(null);
                            }}
                            className="w-full px-3.5 py-2 text-left text-xs font-medium jelly-row flex items-center gap-2.5"
                          >
                            <i className={`fa-solid ${contact.isMuted ? 'fa-bell text-emerald-500' : 'fa-bell-slash text-amber-500'} w-3.5`}></i>
                            <span>{contact.isMuted ? 'Bunyikan Notif' : 'Bisukan Notif'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            onEditNickname(contact.pin, contact.customNickname || contact.name);
                            setOpenActionPin(null);
                          }}
                          className="w-full px-3.5 py-2 text-left text-xs font-medium jelly-row flex items-center gap-2.5"
                        >
                          <i className="fa-solid fa-pen opacity-65 w-3.5"></i>
                          <span>Ubah Nama Kontak</span>
                        </button>
                        <div className="my-1 border-t border-slate-400/15"></div>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteContact(contact.pin);
                            setOpenActionPin(null);
                          }}
                          className="w-full px-3.5 py-2 text-left text-xs font-medium hover:bg-rose-500/15 text-rose-500 flex items-center gap-2.5"
                        >
                          <i className="fa-solid fa-trash-can w-3.5"></i>
                          <span>Hapus Kontak</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
        )}
      </div>

      {/* Swipe-Up Bar for Status Cerita */}
      <div
        onClick={() => setIsStoriesDrawerOpen(true)}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="mx-3 mb-1.5 py-2 px-4 jelly-glass rounded-full flex items-center justify-center gap-2 cursor-pointer transition select-none shrink-0 jelly-press"
        title="Geser atau klik untuk membuka Status Cerita"
      >
        <i className="fa-solid fa-chevron-up text-[10px] opacity-60"></i>
        <span className="text-[11px] font-semibold opacity-80">
          Status Cerita ({stories.length})
        </span>
      </div>

      {/* Floating Liquid Glass Jelly Bottom Toolbar */}
      <div className="mx-2 mb-2 px-2.5 py-2 jelly-bar rounded-[30px] flex items-center gap-2 shrink-0">
        <button
          onClick={onOpenCreateGroup}
          className="min-h-[44px] px-4 rounded-full jelly-glass text-xs font-semibold transition flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer jelly-press"
          title="Buat Grup Baru"
        >
          <i className="fa-solid fa-users text-sky-500 text-xs"></i>
          <span>Grup</span>
        </button>

        {onOpenGlobal && (
          <button
            onClick={onOpenGlobal}
            className="flex-1 min-h-[44px] px-4 rounded-full jelly-glass text-xs font-semibold transition flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer jelly-press"
            title="Chat Publik"
          >
            <i className="fa-solid fa-earth-asia text-sky-500 text-xs"></i>
            <span>Chat Publik</span>
          </button>
        )}

        <button
          onClick={onOpenAddModal}
          className="ios-btn-primary px-5 shrink-0"
          title="Tambah Kontak"
        >
          <i className="fa-solid fa-plus text-xs"></i>
          <span>Tambah</span>
        </button>
      </div>

      <StoriesDrawer
        isOpen={isStoriesDrawerOpen}
        stories={stories}
        myPin={myPin}
        myName={name}
        onClose={() => setIsStoriesDrawerOpen(false)}
        onOpenAddStory={() => {
          setIsStoriesDrawerOpen(false);
          if (onOpenStoryModal) onOpenStoryModal();
        }}
        onViewStory={(s) => {
          setIsStoriesDrawerOpen(false);
          onViewStory(s);
        }}
      />
    </div>
  );
};
