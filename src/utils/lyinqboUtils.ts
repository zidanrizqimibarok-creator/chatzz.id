import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';

export type LyinqboViewMode = 'embed' | 'reader' | 'youtube' | 'external';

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

export type InlineSpan =
  | { type: 'text'; text: string }
  | { type: 'bold'; text: string }
  | { type: 'code'; text: string }
  | { type: 'link'; text: string; url: string };

export type ReaderBlock =
  | { type: 'h1' | 'h2' | 'h3'; spans: InlineSpan[] }
  | { type: 'p' | 'quote' | 'bullet'; spans: InlineSpan[] }
  | { type: 'code'; text: string }
  | { type: 'hr' };

export interface ReaderArticle {
  title: string;
  sourceUrl: string;
  siteName: string;
  publishedTime?: string;
  excerpt?: string;
  thumbnail?: string;
  blocks: ReaderBlock[];
  via: 'wikipedia-api' | 'jina-reader';
}

export type ResolvedOmnibar =
  | { kind: 'empty' }
  | { kind: 'blocked'; reason: string }
  | { kind: 'search'; query: string; url: string }
  | { kind: 'url'; url: string };

export interface UrlAnalysis {
  safeUrl: string;
  hostname: string;
  embedUrl: string;
  isYouTubeSite: boolean;
  isYouTubeEmbed: boolean;
  youtubeVideoId?: string;
  youtubeSearchQuery?: string;
  detectedSearchQuery?: string;
  isSearchEngineHome?: boolean;
  isWikipedia: boolean;
  wikipediaLang?: string;
  wikipediaTitle?: string;
  isLikelyFrameBlocked: boolean;
  isAppHeavyExternal: boolean;
  recommendedMode: LyinqboViewMode;
  reason?: string;
}

export const LYINQBO_BOOKMARKS_KEY = 'lyinqbo_bookmarks_v1';
export const LYINQBO_HISTORY_KEY = 'lyinqbo_history_v1';
export const LYINQBO_HOME_URL = 'lyinqbo://home';
export const LYINQBO_SEARCH_PREFIX = 'lyinqbo://search?q=';
export const MAX_HISTORY_ITEMS = 40;
export const MAX_TABS = 8;

const DANGEROUS_SCHEMES = /^(javascript|data|vbscript|file|blob|chrome|chrome-extension|intent|market):/i;

// Official sites known to send X-Frame-Options: DENY/SAMEORIGIN or CSP frame-ancestors 'none'
const FRAME_BLOCKED_DOMAINS = [
  'google.com',
  'google.co.id',
  'youtube.com',
  'm.youtube.com',
  'youtu.be',
  'github.com',
  'gitlab.com',
  'reddit.com',
  'kompas.com',
  'detik.com',
  'tribunnews.com',
  'cnnindonesia.com',
  'tempo.co',
  'liputan6.com',
  'cnbcindonesia.com',
  'medium.com',
  'stackoverflow.com',
  'bbc.com',
  'bbc.co.uk',
  'nytimes.com',
  'theverge.com',
  'techcrunch.com',
  'wikipedia.org',
  'apple.com',
  'microsoft.com',
  'openai.com',
  'bing.com',
  'yahoo.com',
  'duckduckgo.com',
  'quora.com',
  'amazon.com',
  'npmjs.com',
  'vercel.com',
  'supabase.com',
  'cloudflare.com',
  'mozilla.org',
  'developer.mozilla.org',
];

// Heavy authenticated/media SPAs where Reader Mode cannot preserve login/interactions — prefer Tab Sistem
const APP_HEAVY_EXTERNAL_DOMAINS = [
  'instagram.com',
  'facebook.com',
  'm.facebook.com',
  'fb.com',
  'x.com',
  'twitter.com',
  'tiktok.com',
  'netflix.com',
  'spotify.com',
  'open.spotify.com',
  'tokopedia.com',
  'shopee.co.id',
  'shopee.com',
  'bukalapak.com',
  'blibli.com',
  'lazada.co.id',
  'discord.com',
  'web.whatsapp.com',
  'whatsapp.com',
  'web.telegram.org',
  't.me',
  'linkedin.com',
  'pinterest.com',
  'threads.net',
  'notion.so',
  'figma.com',
  'canva.com',
  'mail.google.com',
  'drive.google.com',
  'docs.google.com',
  'play.google.com',
  'accounts.google.com',
];

