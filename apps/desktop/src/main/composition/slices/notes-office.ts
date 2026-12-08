import { randomUUID } from 'node:crypto';
import { NOTES_CHANNELS } from '../../../contracts/notes.ts';
import { wireDesktopNotes } from '../bridges/notes-office.ts';
import type { ServicePorts } from '../ports.ts';

export function bindNotesOffice(ports: Omit<Parameters<typeof wireDesktopNotes>[0], 'now' | 'newId' | 'changed'> &
  Pick<ServicePorts, 'publishChange'>) {
  const { publishChange, ...notes } = ports;
  return wireDesktopNotes({ ...notes, now: Date.now, newId: randomUUID,
    changed: () => publishChange({ channel: NOTES_CHANNELS.changed }) });
}

export { buildEmbeddedTools as officeCommands } from '../../views/embedded-tools.ts';

import { officeRendererCommand } from '@difm/notes-office/tools';
import { registerDocumentCommands } from '../../views/embedded-tools.ts';
import type { CommandCaller, DesktopRegistry } from '../../commands/service.ts';

export function mountOfficeEditor(registry: DesktopRegistry, ports: Parameters<typeof registerDocumentCommands>[1] & {
  ready: Promise<unknown>;
}) {
  registerDocumentCommands(registry, ports);
  registry.register(officeRendererCommand<CommandCaller>(async (input) => {
    await ports.ready;
    return ports.editors.officeRequest(input);
  }));
}
