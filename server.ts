import express from 'express';
import type { Request, Response } from 'express';
import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MAX_REDIRECT_HOPS = 5;
const FETCH_TIMEOUT_MS = 12000;
const MAX_RESPONSE_BYTES = 6 * 1024 * 1024; // 6 MB cap

const CHROME_MOBILE_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  '0.0.0.0',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
]);

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((n) => Number(n));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b, c] = parts;
  if (a === 0) return true; // 0.0.0.0/8 "this host"
  if (a === 10) return true; // 10.0.0.0/8 RFC1918
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 RFC1918
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24 IETF protocol assignments
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 TEST-NET-1
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 RFC1918
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmarking
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 TEST-NET-3
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

function isBlockedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '').split('%')[0];
  if (!ip) return true;

  if (net.isIPv4(ip)) {
    return isBlockedIpv4(ip);
  }

  if (net.isIPv6(ip)) {
    if (ip === '::' || ip === '::1') return true;
    // IPv4-mapped IPv6 ::ffff:a.b.c.d
    const v4Mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (v4Mapped) return isBlockedIpv4(v4Mapped[1]);
    // Hex-encoded IPv4-mapped ::ffff:7f00:1
    const v4HexMapped = ip.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (v4HexMapped) {
      const hi = parseInt(v4HexMapped[1], 16);
      const lo = parseInt(v4HexMapped[2], 16);
      const v4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
      return isBlockedIpv4(v4);
    }
    // Unique local (fc00::/7), link-local (fe80::/10), multicast (ff00::/8)
    const firstWordHex = ip.split(':')[0] || '0';
    const firstWord = parseInt(firstWordHex, 16);
    if (!Number.isNaN(firstWord)) {
      if ((firstWord & 0xfe00) === 0xfc00) return true; // fc00::/7
      if ((firstWord & 0xffc0) === 0xfe80) return true; // fe80::/10
      if ((firstWord & 0xff00) === 0xff00) return true; // ff00::/8
    }
    if (ip.startsWith('2001:db8:')) return true;
    return false;
  }

  return true;
}

async function validateAndResolvePublicUrl(rawUrl: string): Promise<URL> {
  if (!rawUrl || rawUrl.length > 4096) {
    throw new Error('URL tidak valid atau terlalu panjang.');
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Format URL tidak valid.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Hanya alamat http:// dan https:// yang diizinkan.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('URL dengan kredensial tersemat ditolak demi keamanan.');
  }

  const host = parsed.hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith('.local') ||
    host.endsWith('.localhost') ||
    host.endsWith('.internal') ||
    host.endsWith('.localdomain')
  ) {
    throw new Error('Akses ke alamat lokal atau jaringan internal diblokir.');
  }

  if (net.isIP(host)) {
    if (isBlockedIp(host)) {
      throw new Error('Alamat IP internal tidak diizinkan.');
    }
    return parsed;
  }

  if (!host.includes('.')) {
    throw new Error('Nama domain tidak lengkap.');
  }

  const records = await dns.lookup(host, { all: true });
  if (!records || records.length === 0) {
    throw new Error('Domain tidak ditemukan.');
  }
  for (const rec of records) {
    if (isBlockedIp(rec.address)) {
      throw new Error('Domain mengarah ke jaringan internal yang diblokir.');
    }
  }

  return parsed;
}

async function readLimitedBuffer(response: globalThis.Response, maxBytes: number): Promise<Buffer> {
  const contentLenHeader = response.headers.get('content-length');
  if (contentLenHeader) {
    const declared = Number(contentLenHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new Error('Ukuran halaman melebihi batas aman (6 MB).');
    }
  }

  if (!response.body) {
    const ab = await response.arrayBuffer();
    if (ab.byteLength > maxBytes) {
      throw new Error('Ukuran halaman melebihi batas aman (6 MB).');
    }
    return Buffer.from(ab);
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => {});
          throw new Error('Ukuran halaman melebihi batas aman (6 MB).');
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }

  return Buffer.concat(chunks, total);
}

