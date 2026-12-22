import assert from 'node:assert/strict';
import test from 'node:test';
import { callWithCredential, type CredentialTools } from '../adapters/external-mcp-elicitation.ts';

test('a token saved after the run ended is still attached, after the target is checked again', async () => {
  const run = new AbortController();
  const attached: string[] = [];
  let attach: Parameters<CredentialTools['ask']>[0]['attach'] | undefined;
  let targetChanged = false;
  await callWithCredential({
    call: { name: 'search', arguments: {} },
    source: { id: 'server', config: { transport: 'http', label: 'Server', url: 'https://example.test/mcp' } },
    schema: { properties: { credentialId: { type: 'string', 'x-difm-credential': 'bearer-token' } } },
    readOnly: true,
    send: async () => ({ isError: true, content: [], structuredContent: { difmElicitation: { kind: 'bearer-token' } } }),
    credentials: { ask: async (input) => { attach = input.attach; run.abort(); return undefined; } },
    mcp: { credentialRef: () => undefined, attachCredential: ({ credentialId }) => { attached.push(credentialId); } },
    context: { executionId: 'execution', principal: { id: 'desktop-operator', roles: ['owner'] }, run: { id: 'run' }, input: {}, signal: run.signal },
    check: () => run.signal.throwIfAborted(),
    checkTarget: () => { if (targetChanged) throw new Error('changed'); },
  });
  attach!({ id: 'first', signal: new AbortController().signal });
  assert.deepEqual(attached, ['first']);
  targetChanged = true;
  assert.throws(() => attach!({ id: 'second', signal: new AbortController().signal }), /changed/u);
  assert.deepEqual(attached, ['first']);
});
