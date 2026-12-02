import { registerAction } from '../commands/actions.ts';
import type { CommandCaller, DesktopRegistry } from '../commands/service.ts';
import type { PdfSigningDraft } from '../../contracts/pdf-signing.ts';
import type { PdfLibrary } from './library.ts';
import { addAgentField, applyAgentSignature, signingTarget } from './signing-schemas.ts';
import { pdfFileInput } from './schemas.ts';
import type { PdfSigningService } from './signing.ts';

function publicDraft(draft: PdfSigningDraft) {
  return {
    revision: draft.revision,
    fields: draft.fields.map(({ value, ...field }) => ({ ...field, completed: Boolean(value) })),
    signedCopy: draft.signedCopy,
  };
}

export function registerSigningCommands({ registry, signing, library, allowed }: {
  registry: DesktopRegistry; signing: PdfSigningService; library: PdfLibrary; allowed: (input: { runId: string; id: string }) => boolean;
}) {
  const requireAccess = (id: string, caller: CommandCaller) => {
    if (!allowed({ runId: caller.turn, id }) || !library.entry({ id })) {
      throw new Error('Use a PDF library reference made available by the user in this conversation.');
    }
  };
  registerAction(registry, {
    id: 'pdf.detect_sign_fields', input: pdfFileInput, risk: 'read',
    description: 'Propose signature fields from text labels and AcroForm widgets. Also lists current fields, IDs, and draft revision without exposing signing appearances.',
    apply: async ({ id }, caller) => {
      requireAccess(id, caller);
      const suggestions = await signing.detect({ id });
      requireAccess(id, caller);
      return { documentName: library.entry({ id })!.name, ...publicDraft(signing.state({ id }).draft), suggestions };
    },
  });
  registerAction(registry, {
    id: 'pdf.add_field', input: addAgentField, risk: 'local-reversible',
    description: 'Add an empty signing field to a draft for review. Page is one-based. Bounds are fractions of the rotated page from the top-left.',
    apply: async ({ id, revision, field }, caller) => {
      requireAccess(id, caller);
      return publicDraft(await signing.update({ id, revision, change: { action: 'add', fields: [field] } }));
    },
  });
  registerAction(registry, {
    id: 'pdf.apply_signature', input: applyAgentSignature, risk: 'external',
    description: 'Ask the user to explicitly approve applying their saved signature or initials to this exact document and field. Use pdf.detect_sign_fields to obtain the current revision and field details.',
    revision: (input, caller) => { requireAccess(input.id, caller); return signing.approvalTarget(input); },
    apply: async (input, caller) => {
      requireAccess(input.id, caller);
      signing.approvalTarget(input);
      const { id, revision, fieldId } = input;
      return publicDraft(await signing.update({ id, revision, change: { action: 'apply', fieldId } }));
    },
  });
  registerFinalize({ registry, signing, requireAccess });
}

function registerFinalize({ registry, signing, requireAccess }: {
  registry: DesktopRegistry; signing: PdfSigningService; requireAccess: (id: string, caller: CommandCaller) => void;
}) {
  registerAction(registry, {
    id: 'pdf.finalize', input: signingTarget, risk: 'external',
    description: 'Ask the user to approve saving the completed signing draft as a new flattened PDF with a signing certificate. Requires all required fields to be filled.',
    revision: ({ id, revision }, caller) => {
      requireAccess(id, caller);
      if (signing.state({ id }).draft.revision !== revision) throw new Error('The signing draft changed. Review the current fields.');
      return String(revision);
    },
    apply: async (input, caller) => {
      requireAccess(input.id, caller);
      return publicDraft(await signing.finish(input, 'agent', caller.signal));
    },
  });
}
