import assert from 'node:assert/strict';
import test from 'node:test';
import { readWorkspaceContext, sectionsFor } from '@difm/contracts';
import { buildWorkspaceSectionTool } from './workspace-tools.ts';

test('the assistant can switch the AI agent tab to BYOK with the section command', async () => {
  assert.ok(sectionsFor('settings').includes('execution-byok'));
  const chosen: string[] = [];
  const command = buildWorkspaceSectionTool(() => ({ workspace: readWorkspaceContext('#/settings?tab=execution'),
    selectWorkspaceSection: (section: string) => { chosen.push(section); } }) as never);
  const context = { principal: { id: 'desktop-operator' }, run: { id: 'run' }, signal: new AbortController().signal };
  await command.prepare({ section: 'execution-byok' },
    { actor: 'agent', origin: 'ai-run', scope: 'test', turn: 'test', tool: { context } } as never).apply();
  assert.deepEqual(chosen, ['execution-byok']);
  assert.equal(readWorkspaceContext('#/settings?tab=execution-byok')?.section, 'execution-byok');
});
