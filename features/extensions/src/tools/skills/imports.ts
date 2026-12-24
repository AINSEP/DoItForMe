import { createHash } from 'node:crypto';
import { CommandRefusal, revisionBinding } from '@difm/commands';
import { z } from 'zod';
import { skillCatalogEntry, skillCatalogQuery, skillEnable, skillKey } from '@difm/contracts';
import { jsonOutput, command, type DesktopRegistry } from '../commands.ts';
import type { PluginPackages } from '../../adapters/plugins/packages.ts';
import { noSkillFindings, skillFindingText } from '../../core/skills-i18n.ts';
import { importedId } from '../../adapters/skills/package.ts';
import { bindSkillImports, installedSkillFindings } from '../../adapters/skills/service.ts';

type Ports = { registry: DesktopRegistry; packages: PluginPackages; changed: () => void };

function registerSkillSearch({ registry, packages }: Ports) {
  const input = z.strictObject({ query: z.string().max(240).default('').describe('Words to match; leave empty to list skills.'), limit: z.number().int().min(1).max(30).default(15) });
  const output = z.array(z.strictObject({ plugin: z.string(), name: z.string(), description: z.string(), enabled: z.boolean() }));
  registry.register(command({ id: 'skill.search', description: 'Search skills provided by installed plugins by name, workflow, or tags.\nUse when: finding a skill inside an installed plugin before reading it with plugin.readFile.\nDon\'t use when: looking up a skill saved from chat via skill.create — use skill.learned and skill.read instead; browsing unimported external catalog skills — use skill.catalog instead; or searching plugins broadly — use plugin.search instead.\nArguments: query (search text up to 240 chars, defaults to "" to list installed skills) and limit (integer 1-30, defaults to 15).\nReturns: Array of {plugin, name, description, enabled}; pass {id: plugin, skill: name} to plugin.readFile (enable the plugin via plugin.enable first if enabled is false).\nSide effects: None; read-only.\nFails when: Input fails validation (INPUT) or the command is unavailable (UNAVAILABLE).\nKeywords: find skill, search plugin skills, list installed skills.\nExamples: "Find an installed skill for summarizing meetings"; "What skills do my plugins provide?"',
    input, output, risk: 'read', apply: async ({ query, limit }) => {
      await packages.ready;
      return packages.catalog.search({ query, limit: 30 }).filter(({ status }) => status !== 'available')
        .flatMap(({ id, skills, status }) => skills.map(({ name, description }) => ({ plugin: id, name, description, enabled: status === 'enabled' })))
        .sort((a, b) => Number(b.name.includes(query)) - Number(a.name.includes(query))).slice(0, limit);
    } }));
}

function skillImportRevision({ title, selected }: ReturnType<ReturnType<typeof bindSkillImports>['load']>, installed: string | undefined) {
  const { findings: _findings, ...content } = selected;
  return createHash('sha256').update(JSON.stringify([title, content, installed])).digest('hex');
}

export function bindSkillImportCommands(ports: Ports) {
  const { registry, packages, changed } = ports;
  const imports = bindSkillImports(packages);
  const revision = (input: z.output<typeof skillKey>, source: ReturnType<typeof imports.load>) =>
    skillImportRevision(source, packages.find({ id: importedId(input) })?.digest);
  registry.register(command({ id: 'skill.catalog', description: 'List or search external importable skills from a catalog source such as hermes.\nUse when: discovering external skills to import, checking compatibility, and seeing whether a skill is already installed.\nDon\'t use when: searching skills already installed in plugins — use skill.search instead; or importing a chosen skill — use skill.import instead.\nArguments: skillCatalogQuery fields (source, query, etc.).\nReturns: Array of skillCatalogEntry objects including compatibility and installed status.\nSide effects: None; read-only.\nFails when: Input fails validation (INPUT) or the command is unavailable (UNAVAILABLE).\nKeywords: browse skills, skill store, hermes catalog.\nExamples: "Search the hermes catalog for invoice skills"; "Show available skills I can import."',
    input: skillCatalogQuery, output: z.array(skillCatalogEntry), risk: 'read', apply: async (input) => { await packages.ready; return imports.catalog(input); } }));
  registry.register(command({ output: jsonOutput, id: 'skill.import', approvalCopy: { title: 'Import this skill?', summary: 'Installs the skill as a plugin. A skill that needs terminal or file access stays off until you allow it.', actionVerb: 'Import skill' }, input: skillKey, risk: 'external',
    approvalBinding: revisionBinding('2', 'skill.import', skillKey, async (input) => {
      await packages.ready;
      return revision(input, imports.load(input));
    }),
    approvalDetails: (input) => {
      const { findings } = imports.load(input).selected;
      return { source: input.source, skill: input.skill, findings: findings.length ? findings.map((finding) => skillFindingText[finding]) : [noSkillFindings] };
    },
    riskFor: (_, caller) => caller.actor === 'agent' ? 'external' : 'local-reversible',
    description: 'Import a skill from an external source as an agent plugin.\nUse when: installing a skill found via skill.catalog into the local plugin packages.\nDon\'t use when: browsing importable skills — use skill.catalog instead; or confirming terminal/file access to enable a restricted imported skill — use skill.enable instead.\nArguments: skillKey ({source, skill} identifying a skill from skill.catalog).\nReturns: Installed skill result object with id, findings, and enabled boolean (skills requiring terminal or file access start disabled until approved on the Skills page).\nSide effects: Prompts for external approval for agent callers, installs the imported skill package, and updates plugin state.\nFails when: Skill key is unknown or invalid (INPUT), approval is declined/stale (CommandApprovalError / CHANGED), or undo is running (BUSY).\nKeywords: import skill, install external skill, add hermes skill.\nExamples: "Import that skill from hermes"; "Install this catalog skill as a plugin."',
    apply: async (input, _caller, reviewed) => {
      await packages.ready;
      const selected = imports.load(input);
      if (reviewed?.some((target) => target.kind === 'skill.import' && target.version !== revision(input, selected))) {
        throw new CommandRefusal('CHANGED');
      }
      const result = await imports.install(input, selected);
      changed();
      return { ...result, enabled: packages.enabled(result) };
    } }));
  registry.register(command({ output: jsonOutput, id: 'skill.enable', input: skillEnable, risk: 'local-reversible', uiOnly: true,
    description: 'Enable an imported skill with the terminal or file access grants confirmed by the user.\nUse when: the human user approves requested file or terminal permissions on the Skills page to activate a disabled imported skill.\nDon\'t use when: importing the skill initially — use skill.import instead; or toggling a regular plugin — use plugin.enable instead.\nArguments: source, skill, and grants (confirmed permission grants per skillEnable).\nReturns: {id, enabled: true, findings}.\nSide effects: Saves permission grants and enables the imported skill plugin; UI-only and never callable by agents.\nFails when: Called by an agent (HUMAN_REQUIRED), skill is missing or input fails validation (INPUT), or undo is running (BUSY).\nKeywords: enable imported skill, grant skill permissions, activate skill.\nExamples: "Approve file access and enable this imported skill"; "Turn on the imported skill with these permissions."',
    apply: async ({ source, skill, grants }) => {
      await packages.ready;
      const id = importedId({ source, skill });
      const findings = installedSkillFindings(packages, { source, skill });
      await packages.enableImported({ id, grants, revision: packages.get({ id }).digest });
      changed();
      return { id, enabled: true, findings };
    } }));
  registerSkillSearch(ports);
}
