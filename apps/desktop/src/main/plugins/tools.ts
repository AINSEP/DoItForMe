import { ToolInputError, type ToolRegistration } from '@jini-ai/core';
import { z } from 'zod';
import { pluginId } from '../../contracts/plugins.ts';
import type { PluginPackages } from './packages.ts';

const parameters = z.strictObject({ id: pluginId, skill: z.string().max(80).optional() });
const toolId = 'read_installed_plugin';

function enabledPlugin({ packages, id }: { packages: PluginPackages; id: string }) {
  const record = packages.get({ id });
  if (!record.enabled) throw new ToolInputError({ message: 'This plugin is unavailable or disabled.' });
  return record;
}

function readFileName({ plugin, name }: { plugin: ReturnType<typeof enabledPlugin>; name: string | undefined }) {
  const file = name === undefined
    ? (plugin.family === 'agent' ? 'plugin.json' : 'jini.plugin.json')
    : plugin.skills.find((skill) => skill.name === name)?.file;
  if (!file) throw new ToolInputError({ message: 'This plugin has no skill by that name.' });
  return file;
}

export function buildPluginTool({ packages }: { packages: PluginPackages }): ToolRegistration {
  return {
    descriptor: { id: toolId, description: 'Read an enabled DoItForMe plugin manifest or an enabled plugin skill by its name.',
      readOnly: true, inputSchema: z.toJSONSchema(parameters) },
    policy: { authorize: ({ principal }) => principal.id === 'desktop-operator' ? 'allow' : 'deny' },
    handler: async ({ input }) => {
      const parsed = parameters.safeParse(input);
      if (!parsed.success) throw new ToolInputError({ message: 'Specify the plugin ID and optional skill name.' });
      const { id, skill } = parsed.data;
      const plugin = enabledPlugin({ packages, id });
      const file = readFileName({ plugin, name: skill });
      const content = await packages.file({ id, file });
      enabledPlugin({ packages, id });
      return { id, skill, content: content.slice(0, 16_000) };
    },
  };
}

export function describePluginGuidance({ packages }: { packages: PluginPackages }) {
  const lines = packages.list().filter(({ enabled }) => enabled).slice(0, 30).map(({ id, skills }) =>
    `${id}${skills.length ? ` (skills: ${skills.slice(0, 15).map(({ name }) => name).join(', ')})` : ''}`);
  return lines.length ? ` Enabled plugins: ${lines.join('; ')}. Use ${toolId} to read their relevant skills.` : '';
}
