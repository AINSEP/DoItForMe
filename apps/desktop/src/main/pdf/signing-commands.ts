import { registerAction } from '../commands/actions.ts';
import type { CommandCaller, DesktopRegistry } from '../commands/service.ts';
import type { PdfSigningDraft } from '../../contracts/pdf-signing.ts';
import type { PdfLibrary } from './library.ts';
import { addAgentField } from './signing-schemas.ts';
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
      throw new Error('Use a PDF the user shared with the assistant on the PDFs page or made available in this conversation.');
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
}
