import type { DatabaseSync } from 'node:sqlite';
import { looksLikeSvg, svgMime } from './svg.js';
import type { LibraryFileStore } from '../core/index.js';

/** SVG imports used to be stored as application/octet-stream, which kept them out of Media. Re-sniff those once. */
export async function repairSvgItems({ db, files, onFailure }: { db: DatabaseSync; files: LibraryFileStore; onFailure: (error: unknown) => void }) {
  const candidates = db.prepare(`SELECT id, sha256 FROM library_items
    WHERE mime = 'application/octet-stream' AND lower(name) LIKE '%.svg'`).all() as { id: string; sha256: string }[];
  const update = db.prepare("UPDATE library_items SET mime = ?, kind = 'image' WHERE id = ? AND mime = 'application/octet-stream'");
  for (const { id, sha256 } of candidates) {
    try {
      if (looksLikeSvg(await files.read({ sha256, limit: 4096 }))) update.run(svgMime, id);
    } catch (error) {
      onFailure(error);
    }
  }
}
