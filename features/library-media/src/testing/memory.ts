import { librarySearchKey, type LibraryItem, type LibraryLink, type LibraryQuery, type LibraryRepository } from '../core/index.js';

type State = { items: Map<string, LibraryItem>; links: Map<string, LibraryLink[]> };

function matchesMetadata(item: LibraryItem, { query, tag, kinds, mime }: LibraryQuery) {
  const keys = [librarySearchKey({ value: item.name }), ...item.tags];
  if (query && !keys.some((key) => key.includes(librarySearchKey({ value: query })))) return false;
  if (tag && !item.tags.includes(librarySearchKey({ value: tag }))) return false;
  if (kinds?.length && !kinds.includes(item.kind)) return false;
  return !mime || item.mime === mime;
}

function matches(state: State, item: LibraryItem, query: LibraryQuery) {
  if (!matchesMetadata(item, query)) return false;
  const links = state.links.get(item.id) ?? [];
  const hasLink = (link: LibraryLink) => links.some(({ kind, targetId }) => kind === link.kind && targetId === link.targetId);
  const { link, visibleToChat } = query;
  if (link && !hasLink(link)) return false;
  return !visibleToChat || item.shared || (visibleToChat.source === item.source && hasLink({ kind: 'chat', targetId: visibleToChat.targetId }));
}

export function createMemoryLibraryRepository(): LibraryRepository {
  const state: State = { items: new Map(), links: new Map() };
  const update = (id: string, changes: Partial<LibraryItem>) => {
    const item = state.items.get(id);
    if (item) state.items.set(id, { ...item, ...structuredClone(changes) });
  };
  const addLink = (id: string, link: LibraryLink) => {
    if (!state.items.has(id)) throw new Error('Library item is unavailable.');
    const links = state.links.get(id) ?? [];
    if (!links.some((entry) => entry.kind === link.kind && entry.targetId === link.targetId)) {
      state.links.set(id, [...links, { ...link }]);
    }
  };
  return {
    insert: ({ entries, onInsert }) => {
      const before = { items: new Map(state.items), links: new Map(state.links) };
      try {
        for (const { item, link } of entries) {
          if (state.items.has(item.id)) throw new Error('Library item already exists.');
          state.items.set(item.id, structuredClone(item));
          if (link) addLink(item.id, link);
        }
        onInsert?.(entries.map(({ item }) => item));
      } catch (error) {
        Object.assign(state, before);
        throw error;
      }
    },
    get: ({ id }) => structuredClone(state.items.get(id)),
    list: (query) => {
      const start = query.offset ?? 0;
      const limit = Math.min(200, Math.max(1, query.limit ?? 48));
      const items = Array.from(state.items.values()).reverse().filter((item) => matches(state, item, query));
      return { items: structuredClone(items.slice(start, start + limit)), more: items.length > start + limit };
    },
    links: ({ id }) => structuredClone(state.links.get(id) ?? []).toSorted(compareLinks),
    link: ({ id, link }) => addLink(id, link),
    unlink: ({ id, link }) => { state.links.set(id, (state.links.get(id) ?? []).filter((entry) => compareLinks(entry, link) !== 0)); },
    tags: ({ id, tags }) => update(id, { tags }),
    share: ({ id, shared }) => update(id, { shared }),
    rename: ({ id, name }) => update(id, { name }),
    delete: ({ id }) => { state.links.delete(id); state.items.delete(id); },
    hasBlob: ({ sha256 }) => Array.from(state.items.values()).some((item) => item.sha256 === sha256),
  };
}

function compareLinks(left: LibraryLink, right: LibraryLink) {
  const a = left.kind + ':' + left.targetId;
  const b = right.kind + ':' + right.targetId;
  return a === b ? 0 : a < b ? -1 : 1;
}

export function createMemoryLibraryBlobs() {
  const entries = new Map<string, Uint8Array>();
  return {
    put: ({ sha256, bytes }: { sha256: string; bytes: Uint8Array }) => { entries.set(sha256, bytes.slice()); },
    read: async ({ sha256, limit }: { sha256: string; limit: number }) => {
      const bytes = entries.get(sha256);
      if (!bytes) throw new Error('Library content is unavailable.');
      return bytes.slice(0, limit);
    },
    remove: async ({ sha256 }: { sha256: string }) => { entries.delete(sha256); },
  };
}
