import { collectTurnGuidance } from './composition/turn-guidance.ts';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { askChoiceToolId } from '@difm/contracts';
import { bindDesktopTurnPolicy, type DesktopRunScope } from './desktop-agent-turn-policy.ts';

test('fresh and resumed desktop turns retain Trash and choice-card guidance', async () => {
  const policy = bindDesktopTurnPolicy({ routing: collectTurnGuidance(), readPath: () => undefined, taskTurnPlan: () => { throw new Error('Not a task runner turn'); }, toolIds: [askChoiceToolId] });
  const scope: DesktopRunScope = { externalWritesAllowed: false, toolProfile: 'full', libraryChatId: 'chat',
    approveInChat: async () => false, liveDocument: async () => { throw new Error('No live document needed'); } };
  const args = { input: { agentId: 'codex', prompt: 'Remove my appointment.' }, signals: null, workDir: '/tmp', runId: 'run' };
  for (const resumeSessionId of [undefined, 'prior-session']) {
    const { prompt, runOptions } = await policy.plan({ ...args, scope: { ...scope, resumeSessionId } });
    const instructions = `${runOptions.systemPromptOverlay ?? ''}\n${prompt}`;
    assert.match(instructions, /After moving something to Trash, stay on the current page\. Do not open Trash unless asked\./u);
    assert.match(instructions, /If the answer would change the result or the action is hard to reverse, use assistant_ask_choice.*Change nothing until the user answers\. Never ask for what you can look up\./u);
    assert.match(instructions, /deck\.open only when asked.*deck\.export by ID and saved revision.*current conversation.*Markdown link/u);
    assert.match(instructions, /A clarification is not approval/u);
  }
  const [skill, reference] = await Promise.all([
    readFile(new URL('../../../../plugins/agent/difm-playbook/skills/difm-playbook/SKILL.md', import.meta.url), 'utf8'),
    readFile(new URL('../../../../plugins/agent/difm-playbook/skills/difm-playbook/references/trash.json', import.meta.url), 'utf8'),
  ]);
  for (const text of [skill, JSON.parse(reference).en]) assert.match(text, /stay on the current page\. Do not open Trash unless asked\./u);
});
