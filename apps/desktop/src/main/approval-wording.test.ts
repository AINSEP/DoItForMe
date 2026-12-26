import { migrateAppStorage } from './app-storage-migrations.ts';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { z } from 'zod';
import type { ApprovalProposal, CommandCaller, PhoneReviewRequest } from '@difm/contracts';
import { revisionBinding } from '@difm/commands';
import { command, createDesktopCommands } from './commands/service.ts';

const agent = { actor: 'agent', origin: 'ai-run', scope: 'desktop', turn: 'turn-1' } as const;
const guide = 'Do a thing.\nUse when: never shown to a person.\nArguments: none.';

test('an approval window gets words for a person, never the assistant\'s usage guide', async (context) => {
  const db = new DatabaseSync(':memory:');
  await migrateAppStorage({ db, file: ':memory:' });
  const desktop = createDesktopCommands({ db, changed: () => {} });
  context.after(() => db.close());
  const input = z.strictObject({});
  for (const [id, approvalCopy] of [['sample.with', { title: 'Send it', summary: 'Sends the sample.', actionVerb: 'Send' }], ['sample.without', undefined]] as const) {
    desktop.registry.register(command({ id, description: guide, input, output: z.void(), outputSchema: {}, risk: 'external', approvalCopy,
      approvalBinding: revisionBinding('1', id, input, async () => 'same'), apply: async () => {} }));
    const run = desktop.registry.invoke(id, {}, agent).catch(() => {});
    for (let turn = 0; turn < 5 && !desktop.state().approvals.length; turn++) await nextTurn();
    const [card] = desktop.state().approvals;
    assert.equal(card?.description, approvalCopy?.summary ?? 'Review the details before allowing this action.');
    desktop.answer({ id: card!.id, approved: false });
    await run;
  }
});

const copy = { title: 'Send it?', summary: 'Sends the sample.', actionVerb: 'Send' };

async function sampleDesktop(context: TestContext, approve: Parameters<typeof createDesktopCommands>[0]['approve']) {
  const db = new DatabaseSync(':memory:');
  await migrateAppStorage({ db, file: ':memory:' });
  const desktop = createDesktopCommands({ db, changed: () => {}, approve });
  context.after(() => db.close());
  const input = z.strictObject({});
  for (const [id, preview] of [['sample.plain', undefined], ['sample.preview', { title: 'Send the invoice?', confirmLabel: 'Send invoice', detail: 'Invoice 12' }]] as const) {
    desktop.registry.register(command({ id, description: guide, input, output: z.void(), outputSchema: {}, risk: 'external', approvalCopy: copy,
      approvalBinding: revisionBinding('1', id, input, async () => 'same'), approval: () => preview, apply: async () => {} }));
  }
  return desktop;
}

test('chat card and window relay name the command the same way, and a preview\'s own words win', async (context) => {
  const relayed: { title: string; card: ApprovalProposal['descriptor']['metadata'] }[] = [];
  const desktop = await sampleDesktop(context, async ({ title, proposal }) => {
    relayed.push({ title, card: proposal!.descriptor.metadata });
    return false;
  });
  const signal = new AbortController().signal;
  for (const id of ['sample.plain', 'sample.preview']) await desktop.registry.invoke(id, {}, { ...agent, signal }).catch(() => {});
  assert.deepEqual(relayed, [
    { title: 'Send it?', card: { title: 'Send it?', summary: 'Sends the sample.', actionVerb: 'Send' } },
    { title: 'Send the invoice?', card: { title: 'Send the invoice?', summary: 'Sends the sample.', actionVerb: 'Send invoice' } },
  ]);
});

test('the phone review carries the same title and names what it is about', async (context) => {
  const asked: PhoneReviewRequest[] = [];
  const desktop = await sampleDesktop(context, undefined);
  const phone = { confirmReview: async (request: PhoneReviewRequest) => { asked.push(request); return { confirmed: false, result: { cancelled: true, reason: 'reject' } }; } };
  const caller = { ...agent, signal: new AbortController().signal, chatScope: { phone } } as unknown as CommandCaller;
  desktop.registry.register(command({ id: 'sample.remove', description: guide, input: z.strictObject({}), output: z.void(), outputSchema: {}, risk: 'destructive',
    approvalCopy: copy, approval: () => ({ title: 'Delete the invoice?', confirmLabel: 'Delete', detail: 'Invoice 12' }),
    approvalBinding: revisionBinding('1', 'sample.remove', z.strictObject({}), async () => 'same'), apply: async () => {} }));
  await desktop.registry.invoke('sample.remove', {}, caller).catch(() => {});
  assert.deepEqual(asked.map(({ remoteName, title, about }) => ({ remoteName, title, about })),
    [{ remoteName: 'sample.remove', title: 'Delete the invoice?', about: 'Invoice 12' }]);
});

test('a preview that only repeats its button as a title does not replace the command\'s own', async (context) => {
  const titles: string[] = [];
  const desktop = await sampleDesktop(context, async ({ title }) => { titles.push(title); return false; });
  desktop.registry.register(command({ id: 'sample.terse', description: guide, input: z.strictObject({}), output: z.void(), outputSchema: {}, risk: 'external',
    approvalCopy: copy, approval: () => ({ title: 'Run now', confirmLabel: 'Run now', detail: 'Morning summary' }),
    approvalBinding: revisionBinding('1', 'sample.terse', z.strictObject({}), async () => 'same'), apply: async () => {} }));
  await desktop.registry.invoke('sample.terse', {}, { ...agent, signal: new AbortController().signal }).catch(() => {});
  assert.deepEqual(titles, ['Send it?']);
});
