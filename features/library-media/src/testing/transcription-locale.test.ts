import assert from 'node:assert/strict';
import { test } from 'node:test';
import { transcriptionCommands } from '../tools/transcription.js';

test('the upload approval writes the file size in the language chosen in the app', async () => {
  const commands = transcriptionCommands({
    locale: () => 'de-DE',
    request: () => ({ item: { name: 'Call.m4a', size: 1234567 }, plugin: { name: 'Speech' }, provider: { origin: 'https://speech.invalid' } }),
  } as unknown as Parameters<typeof transcriptionCommands>[0]);
  const upload = commands.find(({ info }) => info.id === 'library.transcribe')! as unknown as {
    prepare: (input: unknown, caller: unknown) => { approval: () => { detail: string } | Promise<{ detail: string }> } };
  const prepared = upload.prepare({ reference: 'LIB:00000000-0000-4000-8000-000000000001', provider: 'speech' }, { actor: 'agent' });
  assert.match((await prepared.approval()).detail, /1\.234\.567 B/u);
});