export const DEFAULT_BOOKMARKS: LyinqboBookmark[] = [
  {
    id: 'bm-wiki',
    title: 'Wikipedia',
    url: 'https://id.wikipedia.org/wiki/Halaman_Utama',
    accent: '#1E293B',
    monogram: 'W',
    isDefault: true,
  },
  {
    id: 'bm-ddg',
    title: 'DuckDuckGo',
    url: 'https://duckduckgo.com',
    accent: '#DE5833',
    monogram: 'D',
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
    id: 'bm-gh',
    title: 'GitHub',
    url: 'https://github.com',
    accent: '#0F172A',
    monogram: 'GH',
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
    id: 'bm-detik',
    title: 'Detik',
    url: 'https://www.detik.com',
    accent: '#1D4ED8',
    monogram: 'DT',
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
  // IPv4 private / loopback / link-local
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

  // Explicitly block unsafe URI schemes
  if (DANGEROUS_SCHEMES.test(trimmed)) {
    return {
      kind: 'blocked',
      reason: 'Skema tautan ini diblokir demi keamanan perangkat Anda.',
    };
  }

  // Direct http/https URL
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

  // Detect domain-like input (no spaces, contains a dot + valid TLD >= 2 chars, e.g. kompas.com, docs.rs/book)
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

  // Fallback: treat input as a live search query
  return { kind: 'search', query: trimmed, url: makeSearchUrl(trimmed) };
}

export function extractHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return url;
  }
}

