import { randomUUID } from 'node:crypto';
import { NOTES_CHANNELS } from '../../../contracts/notes.ts';
import { wireDesktopNotes } from '../../notes-wiring.ts';
import type { ServicePorts } from '../ports.ts';

export function bindOfficeDocuments(ports: Omit<Parameters<typeof wireDesktopNotes>[0], 'now' | 'newId' | 'changed'> &
  Pick<ServicePorts, 'publishChange'>) {
  const { publishChange, ...notes } = ports;
  return wireDesktopNotes({ ...notes, now: Date.now, newId: randomUUID,
    changed: () => publishChange({ channel: NOTES_CHANNELS.changed }) });
}
