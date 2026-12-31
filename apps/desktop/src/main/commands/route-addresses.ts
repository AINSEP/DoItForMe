import type { Command, CommandInfo } from '@difm/commands';
import type { CommandCaller } from '@difm/contracts';
import type { RouteAddresses } from '../route-addresses.ts';

type Fields = Readonly<Record<string, string>>;
type Rule = { family: string; fields?: Fields; containers?: Fields };
const id = (family: string, containers?: Fields): Rule => ({ family, fields: { id: family }, containers });
const files: Rule = { family: 'file', fields: { key: 'file', folderId: 'folder' }, containers: { folder: 'folder', folders: 'folder', items: 'file', entries: 'file' } };
const task: Rule = { ...id('task', { tasks: 'task', items: 'task', rows: 'task', task: 'task' }), fields: { id: 'task', stickyId: 'sticky' } };
const calendar: Rule = { family: 'event', fields: { id: 'event', eventId: 'event' }, containers: { entries: 'event', selected: 'event' } };
const rules: Readonly<Record<string, Rule>> = {
  'task.open': task, 'task.context': task, 'task.get': task, 'task.list': task,
  'files.open': files, 'files.back': files, 'files.get': files, 'files.list': files, 'files.context': files,
  'note.get': id('note'), 'note.list': id('note', { notes: 'note' }),
  'stickies.list': id('sticky', { items: 'sticky', stickies: 'sticky' }),
  'deck.open': { family: 'deck', fields: { id: 'deck', deckId: 'deck' }, containers: { slides: 'slide' } }, 'deck.get': { family: 'deck', fields: { id: 'deck', slideId: 'slide' }, containers: { deck: 'deck', slides: 'slide' } },
  'deck.present': { family: 'deck', fields: { id: 'deck', slideId: 'slide' } },
  'pdf.open': id('pdf', { opened: 'pdf' }), 'pdf.list': id('pdf', { items: 'pdf', pdfs: 'pdf' }),
  'pdf.start_signing': id('pdf'), 'pdf.context': id('pdf'),
  'sheet.openLocal': id('library'), 'sheet.listLocal': id('library', { items: 'library' }),
  'page.list': id('view', { pages: 'view' }), 'view.get': id('view', { view: 'view' }), 'view.inspect': id('view'), 'view.list': id('view'),
  'library.get': { family: 'library-reference', fields: { reference: 'library-reference' } },
  'library.search': { family: 'library-reference', containers: { items: 'library-reference', stickies: 'library-reference' } },
  'library.getLocal': id('library'), 'library.listLocal': id('library', { items: 'library' }),
  'chat.list': id('chat'), 'chat.history': { family: 'message', fields: { conversationId: 'chat' }, containers: { messages: 'message' } },
  'chat.search': { family: 'message', fields: { conversationId: 'chat' } },
  'chat.usage': { family: 'chat', fields: { conversationId: 'chat' } },
  'chat.retryApproval': id('approval'), 'chat.openPendingApproval': id('approval'), 'chat.pendingApproval': id('approval'),
  'memory.list': id('memory', { entries: 'memory', items: 'memory' }),
  'notification.open': id('notification'), 'notification.read': id('notification'),
  'phone.open': id('phone'), 'phone.detail': id('phone'), 'phone.list': id('phone', { runs: 'phone' }),
  'schedule.openRun': { family: 'run', fields: { cursor: 'run' }, containers: { run: 'run' } },
  'schedule.history': { family: 'run', fields: { id: 'schedule', before: 'run' }, containers: { runs: 'run' } },
  'schedule.overview': id('schedule', { schedules: 'schedule' }), 'schedule.list': id('schedule', { schedules: 'schedule' }),
  'actionItems.inspect': id('action-item'), 'actionItems.pending': id('action-item', { items: 'action-item' }), 'actionItems.list': id('action-item', { items: 'action-item' }),
  'calendar.open': calendar, 'calendar.select': calendar, 'calendar.read': calendar, 'calendar.context': calendar,
  'visualization.list': id('chart'), 'calendar.range': calendar, 'calendar.refresh': calendar,
};

function ruleFor(name: string) {
  const [family, operation] = name.split('.');
  return (family === 'doc' || family === 'sheet') && ['open', 'list', 'read', 'get', 'context'].includes(operation ?? '')
    ? { ...id(family, { items: family, documents: family }), fields: { id: family, officeId: family } } : Object.hasOwn(rules, name) ? rules[name] : undefined;
}

function resolveFile(addresses: RouteAddresses, key: string) {
  const route = addresses.translate('/folders?' + new URLSearchParams({ item: key }));
  return route.records[0] && { id: new URLSearchParams(route.internal.split('?')[1]).get('item') ?? key, slug: route.records[0].slug };
}

function inputRecord(raw: unknown): raw is Record<string, unknown> {
  return raw !== null && typeof raw === 'object' && !Array.isArray(raw) &&
    [Object.prototype, null].includes(Object.getPrototypeOf(raw));
}

function calendarAddress(addresses: RouteAddresses, address: string) {
  const route = addresses.translate('/calendar?' + new URLSearchParams({ event: address }));
  const id = new URLSearchParams(route.internal.split('?')[1]).get('event') ?? address;
  return route.records[0] && { id, slug: route.records[0].slug };
}

function libraryAddress(addresses: RouteAddresses, reference: string) {
  const isSticky = reference.startsWith('NOTE:');
  const key = reference.replace(/^(LIB|NOTE):/u, '');
  const record = addresses.lookup(isSticky ? 'sticky' : 'library', key);
  return record && { ...record, id: (isSticky ? 'NOTE:' : 'LIB:') + record.id };
}

