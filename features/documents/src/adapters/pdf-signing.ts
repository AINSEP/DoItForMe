import type { DatabaseSync } from 'node:sqlite';
import { createPdfSigning as createJiniSigning, type PdfSigningService } from '@jini-ai/office/pdf/signing';
import { signingStore } from '@jini-ai/office/pdf/signing-sqlite';

type Ports = Omit<Parameters<typeof createJiniSigning>[0], 'store' | 'imageLimits'> & { db: DatabaseSync };

/** Jini's signing over this app's database, with this app's limit on signature images. */
export function createPdfSigning({ db, ...ports }: Ports): PdfSigningService {
  return createJiniSigning({ ...ports, store: signingStore(db), imageLimits: { width: 900, height: 300 } });
}
