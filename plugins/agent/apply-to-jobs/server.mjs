import { serve } from './rpc.mjs';
import { parseTracker } from './tracker-parser.mjs';

const origin = 'https://boards-api.greenhouse.io';

function boardFrom(url) {
  const parsed = new URL(url);
  const match = /^\/v1\/boards\/([a-z0-9_-]{1,80})\/jobs$/u.exec(parsed.pathname);
  if (parsed.origin !== origin || !match || parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error('Use the public Greenhouse board API URL.');
  }
  return match[1];
}

function parseFeed({ url, text }) {
  boardFrom(url);
  const { jobs } = JSON.parse(text);
  if (!Array.isArray(jobs)) throw new Error('The public Greenhouse board returned an unexpected response.');
  const items = jobs.map(({ id, title, absolute_url: source, updated_at: updated, location }) => {
    if (!Number.isSafeInteger(id) || id <= 0 || typeof title !== 'string' || typeof updated !== 'string' ||
        typeof source !== 'string' || source.length > 600 || new URL(source).protocol !== 'https:') {
      throw new Error('The public Greenhouse board returned an unexpected posting.');
    }
    return { key: String(id), updated, text: `${title.slice(0, 200)} (${location?.name?.slice(0, 100) ?? 'location unspecified'}) — ${source}` };
  });
  return { items: items.sort((a, b) => b.updated.localeCompare(a.updated)).slice(0, 2000).map(({ key, text }) => ({ key, text })) };
}

async function readBoard({ board }, signal) {
  if (typeof board !== 'string' || !/^[a-z0-9_-]{1,80}$/u.test(board)) throw new Error('Enter a public Greenhouse board name.');
  const url = `${origin}/v1/boards/${board}/jobs`;
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]) });
  if (!response.ok || !response.body) throw new Error('The public Greenhouse board could not be read.');
  const reader = response.body.getReader();
  const chunks = [];
  let bytes = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 2_000_000) throw new Error('The feed is too large.');
      chunks.push(value);
    }
  } finally { await reader.cancel(); }
  return { url, items: parseFeed({ url, text: Buffer.concat(chunks).toString('utf8') }).items.slice(0, 10) };
}

serve({
  parse_tracker: {
    inputSchema: { oneOf: [
      { type: 'object', properties: { markdown: { type: 'string' } }, required: ['markdown'], additionalProperties: false },
      { type: 'object', properties: { csvRows: { type: 'array', maxItems: 501, items: { type: 'array', items: { type: 'string' } } } },
        required: ['csvRows'], additionalProperties: false },
    ] },
    structuredOnly: true,
    run: parseTracker,
  },
  job_feed: {
    description: 'List the latest entries on a public Greenhouse job board.',
    annotations: { readOnlyHint: true },
    inputSchema: { type: 'object', properties: { board: { type: 'string' } }, required: ['board'] },
    run: readBoard,
  },
  parse_feed: {
    structuredOnly: true,
    inputSchema: { type: 'object', properties: { url: { type: 'string' }, text: { type: 'string' } }, required: ['url', 'text'] },
    run: parseFeed,
  },
});
