import assert from 'node:assert/strict';
import test from 'node:test';
import { credentialCardDirective, geminiToolsSetupCode } from '@difm/contracts';
import { createChatRunProjection, describeChatLaunchFailure, describeChatRunFailure } from './chat-run-projection.ts';
import { engineFailure } from './engine-failure.ts';
import { streamChatRun } from './chat-run-stream.ts';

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
    label: 'The approval card expired before anyone answered. Ask again if you still want to do it.',
  }]);
});

test('a Gemini setup problem keeps its instructions, and an unknown start error stays private', () => {
  const setup = 'Gemini tools are not set up. Approve them in Settings.';
  assert.equal(describeChatLaunchFailure(Object.assign(new Error(setup), { code: geminiToolsSetupCode }), 'antigravity'), setup);
  assert.equal(describeChatLaunchFailure(new Error('spawn /private/path ENOENT'), 'antigravity'),
    'The assistant could not start. You can retry your message.');
});

test('a reply stopped at its step limit keeps its partial answer and says so, with Continue', async () => {
  const pushed: unknown[] = [];
  let saved: Parameters<Parameters<typeof streamChatRun>[0]['finish']>[0] | undefined;
  await streamChatRun({ runId: 'run', agentId: 'claude', push: (event) => pushed.push(event), finish: (reply) => { saved = reply; },
    lifecycle: { stream: async ({ onEvent }: { onEvent: (event: never) => void }) => {
      onEvent({ kind: 'agent', payload: { type: 'text_delta', delta: 'Half of it.' } } as never);
      onEvent({ kind: 'end', payload: { status: 'succeeded', code: 0, reason: 'max_tool_turns' } } as never);
      return { kind: 'ok', unsubscribe: () => {} };
    } } as never });
  assert.equal(saved?.status, 'succeeded');
  assert.equal(saved?.content, 'Half of it.\n\nThis reply stopped at its step limit. Continue to let it finish.');
  const notice = { kind: 'status', code: 'max_tool_turns', label: 'This reply stopped at its step limit. Continue to let it finish.' };
  assert.deepEqual(saved?.events, [notice]);
  assert.deepEqual(pushed.at(-1), notice);
});

const causes: readonly [code: string, expected: RegExp][] = [
  ['AGENT_PROMPT_TOO_LARGE', /too long.*start a new chat/u],
  ['AGENT_BINARY_NOT_RESOLVED', /program was not found.*Install it/u],
  ['AGENT_MODEL_UNRESOLVED', /not supported.*Choose another/u],
  ['AGENT_RUNTIME_UNSUPPORTED', /not supported.*Choose another/u],
  ['MCP_BRIDGE_UNAVAILABLE', /tools this chat needs did not start.*Send your message again/u],
  ['NO_REPLY', /returned no reply.*Send your message again/u],
];

test('a known engine error code becomes a reviewed reason with a next step, never the raw text', () => {
  for (const [code, expected] of causes) {
    const run = createChatRunProjection({ agentId: 'codex' });
    run.accept({ kind: 'error', payload: { message: 'Private error text', error: { code, message: 'Private error text' } } });
    const [notice] = run.finish({ status: 'failed' }).events;
    assert.ok(notice?.kind === 'status');
    assert.match(notice.label, expected, code);
    assert.doesNotMatch(notice.label, /Private/u);
    assert.equal(engineFailure({ message: notice.label }), undefined, code);
    assert.equal(describeChatLaunchFailure(Object.assign(new Error('Private error text'), { code }), 'codex'), notice.label);
  }
});

test('refused permissions, empty replies and a failed tool server are told apart', () => {
  const label = (payload: { message: string; error?: { code: string; message: string; details?: unknown } }) =>
    describeChatRunFailure({ code: payload.error?.code, details: payload.error?.details, message: payload.message });
  const noReply = (reason: string) => label({ message: 'x', error: { code: 'NO_REPLY', message: 'x', details: { reason } } });
  assert.match(noReply('permission_denied') ?? '', /refused permission.*approve/u);
  assert.match(noReply('mcp_bridge_unavailable') ?? '', /tools this chat needs/u);
  assert.match(label({ message: 'Codex failed: permission denied in headless mode. agy: detail' }) ?? '', /refused permission/u);
  assert.match(label({ message: 'Codex returned no assistant text or tool activity. Please retry.' }) ?? '', /returned no reply/u);
  assert.match(label({ message: 'Codex failed: no output produced. fatal: detail' }) ?? '', /returned no reply/u);
  assert.match(label({ message: 'Could not load tools. (LIVE_CHAT_TOOL_SERVER_FAILED)', error: { code: 'AGENT_SPAWN_FAILED', message: 'x' } }) ?? '', /tools this chat needs/u);
});
