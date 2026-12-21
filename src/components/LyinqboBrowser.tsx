import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  LYINQBO_HOME_URL,
  LYINQBO_SEARCH_PREFIX,
  MAX_TABS,
  LyinqboBookmark,
  LyinqboHistoryItem,
  LyinqboSearchResult,
  LyinqboViewMode,
  ReaderArticle,
  InlineSpan,
  analyzeTargetUrl,
  extractHostname,
  fetchReaderArticle,
  formatRelativeTimeId,
  getMonogram,
  isValidHttpUrl,
  loadBookmarks,
  loadHistory,
  makeSearchUrl,
  openInSystemBrowser,
  parseSearchQueryFromUrl,
  pickAccentForHost,
  pushHistoryItem,
  resolveOmnibarInput,
  saveBookmarks,
  saveHistory,
  searchLyinqbo,
} from '../utils/lyinqboUtils';

export interface LyinqboTab {
  id: string;
  url: string; // LYINQBO_HOME_URL, lyinqbo://search?q=..., or https://...
  title: string;
  mode: LyinqboViewMode;
  history: string[];
  historyIndex: number;
}

interface Props {
  isOpen: boolean;
  initialUrl?: string | null;
  openNonce?: number;
  hasActiveChat?: boolean;
  activeChatLabel?: string;
  onClose: () => void;
  onShareUrlToChat?: (url: string, title?: string) => void;
  onShowToast?: (title: string, body: string) => void;
  registerBackHandler?: (fn: (() => boolean) | null) => void;
}

