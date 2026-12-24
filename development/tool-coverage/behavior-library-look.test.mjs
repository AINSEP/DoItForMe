import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { after, before } from 'node:test';
import { createFixture } from './fixture.mjs';
import { coverageTests } from './record.mjs';

const test = coverageTests(process.env.DIFM_COVERAGE_EVIDENCE);
let fixture;
before(async () => { fixture = await createFixture(); });
after(async () => { await fixture?.close(); });

// The shared fixture parses JSON receipts, while the MCP wire sends image replies
// as native content blocks. Read the exact call's wire reply left by the fixture engine.
async function capture(turn, command, input) {
  const request = { toolId: command, input };
  try { await turn.call('execute_delegated_tool', request); }
  catch (error) { if (!(error instanceof SyntaxError)) throw error; }
  const root = dirname(fixture.host.profile);
  for (const dir of await readdir(root, { withFileTypes: true })) {
    if (!dir.isDirectory() || !/^[a-f0-9-]{36}$/u.test(dir.name)) continue;
    const path = join(root, dir.name);
    for (const name of (await readdir(path)).filter((file) => /^\d+-call\.json$/u.test(file))) {
      const args = JSON.parse(await readFile(join(path, name), 'utf8'));
      if (args.name !== 'execute_delegated_tool' || !isDeepStrictEqual(args.arguments, request)) continue;
      const { result, error } = JSON.parse(await readFile(join(path, name.replace('-call', '-result')), 'utf8'));
      assert(!error, error);
      assert(!result.isError, JSON.stringify(result.content));
      return result.content;
    }
  }
  assert.fail('No wire response for ' + command);
}

/** A picture drawn by the browser, saved to Library and shared with the assistant. */
async function sharedPicture() {
  return fixture.page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 2000;
    canvas.height = 1000;
    const context = canvas.getContext('2d');
    context.fillStyle = '#c33';
    context.fillRect(0, 0, 2000, 1000);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    const library = window.difm.library;
    const dropped = await library.drop({ files: [new File([blob], 'Red wall.png', { type: 'image/png' })] });
    if (dropped.imported !== 1) throw new Error('Could not import the picture');
    const { items } = await library.request({ type: 'list', filter: { query: 'Red wall' } });
    const { id } = items.find((item) => item.name === 'Red wall.png');
    await library.request({ type: 'share', id, shared: true });
    return id;
  });
}

test('the assistant sees a picture saved in Library', ['library.look'], async () => {
  const id = await sharedPicture();
  await fixture.turn(async (turn) => {
    const content = await capture(turn, 'library.look', { reference: 'LIB:' + id });
    const image = content.find(({ type }) => type === 'image');
    assert.match(image.mimeType, /^image\/(?:png|jpeg)$/u);
    assert(Buffer.from(image.data, 'base64').length > 100);
    assert.match(content.find(({ type }) => type === 'text').text, /1600x800 px/u);
  });
});
