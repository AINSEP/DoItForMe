import { ToolInputError, type ToolRegistration } from '@jini-ai/core';
import { z } from 'zod';
import { pluginId, pluginImprovement, pluginNotes } from '../../contracts/plugins.ts';
import type { PluginPackages } from './packages.ts';

const parameters = z.strictObject({ id: pluginId, skill: z.string().max(80).optional(), file: z.string().min(1).max(512).optional() });
const policy: ToolRegistration['policy'] = {
  authorize: ({ principal }) => principal.id === 'desktop-operator' ? 'allow' : 'deny',
};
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
    descriptor: { id: toolId, description: 'Read an enabled Do It For Me plugin manifest or its effective skill, prompt, or supporting text file.',
      readOnly: true, inputSchema: z.toJSONSchema(parameters) },
    policy,
    handler: async ({ input }) => {
      const parsed = parameters.safeParse(input);
      if (!parsed.success) throw new ToolInputError({ message: 'Specify the plugin ID and optional skill name.' });
      const { id, skill, file: requested } = parsed.data;
      const plugin = enabledPlugin({ packages, id });
      if (skill && requested) throw new ToolInputError({ message: 'Choose either a skill or a package-relative file.' });
      const file = requested ?? readFileName({ plugin, name: skill });
      if (!/\.(?:md|txt|json)$/i.test(file)) throw new ToolInputError({ message: 'Choose an installed text file.' });
      const content = await packages.effectiveFile({ id, file });
      enabledPlugin({ packages, id });
      const limit = plugin.importedSkill ? 64_000 : 16_000;
      return { id, skill, file, desktopGuidance: plugin.contributions?.desktopGuidance, content: content.slice(0, limit), truncated: content.length > limit };
    },
  };
}

export function buildPluginLayerTools({ packages }: { packages: PluginPackages }): ToolRegistration[] {
  return [{
    descriptor: { id: 'read_plugin_notes', description: 'Read notes for an enabled plugin.',
      readOnly: true, inputSchema: z.toJSONSchema(parameters.pick({ id: true })) },
    policy,
    handler: async ({ input }) => {
      const { id } = parameters.pick({ id: true }).parse(input);
      enabledPlugin({ packages, id });
      return { notes: packages.notes({ id }) };
    },
  }];
}

export function describePluginGuidance({ packages }: { packages: PluginPackages }) {
  const lines = packages.list().filter(({ enabled }) => enabled).slice(0, 30).map(({ id, skills, contributions }) =>
    `${id}${skills.length ? ` (skills: ${skills.slice(0, 15).map(({ name }) => name).join(', ')})` : ''}${contributions?.desktopGuidance ? ` — ${contributions.desktopGuidance}` : ''}`);
  return lines.length ? ` Enabled plugins: ${lines.join('; ')}. Use ${toolId} to read their relevant skills.` : '';
}
