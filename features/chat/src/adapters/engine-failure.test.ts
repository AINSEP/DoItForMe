import assert from 'node:assert/strict';
import test from 'node:test';
import { EventType, type AGUIEvent } from '@ag-ui/core';
import { engineFailureAfterStepsCode, engineFailureCode } from '@difm/contracts';
import { DesktopChatTurn } from './chat-ag-ui-turn.ts';
import { createChatRunProjection, signInNotices } from './chat-run-projection.ts';
import { engineFailure, engineGoneNotice } from './engine-failure.ts';

test('a usage limit, a missing sign-in, an outage and a missing engine are engine failures; other errors are not', () => {
  for (const message of ['You have reached your usage limit.', 'HTTP 429 Too Many Requests', 'API Error: 529 overloaded_error', engineGoneNotice, ...signInNotices]) {
    assert.equal(engineFailure({ message }), engineFailureCode, message);
  }
  assert.equal(engineFailure({ message: 'usage limit', acted: true }), engineFailureAfterStepsCode);
  assert.equal(engineFailure({ message: 'The file could not be read.' }), undefined);
});

test('the failed reply carries the engine failure code to the window', () => {
  const events: AGUIEvent[] = [];
  const turn = new DesktopChatTurn({ owner: 'app', threadId: 'chat', runId: 'run' });
  turn.follow({ sink: (event) => events.push(event), replay: false });
  turn.finish({ status: 'failed', message: 'usage limit reached', acted: true });
  const failure = events.find((event) => event.type === EventType.RUN_ERROR);
  assert.equal(failure?.type === EventType.RUN_ERROR && failure.code, engineFailureAfterStepsCode);
});

test('standard and weekly usage limits reach the existing fallback through the run projection', () => {
  for (const message of ["You've hit your limit", "You've hit your weekly limit"]) {
    assert.equal(engineFailure({ message }), engineFailureCode);
    const projection = createChatRunProjection({ agentId: 'codex' });
    projection.accept({ kind: 'error', payload: { message } });
    const notice = projection.finish({ status: 'failed' }).events.find(({ kind }) => kind === 'status');
    assert.equal(notice?.label, 'The selected agent reached its usage limit.');
    const turn = new DesktopChatTurn({ owner: 'app', threadId: 'chat', runId: 'run' });
    const frames: AGUIEvent[] = [];
    turn.follow({ sink: (event) => frames.push(event), replay: false });
    turn.finish({ status: 'failed', message: notice?.label });
    const failure = frames.find((frame) => frame.type === EventType.RUN_ERROR);
    assert.equal(failure?.code, engineFailureCode);
    assert.equal(failure?.message, notice?.label);
  }
});

test('an immediate provider refusal needs no end event and drops raw diagnostics', async () => {
  const { streamChatRun } = await import('./chat-run-stream.ts');
  const replies: unknown[] = [];
  await streamChatRun({
    agentId: 'opencode', runId: 'run', finish: (reply) => { replies.push(reply); },
    lifecycle: { stream: async ({ onEvent }) => {
      onEvent({ kind: 'error', payload: { message: 'Free usage limit reached /private/example token=private-value' } } as import('@jini-ai/protocol').RunProtocolEvent);
      return { kind: 'ok', unsubscribe: () => undefined };
    } },
  });
  assert.equal(replies.length, 1);
  assert.match(JSON.stringify(replies), /reached its free usage limit/u);
  assert.doesNotMatch(JSON.stringify(replies), /private/u);
});
