import { revisionBinding, CommandRefusal, recordedInverse, withCommandUndo } from '@difm/commands';
import type { PdfSigningDraft, PdfSigningTarget } from '@difm/contracts';
import { appearanceKey, signingReviewRows } from '../../adapters/pdf/signing-fields.js';
import { signingFinishBlocker, type SigningBatch, type SigningBatchPlan } from '../../core/pdf-signing-service.js';
import { command, jsonOutput, type CommandCaller } from '../command.js';
import type { PdfSigningCommands } from './command-ports.js';
import { formReviewRows } from './form-review.js';
import { resolveBlank } from './signing-placements.js';
import { applySavedSignature, fillAndSign, fillSigningFields } from './signing-schemas.js';

export function publicDraft({ revision, signer, fields, signedCopy }: PdfSigningDraft) {
  return { revision, signer, signedCopy, fields: fields.map(({ value, ...field }) => ({ ...field, completed: Boolean(value) })) };
}

function readBatchDraft({ signing, requireAccess }: Pick<PdfSigningCommands, 'signing' | 'requireAccess'>,
  target: PdfSigningTarget, caller: CommandCaller) {
  const { id, revision } = target;
  requireAccess(id, caller);
  const { draft, saved } = signing.state({ id });
  // Finishing advances the revision. Report the signed state even to callers holding the pre-sign revision.
  if (draft.signedCopy) throw new CommandRefusal('INPUT', 'This PDF is already signed. Open the signed copy, or start a new draft to sign again.');
  if (draft.revision !== revision) throw new CommandRefusal('INPUT', 'The signing draft changed. Reload it and try again.');
  return saved;
}

function assertBatchReady({ plan, finish, saved }: { plan: SigningBatchPlan; finish: boolean; saved: boolean }) {
  if (!finish) {
    if (plan.updates.size || plan.created.size) return;
    throw new CommandRefusal('INPUT', 'No eligible fields were supplied. Read pdf.signing_state and choose pending fields.');
  }
  const blocker = signingFinishBlocker(plan.draft);
  if (!blocker) return;
  const pendingMarks = plan.draft.fields.some(({ kind, value, required }) => !value && required && (kind === 'signature' || kind === 'initials'));
  if (pendingMarks) throw new CommandRefusal('HUMAN_REQUIRED', saved
    ? 'A required signature or initial is not eligible for automatic signing. Confirm the owner’s field and give its fieldId, or hand off another signer’s field.'
    : 'A required signature is missing. Use pdf.create_signature so the owner can adopt a reusable signature.');
  throw new CommandRefusal('INPUT', blocker);
}

type FinishOptions = Pick<ReturnType<typeof fillAndSign.parse>, 'includeCertificate' | 'formValues'>;

function batchRows(plan: SigningBatchPlan, finish?: FinishOptions) {
  const included = finish ? undefined : new Set([...plan.updates.keys(), ...plan.created.keys()]);
  const rows = signingReviewRows(plan.draft, included);
  return rows;
}

function readBatch({ signing, library, requireAccess }: PdfSigningCommands, target: PdfSigningTarget, caller: CommandCaller, resolveBatch: () => SigningBatch, finish?: FinishOptions) {
  const { id, revision } = target;
  const saved = readBatchDraft({ signing, requireAccess }, target, caller);
  const batch = resolveBatch();
  if (batch.marks && !saved && (batch.marks.fieldId || !batch.values)) throw new CommandRefusal('HUMAN_REQUIRED');
  const plan = signing.planBatch({ id, revision, batch });
  assertBatchReady({ plan, finish: Boolean(finish), saved: Boolean(saved) });
  const document = library.entry({ id })!.name;
  const expectedAppearance = batch.marks ? appearanceKey(saved) : undefined;
  const rows = batchRows(plan, finish);
  return { document, rows, revisionKey: JSON.stringify([revision, document, expectedAppearance, rows]),
    input: { id, revision, batch, expectedAppearance, chatId: caller.chatScope?.libraryChatId, values: finish?.formValues, includeCertificate: finish?.includeCertificate } };
}

function batchValues(signing: PdfSigningCommands['signing'], input: ReturnType<typeof fillSigningFields.parse>) {
  return { values: input.values, placements: input.placements?.map((placement) => resolveBlank(signing, input.id, placement)) };
}

