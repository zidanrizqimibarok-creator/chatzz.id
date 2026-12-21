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
  YouTubeVideoItem,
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
  searchYouTubeVideos,
} from '../utils/lyinqboUtils';
import { LyinqboWebView, isNativeLyinqboSupported } from '../lib/lyinqboNative';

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

  // YouTube Hub state (Web in-app player & video search)
  const [ytQueryInput, setYtQueryInput] = useState('');
  const [ytActiveQuery, setYtActiveQuery] = useState('video populer indonesia');
  const [ytVideos, setYtVideos] = useState<YouTubeVideoItem[]>([]);
  const [ytLoading, setYtLoading] = useState(false);
  const [ytError, setYtError] = useState<string | null>(null);
  const [ytActiveVideo, setYtActiveVideo] = useState<{
    id: string;
    title: string;
    channel: string;
    url: string;
  } | null>(null);
  const [ytReloadTick, setYtReloadTick] = useState(0);

  const omnibarRef = useRef<HTMLInputElement>(null);
  const lastHandledOpenNonceRef = useRef<number>(0);
  const shareToChatRef = useRef(onShareUrlToChat);
  const hasActiveChatRef = useRef(hasActiveChat);
  const onCloseRef = useRef(onClose);
  const onShowToastRef = useRef(onShowToast);
  shareToChatRef.current = onShareUrlToChat;
  hasActiveChatRef.current = hasActiveChat;
  onCloseRef.current = onClose;
  onShowToastRef.current = onShowToast;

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

  // Native Android Chromium WebView event bridge (never leaves Lyinqi Chat!)
  useEffect(() => {
    if (!isNativeLyinqboSupported()) return;
    let navHandle: { remove: () => Promise<void> } | null = null;
    let shareHandle: { remove: () => Promise<void> } | null = null;

    LyinqboWebView.addListener('navigated', (ev) => {
      if (ev?.url && isValidHttpUrl(ev.url)) {
        recordHistory(ev.url, ev.title || extractHostname(ev.url), 'embed');
      }
    })
      .then((h) => {
        navHandle = h;
      })
      .catch(() => {});

    LyinqboWebView.addListener('shareUrl', (ev) => {
      if (!ev?.url || !isValidHttpUrl(ev.url)) return;
      if (hasActiveChatRef.current && shareToChatRef.current) {
        shareToChatRef.current(ev.url, ev.title);
        onCloseRef.current();
      } else {
        navigator.clipboard?.writeText(ev.url).then(() => {
          onShowToastRef.current?.('Tautan Disalin', extractHostname(ev.url));
        });
      }
    })
      .then((h) => {
        shareHandle = h;
      })
      .catch(() => {});

    return () => {
      navHandle?.remove().catch(() => {});
      shareHandle?.remove().catch(() => {});
    };
  }, [recordHistory]);

  const navigateTabTo = useCallback(
    (tabId: string, rawInput: string, overrideMode?: LyinqboViewMode) => {
      setBlockedNotice(null);
      const resolved = resolveOmnibarInput(rawInput);
      if (resolved.kind === 'empty') {
        updateTab(tabId, (t) => {
          const baseHist = t.history.slice(0, t.historyIndex + 1);
          const nextHist =
            baseHist[baseHist.length - 1] === LYINQBO_HOME_URL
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
          const nextHist =
            baseHist[baseHist.length - 1] === resolved.url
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
      const hostTitle = extractHostname(resolved.url);

      // Android APK: open ANY website directly inside LYinqbo's native Chromium WebView!
      if (!overrideMode && isNativeLyinqboSupported()) {
        recordHistory(resolved.url, hostTitle, 'embed');
        setIsOmnibarFocused(false);
        setShowTabSwitcher(false);
        omnibarRef.current?.blur();
        LyinqboWebView.open({ url: resolved.url, title: hostTitle }).catch(() => {
          // Graceful fallback to web view modes if native plugin is unavailable
          updateTab(tabId, (t) => {
            const baseHist = t.history.slice(0, t.historyIndex + 1);
            const nextHist =
              baseHist[baseHist.length - 1] === resolved.url
                ? baseHist
                : [...baseHist, resolved.url];
            return {
              ...t,
              url: resolved.url,
              title: hostTitle,
              mode: analysis.recommendedMode,
              history: nextHist,
              historyIndex: nextHist.length - 1,
            };
          });
        });
        return;
      }

      // Web: turn Google/DuckDuckGo/Bing search URLs or homepages cleanly into LYinqbo's interactive Web Search
      if (!overrideMode && (analysis.detectedSearchQuery || analysis.isSearchEngineHome)) {
        const q = analysis.detectedSearchQuery || 'berita populer indonesia';
        const searchUrl = makeSearchUrl(q);
        const searchTitle = `Cari: ${q}`;
        updateTab(tabId, (t) => {
          const baseHist = t.history.slice(0, t.historyIndex + 1);
          const nextHist =
            baseHist[baseHist.length - 1] === searchUrl ? baseHist : [...baseHist, searchUrl];
          return {
            ...t,
            url: searchUrl,
            title: searchTitle,
            mode: 'embed',
            history: nextHist,
            historyIndex: nextHist.length - 1,
          };
        });
        recordHistory(searchUrl, searchTitle);
        setIsOmnibarFocused(false);
        setShowTabSwitcher(false);
        omnibarRef.current?.blur();
        return;
      }

      const chosenMode = overrideMode || analysis.recommendedMode;

      updateTab(tabId, (t) => {
        const baseHist = t.history.slice(0, t.historyIndex + 1);
        const nextHist =
          baseHist[baseHist.length - 1] === resolved.url
            ? baseHist
            : [...baseHist, resolved.url];
        return {
          ...t,
          url: resolved.url,
          title: analysis.isYouTubeSite ? 'YouTube' : hostTitle,
          mode: chosenMode,
          history: nextHist,
          historyIndex: nextHist.length - 1,
        };
      });
      recordHistory(resolved.url, analysis.isYouTubeSite ? 'YouTube' : hostTitle, chosenMode);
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

  // Execute YouTube Hub video loader when active tab is in 'youtube' mode
  useEffect(() => {
    if (!isOpen || !isHttp || activeTab.mode !== 'youtube') {
      setYtLoading(false);
      setYtError(null);
      return;
    }

    if (urlAnalysis?.youtubeVideoId) {
      setYtActiveVideo({
        id: urlAnalysis.youtubeVideoId,
        title: activeTab.title && activeTab.title !== 'YouTube' ? activeTab.title : 'Video YouTube',
        channel: 'YouTube',
        url: `https://www.youtube.com/watch?v=${urlAnalysis.youtubeVideoId}`,
      });
    } else if (!activeTab.url.includes('watch')) {
      setYtActiveVideo(null);
    }

    const q = urlAnalysis?.youtubeSearchQuery || ytActiveQuery || 'video populer indonesia';
    if (urlAnalysis?.youtubeSearchQuery) {
      setYtQueryInput(urlAnalysis.youtubeSearchQuery);
    }

    const ctrl = new AbortController();
    const timeout = setTimeout(() => ctrl.abort(), 11000);
    setYtLoading(true);
    setYtError(null);

    searchYouTubeVideos(q, ctrl.signal)
      .then((list) => {
        if (!ctrl.signal.aborted) {
          setYtVideos(list);
          setYtLoading(false);
        }
      })
      .catch((err) => {
        if (!ctrl.signal.aborted) {
          setYtError(
            err?.name === 'AbortError'
              ? 'Waktu pencarian video habis. Coba kata kunci lain.'
              : 'Tidak dapat memuat daftar video saat ini.'
          );
          setYtLoading(false);
        }
      })
      .finally(() => clearTimeout(timeout));

    return () => {
      clearTimeout(timeout);
      ctrl.abort();
    };
  }, [
    isOpen,
    isHttp,
    activeTab.url,
    activeTab.mode,
    activeTab.title,
    urlAnalysis?.youtubeVideoId,
    urlAnalysis?.youtubeSearchQuery,
    ytActiveQuery,
    ytReloadTick,
  ]);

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
              ? 'Waktu muat halaman habis. Coba muat ulang atau beralih ke mode Embed.'
              : err?.message || 'Halaman ini menggunakan proteksi JavaScript penuh. Coba Mode Embed atau Tab Luar.'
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
    } else if (activeTab.mode === 'youtube') {
      setYtReloadTick((n) => n + 1);
    } else if (activeTab.mode === 'embed') {
      setIframeReloadTick((n) => n + 1);
    } else if (isSearch) {
      navigateTabTo(activeTab.id, activeTab.url);
    }
  };

  const handleSwitchMode = (mode: LyinqboViewMode) => {
    if (!isHttp) return;
    if (mode === 'external') {
      void handleOpenExternal(activeTab.url);
      return;
    }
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

  const isAnyLoading = iframeLoading || readerLoading || searchLoading || ytLoading;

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

      {/* Smart Mode Switcher Bar when viewing an HTTP(S) page on Web */}
      {isHttp && !showTabSwitcher && (
        <div className="shrink-0 px-3 py-1.5 border-b border-slate-400/15 bg-white/50 dark:bg-slate-900/50 backdrop-blur-md flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-1 p-0.5 bg-slate-500/10 rounded-lg shrink-0">
            {urlAnalysis?.isYouTubeSite && (
              <button
                type="button"
                onClick={() => handleSwitchMode('youtube')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition whitespace-nowrap cursor-pointer ${
                  activeTab.mode === 'youtube'
                    ? 'bg-white dark:bg-slate-800 text-red-600 dark:text-red-400 shadow-sm'
                    : 'opacity-70 hover:opacity-100'
                }`}
              >
                YouTube
              </button>
            )}
            <button
              type="button"
              onClick={() => handleSwitchMode('embed')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition whitespace-nowrap cursor-pointer ${
                activeTab.mode === 'embed'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'opacity-70 hover:opacity-100'
              }`}
            >
              Web Penuh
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
          </div>

          <div className="flex items-center gap-2.5 text-[11px] opacity-70 shrink-0">
            <span className="hidden sm:inline truncate max-w-[200px] font-mono">
              {extractHostname(activeTab.url)}
            </span>
            <button
              type="button"
              onClick={() => handleOpenExternal(activeTab.url)}
              className="hover:opacity-100 text-blue-600 dark:text-sky-400 font-semibold whitespace-nowrap cursor-pointer flex items-center gap-1"
              title="Buka di browser luar perangkat"
            >
              <span>Tab Luar</span>
              <i className="fa-solid fa-arrow-up-right-from-square text-[10px]"></i>
            </button>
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

              {/* Browser Capabilities Summary (Self-contained browsing) */}
              <section className="jelly-glass rounded-2xl p-5 grid grid-cols-1 md:grid-cols-3 gap-5 divide-y md:divide-y-0 md:divide-x divide-slate-400/15">
                <div className="space-y-1">
                  <p className="text-xs font-bold">01. Browser Penuh Dalam Aplikasi</p>
                  <p className="text-xs opacity-65 leading-relaxed">
                    Buka YouTube, Google, media sosial, berita, dan belanja langsung di dalam LYinqbo tanpa keluar dari Lyinqi Chat.
                  </p>
                </div>
                <div className="pt-4 md:pt-0 md:pl-5 space-y-1">
                  <p className="text-xs font-bold">02. Pemutar YouTube &amp; Pencarian</p>
                  <p className="text-xs opacity-65 leading-relaxed">
                    Cari video dan situs web secara langsung dengan pemutar video terintegrasi serta Mode Baca yang bersih.
                  </p>
                </div>
                <div className="pt-4 md:pt-0 md:pl-5 space-y-1">
                  <p className="text-xs font-bold">03. Bagikan Cepat ke Obrolan</p>
                  <p className="text-xs opacity-65 leading-relaxed">
                    Kirim tautan artikel atau video yang sedang dibuka langsung ke obrolan pribadi maupun grup dengan satu ketukan.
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
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold tracking-tight">Hasil untuk “{searchQuery}”</h2>
                  <p className="text-xs opacity-60 mt-1">
                    Pilih hasil web di bawah untuk dibuka langsung di LYinqbo, atau cari video di YouTube.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    navigateTabTo(
                      activeTab.id,
                      `https://www.youtube.com/results?search_query=${encodeURIComponent(searchQuery)}`
                    )
                  }
                  className="min-h-[38px] px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold flex items-center gap-2 transition cursor-pointer whitespace-nowrap"
                >
                  <i className="fa-brands fa-youtube text-sm"></i>
                  <span>Cari di YouTube</span>
                </button>
              </div>

              {/* In-App Web Search Results */}
              {searchLoading && (
                <div className="space-y-4 py-4">
                  {[1, 2, 3, 4].map((i) => (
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
                  Tidak ada hasil langsung untuk kata kunci ini. Coba kata kunci lain atau tekan “Cari di YouTube” di atas.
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
                        onClick={() => navigateTabTo(activeTab.id, res.url)}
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

              {isNativeLyinqboSupported() && (
                <div className="pt-2 border-t border-slate-400/15 flex flex-wrap items-center gap-3 text-xs opacity-75">
                  <span>Buka penuh di browser WebView:</span>
                  <button
                    type="button"
                    onClick={() =>
                      navigateTabTo(
                        activeTab.id,
                        `https://www.google.com/search?q=${encodeURIComponent(searchQuery)}`
                      )
                    }
                    className="font-semibold text-blue-600 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    Google
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      navigateTabTo(
                        activeTab.id,
                        `https://duckduckgo.com/?q=${encodeURIComponent(searchQuery)}`
                      )
                    }
                    className="font-semibold text-blue-600 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    DuckDuckGo
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* IN-APP YOUTUBE PLAYER & VIDEO BROWSER (Web Mode) */}
        {!showTabSwitcher && isHttp && activeTab.mode === 'youtube' && (
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 bg-white/90 dark:bg-slate-950/95">
            <div className="max-w-5xl mx-auto space-y-5 pb-10">
              {/* YouTube Search & Topic Navigation */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const q = ytQueryInput.trim();
                    if (!q) return;
                    setYtActiveQuery(q);
                    updateTab(activeTab.id, (t) => ({
                      ...t,
                      url: `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
                      title: `YouTube: ${q}`,
                    }));
                  }}
                  className="flex-1 flex items-center gap-2"
                >
                  <div className="flex-1 h-11 rounded-xl bg-slate-500/10 border border-slate-400/20 focus-within:border-red-500 flex items-center px-3 gap-2">
                    <i className="fa-brands fa-youtube text-red-600 text-base shrink-0"></i>
                    <input
                      type="text"
                      value={ytQueryInput}
                      onChange={(e) => setYtQueryInput(e.target.value)}
                      placeholder="Cari video, musik, podcast, tutorial di YouTube..."
                      className="w-full bg-transparent outline-none text-sm min-w-0 select-text"
                    />
                  </div>
                  <button
                    type="submit"
                    className="h-11 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Cari Video
                  </button>
                </form>
              </div>

              {/* Clean Topic Switcher (flat underline buttons) */}
              <div className="flex items-center gap-4 border-b border-slate-400/15 overflow-x-auto no-scrollbar text-xs">
                {[
                  { label: 'Populer', query: 'video populer indonesia' },
                  { label: 'Musik', query: 'lagu musik hits indonesia' },
                  { label: 'Berita', query: 'berita terbaru hari ini indonesia' },
                  { label: 'Gaming', query: 'gaming indonesia terbaru' },
                  { label: 'Teknologi', query: 'review gadget teknologi indonesia' },
                ].map((topic) => {
                  const active = ytActiveQuery === topic.query && !ytActiveVideo;
                  return (
                    <button
                      key={topic.label}
                      type="button"
                      onClick={() => {
                        setYtActiveQuery(topic.query);
                        setYtQueryInput(topic.label);
                        setYtActiveVideo(null);
                      }}
                      className={`pb-2.5 border-b-2 font-semibold transition whitespace-nowrap cursor-pointer ${
                        active
                          ? 'border-red-600 text-red-600 dark:text-red-400'
                          : 'border-transparent opacity-65 hover:opacity-100'
                      }`}
                    >
                      {topic.label}
                    </button>
                  );
                })}
              </div>

              {/* Embedded Video Player when a video is selected */}
              {ytActiveVideo && (
                <div className="space-y-3 pb-4 border-b border-slate-400/15">
                  <div className="w-full aspect-video rounded-2xl overflow-hidden bg-black shadow-md">
                    <iframe
                      key={`yt-player-${ytActiveVideo.id}-${ytReloadTick}`}
                      src={`https://www.youtube.com/embed/${ytActiveVideo.id}?autoplay=1&rel=0&playsinline=1`}
                      title={ytActiveVideo.title}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                      allowFullScreen
                      referrerPolicy="strict-origin-when-cross-origin"
                      className="w-full h-full border-0"
                    />
                  </div>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0 flex-1">
                      <h2 className="text-base sm:text-lg font-bold leading-snug">
                        {ytActiveVideo.title}
                      </h2>
                      <p className="text-xs opacity-65">{ytActiveVideo.channel}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          if (hasActiveChat && onShareUrlToChat) {
                            onShareUrlToChat(ytActiveVideo.url, ytActiveVideo.title);
                            onClose();
                          } else {
                            navigator.clipboard?.writeText(ytActiveVideo.url).then(() => {
                              onShowToast?.('Tautan Video Disalin', ytActiveVideo.title);
                            });
                          }
                        }}
                        className="min-h-[38px] px-3.5 rounded-xl bg-[#1D4ED8] hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <i className={`fa-solid ${hasActiveChat ? 'fa-paper-plane' : 'fa-link'} text-[11px]`}></i>
                        <span>{hasActiveChat ? 'Kirim ke Chat' : 'Salin Video'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setYtActiveVideo(null)}
                        className="min-h-[38px] px-3 rounded-xl bg-slate-500/12 hover:bg-slate-500/20 text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Tutup Pemutar
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Video Grid Results */}
              {ytLoading && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {[1, 2, 3, 4, 5, 6].map((i) => (
                    <div key={i} className="space-y-2 animate-pulse">
                      <div className="aspect-video rounded-xl bg-slate-400/20" />
                      <div className="h-4 w-4/5 bg-slate-400/20 rounded" />
                      <div className="h-3 w-1/2 bg-slate-400/15 rounded" />
                    </div>
                  ))}
                </div>
              )}

              {!ytLoading && ytError && (
                <div className="jelly-glass rounded-2xl p-4 text-xs opacity-80">{ytError}</div>
              )}

              {!ytLoading && !ytError && ytVideos.length === 0 && (
                <div className="jelly-glass rounded-2xl p-5 text-xs opacity-75">
                  Video tidak ditemukan untuk kata kunci tersebut. Coba cari kata kunci yang lebih umum.
                </div>
              )}

              {!ytLoading && ytVideos.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {ytVideos.map((v) => {
                    const isPlaying = ytActiveVideo?.id === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          setYtActiveVideo({
                            id: v.id,
                            title: v.title,
                            channel: v.channel,
                            url: v.url,
                          });
                          updateTab(activeTab.id, (t) => ({
                            ...t,
                            url: v.url,
                            title: v.title,
                          }));
                          recordHistory(v.url, v.title, 'youtube');
                        }}
                        className={`group text-left rounded-2xl overflow-hidden border transition cursor-pointer flex flex-col ${
                          isPlaying
                            ? 'border-red-500 bg-red-500/5'
                            : 'border-slate-400/15 hover:border-slate-400/35 bg-white/60 dark:bg-slate-900/60'
                        }`}
                      >
                        <div className="relative aspect-video w-full bg-slate-900 overflow-hidden">
                          <img
                            src={v.thumbnail}
                            alt={v.title}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                          />
                          <div className="absolute inset-0 bg-black/15 group-hover:bg-black/5 flex items-center justify-center transition">
                            <span className="w-11 h-11 rounded-full bg-red-600/95 text-white flex items-center justify-center shadow-lg">
                              <i className={`fa-solid ${isPlaying ? 'fa-volume-high' : 'fa-play'} text-sm ml-0.5`}></i>
                            </span>
                          </div>
                        </div>
                        <div className="p-3 space-y-1 flex-1">
                          <p className="text-xs font-bold leading-snug line-clamp-2">{v.title}</p>
                          <p className="text-[11px] opacity-60 truncate">{v.channel}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* READER MODE VIEW (clean bypass for X-Frame-Options blocked official websites on Web!) */}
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
                    <i className="fa-solid fa-globe text-lg"></i>
                  </div>
                  <div className="space-y-1.5">
                    <h2 className="text-base font-bold">Halaman Butuh Interaksi Penuh</h2>
                    <p className="text-xs opacity-70 leading-relaxed">{readerError}</p>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2 justify-center pt-1">
                    <button
                      type="button"
                      onClick={() => handleSwitchMode('embed')}
                      className="min-h-[44px] px-5 rounded-xl bg-[#1D4ED8] hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      Coba Mode Web Penuh
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateTabTo(activeTab.id, extractHostname(activeTab.url))}
                      className="min-h-[44px] px-5 rounded-xl bg-slate-500/12 hover:bg-slate-500/20 text-xs font-semibold cursor-pointer"
                    >
                      Cari di LYinqbo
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

        {/* DIRECT EMBED IFRAME VIEW */}
        {!showTabSwitcher && isHttp && activeTab.mode === 'embed' && urlAnalysis && (
          <div className="flex-1 flex flex-col min-h-0 relative bg-white dark:bg-slate-950">
            {iframeStalled && (
              <div className="shrink-0 px-3 py-2 bg-amber-500/15 border-b border-amber-500/25 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium">
                  Halaman kosong atau lambat dimuat? Beralih ke Mode Baca agar tetap terbuka di sini.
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
                    Tab Luar
                  </button>
                </div>
              </div>
            )}

            <iframe
              key={`${activeTab.id}-${urlAnalysis.embedUrl}-${iframeReloadTick}`}
              src={urlAnalysis.embedUrl}
              title={activeTab.title}
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads allow-presentation"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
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
