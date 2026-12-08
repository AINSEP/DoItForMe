import type { PdfSigningField } from '@difm/pdf';
import { jsonOutput, command } from '../command.js';
import type { CommandCaller, DesktopRegistry } from '../command.js';
import { selectedPdfSigner, type PdfSigningDraft } from '@difm/contracts';
import type { PdfLibrary } from '../../core/pdf-library.js';
import { addAgentField, addSigningFields, editAgentField, finishSigning, setSigner, signingField, updateFieldTarget } from './signing-schemas.js';
import { appearanceKey, canUseAppearance, isMark } from '../../adapters/pdf/signing-fields.js';
import { pdfFileInput } from './schemas.js';
import { requireReadyToFinish, type PdfSigningService } from '../../core/pdf-signing-service.js';

export type RequirePdf = (id: string, caller: CommandCaller) => void;

function publicDraft({ revision, signer, fields, signedCopy }: PdfSigningDraft) {
  return {
    revision, signer, signedCopy,
    fields: fields.map(({ value, ...field }) => ({ ...field, completed: Boolean(value) })),
  };
}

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
      const field = signingField.parse({ ...current, ...changes });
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
  registerApplySavedSignature(ports);
  registerFinishSigning(ports);
}

function registerSigningDetails({ registry, signing, library, requireAccess }: PdfSigningCommands) {
  registry.register(command({ output: jsonOutput,
    id: 'pdf.signing_state', input: pdfFileInput, risk: 'read',
    description: 'Read signing fields, revision and saved-signature eligibility. For an unsigned PDF whose required fields need the signer, call pdf.start_signing with the same id to open the human signing step.',
    apply: ({ id }, caller) => {
      requireAccess(id, caller);
      const { draft, saved } = signing.state({ id });
      const state = publicDraft(draft);
      const fields = state.fields.map((field) => ({ ...field,
        canApplySavedSignature: !draft.signedCopy && !field.completed && isMark(field.kind) && canUseAppearance(field.signer, saved),
      }));
      return { ...state, fields, savedSigner: saved?.name, selectedSigner: selectedPdfSigner(draft), assignedSigners: [...new Set(draft.fields.map(({ signer }) => signer))] };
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
    description: 'Ask the user to approve saving a signed PDF and certificate after they apply their marks and complete all required fields.',
    riskFor: (_input, { actor }) => actor === 'user' ? 'local-reversible' : 'external',
    revision: ({ id, revision, values }, caller) => {
      requireAccess(id, caller);
      if (values) throw new Error('The user must finish from the viewer to include local form edits.');
      const { draft } = signing.state({ id });
      if (draft.revision !== revision) throw new Error('The signing draft changed. Reload it and try again.');
      requireReadyToFinish(draft);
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

function registerApplySavedSignature({ registry, signing, library, requireAccess }: PdfSigningCommands) {
  const readTarget = ({ id, revision, fieldId }: ReturnType<typeof updateFieldTarget.parse>, caller: CommandCaller) => {
    requireAccess(id, caller);
    const { draft, saved } = signing.state({ id });
    if (draft.revision !== revision || draft.signedCopy) throw new Error('The signing draft changed. Reload it and try again.');
    const field = editableField(draft.fields, fieldId);
    if (!isMark(field.kind)) throw new Error('Choose a signature or initials field.');
    if (!saved || !canUseAppearance(field.signer, saved)) {
      throw new Error('Only the signer can adopt a signature. Open the human signing step with pdf.start_signing using this PDF id, then ask the signer to adopt their signature and complete their fields.');
    }
    return { saved, field, document: library.entry({ id })!.name };
  };
  registry.register(command({ output: jsonOutput,
    id: 'pdf.apply_saved_signature', input: updateFieldTarget, risk: 'external',
    description: 'Ask in chat before applying the owner’s saved mark to an eligible field. Use pdf.signing_state for the field ID, revision and canApplySavedSignature. If false, open pdf.start_signing for the human to complete their fields.',
    revision: (input, caller) => {
      const { saved, document } = readTarget(input, caller);
      return JSON.stringify([input.revision, document, appearanceKey(saved)]);
    },
    approval: (input, caller) => {
      const { saved, field, document } = readTarget(input, caller);
      return { title: 'Apply saved signature', confirmLabel: 'Apply signature',
        detail: `Apply the saved ${field.kind} for ${saved.name} on page ${field.page} of ${document}.` };
    },
    apply: async (input, caller) => {
      const { saved } = readTarget(input, caller);
      return publicDraft(await signing.update({ ...input, change: { action: 'apply', fieldId: input.fieldId, appearance: saved } }));
    },
  }));
}
