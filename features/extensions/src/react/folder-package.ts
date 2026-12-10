/**
 * A dropped or chosen plugin folder becomes one store-only ZIP in the renderer, so it goes through the same
 * reviewed preview → install path as a .zip package. Nothing here reads outside the files the person picked.
 */
export type FolderFile = { path: string; file: Blob };

const skipped = /(^|\/)(node_modules|\.git|__MACOSX)(\/|$)|(^|\/)\.DS_Store$/u;

/** Drop the folder's own name so `plugin.json` sits at the archive root, and leave out tooling folders. */
export function packageFolderFiles(files: readonly FolderFile[]): FolderFile[] {
  const paths = files.map(({ path }) => path.replace(/^\/+/u, ''));
  const [first] = paths;
  const top = first?.includes('/') ? first.slice(0, first.indexOf('/') + 1) : '';
  const shared = top && paths.every((path) => path.startsWith(top));
  return files.map((entry, index) => ({ ...entry, path: shared ? paths[index]!.slice(top.length) : paths[index]! }))
    .filter(({ path }) => path && !skipped.test(path));
}

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Store-only ZIP (no compression): small, dependency-free, and readable by every unzip implementation. */
export async function zipFolder(files: readonly FolderFile[], { maxBytes }: { maxBytes: number }): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const local: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  let total = 0;
  for (const { path, file } of files) {
    total += file.size;
    if (total > maxBytes) throw new Error('Choose one ZIP package up to 32 MiB.');
    const name = encoder.encode(path);
    const data = new Uint8Array(await file.arrayBuffer());
    const crc = crc32(data);
    const header = new DataView(new ArrayBuffer(30));
    // Signature, version 2.0, UTF-8 names, stored, 1980-01-01 00:00, CRC, sizes, name length.
    [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x0800, 2], [8, 0, 2], [10, 0, 2], [12, 33, 2], [14, crc, 4], [18, data.length, 4],
      [22, data.length, 4], [26, name.length, 2], [28, 0, 2]].forEach(([at, value, size]) => size === 4
      ? header.setUint32(at!, value!, true) : header.setUint16(at!, value!, true));
    const entry = new DataView(new ArrayBuffer(46));
    [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x0800, 2], [10, 0, 2], [12, 0, 2], [14, 33, 2], [16, crc, 4],
      [20, data.length, 4], [24, data.length, 4], [28, name.length, 2], [30, 0, 2], [32, 0, 2], [34, 0, 2], [36, 0, 2],
      [38, 0, 4], [42, offset, 4]].forEach(([at, value, size]) => size === 4
      ? entry.setUint32(at!, value!, true) : entry.setUint16(at!, value!, true));
    local.push(new Uint8Array(header.buffer), name, data);
    central.push(new Uint8Array(entry.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const centralSize = central.reduce((sum, part) => sum + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  const parts = [...local, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}

type Entry = { isFile: boolean; isDirectory: boolean; name: string; fullPath: string;
  file?: (success: (file: File) => void, failure: (error: unknown) => void) => void;
  createReader?: () => { readEntries: (success: (entries: Entry[]) => void, failure: (error: unknown) => void) => void } };

async function walk(entry: Entry, out: FolderFile[]) {
  if (entry.isFile && entry.file) {
    const file = await new Promise<File>((resolve, reject) => entry.file!(resolve, reject));
    out.push({ path: entry.fullPath, file });
    return;
  }
  if (!entry.isDirectory || !entry.createReader) return;
  const reader = entry.createReader();
  for (;;) {
    const batch = await new Promise<Entry[]>((resolve, reject) => reader.readEntries(resolve, reject));
    if (!batch.length) return;
    for (const child of batch) await walk(child, out);
  }
}

/** The files inside one dropped folder, or undefined when the drop held no folder (a .zip drop, for example). */
export async function droppedFolder(items: DataTransferItemList | undefined): Promise<FolderFile[] | undefined> {
  const entries = Array.from(items ?? []).flatMap((item) => {
    const entry = (item as DataTransferItem & { webkitGetAsEntry?: () => Entry | null }).webkitGetAsEntry?.();
    return entry ? [entry] : [];
  });
  const [folder] = entries;
  if (entries.length !== 1 || !folder?.isDirectory) return undefined;
  const out: FolderFile[] = [];
  await walk(folder, out);
  return out;
}