function createTab(url = LYINQBO_HOME_URL, title = 'Beranda'): LyinqboTab {
  const isHttp = isValidHttpUrl(url);
  const analysis = isHttp ? analyzeTargetUrl(url) : null;
  return {
    id: `tab-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    url,
    title: isHttp ? extractHostname(url) : title,
    mode: analysis ? analysis.recommendedMode : 'embed',
    history: [url],
    historyIndex: 0,
  };
}

function renderInlineSpans(
  spans: InlineSpan[],
  onOpenLink: (url: string) => void
): React.ReactNode {
  return spans.map((sp, i) => {
    if (sp.type === 'bold') {
      return (
        <strong key={i} className="font-semibold">
          {sp.text}
        </strong>
      );
    }
    if (sp.type === 'code') {
      return (
        <code
          key={i}
          className="px-1.5 py-0.5 rounded bg-slate-500/15 font-mono text-[0.9em]"
        >
          {sp.text}
        </code>
      );
    }
    if (sp.type === 'link') {
      return (
        <button
          key={i}
          type="button"
          onClick={() => onOpenLink(sp.url)}
          className="text-sky-600 dark:text-sky-400 underline underline-offset-2 hover:opacity-80 break-words text-left inline cursor-pointer"
        >
          {sp.text}
        </button>
      );
    }
    return <React.Fragment key={i}>{sp.text}</React.Fragment>;
  });
}

export const LyinqboBrowser: React.FC<Props> = ({
  isOpen,
  initialUrl,
  openNonce = 0,
  hasActiveChat = false,
  activeChatLabel,
  onClose,
  onShareUrlToChat,
  onShowToast,
  registerBackHandler,
}) => {
  const initialTabRef = useRef<LyinqboTab | null>(null);
  if (!initialTabRef.current) {
    initialTabRef.current = createTab();
  }
  const [tabs, setTabs] = useState<LyinqboTab[]>(() => [initialTabRef.current!]);
  const [activeTabId, setActiveTabId] = useState<string>(() => initialTabRef.current!.id);
  const [bookmarks, setBookmarks] = useState<LyinqboBookmark[]>(() => loadBookmarks());
  const [historyItems, setHistoryItems] = useState<LyinqboHistoryItem[]>(() => loadHistory());

  const [omnibarText, setOmnibarText] = useState('');
  const [isOmnibarFocused, setIsOmnibarFocused] = useState(false);
  const [homeInput, setHomeInput] = useState('');
  const [showTabSwitcher, setShowTabSwitcher] = useState(false);
  const [showAddBookmark, setShowAddBookmark] = useState(false);
  const [newBmTitle, setNewBmTitle] = useState('');
  const [newBmUrl, setNewBmUrl] = useState('');
  const [blockedNotice, setBlockedNotice] = useState<string | null>(null);

  // Reader Mode state
  const [readerArticle, setReaderArticle] = useState<ReaderArticle | null>(null);
  const [readerLoading, setReaderLoading] = useState(false);
  const [readerError, setReaderError] = useState<string | null>(null);
  const [readerFontSize, setReaderFontSize] = useState<number>(15);
  const [readerReloadTick, setReaderReloadTick] = useState(0);

  // Search state
  const [searchResults, setSearchResults] = useState<LyinqboSearchResult[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Embed iframe state
  const [iframeLoading, setIframeLoading] = useState(false);
  const [iframeStalled, setIframeStalled] = useState(false);
  const [iframeReloadTick, setIframeReloadTick] = useState(0);

  const omnibarRef = useRef<HTMLInputElement>(null);
  const lastHandledOpenNonceRef = useRef<number>(0);

  // Guarantee activeTabId always points to an existing tab
  const activeTab = useMemo(() => {
    const found = tabs.find((t) => t.id === activeTabId);
    return found || tabs[0];
  }, [tabs, activeTabId]);

  const isHome = activeTab.url === LYINQBO_HOME_URL;
  const searchQuery = useMemo(() => parseSearchQueryFromUrl(activeTab.url), [activeTab.url]);
  const isSearch = searchQuery !== null;
  const isHttp = isValidHttpUrl(activeTab.url);
  const urlAnalysis = useMemo(() => (isHttp ? analyzeTargetUrl(activeTab.url) : null), [isHttp, activeTab.url]);
  const isBookmarked = useMemo(
    () => isHttp && bookmarks.some((b) => b.url === activeTab.url),
    [isHttp, bookmarks, activeTab.url]
  );

  // Sync omnibar text when active tab changes (only when not actively editing)
  useEffect(() => {
    if (isOmnibarFocused) return;
    if (isHome) {
      setOmnibarText('');
    } else if (isSearch && searchQuery) {
      setOmnibarText(searchQuery);
    } else {
      setOmnibarText(activeTab.url);
    }
  }, [activeTab.id, activeTab.url, isHome, isSearch, searchQuery, isOmnibarFocused]);

  const updateTab = useCallback((tabId: string, updater: (t: LyinqboTab) => LyinqboTab) => {
    setTabs((prev) => prev.map((t) => (t.id === tabId ? updater(t) : t)));
  }, []);

  const recordHistory = useCallback((url: string, title: string, mode?: LyinqboViewMode) => {
    if (url === LYINQBO_HOME_URL) return;
    setHistoryItems((prev) => pushHistoryItem(prev, { url, title, mode }));
  }, []);

  const navigateTabTo = useCallback(
    (tabId: string, rawInput: string, overrideMode?: LyinqboViewMode) => {
      setBlockedNotice(null);
      const resolved = resolveOmnibarInput(rawInput);
      if (resolved.kind === 'empty') {
        updateTab(tabId, (t) => {
          const baseHist = t.history.slice(0, t.historyIndex + 1);
          const nextHist = baseHist[baseHist.length - 1] === LYINQBO_HOME_URL
            ? baseHist
            : [...baseHist, LYINQBO_HOME_URL];
          return {
            ...t,
            url: LYINQBO_HOME_URL,
            title: 'Beranda',
            mode: 'embed',
            history: nextHist,
            historyIndex: nextHist.length - 1,
          };
        });
        setIsOmnibarFocused(false);
        return;
      }

      if (resolved.kind === 'blocked') {
        setBlockedNotice(resolved.reason);
        onShowToast?.('Tautan Diblokir', resolved.reason);
        return;
      }

      if (resolved.kind === 'search') {
        const searchTitle = `Cari: ${resolved.query}`;
        updateTab(tabId, (t) => {
          const baseHist = t.history.slice(0, t.historyIndex + 1);
          const nextHist = baseHist[baseHist.length - 1] === resolved.url
            ? baseHist
            : [...baseHist, resolved.url];
          return {
            ...t,
            url: resolved.url,
            title: searchTitle,
            mode: 'embed',
            history: nextHist,
            historyIndex: nextHist.length - 1,
          };
        });
        recordHistory(resolved.url, searchTitle);
        setIsOmnibarFocused(false);
        setShowTabSwitcher(false);
        omnibarRef.current?.blur();
        return;
      }

      // Valid http/https URL
      const analysis = analyzeTargetUrl(resolved.url);
      const chosenMode = overrideMode || analysis.recommendedMode;
      const hostTitle = extractHostname(resolved.url);

      updateTab(tabId, (t) => {
        const baseHist = t.history.slice(0, t.historyIndex + 1);
        const nextHist = baseHist[baseHist.length - 1] === resolved.url
          ? baseHist
          : [...baseHist, resolved.url];
        return {
          ...t,
          url: resolved.url,
          title: hostTitle,
          mode: chosenMode,
          history: nextHist,
          historyIndex: nextHist.length - 1,
        };
      });
      recordHistory(resolved.url, hostTitle, chosenMode);
      setIsOmnibarFocused(false);
      setShowTabSwitcher(false);
      omnibarRef.current?.blur();
    },
    [updateTab, recordHistory, onShowToast]
  );

  // Open chat links inside LYinqbo when triggered from ChatScreen/GroupChatScreen/GlobalChatScreen
  useEffect(() => {
    if (!isOpen || !initialUrl || !openNonce) return;
    if (lastHandledOpenNonceRef.current === openNonce) return;
    lastHandledOpenNonceRef.current = openNonce;
    const resolved = resolveOmnibarInput(initialUrl);
    if (resolved.kind === 'url') {
      const targetTabId = activeTab.id;
      navigateTabTo(targetTabId, resolved.url);
    }
  }, [isOpen, initialUrl, openNonce, activeTab.id, navigateTabTo]);

  // Execute live search when on lyinqbo://search?q=...
  useEffect(() => {
    if (!isOpen || !isSearch || !searchQuery) {
      setSearchResults([]);
      setSearchLoading(false);
      setSearchError(null);
      return;
    }
    const ctrl = new AbortController();
    const timeout = setTimeout(() => ctrl.abort(), 9000);
    setSearchLoading(true);
    setSearchError(null);

    searchLyinqbo(searchQuery, ctrl.signal)
      .then((res) => {
        if (!ctrl.signal.aborted) {
          setSearchResults(res);
          setSearchLoading(false);
        }
      })
      .catch((err) => {
        if (!ctrl.signal.aborted) {
          setSearchError(
            err?.name === 'AbortError'
              ? 'Pencarian terlalu lama. Gunakan tautan mesin pencari di bawah.'
              : 'Tidak dapat memuat hasil langsung. Gunakan mesin pencari di bawah.'
          );
          setSearchLoading(false);
        }
      })
      .finally(() => clearTimeout(timeout));

    return () => {
      clearTimeout(timeout);
      ctrl.abort();
    };
  }, [isOpen, isSearch, searchQuery]);

  // Execute Reader Mode fetch when active tab is in 'reader' mode
  useEffect(() => {
    if (!isOpen || !isHttp || activeTab.mode !== 'reader') {
      setReaderArticle(null);
      setReaderLoading(false);
      setReaderError(null);
      return;
    }
    const ctrl = new AbortController();
    const timeout = setTimeout(() => ctrl.abort(), 11000);
    setReaderLoading(true);
    setReaderError(null);
    setReaderArticle(null);

    fetchReaderArticle(activeTab.url, ctrl.signal)
      .then((article) => {
        if (!ctrl.signal.aborted) {
          setReaderArticle(article);
          setReaderLoading(false);
          updateTab(activeTab.id, (t) =>
            t.url === activeTab.url ? { ...t, title: article.title } : t
          );
          recordHistory(activeTab.url, article.title, 'reader');
        }
      })
      .catch((err) => {
        if (!ctrl.signal.aborted) {
          setReaderError(
            err?.name === 'AbortError'
              ? 'Waktu muat Mode Pembaca habis. Situs ini mungkin membatasi akses otomatis — buka lewat Tab Sistem.'
              : err?.message || 'Halaman tidak dapat dibaca otomatis. Coba buka di Tab Sistem.'
          );
          setReaderLoading(false);
        }
      })
      .finally(() => clearTimeout(timeout));

    return () => {
      clearTimeout(timeout);
      ctrl.abort();
    };
  }, [isOpen, isHttp, activeTab.id, activeTab.url, activeTab.mode, readerReloadTick, updateTab, recordHistory]);

  // Track iframe loading & stalled hint for unknown sites that silently refuse framing
  useEffect(() => {
    if (!isOpen || !isHttp || activeTab.mode !== 'embed') {
      setIframeLoading(false);
      setIframeStalled(false);
      return;
    }
    setIframeLoading(true);
    setIframeStalled(false);
    const timer = setTimeout(() => {
      setIframeStalled(true);
    }, 7000);
    return () => clearTimeout(timer);
  }, [isOpen, isHttp, activeTab.url, activeTab.mode, iframeReloadTick]);

  const handleGoBack = useCallback(() => {
    if (showTabSwitcher) {
      setShowTabSwitcher(false);
      return true;
    }
    if (showAddBookmark) {
      setShowAddBookmark(false);
      return true;
    }
    if (activeTab.historyIndex > 0) {
      const nextIndex = activeTab.historyIndex - 1;
      const targetUrl = activeTab.history[nextIndex];
      const nextAnalysis = isValidHttpUrl(targetUrl) ? analyzeTargetUrl(targetUrl) : null;
      updateTab(activeTab.id, (t) => ({
        ...t,
        url: targetUrl,
        title: isValidHttpUrl(targetUrl)
          ? extractHostname(targetUrl)
          : targetUrl === LYINQBO_HOME_URL
          ? 'Beranda'
          : `Cari: ${parseSearchQueryFromUrl(targetUrl) || ''}`,
        mode: nextAnalysis ? nextAnalysis.recommendedMode : 'embed',
        historyIndex: nextIndex,
      }));
      return true;
    }
    if (activeTab.url !== LYINQBO_HOME_URL) {
      navigateTabTo(activeTab.id, LYINQBO_HOME_URL);
      return true;
    }
    return false;
  }, [showTabSwitcher, showAddBookmark, activeTab, updateTab, navigateTabTo]);

  // Register Android hardware back button handler cleanly with App.tsx
  useEffect(() => {
    if (!registerBackHandler) return;
    if (!isOpen) {
      registerBackHandler(null);
      return;
    }
    registerBackHandler(() => {
      const handled = handleGoBack();
      if (!handled) {
        onClose();
      }
      return true;
    });
    return () => registerBackHandler(null);
  }, [isOpen, registerBackHandler, handleGoBack, onClose]);

  if (!isOpen) return null;

  const canGoBack = activeTab.historyIndex > 0 || !isHome;
  const canGoForward = activeTab.historyIndex < activeTab.history.length - 1;

  const handleGoForward = () => {
    if (!canGoForward) return;
    const nextIndex = activeTab.historyIndex + 1;
    const targetUrl = activeTab.history[nextIndex];
    const nextAnalysis = isValidHttpUrl(targetUrl) ? analyzeTargetUrl(targetUrl) : null;
    updateTab(activeTab.id, (t) => ({
      ...t,
      url: targetUrl,
      title: isValidHttpUrl(targetUrl)
        ? extractHostname(targetUrl)
        : targetUrl === LYINQBO_HOME_URL
        ? 'Beranda'
        : `Cari: ${parseSearchQueryFromUrl(targetUrl) || ''}`,
      mode: nextAnalysis ? nextAnalysis.recommendedMode : 'embed',
      historyIndex: nextIndex,
    }));
  };

  const handleReload = () => {
    if (activeTab.mode === 'reader') {
      setReaderReloadTick((n) => n + 1);
    } else if (activeTab.mode === 'embed') {
      setIframeReloadTick((n) => n + 1);
    } else if (isSearch) {
      navigateTabTo(activeTab.id, activeTab.url);
    }
  };

  const handleSwitchMode = (mode: LyinqboViewMode) => {
    if (!isHttp) return;
    updateTab(activeTab.id, (t) => ({ ...t, mode }));
  };

  const handleNewTab = (url = LYINQBO_HOME_URL) => {
    if (tabs.length >= MAX_TABS) {
      onShowToast?.('Batas Tab Tercapai', `Maksimal ${MAX_TABS} tab aktif agar tetap ringan.`);
      return;
    }
    const nt = createTab(url);
    setTabs((prev) => [...prev, nt]);
    setActiveTabId(nt.id);
    setShowTabSwitcher(false);
  };

  const handleCloseTab = (tabId: string) => {
    if (tabs.length <= 1) {
      const fresh = createTab();
      setTabs([fresh]);
      setActiveTabId(fresh.id);
      setShowTabSwitcher(false);
      return;
    }
    const idx = tabs.findIndex((t) => t.id === tabId);
    const next = tabs.filter((t) => t.id !== tabId);
    setTabs(next);
    if (activeTab.id === tabId) {
      const fallback = next[Math.max(0, idx - 1)] || next[0];
      setActiveTabId(fallback.id);
    }
  };

  const handleToggleBookmark = () => {
    if (!isHttp) return;
    if (isBookmarked) {
      const next = bookmarks.filter((b) => b.url !== activeTab.url);
      setBookmarks(next);
      saveBookmarks(next);
      onShowToast?.('Bookmark Dihapus', `${extractHostname(activeTab.url)} dihapus dari pintasan.`);
    } else {
      const host = extractHostname(activeTab.url);
      const item: LyinqboBookmark = {
        id: `bm-${Date.now()}`,
        title: (activeTab.title || host).slice(0, 20),
        url: activeTab.url,
        accent: pickAccentForHost(host),
        monogram: getMonogram(activeTab.title || host),
      };
      const next = [...bookmarks, item];
      setBookmarks(next);
      saveBookmarks(next);
      onShowToast?.('Disimpan ke Beranda', `${item.title} ditambahkan ke Situs Cepat LYinqbo.`);
    }
  };

  const handleAddCustomBookmark = (e: React.FormEvent) => {
    e.preventDefault();
    const resolved = resolveOmnibarInput(newBmUrl);
    if (resolved.kind !== 'url') {
      onShowToast?.('URL Tidak Valid', 'Masukkan alamat website lengkap, misalnya kompas.com');
      return;
    }
    const host = extractHostname(resolved.url);
    const cleanTitle = (newBmTitle.trim() || host).slice(0, 20);
    const item: LyinqboBookmark = {
      id: `bm-${Date.now()}`,
      title: cleanTitle,
      url: resolved.url,
      accent: pickAccentForHost(host),
      monogram: getMonogram(cleanTitle),
    };
    const next = [...bookmarks.filter((b) => b.url !== resolved.url), item];
    setBookmarks(next);
    saveBookmarks(next);
    setNewBmTitle('');
    setNewBmUrl('');
    setShowAddBookmark(false);
    onShowToast?.('Pintasan Ditambahkan', `${cleanTitle} tampil di Beranda LYinqbo.`);
  };

  const handleRemoveBookmark = (id: string) => {
    const next = bookmarks.filter((b) => b.id !== id);
    const safe = next.length > 0 ? next : [];
    setBookmarks(safe);
    saveBookmarks(safe);
  };

  const handleClearHistory = () => {
    setHistoryItems([]);
    saveHistory([]);
    onShowToast?.('Riwayat Dibersihkan', 'Riwayat browsing LYinqbo telah dihapus.');
  };

  const handleRemoveHistory = (id: string) => {
    const next = historyItems.filter((h) => h.id !== id);
    setHistoryItems(next);
    saveHistory(next);
  };

  const handleCopyUrl = () => {
    if (!isHttp) return;
    navigator.clipboard?.writeText(activeTab.url).then(() => {
      onShowToast?.('Tautan Disalin', extractHostname(activeTab.url));
    });
  };

  const handleShareCurrent = () => {
    if (!isHttp) return;
    if (hasActiveChat && onShareUrlToChat) {
      onShareUrlToChat(activeTab.url, activeTab.title);
      onClose();
    } else {
      handleCopyUrl();
    }
  };

  const handleOpenExternal = async (url?: string) => {
    const target = url || (isHttp ? activeTab.url : '');
    if (!target || !isValidHttpUrl(target)) return;
    const ok = await openInSystemBrowser(target);
    if (!ok) {
      onShowToast?.('Gagal Membuka', 'Salin tautan lalu buka lewat browser perangkat.');
    }
  };

  const handleOmnibarSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    navigateTabTo(activeTab.id, omnibarText);
  };

  const handleHomeSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!homeInput.trim()) return;
    navigateTabTo(activeTab.id, homeInput);
    setHomeInput('');
  };

  const isAnyLoading = iframeLoading || readerLoading || searchLoading;

  return (
    <div
      className="fixed inset-0 z-[70] flex flex-col lumo-overlay-bg select-none"
      role="dialog"
      aria-label="Browser LYinqbo"
    >
      {/* Top Compact Browser Chrome Bar (<=56px on mobile) */}
      <header className="shrink-0 h-14 px-2 sm:px-3 flex items-center gap-1.5 sm:gap-2 jelly-bar border-b border-slate-400/15 relative z-20">
        {/* Back button to Chat when on Home, or page back */}
        <button
          type="button"
          onClick={() => {
            if (!handleGoBack()) onClose();
          }}
          className="min-h-[40px] min-w-[40px] rounded-full hover:bg-slate-500/10 flex items-center justify-center transition cursor-pointer shrink-0"
          title={canGoBack ? 'Kembali' : 'Tutup LYinqbo'}
          aria-label={canGoBack ? 'Kembali' : 'Tutup LYinqbo'}
        >
          <i className="fa-solid fa-arrow-left text-sm"></i>
        </button>

        {/* Desktop Forward / Reload / Home controls */}
        <div className="hidden md:flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={!canGoForward}
            onClick={handleGoForward}
            className="min-h-[38px] min-w-[38px] rounded-full hover:bg-slate-500/10 disabled:opacity-30 flex items-center justify-center transition cursor-pointer"
            title="Maju"
            aria-label="Maju"
          >
            <i className="fa-solid fa-arrow-right text-xs"></i>
          </button>
          <button
            type="button"
            onClick={handleReload}
            disabled={isHome}
            className="min-h-[38px] min-w-[38px] rounded-full hover:bg-slate-500/10 disabled:opacity-30 flex items-center justify-center transition cursor-pointer"
            title="Muat Ulang"
            aria-label="Muat Ulang"
          >
            <i className={`fa-solid fa-rotate-right text-xs ${isAnyLoading ? 'animate-spin' : ''}`}></i>
          </button>
          <button
            type="button"
            onClick={() => navigateTabTo(activeTab.id, LYINQBO_HOME_URL)}
            className="min-h-[38px] min-w-[38px] rounded-full hover:bg-slate-500/10 flex items-center justify-center transition cursor-pointer"
            title="Beranda LYinqbo"
            aria-label="Beranda LYinqbo"
          >
            <i className="fa-solid fa-house text-xs"></i>
          </button>
        </div>

        {/* Omnibar / Address & Search Input */}
        <form onSubmit={handleOmnibarSubmit} className="flex-1 min-w-0 relative">
          <div className="h-10 rounded-full bg-slate-500/10 border border-slate-400/20 focus-within:bg-white dark:focus-within:bg-slate-900 focus-within:border-blue-500/60 focus-within:ring-2 focus-within:ring-blue-500/15 flex items-center pl-3 pr-1.5 gap-2 transition">
            <i
              className={`text-[11px] shrink-0 ${
                isHome
                  ? 'fa-solid fa-magnifying-glass opacity-55'
                  : isSearch
                  ? 'fa-solid fa-magnifying-glass text-blue-600'
                  : activeTab.url.startsWith('https://')
                  ? 'fa-solid fa-lock text-emerald-600'
                  : 'fa-solid fa-globe opacity-60'
              }`}
              aria-hidden="true"
            ></i>
            <input
              ref={omnibarRef}
              type="text"
              inputMode="url"
              enterKeyHint="go"
              value={omnibarText}
              onChange={(e) => setOmnibarText(e.target.value)}
              onFocus={(e) => {
                setIsOmnibarFocused(true);
                e.currentTarget.select();
              }}
              onBlur={() => setIsOmnibarFocused(false)}
              placeholder="Cari atau ketik alamat situs..."
              className="w-full bg-transparent outline-none text-[13px] min-w-0 placeholder:opacity-55 select-text"
              aria-label="Alamat situs atau pencarian"
            />
            {isOmnibarFocused && omnibarText && (
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  setOmnibarText('');
                }}
                className="w-7 h-7 rounded-full hover:bg-slate-500/15 flex items-center justify-center shrink-0 cursor-pointer"
                aria-label="Bersihkan"
              >
                <i className="fa-solid fa-xmark text-xs opacity-65"></i>
              </button>
            )}
            {!isOmnibarFocused && isHttp && (
              <button
                type="button"
                onClick={handleToggleBookmark}
                className="w-7 h-7 rounded-full hover:bg-slate-500/15 flex items-center justify-center shrink-0 cursor-pointer"
                title={isBookmarked ? 'Hapus dari Pintasan' : 'Simpan ke Beranda'}
                aria-label={isBookmarked ? 'Hapus dari Pintasan' : 'Simpan ke Beranda'}
              >
                <i
                  className={`${
                    isBookmarked
                      ? 'fa-solid fa-star text-amber-500'
                      : 'fa-regular fa-star opacity-55'
                  } text-xs`}
                ></i>
              </button>
            )}
          </div>
        </form>

        {/* Share to Chat (desktop) & Tab Counter & Close */}
        <div className="flex items-center gap-1 shrink-0">
          {isHttp && (
            <button
              type="button"
              onClick={handleShareCurrent}
              className="hidden sm:flex min-h-[38px] px-3 rounded-full bg-blue-600/12 hover:bg-blue-600/20 text-blue-700 dark:text-sky-400 items-center gap-1.5 text-xs font-semibold transition cursor-pointer whitespace-nowrap"
              title={hasActiveChat ? `Kirim ke ${activeChatLabel || 'Chat'}` : 'Salin Tautan'}
            >
              <i className={`fa-solid ${hasActiveChat ? 'fa-paper-plane' : 'fa-link'} text-[11px]`}></i>
              <span>{hasActiveChat ? 'Kirim' : 'Salin'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowTabSwitcher((v) => !v)}
            className={`min-h-[40px] min-w-[40px] rounded-full flex items-center justify-center transition cursor-pointer ${
              showTabSwitcher ? 'bg-blue-600 text-white' : 'hover:bg-slate-500/10'
            }`}
            title={`Tab Aktif (${tabs.length})`}
            aria-label={`Tab Aktif (${tabs.length})`}
          >
            <span className="w-5 h-5 rounded-[6px] border-[1.75px] border-current flex items-center justify-center text-[10px] font-bold tabular-nums leading-none">
              {tabs.length}
            </span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] rounded-full hover:bg-slate-500/10 flex items-center justify-center transition cursor-pointer"
            title="Tutup LYinqbo & Kembali ke Chat"
            aria-label="Tutup LYinqbo"
          >
            <i className="fa-solid fa-xmark text-base"></i>
          </button>
        </div>

        {/* Thin Loading Indicator */}
        {isAnyLoading && (
          <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-blue-500/15 overflow-hidden">
            <div className="h-full w-1/3 bg-blue-600 animate-pulse rounded-full" />
          </div>
        )}
      </header>

      {/* Optional Blocked Scheme Notice */}
      {blockedNotice && (
        <div className="shrink-0 px-4 py-2 bg-rose-500/12 border-b border-rose-500/20 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3">
          <span>{blockedNotice}</span>
          <button
            type="button"
            onClick={() => setBlockedNotice(null)}
            className="font-semibold underline whitespace-nowrap cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Smart Mode Switcher Bar when viewing an HTTP(S) page */}
      {isHttp && !showTabSwitcher && (
        <div className="shrink-0 px-3 py-1.5 border-b border-slate-400/15 bg-white/50 dark:bg-slate-900/50 backdrop-blur-md flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-1 p-0.5 bg-slate-500/10 rounded-lg shrink-0">
            <button
              type="button"
              onClick={() => handleSwitchMode('embed')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition whitespace-nowrap cursor-pointer ${
                activeTab.mode === 'embed'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'opacity-70 hover:opacity-100'
              }`}
            >
              Embed
            </button>
            <button
              type="button"
              onClick={() => handleSwitchMode('reader')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition whitespace-nowrap cursor-pointer ${
                activeTab.mode === 'reader'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'opacity-70 hover:opacity-100'
              }`}
            >
              Mode Baca
            </button>
            <button
              type="button"
              onClick={() => handleSwitchMode('external')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition whitespace-nowrap cursor-pointer ${
                activeTab.mode === 'external'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'opacity-70 hover:opacity-100'
              }`}
            >
              Tab Resmi
            </button>
          </div>

          <div className="flex items-center gap-2 text-[11px] opacity-65 shrink-0">
            {urlAnalysis?.isYouTubeEmbed && (
              <span className="text-emerald-600 dark:text-emerald-400 font-medium whitespace-nowrap">
                Player YouTube Aktif
              </span>
            )}
            <span className="hidden sm:inline truncate max-w-[200px] font-mono">
              {extractHostname(activeTab.url)}
            </span>
          </div>
        </div>
      )}

      {/* Main Content Viewport */}
      <main className="flex-1 min-h-0 relative overflow-hidden flex flex-col">
        {/* TAB SWITCHER OVERLAY */}
        {showTabSwitcher && (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6">
            <div className="max-w-4xl mx-auto space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-bold tracking-tight">Tab LYinqbo</h2>
                  <p className="text-xs opacity-60 mt-0.5 tabular-nums">
                    {tabs.length} dari {MAX_TABS} tab aktif
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleNewTab()}
                  disabled={tabs.length >= MAX_TABS}
                  className="min-h-[42px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-45 text-white text-xs font-semibold flex items-center gap-2 transition cursor-pointer whitespace-nowrap"
                >
                  <i className="fa-solid fa-plus text-xs"></i>
                  <span>Tab Baru</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {tabs.map((tab) => {
                  const isCurr = tab.id === activeTab.id;
                  const host = isValidHttpUrl(tab.url)
                    ? extractHostname(tab.url)
                    : tab.url === LYINQBO_HOME_URL
                    ? 'Beranda LYinqbo'
                    : 'Pencarian Web';
                  return (
                    <div
                      key={tab.id}
                      onClick={() => {
                        setActiveTabId(tab.id);
                        setShowTabSwitcher(false);
                      }}
                      className={`group rounded-2xl p-4 cursor-pointer transition border ${
                        isCurr
                          ? 'bg-white dark:bg-slate-800 border-blue-500 shadow-sm'
                          : 'jelly-glass border-transparent hover:border-slate-400/30'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className="w-8 h-8 rounded-lg text-white text-xs font-bold flex items-center justify-center shrink-0"
                            style={{
                              backgroundColor: isValidHttpUrl(tab.url)
                                ? pickAccentForHost(host)
                                : '#1D4ED8',
                            }}
                          >
                            {tab.url === LYINQBO_HOME_URL
                              ? 'L'
                              : tab.url.startsWith(LYINQBO_SEARCH_PREFIX)
                              ? '?'
                              : getMonogram(host)}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold truncate">{tab.title}</p>
                            <p className="text-[11px] opacity-55 truncate">{host}</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCloseTab(tab.id);
                          }}
                          className="w-8 h-8 rounded-full hover:bg-slate-500/15 flex items-center justify-center shrink-0 opacity-60 hover:opacity-100 cursor-pointer"
                          aria-label={`Tutup tab ${tab.title}`}
                        >
                          <i className="fa-solid fa-xmark text-xs"></i>
                        </button>
                      </div>
                      <div className="mt-3 pt-2 border-t border-slate-400/15 flex items-center justify-between text-[11px] opacity-60">
                        <span>{isCurr ? 'Sedang dibuka' : 'Ketuk untuk beralih'}</span>
                        <span>
                          {tab.url === LYINQBO_HOME_URL
                            ? 'Beranda'
                            : tab.mode === 'reader'
                            ? 'Mode Baca'
                            : tab.mode === 'external'
                            ? 'Tab Resmi'
                            : 'Embed'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* HOME BROWSER VIEW */}
        {!showTabSwitcher && isHome && (
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10">
            <div className="max-w-4xl mx-auto space-y-9">
              {/* Brand Hero & Unified Search Box */}
              <div className="flex flex-col items-center text-center space-y-5 pt-2 sm:pt-4">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-[14px] bg-[#1D4ED8] flex items-center justify-center shadow-sm">
                    <svg viewBox="0 0 40 40" className="w-6 h-6" fill="none" aria-hidden="true">
                      <circle cx="19" cy="19" r="10.5" stroke="#FFFFFF" strokeWidth="3.5" />
                      <path
                        d="M27 27L34 34"
                        stroke="#FFFFFF"
                        strokeWidth="3.5"
                        strokeLinecap="round"
                      />
                      <circle cx="19" cy="19" r="3" fill="#93C5FD" />
                    </svg>
                  </div>
                  <div className="text-left">
                    <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-none">
                      LYinqbo
                    </h1>
                    <p className="text-xs opacity-60 mt-1">Browser bawaan Lyinqi Chat</p>
                  </div>
                </div>

                <form
                  onSubmit={handleHomeSearchSubmit}
                  className="w-full max-w-2xl"
                >
                  <div className="h-14 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-sm focus-within:border-blue-600 focus-within:ring-4 focus-within:ring-blue-600/10 flex items-center pl-4 pr-2 gap-3 transition">
                    <i className="fa-solid fa-magnifying-glass text-sm opacity-45 shrink-0"></i>
                    <input
                      type="text"
                      enterKeyHint="search"
                      value={homeInput}
                      onChange={(e) => setHomeInput(e.target.value)}
                      placeholder="Cari info di web atau ketik alamat (mis. kompas.com)"
                      className="w-full bg-transparent outline-none text-[15px] min-w-0 placeholder:opacity-50 select-text"
                    />
                    <button
                      type="submit"
                      className="min-h-[40px] px-4 rounded-xl bg-[#1D4ED8] hover:bg-blue-700 text-white text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Buka
                    </button>
                  </div>
                </form>

                {/* Quick search hints */}
                <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs opacity-65">
                  <span>Coba cepat:</span>
                  {['Berita hari ini', 'wikipedia.org', 'Sejarah Indonesia', 'MDN CSS Grid'].map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => navigateTabTo(activeTab.id, q)}
                      className="hover:text-blue-600 dark:hover:text-sky-400 underline-offset-4 hover:underline cursor-pointer whitespace-nowrap"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>

              {/* Speed Dial / Situs Cepat */}
              <section className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold tracking-tight">Situs Cepat</h2>
                  <button
                    type="button"
                    onClick={() => setShowAddBookmark((v) => !v)}
                    className="text-xs font-semibold text-blue-600 dark:text-sky-400 hover:underline cursor-pointer whitespace-nowrap"
                  >
                    {showAddBookmark ? 'Batal' : '+ Tambah Pintasan'}
                  </button>
                </div>

                {showAddBookmark && (
                  <form
                    onSubmit={handleAddCustomBookmark}
                    className="jelly-glass rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-2.5"
                  >
                    <input
                      type="text"
                      value={newBmTitle}
                      onChange={(e) => setNewBmTitle(e.target.value)}
                      placeholder="Nama situs (mis. BMKG)"
                      className="ios-input !rounded-xl !py-2.5"
                    />
                    <input
                      type="text"
                      value={newBmUrl}
                      onChange={(e) => setNewBmUrl(e.target.value)}
                      placeholder="Alamat (mis. bmkg.go.id)"
                      className="ios-input !rounded-xl !py-2.5"
                      required
                    />
                    <button
                      type="submit"
                      className="min-h-[42px] px-4 rounded-xl bg-[#1D4ED8] hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Simpan Pintasan
                    </button>
                  </form>
                )}

                <div className="grid grid-cols-4 sm:grid-cols-4 md:grid-cols-8 gap-2.5 sm:gap-3">
                  {bookmarks.map((bm) => (
                    <div key={bm.id} className="group relative flex flex-col items-center">
                      <button
                        type="button"
                        onClick={() => navigateTabTo(activeTab.id, bm.url)}
                        className="w-full flex flex-col items-center gap-2 p-2.5 rounded-2xl hover:bg-white/60 dark:hover:bg-slate-800/60 transition cursor-pointer"
                      >
                        <div
                          className="w-12 h-12 rounded-2xl text-white font-bold text-sm flex items-center justify-center shadow-sm group-hover:-translate-y-0.5 transition-transform"
                          style={{ backgroundColor: bm.accent }}
                        >
                          {bm.monogram}
                        </div>
                        <span className="text-[11px] font-medium truncate w-full text-center">
                          {bm.title}
                        </span>
                      </button>
                      {!bm.isDefault && (
                        <button
                          type="button"
                          onClick={() => handleRemoveBookmark(bm.id)}
                          className="absolute top-1 right-1 w-5 h-5 rounded-full bg-slate-900/75 text-white text-[10px] opacity-0 group-hover:opacity-100 focus:opacity-100 flex items-center justify-center transition cursor-pointer"
                          title="Hapus pintasan"
                          aria-label={`Hapus ${bm.title}`}
                        >
                          &times;
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </section>

              {/* Anti-Block Strategy Summary (Clean, quiet editorial row — no badge clutter) */}
              <section className="jelly-glass rounded-2xl p-5 grid grid-cols-1 md:grid-cols-3 gap-5 divide-y md:divide-y-0 md:divide-x divide-slate-400/15">
                <div className="space-y-1">
                  <p className="text-xs font-bold">01. Embed Pintar</p>
                  <p className="text-xs opacity-65 leading-relaxed">
                    Video YouTube, peta, dan situs ramah iframe langsung dibuka utuh di dalam obrolan.
                  </p>
                </div>
                <div className="pt-4 md:pt-0 md:pl-5 space-y-1">
                  <p className="text-xs font-bold">02. Mode Pembaca Otomatis</p>
                  <p className="text-xs opacity-65 leading-relaxed">
                    Situs berita atau dokumentasi resmi yang menolak iframe otomatis diringkas rapi tanpa keluar aplikasi.
                  </p>
                </div>
                <div className="pt-4 md:pt-0 md:pl-5 space-y-1">
                  <p className="text-xs font-bold">03. Tab Resmi (Custom Tabs)</p>
                  <p className="text-xs opacity-65 leading-relaxed">
                    Situs butuh login seperti Instagram atau marketplace langsung dibuka di tab sistem aman tanpa kehilangan chat.
                  </p>
                </div>
              </section>

              {/* Recent History */}
              <section className="space-y-3 pb-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold tracking-tight">Riwayat Terakhir</h2>
                  {historyItems.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearHistory}
                      className="text-xs font-medium opacity-60 hover:opacity-100 hover:text-rose-600 cursor-pointer whitespace-nowrap"
                    >
                      Hapus Semua
                    </button>
                  )}
                </div>

                {historyItems.length === 0 ? (
                  <p className="text-xs opacity-55 py-6 text-center border-t border-slate-400/15">
                    Belum ada riwayat penelusuran. Coba cari sesuatu atau ketuk salah satu situs cepat di atas.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-400/15 border-t border-slate-400/15">
                    {historyItems.slice(0, 12).map((h) => {
                      const isSearchHist = h.url.startsWith(LYINQBO_SEARCH_PREFIX);
                      const hostLabel = isSearchHist ? 'Pencarian' : extractHostname(h.url);
                      return (
                        <div
                          key={h.id}
                          className="flex items-center gap-3 py-2.5 px-1 hover:bg-white/40 dark:hover:bg-slate-800/40 transition rounded-lg"
                        >
                          <button
                            type="button"
                            onClick={() => navigateTabTo(activeTab.id, h.url)}
                            className="flex-1 min-w-0 flex items-center gap-3 text-left cursor-pointer"
                          >
                            <div className="w-8 h-8 rounded-lg bg-slate-500/12 flex items-center justify-center shrink-0 text-xs font-bold opacity-75">
                              {isSearchHist ? (
                                <i className="fa-solid fa-magnifying-glass text-[11px]"></i>
                              ) : (
                                getMonogram(hostLabel)
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold truncate">{h.title}</p>
                              <p className="text-[11px] opacity-55 truncate">
                                {hostLabel} <span aria-hidden="true">·</span>{' '}
                                {formatRelativeTimeId(h.visitedAt)}
                              </p>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveHistory(h.id)}
                            className="min-w-[36px] min-h-[36px] rounded-full hover:bg-slate-500/15 flex items-center justify-center opacity-50 hover:opacity-100 cursor-pointer shrink-0"
                            aria-label={`Hapus ${h.title}`}
                          >
                            <i className="fa-solid fa-xmark text-xs"></i>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          </div>
        )}

        {/* LIVE SEARCH RESULTS VIEW */}
        {!showTabSwitcher && isSearch && searchQuery && (
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
            <div className="max-w-3xl mx-auto space-y-6">
              <div>
                <h2 className="text-lg font-bold tracking-tight">Hasil untuk “{searchQuery}”</h2>
                <p className="text-xs opacity-60 mt-1">
                  Menampilkan artikel terbuka langsung di LYinqbo &amp; tautan mesin pencari resmi.
                </p>
              </div>

              {/* Direct External Search Engines (always work reliably!) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {[
                  {
                    name: 'Google',
                    url: `https://www.google.com/search?q=${encodeURIComponent(searchQuery)}`,
                    bg: '#1D4ED8',
                  },
                  {
                    name: 'DuckDuckGo',
                    url: `https://duckduckgo.com/?q=${encodeURIComponent(searchQuery)}`,
                    bg: '#DE5833',
                  },
                  {
                    name: 'Bing',
                    url: `https://www.bing.com/search?q=${encodeURIComponent(searchQuery)}`,
                    bg: '#0284C7',
                  },
                  {
                    name: 'YouTube',
                    url: `https://www.youtube.com/results?search_query=${encodeURIComponent(searchQuery)}`,
                    bg: '#DC2626',
                  },
                ].map((eng) => (
                  <button
                    key={eng.name}
                    type="button"
                    onClick={() => handleOpenExternal(eng.url)}
                    className="min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 hover:border-blue-500/50 flex items-center justify-between gap-2 text-xs font-semibold transition cursor-pointer"
                  >
                    <span className="truncate">{eng.name}</span>
                    <i
                      className="fa-solid fa-arrow-up-right-from-square text-[10px] opacity-60 shrink-0"
                      style={{ color: eng.bg }}
                    ></i>
                  </button>
                ))}
              </div>

              {/* Inline Search Results */}
              {searchLoading && (
                <div className="space-y-4 py-4">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="space-y-2 animate-pulse">
                      <div className="h-4 w-1/3 bg-slate-400/20 rounded" />
                      <div className="h-3 w-full bg-slate-400/15 rounded" />
                      <div className="h-3 w-2/3 bg-slate-400/15 rounded" />
                    </div>
                  ))}
                </div>
              )}

              {!searchLoading && searchError && (
                <div className="jelly-glass rounded-2xl p-4 text-xs opacity-80">{searchError}</div>
              )}

              {!searchLoading && !searchError && searchResults.length === 0 && (
                <div className="jelly-glass rounded-2xl p-5 text-xs opacity-75">
                  Tidak ada artikel ringkasan langsung untuk kata kunci ini. Silakan buka hasil lengkap di Google, DuckDuckGo, Bing, atau YouTube di atas.
                </div>
              )}

              {!searchLoading && searchResults.length > 0 && (
                <div className="divide-y divide-slate-400/15 border-t border-slate-400/15">
                  {searchResults.map((res) => (
                    <article key={res.url} className="py-4 space-y-1.5">
                      <p className="text-[11px] opacity-55">
                        {res.source} <span aria-hidden="true">·</span>{' '}
                        <span className="font-mono">{extractHostname(res.url)}</span>
                      </p>
                      <button
                        type="button"
                        onClick={() => navigateTabTo(activeTab.id, res.url, 'reader')}
                        className="text-left text-base font-bold text-blue-700 dark:text-sky-400 hover:underline leading-snug cursor-pointer"
                      >
                        {res.title}
                      </button>
                      <p className="text-xs opacity-75 leading-relaxed max-w-prose">
                        {res.snippet}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* READER MODE VIEW (clean bypass for X-Frame-Options blocked official websites!) */}
        {!showTabSwitcher && isHttp && activeTab.mode === 'reader' && (
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6 bg-white/85 dark:bg-slate-950/90">
            <div className="max-w-[68ch] mx-auto space-y-5 pb-12">
              {readerLoading && (
                <div className="space-y-4 py-8">
                  <p className="text-xs opacity-60">
                    Menyiapkan tampilan baca bersih untuk {extractHostname(activeTab.url)}...
                  </p>
                  <div className="h-7 w-3/4 bg-slate-400/20 rounded animate-pulse" />
                  <div className="h-4 w-full bg-slate-400/15 rounded animate-pulse" />
                  <div className="h-4 w-11/12 bg-slate-400/15 rounded animate-pulse" />
                  <div className="h-4 w-2/3 bg-slate-400/15 rounded animate-pulse" />
                </div>
              )}

              {!readerLoading && readerError && (
                <div className="py-10 max-w-md mx-auto text-center space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-600 flex items-center justify-center mx-auto">
                    <i className="fa-solid fa-shield-halved text-lg"></i>
                  </div>
                  <div className="space-y-1.5">
                    <h2 className="text-base font-bold">Situs Membatasi Tampilan Langsung</h2>
                    <p className="text-xs opacity-70 leading-relaxed">{readerError}</p>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2 justify-center pt-1">
                    <button
                      type="button"
                      onClick={() => handleOpenExternal(activeTab.url)}
                      className="min-h-[44px] px-5 rounded-xl bg-[#1D4ED8] hover:bg-blue-700 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <i className="fa-solid fa-arrow-up-right-from-square text-xs"></i>
                      <span>Buka di Tab Resmi</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSwitchMode('embed')}
                      className="min-h-[44px] px-5 rounded-xl bg-slate-500/12 hover:bg-slate-500/20 text-xs font-semibold cursor-pointer"
                    >
                      Coba Mode Embed
                    </button>
                  </div>
                </div>
              )}

              {!readerLoading && !readerError && readerArticle && (
                <>
                  {/* Clean reader toolbar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-400/20">
                    <div className="text-xs opacity-60">
                      <span>{readerArticle.siteName}</span>
                      {readerArticle.publishedTime && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span>{readerArticle.publishedTime}</span>
                        </>
                      )}
                      <span aria-hidden="true"> · </span>
                      <span>
                        {readerArticle.via === 'wikipedia-api'
                          ? 'Wikipedia API'
                          : 'Mode Pembaca'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setReaderFontSize((s) => Math.max(13, s - 1))}
                        className="w-8 h-8 rounded-lg bg-slate-500/10 hover:bg-slate-500/20 text-xs font-bold cursor-pointer"
                        title="Perkecil huruf"
                      >
                        A-
                      </button>
                      <button
                        type="button"
                        onClick={() => setReaderFontSize((s) => Math.min(20, s + 1))}
                        className="w-8 h-8 rounded-lg bg-slate-500/10 hover:bg-slate-500/20 text-xs font-bold cursor-pointer"
                        title="Perbesar huruf"
                      >
                        A+
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenExternal(readerArticle.sourceUrl)}
                        className="min-h-[32px] px-3 rounded-lg bg-[#1D4ED8]/10 hover:bg-[#1D4ED8]/20 text-blue-700 dark:text-sky-400 text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Halaman Asli
                      </button>
                    </div>
                  </div>

                  <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight">
                    {readerArticle.title}
                  </h1>

                  {readerArticle.thumbnail && (
                    <img
                      src={readerArticle.thumbnail}
                      alt={readerArticle.title}
                      referrerPolicy="no-referrer"
                      className="max-h-64 w-auto rounded-2xl object-cover border border-slate-400/20"
                    />
                  )}

                  <div
                    className="space-y-4 leading-[1.72]"
                    style={{ fontSize: `${readerFontSize}px` }}
                  >
                    {readerArticle.blocks.map((block, idx) => {
                      if (block.type === 'h1') {
                        return (
                          <h2 key={idx} className="text-[1.3em] font-bold pt-3 leading-snug">
                            {renderInlineSpans(block.spans, (u) => navigateTabTo(activeTab.id, u))}
                          </h2>
                        );
                      }
                      if (block.type === 'h2') {
                        return (
                          <h2 key={idx} className="text-[1.2em] font-bold pt-3 leading-snug">
                            {renderInlineSpans(block.spans, (u) => navigateTabTo(activeTab.id, u))}
                          </h2>
                        );
                      }
                      if (block.type === 'h3') {
                        return (
                          <h3 key={idx} className="text-[1.06em] font-bold pt-2 leading-snug">
                            {renderInlineSpans(block.spans, (u) => navigateTabTo(activeTab.id, u))}
                          </h3>
                        );
                      }
                      if (block.type === 'quote') {
                        return (
                          <blockquote
                            key={idx}
                            className="px-4 py-2.5 rounded-xl bg-slate-500/8 italic opacity-85"
                          >
                            {renderInlineSpans(block.spans, (u) => navigateTabTo(activeTab.id, u))}
                          </blockquote>
                        );
                      }
                      if (block.type === 'bullet') {
                        return (
                          <div key={idx} className="flex gap-2.5 pl-2">
                            <span className="opacity-50 shrink-0">&bull;</span>
                            <p className="flex-1 min-w-0">
                              {renderInlineSpans(block.spans, (u) => navigateTabTo(activeTab.id, u))}
                            </p>
                          </div>
                        );
                      }
                      if (block.type === 'code') {
                        return (
                          <pre
                            key={idx}
                            className="p-3.5 rounded-xl bg-slate-900 text-slate-100 font-mono text-xs overflow-x-auto"
                          >
                            <code>{block.text}</code>
                          </pre>
                        );
                      }
                      if (block.type === 'hr') {
                        return <hr key={idx} className="border-slate-400/20 my-4" />;
                      }
                      return (
                        <p key={idx} className="break-words">
                          {renderInlineSpans(block.spans, (u) => navigateTabTo(activeTab.id, u))}
                        </p>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* OFFICIAL SYSTEM TAB LAUNCHER (for Instagram, TikTok, Tokopedia, Shopee, Google login, etc.) */}
        {!showTabSwitcher && isHttp && activeTab.mode === 'external' && (
          <div className="flex-1 overflow-y-auto px-4 py-10 flex items-center justify-center">
            <div className="max-w-md w-full jelly-glass rounded-3xl p-6 sm:p-7 text-center space-y-5">
              <div
                className="w-16 h-16 rounded-2xl text-white font-extrabold text-xl flex items-center justify-center mx-auto shadow-sm"
                style={{ backgroundColor: pickAccentForHost(extractHostname(activeTab.url)) }}
              >
                {getMonogram(extractHostname(activeTab.url))}
              </div>
              <div className="space-y-1.5">
                <h2 className="text-lg font-bold tracking-tight">{extractHostname(activeTab.url)}</h2>
                <p className="text-xs opacity-70 leading-relaxed">
                  {urlAnalysis?.reason ||
                    'Situs resmi ini memerlukan tab browser sistem agar tampilan, login akun, dan keamanannya berjalan penuh.'}
                </p>
              </div>
              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => handleOpenExternal(activeTab.url)}
                  className="w-full min-h-[48px] px-5 rounded-xl bg-[#1D4ED8] hover:bg-blue-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <i className="fa-solid fa-arrow-up-right-from-square text-xs"></i>
                  <span>Buka di Tab Resmi</span>
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleSwitchMode('reader')}
                    className="min-h-[42px] px-3 rounded-xl bg-slate-500/12 hover:bg-slate-500/20 text-xs font-semibold cursor-pointer"
                  >
                    Coba Mode Baca
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchMode('embed')}
                    className="min-h-[42px] px-3 rounded-xl bg-slate-500/12 hover:bg-slate-500/20 text-xs font-semibold cursor-pointer"
                  >
                    Paksa Embed
                  </button>
                </div>
              </div>
              <p className="text-[11px] opacity-50 leading-relaxed">
                Pada APK Android, halaman dibuka lewat Chrome Custom Tabs sehingga Anda cukup menekan tombol tutup untuk kembali langsung ke chat ini.
              </p>
            </div>
          </div>
        )}

        {/* DIRECT EMBED IFRAME VIEW */}
        {!showTabSwitcher && isHttp && activeTab.mode === 'embed' && urlAnalysis && (
          <div className="flex-1 flex flex-col min-h-0 relative bg-white dark:bg-slate-950">
            {iframeStalled && (
              <div className="shrink-0 px-3 py-2 bg-amber-500/15 border-b border-amber-500/25 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium">
                  Halaman kosong atau terlalu lama dimuat? Situs mungkin menolak iframe.
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSwitchMode('reader')}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold text-[11px] cursor-pointer whitespace-nowrap"
                  >
                    Mode Baca
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenExternal(activeTab.url)}
                    className="px-2.5 py-1 rounded-lg bg-[#1D4ED8] text-white font-semibold text-[11px] cursor-pointer whitespace-nowrap"
                  >
                    Tab Resmi
                  </button>
                </div>
              </div>
            )}

            <iframe
              key={`${activeTab.id}-${urlAnalysis.embedUrl}-${iframeReloadTick}`}
              src={urlAnalysis.embedUrl}
              title={activeTab.title}
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              referrerPolicy="no-referrer"
              onLoad={() => {
                setIframeLoading(false);
                setIframeStalled(false);
              }}
              onError={() => {
                setIframeLoading(false);
                setIframeStalled(true);
              }}
              className="flex-1 w-full h-full border-0 bg-white"
            />
          </div>
        )}
      </main>

      {/* Mobile Thumb-Zone Bottom Navigation Bar (hidden on md+ since controls are in top bar) */}
      <nav
        className="md:hidden shrink-0 h-14 pb-safe jelly-bar border-t border-slate-400/15 grid grid-cols-5 items-center px-1"
        aria-label="Navigasi Browser LYinqbo"
      >
        <button
          type="button"
          onClick={() => {
            if (!handleGoBack()) onClose();
          }}
          className="h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer"
          aria-label="Kembali"
        >
          <i className="fa-solid fa-chevron-left text-sm"></i>
        </button>
        <button
          type="button"
          disabled={!canGoForward}
          onClick={handleGoForward}
          className="h-full flex flex-col items-center justify-center gap-0.5 disabled:opacity-30 cursor-pointer"
          aria-label="Maju"
        >
          <i className="fa-solid fa-chevron-right text-sm"></i>
        </button>
        <button
          type="button"
          onClick={() => navigateTabTo(activeTab.id, LYINQBO_HOME_URL)}
          className="h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer"
          aria-label="Beranda"
        >
          <i className={`fa-solid fa-house text-sm ${isHome ? 'text-blue-600' : ''}`}></i>
        </button>
        <button
          type="button"
          onClick={handleShareCurrent}
          disabled={!isHttp}
          className="h-full flex flex-col items-center justify-center gap-0.5 disabled:opacity-30 cursor-pointer"
          aria-label={hasActiveChat ? 'Kirim tautan ke chat' : 'Salin tautan'}
        >
          <i className={`fa-solid ${hasActiveChat ? 'fa-paper-plane' : 'fa-share-nodes'} text-sm`}></i>
        </button>
        <button
          type="button"
          onClick={() => handleOpenExternal(activeTab.url)}
          disabled={!isHttp}
          className="h-full flex flex-col items-center justify-center gap-0.5 disabled:opacity-30 cursor-pointer"
          aria-label="Buka di Browser Resmi"
        >
          <i className="fa-solid fa-arrow-up-right-from-square text-sm"></i>
        </button>
      </nav>
    </div>
  );
};
