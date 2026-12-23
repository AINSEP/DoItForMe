import assert from 'node:assert/strict';
import test from 'node:test';
import { credentialCardDirective } from '@difm/contracts';
import { createChatRunProjection } from './chat-run-projection.ts';

test('a silent failed run saves a terminal reason even without a forced shutdown', () => {
  const run = createChatRunProjection({ agentId: 'codex' });
  assert.deepEqual(run.finish({ status: 'failed' }), { content: '', status: 'failed',
    events: [{ kind: 'status', code: 'run_terminal', label: 'The assistant could not finish the reply. You can retry your message.' }] });
});

test('a failed credential directive stays hidden but still records a terminal reason', () => {
  const run = createChatRunProjection({ agentId: 'claude', allowCredentialDirective: true,
    push: () => assert.fail('a credential directive must stay private') });
  run.accept({ kind: 'agent', payload: { type: 'text_delta', delta: credentialCardDirective + 'private' } });
  const reply = run.finish({ status: 'failed' });
  assert.equal(reply.content, '');
  assert.deepEqual(reply.events, [{ kind: 'status', code: 'run_terminal', label: 'The assistant could not finish the reply. You can retry your message.' }]);
});

test('an expired delete gets a plain terminal reason without the provider text', () => {
  const run = createChatRunProjection({ agentId: 'codex' });
  run.accept({ kind: 'error', payload: {
    message: 'Private error text',
    error: { code: 'EXPIRED', message: 'Private error text' },
  } });
  assert.deepEqual(run.finish({ status: 'failed' }).events, [{
    kind: 'status', code: 'run_terminal',
    label: 'The approval card expired before anyone answered. Ask again if you still want to delete it.',
  }]);
});
