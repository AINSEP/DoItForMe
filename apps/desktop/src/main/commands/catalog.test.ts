import assert from 'node:assert/strict';
import { it } from 'node:test';
import { rankDesktopCommands } from './catalog.ts';

it('finds a sectioned tool by the search words after its sections', () => {
  const inputSchema = { type: 'object' };
  const ranked = rankDesktopCommands(() => [
    { id: 'content.read', inputSchema, description: 'Read an entry.\nUse when: Reading.\nKeywords: zyzzyva lookup. Examples: "Show it".' },
    { id: 'note.open', inputSchema, description: 'Open a note.' },
  ], () => ({}));
  assert.deepEqual(ranked.search({ query: 'zyzzyva' }).map(({ id }) => id), ['content.read']);
});
