import { z } from 'zod';

const pluginName = z.string().trim().min(1).max(160);
export const pluginTarget = z.strictObject({
  id: pluginName.optional(), name: pluginName.optional(), pluginId: pluginName.optional().describe('Alias for id. If both are supplied, they must match.'),
});

function targetId({ id, pluginId }: z.output<typeof pluginTarget>) {
  if (id && pluginId && id !== pluginId) throw new Error('id and pluginId must match. Pass one plugin ID.');
  return id ?? pluginId;
}

export function findPlugin<T extends { id: string; name: string }>(target: z.output<typeof pluginTarget>, plugins: readonly T[]) {
  const { name } = target;
  const id = targetId(target);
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
