import type { PdfSigningField } from '@difm/pdf';
import { CommandRefusal } from '@difm/commands';
import { jsonOutput, command } from '../command.js';
import type { CommandCaller, DesktopRegistry } from '../command.js';
import { selectedPdfSigner } from '@difm/contracts';
import type { PdfLibrary } from '../../core/pdf-library.js';
import { addAgentField, addSigningFields, editAgentField, finishSigning, setSigner, signingField, updateFieldTarget } from './signing-schemas.js';
import { canUseAppearance, eligibleSavedMarks, isMark, localSigningDate } from '../../adapters/pdf/signing-fields.js';
import { pdfFileInput } from './schemas.js';
import { signingFinishBlocker, type PdfSigningService } from '../../core/pdf-signing-service.js';
import { publicDraft, registerSigningBatchCommands } from './signing-batch-commands.js';

export type RequirePdf = (id: string, caller: CommandCaller) => void;

export type PdfSigningCommands = {
  registry: DesktopRegistry; signing: PdfSigningService; library: PdfLibrary; requireAccess: RequirePdf;
};

function editableField(fields: PdfSigningField[], fieldId: string) {
  const field = fields.find(({ id }) => id === fieldId);
  if (!field) throw new Error('The signing field was removed.');
  if (field.value) throw new Error('Only the user can clear an applied value before editing the field.');
  const { id: _id, value: _value, ...properties } = field;
  return properties;
}

function registerFieldCommands({ registry, signing, requireAccess }: PdfSigningCommands) {
  const add = ({ id, revision, fields }: ReturnType<typeof addSigningFields.parse>, caller: CommandCaller) => {
    requireAccess(id, caller);
    return signing.update({ id, revision, change: { action: 'add', fields } }).then(publicDraft);
  };
  const bounds = 'Page is one-based. Bounds are fractions of the rotated page from the top-left.';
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
    description: 'Move, resize, change the kind or required status, or assign a signer to an empty signing field. Get field IDs and revision from pdf.signing_state. ' + bounds,
    apply: async ({ id, revision, fieldId, changes }, caller) => {
      requireAccess(id, caller);
      const current = editableField(signing.state({ id }).draft.fields, fieldId);
      const properties = { ...current, ...changes };
      const field = signingField.parse({ ...properties, dateFormat: properties.kind === 'date' ? properties.dateFormat : changes.dateFormat });
      return publicDraft(await signing.update({ id, revision, change: { action: 'edit', fieldId, field } }));
    },
  }));
  registry.register(command({ output: jsonOutput,
    id: 'pdf.remove_field', input: updateFieldTarget, risk: 'local-reversible',
    description: 'Remove an empty signing field by ID. Read pdf.signing_state for the current draft revision.',
    apply: async ({ id, revision, fieldId }, caller) => {
      requireAccess(id, caller);
      editableField(signing.state({ id }).draft.fields, fieldId);
      return publicDraft(await signing.update({ id, revision, change: { action: 'remove', fieldId } }));
    },
  }));
}
export function registerSigningCommands(ports: PdfSigningCommands) {
  registerFieldCommands(ports);
  registerSigningDetails(ports);
  registerSigningBatchCommands(ports);
  registerFinishSigning(ports);
}

function registerSigningDetails({ registry, signing, library, requireAccess }: PdfSigningCommands) {
  registry.register(command({ output: jsonOutput,
    id: 'pdf.signing_state', input: pdfFileInput, risk: 'read',
    description: 'Read signing field IDs, labels, positions, date formats, completion, this computer’s calendar date, and eligibility for saved marks by explicit fieldId (canApplySavedSignature) or in a batch (canApplySavedSignatureInBatch). Includes named AcroForm fields and widget locations for pdf.fill or viewer focus. Use pdf.fill_fields for values, or pdf.fill_and_sign to fill, sign and save in one approval.',
    apply: async ({ id }, caller) => {
      requireAccess(id, caller);
      const inspection = await signing.inspect(id).catch(() => undefined);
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
    description: 'Propose signature fields from text labels and AcroForm widgets. Also lists current fields, IDs, and draft revision.',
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

function registerFinishSigning({ registry, signing, library, requireAccess }: PdfSigningCommands) {
  registry.register(command({ output: jsonOutput,
    id: 'pdf.finish_signing', input: finishSigning, risk: 'external',
    description: 'Ask for approval to save a signed copy of an already completed draft. To fill values or apply saved marks and save with one approval, use pdf.fill_and_sign instead.',
    riskFor: (_input, { actor }) => actor === 'user' ? 'local-reversible' : 'external',
    revision: ({ id, revision, values }, caller) => {
      requireAccess(id, caller);
      if (values) throw new Error('The user must finish from the viewer to include local form edits.');
      const { draft } = signing.state({ id });
      if (draft.revision !== revision) throw new Error('The signing draft changed. Reload it and try again.');
      if (signingFinishBlocker(draft)) throw new CommandRefusal('HUMAN_REQUIRED');
      return JSON.stringify([draft.revision, library.entry({ id })!.name]);
    },
    approval: ({ id }) => ({ title: 'Finish signing', confirmLabel: 'Save signed copy',
      detail: `Save a signed copy of ${library.entry({ id })!.name} with a signing certificate in Office › PDFs.` }),
    apply: async (input, caller) => {
      requireAccess(input.id, caller);
      return publicDraft(await signing.finish(input, caller.actor, caller.signal));
    },
  }));
}
