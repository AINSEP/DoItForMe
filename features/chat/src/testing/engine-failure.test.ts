import assert from 'node:assert/strict';
import test from 'node:test';
import { EventType } from '@ag-ui/core';
import { interpolate } from '@jini-ai/core/text';
import { engineFailureAfterStepsCode, engineFailureCode } from '@difm/contracts';
import { createEngineFailure, nextTryTurn } from '../react/engine-failure.ts';

const t = (key: string, vars?: Parameters<typeof interpolate>[0]['vars']) => interpolate({ template: key, vars });
type Messages = Parameters<typeof nextTryTurn>[0]['messages'];
const asked = { id: 'ask', role: 'user' as const, content: 'Email the report' };

test('only an engine failure is offered to another engine, and a new send clears it', () => {
  const failure = createEngineFailure();
  failure.start('codex');
  failure.observe({ type: EventType.RUN_ERROR, message: 'Stopped by the user.', code: 'abort' });
  assert.equal(failure.get(), null);
  failure.observe({ type: EventType.RUN_ERROR, message: 'limit', code: engineFailureCode });
  assert.deepEqual(failure.get(), { agentId: 'codex', acted: false });
  failure.start('claude');
  assert.equal(failure.get(), null);
  failure.observe({ type: EventType.RUN_ERROR, message: 'limit', code: engineFailureAfterStepsCode });
  assert.deepEqual(failure.get(), { agentId: 'claude', acted: true });
});

test('the unanswered message goes again as written when nothing ran for it', () => {
  const messages: Messages = [asked, { id: 'reply', role: 'assistant', content: '' }];
  assert.equal(nextTryTurn({ messages, acted: false, t })?.text, 'Email the report');
});

test('after steps ran, the new engine is told what happened instead of getting the request as new', () => {
  const messages: Messages = [asked, { id: 'reply', role: 'assistant', content: '', events: [
    { kind: 'tool_use', id: '1', name: 'mcp__jini__execute_delegated_tool', input: { toolId: 'mail.send' } },
    { kind: 'tool_result', toolUseId: '1', content: 'sent', isError: false },
    { kind: 'tool_use', id: '2', name: 'Bash', input: {} },
  ] }];
  const text = nextTryTurn({ messages, acted: false, t })?.text ?? '';
  assert.match(text, /Do not run finished steps again/);
  assert.match(text, /Finished steps: Mail Send/);
  assert.match(text, /Steps without a confirmed result: Bash/);
  assert.match(text, /My request was: Email the report/);
});

test('a command the app saw run is enough to hold the request back, without tool events', () => {
  assert.match(nextTryTurn({ messages: [asked], acted: true, t })?.text ?? '', /stopped partway/);
});

test('continuation translates delegated and direct step labels without exposing identifiers', () => {
  const messages: Messages = [asked, { id: 'reply', role: 'assistant', content: '', events: [
    { kind: 'tool_use', id: '1', name: 'execute_delegated_tool', input: { toolId: 'note.create' } },
    { kind: 'tool_result', toolUseId: '1', content: 'ok', isError: false },
    { kind: 'tool_use', id: '2', name: 'mcp__jini__sheet.read_range', input: {} },
  ] }];
  const translate: typeof t = (key, vars) => key === 'Note Create' ? 'Crear nota' : t(key, vars);
  const text = nextTryTurn({ messages, acted: true, t: translate })!.text;
  assert.match(text, /Finished steps: Crear nota/u);
  assert.match(text, /Steps without a confirmed result: Sheet Read Range/u);
  assert.doesNotMatch(text, /note\.create|mcp__|read_range|execute_delegated/u);
});

test('trying a turn again keeps the folders added to it', () => {
  const messages = [{ id: 'u1', role: 'user', content: 'Summarise these', folders: ['Harbor festival/Maps'] }] as Messages;
  assert.deepEqual(nextTryTurn({ messages, acted: false, t: (key: string) => key })?.folders, ['Harbor festival/Maps']);
});