export function matchesDomainList(hostname: string, list: string[]): boolean {
  const h = hostname.toLowerCase().replace(/^www\./, '');
  return list.some((d) => h === d || h.endsWith(`.${d}`));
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

export function parseWikipediaUrl(url: string): { lang: string; title: string } | null {
  try {
    const u = new URL(url);
    const m = u.hostname.toLowerCase().match(/^([a-z]{2,3})(?:\.m)?\.wikipedia\.org$/);
    if (!m) return null;
    const wikiMatch = u.pathname.match(/^\/wiki\/(.+)$/);
    if (!wikiMatch) return null;
    return {
      lang: m[1],
      title: decodeURIComponent(wikiMatch[1].replace(/#.*$/, '')),
    };
  } catch {
    return null;
  }
}

export function analyzeTargetUrl(rawUrl: string): UrlAnalysis {
  const safeUrl = isValidHttpUrl(rawUrl) ? rawUrl : '';
  const hostname = safeUrl ? extractHostname(safeUrl) : '';

  // 1. Any YouTube URL (homepage, watch, shorts, live, search) opens directly in LYinqbo YouTube Hub!
  if (hostname && isYouTubeHostname(hostname)) {
    const ytId = extractYouTubeVideoId(safeUrl);
    const ytQuery = extractYouTubeSearchQuery(safeUrl);
    return {
      safeUrl,
      hostname,
      embedUrl: ytId
        ? `https://www.youtube.com/embed/${ytId}?autoplay=1&rel=0&playsinline=1`
        : safeUrl,
      isYouTubeSite: true,
      isYouTubeEmbed: Boolean(ytId),
      youtubeVideoId: ytId || undefined,
      youtubeSearchQuery: ytQuery,
      isWikipedia: false,
      isLikelyFrameBlocked: false,
      isAppHeavyExternal: false,
      recommendedMode: 'youtube',
      reason: ytId
        ? 'Memutar video YouTube langsung di dalam browser LYinqbo.'
        : 'Jelajahi dan putar video YouTube langsung di dalam LYinqbo.',
    };
  }

  // 2. Wikipedia articles use official CORS-open Wikimedia REST API for crisp Reader Mode
  const wiki = safeUrl ? parseWikipediaUrl(safeUrl) : null;
  if (wiki) {
    return {
      safeUrl,
      hostname,
      embedUrl: safeUrl,
      isYouTubeSite: false,
      isYouTubeEmbed: false,
      isWikipedia: true,
      wikipediaLang: wiki.lang,
      wikipediaTitle: wiki.title,
      isLikelyFrameBlocked: false,
      isAppHeavyExternal: false,
      recommendedMode: 'reader',
      reason: 'Artikel Wikipedia dibuka cepat lewat Mode Pembaca resmi.',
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

  const isAppHeavy = Boolean(hostname && matchesDomainList(hostname, APP_HEAVY_EXTERNAL_DOMAINS));
  const isFrameBlocked = Boolean(
    isAppHeavy || (hostname && matchesDomainList(hostname, FRAME_BLOCKED_DOMAINS))
  );

  // 3. On Web, frame-blocked sites default to Reader Mode (never a dead-end external blocker screen)
  if (isFrameBlocked) {
    return {
      safeUrl,
      hostname,
      embedUrl: safeUrl,
      isYouTubeSite: false,
      isYouTubeEmbed: false,
      detectedSearchQuery,
      isSearchEngineHome,
      isWikipedia: false,
      isLikelyFrameBlocked: true,
      isAppHeavyExternal: isAppHeavy,
      recommendedMode: 'reader',
      reason: `${hostname} dibuka lewat Mode Pembaca LYinqbo agar tetap di dalam aplikasi.`,
    };
  }

  // 4. OpenStreetMap & standard embed-friendly sites -> Direct Embed
  return {
    safeUrl,
    hostname,
    embedUrl: safeUrl,
    isYouTubeSite: false,
    isYouTubeEmbed: false,
    detectedSearchQuery,
    isSearchEngineHome,
    isWikipedia: false,
    isLikelyFrameBlocked: false,
    isAppHeavyExternal: false,
    recommendedMode: 'embed',
  };
}

const READER_NOISE_LINES = new Set([
  'skip to content',
  'navigation menu',
  'toggle navigation',
  'menu',
  'login',
  'log in',
  'sign in',
  'sign up',
  'daftar',
  'masuk',
  'search',
  'cari',
  '*',
  '•',
  '|',
  '/',
]);

// Pre-clean noisy real-world markdown (e.g. [![Image 2](blob:...)](https://...) and [](javascript:void(0)))
function cleanMarkdownLine(raw: string): string {
  let line = raw;
  // Unwrap image-inside-link: [![Image 2: Foo](url1)](url2) -> keep only non-generic label if real link
  line = line.replace(
    /\[!\[([^\]]*)\]\([^)]*\)\]\((https?:\/\/[^\s)]+)\)/g,
    (_m, alt: string, href: string) => {
      const cleanAlt = String(alt || '').replace(/^Image\s+\d+\s*:?\s*/i, '').trim();
      if (!cleanAlt || cleanAlt.length < 3 || /^icon\b|^logo\b|^favicon\b/i.test(cleanAlt)) {
        return '';
      }
      return `[${cleanAlt}](${href})`;
    }
  );
  // Remove standalone markdown images (including blob: URLs)
  line = line.replace(/!\[[^\]]*\]\([^)]*\)/g, '');
  // Remove empty markdown links: [](...)
  line = line.replace(/\[\s*\]\([^)]*\)/g, '');
  // Remove javascript:/data:/blob: markdown links while keeping visible text
  line = line.replace(/\[([^\]]+)\]\((?:javascript|data|vbscript|blob):[^)]*\)/gi, '$1');
  // Remove raw leftover blob:http://... tokens
  line = line.replace(/blob:https?:\/\/[^\s)]+/gi, '');
  // Collapse excess whitespace
  return line.replace(/[ \t]{2,}/g, ' ').trim();
}

