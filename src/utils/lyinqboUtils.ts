import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';

export type LyinqboViewMode = 'web' | 'youtube';

export interface YouTubeVideoItem {
  id: string;
  title: string;
  url: string;
  channel: string;
  thumbnail: string;
  snippet?: string;
}

export interface LyinqboBookmark {
  id: string;
  title: string;
  url: string;
  accent: string;
  monogram: string;
  isDefault?: boolean;
}

export interface LyinqboHistoryItem {
  id: string;
  title: string;
  url: string;
  visitedAt: number;
  mode?: LyinqboViewMode;
}

export interface LyinqboSearchResult {
  title: string;
  snippet: string;
  url: string;
  source: string;
  thumbnail?: string;
}

export type ResolvedOmnibar =
  | { kind: 'empty' }
  | { kind: 'blocked'; reason: string }
  | { kind: 'search'; query: string; url: string }
  | { kind: 'url'; url: string };

export interface UrlAnalysis {
  safeUrl: string;
  hostname: string;
  isYouTubeSite: boolean;
  youtubeVideoId?: string;
  youtubeSearchQuery?: string;
  detectedSearchQuery?: string;
  isSearchEngineHome?: boolean;
  recommendedMode: LyinqboViewMode;
}

export const LYINQBO_BOOKMARKS_KEY = 'lyinqbo_bookmarks_v1';
export const LYINQBO_HISTORY_KEY = 'lyinqbo_history_v1';
export const LYINQBO_HOME_URL = 'lyinqbo://home';
export const LYINQBO_SEARCH_PREFIX = 'lyinqbo://search?q=';
export const MAX_HISTORY_ITEMS = 40;
export const MAX_TABS = 8;

const DANGEROUS_SCHEMES = /^(javascript|data|vbscript|file|blob|chrome|chrome-extension|intent|market):/i;

export const DEFAULT_BOOKMARKS: LyinqboBookmark[] = [
  {
    id: 'bm-google',
    title: 'Google',
    url: 'https://www.google.com',
    accent: '#2563EB',
    monogram: 'G',
    isDefault: true,
  },
  {
    id: 'bm-yt',
    title: 'YouTube',
    url: 'https://www.youtube.com',
    accent: '#DC2626',
    monogram: 'YT',
    isDefault: true,
  },
  {
    id: 'bm-detik',
    title: 'Detik',
    url: 'https://www.detik.com',
    accent: '#1D4ED8',
    monogram: 'DT',
    isDefault: true,
  },
  {
    id: 'bm-kompas',
    title: 'Kompas',
    url: 'https://www.kompas.com',
    accent: '#0284C7',
    monogram: 'K',
    isDefault: true,
  },
  {
    id: 'bm-wiki',
    title: 'Wikipedia',
    url: 'https://id.wikipedia.org/wiki/Halaman_Utama',
    accent: '#1E293B',
    monogram: 'W',
    isDefault: true,
  },
  {
    id: 'bm-gh',
    title: 'GitHub',
    url: 'https://github.com',
    accent: '#0F172A',
    monogram: 'GH',
    isDefault: true,
  },
  {
    id: 'bm-osm',
    title: 'Peta Dunia',
    url: 'https://www.openstreetmap.org/export/embed.html?bbox=95.0,-11.0,141.0,6.5&layer=mapnik',
    accent: '#059669',
    monogram: 'M',
    isDefault: true,
  },
  {
    id: 'bm-mdn',
    title: 'MDN Docs',
    url: 'https://developer.mozilla.org/en-US/',
    accent: '#4F46E5',
    monogram: 'MD',
    isDefault: true,
  },
];

const ACCENT_PALETTE = ['#1D4ED8', '#0284C7', '#059669', '#D97706', '#DC2626', '#4F46E5', '#0F172A', '#BE123C'];

export function pickAccentForHost(hostname: string): string {
  let hash = 0;
  for (let i = 0; i < hostname.length; i++) {
    hash = (hash * 31 + hostname.charCodeAt(i)) >>> 0;
  }
  return ACCENT_PALETTE[hash % ACCENT_PALETTE.length];
}

export function getMonogram(titleOrHost: string): string {
  const clean = titleOrHost
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .trim();
  if (!clean) return 'L';
  const letter = clean.charAt(0).toUpperCase();
  return /[A-Z0-9]/.test(letter) ? letter : 'W';
}

