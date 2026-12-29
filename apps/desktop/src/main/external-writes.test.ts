import { collectTurnGuidance } from './composition/turn-guidance.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { taskTurnPlan } from '@difm/tasks/tools';
import { bindDesktopTurnPolicy } from './desktop-agent-turn-policy.ts';

// The default task type's legacy read-only declaration cannot spill over into chat or add a blanket approval.
test('chat and task runs may write', () => {
  const policy = bindDesktopTurnPolicy({ routing: collectTurnGuidance(), readPath: () => undefined, taskTurnPlan });
  const snapshot = (scope: object) => policy.snapshotScope({ scope: { externalWritesAllowed: false, libraryChatId: 'c', toolProfile: 'full', ...scope } as never });
  assert.equal(snapshot({})?.externalWritesAllowed, true, 'plain chat');
  assert.equal(snapshot({ task: { id: 'job', attemptId: 'a' } })?.externalWritesAllowed, true, 'Apply to Jobs task run');
  assert.equal(snapshot({ task: { id: 'chore', attemptId: 'a' } })?.externalWritesAllowed, true, 'other task runs');
  assert.equal(snapshot({ skillLearning: true })?.externalWritesAllowed, false, 'text-only runs stay read-only');
});
