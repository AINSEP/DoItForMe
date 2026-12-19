import { collectTurnGuidance } from './composition/turn-guidance.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { taskTurnPlan } from '@difm/tasks/tools';
import { allowExternalWrites } from './desktop-chat-main.ts';
import { bindDesktopTurnPolicy } from './desktop-agent-turn-policy.ts';

// Apply to Jobs (readOnlyExternalTools) is enabled by default. Its rule must not reach plain chat.
const types: Record<string, { readOnlyExternalTools: boolean }> = { 'apply-to-jobs': { readOnlyExternalTools: true }, errand: { readOnlyExternalTools: false } };
const taskTypes: Record<string, string> = { job: 'apply-to-jobs', chore: 'errand' };
const tasks = {
  detail: ({ id }: { id: string }) => ({ task: { typeId: taskTypes[id] ?? '' } }),
  types: { get: ({ id }: { id: string }) => types[id] ?? { readOnlyExternalTools: false } },
} as unknown as Parameters<typeof allowExternalWrites>[0]['tasks'];

test('plain chat keeps external writes even with a read-only task type enabled; task runs stay read-only', () => {
  const policy = bindDesktopTurnPolicy({ routing: collectTurnGuidance(), readPath: () => undefined, taskTurnPlan, allowExternalWrites: allowExternalWrites({ tasks }) });
  const snapshot = (scope: object) => policy.snapshotScope({ scope: { externalWritesAllowed: false, libraryChatId: 'c', toolProfile: 'full', ...scope } as never });
  assert.equal(snapshot({})?.externalWritesAllowed, true, 'plain chat');
  assert.equal(snapshot({ task: { id: 'job', attemptId: 'a' } })?.externalWritesAllowed, false, 'Apply to Jobs task run');
  assert.equal(snapshot({ task: { id: 'chore', attemptId: 'a' } })?.externalWritesAllowed, false, 'task runs stay read-only (unattended)');
  assert.equal(snapshot({ skillLearning: true })?.externalWritesAllowed, false, 'text-only runs stay read-only');
});
