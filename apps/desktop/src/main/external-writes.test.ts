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

test('chat and task runs may write; only a read-only task type asks for a card before writing', () => {
  const policy = bindDesktopTurnPolicy({ routing: collectTurnGuidance(), readPath: () => undefined, taskTurnPlan, allowExternalWrites: allowExternalWrites({ tasks }) });
  const snapshot = (scope: object) => policy.snapshotScope({ scope: { externalWritesAllowed: false, libraryChatId: 'c', toolProfile: 'full', ...scope } as never });
  assert.equal(snapshot({})?.externalWritesAllowed, true, 'plain chat');
  const job = snapshot({ task: { id: 'job', attemptId: 'a' } });
  assert.deepEqual([job?.externalWritesAllowed, job?.externalWritesNeedApproval], [true, true], 'Apply to Jobs task run');
  const chore = snapshot({ task: { id: 'chore', attemptId: 'a' } });
  assert.deepEqual([chore?.externalWritesAllowed, chore?.externalWritesNeedApproval], [true, false], 'other task runs');
  assert.equal(snapshot({ skillLearning: true })?.externalWritesAllowed, false, 'text-only runs stay read-only');
});
