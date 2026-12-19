import { revisionBinding, CommandRefusal } from '@difm/commands';
import { z } from 'zod';
import { secretAnswer, secretCreate, secretRedact, secretRotate, secretVersion } from '@difm/contracts';
import { defineCommand, jsonOutput, type Caller, type CommandRegistry } from '@difm/commands';
import type { SecretCards } from '../adapters/secret-cards.ts';
import { publicSecret, tooShortMessage, type DesktopSecrets } from '../adapters/secrets.ts';

type Reference = { id: string };
export type SecretCommandPorts = { secrets: Pick<DesktopSecrets, 'list' | 'inventory' | 'create' | 'rotate' | 'delete' | 'setRedactInChat'>; cards: Pick<SecretCards, 'answer'>;
  usedBy(reference: Reference): string[];
  rotated(reference: Reference): void;
  prepareDelete(reference: Reference): () => void;
};

/** secrets.set_redact_in_chat: turning it on needs no review; the agent turning it off needs owner approval. */
function setRedactCommand<C extends Caller>(secrets: SecretCommandPorts['secrets']) {
  return defineCommand<C>()({ output: jsonOutput,
    id: 'secrets.set_redact_in_chat', input: secretRedact,
    approvalBinding: revisionBinding('1', 'secrets.set_redact_in_chat', secretRedact, async ({ id }) => JSON.stringify((await secrets.list()).find((row) => row.id === id)?.revision ?? null)),
    description: 'Turn "Redact in chat" on or off for one saved credential. When on, its exact value is hidden as [REDACTED] in chat, logs and tool results. Find id and revision (pass it as expectedRevision) with secrets.list; values under 8 characters, or under 12 letters only, cannot be turned on. Turning it off needs owner approval.',
    risk: 'local-reversible', riskFor: ({ on }, { actor }) => actor === 'agent' && !on ? 'destructive' : 'local-reversible',
    approvalCopy: { title: 'Stop hiding a credential in chat', summary: 'Its exact value will no longer be replaced by [REDACTED] in chat, logs and tool results.', actionVerb: 'Turn off' },
    approvalDetails: (input) => input,
    apply: async (input) => {
      const current = (await secrets.inventory()).find(({ id }) => id === input.id);
      if (!current) throw new CommandRefusal('INPUT', 'No saved credential has that id. List credentials with secrets.list.');
      if (input.on && current.redactable === false) throw new CommandRefusal('INPUT', tooShortMessage);
      await secrets.setRedactInChat(input);
      const row = (await secrets.list()).find(({ id }) => id === input.id);
      return { id: input.id, redactInChat: input.on, revision: row?.revision };
    },
  });
}

export function bindSecretCommands<C extends Caller>(registry: Pick<CommandRegistry<C>, 'register'>, { secrets, cards, usedBy, rotated, prepareDelete }: SecretCommandPorts) {
  const command = defineCommand<C>();
  const register = <S extends z.ZodType>(id: string, input: S, description: string, apply: (data: z.output<S>) => unknown) =>
    registry.register(command({ output: jsonOutput, id, input, description, apply, risk: 'secret', uiOnly: true }));
  registry.register(command({ output: jsonOutput,
    id: 'secrets.list', description: 'List saved API keys and other credential labels, references, revision and where each is used, plus redactInChat (value hidden as [REDACTED] in chat) and redactable (long enough to hide). Never returns secret values.', input: z.strictObject({}), risk: 'read',
    apply: async (_, { actor }) => (await secrets.inventory()).map((row) => {
      const { last4, ...summary } = publicSecret({ row, usedBy: usedBy(row) });
      return actor === 'user' ? { ...summary, last4 } : summary;
    }),
  }));
  register('secrets.create', secretCreate, 'Save a credential entered by the user.', async (input) => { await secrets.create(input); });
  register('secrets.rotate', secretRotate, 'Rotate a credential entered by the user.', async (input) => {
    await secrets.rotate(input);
    rotated(input);
  });
  register('secrets.answer', secretAnswer, 'Submit a user credential card.', cards.answer);
  registry.register(setRedactCommand<C>(secrets));
  registry.register(command({ output: jsonOutput,
    id: 'secrets.delete', description: 'Move one saved credential to Trash after chat approval. Find its exact label, id, usedBy and revision with secrets.list. Pass label exactly and revision as expectedRevision.', input: secretVersion.extend({ label: z.string().min(1).max(200).optional() }),
    approvalBinding: revisionBinding('1', 'secrets.delete', secretVersion.extend({ label: z.string().min(1).max(200).optional() }), async ({ id }) => JSON.stringify((await secrets.list()).find((row) => row.id === id)?.revision ?? null)),
    risk: 'destructive', riskFor: ({ label }, { actor }) => {
      if (actor === 'user') return 'local-reversible';
      if (!label) throw new CommandRefusal('INPUT', 'Pass the exact credential label returned by secrets.list.');
      return 'destructive';
    },
    approvalCopy: { title: 'Move credential to Trash', summary: 'Review the selected credential before removing it.', actionVerb: 'Move to Trash' },
    approvalDetails: (input) => input,
    apply: async ({ label, ...change }, caller) => {
      if (caller.actor === 'agent' && !(await secrets.list()).some((row) =>
        row.id === change.id && row.label === label && row.revision === change.expectedRevision)) {
        throw new CommandRefusal('INPUT', 'The credential no longer matches the reviewed label and revision. List credentials and review again.');
      }
      const complete = prepareDelete(change);
      if (await secrets.delete(change, caller)) complete();
    },
  }));
}
