import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ObservabilityPort } from '@jini-ai/core/contracts/observability';
import { createDiagnostics } from '../composition/diagnostics/index.ts';
import { it } from 'node:test';
import type { Caller } from '@difm/commands';
import { documentCatalog } from '@difm/notes-office/tools';
import { createNodeGuardedHttpPorts } from '@jini-ai/platform/http/guarded';
import { bindPublicImage } from './public-web.ts';

type Reply = { status?: number; headers?: Record<string, string>; bytes?: Buffer };

const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

/** Fake DNS and transport: the real guard runs, and nothing leaves the machine. */
function reader(replies: Reply[], addresses: Record<string, string> = {}, observability?: ObservabilityPort) {
  const requested: { url: string; headers: string[] }[] = [];
  const read = bindPublicImage({
    observability,
    clock: createNodeGuardedHttpPorts({}).clock,
    dns: { resolve: async ({ hostname }) => [addresses[hostname] ?? '93.184.216.34'] },
    transport: {
      requestPinned: async () => { throw new Error('Images are streamed.'); },
      openPinned: async ({ request }) => {
        requested.push({ url: request.url, headers: Object.keys(request.headers ?? {}).map((name) => name.toLowerCase()) });
        const { status = 200, headers = {}, bytes = png } = replies.shift() ?? {};
        return { status, headers, body: (async function* () { yield bytes; })(), close: () => {} };
      },
    },
  });
  return { requested, read: (url: string) => read({ url }) };
}

it('returns a data image typed by its first bytes and sends no cookies or referrer', async () => {
  const fixture = reader([{ headers: { 'content-type': 'text/html' } }]);
  assert.deepEqual(await fixture.read('https://images.example.com/a'), { image: `data:image/png;base64,${png.toString('base64')}` });
  assert.equal(fixture.requested.length, 1);
  for (const header of ['cookie', 'authorization', 'referer']) assert.equal(fixture.requested[0]!.headers.includes(header), false);
});

for (const [type, bytes] of [
  ['jpeg', Buffer.from([255, 216, 255, 224])],
  ['gif', Buffer.from('GIF89a')],
  ['webp', Buffer.from('RIFF0000WEBP')],
] as const) {
  it(`accepts a ${type} file`, async () => {
    assert.deepEqual(await reader([{ bytes }]).read('https://images.example.com/a'),
      { image: `data:image/${type};base64,${bytes.toString('base64')}` });
  });
}

for (const [name, url] of [
  ['a private literal address', 'https://127.0.0.1/a.png'],
  ['a name that resolves to a private address', 'https://inside.example.com/a.png'],
] as const) {
  it(`refuses ${name} without connecting`, async () => {
    const fixture = reader([], { 'inside.example.com': '10.0.0.5' });
    assert.deepEqual(await fixture.read(url), { problem: 'private' });
    assert.equal(fixture.requested.length, 0);
  });
}

for (const [url, problem] of [['https://inside.example.com/a', 'private'], ['http://images.example.com/a', 'https']] as const) {
  it(`refuses a redirect with the ${problem} problem before following it`, async () => {
    const fixture = reader([{ status: 302, headers: { location: url } }], { 'inside.example.com': '10.0.0.5' });
    assert.deepEqual(await fixture.read('https://images.example.com/a'), { problem });
    assert.equal(fixture.requested.length, 1);
  });
}

for (const url of ['http://images.example.com/a.png', 'https://user:fixture@images.example.com/a.png', 'not an address']) {
  it(`asks for an https address instead of ${url}`, async () => {
    const fixture = reader([]);
    assert.deepEqual(await fixture.read(url), { problem: 'https' });
    assert.equal(fixture.requested.length, 0);
  });
}

for (const [name, reply, problem] of [
  ['an oversized body', { bytes: Buffer.concat([png, Buffer.alloc(2_000_000)]) }, 'size'],
  ['an oversized declared length', { headers: { 'content-length': '2000001' } }, 'size'],
  ['other bytes labelled as an image', { headers: { 'content-type': 'image/png' }, bytes: Buffer.from('<html></html>') }, 'type'],
  ['an SVG', { headers: { 'content-type': 'image/svg+xml' }, bytes: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>') }, 'type'],
  ['an HTTP error', { status: 404 }, 'unreachable'],
] as const) {
  it(`refuses ${name}`, async () => {
    assert.deepEqual(await reader([reply]).read('https://images.example.com/a'), { problem });
  });
}

const unused = () => assert.fail('Unexpected port call');

it('serves the toolbar through doc.insert_image as a read and refuses that form from the assistant', async () => {
  const fixture = reader([{}]);
  const commands = documentCatalog<Caller>({ importFiles: unused, insertImage: unused, readImage: ({ url }) => fixture.read(url),
    saveChat: unused, saveLocal: unused, exportChat: unused, exportLocal: unused });
  const command = commands.find((item) => item.info.id === 'doc.insert_image')!;
  const input = { local: { url: 'https://images.example.com/a' } };
  const prepared = command.prepare(input, { actor: 'user', origin: 'renderer', scope: 'window', turn: 'turn' });
  assert.equal(prepared.risk, 'read');
  const applied = await prepared.apply();
  const expected = `data:image/png;base64,${png.toString('base64')}`;
  assert.deepEqual(applied.output, { image: expected });
  const asked = command.prepare(input, { actor: 'agent', origin: 'ai-run', scope: 'chat', turn: 'turn' });
  await assert.rejects(async () => asked.apply(), /Pass url and revision/u);
});

it('records a real image import through the public reader using only transport metadata', async (t) => {
  const userData = await mkdtemp(join(tmpdir(), 'difm-image-trace-'));
  const diagnostics = await createDiagnostics({ userData, version: 'test', role: 'site-server' });
  t.after(async () => {
    await diagnostics.closeTraces();
    await rm(userData, { recursive: true, force: true });
  });
  const fixture = reader([{ status: 200 }], {}, diagnostics.queryObservability);
  assert.deepEqual(await fixture.read('https://images.example.com/private-path?token=private-value'),
    { image: `data:image/png;base64,${png.toString('base64')}` });
  const report = await diagnostics.localObservability!.reader.readTimings({ kinds: ['http.outbound'] });
  assert.ok(report.rows.some(({ name, count, failed }) => name.includes('images.example.com') && count === 1 && failed === 0), JSON.stringify(report));
  assert.doesNotMatch(JSON.stringify(report), /private-path|private-value/u);
});