// Safe inline markdown tokenizer (bold, inline code, links) — zero HTML injection
export function parseInlineSpans(line: string): InlineSpan[] {
  const cleanedLine = cleanMarkdownLine(line);
  if (!cleanedLine) return [];
  const spans: InlineSpan[] = [];
  const regex = /(\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|`([^`]+)`|\*\*([^*]+)\*\*|(https?:\/\/[^\s<>)\]]+))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(cleanedLine)) !== null) {
    if (match.index > lastIndex) {
      spans.push({ type: 'text', text: cleanedLine.slice(lastIndex, match.index) });
    }
    if (match[2] && match[3] && isValidHttpUrl(match[3]) && !isPrivateOrLocalHost(extractHostname(match[3]))) {
      const label = match[2].replace(/^Image\s+\d+\s*:?\s*/i, '').trim();
      if (label) {
        spans.push({ type: 'link', text: label, url: match[3] });
      }
    } else if (match[4]) {
      spans.push({ type: 'code', text: match[4] });
    } else if (match[5]) {
      spans.push({ type: 'bold', text: match[5] });
    } else if (match[6] && isValidHttpUrl(match[6]) && !isPrivateOrLocalHost(extractHostname(match[6]))) {
      const cleaned = match[6].replace(/[.,;:!?]+$/, '');
      const trailing = match[6].slice(cleaned.length);
      spans.push({ type: 'link', text: cleaned, url: cleaned });
      if (trailing) spans.push({ type: 'text', text: trailing });
    } else if (match[2]) {
      spans.push({ type: 'text', text: match[2] });
    }
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < cleanedLine.length) {
    spans.push({ type: 'text', text: cleanedLine.slice(lastIndex) });
  }
  return spans;
}

export function parseReaderMarkdown(
  rawMarkdown: string,
  fallbackUrl: string
): Omit<ReaderArticle, 'via'> {
  const lines = rawMarkdown.replace(/\r\n/g, '\n').split('\n');
  let title = '';
  let sourceUrl = fallbackUrl;
  let publishedTime: string | undefined;
  let bodyStart = 0;

  // Strip Jina Reader header metadata lines cleanly
  for (let i = 0; i < Math.min(lines.length, 15); i++) {
    const l = lines[i].trim();
    if (l.startsWith('Title:')) {
      title = l.slice('Title:'.length).trim();
      bodyStart = i + 1;
    } else if (l.startsWith('URL Source:')) {
      const src = l.slice('URL Source:'.length).trim();
      if (isValidHttpUrl(src)) sourceUrl = src;
      bodyStart = i + 1;
    } else if (l.startsWith('Published Time:')) {
      publishedTime = l.slice('Published Time:'.length).trim();
      bodyStart = i + 1;
    } else if (l === 'Markdown Content:') {
      bodyStart = i + 1;
      break;
    }
  }

  const blocks: ReaderBlock[] = [];
  let inCode = false;
  let codeLines: string[] = [];

  for (let i = bodyStart; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (trimmed.startsWith('```')) {
      if (inCode) {
        blocks.push({ type: 'code', text: codeLines.join('\n') });
        codeLines = [];
        inCode = false;
      } else {
        inCode = true;
      }
      continue;
    }
    if (inCode) {
      codeLines.push(raw);
      continue;
    }

    if (!trimmed) continue;
    if (/^=+$/.test(trimmed) || /^--+$/.test(trimmed)) continue;

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      if (blocks.length > 0 && blocks[blocks.length - 1].type !== 'hr') {
        blocks.push({ type: 'hr' });
      }
      continue;
    }

    const pushIfMeaningful = (type: 'h1' | 'h2' | 'h3' | 'p' | 'quote' | 'bullet', content: string) => {
      const spans = parseInlineSpans(content);
      if (spans.length === 0) return;
      const plain = spans.map((s) => s.text).join('').trim();
      if (!plain || READER_NOISE_LINES.has(plain.toLowerCase())) return;
      if (/^[()[\]{}.,;:!?\-_*•|/\\]+$/.test(plain)) return;
      if (type === 'h1' && !title) title = plain;
      blocks.push({ type, spans });
    };

    if (trimmed.startsWith('### ')) {
      pushIfMeaningful('h3', trimmed.slice(4).trim());
    } else if (trimmed.startsWith('## ')) {
      pushIfMeaningful('h2', trimmed.slice(3).trim());
    } else if (trimmed.startsWith('# ')) {
      pushIfMeaningful('h1', trimmed.slice(2).trim());
    } else if (trimmed.startsWith('> ')) {
      pushIfMeaningful('quote', trimmed.slice(2).trim());
    } else if (/^[-*+]\s+/.test(trimmed)) {
      pushIfMeaningful('bullet', trimmed.replace(/^[-*+]\s+/, ''));
    } else {
      pushIfMeaningful('p', trimmed);
    }

    if (blocks.length >= 220) break;
  }

  if (inCode && codeLines.length > 0) {
    blocks.push({ type: 'code', text: codeLines.join('\n') });
  }

  return {
    title: title || extractHostname(sourceUrl),
    sourceUrl,
    siteName: extractHostname(sourceUrl),
    publishedTime,
    blocks,
  };
}