export function registerSigningBatchCommands(ports: PdfSigningCommands) {
  const { registry, signing, requireAccess } = ports;
  const fill = (input: ReturnType<typeof fillSigningFields.parse>, caller: CommandCaller) => readBatch(ports, input, caller, () => batchValues(signing, input));
  const marks = (input: ReturnType<typeof applySavedSignature.parse>, caller: CommandCaller) =>
    readBatch(ports, input, caller, () => ({ marks: { fieldId: input.fieldId } }));
  const combined = (input: ReturnType<typeof fillAndSign.parse>, caller: CommandCaller) =>
    readBatch(ports, input, caller, () => ({ ...batchValues(signing, input), marks: { fieldId: input.fieldId } }), input);
  const apply = ({ input }: ReturnType<typeof readBatch>) => {
    const { draft, undo } = signing.applyBatch(input);
    return withCommandUndo(publicDraft(draft), undo);
  };
  registry.register(command({ output: jsonOutput,
    id: 'pdf.fill_fields', input: fillSigningFields, risk: 'external', requiresRendererApproval: true,
    example: { id: '00000000-0000-4000-8000-000000000001', revision: 1,
      values: [{ fieldId: '00000000-0000-4000-8000-000000000002', value: 'Sam Rivera' }] },
    description: 'Fill all known non-signature values with one approval. Use pdf.signing_state for existing field IDs and revision. For flat PDFs, use pdf.find_text and supply placements with blankId, kind and value to place and fill atomically. Dates accept clear formats and use today when omitted from a date placement. Checkboxes take true or false. Undo is available before Finish. For fill and sign in one approval use pdf.fill_and_sign.',
    approvalBinding: revisionBinding('1', 'pdf.fill_fields', fillSigningFields, (input, caller) => fill(input, caller).revisionKey),
    approval: (input, caller) => {
      const { document, rows } = fill(input, caller);
      return { title: 'Fill signing fields', confirmLabel: 'Fill fields', detail: `Fill the listed fields in ${document}.`, rows };
    },
    apply: (input, caller) => apply(fill(input, caller)), inverse: recordedInverse,
  }));
  registry.register(command({ output: jsonOutput,
    id: 'pdf.apply_saved_signature', input: applySavedSignature, risk: 'external', requiresRendererApproval: true,
    description: 'Apply the owner’s saved signature and initials to batch-eligible pending fields in one approval. Read pdf.signing_state first. If any field names another signer, unassigned marks need an explicit fieldId. Ask the user which line is theirs if it is unclear. If no saved mark exists, offer to create it once with pdf.create_signature. Never invent a mark.',
    approvalBinding: revisionBinding('1', 'pdf.apply_saved_signature', applySavedSignature, (input, caller) => marks(input, caller).revisionKey),
    approval: (input, caller) => {
      const { document, rows } = marks(input, caller);
      return { title: 'Apply saved signature', confirmLabel: 'Apply saved marks', detail: `Apply the listed saved marks in ${document}.`, rows };
    },
    apply: (input, caller) => apply(marks(input, caller)), inverse: recordedInverse,
  }));
  registry.register(command({ output: jsonOutput,
    id: 'pdf.fill_and_sign', input: fillAndSign, risk: 'external', requiresRendererApproval: true,
    description: 'Use for a request to fill and sign or sign and finish: in one approval review the new values, apply batch-eligible saved owner marks and save a separate signed copy. Include placements with blankId from pdf.find_text for flat forms, formValues for AcroForm fields, optional formLabels when the PDF lacks a readable label, and includeCertificate only when requested. Keeps the original. Read pdf.signing_state first. If another signer is named, unassigned marks need an explicit fieldId. Ask which line is the owner’s if unclear. Pass values: [] when no values need filling. Do not split the combined request into separate calls.',
    approvalBinding: revisionBinding('1', 'pdf.fill_and_sign', fillAndSign, (input, caller) => combined(input, caller).revisionKey),
    approval: async (input, caller) => {
      const { document, rows } = combined(input, caller);
      if (input.formValues && Object.keys(input.formValues).length) {
        const { fields } = await signing.inspect(input.id);
        rows.push(...formReviewRows(fields, input.formValues, input.formLabels));
      }
      return { title: 'Fill and sign PDF', confirmLabel: 'Save signed copy',
        detail: `Apply the listed changes and save a signed copy of ${document}. The original stays unchanged.${input.includeCertificate ? ' Include a signing certificate page.' : ''}`, rows };
    },
    apply: async (input, caller) => publicDraft(await signing.finishBatch(combined(input, caller).input, caller.actor,
      () => requireAccess(input.id, caller), caller.signal)),
  }));
}
