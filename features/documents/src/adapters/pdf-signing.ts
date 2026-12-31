import type { DatabaseSync } from 'node:sqlite';
import { CommandRefusal } from '@difm/commands';
import { maxSigningFields, type PdfSignatureAppearance } from '@jini-ai/office/pdf';
import { createPdfSigning as createJiniSigning, type PdfSigningService } from '@jini-ai/office/pdf/signing';
import { signingStore } from '@jini-ai/office/pdf/signing-sqlite';

/** Width and height from a PNG header. Jini checks that the bytes are a PNG; only the size limit is ours. */
function checkImageSize(png: string) {
  const header = Buffer.from(png, 'base64').subarray(16, 24);
  if (header.length === 8 && (header.readUInt32BE(0) > 900 || header.readUInt32BE(4) > 300)) {
    throw new CommandRefusal('INPUT', 'The signing image exceeds the supported size.');
  }
}

function checkAppearanceSize(appearance: PdfSignatureAppearance | null | undefined) {
  if (!appearance || appearance.kind === 'type') return;
  checkImageSize(appearance.signature.png);
  checkImageSize(appearance.initials.png);
}

type Ports = Omit<Parameters<typeof createJiniSigning>[0], 'store'> & { db: DatabaseSync };

/** Jini's signing over this app's database, with this app's limits on signature images and draft fields. */
export function createPdfSigning({ db, ...ports }: Ports): PdfSigningService {
  const store = signingStore(db);
  const signing = createJiniSigning({ ...ports, store });
  // Jini rechecks the revision at the write, so a concurrent edit cannot invalidate this count.
  const checkFieldTotal = (target: { id: string; revision: number }, added: number) => {
    if (added === 0) return;
    const current = store.requireRevision(target);
    if (current.fields.length + added > maxSigningFields) {
      throw new CommandRefusal('INPUT', 'A document can have up to 200 signing fields.');
    }
  };
  const checkBatch = (input: Parameters<PdfSigningService['planBatch']>[0]) =>
    checkFieldTotal(input, input.batch.placements?.length ?? 0);
  return {
    ...signing,
    adopt: (input) => { checkAppearanceSize(input.appearance); signing.adopt(input); },
    update: async (input) => {
      if (input.change.action === 'add') checkFieldTotal(input, input.change.fields.length);
      if (input.change.action === 'apply') checkAppearanceSize(input.change.appearance);
      return signing.update(input);
    },
    planBatch: (input) => { checkBatch(input); return signing.planBatch(input); },
    applyBatch: (input) => { checkBatch(input); return signing.applyBatch(input); },
    finishBatch: async (input, ...args) => { checkBatch(input); return signing.finishBatch(input, ...args); },
  };
}
