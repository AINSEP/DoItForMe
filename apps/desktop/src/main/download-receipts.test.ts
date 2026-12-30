import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { appendFile, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import { passwordExportName } from '../contracts/downloads.ts';
import { migrateAppStorage } from './app-storage-migrations.ts';
import { bindLibraryFileActions } from './composition/bridges/library-files.ts';
import { createDownloadReceipts, maxDownloadLoadBytes } from './download-receipts.ts';
import { bindDownloads, trackDownload } from './downloads.ts';

async function fixture(t: TestContext) {
  const directory = await mkdtemp(path.join(tmpdir(), 'difm-receipts-'));
  const errors: unknown[] = [];
  const open: DatabaseSync[] = [];
  t.after(async () => { for (const db of open) db.close(); await rm(directory, { recursive: true, force: true }); });
  // A new database handle and new services stand in for an app restart.
  const start = async (options: Pick<Parameters<typeof createDownloadReceipts>[0], 'hash' | 'waitMs'> = {}) => {
    const appFile = path.join(directory, 'app.db');
    const db = new DatabaseSync(appFile);
    open.push(db);
    await migrateAppStorage({ db, file: appFile });
    const revealed: string[] = [];
    const store = createDownloadReceipts({ db, identify: async () => ({ mime: 'text/plain' }), report: (error) => errors.push(error), ...options });
    const downloads = bindDownloads({ directory, reveal: () => {}, changed: () => {},
      openFolder: async (folder) => { revealed.push(folder); return ''; } });
    downloads.bindReceipts(store);
    return { db, store, downloads, revealed };
  };
  const file = async (name: string, text = 'synthetic download') => {
    const target = path.join(directory, name);
    await writeFile(target, text);
    return target;
  };
  return { directory, errors, start, file };
}

function item(savePath: string, state: 'completed' | 'cancelled' | 'interrupted', name = path.basename(savePath)) {
  let done: ((event: unknown, state: string) => void) | undefined;
  return {
    getURL: () => 'https://example.test/report?access_token=secret-token',
    getFilename: () => name,
    getSavePath: () => savePath,
    setSaveDialogOptions: () => {},
    once: (_name: string, listener: (event: unknown, state: string) => void) => { done = listener; },
    finish: () => done?.({}, state),
  };
}

function track(downloads: ReturnType<typeof bindDownloads>, fake: ReturnType<typeof item>) {
  trackDownload(fake as unknown as Parameters<typeof trackDownload>[0], downloads);
  fake.finish();
}

test('receipts, the latest folder and the verified bytes survive a restart', async (t) => {
  const { directory, errors, start, file } = await fixture(t);
  const first = await start();
  track(first.downloads, item(await file('notes.txt'), 'completed'));
  await first.store.settled();
  const id = first.downloads.latest()!.id;

  const second = await start();
  assert.deepEqual(second.store.list(10).map(({ id, name, size, available }) => ({ id, name, size, available })),
    [{ id, name: 'notes.txt', size: 18, available: true }]);
  assert.equal((await second.store.load({ id })).bytes.toString(), 'synthetic download');
  assert.equal(await second.downloads.openFolder({}), true);
  assert.equal(await second.downloads.openFolder({ id }), true);
  assert.deepEqual(second.revealed, [directory, directory]);
  assert.deepEqual(errors, []);
});

test('only completed downloads are recorded, never their address or a password export', async (t) => {
  const { start, file } = await fixture(t);
  const { db, store, downloads } = await start();
  track(downloads, item(await file('cancelled.txt'), 'cancelled'));
  track(downloads, item(await file('broken.txt'), 'interrupted'));
  track(downloads, item(await file(passwordExportName), 'completed'));
  track(downloads, item(await file('report.txt'), 'completed'));
  await store.settled();
  const rows = db.prepare('SELECT * FROM download_receipts').all();
  assert.deepEqual(rows.map((row) => [row.name, row.source]), [['report.txt', 'browser']]);
  assert.doesNotMatch(JSON.stringify(rows), /secret-token|https:/u);
});

test('a changed, grown, moved, unknown or oversized download is refused', async (t) => {
  const { start, file } = await fixture(t);
  const { store } = await start();
  const record = async (name: string, text?: string) => {
    const id = randomUUID();
    const target = await file(name, text);
    store.record({ id, file: target, source: 'export' });
    await store.settled();
    return { id, target };
  };
  const edited = await record('edited.txt');
  await writeFile(edited.target, 'SYNTHETIC DOWNLOAD');
  await assert.rejects(store.load(edited), /changed after it was downloaded/u);
  const grown = await record('grown.txt');
  await appendFile(grown.target, '!');
  await assert.rejects(store.load(grown), /changed after it was downloaded/u);
  const moved = await record('moved.txt');
  await rename(moved.target, moved.target + '.elsewhere');
  await assert.rejects(store.load(moved), /moved or removed/u);
  assert.equal(store.list(10).find(({ id }) => id === moved.id)?.available, false);
  await assert.rejects(store.load({ id: randomUUID() }), /no download with that id/u);
  const large = await record('large.bin', 'x'.repeat(maxDownloadLoadBytes + 1));
  await assert.rejects(store.load(large), /larger than 25 MB/u);
});

test('only the newest 200 receipts are kept and pruning leaves the files', async (t) => {
  const { errors, start, file } = await fixture(t);
  const { store, db } = await start();
  const targets: string[] = [];
  const ids: string[] = [];
  for (let index = 0; index < 202; index++) {
    ids.push(randomUUID());
    targets.push(await file(`file-${index}.txt`));
    store.record({ id: ids[index]!, file: targets[index]!, source: 'export' });
  }
  await store.settled();
  assert.equal(db.prepare('SELECT count(*) AS count FROM download_receipts').get()?.count, 200);
  assert.equal(store.find(ids[0]!), undefined);
  assert.equal(store.find(ids[1]!), undefined);
  assert.equal(store.latest()?.id, ids[201]);
  assert.ok(targets.every((target) => existsSync(target)));
  assert.deepEqual(errors, []);
});

test('a file that cannot be hashed is reported and the download stays usable', async (t) => {
  const { directory, errors, start } = await fixture(t);
  const { store, downloads } = await start();
  const missing = path.join(directory, 'gone.txt');
  downloads.completed(missing);
  await store.settled();
  assert.equal(downloads.latest()?.path, missing);
  assert.equal(errors.length, 1);
  assert.deepEqual(store.list(10), []);
});

test('import by receipt saves the exact downloaded bytes and refuses a changed file', async (t) => {
  const { start, file } = await fixture(t);
  const { store, downloads } = await start();
  const target = await file('invoice.txt', 'synthetic invoice');
  const { id } = downloads.completed(target);
  await store.settled();
  const staged: string[] = [];
  const actions = bindLibraryFileActions({
    downloads, tasks: {} as never, dialog: {} as never, getWindow: () => undefined,
    files: { stageBytes: async ({ bytes }: { bytes: Uint8Array }) => { staged.push(Buffer.from(bytes).toString()); return {}; } } as never,
    library: { save: async ({ name, stage }: { name: string; stage(input: { name: string }): Promise<unknown> }) => {
      await stage({ name });
      return { id: 'saved' };
    } } as never,
  });
  const imports = actions.downloadReceipts!;
  assert.deepEqual(await imports.import([id]), { imported: 1, failed: [], ids: ['saved'] });
  assert.deepEqual(staged, ['synthetic invoice']);
  await writeFile(target, 'something else!!!');
  const refused = await imports.import([id]);
  assert.equal(refused.imported, 0);
  assert.match(refused.failed[0]!.message, /changed after it was downloaded/u);
  assert.equal(staged.length, 1);
});

test('listing does not wait for a hash that never finishes', async (t) => {
  const { start, file } = await fixture(t);
  const hash = (target: string) => target.endsWith('stuck.bin')
    ? new Promise<never>(() => {}) : Promise.resolve({ size: 18, sha256: 'a'.repeat(64), head: Buffer.alloc(0) });
  const { store, downloads } = await start({ hash, waitMs: 50 });
  downloads.completed(await file('stuck.bin'));
  downloads.completed(await file('later.txt'));
  assert.equal(await store.recorded(), false);
  assert.deepEqual(store.list(10).map(({ name }) => name), ['later.txt']);
});
