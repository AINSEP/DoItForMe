import { CommandRefusal } from '@difm/commands';
import type { PdfSigningService } from '../../core/pdf-signing-service.js';
import type { z } from 'zod';
import type { placedBlank } from './signing-schemas.js';

export function resolveBlank(signing: PdfSigningService, id: string, { blankId, value, ...properties }: z.output<typeof placedBlank>) {
  const position = signing.blanks(id).get(blankId);
  if (!position) throw new CommandRefusal('INPUT', 'placements.blankId is unavailable for this PDF. Read pdf.find_text again and use a returned blankId.');
  if (properties.dateFormat && properties.kind !== 'date') throw new CommandRefusal('INPUT', 'Only a date placement can specify dateFormat.');
  return { ...properties, ...position, initialValue: value };
}
