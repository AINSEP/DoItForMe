import { z } from 'zod';
import { pdfFileIdPattern } from '../../contracts/pdf.ts';

export const pdfFileId = z.string().regex(new RegExp(`^${pdfFileIdPattern}$`, 'u')).describe('The approved PDF library UUID from the user’s PDF reference.');
export const pdfFileInput = z.strictObject({ id: pdfFileId });
export const pdfValues = z.record(z.string().min(1).max(512), z.union([
  z.string().max(32_000), z.boolean(), z.array(z.string().max(4096)).max(100), z.null(),
]));
export const pdfEdits = pdfFileInput.extend({ values: pdfValues.optional() });
