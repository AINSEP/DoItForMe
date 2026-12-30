import { captureSlideRouteSlugs } from './slide-route-slug-source.ts';
import type { DatabaseSync } from 'node:sqlite';
import { translateRouteHash, type ApprovalNotice, type RouteLookup } from '@difm/contracts';
import { migrateRouteSlugStorage } from './route-slug-migration.ts';
import { openRouteSlugStore, type SlugTitle } from './route-slug-store.ts';
import { appSlugSources, chatSlugSources } from './route-slug-sources.ts';


function deckAddressLookup(db: DatabaseSync) {
  const deck = db.prepare(`SELECT id,slug FROM office_slide_decks WHERE slug IS NOT NULL AND
    (id = $address OR slug = $address OR id = (SELECT deck_id FROM office_slide_deck_aliases WHERE slug = $address))
    ORDER BY id = $address DESC LIMIT 1`);
  const deckTitle = db.prepare(`SELECT id,slug FROM office_slide_decks WHERE slug IS NOT NULL
    AND lower(trim(json_extract(draft, '$.title'))) = lower(?) LIMIT 2`);
  return (address: string) => {
    const key = address.replace(/^slides\//u, '');
    const exact = deck.get({ address: key }) as { id: string; slug: string } | undefined;
    if (exact) return exact;
    const rows = deckTitle.all(key.trim()) as { id: string; slug: string }[];
    return rows.length === 1 ? rows[0] : undefined;
  };
}

export async function createRouteAddresses({ db, file, chatDb, chatFile, pendingApproval, slugTitle }: {
  db: DatabaseSync; file: string; chatDb: DatabaseSync; chatFile: string; pendingApproval?: () => ApprovalNotice | null | undefined;
  slugTitle?: SlugTitle;
}) {
  await migrateRouteSlugStorage({ db, file });
  await migrateRouteSlugStorage({ db: chatDb, file: chatFile });
  const app = openRouteSlugStore(db, appSlugSources, { captureChildren: captureSlideRouteSlugs, slugTitle });
  const chats = openRouteSlugStore(chatDb, chatSlugSources);
  const findDeck = deckAddressLookup(db);
  const event = (address: string) => {
    const found = app.lookup('event', address.replace(/^(event|google):/u, ''));
    return found ? { ...found, id: 'event:' + found.id } : undefined;
  };
  const findApproval = (address: string) => {
    const stored = chats.lookup('approval', address);
    if (stored) return stored;
    const card = pendingApproval?.();
    if (card?.cardId !== address) return;
    chats.observe('approval', [{ id: card.cardId, title: null }]);
    return chats.lookup('approval', address);
  };
  const lookup: RouteLookup = (family, address, parent) => {
    switch (family) {
      case 'deck': return findDeck(address);
      case 'slide': return parent ? app.lookup('slide:' + parent, address) : undefined;
      case 'event': return event(address);
      case 'office': return app.lookup('office', address);
      case 'approval': return findApproval(address);
      case 'chat':
      case 'message':
      case 'phone': return chats.lookup(family, address);
      default: return app.lookup(family, address);
    }
  };
  return {
    lookup,
    translate: (hash: string) => {
      const canonical = translateRouteHash(hash, lookup, 'slug');
      const { hash: internal } = translateRouteHash(hash, lookup, 'id');
      return { canonical: canonical.hash, internal, records: canonical.records };
    },
  };
}

export type RouteAddresses = Awaited<ReturnType<typeof createRouteAddresses>>;
