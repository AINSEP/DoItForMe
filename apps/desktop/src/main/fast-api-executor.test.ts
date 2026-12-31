import { classifyAgentServiceFailure } from '@jini-ai/agent-runtime';
import { redactCardNumbers } from '@jini-ai/core/redaction';
import assert from 'node:assert/strict';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test, type TestContext } from 'node:test';
import { providerTurnAdapters, runProviderToolTurn } from '@jini-ai/agent-runtime/providers/tool-turn';
import { createInMemoryEventLog, createRunLifecycle } from '@jini-ai/daemon';
import { fastApiLabel, redactData, redactSecrets, rememberSecret } from '@difm/contracts';
import { z } from 'zod';
import { streamChatRun, type Reply } from './composition/bridges/chat-adapters.ts';
import { bindFastApiRuntime } from '../../../../plugins/agent/fast-api/executor.mts';

const chunk = (delta: object, finish: string | null = null) =>
  `data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;
const toolCall = { tool_calls: [{ index: 0, id: 'call', type: 'function', function: { name: 'notes_delete', arguments: '{"id":"a' } }] };

/** A provider on loopback, so the real adapter's own transport reads the reply. */
async function answer(t: TestContext, frames: string[], { drop = false, next }: {
  drop?: boolean;
  next?: (request: IncomingMessage, response: ServerResponse) => Promise<void>;
} = {}) {
  let requests = 0;
  const server = createServer(async (request, response) => {
    if (++requests > 1 && next) {
      await next(request, response);
      return;
    }
    response.writeHead(200, { 'Content-Type': 'text/event-stream' });
    for (const frame of frames) response.write(frame);
    if (drop) setTimeout(() => response.destroy(), 20);
    else response.end();
  });
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  t.after(() => { server.closeAllConnections(); server.close(); });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

/** The real provider turn, run lifecycle and chat projection; only the network is replaced. */
async function turn(baseUrl: string, toolResult = 'done') {
  const lifecycle = createRunLifecycle({ eventLog: createInMemoryEventLog({}) });
  const commands: string[] = [];
  const run = bindFastApiRuntime({ z, fastApiLabel, classifyAgentServiceFailure, providerTurnAdapters, runProviderToolTurn, redactData, redactSecrets, redactCardNumbers, rememberSecret })({
    lifecycle, keys: { resolve: async () => ({ protocol: 'openai', model: 'test-model', apiKey: 'test-key-value', baseUrl }) },
    bridge: { daemonUrl: 'http://127.0.0.1:1', credential: async () => 'test-run-bearer' } as never,
    catalog: () => [{ id: 'notes_delete', wireName: 'notes_delete', inputSchema: { type: 'object', properties: { id: { type: 'string' } } } }],
    executeCommand: (_, { name }) => { commands.push(name); return Promise.resolve({ content: toolResult }); },
  });
  const { run: status } = await lifecycle.start({ contextRef: 'test' }, { agentId: 'fast-api' });
  const runId = status.id;
  let reply: Reply | undefined;
  const streaming = streamChatRun({ lifecycle, runId, agentId: 'fast-api', finish: (value) => { reply = value; } });
  await run({ runId, agentId: 'fast-api', prompt: 'Write it all.', cwd: '/unused' });
  await streaming;
  const { state } = await lifecycle.waitForTerminal({ runId });
  return { state, reply: reply!, commands };
}

test('a reply cut off at the output limit succeeds, says it is incomplete and runs no half-written call', async (t) => {
  const { state, reply, commands } = await turn(await answer(t, [chunk({ content: 'Half of it.' }), chunk(toolCall), chunk({}, 'length'), 'data: [DONE]\n\n']));
  assert.equal(state, 'succeeded');
  assert.match(reply.cutOff ?? '', /cut off at its output limit/u);
  assert.equal(reply.content, `Half of it.\n\n${reply.cutOff}`);
  // How long the run took is saved with the reply, and differs from run to run.
  const [timing, ...notices] = reply.events;
  assert.ok(timing?.kind === 'usage' && (timing.durationMs ?? 0) > 0);
  assert.deepEqual(timing, { kind: 'usage', durationMs: timing.durationMs });
  assert.deepEqual(notices, [{ kind: 'status', code: 'output_limit', label: reply.cutOff }]);
  assert.deepEqual(commands, []);
});

test('a connection dropped mid-reply fails the run instead of saving the part as complete', async (t) => {
  const { state, reply } = await turn(await answer(t, [chunk({ content: 'Half of' })], { drop: true }));
  assert.equal(state, 'failed');
  assert.equal(reply.status, 'failed');
  assert.equal(reply.cutOff, undefined);
});

test('a finished reply has no cut-off notice', async (t) => {
  const { state, reply } = await turn(await answer(t, [chunk({ content: 'All of it.' }), chunk({}, 'stop'), 'data: [DONE]\n\n']));
  assert.deepEqual([state, reply.status, reply.content, reply.cutOff], ['succeeded', 'succeeded', 'All of it.', undefined]);
});

test('the assistant receives a tool result with its record UUID intact and its payment card masked', async (t) => {
  const id = '99509236-6604-4346-bfb9-1018cd24c66b';
  const testCard = '4111 1111 1111 1111';
  const received: unknown[] = [];
  const url = await answer(t, [chunk(toolCall), chunk({}, 'tool_calls'), 'data: [DONE]\n\n'], {
    next: async (request, response) => {
      const chunks: Buffer[] = [];
      for await (const data of request) chunks.push(Buffer.from(data));
      const body = z.object({ messages: z.array(z.object({ role: z.string(), content: z.unknown() })) });
      received.push(...body.parse(JSON.parse(Buffer.concat(chunks).toString())).messages
        .filter(({ role }) => role === 'tool').map(({ content }) => content));
      response.writeHead(200, { 'Content-Type': 'text/event-stream' });
      response.end(chunk({ content: 'Done.' }, 'stop') + 'data: [DONE]\n\n');
    },
  });
  const { state, commands, reply } = await turn(url, `Record ${id}, card ${testCard}`);
  assert.equal(state, 'succeeded');
  assert.deepEqual(commands, ['notes_delete']);
  const use = reply.events.find(event => event.kind === 'tool_use');
  const result = reply.events.find(event => event.kind === 'tool_result');
  assert.equal(use?.name, 'notes_delete');
  assert.equal(result?.toolUseId, use?.id);
  assert.ok(result?.content.includes(id));
  assert.ok(!JSON.stringify(reply).includes(testCard));
  assert.deepEqual(received, [`Record ${id}, card [REDACTED:credit_card]`]);
});

for (const [status, reason, expected] of [
  [401, 'Invalid API key', /API keys/u],
  [429, 'Too many requests', /usage limit/u],
  [503, 'Unavailable', /temporarily unavailable/u],
] as const) {
  test(`provider refusal ${status} explains the next step without quoting the provider`, async (t) => {
    const server = createServer((_, response) => {
      response.writeHead(status, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ error: { message: reason + ' test-key-value' } }));
    });
    await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
    t.after(() => { server.closeAllConnections(); server.close(); });
    const { state, reply } = await turn(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    assert.equal(state, 'failed');
    assert.doesNotMatch(JSON.stringify(reply), /test-key-value/u);
    assert.match(JSON.stringify(reply), expected);
  });
}