export function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isPrivateOrLocalHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (h === 'localhost' || h === '0.0.0.0' || h === '::1' || h.endsWith('.local') || h.endsWith('.localhost')) {
    return true;
  }
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
  }
  return false;
}

export function makeSearchUrl(query: string): string {
  return `${LYINQBO_SEARCH_PREFIX}${encodeURIComponent(query.trim())}`;
}

export function parseSearchQueryFromUrl(url: string): string | null {
  if (!url.startsWith(LYINQBO_SEARCH_PREFIX)) return null;
  try {
    return decodeURIComponent(url.slice(LYINQBO_SEARCH_PREFIX.length));
  } catch {
    return url.slice(LYINQBO_SEARCH_PREFIX.length);
  }
}

export function resolveOmnibarInput(rawInput: string): ResolvedOmnibar {
  const trimmed = rawInput.trim();
  if (!trimmed) return { kind: 'empty' };

  if (trimmed === LYINQBO_HOME_URL) {
    return { kind: 'empty' };
  }
  if (trimmed.startsWith(LYINQBO_SEARCH_PREFIX)) {
    const q = parseSearchQueryFromUrl(trimmed) || '';
    return q.trim() ? { kind: 'search', query: q.trim(), url: makeSearchUrl(q) } : { kind: 'empty' };
  }

  if (DANGEROUS_SCHEMES.test(trimmed)) {
    return {
      kind: 'blocked',
      reason: 'Skema tautan ini diblokir demi keamanan perangkat Anda.',
    };
  }

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const u = new URL(trimmed);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') {
        return { kind: 'blocked', reason: 'Hanya alamat http:// dan https:// yang didukung.' };
      }
      return { kind: 'url', url: u.toString() };
    } catch {
      return { kind: 'search', query: trimmed, url: makeSearchUrl(trimmed) };
    }
  }

  const looksLikeDomain =
    !/\s/.test(trimmed) &&
    /^[a-z0-9-]+(\.[a-z0-9-]+)+([/:?#].*)?$/i.test(trimmed) &&
    /\.[a-z]{2,}(?:[/:?#]|$)/i.test(trimmed);

  if (looksLikeDomain) {
    const candidate = `https://${trimmed}`;
    try {
      const u = new URL(candidate);
      if (u.hostname.includes('.') && u.protocol === 'https:') {
        return { kind: 'url', url: u.toString() };
      }
    } catch {}
  }

  return { kind: 'search', query: trimmed, url: makeSearchUrl(trimmed) };
}

export function extractHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return url;
  }
}

export function isYouTubeHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^www\./, '');
  return (
    h === 'youtube.com' ||
    h === 'm.youtube.com' ||
    h === 'music.youtube.com' ||
    h === 'youtu.be' ||
    h === 'youtube-nocookie.com'
  );
}

export function extractYouTubeVideoId(url: string): string | null {
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'youtu.be') {
      const id = u.pathname.replace(/^\//, '').split('/')[0];
      return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtube-nocookie.com'
    ) {
      const v = u.searchParams.get('v');
      if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;
      const m = u.pathname.match(/^\/(?:embed|shorts|live|watch|v)\/([A-Za-z0-9_-]{11})/i);
      if (m) return m[1];
    }
  } catch {}
  return null;
}

export function extractYouTubeSearchQuery(url: string): string | undefined {
  try {
    const u = new URL(url);
    if (!isYouTubeHostname(u.hostname)) return undefined;
    const q = u.searchParams.get('search_query') || u.searchParams.get('q');
    return q?.trim() || undefined;
  } catch {}
  return undefined;
}

export function extractSearchEngineQuery(url: string): string | undefined {
  try {
    const u = new URL(url);
    const h = u.hostname.toLowerCase().replace(/^www\./, '');
    if (
      (h === 'google.com' || h === 'google.co.id' || h === 'bing.com') &&
      u.pathname.startsWith('/search')
    ) {
      return u.searchParams.get('q')?.trim() || undefined;
    }
    if (h === 'duckduckgo.com' || h === 'html.duckduckgo.com') {
      return u.searchParams.get('q')?.trim() || undefined;
    }
  } catch {}
  return undefined;
}

