import assert from 'node:assert/strict';
import { test } from 'node:test';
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
