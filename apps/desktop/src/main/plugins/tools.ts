import { chatRun, command, jsonOutput } from '../commands/scoped.ts';
import { ToolInputError } from '@jini-ai/core';
import type { DesktopRunScope } from '../desktop-agent-turn-policy.ts';
import { z } from 'zod';
import { pluginTarget, resolvePluginId } from '../../features/first-call/contracts/index.ts';
import type { PluginPackages } from './packages.ts';

const parameters = pluginTarget.extend({ skill: z.string().max(80).optional(), file: z.string().min(1).max(512).optional() });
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

export function buildPluginTool({ packages, scopeOf }: { packages: PluginPackages; scopeOf?: (input: { runId: string }) => DesktopRunScope | null }) {
  return command({
    id: 'plugin.readFile', description: 'Read an enabled Do It For Me plugin manifest or its effective skill, prompt, or supporting text file.',
    risk: 'read', input: parameters, inputSchema: { ...z.toJSONSchema(parameters), examples: [{ name: 'Action Items' }] },
    example: { name: 'Action Items' }, output: jsonOutput,
    apply: async (input, caller) => {
      const { runId: currentRun } = chatRun(caller);
      const { skill, file: requested } = input;
      const id = resolvePluginId(input, packages.listRecords());
      const plugin = enabledPlugin({ packages, id });
      const file = requestedFile({ plugin, requested, skill });
      if (!/\.(?:md|txt|json)$/i.test(file)) throw new ToolInputError({ message: 'Choose an installed text file.' });
      const runId = plugin.skills.some((item) => item.file === file) ? currentRun : undefined;
      if (!runId && isSkillRun(scopeOf?.({ runId: currentRun }))) throw new ToolInputError({ message: 'Only installed skills are available in this run.' });
      const content = await packages.effectiveFile({ id, file, runId });
      enabledPlugin({ packages, id });
      const limit = plugin.importedSkill ? 64_000 : 16_000;
      return { id, skill, file, desktopGuidance: plugin.contributions?.desktopGuidance, content: content.slice(0, limit), truncated: content.length > limit };
    },
  });
}

export function buildPluginLayerTools({ packages }: { packages: PluginPackages }) {
  return [command({
    id: 'plugin.readNotes', description: 'Read notes for an enabled plugin.', risk: 'read', input: pluginTarget,
    inputSchema: z.toJSONSchema(pluginTarget), output: jsonOutput,
    apply: (input, caller) => {
      chatRun(caller);
      const id = resolvePluginId(input, packages.listRecords());
      enabledPlugin({ packages, id });
      return { notes: packages.notes({ id }) };
    },
  })];
}

export const pluginDiscoveryGuidance = ' Use plugin.list for availability and setup, plugin.describe to read one plugin, and plugin.searchLocal and plugin.load to discover and read task guidance.';
