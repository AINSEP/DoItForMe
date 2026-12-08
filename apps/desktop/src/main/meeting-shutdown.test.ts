import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { it } from 'node:test';
import type { CaptureInstruction } from '@difm/contracts/recording';
import { Recorder } from '../../../../plugins/agent/meetings/src/main/recorder.ts';
import { bindWindowDrain } from './window.ts';

const bytes = Buffer.from([9, 8, 7, 6]);
const clip = { mime: 'audio/webm', base64: bytes.toString('base64') } as const;
const file = { reference: 'LIB:fixture', name: 'recording.webm', path: '#/library/fixture' };

function fixture() {
  const client = {};
  const instructions: CaptureInstruction[] = [];
  const writes: Buffer[] = [];
  let finishWrite!: (saved: typeof file) => void;
  const writing = new Promise<typeof file>((resolve) => { finishWrite = resolve; });
  const recorder = new Recorder({
    capture: { isOpen: () => true, onClose: () => {}, send: (_, instruction) => { instructions.push(instruction); } },
    newId: () => 'meeting', now: () => 0, after: () => () => {},
    changed: () => {}, reportSaveFailure: (error) => assert.fail(String(error)), exists: () => true,
    save: async ({ bytes }) => { writes.push(bytes); return writing; },
  });
  const started = recorder.start(client);
  if (started.phase !== 'starting') assert.fail('Recording did not start');
  const { id } = started;
  return { client, recorder, instructions, writes, finishWrite, id };
}

it('stops the live meeting and waits for the final bytes and Library write on quit', async () => {
  const { client, recorder, instructions, writes, finishWrite, id } = fixture();
  await recorder.accept(client, { action: 'started', id });
  const closing = recorder.close();
  assert.deepEqual(instructions, [{ action: 'start', id }, { action: 'stop', id }]);
  assert.equal(recorder.status().phase, 'saving');
  const write = recorder.accept(client, { action: 'finished', id, audio: clip });
  assert.deepEqual(writes, [bytes]);
  const ended = await Promise.race([Promise.resolve(closing).then(() => 'closed'), new Promise<string>((done) => setImmediate(() => done('waiting')))]);
  assert.equal(ended, 'waiting');
  finishWrite(file);
  await closing;
  await write;
  assert.deepEqual(recorder.status(), { phase: 'saved', id, startedAt: 0, file });
});

it('waits for a write already in progress even if the capture sender disappears', async () => {
  const { client, recorder, instructions, writes, finishWrite, id } = fixture();
  await recorder.accept(client, { action: 'started', id });
  const write = recorder.accept(client, { action: 'finished', id, audio: clip });
  recorder.disconnect(client, 'Window closed');
  const closing = recorder.close();
  const ended = await Promise.race([Promise.resolve(closing).then(() => 'closed'), new Promise<string>((done) => setImmediate(() => done('waiting')))]);
  assert.equal(ended, 'waiting');
  finishWrite(file);
  await closing;
  await write;
  assert.deepEqual(instructions, [{ action: 'start', id }]);
  assert.deepEqual(writes, [bytes]);
  assert.equal(recorder.status().phase, 'saved');
});

it('keeps the window alive on repeated close until its renderer sends the recording and Library saves it', async () => {
  const { client, recorder, instructions, writes, finishWrite, id } = fixture();
  const window = new class extends EventEmitter {
    closed = false;
    isDestroyed() { return this.closed; }
    close() {
      let prevented = false;
      this.emit('close', { preventDefault: () => { prevented = true; } });
      if (!prevented) {
        this.closed = true;
        recorder.disconnect(client, 'Window closed');
      }
    }
  }();
  bindWindowDrain(window, () => recorder.closeWindow(client), ({ error }) => assert.fail(String(error)));

  // Close can arrive before the renderer's queued "started" message is processed.
  window.close();
  window.close();
  assert.deepEqual(instructions, [{ action: 'start', id }, { action: 'stop', id }]);
  assert.equal(window.closed, false);
  await recorder.accept(client, { action: 'started', id });
  assert.equal(recorder.status().phase, 'saving');
  const write = recorder.accept(client, { action: 'finished', id, audio: clip });
  assert.deepEqual(writes, [bytes]);
  assert.equal(window.closed, false);
  finishWrite(file);
  await write;
  assert.equal(window.closed, true);
  assert.equal(recorder.status().phase, 'saved');
  assert.throws(() => recorder.start(client), /window is closing/u);
  assert.equal(recorder.start({}).phase, 'starting');
});
