import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { z } from 'zod';
import { revisionBinding } from '@difm/commands';
import { command, createDesktopCommands } from './commands/service.ts';

const agent = { actor: 'agent', origin: 'ai-run', scope: 'desktop', turn: 'turn-1' } as const;
const guide = 'Do a thing.\nUse when: never shown to a person.\nArguments: none.';

test('an approval window gets words for a person, never the assistant\'s usage guide', async (context) => {
  const db = new DatabaseSync(':memory:');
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
