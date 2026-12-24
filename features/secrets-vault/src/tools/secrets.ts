import { tooShortToRedact } from '@difm/contracts';
import { revisionBinding, CommandRefusal } from '@difm/commands';
import { z } from 'zod';
import { secretAnswer, secretCardQuery, secretCreate, secretRedact, secretRotate, secretVersion } from '@difm/contracts';
import { defineCommand, jsonOutput, type Caller, type CommandRegistry } from '@difm/commands';
import type { SecretCards } from '../adapters/secret-cards.ts';
import type { DesktopSecrets } from '../adapters/secrets.ts';
import { publicSecret } from '../core/secret-summary.ts';

type Reference = { id: string };
export type SecretCommandPorts = { secrets: Pick<DesktopSecrets, 'list' | 'inventory' | 'create' | 'rotate' | 'delete' | 'setRedactInChat'>; cards: Pick<SecretCards, 'answer' | 'status'>;
  usedBy(reference: Reference): string[];
  rotated(reference: Reference): void;
  prepareDelete(reference: Reference): () => void;
};

/** secrets.set_redact_in_chat: turning it on needs no review; the agent turning it off needs owner approval. */
function setRedactCommand<C extends Caller>(secrets: SecretCommandPorts['secrets']) {
  const saved = async (id: string) => {
    const found = (await secrets.inventory()).find((row) => row.id === id);
    if (!found) throw new CommandRefusal('INPUT', 'No saved credential has that id. List credentials with secrets.list.');
    return found;
  };
  return defineCommand<C>()({ output: jsonOutput,
    id: 'secrets.set_redact_in_chat', input: secretRedact,
    approvalBinding: revisionBinding('1', 'secrets.set_redact_in_chat', secretRedact, async ({ id }) => JSON.stringify((await secrets.list()).find((row) => row.id === id)?.revision ?? null)),
    description: 'Turn "Redact in chat" on or off for one saved vault credential so its exact value is hidden as [REDACTED] in chat, logs, and tool results.\nUse when: Enabling chat redaction for a saved API key or token, or disabling redaction with owner approval.\nDon\'t use when: Toggling chat redaction for a saved website password — use logins.set_redact_in_chat instead; listing credentials to get id and revision — use secrets.list instead.\nArguments: id (required UUID from secrets.list), expectedRevision (required positive integer matching revision from secrets.list), and on (required boolean; true hides the value, false disables hiding).\nReturns: Object with id, redactInChat (boolean), and updated revision.\nSide effects: Updates the credential\'s redactInChat flag in the vault. Turning it off requires owner confirmation when called by the agent (destructive risk). Does not change the secret value itself.\nFails when: Throws CommandRefusal with code INPUT if id is not found or on is true for a value under 8 characters (or under 12 letters only), CHANGED if revision changed during approval, CommandApprovalError if declined or cancelled, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: redact credential, hide api key in chat, mask secret, redaction setting. Examples: "Hide my OpenAI key in chat and logs"; "Turn off chat redaction for my saved API key".',
    risk: 'local-reversible', riskFor: ({ on }, { actor }) => actor === 'agent' && !on ? 'destructive' : 'local-reversible',
    approvalCopy: { title: 'Stop hiding a credential in chat', summary: 'Its exact value will no longer be replaced by [REDACTED] in chat, logs and tool results.', actionVerb: 'Turn off' },
    approvalDetails: (input) => input,
    // Only the label goes on the card, never the value or any part of it.
    approval: async ({ id }) => ({ title: 'Stop hiding a credential in chat', confirmLabel: 'Turn off', detail: (await saved(id)).label }),
    apply: async (input) => {
      const current = await saved(input.id);
      if (input.on && current.redactable === false) throw new CommandRefusal('INPUT', tooShortToRedact);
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
    id: 'secrets.list',
    description: 'List saved API keys and vault credentials with their labels, IDs, revisions, usage, and redaction flags without returning secret values.\nUse when: Finding a credential\'s id, label, revision, usedBy, redactInChat, or redactable status before calling secrets.set_redact_in_chat or secrets.delete.\nDon\'t use when: Listing saved website logins for a site origin — use logins.list instead; asking the user to enter a new key — use secrets.requestCredential instead.\nArguments: None (empty object {}).\nReturns: Array of credential summaries with id, label, revision, usedBy, worksFor, redactInChat, and redactable (user callers also receive last4; agent callers never receive secret values or last4).\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT on unexpected fields, or UNAVAILABLE if disabled.\nKeywords: list api keys, saved credentials, vault secrets, credential ids. Examples: "What API keys do I have saved?"; "Check which saved credentials are hidden in chat".',
    input: z.strictObject({}), risk: 'read',
    apply: async (_, { actor }) => (await secrets.inventory()).map((row) => {
      const { last4, ...summary } = publicSecret({ row, usedBy: usedBy(row) });
      return actor === 'user' ? { ...summary, last4 } : summary;
    }),
  }));
  register('secrets.create', secretCreate, 'Save a new user-entered credential directly into the encrypted vault from the UI.\nUse when: Called by the desktop UI when the owner submits a new credential.\nDon\'t use when: Acting as the chat assistant — this command is UI-only and secret; use secrets.requestCredential or ui.open_keys instead.\nArguments: label (trimmed string, 1-120 chars), value (non-empty secret string up to 8192 chars with no control characters), and optional redactInChat (boolean).\nReturns: Nothing (void).\nSide effects: Encrypts and stores the new credential in the local vault.\nFails when: Throws CommandRefusal with code HUMAN_REQUIRED if called by the agent, INPUT on invalid label/value, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: create secret, save vault credential, store new api key. Examples: "Save a new credential from the vault UI"; "Store a custom key in my vault".', async (input) => { await secrets.create(input); });
  register('secrets.rotate', secretRotate, 'Replace the value of an existing saved credential in the vault from the UI.\nUse when: Called by the desktop UI when the owner rotates an existing credential value.\nDon\'t use when: Acting as the chat assistant — this command is UI-only and secret; use secrets.requestCredential or ui.open_keys instead.\nArguments: id (UUID), expectedRevision (positive integer), and value (non-empty secret string up to 8192 chars with no control characters).\nReturns: Nothing (void).\nSide effects: Updates the encrypted secret value, increments its revision, and notifies listeners that the credential rotated.\nFails when: Throws CommandRefusal with code HUMAN_REQUIRED if called by the agent, INPUT on invalid fields, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: rotate secret, update saved key, replace credential value. Examples: "Rotate an existing saved API key"; "Replace a vault credential value".', async (input) => {
    await secrets.rotate(input);
    rotated(input);
  });
  register('secrets.answer', secretAnswer, 'Submit the owner\'s response to an in-chat secure credential card from the UI.\nUse when: Called by the desktop UI when the user submits or dismisses a pending credential capture card.\nDon\'t use when: Acting as the chat assistant — this command is UI-only and secret; use secrets.requestCredential to open a card instead.\nArguments: id (pending card UUID), value (secret string or null to cancel/dismiss), and optional fields (record of additional form field values).\nReturns: Result of resolving the pending credential card.\nSide effects: Completes or cancels the pending credential card and saves the secret directly to the vault when submitted.\nFails when: Throws CommandRefusal with code HUMAN_REQUIRED if called by the agent, INPUT on invalid card payload, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: submit credential card, answer secret prompt, save card value. Examples: "Submit the value entered in the credential card"; "Dismiss the open secret card".', cards.answer);
  registry.register(command({ output: jsonOutput,
    id: 'secrets.cardStatus',
    description: 'Report whether an in-chat secure credential card can still be answered, for the card in the UI.\nUse when: Called by the desktop UI when it shows a credential card whose reply is no longer running.\nDon\'t use when: Acting as the chat assistant — this command is UI-only; use secrets.list to check saved keys.\nArguments: id (card UUID).\nReturns: { status } where status is pending, saved, closed, failed or expired.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code HUMAN_REQUIRED if called by the agent, INPUT on an invalid id, or UNAVAILABLE if disabled.\nKeywords: credential card status, secret prompt state. Examples: "Check whether this card can still be filled in"; "Show how a credential card ended".',
    input: secretCardQuery, risk: 'read', uiOnly: true, apply: (input) => cards.status(input),
  }));
  registry.register(setRedactCommand<C>(secrets));
  registry.register(command({ output: jsonOutput,
    id: 'secrets.delete',
    description: 'Move one saved vault credential to Trash after chat approval.\nUse when: Removing a saved API key or custom credential after confirming its exact id, label, usedBy, and revision from secrets.list.\nDon\'t use when: Listing credentials — use secrets.list instead; deleting a website login password — use logins.manage (UI-only) instead.\nArguments: id (required UUID from secrets.list), expectedRevision (required positive integer matching revision from secrets.list), and label (string 1-200 chars; required for agent callers and must exactly match the label from secrets.list).\nReturns: Nothing (void).\nSide effects: Moves the saved credential to Trash and cleans up references after owner approval (destructive risk for agent callers).\nFails when: Throws CommandRefusal with code INPUT if label is omitted by the agent or if id, label, and expectedRevision no longer match the current credential; CHANGED if the credential changed during approval; CommandApprovalError if declined or cancelled; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: delete credential, remove api key, trash saved secret, delete token. Examples: "Delete my old OpenAI API key"; "Move that unused saved credential to Trash".',
    input: secretVersion.extend({ label: z.string().min(1).max(200).optional() }),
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
