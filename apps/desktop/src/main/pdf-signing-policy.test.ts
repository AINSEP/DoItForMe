import { collectTurnGuidance } from './composition/turn-guidance.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { taskTurnPlan } from '@difm/tasks/tools';
import { bindDesktopTurnPolicy } from './desktop-agent-turn-policy.ts';

test('PDF guidance surfaces invalid dates and rules out silent retries', async () => {
  const policy = bindDesktopTurnPolicy({ routing: collectTurnGuidance(), readPath: () => undefined, taskTurnPlan });
  const scope = policy.snapshotScope({ scope: {
    externalWritesAllowed: false, libraryChatId: 'pdf-test-chat', toolProfile: 'full',
    workspace: { page: 'pdfs', timeZone: 'UTC' },
  } });
  const plan = await policy.plan({ input: { agentId: 'codex', prompt: 'Sign with date 13/45/2026' },
    scope, workDir: '.', signals: null } as Parameters<typeof policy.plan>[0]);
  const instructions = plan.runOptions.systemPromptOverlay ?? plan.prompt;
  assert.ok(instructions.includes('show the validation message to the user'));
  assert.ok(instructions.includes('Never retry with today or omit the rejected date'));
});
