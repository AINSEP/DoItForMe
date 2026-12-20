import { chatRun, command, jsonOutput } from '../commands.ts';
import { ToolInputError } from '@jini-ai/core';
import { z } from 'zod';
import { pluginTarget, resolvePluginId, type ChatScopeReader, type PluginDiscoveryGrant } from '@difm/contracts';
import type { PluginPackages } from '../../adapters/plugins/packages.ts';

const parameters = pluginTarget.extend({ skill: z.string().max(80).optional(), file: z.string().min(1).max(512).optional() });
function enabledPlugin({ packages, id }: { packages: PluginPackages; id: string }) {
  const record = packages.get({ id });
  if (!record.enabled) {
    throw new ToolInputError({ message: `The "${id}" plugin is installed but turned off, so its files cannot be read yet. `
      + `Tell the owner, or ask to turn it on with invoke {"command": "plugin.enable", "input": {"id": "${id}", "enabled": true}}, which needs their approval.` });
  }
  return record;
}

type SkillScope = Pick<PluginDiscoveryGrant, 'toolProfile'>;
function isSkillRun(scope: SkillScope | null | undefined) {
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

export function buildPluginTool({ packages, scopeOf }: { packages: PluginPackages; scopeOf?: ChatScopeReader<SkillScope> }) {
  return command({
    id: 'plugin.readFile', description: 'Read an enabled plugin’s manifest, skill instructions, or supporting text file.\nUse when: reading the effective contents of a skill (from skill.search), a plugin manifest, or a .md/.txt/.json file listed by plugin.describe.\nDon\'t use when: checking a plugin’s setup status or listing its files — use plugin.describe instead; reading user-saved plugin notes — use plugin.readNotes instead; or reading a skill during a task run — use taskRun.skill instead.\nArguments: pluginTarget (id or name), plus either optional skill (skill name up to 80 chars) or optional file (package-relative .md/.txt/.json path up to 512 chars); omit both to read plugin.json / jini.plugin.json.\nReturns: {id, skill, file, desktopGuidance, content, truncated} where content is truncated at 64,000 chars for imported skills and 16,000 chars otherwise.\nSide effects: None; read-only.\nFails when: Plugin is disabled, both skill and file are passed, skill does not exist, file is not .md/.txt/.json, or non-skill file is requested in a skills-only run (ToolInputError); or plugin target/input is invalid (INPUT).\nKeywords: read plugin file, open skill text, view plugin manifest. Examples: "Read the Action Items plugin manifest"; "Open the instructions for this plugin skill."',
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
    id: 'plugin.readNotes', description: 'Read saved notes associated with an enabled plugin.\nUse when: checking custom notes stored for a specific enabled plugin.\nDon\'t use when: reading a plugin’s manifest, skill, or package files — use plugin.readFile instead; or reading setup instructions — use plugin.describe instead.\nArguments: pluginTarget (id or name of an enabled installed plugin).\nReturns: {notes} containing the plugin’s stored notes.\nSide effects: None; read-only.\nFails when: Plugin is disabled (ToolInputError), plugin target or caller fails validation (INPUT), or command is unavailable (UNAVAILABLE).\nKeywords: plugin notes, read extension notes, saved plugin info. Examples: "Read my saved notes for the Action Items plugin"; "Check if there are notes stored on this plugin."', risk: 'read', input: pluginTarget,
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
