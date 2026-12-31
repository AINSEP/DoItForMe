import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { text } from 'node:stream/consumers';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { frames, writeMessage } from '../../../plugins/agent/browser-tab/framing.mjs';

const host = fileURLToPath(new URL('../../chrome-native-host/host.mjs', import.meta.url));
const imports = new URL('./companion-imports.mjs', import.meta.url).href;
const origin = 'chrome-extension://' + 'a'.repeat(32) + '/';

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'companion-'));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  const config = join(dir, 'config.json');
  const socket = join(dir, 'app.sock');
  function start(payload) {
    writeFileSync(config, payload, { mode: 0o600 });
    const child = spawn(process.execPath, ['--import', imports, host, origin, config], { cwd: dir });
    t.after(() => { if (child.exitCode === null) child.kill(); });
    return { child, exit: once(child, 'exit'), errors: text(child.stderr) };
  }
  return { socket, start };
}

test('damaged registration reports how to reconnect and sends no partial message', async (t) => {
  const { start } = fixture(t);
  const { child, exit, errors } = start('{"origin":');
  assert.equal((await exit)[0], 1);
  assert.match(await errors, /check companion registration/u);
  assert.equal(await text(child.stdout), '');
});

test('the native host relays both directions and closes cleanly when the desktop disconnects', { timeout: 15000 }, async (t) => {
  const { socket, start } = fixture(t);
  const server = createServer();
  server.listen(socket);
  t.after(() => server.close());
  await once(server, 'listening');
  chmodSync(socket, 0o600);
  const connection = once(server, 'connection');
  const { child, exit, errors } = start(JSON.stringify({ origin, socket }));
  const [peer] = await Promise.race([connection, exit.then(async () => assert.fail(await errors))]);
  t.after(() => peer.destroy());
  const request = { type: 'share', origin: 'https://example.test' };
  const reply = { type: 'denied', message: 'Cancelled' };
  const incoming = frames(peer, 1024);
  const outgoing = frames(child.stdout, 1024);
  writeMessage(child.stdin, request);
  assert.deepEqual(JSON.parse((await incoming.next()).value.subarray(4)), request);
  writeMessage(peer, reply);
  assert.deepEqual(JSON.parse((await outgoing.next()).value.subarray(4)), reply);
  peer.end();
  assert.equal((await exit)[0], 0);
  assert.equal(await errors, '');
});
