import type { LibraryBlobStore, LibraryItem, LibraryLink, LibraryRepository, StagedLibraryBlob } from './ports.js';

interface LibraryPorts {
  repository: LibraryRepository;
  blobs: LibraryBlobStore;
  newId: () => string;
  now: () => string;
  changed: () => void;
  cleanupFailed: () => void;
}

type SaveInput = {
  stage: (input: { name: string }) => Promise<StagedLibraryBlob>;
  name: string;
  source: string;
  id?: string;
  tags?: readonly string[];
  shared?: boolean;
  link?: LibraryLink;
  validate?: (input: { item: LibraryItem }) => void;
};

export function librarySearchKey({ value }: { value: string }) {
  return value.normalize('NFC').trim().toLowerCase();
}

function tagsOf({ tags }: { tags: readonly string[] }) {
  return [...new Set(tags.map((value) => librarySearchKey({ value }).slice(0, 48)).filter(Boolean))].slice(0, 20);
}

function fileLabel({ name }: { name: string }) {
  const label = name.replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/gu, '_').trim().slice(0, 240);
  return label && label !== '.' && label !== '..' ? label : 'Untitled file';
}

function serialQueue() {
  let pending = Promise.resolve();
  let closed = false;
  return {
    run: <T>({ work }: { work: () => Promise<T> }) => {
      if (closed) return Promise.reject(new Error('The Library is closing.'));
      const next = pending.then(work);
      pending = next.then(() => {}, () => {});
      return next;
    },
    close: () => { closed = true; return pending; },
  };
}

function makeItem({ input, staged, ports, name }: {
  input: SaveInput; staged: StagedLibraryBlob; ports: LibraryPorts; name: string;
}): LibraryItem {
  return {
    ...staged.info, id: input.id ?? ports.newId(), name, tags: tagsOf({ tags: input.tags ?? [] }),
    source: input.source, created: ports.now(), shared: input.shared ?? false,
  };
}

async function saveBatch({ inputs, ports, onInsert }: {
  inputs: readonly SaveInput[]; ports: LibraryPorts; onInsert?: (items: readonly LibraryItem[]) => void;
}) {
  const { repository, blobs, cleanupFailed } = ports;
  const entries: { item: LibraryItem; link?: LibraryLink }[] = [];
  const stagedFiles: StagedLibraryBlob[] = [];
  try {
    for (const input of inputs) {
      const name = fileLabel(input);
      const staged = await input.stage({ name });
      stagedFiles.push(staged);
      const item = makeItem({ input, staged, ports, name });
      await staged.publish({});
      input.validate?.({ item });
      entries.push({ item, link: input.link });
    }
    repository.insert({ entries, onInsert });
    return entries.map(({ item }) => item);
  } catch (error) {
    for (const { info } of stagedFiles) {
      if (!repository.hasBlob(info)) await blobs.remove(info).catch(cleanupFailed);
    }
    throw error;
  } finally {
    for (const staged of stagedFiles) await staged.discard({}).catch(cleanupFailed);
  }
}

type LinkEdit = { id: string; link: LibraryLink; authorize?: () => void };

function bindLinkEdits({ repository, write, requireItem }: Pick<LibraryPorts, 'repository'> & {
  write: (input: { work: () => Promise<void> }) => Promise<void>;
  requireItem: (input: { id: string }) => LibraryItem;
}) {
  return {
    link: (input: LinkEdit) => write({ work: async () => {
      requireItem(input);
      input.authorize?.();
      repository.link(input);
    } }),
    unlink: (input: LinkEdit) => write({ work: async () => {
      input.authorize?.();
      repository.unlink(input);
    } }),
  };
}

function bindItemEdits({ repository, write, requireItem }: Pick<LibraryPorts, 'repository'> & {
  write: <T>(input: { work: () => Promise<T> }) => Promise<T>;
  requireItem: (input: { id: string }) => LibraryItem;
}) {
  return {
    share: (input: { id: string; shared: boolean }) => write({ work: async () => {
      requireItem(input);
      repository.share(input);
    } }),
    /** Renames an item and returns it. The name is cleaned the same way as an imported file name. */
    rename: ({ id, name, authorize }: { id: string; name: string; authorize?: (item: LibraryItem) => void }) => write({ work: async () => {
      const item = requireItem({ id });
      authorize?.(item);
      const label = fileLabel({ name });
      repository.rename({ id, name: label });
      return { ...item, name: label };
    } }),
  };
}

export function createLibrary(ports: LibraryPorts) {
  const { repository, blobs, changed, cleanupFailed } = ports;
  const queue = serialQueue();
  const write = <T>({ work }: { work: () => Promise<T> }) => queue.run({ work: async () => {
    const result = await work();
    changed();
    return result;
  } });
  const requireItem = ({ id }: { id: string }) => {
    const item = repository.get({ id });
    if (!item) throw new Error('Library item is unavailable.');
    return item;
  };
  return {
    get: repository.get,
    list: repository.list,
    links: repository.links,
    close: queue.close,
    saveBatch: ({ inputs }: { inputs: readonly SaveInput[] }) => write({ work: () => saveBatch({ inputs, ports }) }),
    save: (input: SaveInput, onInsert?: (item: LibraryItem) => void) => write({ work: async () =>
      (await saveBatch({ inputs: [input], ports, onInsert: onInsert && ((items) => onInsert(items[0]!)) }))[0]! }),
    tags: ({ id, tags, authorize }: { id: string; tags: readonly string[]; authorize?: () => void }) => write({ work: async () => {
      requireItem({ id });
      authorize?.();
      repository.tags({ id, tags: tagsOf({ tags }) });
    } }),
    ...bindItemEdits({ repository, write, requireItem }),
    ...bindLinkEdits({ repository, write, requireItem }),
    /** Serialize blob cleanup with imports, including reuse of an identical blob. */
    cleanUnreferenced: (blob: { sha256: string }) => queue.run({ work: async () => {
      if (!repository.hasBlob(blob)) await blobs.remove(blob);
    } }),
    delete: ({ id, authorize }: { id: string; authorize?: (item: LibraryItem) => void }) => write({ work: async () => {
      const item = requireItem({ id });
      authorize?.(item);
      repository.delete({ id });
      if (!repository.hasBlob(item)) await blobs.remove(item).catch(cleanupFailed);
    } }),
  };
}

export type Library = ReturnType<typeof createLibrary>;
