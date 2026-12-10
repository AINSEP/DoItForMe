import type { RouteAddresses } from '../route-addresses.ts';
import { deckAddress } from '@difm/contracts';
import { fileItemKey } from '@difm/contracts/files';
import type { PageEntityLookup } from '@jini-ai/core/contracts/site/agentic';
import { z } from 'zod';
import type { CalendarBinding } from '../composition/slices/calendar.ts';
import type { OfficeItem } from '../../contracts/office.ts';
import type { CommandCaller, DesktopRegistry } from './service.ts';

type Ports = {
  registry: DesktopRegistry;
  addresses?: () => RouteAddresses | undefined;
  taskType: (input: { id: string; actor: CommandCaller['actor'] }) => { id: string };
  calendar?: Pick<CalendarBinding, 'findEvent'>;
  views: { editors: { findOfficeItem: (id: string) => OfficeItem | undefined }; store: { list: () => readonly { id: string }[]; get: (input: { id: string; conversationId?: string }) => unknown } };
};

function eventDay(start: string, timeZone?: string) {
  if (start.length === 10) return start;
  return new Intl.DateTimeFormat('sv-SE', timeZone ? { timeZone } : {}).format(new Date(start));
}

function eventEntity(calendar: Ports['calendar'], id: string, timeZone?: string) {
  const event = calendar?.findEvent(id);
  if (!event) return null;
  return { params: { id: 'event:' + event.eventId }, query: { date: eventDay(event.start, timeZone) }, entityId: event.eventId };
}

async function fileEntity(registry: DesktopRegistry, id: string, caller: CommandCaller) {
  if (!fileItemKey.safeParse(id).success) return null;
  const file = z.object({ folderId: z.uuid().nullable() }).parse(await registry.invoke('files.get', { key: id }, caller));
  return { params: { id }, query: { tab: 'viewer', ...(file.folderId && { folder: file.folderId }) }, entityId: id };
}

async function existingRecord(check: () => Promise<boolean>, missing: string) {
  try { return await check(); }
  catch (error) {
    if (error instanceof Error && error.message === missing) return false;
    throw error;
  }
}

/** Unsaved drafts (like a loaded view sample) are not listed; the agent may open only its own chat's drafts. */
function draftExists(store: Ports['views']['store'], id: string, caller: CommandCaller) {
  try {
    store.get({ id, conversationId: caller.actor === 'agent' ? caller.scope : undefined });
    return true;
  } catch (error) {
    if (error instanceof Error && ['This page is unavailable.', 'This page is in Trash.'].includes(error.message)) return false;
    throw error;
  }
}

function officeExists(item: OfficeItem | undefined, type: string) {
  if (!item || item.trashed || item.kind !== (type === 'sheet' ? 'Spreadsheet' : 'Document')) return false;
  return type !== 'note' || item.quickNote;
}

async function recordExists({ views, taskType }: Ports, { page, type, id }: Parameters<PageEntityLookup>[0], caller: CommandCaller) {
  switch (type) {
    case 'task': return existingRecord(async () => {
      const result = taskType({ id, actor: caller.actor });
      return !page.startsWith('tasks-') || page.slice(6) === result.id;
    }, 'This task is unavailable.');
    case 'doc':
    case 'sheet':
    case 'note': return officeExists(views.editors.findOfficeItem(id), type);
    case 'view': return views.store.list().some((view) => view.id === id) || draftExists(views.store, id, caller);
    default: return false;
  }
}

function resolveEntityAddress(addresses: RouteAddresses | undefined, type: string, address: string) {
  if (!addresses) return address;
  if (type === 'file') {
    const route = addresses.translate('#/folders?' + new URLSearchParams({ item: address }));
    return new URLSearchParams(route.internal.split('?')[1]).get('item') ?? address;
  }
  return addresses.lookup(type === 'calendar-event' ? 'event' : type, address)?.id ?? address;
}

async function deckEntity(registry: DesktopRegistry, id: string, caller: CommandCaller) {
  if (!deckAddress.safeParse(id).success) return null;
  const deck = z.object({ id: z.uuid(), slug: deckAddress.optional() }).parse(await registry.invoke('deck.get', { id }, caller));
  return { params: { id: deck.slug ?? deck.id }, entityId: deck.id };
}

/** Only resolve existing records reachable through the same workspace services as the UI. */
export function bindPageEntities(ports: Ports) {
  return (caller: CommandCaller): PageEntityLookup => async (entity) => {
    const { type } = entity;
    const addresses = ports.addresses?.();
    const id = resolveEntityAddress(addresses, type, entity.id);
    if (type === 'calendar-event') return eventEntity(ports.calendar, id, caller.timeZone);
    if (type === 'file') return fileEntity(ports.registry, id, caller);
    if (type === 'deck') return addresses && !addresses.lookup('deck', id) ? null : deckEntity(ports.registry, id, caller);
    if (!z.uuid().safeParse(id).success || !await recordExists(ports, entity, caller)) return null;
    return { params: { id }, entityId: id };
  };
}
