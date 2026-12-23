import type { DatabaseSync } from 'node:sqlite';
import { CommandRefusal } from '@difm/commands';
import type { PdfSignatureAppearance } from '@jini-ai/office/pdf';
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

/** Jini's signing over this app's database, with this app's limit on signature images. */
export function createPdfSigning({ db, ...ports }: Ports): PdfSigningService {
  const signing = createJiniSigning({ ...ports, store: signingStore(db) });
  return {
    ...signing,
    adopt: (input) => { checkAppearanceSize(input.appearance); signing.adopt(input); },
    update: async (input) => {
      if (input.change.action === 'apply') checkAppearanceSize(input.change.appearance);
      return signing.update(input);
    },
  };
}
