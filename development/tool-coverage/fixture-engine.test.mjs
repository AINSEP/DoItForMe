// The synthetic engine must behave like the CLI in a live session: the app can send the next turn to the same process.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { test } from 'node:test';

test('a live session answers the next turn and exits when its input closes', { timeout: 20_000 }, async (context) => {
  const root = await mkdtemp(join(tmpdir(), 'difm-fixture-engine-'));
  const child = spawn(process.execPath, [join(import.meta.dirname, 'fixture-engine.mjs'), root, '--replay-user-messages'],
    { stdio: ['pipe', 'pipe', 'inherit'] });
  context.after(async () => { child.kill('SIGKILL'); await rm(root, { recursive: true, force: true }); });
  const exited = once(child, 'exit');
  const frames = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const write = (frame) => child.stdin.write(JSON.stringify(frame) + '\n');
  async function until(type) {
    for (;;) {
      const { value, done } = await Promise.race([frames.next(),
        new Promise((resolve) => setTimeout(() => resolve({ done: true }), 5_000).unref())]);
      assert.ok(!done, 'The engine sent no ' + type + ' frame.');
      const frame = JSON.parse(value);
      if (frame.type === type) return frame;
    }
  }
  const sessions = [];
  for (const turn of ['first', 'second']) {
    write({ type: 'control_request', request_id: turn, request: { subtype: 'mcp_set_servers', servers: {} } });
    assert.equal((await until('control_response')).response.request_id, turn);
    write({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'tool-coverage next question' }] } });
    sessions.push((await until('result')).session_id);
  }
  // One process is one session: the app reuses it only for the session id it saved from the last reply.
  assert.equal(sessions[1], sessions[0]);
  child.stdin.end();
  assert.deepEqual(await exited, [0, null]);
});
