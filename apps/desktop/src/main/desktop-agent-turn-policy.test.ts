import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { askChoiceToolId } from '@difm/contracts';
import { bindDesktopTurnPolicy, type DesktopRunScope } from './desktop-agent-turn-policy.ts';

test('fresh and resumed desktop turns retain Trash and choice-card guidance', async () => {
  const policy = bindDesktopTurnPolicy({ readPath: () => undefined, taskTurnPlan: () => { throw new Error('Not a task runner turn'); }, toolIds: [askChoiceToolId] });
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

test('eval host admission rejects unsupported engines before path setup', async () => {
  const scope: DesktopRunScope = { externalWritesAllowed: false, toolProfile: 'full', libraryChatId: 'chat',
    approveInChat: async () => false, liveDocument: async () => { throw new Error('No live document needed'); } };
  const args = { signals: null, workDir: '/tmp', runId: 'run' };
  const evalBrowser = { ainsep: { origin: 'https://example.test', root: '/tmp/ainsep' } };
  let reads = 0;
  const policy = bindDesktopTurnPolicy({ readPath: () => { reads += 1; return undefined; },
    taskTurnPlan: () => { throw new Error('Not a task runner turn'); }, toolIds: [askChoiceToolId], evalBrowser });
  await assert.rejects(async () => policy.plan({ ...args, input: { agentId: 'opencode', prompt: 'Open the page.' }, scope }),
    { message: 'This eval host supports only Claude Code, Codex, and Gemini (Antigravity).' });
  await assert.rejects(async () => policy.plan({ ...args, input: { agentId: 'antigravity', prompt: 'Open the page.' }, scope }),
    { message: 'AINSEP fixture runs require Claude Code or Codex. Gemini cannot enforce per-run browser isolation.' });
  assert.equal(reads, 0);
  for (const agentId of ['codex', 'claude']) {
    const { runOptions } = await policy.plan({ ...args, input: { agentId, prompt: 'Open the page.' }, scope });
    assert.match(runOptions.systemPromptOverlay ?? '', /You are the Do It For Me chat assistant\./u);
  }
  const withoutAinsep = bindDesktopTurnPolicy({ readPath: () => undefined, taskTurnPlan: () => { throw new Error('Not a task runner turn'); }, toolIds: [askChoiceToolId], evalBrowser: {} });
  await assert.doesNotReject(async () => withoutAinsep.plan({ ...args, input: { agentId: 'antigravity', prompt: 'Open the page.' }, scope }));
});
