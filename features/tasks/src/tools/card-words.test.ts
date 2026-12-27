import assert from 'node:assert/strict';
import test from 'node:test';
import type { TaskCommand } from './shared.ts';
import { registerTaskReferences } from './references.ts';
import { registerTaskRunner } from './runner.ts';

const agent = { actor: 'agent', origin: 'ai-run', scope: 'test', turn: 'test' } as const;
const id = '00000000-0000-4000-8000-000000000001';
const approvalId = '00000000-0000-4000-8000-000000000002';

function runner() {
  const commands = new Map<string, TaskCommand>();
  const detail = { task: { id, title: 'Apply for the role', typeId: 'job', waitsFor: [] }, execution: { review: { approvalId } },
    artifacts: [{ id: '00000000-0000-4000-8000-000000000003', kind: 'cover-letter', state: 'draft', content: 'Dear team' }] };
  const tasks = { typeFor: () => ({}), detail: () => detail,
    types: { list: () => [{ id: 'job', i18n: { en: { 'cover-letter': 'Cover letter' } } }] } };
  registerTaskRunner({ registry: { register: (command: TaskCommand) => { commands.set(command.info.id, command); } },
    tasks, packages: {}, ready: new Promise(() => {}), selected: () => null, available: () => [{ id: 'claude', available: true }],
    validateSelection: (input: unknown) => input,
    listAgents: async () => [{ id: 'claude', name: 'Claude Code', models: [{ id: 'model-x', label: 'Model X' }] }] } as never);
  return (command: string, input: unknown) => commands.get(command)!.prepare(input, agent).approval!();
}

test('the run card names the engine and model as the pickers do', async () => {
  const card = await runner()('task.run', { id, agentId: 'claude', model: 'model-x' });
  assert.equal(card?.detail, 'Apply for the role');
  assert.deepEqual(card?.rows, [{ label: 'Engine for this run', value: 'Claude Code' }, { label: 'Model for this run', value: 'Model X' }]);
  const plain = await runner()('task.run', { id, agentId: 'claude' });
  assert.deepEqual(plain?.rows?.[1], { label: 'Model for this run', value: 'Engine default', translateValue: true });
});

test('the review card words the decision as the task page button and names the draft kind', async () => {
  const card = await runner()('taskRun.review', { id, approvalId, decision: 'approve' });
  assert.equal(card?.detail, 'Apply for the role\n\nCover letter\nDear team');
  assert.deepEqual(card?.rows, [{ label: 'Decision', value: 'Approve and continue', translateValue: true }]);
  const edit = await runner()('taskRun.review', { id, approvalId, decision: 'edit', edits: [{ id: '00000000-0000-4000-8000-000000000003', content: 'Hi' }] });
  assert.match(edit?.detail ?? '', /Cover letter\nHi$/u);
});

test('the profile fact card labels the fact, its text and its source', async () => {
  const commands = new Map<string, TaskCommand>();
  registerTaskReferences({ registry: { register: (command: TaskCommand) => { commands.set(command.info.id, command); } },
    tasks: {}, tracker: {}, readTracker: () => assert.fail('unused') } as never);
  const card = await commands.get('task.saveReference')!.prepare(
    { kind: 'fact', key: 'Business address', value: '1 Sample Street', source: 'Invoice' }, agent).approval!();
  assert.deepEqual(card?.rows, [{ label: 'Fact', value: 'Business address' }, { label: 'Text', value: '1 Sample Street' },
    { label: 'Source', value: 'Invoice' }]);
});