export function analyzeTargetUrl(rawUrl: string): UrlAnalysis {
  const safeUrl = isValidHttpUrl(rawUrl) ? rawUrl : '';
  const hostname = safeUrl ? extractHostname(safeUrl) : '';

  if (hostname && isYouTubeHostname(hostname)) {
    const ytId = extractYouTubeVideoId(safeUrl);
    const ytQuery = extractYouTubeSearchQuery(safeUrl);
    return {
      safeUrl,
      hostname,
      isYouTubeSite: true,
      youtubeVideoId: ytId || undefined,
      youtubeSearchQuery: ytQuery,
      recommendedMode: 'youtube',
    };
  }

  const detectedSearchQuery = safeUrl ? extractSearchEngineQuery(safeUrl) : undefined;
  let isSearchEngineHome = false;
  try {
    const parsedU = safeUrl ? new URL(safeUrl) : null;
    const h = hostname.toLowerCase();
    const isEngine = h === 'duckduckgo.com' || h === 'google.com' || h === 'google.co.id' || h === 'bing.com';
    if (isEngine && !detectedSearchQuery && (!parsedU?.pathname || parsedU.pathname === '/')) {
      isSearchEngineHome = true;
    }
  } catch {}

  return {
    safeUrl,
    hostname,
    isYouTubeSite: false,
    detectedSearchQuery,
    isSearchEngineHome,
    recommendedMode: 'web',
  };
}

// On Web, load external websites through our first-party Express /api/browse proxy
// so sites with X-Frame-Options / CSP load cleanly like a real Chrome tab.
export function buildWebProxyUrl(targetUrl: string): string {
  try {
    const u = new URL(targetUrl);
    if (u.hostname.endsWith('openstreetmap.org') && u.pathname.includes('/export/embed.html')) {
      return targetUrl;
    }
  } catch {}
  return `/api/browse?url=${encodeURIComponent(targetUrl)}`;
}

function unwrapDuckDuckGoRedirect(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    if (u.hostname.endsWith('duckduckgo.com') && u.searchParams.has('uddg')) {
      const inner = u.searchParams.get('uddg') || '';
      if (isValidHttpUrl(inner)) {
        return inner.replace(
          /^(https?:\/\/(?:www\.|m\.)?youtube\.com)\/watch\/([A-Za-z0-9_-]{11})/i,
          '$1/watch?v=$2'
        );
      }
    }
  } catch {}
  return rawUrl;
}

export function parseDuckDuckGoMarkdownResults(markdown: string): LyinqboSearchResult[] {
  const results: LyinqboSearchResult[] = [];
  const seen = new Set<string>();
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const headingMatch = line.match(/^##\s+\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/);
    if (!headingMatch) continue;

    const rawTitle = headingMatch[1].replace(/\*\*/g, '').trim();
    const targetUrl = unwrapDuckDuckGoRedirect(headingMatch[2]);
    if (!isValidHttpUrl(targetUrl)) continue;
    const host = extractHostname(targetUrl);
    if (host.includes('duckduckgo.com') || isPrivateOrLocalHost(host)) continue;
    if (seen.has(targetUrl)) continue;

    let snippet = '';
    for (let j = i + 1; j < Math.min(i + 5, lines.length); j++) {
      const nextLine = lines[j].trim();
      if (!nextLine) continue;
      if (nextLine.startsWith('## ')) break;
      const cleaned = nextLine
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/\*\*/g, '')
        .trim();
      if (
        cleaned &&
        !cleaned.startsWith(host) &&
        !/^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(cleaned) &&
        cleaned.length > 12
      ) {
        snippet = cleaned;
        break;
      }
    }

    seen.add(targetUrl);
    results.push({
      title: rawTitle || host,
      snippet: snippet || targetUrl,
      url: targetUrl,
      source: host,
    });
    if (results.length >= 12) break;
  }

  return results;
}

