import assert from 'node:assert/strict';
import test from 'node:test';
import { EventType, type AGUIEvent } from '@ag-ui/core';
import { engineFailureAfterStepsCode, engineFailureCode } from '@difm/contracts';
import { DesktopChatTurn } from './chat-ag-ui-turn.ts';
import { signInNotices } from './chat-run-projection.ts';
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
