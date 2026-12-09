import { translateRouteHash } from '@difm/contracts';
import { query } from './db.mjs';

const inChat = new Set(['chat', 'message', 'approval', 'phone']);

export function slugRecord({ dataDir, family, slug, parent }) {
  if (family === 'deck') {
    return query({ dataDir, sql: 'SELECT id,slug FROM office_slide_decks WHERE slug = ?', params: [slug] })[0];
  }
  const db = inChat.has(family) ? 'chats' : 'app';
  const namespace = family === 'slide' ? 'slide:' + parent : family;
  const row = query({ dataDir, db, sql: 'SELECT id,slug FROM route_record_slugs WHERE family = ? AND slug = ?', params: [namespace, slug] })[0];
  return row && family === 'event' ? { ...row, id: 'event:' + row.id } : row;
}

/** Evaluate the canonical route against retained stable IDs without reusing application resolution. */
export function matchesRecordHash(dataDir, actual, expected) {
  if (!actual.startsWith('#/')) return false;
  const { hash } = translateRouteHash(actual, (family, slug, parent) => slugRecord({ dataDir, family, slug, parent }), 'id');
  return hash === expected && actual !== expected;
}