export async function fetchReaderArticle(
  url: string,
  signal?: AbortSignal
): Promise<ReaderArticle> {
  if (!isValidHttpUrl(url)) {
    throw new Error('Alamat situs tidak valid.');
  }
  const hostname = extractHostname(url);
  if (isPrivateOrLocalHost(hostname)) {
    throw new Error('Mode Pembaca tidak dapat mengakses alamat lokal atau jaringan internal.');
  }

  // Path A: Native Wikimedia CORS REST API for Wikipedia articles (super fast & reliable!)
  const wiki = parseWikipediaUrl(url);
  if (wiki) {
    const summaryUrl = `https://${wiki.lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(wiki.title)}`;
    const extractUrl = `https://${wiki.lang}.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&exsectionformat=wiki&format=json&origin=*&titles=${encodeURIComponent(wiki.title)}`;

    const [summaryRes, extractRes] = await Promise.allSettled([
      fetch(summaryUrl, { signal }),
      fetch(extractUrl, { signal }),
    ]);

    let title = wiki.title.replace(/_/g, ' ');
    let thumbnail: string | undefined;
    let excerpt: string | undefined;
    const blocks: ReaderBlock[] = [];

    if (summaryRes.status === 'fulfilled' && summaryRes.value.ok) {
      const sData = await summaryRes.value.json();
      if (sData?.title) title = sData.title;
      if (sData?.thumbnail?.source && isValidHttpUrl(sData.thumbnail.source)) {
        thumbnail = sData.thumbnail.source;
      }
      if (sData?.extract) excerpt = String(sData.extract);
    }

    if (extractRes.status === 'fulfilled' && extractRes.value.ok) {
      const eData = await extractRes.value.json();
      const pages = eData?.query?.pages;
      const firstPage = pages ? (Object.values(pages)[0] as any) : null;
      const fullText = String(firstPage?.extract || '');
      if (fullText.trim()) {
        for (const rawLine of fullText.split('\n')) {
          const line = rawLine.trim();
          if (!line) continue;
          const h3 = line.match(/^===\s*(.+?)\s*===$/);
          const h2 = line.match(/^==\s*(.+?)\s*==$/);
          if (h3) {
            blocks.push({ type: 'h3', spans: [{ type: 'text', text: h3[1] }] });
          } else if (h2) {
            blocks.push({ type: 'h2', spans: [{ type: 'text', text: h2[1] }] });
          } else {
            blocks.push({ type: 'p', spans: parseInlineSpans(line) });
          }
          if (blocks.length >= 180) break;
        }
      }
    }

    if (blocks.length === 0 && excerpt) {
      blocks.push({ type: 'p', spans: [{ type: 'text', text: excerpt }] });
    }

    if (blocks.length > 0) {
      return {
        title,
        sourceUrl: url,
        siteName: `${wiki.lang.toUpperCase()} Wikipedia`,
        excerpt,
        thumbnail,
        blocks,
        via: 'wikipedia-api',
      };
    }
  }

  // Path B: Public CORS-enabled Jina Reader API for news/docs/official websites that block iframes
  const readerEndpoint = `https://r.jina.ai/${url}`;
  const res = await fetch(readerEndpoint, {
    method: 'GET',
    headers: { Accept: 'text/plain' },
    signal,
  });

  if (!res.ok) {
    throw new Error(`Halaman menolak pembacaan otomatis (kode ${res.status}). Silakan buka di Tab Sistem.`);
  }

  const text = await res.text();
  if (!text || text.trim().length < 40) {
    throw new Error('Konten halaman terlalu singkat atau dilindungi login. Gunakan Tab Sistem.');
  }

  const parsed = parseReaderMarkdown(text, url);
  if (parsed.blocks.length === 0) {
    throw new Error('Halaman tidak memiliki teks terbaca. Gunakan Tab Sistem untuk tampilan penuh.');
  }

  return {
    ...parsed,
    via: 'jina-reader',
  };
}

