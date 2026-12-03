import { z } from 'zod';
import { editorAddress } from '../../../contracts/embedded-editors.ts';

export const taskPriority = z.enum(['low', 'normal', 'high']);
const date = z.iso.date();
export const taskDue = z.union([
  date,
  z.enum(['today', 'tomorrow', 'this-week', 'next-week', 'overdue', 'none']),
  z.strictObject({ from: date, to: date }).refine(({ from, to }) => from <= to, 'Use a due date range in chronological order.'),
]);
export const taskSort = z.enum(['due', 'due-desc', 'updated', 'title']);

const uuid = z.uuid();
export const officeTarget = editorAddress.partial().extend({ officeId: uuid.optional() });

export function parseOfficeTarget({ id, officeId, node }: z.output<typeof officeTarget>) {
  if (officeId && node) throw new Error('Use officeId for an Office file, or id and node for an embedded editor.');
  if (officeId && id && officeId !== id) throw new Error('id and officeId must name the same Office file.');
  return { id: officeId ?? id, node, explicitOffice: Boolean(officeId) };
}
export const pageTarget = z.strictObject({
  id: uuid.optional(), revision: z.number().int().positive().optional(),
  route: z.string().regex(/^#?\/?(?:view-[\da-f-]+|views\?view=[\da-f-]+)$/iu).optional(),
});

const pluginName = z.string().trim().min(1).max(160);
export const pluginTarget = z.strictObject({ id: pluginName.optional(), name: pluginName.optional() });

export function parsePageTarget({ id, revision, route }: z.output<typeof pageTarget>) {
  const routeId = route ? uuid.parse(route.replace(/^#?\/?(?:view-|views\?view=)/iu, '')) : undefined;
  if (id && routeId && id !== routeId) throw new Error('id and route must name the same page.');
  return { id: id ?? routeId, revision };
}

export function findPlugin<T extends { id: string; name: string }>({ id, name }: z.output<typeof pluginTarget>, plugins: readonly T[]) {
  if (!id && !name) throw new Error('Provide a plugin id or exact display name from plugin.search.');
  const normalized = (value: string) => value.normalize('NFKC').trim().toLowerCase();
  const byId = plugins.find((plugin) => plugin.id === id);
  if (id && name && (!byId || normalized(byId.name) !== normalized(name))) throw new Error('id and name must identify the same plugin.');
  if (byId) return byId;
  const selector = normalized(name ?? id!);
  const matches = plugins.filter((plugin) => normalized(plugin.name) === selector);
  if (matches.length > 1) throw new Error('More than one plugin has that name. Choose an ID: ' + matches.map((plugin) => plugin.id).join(', '));
  return matches[0];
}

export function resolvePluginId(input: z.output<typeof pluginTarget>, plugins: readonly { id: string; name: string }[]) {
  const plugin = findPlugin(input, plugins);
  if (!plugin) throw new Error('Plugin unavailable. Search for it or install it first.');
  return plugin.id;
}

export { contextEntity, libraryFilters, pageContextSnapshot, type ContextEntity, type LibraryFilters, type PageContextSnapshot } from './page-context.ts';