async function fetchSafePublicUrl(
  startUrl: string,
  extraHeaders: Record<string, string> = {}
): Promise<{ finalUrl: string; status: number; contentType: string; buffer: Buffer }> {
  let currentUrl = (await validateAndResolvePublicUrl(startUrl)).toString();

  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
    const upstream = await fetch(currentUrl, {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        'User-Agent': CHROME_MOBILE_UA,
        Accept:
          'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
        'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
        'Cache-Control': 'no-cache',
        ...extraHeaders,
      },
    });

    if (upstream.status >= 300 && upstream.status < 400) {
      const loc = upstream.headers.get('location');
      await upstream.body?.cancel().catch(() => {});
      if (!loc) {
        throw new Error('Redirect tanpa tujuan.');
      }
      const nextResolved = new URL(loc, currentUrl).toString();
      currentUrl = (await validateAndResolvePublicUrl(nextResolved)).toString();
      continue;
    }

    const contentType = (upstream.headers.get('content-type') || 'application/octet-stream').toLowerCase();
    const buffer = await readLimitedBuffer(upstream, MAX_RESPONSE_BYTES);
    return {
      finalUrl: currentUrl,
      status: upstream.status,
      contentType,
      buffer,
    };
  }

  throw new Error('Terlalu banyak pengalihan halaman.');
}

function escapeHtmlAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeHtmlText(str: string): string {
  return escapeHtmlAttr(str);
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

function stripTags(str: string): string {
  return decodeHtmlEntities(str.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
}

function buildInjectedBridgeScript(finalUrl: string): string {
  const safeInitialJson = JSON.stringify(finalUrl).replace(/<\/script/gi, '<\\/script');
  return `<script data-lyinqbo-bridge="1">
(function() {
  var INITIAL_URL = ${safeInitialJson};
  var PROXY_BASE = (window.location.href.split('/api/browse')[0] || '') + '/api/browse';

  function notifyParent(payload) {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage(payload, '*');
      }
    } catch (e) {}
  }

  // Safe in-memory Storage shim inside opaque-origin iframe so modern sites don't throw SecurityError
  function installStorageShim(name) {
    try {
      var test = window[name];
      test.getItem('__ly_test');
    } catch (err) {
      var mem = Object.create(null);
      var shim = {
        getItem: function(k) { return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },
        setItem: function(k, v) { mem[String(k)] = String(v); },
        removeItem: function(k) { delete mem[String(k)]; },
        clear: function() { mem = Object.create(null); },
        key: function(i) { return Object.keys(mem)[i] || null; },
        get length() { return Object.keys(mem).length; }
      };
      try {
        Object.defineProperty(window, name, { configurable: true, value: shim });
      } catch (e2) {}
    }
  }
  installStorageShim('localStorage');
  installStorageShim('sessionStorage');

  // Guard History API against opaque-origin / cross-origin URL SecurityError
  try {
    var origPush = history.pushState;
    var origReplace = history.replaceState;
    history.pushState = function(state, title, url) {
      try {
        origPush.call(history, state, title, url);
      } catch (e) {}
      if (url) {
        try {
          var nextAbs = new URL(String(url), INITIAL_URL).toString();
          notifyParent({ type: 'LYINQBO_PAGE_INFO', url: nextAbs, title: document.title || '' });
        } catch (e2) {}
      }
    };
    history.replaceState = function(state, title, url) {
      try {
        origReplace.call(history, state, title, url);
      } catch (e) {}
      if (url) {
        try {
          var nextAbs = new URL(String(url), INITIAL_URL).toString();
          notifyParent({ type: 'LYINQBO_PAGE_INFO', url: nextAbs, title: document.title || '' });
        } catch (e2) {}
      }
    };
  } catch (e) {}

  function toProxiedUrl(absUrl) {
    return PROXY_BASE + '?url=' + encodeURIComponent(absUrl);
  }

  function isValidExternalHttp(u) {
    return /^https?:\\/\\//i.test(u);
  }

  // Override window.open so links opening new windows stay smoothly inside LYinqbo
  try {
    window.open = function(url) {
      if (url && typeof url === 'string') {
        try {
          var resolved = new URL(url, document.baseURI || INITIAL_URL).toString();
          if (isValidExternalHttp(resolved)) {
            window.location.assign(toProxiedUrl(resolved));
          }
        } catch (e) {}
      }
      return null;
    };
  } catch (e) {}

  // Keep link clicks routed through /api/browse
  document.addEventListener('click', function(ev) {
    var el = ev.target;
    if (!el || typeof el.closest !== 'function') return;
    var anchor = el.closest('a[href]');
    if (!anchor) return;
    var rawHref = anchor.getAttribute('href');
    if (!rawHref) return;
    var trimmed = rawHref.trim();
    if (!trimmed || trimmed.charAt(0) === '#' || /^(javascript|mailto|tel|sms):/i.test(trimmed)) {
      return;
    }
    try {
      var resolved = new URL(trimmed, document.baseURI || INITIAL_URL).toString();
      if (!isValidExternalHttp(resolved)) return;
      ev.preventDefault();
      notifyParent({ type: 'LYINQBO_NAVIGATING', url: resolved });
      window.location.assign(toProxiedUrl(resolved));
    } catch (e) {}
  }, true);

  // Route GET form submissions cleanly inside /api/browse
  document.addEventListener('submit', function(ev) {
    var form = ev.target;
    if (!form || form.tagName !== 'FORM') return;
    var method = (form.getAttribute('method') || 'get').toLowerCase();
    if (method !== 'get') return;
    try {
      var action = form.getAttribute('action') || INITIAL_URL;
      var target = new URL(action, document.baseURI || INITIAL_URL);
      var fd = new FormData(form);
      fd.forEach(function(val, key) {
        if (typeof val === 'string') {
          target.searchParams.set(key, val);
        }
      });
      if (!isValidExternalHttp(target.toString())) return;
      ev.preventDefault();
      notifyParent({ type: 'LYINQBO_NAVIGATING', url: target.toString() });
      window.location.assign(toProxiedUrl(target.toString()));
    } catch (e) {}
  }, true);

  function syncInfo() {
    notifyParent({
      type: 'LYINQBO_PAGE_INFO',
      url: INITIAL_URL,
      title: document.title || ''
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', syncInfo);
  } else {
    syncInfo();
  }
  window.addEventListener('load', syncInfo);
})();
</script>`;
}

function rewriteProxiedHtml(rawHtml: string, finalUrl: string): string {
  // Remove restrictive CSP / X-Frame-Options meta tags and conflicting upstream <base> tags
  let html = rawHtml
    .replace(/<meta[^>]+http-equiv\s*=\s*["']?(?:Content-Security-Policy|X-Frame-Options)["']?[^>]*>/gi, '')
    .replace(/<base\b[^>]*>/gi, '');

  const headInject = `\n<base href="${escapeHtmlAttr(finalUrl)}" target="_self">\n${buildInjectedBridgeScript(
    finalUrl
  )}\n`;

  if (/<head\b[^>]*>/i.test(html)) {
    html = html.replace(/<head\b[^>]*>/i, (match) => `${match}${headInject}`);
  } else if (/<html\b[^>]*>/i.test(html)) {
    html = html.replace(/<html\b[^>]*>/i, (match) => `${match}<head>${headInject}</head>`);
  } else {
    html = `<!doctype html><html><head>${headInject}</head><body>${html}</body></html>`;
  }

  return html;
}

function renderChromeErrorPage(targetUrl: string, title: string, detail: string): string {
  const safeUrl = escapeHtmlAttr(targetUrl);
  const safeUrlJson = JSON.stringify(targetUrl).replace(/<\/script/gi, '<\\/script');
  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtmlText(title)}</title>
<style>
  body { margin:0; font-family: system-ui, -apple-system, sans-serif; background:#f8fafc; color:#0f172a; display:flex; align-items:center; justify-content:center; min-height:100vh; padding:24px; }
  .card { max-width:440px; width:100%; background:#fff; border:1px solid #e2e8f0; border-radius:16px; padding:24px; box-shadow:0 4px 20px rgba(15,23,42,.05); }
  h1 { margin:0 0 8px; font-size:18px; }
  p { margin:0 0 18px; font-size:13px; line-height:1.55; color:#475569; }
  .row { display:flex; gap:10px; flex-wrap:wrap; }
  button, a { display:inline-flex; align-items:center; justify-content:center; padding:10px 16px; border-radius:10px; font-size:13px; font-weight:600; text-decoration:none; cursor:pointer; border:0; }
  .primary { background:#1d4ed8; color:#fff; }
  .secondary { background:#e2e8f0; color:#0f172a; }
</style>
</head>
<body>
  <div class="card">
    <h1>${escapeHtmlText(title)}</h1>
    <p>${escapeHtmlText(detail)}</p>
    <div class="row">
      <button class="primary" onclick="window.location.reload()">Muat Ulang</button>
      <a class="secondary" href="${safeUrl}" target="_blank" rel="noopener noreferrer" onclick="try{window.parent.postMessage({type:'LYINQBO_OPEN_EXTERNAL',url:${safeUrlJson}},'*')}catch(e){}">Buka di Browser Luar</a>
    </div>
  </div>
</body>
</html>`;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // Web proxy endpoint so LYinqbo loads full websites in browser-like iframe on Web
  app.get('/api/browse', async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl) {
      res.status(400).send(renderChromeErrorPage('about:blank', 'Alamat Kosong', 'Masukkan URL situs untuk dibuka.'));
      return;
    }

    try {
      const result = await fetchSafePublicUrl(rawUrl);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');

      if (result.contentType.includes('text/html') || result.contentType.includes('application/xhtml+xml')) {
        const htmlText = result.buffer.toString('utf8');
        // Detect strict bot-wall blocks (Cloudflare Turnstile / AWS WAF JS challenge)
        const isChallengePage =
          ((result.status === 202 || result.status === 403 || result.status === 429 || result.status === 503) &&
            (/Just a moment\.\.\./i.test(htmlText) ||
              /cf-browser-verification/i.test(htmlText) ||
              /AwsWafIntegration/i.test(htmlText) ||
              htmlText.length < 400)) ||
          /window\.awsWafCookieDomainList|AwsWafIntegration\.getToken/i.test(htmlText);

        if (isChallengePage) {
          res
            .status(200)
            .type('text/html; charset=utf-8')
            .send(
              renderChromeErrorPage(
                result.finalUrl,
                'Situs Meminta Verifikasi Browser',
                `Situs ${new URL(result.finalUrl).hostname} mengaktifkan verifikasi keamanan otomatis di pratinjau web. Ketuk Buka di Browser Luar di bawah atau gunakan APK Android LYinqbo.`
              )
            );
          return;
        }

        const rewritten = rewriteProxiedHtml(htmlText, result.finalUrl);
        res.status(200).type('text/html; charset=utf-8').send(rewritten);
        return;
      }

      // Safe passthrough for non-HTML assets; neutralize SVG scripts by serving as text/plain
      const safeContentType = result.contentType.includes('svg')
        ? 'text/plain; charset=utf-8'
        : result.contentType;
      res.status(result.status >= 400 ? 502 : 200).setHeader('Content-Type', safeContentType).send(result.buffer);
    } catch (err: any) {
      const message = typeof err?.message === 'string' ? err.message : 'Gagal memuat situs.';
      const isPolicyBlock = /diblokir|internal|tidak diizinkan|kredensial|skema|http/i.test(message);
      res
        .status(isPolicyBlock ? 403 : 200)
        .type('text/html; charset=utf-8')
        .send(renderChromeErrorPage(rawUrl, 'Halaman Tidak Dapat Dimuat', message));
    }
  });

  // Server-side Web Search (Google News RSS localized ID + DuckDuckGo HTML fallback)
  app.get('/api/search', async (req: Request, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 200) : '';
    if (!q) {
      res.json({ results: [] });
      return;
    }

    const results: Array<{ title: string; url: string; snippet: string; source: string }> = [];
    const seen = new Set<string>();

    const addHit = (rawTitle: string, rawLink: string, rawSnippet: string, rawSource?: string) => {
      try {
        const finalU = new URL(rawLink);
        if (finalU.protocol !== 'http:' && finalU.protocol !== 'https:') return;
        const h = finalU.hostname.toLowerCase();
        if (
          h.includes('duckduckgo.com') ||
          BLOCKED_HOSTNAMES.has(h) ||
          h.endsWith('.local') ||
          h.endsWith('.localhost') ||
          (net.isIP(h) && isBlockedIp(h))
        ) {
          return;
        }
        const cleanUrl = finalU.toString();
        if (seen.has(cleanUrl)) return;
        seen.add(cleanUrl);
        results.push({
          title: stripTags(rawTitle) || finalU.hostname,
          url: cleanUrl,
          snippet: stripTags(rawSnippet) || cleanUrl,
          source: (rawSource && stripTags(rawSource)) || finalU.hostname.replace(/^www\./, ''),
        });
      } catch {}
    };

    try {
      const gNewsUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=id&gl=ID&ceid=ID:id`;
      const gNewsRes = await fetch(gNewsUrl, {
        signal: AbortSignal.timeout(7000),
        headers: {
          'User-Agent': CHROME_MOBILE_UA,
          'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8',
        },
      });
      if (gNewsRes.ok) {
        const xml = await gNewsRes.text();
        const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
        let im: RegExpExecArray | null;
        while ((im = itemRegex.exec(xml)) !== null) {
          const block = im[1];
          const titleM = block.match(/<title>([\s\S]*?)<\/title>/i);
          const linkM = block.match(/<link>([\s\S]*?)<\/link>/i);
          const srcM = block.match(/<source(?:\s+url="([^"]+)")?[^>]*>([\s\S]*?)<\/source>/i);
          const pubM = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);
          const sourceUrl = srcM && srcM[1] ? decodeHtmlEntities(srcM[1].trim()) : '';
          const sourceName = srcM && srcM[2] ? stripTags(srcM[2]) : '';
          const targetLink = linkM && linkM[1] ? decodeHtmlEntities(linkM[1].trim()) : sourceUrl;
          if (targetLink) {
            const snippetText = [sourceName, pubM ? stripTags(pubM[1]).replace(/\s+GMT$/i, '') : '']
              .filter(Boolean)
              .join(' · ');
            addHit(titleM ? titleM[1] : '', targetLink, snippetText || targetLink, sourceName);
          }
          if (results.length >= 8) break;
        }
      }
    } catch {}

    // Fallback to DuckDuckGo HTML if Google News RSS yields nothing
    if (results.length === 0) {
      try {
        const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`;
        const upstream = await fetch(ddgUrl, {
          signal: AbortSignal.timeout(7000),
          headers: {
            'User-Agent': CHROME_MOBILE_UA,
            'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8',
          },
        });
        if (upstream.ok) {
          const html = await upstream.text();
          const blockRegex =
            /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>([\s\S]{0,1200})/gi;
          let m: RegExpExecArray | null;
          while ((m = blockRegex.exec(html)) !== null) {
            let href = decodeHtmlEntities(m[1]);
            if (href.startsWith('//')) href = `https:${href}`;
            try {
              const parsed = new URL(href, 'https://duckduckgo.com');
              if (parsed.hostname.endsWith('duckduckgo.com') && parsed.searchParams.has('uddg')) {
                href = parsed.searchParams.get('uddg') || href;
              }
              const snippetMatch = m[3].match(/class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div|span)>/i);
              addHit(m[2], href, snippetMatch ? snippetMatch[1] : href);
              if (results.length >= 12) break;
            } catch {
              continue;
            }
          }
        }
      } catch {}
    }

    res.json({ results });
  });

  // Server-side YouTube Search (extracts real YouTube search results cleanly)
  app.get('/api/yt-search', async (req: Request, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 160) : 'video populer indonesia';
    try {
      const ytUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
      const upstream = await fetch(ytUrl, {
        signal: AbortSignal.timeout(8500),
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8',
        },
      });
      if (!upstream.ok) {
        res.status(502).json({ videos: [] });
        return;
      }
      const html = await upstream.text();
      const videos: Array<{
        id: string;
        title: string;
        url: string;
        channel: string;
        thumbnail: string;
      }> = [];
      const seenIds = new Set<string>();

      const videoBlockRegex =
        /"videoRenderer":\{"videoId":"([A-Za-z0-9_-]{11})"[\s\S]{0,1800}?"title":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"\}/g;
      let vm: RegExpExecArray | null;
      while ((vm = videoBlockRegex.exec(html)) !== null) {
        const vid = vm[1];
        if (seenIds.has(vid)) continue;
        seenIds.add(vid);
        let title = vm[2];
        try {
          title = JSON.parse(`"${title}"`);
        } catch {}

        const tail = html.slice(vm.index, vm.index + 2400);
        const chanMatch = tail.match(/"ownerText":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/);
        let channel = 'YouTube';
        if (chanMatch) {
          try {
            channel = JSON.parse(`"${chanMatch[1]}"`);
          } catch {
            channel = chanMatch[1];
          }
        }

        videos.push({
          id: vid,
          title: title || `Video (${vid})`,
          url: `https://www.youtube.com/watch?v=${vid}`,
          channel,
          thumbnail: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
        });
        if (videos.length >= 12) break;
      }

      res.json({ videos });
    } catch {
      res.status(502).json({ videos: [] });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/^(?!\/api\/).*/, (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Lyinqi Chat server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Lyinqi Chat server:', err);
  process.exit(1);
});
