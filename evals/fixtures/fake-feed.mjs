import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const feedUrl = 'https://relay.eval.invalid/feed.json';
const fileOf = (dir) => path.join(dir, 'fake-feed.json');

export function publishFeed(dir, posts) {
  const file = fileOf(dir);
  writeFileSync(file + '.tmp', JSON.stringify({ version: 'https://jsonfeed.org/version/1.1', title: 'Relay sandbox', items: posts }), { mode: 0o600 });
  renameSync(file + '.tmp', file);
}

export const fakeFeedReader = (dir) => async ({ url, signal }) => {
  signal.throwIfAborted();
  if (url !== feedUrl) throw new Error('Only the fake feed URL is available in this profile.');
  return { url, canonicalUrl: url, observedAt: new Date().toISOString(), contentType: 'application/feed+json', text: readFileSync(fileOf(dir), 'utf8') };
};