function lookupAddress(addresses: RouteAddresses, family: string, address: string) {
  if (family === 'file') return resolveFile(addresses, address);
  if (family === 'event') return calendarAddress(addresses, address);
  if (family === 'library-reference') return libraryAddress(addresses, address);
  const parent = family.startsWith('slide:') ? family.slice(6) : undefined;
  return addresses.lookup(parent ? 'slide' : family, address, parent);
}

function inputValue(addresses: RouteAddresses, family: string, field: string, address: string) {
  const record = lookupAddress(addresses, family, address);
  if (!record) return address;
  if (family === 'run') return Number(record.id);
  if (field === 'eventId') return record.id.replace(/^event:/u, '');
  return record.id;
}

function scopedFamily(family: string, input: Record<string, unknown>) {
  return family === 'slide' && typeof input.id === 'string' ? 'slide:' + input.id : family;
}

function resolveInput(input: unknown, addresses: RouteAddresses | undefined, fields?: Fields) {
  if (!addresses || !fields || !inputRecord(input)) return input;
  const resolved = { ...input };
  for (const [field, family] of Object.entries(fields)) {
    const value = input[field];
    if (typeof value === 'string') resolved[field] = inputValue(addresses, scopedFamily(family, resolved), field, value);
  }
  return resolved;
}

const outputIds: Fields = { conversationId: 'chat', messageId: 'message', cardId: 'approval',
  folderId: 'folder', eventId: 'event', scheduleId: 'schedule' };

function recordKey(row: Record<string, unknown>, family: string) {
  if (family === 'run') return row.cursor;
  if (family === 'file') return row.key;
  if (family === 'library-reference') return row.reference;
  return row.id ?? row.eventId;
}

function addRecordSlug(row: Record<string, unknown>, addresses: RouteAddresses, family: string) {
  const key = recordKey(row, family);
  if (typeof key !== 'string' && typeof key !== 'number') return;
  const slug = lookupAddress(addresses, family, String(key))?.slug;
  if (slug) row.slug = slug;
  if (family === 'library-reference' && typeof key === 'string') row.id = key.replace(/^(LIB|NOTE):/u, '');
}

function addRelatedSlugs(row: Record<string, unknown>, addresses: RouteAddresses) {
  for (const [key, type] of Object.entries(outputIds)) {
    const address = row[key];
    if (typeof address !== 'string') continue;
    const record = addresses.lookup(type, address);
    if (record) row[key.replace(/Id$/u, 'Slug')] = record.slug;
  }
}

function addLinks(row: Record<string, unknown>, addresses: RouteAddresses) {
  for (const key of ['href', 'path', 'route']) {
    const link = row[key];
    if (typeof link === 'string' && /^#?\/(?!\/)/u.test(link)) row[key] = addresses.translate(link).canonical;
  }
}

function describeOutput(value: unknown, addresses: RouteAddresses, family: string, containers?: Fields, outside = false): unknown {
  if (Array.isArray(value)) return value.map((entry: unknown) => describeOutput(entry, addresses, family, containers, outside));
  if (!inputRecord(value)) return value;
  const row = { ...value };
  // A readable slug repeats the title, so a record holding quoted outside text keeps only its ID.
  const quoted = outside || row.externalContent !== undefined;
  if (!quoted) addRecordSlug(row, addresses, family);
  addRelatedSlugs(row, addresses);
  addLinks(row, addresses);
  describeContainers(row, addresses, quoted, containers);
  return row;
}

function describeContainers(row: Record<string, unknown>, addresses: RouteAddresses, quoted: boolean, containers?: Fields) {
  for (const [key, type] of Object.entries(containers ?? {})) {
    const child = type === 'slide' && typeof row.id === 'string' ? 'slide:' + row.id : type;
    if (Object.hasOwn(row, key)) row[key] = describeOutput(row[key], addresses, child, undefined, quoted);
  }
}

function describeInfo(info: CommandInfo, { fields }: Rule): CommandInfo {
  const source = info.inputSchema.properties;
  if (!inputRecord(source)) return info;
  const properties = { ...source };
  let acceptsSlug = false;
  for (const field of Object.keys(fields ?? {})) {
    if (!Object.hasOwn(properties, field)) continue;
    acceptsSlug = true;
    properties[field] = { anyOf: [properties[field], { type: 'string', minLength: 1, maxLength: 512, description: 'Current or former record slug.' }] };
  }
  const inputSchema = { ...info.inputSchema, properties };
  return { ...info, inputSchema, surfaceInput: inputSchema,
    description: info.description + (acceptsSlug ? ' Record arguments also accept current or former slugs.' : '') +
      ' Returned records include their readable slug when available.' };
}

export function addressableCommand(command: Command<CommandCaller>, addresses: () => RouteAddresses | undefined): Command<CommandCaller> {
  const rule = ruleFor(command.info.id);
  if (!rule) return command;
  const input = (raw: unknown) => resolveInput(raw, addresses(), rule.fields);
  return {
    ...command,
    info: describeInfo(command.info, rule),
    inputIssues: (raw) => command.inputIssues?.(input(raw)),
    prepare: (raw, caller) => {
      const approvalInput = input(raw);
      const operation = command.prepare(approvalInput, caller);
      return { ...operation, approvalInput, apply: async (reviewedTargets) => {
        const result = await operation.apply(reviewedTargets);
        const routes = addresses();
        return routes && caller.actor === 'agent'
          ? { ...result, output: describeOutput(result.output, routes, rule.family, rule.containers) } : result;
      } };
    },
  };
}
