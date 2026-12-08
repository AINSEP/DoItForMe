import { lstat, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

const catalogFile = 'models_cache.json';

async function readCatalog(file: string) {
  try {
    const info = await lstat(file);
    if (info.isFile() && info.size <= 8 * 1024 * 1024) return await readFile(file);
  } catch (error) {
    // Codex can populate the catalog on its own.
    reportCatalogCache(error);
  }
}

export function bindCodexCatalogCache() {
  let catalog: Promise<Buffer | undefined> | undefined;
  let published = 0;
  let version = 0;
  return async (home: { path: string; cleanup: () => Promise<void> }, env: Readonly<Record<string, string | undefined>>) => {
    const runVersion = ++version;
    const source = env['CODEX_HOME']?.trim() || join(homedir(), '.codex');
    const bytes = await (catalog ??= readCatalog(join(source, catalogFile)));
    const file = join(home.path, catalogFile);
    if (bytes) await writeFile(file, bytes, { mode: 0o600, flag: 'wx' }).catch(reportCatalogCache);
    let cleanup: Promise<void> | undefined;
    return { ...home, cleanup: () => cleanup ??= (async () => {
      try {
        const written = await readCatalog(file);
        if (written && !bytes?.equals(written) && runVersion > published) {
          published = runVersion;
          catalog = Promise.resolve(written);
        }
      } finally {
        await home.cleanup();
      }
    })() };
  };
}

function reportCatalogCache(error: unknown) {
  if (['ENOENT', 'EEXIST', 'EACCES'].includes(String((error as NodeJS.ErrnoException)?.code))) return;
  // Preserve the staged-home fallback. Keep private filesystem paths out of the log.
  console.warn('[difm] Codex catalog cache was unavailable.', error instanceof Error ? 'error' : 'rejection');
}
