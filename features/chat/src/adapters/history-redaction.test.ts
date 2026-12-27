import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ChatMessage } from '@jini-ai/chat';
import { redactHistory } from './history-redaction.ts';

test('a long history is checked in batches, letting other work run between them', async () => {
  const history = Array.from({ length: 450 }, (_, n): ChatMessage => ({ id: 'm' + n, role: 'user',
    content: n === 449 ? 'password: hunter2-very-secret' : 'hello ' + n }));
  let turns = 0;
  let waiting = true;
  const tick = () => { turns++; if (waiting) setImmediate(tick); };
  setImmediate(tick);
  const safe = await redactHistory(history);
  waiting = false;
  assert.ok(turns >= 4, `${turns} turns`);
  assert.deepEqual(safe.map(({ id }) => id), history.map(({ id }) => id));
  assert.equal(safe[449]!.content.includes('hunter2-very-secret'), false);
});

test('saved transcripts omit internal dispatch calls and their results', async () => {
  const visible: NonNullable<ChatMessage['events']> = [
    { kind: 'tool_use', id: 'visible', name: 'task.list', input: {} },
    { kind: 'tool_result', toolUseId: 'visible', content: 'Unavailable', isError: true },
  ];
  const events: NonNullable<ChatMessage['events']> = [
    visible[0]!,
    { kind: 'tool_use', id: 'internal', name: 'difm_command_dispatch', input: { token: '[masked]', toolId: 'task.list' } },
    { kind: 'tool_result', toolUseId: 'internal', content: 'Internal failure', isError: true },
    visible[1]!,
  ];
  const [reply] = await redactHistory([{ id: 'reply', role: 'assistant', content: 'Finished.', events }]);
  assert.deepEqual(reply?.events, visible);
  assert.equal(events.length, 4);
});