function unwrapDuckDuckGoRedirect(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    if (u.hostname.endsWith('duckduckgo.com') && u.searchParams.has('uddg')) {
      const inner = u.searchParams.get('uddg') || '';
      if (isValidHttpUrl(inner)) {
        // Normalize uppercase DuckDuckGo /WATCH/ path back to canonical watch?v=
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
    // Jina DDG format: ## [Title](https://duckduckgo.com/l/?uddg=...)
    const headingMatch = line.match(/^##\s+\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/);
    if (!headingMatch) continue;

    const rawTitle = headingMatch[1].replace(/\*\*/g, '').trim();
    const targetUrl = unwrapDuckDuckGoRedirect(headingMatch[2]);
    if (!isValidHttpUrl(targetUrl)) continue;
    const host = extractHostname(targetUrl);
    if (host.includes('duckduckgo.com') || isPrivateOrLocalHost(host)) continue;
    if (seen.has(targetUrl)) continue;

    // Collect snippet text from subsequent lines until next heading
    let snippet = '';
    for (let j = i + 1; j < Math.min(i + 5, lines.length); j++) {
      const nextLine = lines[j].trim();
      if (!nextLine) continue;
      if (nextLine.startsWith('## ')) break;
      const cleaned = cleanMarkdownLine(nextLine).replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\*\*/g, '').trim();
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

  const ddgHtmlJinaUrl = `https://r.jina.ai/https://html.duckduckgo.com/html/?q=${encodeURIComponent(clean)}`;
  const wikiIdUrl = `https://id.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    clean
  )}&srlimit=4&utf8=1&format=json&origin=*`;
  const wikiEnUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    clean
  )}&srlimit=3&utf8=1&format=json&origin=*`;
  const ddgInstantUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(
    clean
  )}&format=json&no_html=1&skip_disambig=1`;

  const [ddgWebRes, ddgInstantRes, wikiIdRes, wikiEnRes] = await Promise.allSettled([
    fetch(ddgHtmlJinaUrl, { headers: { Accept: 'text/plain' }, signal }),
    fetch(ddgInstantUrl, { signal }),
    fetch(wikiIdUrl, { signal }),
    fetch(wikiEnUrl, { signal }),
  ]);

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

  if (ddgWebRes.status === 'fulfilled' && ddgWebRes.value.ok) {
    try {
      const md = await ddgWebRes.value.text();
      const webHits = parseDuckDuckGoMarkdownResults(md);
      for (const hit of webHits) {
        pushUnique(hit);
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
    const cleanTitle = item.title
      .replace(/\s*-\s*YouTube\s*$/i, '')
      .trim();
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

  // Enrich generic or partial titles via CORS-open noembed.com in parallel (fast)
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

// Opens official websites in native Android Chrome Custom Tabs (Capacitor Browser)
// or via a safe temporary anchor on Web (never using window.open)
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
  } catch {
    // Fall through to anchor click
  }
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
