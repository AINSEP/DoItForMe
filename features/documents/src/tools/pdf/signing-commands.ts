import type { PdfSigningField } from '@difm/pdf';
import { revisionBinding, CommandRefusal, recordedInverse, withCommandUndo } from '@difm/commands';
import { jsonOutput, command } from '../command.js';
import type { CommandCaller } from '../command.js';
import type { PdfSigningCommands } from './command-ports.js';
import { selectedPdfSigner } from '@difm/contracts';
import { addAgentField, addSigningFields, editAgentField, finishSigning, setSigner, signingField, signingTarget, updateFieldTarget, restoreFieldTarget } from './signing-schemas.js';
import { canUseAppearance, eligibleSavedMarks, isMark, localSigningDate } from '../../adapters/pdf/signing-fields.js';
import { pdfFileInput } from './schemas.js';
import { requireReadyToFinish } from '../../core/pdf-signing-service.js';
import { resolveBlank } from './signing-placements.js';
import { publicDraft, registerSigningBatchCommands } from './signing-batch-commands.js';

function editableField(fields: PdfSigningField[], fieldId: string) {
  const field = fields.find(({ id }) => id === fieldId);
  if (!field) throw new CommandRefusal('INPUT', 'The signing field was removed.');
  if (field.value) throw new CommandRefusal('INPUT', 'Only the user can clear an applied value before editing the field.');
  const { id: _id, value: _value, ...properties } = field;
  return properties;
}

function fieldAdder({ signing, requireAccess }: PdfSigningCommands) {
  return async ({ id, revision, fields }: ReturnType<typeof addSigningFields.parse>, caller: CommandCaller) => {
    requireAccess(id, caller);
    const direct = fields.filter((field): field is ReturnType<typeof signingField.parse> => 'page' in field);
    const placed = caller.actor === 'agent' && direct.length ? await signing.placeFields(id, direct) : direct;
    const positions = placed.values();
    requireAccess(id, caller);
    return publicDraft(await signing.update({ id, revision, change: { action: 'add',
      fields: fields.map((field) => 'blankId' in field ? resolveBlank(signing, id, field) : positions.next().value!) } }));
  };
}

function registerFieldCommands(ports: PdfSigningCommands) {
  const { registry, signing, requireAccess } = ports;
  const add = fieldAdder(ports);
  const bounds = 'Prefer blankId from pdf.find_text for an existing blank. For a row without a line, use pdf.detect_sign_fields. Custom bounds are fractions of the rotated page from the top-left, with a one-based page. Agent placements are adjusted to avoid printed text.';
  registry.register(command({ output: jsonOutput,
    id: 'pdf.add_field', input: addAgentField, risk: 'local-reversible',
    description: 'Add an empty signing field to a draft for review. For a signature or initials the signer may be an empty string to let the owner sign it. ' + bounds,
    apply: ({ id, revision, field }, caller) => add({ id, revision, fields: [field] }, caller),
  }));
  registry.register(command({ output: jsonOutput,
    id: 'pdf.add_fields', input: addSigningFields, risk: 'local-reversible',
    description: 'Add multiple empty signing fields in one draft revision, for example initials on every page. ' + bounds,
    apply: add,
  }));
  registry.register(command({ output: jsonOutput,
    id: 'pdf.update_field', input: editAgentField, risk: 'local-reversible',
    description: 'Move, resize, change the kind or required status, or assign a signer to an empty signing field. Get field IDs and revision from pdf.signing_state. Pass dateFormat null to use the local format. ' + bounds,
    apply: async ({ id, revision, fieldId, changes }, caller) => {
      requireAccess(id, caller);
      const current = editableField(signing.state({ id }).draft.fields, fieldId);
      const { blank, ...existing } = current;
      const properties = { ...existing, ...changes };
      const field = signingField.parse({ ...properties, dateFormat: properties.kind === 'date' ? properties.dateFormat ?? undefined : changes.dateFormat ?? undefined });
      const sameBounds = (['page', 'x', 'y', 'width', 'height'] as const).every((key) => existing[key] === field[key]);
      const [position] = caller.actor === 'agent' && (!sameBounds || existing.kind !== field.kind)
        ? await signing.placeFields(id, [{ ...field, blank: sameBounds ? blank : undefined }]) : [field];
      requireAccess(id, caller);
      return publicDraft(await signing.update({ id, revision, change: { action: 'edit', fieldId, field: {
        ...position!, blank: sameBounds && existing.kind === field.kind ? blank : undefined,
      } } }));
    },
  }));
  registry.register(command({ output: jsonOutput,
    id: 'pdf.remove_field', input: updateFieldTarget, risk: 'local-reversible',
    description: 'Remove a placed signing field by ID with undo. Read pdf.signing_state for the current draft revision.',
    apply: (input, caller) => {
      requireAccess(input.id, caller);
      const { draft, undo } = signing.removeField(input);
      return withCommandUndo(publicDraft(draft), undo);
    }, inverse: recordedInverse,
  }));
  registry.register(command({ output: jsonOutput,
    id: 'pdf.undo_remove_field', input: restoreFieldTarget, risk: 'local-reversible',
    description: 'Undo the removal of a signing field by its previous fieldId. Only available while the same draft is unchanged.',
    apply: (input, caller) => {
      requireAccess(input.id, caller);
      return publicDraft(signing.restoreField(input));
    },
  }));
}
export function registerSigningCommands(ports: PdfSigningCommands) {
  registerFieldCommands(ports);
  registerSigningDetails(ports);
  registerSigningBatchCommands(ports);
  registerNewSigningDraft(ports);
  registerFinishSigning(ports);
}

