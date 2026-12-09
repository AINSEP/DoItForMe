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

/** Resolve route addresses for identity checks without reusing application resolution. */
export function routeHashWithRecordIds(dataDir, hash) {
  if (!hash.startsWith('#/')) return hash;
  // Evaluate the canonical route against retained stable IDs without reusing application resolution.
  return translateRouteHash(hash, (family, slug, parent) => {
    // A legacy UUID already names the record. Local events may also carry a type prefix.
    if (/^(?:event:)?[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(slug)) return undefined;
    return slugRecord({ dataDir, family, slug: family === 'event' ? slug.replace(/^event:/u, '') : slug, parent });
  }, 'id').hash;
}

/** Check coverage where emitting a readable address is itself the requirement. */
export function matchesRecordHash(dataDir, actual, expected) {
  return actual !== expected && routeHashWithRecordIds(dataDir, actual) === expected;
}
