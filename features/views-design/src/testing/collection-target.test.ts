import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { CollectionSnapshot } from '@difm/contracts';
import { CollectionView } from '../react/views/CollectionView.tsx';

const present = '11111111-1111-4111-8111-111111111111';
const absent = '22222222-2222-4222-8222-222222222222';
const snapshot = (more = false) => ({
  schema: { title: 'Campaigns', fields: [{ id: 'name', title: 'Name', type: 'text' }] },
  rows: [{ id: present, revision: 1, values: { name: 'Spring' } }], deleted: [], more,
}) as unknown as CollectionSnapshot;

const render = (target?: string, data?: CollectionSnapshot) => renderToStaticMarkup(createElement(CollectionView, {
  data, target, write: async () => true, t: (text: string) => text, DialogX: () => null,
}));

test('a requested record is pending until the binding refreshes, then marked', () => {
  assert.match(render(present), /Waiting for the requested record/u);
  const html = render(present, snapshot());
  assert.match(html, /<li aria-current="true">.*Spring/u);
  assert.doesNotMatch(html, /requested record/u);
});

test('an absent record is reported as missing, not as pending', () => {
  assert.match(render(absent, snapshot()), /The requested record was not found\./u);
  assert.match(render(absent, snapshot(true)), /not in the first results shown/u);
  assert.doesNotMatch(render(undefined, snapshot()), /aria-current="true"|requested record/u);
});
