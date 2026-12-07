import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import { SKILL_CHANNELS, skillCatalogEntry, skillCatalogQuery, skillEnable, skillKey } from '../../contracts/skill-import.ts';
import { jsonOutput } from '../commands/actions.ts';
import { command, userCall, type DesktopRegistry } from '../commands/service.ts';
import type { PluginPackages } from '../plugins/packages.ts';
import { importedId } from './package.ts';
import { bindSkillImports } from './service.ts';

type Ports = { registry: DesktopRegistry; packages: PluginPackages; changed: () => void };

function registerSkillSearch({ registry, packages }: Ports) {
  const input = z.strictObject({ query: z.string().max(240).default('').describe('Words to match; leave empty to list skills.'), limit: z.number().int().min(1).max(30).default(15) });
  const output = z.array(z.strictObject({ plugin: z.string(), name: z.string(), description: z.string(), enabled: z.boolean() }));
  registry.register(command({ id: 'skill.search', description: 'Search skills from installed plugins by name, workflow, or tags. For a skill saved from chat via skill.create, use skill.learned and skill.read instead. Read an enabled skill with plugin.readFile {"id": plugin, "skill": name}; a skill with enabled false needs its plugin turned on first.',
    input, output, risk: 'read', apply: async ({ query, limit }) => {
      await packages.ready;
      return packages.catalog.search({ query, limit: 30 }).filter(({ status }) => status !== 'available')
        .flatMap(({ id, skills, status }) => skills.map(({ name, description }) => ({ plugin: id, name, description, enabled: status === 'enabled' })))
        .sort((a, b) => Number(b.name.includes(query)) - Number(a.name.includes(query))).slice(0, limit);
    } }));
}

export function registerSkillImports(ports: Ports & {
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  const { registry, packages, changed, ipcMain, assertSender } = ports;
  const imports = bindSkillImports(packages);
  registry.register(command({ id: 'skill.catalog', description: 'List or search skills from a source such as hermes, including compatibility and installed status.',
    input: skillCatalogQuery, output: z.array(skillCatalogEntry), risk: 'read', apply: async (input) => { await packages.ready; return imports.catalog(input); } }));
  registry.register(command({ output: jsonOutput, id: 'skill.import', input: skillKey, risk: 'external',
    riskFor: (_, caller) => caller.actor === 'agent' ? 'external' : 'local-reversible',
    description: 'Import a selected skill as an agent plugin. Skills requiring terminal or file access stay disabled until the user grants access on the Skills page.',
    apply: async (input) => {
      await packages.ready;
      const result = await imports.install(input);
      changed();
      return { ...result, enabled: packages.enabled(result) };
    } }));
  registry.register(command({ output: jsonOutput, id: 'skill.enable', input: skillEnable, risk: 'local-reversible', uiOnly: true,
    description: 'Enable an imported skill with the terminal or file access confirmed by the user.',
    apply: async ({ source, skill, grants }) => {
      await packages.ready;
      const id = importedId({ source, skill });
      await packages.enableImported({ id, grants, revision: packages.get({ id }).digest });
      changed();
      return { id, enabled: true };
    } }));
  registerSkillSearch(ports);
  for (const [key, channel] of Object.entries(SKILL_CHANNELS)) {
    ipcMain.handle(channel, (event, raw: unknown) => {
      assertSender({ event });
      return registry.invoke('skill.' + key, raw, userCall());
    });
  }
}
