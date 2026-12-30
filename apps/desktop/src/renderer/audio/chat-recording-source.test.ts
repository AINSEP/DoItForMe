import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { maxAudioBytes } from '../../contracts/audio.ts';
import { createChatRecordingSource } from './chat-recording-source.ts';


function installProperty(t: TestContext, target: object, key: string, value: unknown) {
  const previous = Object.getOwnPropertyDescriptor(target, key);
  Object.defineProperty(target, key, { configurable: true, value });
  t.after(() => {
    if (previous) Object.defineProperty(target, key, previous);
    else Reflect.deleteProperty(target, key);
  });
}

function stubMicrophone(t: TestContext, packet: Blob) {
  const stopTrack = t.mock.fn();
  class Recorder {
    state = 'inactive';
    ondataavailable?: (event: { data: Blob }) => void;
    onstop?: () => void;
    start() { this.state = 'recording'; }
    stop() {
      this.state = 'inactive';
      this.ondataavailable?.({ data: packet });
      this.onstop?.();
    }
  }
  installProperty(t, navigator, 'mediaDevices', { getUserMedia: async () => ({ getTracks: () => [{ stop: stopTrack }] }) });
  installProperty(t, globalThis, 'MediaRecorder', Recorder);
  return stopTrack;
}

test('Jini recorder sends the actual audio type and base64 through the host port', async (t) => {
  const stopTrack = stubMicrophone(t, new Blob(['abc'], { type: 'audio/webm;codecs=opus' }));
  const transcribe = t.mock.fn(async () => 'spoken');
  const source = createChatRecordingSource(transcribe);
  assert.deepEqual(await source.isAvailable(), { available: true });
  const capture = source.createCapture();
  await capture.start();
  assert.equal((await capture.stopAndTranscribe()).text, 'spoken');
  assert.deepEqual(transcribe.mock.calls[0]?.arguments, [{ mime: 'audio/webm', base64: 'YWJj' }]);
  assert.equal(stopTrack.mock.callCount(), 1);
});

test('unsupported MIME never reaches the transcription provider', async (t) => {
  stubMicrophone(t, new Blob(['abc'], { type: 'video/webm' }));
  const capture = createChatRecordingSource(async () => assert.fail('Unexpected transcription')).createCapture();
  await capture.start();
  await assert.rejects(capture.stopAndTranscribe(), /format or size is unsupported/u);
});

test('encoded capture is capped at the DIFM contract byte limit', async (t) => {
  stubMicrophone(t, new Blob([new Uint8Array(maxAudioBytes + 1)], { type: 'audio/webm' }));
  const capture = createChatRecordingSource(async () => assert.fail('Unexpected transcription')).createCapture();
  await capture.start();
  await assert.rejects(capture.stopAndTranscribe(), { code: 'recording-too-large' });
});
