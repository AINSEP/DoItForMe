import { describeFailure } from '../react/failure.ts';
import { tooShortToRedact } from '@difm/contracts';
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

test('a sign-in failure never shows raw exception text or the internal operation name', (context) => {
  context.mock.method(console, 'warn', () => {});
  assert.equal(connectProblem(new Error("Cannot read properties of undefined (reading 'id')")), keyText.connectError);
  assert.equal(connectProblem(new Error('[DIFM_INPUT] Cannot run operation mcp.signIn. Add the client ID first.')), 'Add the client ID first.');
});

test('vault dialogs show only known refusal copy across browser and Electron errors', () => {
  const stale = 'The credential changed. Reopen the latest version.';
  const fallback = 'Could not save.';
  assert.equal(describeFailure(new Error(stale), fallback), stale);
  assert.equal(describeFailure(new Error("Error invoking remote method 'difm:command': ToolInputError: [DIFM_VAULT_CHANGED] " + stale), fallback), stale);
  assert.equal(describeFailure(new Error('[DIFM_INPUT] Cannot run operation secrets.set_redact_in_chat. ' + tooShortToRedact), fallback), tooShortToRedact);
  assert.equal(describeFailure(new Error(stale + ' private data'), fallback), fallback);
  assert.equal(describeFailure(new Error('native exception'), fallback), fallback);
  assert.equal(describeFailure(new DOMException('private data', 'AbortError'), fallback), '');
});