export async function searchLyinqbo(
  query: string,
  signal?: AbortSignal
): Promise<LyinqboSearchResult[]> {
  const clean = query.trim();
  if (!clean) return [];

  const results: LyinqboSearchResult[] = [];
  const seenUrls = new Set<string>();

  const pushUnique = (item: LyinqboSearchResult) => {
    if (!item.url || !isValidHttpUrl(item.url) || seenUrls.has(item.url)) return;
    seenUrls.add(item.url);
    results.push(item);
  };

  // Primary Web search via our first-party Express endpoint when running on Web
  const serverSearchPromise = !Capacitor.isNativePlatform()
    ? fetch(`/api/search?q=${encodeURIComponent(clean)}`, { signal })
    : Promise.reject(new Error('native'));

  const wikiIdUrl = `https://id.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    clean
  )}&srlimit=4&utf8=1&format=json&origin=*`;
  const wikiEnUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    clean
  )}&srlimit=3&utf8=1&format=json&origin=*`;
  const ddgInstantUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(
    clean
  )}&format=json&no_html=1&skip_disambig=1`;

  const [serverRes, ddgInstantRes, wikiIdRes, wikiEnRes] = await Promise.allSettled([
    serverSearchPromise,
    fetch(ddgInstantUrl, { signal }),
    fetch(wikiIdUrl, { signal }),
    fetch(wikiEnUrl, { signal }),
  ]);

  if (serverRes.status === 'fulfilled' && serverRes.value.ok) {
    try {
      const data = await serverRes.value.json();
      if (Array.isArray(data?.results)) {
        for (const r of data.results) {
          pushUnique({
            title: String(r.title || ''),
            snippet: String(r.snippet || ''),
            url: String(r.url || ''),
            source: String(r.source || ''),
          });
        }
      }
    } catch {}
  }

  // Fallback to Jina DDG markdown if native or server search returned nothing
  if (results.length === 0) {
    try {
      const ddgHtmlJinaUrl = `https://r.jina.ai/https://html.duckduckgo.com/html/?q=${encodeURIComponent(clean)}`;
      const fallbackRes = await fetch(ddgHtmlJinaUrl, { headers: { Accept: 'text/plain' }, signal });
      if (fallbackRes.ok) {
        const md = await fallbackRes.text();
        for (const hit of parseDuckDuckGoMarkdownResults(md)) {
          pushUnique(hit);
        }
      }
    } catch {}
  }

  if (ddgInstantRes.status === 'fulfilled' && ddgInstantRes.value.ok) {
    try {
      const ddg = await ddgInstantRes.value.json();
      if (ddg?.AbstractText && ddg?.AbstractURL) {
        pushUnique({
          title: ddg.Heading || clean,
          snippet: String(ddg.AbstractText),
          url: String(ddg.AbstractURL),
          source: ddg.AbstractSource || extractHostname(String(ddg.AbstractURL)),
        });
      }
    } catch {}
  }

  const stripHtmlTags = (str: string) =>
    str
      .replace(/<[^>]+>/g, '')
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, '&')
      .replace(/&#039;/g, "'");

  if (wikiIdRes.status === 'fulfilled' && wikiIdRes.value.ok) {
    try {
      const data = await wikiIdRes.value.json();
      const hits = Array.isArray(data?.query?.search) ? data.query.search : [];
      for (const h of hits) {
        if (!h?.title) continue;
        pushUnique({
          title: String(h.title),
          snippet: stripHtmlTags(String(h.snippet || '')),
          url: `https://id.wikipedia.org/wiki/${encodeURIComponent(String(h.title).replace(/ /g, '_'))}`,
          source: 'Wikipedia ID',
        });
      }
    } catch {}
  }

  if (wikiEnRes.status === 'fulfilled' && wikiEnRes.value.ok && results.length < 14) {
    try {
      const data = await wikiEnRes.value.json();
      const hits = Array.isArray(data?.query?.search) ? data.query.search : [];
      for (const h of hits) {
        if (!h?.title) continue;
        pushUnique({
          title: String(h.title),
          snippet: stripHtmlTags(String(h.snippet || '')),
          url: `https://en.wikipedia.org/wiki/${encodeURIComponent(String(h.title).replace(/ /g, '_'))}`,
          source: 'Wikipedia EN',
        });
      }
    } catch {}
  }

  return results.slice(0, 15);
}

