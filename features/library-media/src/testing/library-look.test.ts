import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import sharp from 'sharp';
import { createLibraryPicture } from '../adapters/look.js';
import { imageProcessor } from '../adapters/sharp.js';
import type { LibraryItem } from '../core/index.js';
import { buildLibraryTools } from '../tools/library.js';

let directory: string;
before(async () => { directory = await mkdtemp(path.join(tmpdir(), 'difm-look-')); });
after(async () => { await rm(directory, { recursive: true, force: true }); });

const id = '00000000-0000-4000-8000-000000000001';
const reference = 'LIB:' + id;
const picture = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: '#c33' } });

async function library(bytes: Uint8Array, stored: Partial<LibraryItem> = {}) {
  const filePath = path.join(directory, crypto.randomUUID());
  await writeFile(filePath, bytes);
  const item = { id, name: 'Holiday.png', mime: 'image/png', kind: 'image', size: bytes.length, tags: [], source: 'upload',
    created: '2026-01-01T00:00:00.000Z', shared: true, sha256: 'a', ...stored } as LibraryItem;
  const readPicture = createLibraryPicture({ files: { blobPath: () => filePath }, images: imageProcessor, longEdge: 1600 });
  const tools = buildLibraryTools({
    library: { get: () => item, links: () => [] }, readPicture, chatForRun: () => 'chat',
    readText: async () => null, supportsWord: () => false,
  } as unknown as Parameters<typeof buildLibraryTools>[0]);
  const run = async (name: string, signal = new AbortController().signal) => {
    const definition = tools.find(({ info }) => info.id === name)! as unknown as {
      prepare: (input: unknown, caller: unknown) => { apply: () => Promise<{ output: unknown }> } };
    const caller = { actor: 'agent', origin: 'ai-run', scope: 'chat', turn: 'run',
      tool: { context: { principal: { id: 'desktop-operator' }, run: { id: 'run' }, signal } } };
    return (await definition.prepare({ reference }, caller).apply()).output;
  };
  return { item, run };
}

type Reply = { content: [{ type: string; mimeType: string; data: string; title: string }, { type: string; text: string }] };
async function look(bytes: Uint8Array, stored?: Partial<LibraryItem>) {
  const { run } = await library(bytes, stored);
  const reply = await run('library.look') as Reply;
  const [image, note] = reply.content;
  const { width, height, format } = await sharp(Buffer.from(image.data, 'base64')).metadata();
  return { image, note, width, height, format };
}

test('a large picture arrives as an image made to the long edge of a PDF page', async () => {
  const seen = await look(await picture(3200, 800).png().toBuffer());
  assert.equal(seen.image.type, 'image');
  assert.equal(seen.image.title, 'Holiday.png');
  assert.equal(seen.image.mimeType, `image/${seen.format}`);
  assert.deepEqual([seen.width, seen.height], [1600, 400]);
  assert.match(seen.note.text, /1600x400 px/u);
});

test('the bytes decide the type: a wrong stored type still works, a non-picture is refused', async () => {
  const jpeg = await picture(20, 10).jpeg().toBuffer();
  assert.equal((await look(jpeg, { name: 'notes.txt', mime: 'image/png' })).format, 'jpeg');
  for (const bytes of [Buffer.from('%PDF-1.7\n%more'), Buffer.from('just words')]) {
    await assert.rejects(look(bytes), /is not a picture the app can show/u);
  }
  await assert.rejects(look(jpeg, { kind: 'other' }), /is not a picture the app can show/u);
});

test('an SVG arrives as PNG, never as SVG', async () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20" fill="red"/></svg>';
  const seen = await look(Buffer.from(svg), { name: 'drawing.svg', mime: 'image/svg+xml' });
  assert.equal(seen.image.mimeType, 'image/png');
  assert.equal(seen.format, 'png');
  assert(!Buffer.from(seen.image.data, 'base64').includes('<svg'));
});

test('a damaged or oversized picture gets a plain refusal', async () => {
  const whole = await picture(200, 200).png().toBuffer();
  await assert.rejects(look(whole.subarray(0, 60)), /could not be opened/u);
  await assert.rejects(look(whole, { size: 65 * 1024 * 1024 }), /too large to look at/u);
});

test('an item the chat may not read is refused with the same message as library.get', async () => {
  const { run } = await library(await picture(4, 4).png().toBuffer(), { shared: false });
  const message = async (name: string) => run(name).then(() => assert.fail(name), (error: Error) => error.message);
  assert.equal(await message('library.look'), await message('library.get'));
  assert.match(await message('library.look'), /unavailable/u);
});

test('a cancel stops the read', async () => {
  const controller = new AbortController();
  const stuck = createLibraryPicture({ files: { blobPath: () => path.join(directory, 'stuck') }, longEdge: 1600,
    images: { ...imageProcessor, prepare: () => { queueMicrotask(() => controller.abort()); return new Promise(() => {}); } } });
  await writeFile(path.join(directory, 'stuck'), await picture(4, 4).png().toBuffer());
  await assert.rejects(stuck({ item: { kind: 'image', size: 1, sha256: 'a' } as LibraryItem, signal: controller.signal }), { name: 'AbortError' });
});

test('looking at a picture writes nothing to the log', async (t) => {
  const written: unknown[] = [];
  for (const name of ['log', 'info', 'warn', 'error', 'debug'] as const) t.mock.method(console, name, (...args: unknown[]) => written.push(args));
  await look(await picture(4, 4).png().toBuffer());
  await assert.rejects(look(Buffer.from('nothing')));
  assert.deepEqual(written, []);
});
