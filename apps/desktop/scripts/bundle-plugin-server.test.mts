import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { bundleTools } from './bundle-plugin-server.ts';

const plugins = path.resolve(import.meta.dirname, '../../../plugins/agent');
const calls = [
  ['weather', 'weather_forecast', { city: 'x' }, /Provide a city name/u],
  ['home-assistant', 'list_areas', {}, /Connect Home Assistant/u],
  ['email', 'channel_inspect', { credential: 'x' }, /Enter an email address, IMAP and SMTP/u],
] as const;

for (const [plugin, tool, input, answer] of calls) {
  test(`the packaged ${plugin} plugin runs on its own, away from the repository`, async (t) => {
    const folder = mkdtempSync(path.join(tmpdir(), 'difm-plugin-'));
    t.after(() => rmSync(folder, { recursive: true, force: true }));
    bundleTools(path.join(plugins, plugin, 'tools.mjs'), folder);
    assert.deepEqual(readdirSync(folder).sort(), ['THIRD-PARTY-NOTICES.txt', 'server.mjs']);
    const child = spawn(process.execPath, ['server.mjs'], { cwd: folder, stdio: ['pipe', 'pipe', 'inherit'], env: {} });
    const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: input } }) + '\n');
    const reply = JSON.parse((await lines.next()).value as string) as { result: { isError?: boolean; content: { text: string }[] } };
    child.stdin.end();
    assert.equal(reply.result.isError, true);
    assert.match(reply.result.content[0]!.text, answer);
  });
}
