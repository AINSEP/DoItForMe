import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createJsonEventStreamHandler } from '@jini-ai/agent-runtime';
import { createInMemoryEventLog, createRunLifecycle } from '@jini-ai/daemon';
import type { EventLog } from '@jini-ai/protocol';
import { knownSecretValues, rememberSecret } from '@difm/contracts';
import { bindRunActivity } from './run-activity.ts';

const bearer = 'abcdefghijklmnopqrstuvwxyz123456';
const saved = 'saved-vault-value-91827';
const address = 'person@example.com';

async function finishedRun({ status, code, signal, output = `fatal: model not found\nAuthorization: Bearer ${bearer}\nvault ${saved} for ${address}\n` }: {
  status: 'failed' | 'succeeded'; code: number; signal: string | null; output?: string;
}) {
  const stored: Parameters<EventLog['append']>[0][] = [];
  const inner = createInMemoryEventLog({});
  const eventLog: EventLog = { ...inner, append: (input, options) => { stored.push(input); return inner.append(input, options); } };
  const activity = { begin: () => {}, finish: () => {} } as unknown as Parameters<typeof bindRunActivity>[0]['activity'];
  const { log } = bindRunActivity({ eventLog, activity, observeResult: () => {}, isStepPayload: () => false });
  const lifecycle = createRunLifecycle({ eventLog: log }, { readExactSecrets: () => knownSecretValues() });
  const { run } = await lifecycle.start({ contextRef: 'test' });
  await lifecycle.emit({ runId: run.id, input: { event: 'stderr',
    data: { chunk: output } } });
  await lifecycle.finish({ runId: run.id, status, code, signal, resumable: false });
  return stored;
}

test('a failed run keeps its exit code, signal and a redacted stderr tail', async () => {
  rememberSecret(saved);
  const stored = await finishedRun({ status: 'failed', code: 1, signal: 'SIGTERM' });
  const end = stored.find(({ event }) => event === 'end')!.data as {
    failure: { exitCode: number; signal: string; stderrTail: string }; reason: string;
  };
  assert.equal(end.failure.exitCode, 1);
  assert.equal(end.failure.signal, 'SIGTERM');
  assert.match(end.failure.stderrTail, /fatal: model not found/u);
  assert.match(end.reason, /fatal: model not found/u);
  const text = JSON.stringify(stored);
  for (const secret of [bearer, saved, address]) assert.equal(text.includes(secret), false, secret);
});

test('a successful run stores no error output', async () => {
  const stored = await finishedRun({ status: 'succeeded', code: 0, signal: null });
  assert.equal(JSON.stringify(stored).includes('model not found'), false);
  assert.equal('failure' in (stored.find(({ event }) => event === 'end')!.data as object), false);
});

test('a saved secret broken by the length limit leaves no fragment behind', async () => {
  rememberSecret(saved);
  const rest = ` ${'x'.repeat(9)}`.repeat(204);
  // The stored tail keeps the last 2048 characters, which here starts inside the secret.
  const stored = await finishedRun({ status: 'failed', code: 1, signal: null, output: `vault ${saved}${rest}` });
  const text = JSON.stringify(stored);
  assert.equal(text.includes('91827'), false);
  assert.match(text, /x{9}/u);
});

// The frames Jini's Codex parser reads: the live chat sends a reply as token deltas, `codex exec` as whole messages.
async function codexReply(frames: object[]) {
  const stored: Parameters<EventLog['append']>[0][] = [];
  const inner = createInMemoryEventLog({});
  const eventLog: EventLog = { ...inner, append: (input, options) => { stored.push(input); return inner.append(input, options); } };
  const activity = { begin: () => {}, finish: () => {} } as unknown as Parameters<typeof bindRunActivity>[0]['activity'];
  const { log } = bindRunActivity({ eventLog, activity, observeResult: () => {}, isStepPayload: ({ type }) => type === 'tool_use' });
  const lifecycle = createRunLifecycle({ eventLog: log }, { readExactSecrets: () => knownSecretValues() });
  const { run } = await lifecycle.start({ contextRef: 'test' });
  await lifecycle.emit({ runId: run.id, input: { event: 'start', data: { agentId: 'codex' } } });
  const events: object[] = [];
  const parser = createJsonEventStreamHandler({ kind: 'codex', onEvent: (event) => { events.push(event); } });
  parser.feed({ chunk: frames.map((frame) => JSON.stringify(frame) + '\n').join('') });
  parser.flush();
  for (const data of events) await lifecycle.emit({ runId: run.id, input: { event: 'agent', data } });
  await lifecycle.finish({ runId: run.id, status: 'succeeded', code: 0, signal: null, resumable: false });
  return (stored.find(({ event }) => event === 'end')!.data as { difmReply: string }).difmReply;
}

const deltas = (itemId: string, tokens: string[]) => tokens.map((delta) => ({ type: 'agent_message.delta', itemId, delta }));
const toolCall = ['item.started', 'item.completed'].map((type) => ({ type,
  item: { type: 'mcp_tool_call', id: 'call-1', server: 'difm', tool: 'navigate', arguments: {}, result: { content: [] } } }));
const first = 'I’ll open the Calendar page.';
const second = 'The [Calendar page](/calendar) is open.';

test('a live Codex reply joins its token deltas and keeps one break between messages', async () => {
  const reply = await codexReply([{ type: 'turn.started' },
    ...deltas('m1', ['I', '’ll', ' open', ' the', ' Calendar', ' page', '.']), ...toolCall,
    ...deltas('m2', ['The', ' [', 'Calendar', ' page', ']', '(/', 'calendar', ')', ' is', ' open', '.'])]);
  assert.equal(reply, `${first}\n\n${second}`);
});

test('a Codex reply sent as whole messages keeps one break between them', async () => {
  const messages = [first, second].map((text, index) => ({ type: 'item.completed', item: { type: 'agent_message', id: `m${index}`, text } }));
  assert.equal(await codexReply([{ type: 'turn.started' }, ...messages]), `${first}\n\n${second}`);
});

test('a saved secret split across Codex deltas is still masked', async () => {
  rememberSecret(saved);
  const reply = await codexReply([{ type: 'turn.started' }, ...deltas('m1', ['vault ', 'saved-vault', '-value-', '91827'])]);
  assert.equal(reply.includes('saved-vault'), false, reply);
  assert.equal(reply.includes('91827'), false, reply);
});
