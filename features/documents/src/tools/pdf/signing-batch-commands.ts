import { CommandRefusal, recordedInverse, withCommandUndo } from '@difm/commands';
import type { PdfSigningDraft, PdfSigningTarget } from '@difm/contracts';
import { appearanceKey, planSigningBatch, signingReviewRows } from '../../adapters/pdf/signing-fields.js';
import { signingFinishBlocker, type SigningBatch } from '../../core/pdf-signing-service.js';
import { command, jsonOutput, type CommandCaller } from '../command.js';
import type { PdfSigningCommands } from './command-ports.js';
import { applySavedSignature, fillAndSign, fillSigningFields } from './signing-schemas.js';

export function publicDraft({ revision, signer, fields, signedCopy }: PdfSigningDraft) {
  return { revision, signer, signedCopy, fields: fields.map(({ value, ...field }) => ({ ...field, completed: Boolean(value) })) };
}

function readBatchDraft({ signing, requireAccess }: Pick<PdfSigningCommands, 'signing' | 'requireAccess'>,
  target: PdfSigningTarget, caller: CommandCaller, batch: SigningBatch) {
  const { id, revision } = target;
  requireAccess(id, caller);
  const { draft, saved } = signing.state({ id });
  if (draft.revision !== revision || draft.signedCopy) throw new Error('The signing draft changed. Reload it and try again.');
  if (batch.marks?.fieldId && !saved) throw new CommandRefusal('HUMAN_REQUIRED');
  return { draft, saved };
}

function readBatch({ signing, library, requireAccess }: PdfSigningCommands, target: PdfSigningTarget, caller: CommandCaller, batch: SigningBatch, finish = false) {
  const { id, revision } = target;
  const { draft, saved } = readBatchDraft({ signing, requireAccess }, target, caller, batch);
  const plan = planSigningBatch(draft, saved, batch, new Date().toISOString());
  if (finish ? signingFinishBlocker(plan.draft) : !plan.updates.size) throw new CommandRefusal('HUMAN_REQUIRED');
  const document = library.entry({ id })!.name;
  const expectedAppearance = batch.marks ? appearanceKey(saved) : undefined;
  const rows = signingReviewRows(plan.draft, finish ? undefined : new Set(plan.updates.keys()));
  return { document, rows, revisionKey: JSON.stringify([revision, document, expectedAppearance]),
    input: { id, revision, batch, expectedAppearance } };
}

export function registerSigningBatchCommands(ports: PdfSigningCommands) {
  const { registry, signing, requireAccess } = ports;
  const fill = (input: ReturnType<typeof fillSigningFields.parse>, caller: CommandCaller) => readBatch(ports, input, caller, { values: input.values });
  const marks = (input: ReturnType<typeof applySavedSignature.parse>, caller: CommandCaller) => readBatch(ports, input, caller, { marks: { fieldId: input.fieldId } });
  const combined = (input: ReturnType<typeof fillAndSign.parse>, caller: CommandCaller) =>
    readBatch(ports, input, caller, { values: input.values, marks: { fieldId: input.fieldId } }, true);
  const apply = ({ input }: ReturnType<typeof readBatch>) => {
    const { draft, undo } = signing.applyBatch(input);
    return withCommandUndo(publicDraft(draft), undo);
  };
  registry.register(command({ output: jsonOutput,
    id: 'pdf.fill_fields', input: fillSigningFields, risk: 'external', requiresRendererApproval: true,
    description: 'Fill placed Text, Date, Name, Email and Checkbox signing fields together after one approval. Use pdf.signing_state for field IDs and revision. Dates accept YYYY-MM-DD and are stored in the field’s format. Checkboxes take true or false. Undo is available before Finish. For fill and sign in one approval use pdf.fill_and_sign.',
    revision: (input, caller) => fill(input, caller).revisionKey,
    approval: (input, caller) => {
      const { document, rows } = fill(input, caller);
      return { title: 'Fill signing fields', confirmLabel: 'Fill fields', detail: `Fill the listed fields in ${document}.`, rows };
    },
    apply: (input, caller) => apply(fill(input, caller)), inverse: recordedInverse,
  }));
  registry.register(command({ output: jsonOutput,
    id: 'pdf.apply_saved_signature', input: applySavedSignature, risk: 'external', requiresRendererApproval: true,
    description: 'Apply the owner’s saved signature and initials to batch-eligible pending fields in one approval. Read pdf.signing_state first. If any field names another signer, unassigned marks need an explicit fieldId. Ask the user which line is theirs if it is unclear. If no saved mark exists, offer to create it once with pdf.create_signature. Never invent a mark.',
    revision: (input, caller) => marks(input, caller).revisionKey,
    approval: (input, caller) => {
      const { document, rows } = marks(input, caller);
      return { title: 'Apply saved signature', confirmLabel: 'Apply saved marks', detail: `Apply the listed saved marks in ${document}.`, rows };
    },
    apply: (input, caller) => apply(marks(input, caller)), inverse: recordedInverse,
  }));
  registry.register(command({ output: jsonOutput,
    id: 'pdf.fill_and_sign', input: fillAndSign, risk: 'external', requiresRendererApproval: true,
    description: 'Use for a request to fill and sign or sign and finish: in one approval review the new values, apply batch-eligible saved owner marks and save a separate signed copy with a certificate. Keeps the original. Read pdf.signing_state first. If another signer is named, unassigned marks need an explicit fieldId. Ask which line is the owner’s if unclear. Pass values: [] when no values need filling. Do not split the combined request into separate calls.',
    revision: (input, caller) => combined(input, caller).revisionKey,
    approval: (input, caller) => {
      const { document, rows } = combined(input, caller);
      return { title: 'Fill and sign PDF', confirmLabel: 'Save signed copy',
        detail: `Apply the listed changes and save a signed copy of ${document} with a certificate. The original stays unchanged.`, rows };
    },
    apply: async (input, caller) => publicDraft(await signing.finishBatch(combined(input, caller).input, caller.actor,
      () => requireAccess(input.id, caller), caller.signal)),
  }));
}
