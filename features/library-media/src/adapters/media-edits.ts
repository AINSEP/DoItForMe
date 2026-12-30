import { transaction } from '@difm/storage/transaction';
import { optionalMediaFailure } from './optional-media.js';
import { createHash, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { librarySearchKey, type Library, type LibraryItem } from '../core/index.js';
import type { ImageProcessor } from '../core/image-processor.js';
import type { MediaEdit, MediaEditState, MediaPreviewChange } from '@difm/contracts';
import { libraryItem, type LibraryFileStore } from '../core/index.js';

type Props = { images: ImageProcessor; db: DatabaseSync; library: Library; files: LibraryFileStore; changed: () => void };
type Fields = Pick<LibraryItem, 'name' | 'tags' | 'sha256' | 'mime' | 'size'>;
type Proposal = { preview: MediaPreviewChange; original: string; next: Fields; bytes?: Uint8Array; expires?: number };

const fields = ({ name, tags, sha256, mime, size }: Fields) => ({ name, tags, sha256, mime, size });
const revisionOf = (item: Fields) => createHash('sha256').update(JSON.stringify(fields(item))).digest('hex');
const raster = /^image\/(?:jpeg|png|webp|avif|tiff|gif|heic|heif)$/u;

function newTags(item: LibraryItem, edit: Extract<MediaEdit, { op: 'tag' }>) {
  const tags = [...new Set([...(edit.replace ? [] : item.tags), ...edit.tags.map((value) => librarySearchKey({ value }))])];
  if (tags.length > 20) throw new Error('Use up to 20 tags.');
  return tags;
}

async function previewFor({ files, images, item, edit }: Pick<Props, 'files' | 'images'> & { item: LibraryItem; edit: MediaEdit }): Promise<Proposal> {
  const preview = { previewId: randomUUID(), name: item.name, tags: item.tags, operation: edit.op };
  const base = { original: revisionOf(item), next: fields(item) };
  if (edit.op === 'rename' || edit.op === 'tag') {
    const next = edit.op === 'rename' ? { ...base.next, name: edit.name } : { ...base.next, tags: newTags(item, edit) };
    return { ...base, next, preview: { ...preview, name: next.name, tags: next.tags } };
  }
  if (!raster.test(item.mime) || item.size > 32_000_000) throw new Error('Choose a supported raster image up to 32 MB.');
  const { bytes, thumbnail, width, height, format } = await images.transform({ filePath: files.blobPath(item), change: edit });
  const extension = format === 'jpeg' ? 'jpg' : format;
  const name = item.mime === 'image/' + format ? item.name : item.name.replace(/\.[^.]+$/u, '') + '.' + extension;
  return { ...base, bytes, next: { ...base.next, name, mime: 'image/' + format, size: bytes.length },
    preview: { ...preview, name, thumbnail, width, height } };
}

function mediaLog(db: DatabaseSync) {
  const latest = db.prepare('SELECT seq, previous, resulting_revision FROM library_media_history WHERE item_id=? ORDER BY seq DESC LIMIT 1');
  const put = db.prepare('UPDATE library_items SET name=?,name_key=?,tags=?,sha256=?,mime=?,size=? WHERE id=?');
  const write = (id: string, next: Fields) => put.run(next.name, librarySearchKey({ value: next.name }), JSON.stringify(next.tags), next.sha256, next.mime, next.size, id);
  const transact = (work: () => void) => transaction(db, work, 'savepoint');
  return {
    latest: (id: string) => latest.get(id) as { seq: number; previous: string; resulting_revision: string } | undefined,
    commit: (item: LibraryItem, next: Fields) => transact(() => {
      db.prepare('INSERT INTO library_media_history (item_id,previous,resulting_revision,sha256) VALUES(?,?,?,?)')
        .run(item.id, JSON.stringify(fields(item)), revisionOf(next), item.sha256);
      write(item.id, next);
    }),
    undo: (id: string, entry: { seq: number; previous: string }) => transact(() => {
      write(id, JSON.parse(entry.previous) as Fields);
      db.prepare('DELETE FROM library_media_history WHERE seq=? AND item_id=?').run(entry.seq, id);
    }),
  };
}

function checkedImage(library: Library, id: string, revision?: string) {
  const item = libraryItem({ library, id });
  if (item.kind !== 'image') throw new Error('Select an image in Media or Library Files.');
  if (revision && revision !== revisionOf(item)) throw new Error('The image changed. Read its latest revision.');
  return item;
}

function isExpired(proposal: Proposal) { return (proposal.expires ?? 0) <= Date.now(); }

async function inspectImage({ library, files, images }: Pick<Props, 'library' | 'files' | 'images'>, log: ReturnType<typeof mediaLog>, previews: Map<string, Proposal>, id: string): Promise<MediaEditState> {
  const item = checkedImage(library, id);
  const revision = revisionOf(item);
  const dimensions = raster.test(item.mime) && item.size <= 32_000_000
    ? await images.dimensions(files.blobPath(item)).catch(optionalMediaFailure) : undefined;
  const proposed = previews.get(id);
  if (proposed && (proposed.original !== revision || isExpired(proposed))) previews.delete(id);
  return { revision, width: dimensions?.width, height: dimensions?.height, preview: previews.get(id)?.preview,
    canUndo: log.latest(id)?.resulting_revision === revision };
}

async function commitPreview({ library, files, changed, images }: Omit<Props, 'db'>, history: ReturnType<typeof mediaLog>,
  previews: Map<string, Proposal>, id: string, proposal: Proposal, authorize?: () => void) {
  const draft = proposal.bytes && await files.stageBytes({ name: proposal.next.name, bytes: proposal.bytes });
  try {
    if (draft) await draft.publish({});
    const item = checkedImage(library, id, proposal.original);
    if (previews.get(id) !== proposal) throw new Error('This image preview changed.');
    authorize?.();
    const next = draft ? { ...proposal.next, ...draft.info } : proposal.next;
    if (revisionOf(next) !== proposal.original) history.commit(item, next);
    previews.delete(id);
    changed();
  } finally { if (draft) await draft.discard({}); }
}

export function bindMediaEdits({ db, library, files, changed, images }: Props) {
  const log = mediaLog(db);
  const previews = new Map<string, Proposal>();
  const propose = async (id: string, revision: string, change: MediaEdit) => {
    const item = checkedImage(library, id, revision);
    const previous = previews.get(id);
    const proposal = await previewFor({ files, images, item, edit: change });
    checkedImage(library, id, revision);
    if (previews.get(id) !== previous) throw new Error('An image preview is already waiting for review.');
    for (const [key, pending] of previews) if (isExpired(pending) || !library.get({ id: key })) previews.delete(key);
    if (previews.size >= 8 && !previous) throw new Error('Review a pending image edit before creating more previews.');
    proposal.expires = Date.now() + 30 * 60_000;
    previews.set(id, proposal);
    changed();
    const { thumbnail: _thumbnail, ...result } = proposal.preview;
    return result;
  };
  const review = async (id: string, previewId: string, accept: boolean, authorize?: () => void) => {
    const proposal = previews.get(id);
    if (!proposal || proposal.preview.previewId !== previewId || isExpired(proposal)) throw new Error('This image preview expired.');
    if (accept) return commitPreview({ library, files, changed, images }, log, previews, id, proposal, authorize);
    authorize?.();
    previews.delete(id);
    changed();
  };
  const undo = (id: string, revision: string) => {
    checkedImage(library, id, revision);
    const entry = log.latest(id);
    if (!entry || entry.resulting_revision !== revision) throw new Error('There is no current media edit to undo.');
    log.undo(id, entry);
    previews.delete(id);
    changed();
  };
  return { inspect: (id: string) => inspectImage({ library, files, images }, log, previews, id), propose, review, undo };
}

export type MediaEdits = ReturnType<typeof bindMediaEdits>;
