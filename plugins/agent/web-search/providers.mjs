const duckDuckGoEndpoint = 'https://html.duckduckgo.com/html/';
const braveEndpoint = 'https://api.search.brave.com/res/v1/web/search';
const maxBodyBytes = 1_000_000;
const timeoutMs = 8_000;

async function readSearchBody(url, headers, signal) {
  const deadline = AbortSignal.timeout(timeoutMs);
  try {
    const response = await fetch(url, { redirect: 'error', headers, signal: AbortSignal.any([signal, deadline]) });
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      return { status: response.status };
    }
    const reader = response.body.getReader();
    const chunks = [];
    let bytes = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > maxBodyBytes) return { status: response.status };
        chunks.push(value);
      }
      return { status: response.status, body: Buffer.concat(chunks).toString('utf8') };
    } finally {
      await reader.cancel();
    }
  } catch {
    if (signal.aborted) throw new Error('Web search was cancelled.');
    if (deadline.aborted) throw new Error('The search provider timed out.');
    throw new Error('Could not reach the search provider.');
  }
}

async function providerBody(url, headers, signal) {
  const { status, body } = await readSearchBody(url, headers, signal);
  if (status === 429) throw new Error('The search provider is rate limiting requests.');
  if (status < 200 || status >= 300) throw new Error(`The search provider returned HTTP ${status}.`);
  if (!body) throw new Error('The search provider returned an empty or oversized response.');
  return body;
}

const entities = new Map(Object.entries({ amp: '&', apos: "'", gt: '>', lt: '<', nbsp: ' ', quot: '"',
  hellip: '…', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', middot: '·' }));

function decodeEntities(text) {
  return text.replace(/&(#(?:x[\da-f]+|\d+)|[a-z][a-z\d]*);/giu, (entity, name) => {
    if (!name.startsWith('#')) return entities.get(name.toLowerCase()) ?? entity;
    const hex = name[1].toLowerCase() === 'x';
    const code = Number.parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10);
    if (code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return '�';
    return String.fromCodePoint(code);
  });
}

export function plainText(value, maxLength) {
  if (typeof value !== 'string') return '';
  return decodeEntities(value.replace(/<[^>]*>/gu, '')).replace(/[\s\x00-\x1f\x7f]+/gu, ' ').trim().slice(0, maxLength).trimEnd();
}

function resultUrl(href) {
  if (!href) return;
  const decoded = decodeEntities(href);
  const url = URL.parse(decoded, duckDuckGoEndpoint);
  if (!url) return;
  if (['duckduckgo.com', 'html.duckduckgo.com'].includes(url.hostname)) {
    if (url.pathname === '/l/') return url.searchParams.get('uddg');
    if (url.pathname === '/y.js') return;
  }
  if (/^(?:https?:)?\/\//iu.test(decoded)) return url.href;
}

function duckDuckGoResults(html) {
  const results = [];
  let current;
  for (const [, attributes, content] of html.matchAll(/<a\b([^<>]{0,8192})>((?:[^<]|<(?!\/?a\b)){0,8192})<\/a\s*>/giu)) {
    const classes = /\sclass\s*=\s*["']([^"']*)["']/iu.exec(attributes)?.[1]?.split(/\s+/u) ?? [];
    if (classes.includes('result__a')) {
      const href = /\shref\s*=\s*(?:"([^"]*)"|'([^']*)')/iu.exec(attributes);
      current = { title: content, url: resultUrl(href?.[1] ?? href?.[2]), snippet: '' };
      results.push(current);
    } else if (current && classes.includes('result__snippet')) {
      current.snippet = content;
    }
  }
  if (!results.length && !/class=["'][^"']*\bno-results\b/iu.test(html)) {
    throw new Error('DuckDuckGo returned a challenge page or an unrecognized results page.');
  }
  return results;
}

export async function searchDuckDuckGo({ query, signal }) {
  const url = new URL(duckDuckGoEndpoint);
  url.searchParams.set('q', query);
  const html = await providerBody(url, { Accept: 'text/html' }, signal);
  return duckDuckGoResults(html);
}

export async function searchBrave({ query, count, signal }) {
  const key = process.env.DIFM_PLUGIN_API_KEY;
  if (!key || !/^[\x21-\x7e]+$/u.test(key)) throw new Error('Connect a valid Brave Search API key in the host vault.');
  const url = new URL(braveEndpoint);
  url.search = new URLSearchParams({ q: query, count: String(count), result_filter: 'web', text_decorations: 'false', extra_snippets: 'false' });
  const body = await providerBody(url, { Accept: 'application/json', 'X-Subscription-Token': key }, signal);
  let data;
  try { data = JSON.parse(body); } catch { throw new Error('Brave returned invalid search data.'); }
  if (data?.type !== 'search' || (data.web != null && !Array.isArray(data.web.results))) {
    throw new Error('Brave returned invalid search data.');
  }
  return (data.web?.results ?? []).map((result) => ({ title: result?.title, url: result?.url, snippet: result?.description }));
}
