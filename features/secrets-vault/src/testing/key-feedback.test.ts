import assert from 'node:assert/strict';
import test from 'node:test';
import { keyText } from '../core/api-keys-i18n.ts';
import { connectProblem, targetMatches } from '../react/api-keys/key-feedback.ts';

test('the target filter keeps labels that contain every typed word', () => {
  const labels = ['OpenAI', 'Google Gemini', 'Gmail', 'Google Calendar', 'Deepgram Transcription'];
  const shown = (query: string) => labels.filter((label) => targetMatches({ label, query }));
  assert.deepEqual(shown(''), labels);
  assert.deepEqual(shown('goo'), ['Google Gemini', 'Google Calendar']);
  assert.deepEqual(shown('  CALENDAR google '), ['Google Calendar']);
  assert.deepEqual(shown('slack'), []);
});

test('a sign-in failure shows the host reason, without the Electron prefix', () => {
  const reason = 'Save the Gmail OAuth client ID and client secret in Add your API keys > Plugins first, then select Sign in with browser again. Complete it in the app.';
  assert.equal(connectProblem(new Error(reason)), reason);
  assert.equal(connectProblem(new Error(`Error invoking remote method 'difm:command': Error: ${reason}`)), reason);
});

test('a cancelled sign-in shows nothing and odd failures fall back to the generic line', () => {
  assert.equal(connectProblem(new DOMException('stop', 'AbortError')), undefined);
  assert.equal(connectProblem('boom'), keyText.connectError);
  assert.equal(connectProblem(new Error('  ')), keyText.connectError);
});