export async function searchYouTubeVideos(
  query: string,
  signal?: AbortSignal
): Promise<YouTubeVideoItem[]> {
  const clean = query.trim() || 'musik indonesia populer';

  if (!Capacitor.isNativePlatform()) {
    try {
      const serverRes = await fetch(`/api/yt-search?q=${encodeURIComponent(clean)}`, { signal });
      if (serverRes.ok) {
        const data = await serverRes.json();
        if (Array.isArray(data?.videos) && data.videos.length > 0) {
          return data.videos;
        }
      }
    } catch {}
  }

  const ddgUrl = `https://r.jina.ai/https://html.duckduckgo.com/html/?q=${encodeURIComponent(
    `${clean} site:youtube.com`
  )}`;

  const res = await fetch(ddgUrl, {
    headers: { Accept: 'text/plain' },
    signal,
  });
  if (!res.ok) {
    throw new Error('Gagal mencari video YouTube.');
  }
  const md = await res.text();
  const parsed = parseDuckDuckGoMarkdownResults(md);

  const videos: YouTubeVideoItem[] = [];
  const seenIds = new Set<string>();

  for (const item of parsed) {
    const vid = extractYouTubeVideoId(item.url);
    if (!vid || seenIds.has(vid)) continue;
    seenIds.add(vid);
    const cleanTitle = item.title.replace(/\s*-\s*YouTube\s*$/i, '').trim();
    videos.push({
      id: vid,
      title: cleanTitle && cleanTitle.toLowerCase() !== 'youtube' ? cleanTitle : `Video YouTube (${vid})`,
      url: `https://www.youtube.com/watch?v=${vid}`,
      channel: 'YouTube',
      thumbnail: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
      snippet: item.snippet && !item.snippet.includes("You're offline") ? item.snippet : undefined,
    });
    if (videos.length >= 10) break;
  }

  await Promise.allSettled(
    videos.slice(0, 8).map(async (v) => {
      try {
        const metaRes = await fetch(
          `https://noembed.com/embed?url=${encodeURIComponent(v.url)}`,
          { signal }
        );
        if (!metaRes.ok) return;
        const meta = await metaRes.json();
        if (meta?.title && !String(meta.title).startsWith('http')) {
          v.title = String(meta.title);
        }
        if (meta?.author_name) {
          v.channel = String(meta.author_name);
        }
      } catch {}
    })
  );

  return videos;
}

export function loadBookmarks(): LyinqboBookmark[] {
  try {
    const raw = localStorage.getItem(LYINQBO_BOOKMARKS_KEY);
    if (!raw) return DEFAULT_BOOKMARKS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_BOOKMARKS;
    const valid = parsed.filter(
      (b: any) =>
        b &&
        typeof b.id === 'string' &&
        typeof b.title === 'string' &&
        typeof b.url === 'string' &&
        isValidHttpUrl(b.url)
    );
    return valid.length > 0 ? valid : DEFAULT_BOOKMARKS;
  } catch {
    return DEFAULT_BOOKMARKS;
  }
}

export function saveBookmarks(list: LyinqboBookmark[]): void {
  try {
    localStorage.setItem(LYINQBO_BOOKMARKS_KEY, JSON.stringify(list));
  } catch {}
}

export function loadHistory(): LyinqboHistoryItem[] {
  try {
    const raw = localStorage.getItem(LYINQBO_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (h: any) =>
          h &&
          typeof h.id === 'string' &&
          typeof h.url === 'string' &&
          (isValidHttpUrl(h.url) || h.url.startsWith(LYINQBO_SEARCH_PREFIX))
      )
      .slice(0, MAX_HISTORY_ITEMS);
  } catch {
    return [];
  }
}

export function saveHistory(list: LyinqboHistoryItem[]): void {
  try {
    localStorage.setItem(LYINQBO_HISTORY_KEY, JSON.stringify(list.slice(0, MAX_HISTORY_ITEMS)));
  } catch {}
}

export function pushHistoryItem(
  current: LyinqboHistoryItem[],
  item: Omit<LyinqboHistoryItem, 'id' | 'visitedAt'>
): LyinqboHistoryItem[] {
  const withoutDup = current.filter((h) => h.url !== item.url);
  const next: LyinqboHistoryItem[] = [
    {
      id: `h-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: item.title || extractHostname(item.url),
      url: item.url,
      mode: item.mode,
      visitedAt: Date.now(),
    },
    ...withoutDup,
  ].slice(0, MAX_HISTORY_ITEMS);
  saveHistory(next);
  return next;
}

export async function openInSystemBrowser(url: string): Promise<boolean> {
  if (!isValidHttpUrl(url)) return false;
  try {
    if (Capacitor.isNativePlatform()) {
      await Browser.open({
        url,
        presentationStyle: 'popover',
        toolbarColor: '#0F172A',
      });
      return true;
    }
  } catch {}
  try {
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return true;
  } catch {
    return false;
  }
}

export function formatRelativeTimeId(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Baru saja';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} jam lalu`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay} hari lalu`;
  return new Date(ts).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
}
