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

it('refreshes both the ranked index and its IDs when plugins or vocabulary change', () => {
  let plugin: { id: string; inputSchema: { type: string }; description: string }[] = [];
  let words = {};
  let revision = 0;
  const inputSchema = { type: 'object' };
  const local = { id: 'note.open', inputSchema, description: 'Open a note.' };
  const ranked = rankDesktopCommands(() => [local, ...plugin], () => words, () => String(revision));
  assert.deepEqual(ranked.ids(), ['note.open']);

  plugin = [{ id: 'plugin.read', inputSchema, description: 'Read a marimba score.' }];
  revision++;
  assert.deepEqual(ranked.search({ query: 'marimba' }).map(({ id }) => id), ['plugin.read']);
  assert.deepEqual(ranked.ids(), ['note.open', 'plugin.read']);

  words = { 'note.open': 'xylophone' };
  revision++;
  assert.deepEqual(ranked.search({ query: 'xylophone' }).map(({ id }) => id), ['note.open']);
});
