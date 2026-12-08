import assert from 'node:assert/strict';
import { EventType, type AGUIEvent } from '@ag-ui/core';
import type { ChatContextSlot, ChatRunStreamPort, ChatScopeReader, PhoneRunPersistencePort } from '@difm/contracts';
import type { RunProtocolEvent } from '@jini-ai/protocol';
import { ChatAgUiTurn } from '../adapters/chat-ag-ui-turn.js';

export function createChatRunStreamDouble() {
  const listeners = new Map<string, Set<(event: RunProtocolEvent) => void>>();
  const stream: ChatRunStreamPort['stream'] = async ({ runId, onEvent }) => {
    const attached = listeners.get(runId) ?? new Set();
    listeners.set(runId, attached);
    attached.add(onEvent);
    return { kind: 'ok', unsubscribe: () => { attached.delete(onEvent); } };
  };
  return { stream, emit: (runId: string, event: RunProtocolEvent) => {
    for (const listener of listeners.get(runId) ?? []) listener(event);
  } };
}

export function createChatContextDouble<Scope extends ChatContextSlot>() {
  const scopes = new Map<string, Scope>();
  const scopeOf: ChatScopeReader<Scope> = ({ runId }) => scopes.get(runId) ?? null;
  return { scopeOf, set: (runId: string, scope: Scope) => scopes.set(runId, scope), clear: (runId: string) => scopes.delete(runId) };
}

export function runChatRunDeliveryContractTests(factory: () => Pick<ChatAgUiTurn, 'follow' | 'project' | 'finish' | 'openPage'>) {
  const turn = factory();
  const live: AGUIEvent[] = [];
  const detached: AGUIEvent[] = [];
  const close = turn.follow({ sink: (event) => live.push(event), replay: true });
  const detach = turn.follow({ sink: (event) => detached.push(event), replay: true });
  detach();
  turn.openPage('office-docs');
  turn.project({ kind: 'text', text: 'A disposable reply.' });
  turn.finish({ status: 'succeeded' });
  const replay: AGUIEvent[] = [];
  turn.follow({ sink: (event) => replay.push(event), replay: true })();
  close();
  assert.equal(live[0]?.type, EventType.RUN_STARTED);
  assert.equal(live.at(-1)?.type, EventType.RUN_FINISHED);
  assert.equal(replay.at(-1)?.type, EventType.RUN_FINISHED);
  assert.equal(replay.some((event) => event.type === EventType.CUSTOM && event.name === 'difm.open-page'), false);
  assert.equal(detached.some((event) => event.type === EventType.RUN_FINISHED), false);
}

export function runPhoneRunPersistenceContractTests(factory: () => { store: PhoneRunPersistencePort; close?: () => void }) {
  const { store, close } = factory();
  try {
    const create = (i: number, thread = 'thread-a') => store.create({
      id: String(i), at: i, title: 'A disposable run', prompt: 'Prompt ' + i, channel: 'fixture', pairingId: 'pair-a', thread,
    });
    for (let i = 1; i <= 26; i++) create(i);
    const first = store.list();
    assert.equal(first.runs.length, 25);
    assert.equal(first.runs[0]?.id, '26');
    assert.deepEqual(store.list(first.next).runs.map(({ id }) => id), ['1']);
    assert.throws(() => create(1));
    assert.throws(() => store.detail('missing'));
    store.activity('1', 'Started', 'First');
    store.activity('1', 'Done', 'Second');
    store.file('1', 'artifact-a', 'result.csv');
    assert.throws(() => store.file('1', 'artifact-a', 'duplicate.csv'));
    assert.deepEqual(store.detail('1').activity.map(({ detail }) => detail), ['First', 'Second']);
    assert.deepEqual(store.detail('1').files, [{ id: 'artifact-a', name: 'result.csv' }]);
    store.finish('1', 'completed', 'Ready');
    store.finish('2', 'stopped', 'Canceled');
    create(27, 'thread-b');
    store.finish('27', 'completed', 'Other thread');
    assert.deepEqual(store.previous('thread-a'), [{ prompt: 'Prompt 1', result: 'Ready' }]);
    assert.equal(store.detail('2').status, 'stopped');
  } finally { close?.(); }
}

export const createChatTurnFixture = () => new ChatAgUiTurn({ runId: 'run-fixture', threadId: 'chat-fixture', owner: 'app' });