function registerSigningDetails({ registry, signing, library, requireAccess }: PdfSigningCommands) {
  registry.register(command({ output: jsonOutput,
    id: 'pdf.signing_state', input: pdfFileInput, risk: 'read',
    description: 'Read signing field IDs, labels, positions, date formats, completion, this computer’s calendar date, and eligibility for saved marks by explicit fieldId (canApplySavedSignature) or in a batch (canApplySavedSignatureInBatch). Includes named AcroForm fields and widget locations for pdf.fill or viewer focus. Use pdf.fill_fields for values, or pdf.fill_and_sign to fill, sign and save in one approval.',
    apply: async ({ id }, caller) => {
      requireAccess(id, caller);
      const document = library.entry({ id });
      if (document?.signed) return { signedCopy: document, finalized: true,
        note: 'This is a signed copy. Use pdf.inspect to read it, or open the original to work on the signing draft.' };
      // A PDF without readable AcroForm fields still has signing state; any non-Error failure is unexpected.
      const inspection = await signing.inspect(id).catch((error: unknown) => {
        if (error instanceof CommandRefusal && error.code === 'INPUT') return undefined;
        throw error;
      });
      const acroFormFields = (inspection?.fields ?? []).map(({ value: _value, ...field }) => field);
      requireAccess(id, caller);
      const { draft, saved } = signing.state({ id });
      const state = publicDraft(draft);
      const batchIds = new Set(eligibleSavedMarks(draft.fields, saved).map(({ id }) => id));
      const fields = state.fields.map((field) => ({ ...field,
        canApplySavedSignature: !draft.signedCopy && !field.completed && isMark(field.kind) && canUseAppearance(field.signer, saved),
        canApplySavedSignatureInBatch: !draft.signedCopy && batchIds.has(field.id),
      }));
      const today = caller.chatScope?.workspace?.timeZone
        ? new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone: caller.chatScope.workspace.timeZone }).format(new Date())
        : localSigningDate(new Date().toISOString());
      return { ...state, fields, acroFormFields, today, savedSigner: saved?.name,
        selectedSigner: selectedPdfSigner(draft), assignedSigners: [...new Set(draft.fields.map(({ signer }) => signer))] };
    },
  }));
  registry.register(command({ output: jsonOutput,
    id: 'pdf.detect_sign_fields', input: pdfFileInput, risk: 'read',
    description: 'Propose clear writing space for signature and signing-date fields from text labels and AcroForm widgets, including rows without ruled lines. Each suggestion includes its kind and bounds for pdf.add_fields. Also lists current fields, IDs, and draft revision.',
    apply: async ({ id }, caller) => {
      requireAccess(id, caller);
      const suggestions = await signing.detect({ id });
      requireAccess(id, caller);
      return { documentName: library.entry({ id })!.name, ...publicDraft(signing.state({ id }).draft), suggestions };
    },
  }));
  registry.register(command({ output: jsonOutput,
    id: 'pdf.set_signer', input: setSigner, risk: 'local-reversible',
    description: 'Set the signer name for new fields and select that signer in the signing panel. Pass null to clear the name. To reassign an existing field, use pdf.update_field.',
    apply: async ({ id, revision, signer }, caller) => {
      requireAccess(id, caller);
      return publicDraft(await signing.update({ id, revision, change: { action: 'signer', signer } }));
    },
  }));
}

function registerNewSigningDraft({ registry, signing, requireAccess }: PdfSigningCommands) {
  registry.register(command({ output: jsonOutput,
    id: 'pdf.new_signing_draft', input: signingTarget, risk: 'local-reversible',
    example: { id: '00000000-0000-4000-8000-000000000001', revision: 4 },
    description: 'Start a fresh, empty signing draft on the original PDF after a signed copy was saved. Use the original ID and current revision from pdf.signing_state. Use only when the user wants to sign again. Keeps the original, signed copy, and saved signature. Does not sign or apply any marks.',
    apply: (input, caller) => {
      requireAccess(input.id, caller);
      const { draft, undo } = signing.newDraft(input);
      return withCommandUndo(publicDraft(draft), undo);
    }, inverse: recordedInverse,
  }));
}

function registerFinishSigning({ registry, signing, library, requireAccess }: PdfSigningCommands) {
  registry.register(command({ output: jsonOutput,
    id: 'pdf.finish_signing', input: finishSigning, risk: 'external',
    description: 'Ask for approval to save a signed copy of an already completed draft. The certificate page defaults off. To fill values or apply saved marks and save with one approval, use pdf.fill_and_sign instead.',
    riskFor: (_input, { actor }) => actor === 'user' ? 'local-reversible' : 'external',
    approvalBinding: revisionBinding('1', 'pdf.finish_signing', finishSigning, ({ id, revision, values }, caller) => {
      requireAccess(id, caller);
      const { draft } = signing.state({ id });
      if (draft.revision !== revision) throw new CommandRefusal('INPUT', 'The signing draft changed. Reload it and try again.');
      requireReadyToFinish(draft, caller.actor);
      if (values) throw new CommandRefusal('INPUT', 'The user must finish from the viewer to include local form edits.');
      return JSON.stringify([draft.revision, library.entry({ id })!.name]);
    }),
    approval: ({ id, includeCertificate }) => ({ title: 'Finish signing', confirmLabel: 'Save signed copy',
      detail: `Save a signed copy of ${library.entry({ id })!.name} in Office › PDFs.${includeCertificate ? ' Include a signing certificate page.' : ''}` }),
    apply: async (input, caller) => {
      requireAccess(input.id, caller);
      return publicDraft(await signing.finish({ ...input, chatId: caller.chatScope?.libraryChatId }, caller.actor, caller.signal));
    },
  }));
}
