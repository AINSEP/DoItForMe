import { fileItemKey } from '../../features/files/contracts/index.ts';
import type { PageEntityLookup } from '@jini-ai/core/contracts/site/agentic';
import { z } from 'zod';
import type { registerCalendar } from '../../features/calendar/main/index.ts';
import type { OfficeItem } from '../../contracts/office.ts';
import type { CommandCaller, DesktopRegistry } from './service.ts';

type Ports = {
  registry: DesktopRegistry;
  calendar: Pick<ReturnType<typeof registerCalendar>, 'findEvent'>;
  views: { editors: { findOfficeItem: (id: string) => OfficeItem | undefined }; store: { list: () => readonly { id: string }[] } };
};

function eventDay(start: string, timeZone?: string) {
  if (start.length === 10) return start;
  return new Intl.DateTimeFormat('sv-SE', timeZone ? { timeZone } : {}).format(new Date(start));
}

function eventEntity(calendar: Ports['calendar'], id: string, timeZone?: string) {
  const event = calendar.findEvent(id.replace(/^google:/u, ''));
  if (!event || event.status === 'cancelled') return null;
  return { params: { id: 'google:' + event.eventId }, query: { date: eventDay(event.start, timeZone) } };
}

async function fileEntity(registry: DesktopRegistry, id: string, caller: CommandCaller) {
  if (!fileItemKey.safeParse(id).success) return null;
  const file = z.object({ folderId: z.uuid().nullable() }).parse(await registry.invoke('files.get', { key: id }, caller));
  return { params: { id }, query: { tab: 'viewer', ...(file.folderId && { folder: file.folderId }) } };
}

async function taskExists(registry: DesktopRegistry, page: string, id: string, caller: CommandCaller) {
  const { task } = z.object({ task: z.object({ typeId: z.string() }) }).parse(await registry.invoke('task.get', { id }, caller));
  return !page.startsWith('tasks-') || page.slice(6) === task.typeId;
}

function officeExists(item: OfficeItem | undefined, type: string) {
  if (!item || item.trashed || item.kind !== (type === 'sheet' ? 'Spreadsheet' : 'Document')) return false;
  return type !== 'note' || item.quickNote;
}

async function recordExists({ registry, views }: Ports, { page, type, id }: Parameters<PageEntityLookup>[0], caller: CommandCaller) {
  switch (type) {
    case 'task': return taskExists(registry, page, id, caller);
    case 'doc':
    case 'sheet':
    case 'note': return officeExists(views.editors.findOfficeItem(id), type);
    case 'view': return views.store.list().some((view) => view.id === id);
    case 'deck': await registry.invoke('deck.get', { id }, caller); return true;
    default: return false;
  }
}

/** Only resolve existing records reachable through the same workspace services as the UI. */
export function bindPageEntities(ports: Ports) {
  return (caller: CommandCaller): PageEntityLookup => async (entity) => {
    const { type, id } = entity;
    if (type === 'calendar-event') return eventEntity(ports.calendar, id, caller.timeZone);
    if (type === 'file') return fileEntity(ports.registry, id, caller);
    if (!z.uuid().safeParse(id).success || !await recordExists(ports, entity, caller)) return null;
    return { params: { id } };
  };
}
