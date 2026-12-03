import { ToolInputError, type ToolRegistration } from '@jini-ai/core';
import type { DesktopRunScope } from '../desktop-agent-turn-policy.ts';
import { z } from 'zod';
import { pluginTarget, resolvePluginId } from '../../features/first-call/contracts/index.ts';
import type { PluginPackages } from './packages.ts';

const parameters = pluginTarget.extend({ skill: z.string().max(80).optional(), file: z.string().min(1).max(512).optional() });
const policy: ToolRegistration['policy'] = {
  authorize: ({ principal }) => principal.id === 'desktop-operator' ? 'allow' : 'deny',
};
const toolId = 'read_installed_plugin';

function enabledPlugin({ packages, id }: { packages: PluginPackages; id: string }) {
  const record = packages.get({ id });
  if (!record.enabled) {
    throw new ToolInputError({ message: `The "${id}" plugin is installed but turned off, so its files cannot be read yet. `
      + `Tell the owner, or ask to turn it on with invoke {"command": "plugin.enable", "input": {"id": "${id}", "enabled": true}}, which needs their approval.` });
  }
  return record;
}

function isSkillRun(scope: DesktopRunScope | null | undefined) {
  return scope?.toolProfile === 'skills';
}

function readFileName({ plugin, name }: { plugin: ReturnType<typeof enabledPlugin>; name: string | undefined }) {
  const file = name === undefined
    ? (plugin.family === 'agent' ? 'plugin.json' : 'jini.plugin.json')
    : plugin.skills.find((skill) => skill.name === name)?.file;
  if (!file) throw new ToolInputError({ message: 'This plugin has no skill by that name.' });
  return file;
}

function requestedFile({ plugin, requested, skill }: {
  plugin: ReturnType<typeof enabledPlugin>; requested?: string; skill?: string;
}) {
  if (skill && requested) throw new ToolInputError({ message: 'Choose either a skill or a package-relative file.' });
  return requested ?? readFileName({ plugin, name: skill });
}

export function buildPluginTool({ packages, scopeOf }: { packages: PluginPackages; scopeOf?: (input: { runId: string }) => DesktopRunScope | null }): ToolRegistration {
  return {
    descriptor: { id: toolId, description: 'Read an enabled Do It For Me plugin manifest or its effective skill, prompt, or supporting text file.',
      readOnly: true, inputSchema: { ...z.toJSONSchema(parameters), examples: [{ name: 'Action Items' }] } },
    policy,
    handler: async ({ input, run }) => {
      const parsed = parameters.safeParse(input);
      if (!parsed.success) throw new ToolInputError({ message: 'Specify the plugin ID or exact display name and optional skill name.' });
      const { skill, file: requested } = parsed.data;
      const id = resolvePluginId(parsed.data, packages.listRecords());
      const plugin = enabledPlugin({ packages, id });
      const file = requestedFile({ plugin, requested, skill });
      if (!/\.(?:md|txt|json)$/i.test(file)) throw new ToolInputError({ message: 'Choose an installed text file.' });
      const runId = plugin.skills.some((item) => item.file === file) ? run.id : undefined;
      if (!runId && isSkillRun(scopeOf?.({ runId: run.id }))) throw new ToolInputError({ message: 'Only installed skills are available in this run.' });
      const content = await packages.effectiveFile({ id, file, runId });
      enabledPlugin({ packages, id });
      const limit = plugin.importedSkill ? 64_000 : 16_000;
      return { id, skill, file, desktopGuidance: plugin.contributions?.desktopGuidance, content: content.slice(0, limit), truncated: content.length > limit };
    },
  };
}

export function buildPluginLayerTools({ packages }: { packages: PluginPackages }): ToolRegistration[] {
  return [{
    descriptor: { id: 'read_plugin_notes', description: 'Read notes for an enabled plugin.',
      readOnly: true, inputSchema: z.toJSONSchema(pluginTarget) },
    policy,
    handler: async ({ input }) => {
      const id = resolvePluginId(pluginTarget.parse(input), packages.listRecords());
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
