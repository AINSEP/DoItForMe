import type { SurfaceCardSecretForm } from '@jini-ai/core/contracts/cards';
import type { VaultDiagnostics, secretAnswer } from '@difm/contracts';
import type { z } from 'zod';
import type { CardOutcomes } from './secret-card-outcomes.ts';

export type CardRequest = {
  form: SurfaceCardSecretForm;
  save: (input: { value: string; fields: Record<string, string>; signal: AbortSignal }) => Promise<string>;
};
type Answer = z.infer<typeof secretAnswer>;

export const keptCardLifetimeMs = 30 * 60_000;
export const keptCardLimit = 16;
const saveTimeoutMs = 60_000;
export const closedCardMessage = 'Credential card has closed.';

/** The same field rules as a live card: only declared fields reach the save, and a required one cannot be blank. */
function submitted(form: SurfaceCardSecretForm, { value, fields = {} }: { value: string; fields?: Answer['fields'] }) {
  const entries = form.fields.map(({ name, required }) => {
    const entry = name === 'token' ? value : fields[name] ?? '';
    if (required && !entry.trim()) throw new Error('A credential field is missing.');
    return [name, entry] as const;
  });
  return { value, fields: Object.fromEntries(entries.filter(([name]) => name !== 'token')) };
}

/** A fixed message, and of the cause only whether time ran out: the thrown error could repeat the submitted value. */
function catalogLateSaveFailure(error: unknown) {
  const failure = new Error('Could not save the credential.');
  if (error instanceof Error && error.name === 'TimeoutError') failure.name = 'TimeoutError';
  return failure;
}

export function createLateCards({ outcomes, now, report }: { outcomes: CardOutcomes; now: () => number; report: VaultDiagnostics }) {
  // Cards whose run ended before the person answered, so the key can still be saved. Holds the form and the
  // save closure, never a submitted secret. Memory only: after a restart such a card cannot be answered.
  const kept = new Map<string, { request: CardRequest; expiresAt: number }>();
  // A card being saved is out of `kept` (so no second save can start) but has no outcome yet.
  const saving = new Set<string>();
  const prune = () => { for (const [id, { expiresAt }] of kept) if (expiresAt <= now()) kept.delete(id); };

  async function save(id: string, request: CardRequest, input: ReturnType<typeof submitted>) {
    saving.add(id);
    let outcome: 'saved' | 'failed' = 'saved';
    try { await request.save({ ...input, signal: AbortSignal.timeout(saveTimeoutMs) }); }
    catch (error) {
      outcome = 'failed';
      report({ operation: 'vault.late-card-save', error: catalogLateSaveFailure(error) });
    } finally { saving.delete(id); }
    outcomes.write(id, outcome);
  }

  return {
    keep(id: string, request: CardRequest) {
      prune();
      kept.set(id, { request, expiresAt: now() + keptCardLifetimeMs });
      if (kept.size > keptCardLimit) kept.delete(kept.keys().next().value!);
    },
    status(id: string) {
      prune();
      if (kept.has(id) || saving.has(id)) return 'pending';
      return outcomes.read(id) ?? 'expired';
    },
    async answer({ id, value, fields }: Answer) {
      prune();
      const card = kept.get(id);
      if (!card) throw new Error(closedCardMessage);
      if (value === null) {
        kept.delete(id);
        outcomes.write(id, 'closed');
        return;
      }
      const input = submitted(card.request.form, { value, fields });
      kept.delete(id);
      await save(id, card.request, input);
    },
  };
}
