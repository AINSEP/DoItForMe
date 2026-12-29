import { registerPluginActions } from '../../plugins/actions.ts';
import {
  registerPluginInvocationCommands, buildPluginLayerTools, buildPluginTool, buildAutoPluginTools,
  buildLearnedSkillTool, registerLearnedSkillList, registerSkillCreate,
  registerSkillExport, type SaveSharedSkill,
} from '@difm/extensions/tools';
import type { ChatScopeReader, CommandContribution, CommandRegistrar, PluginDiscoveryGrant } from '@difm/contracts';
import type { CommandCaller } from '../../commands/service.ts';
import { APP_DATA_CHANNELS } from '../../../contracts/app-data.ts';
import { type DesktopRegistry } from '../../commands/service.ts';
import { skillsChangedChannel } from '../../../contracts/skills.ts';
import type { DesktopLibrary } from '../bridges/library-resources.ts';
import { bindSkillLearning } from '../../plugins/skill-learning.ts';
import { registerSkillLearningIpc } from '../../plugins/skill-learning-ipc.ts';
import { createPluginPackages, createDesktopAutoPlugins } from '../bridges/extensions-adapters.ts';
import { registerSkillImports } from '../../skills/commands.ts';
import { registerPluginIpc } from '../../plugins/ipc.ts';
import { bindPluginAudit } from '@difm/extensions/adapters';
import { bindPostWrite, registerPluginInspection, showPostWriteWarning } from '../../plugins/post-write.ts';
import { createAppValues } from '../../app-values.ts';
import { openDesktopDatabase } from '../../desktop-database.ts';
import type { ServicePorts } from '../ports.ts';

export function bindExtensions(ports: Parameters<typeof registerPluginIpc>[0]) {
  registerPluginIpc(ports);
  registerSkillImports(ports);
}

/** A shared skill lands in Library like other exports, linked to the chat that asked for it. */
function saveSharedSkill({ library, files }: DesktopLibrary): SaveSharedSkill {
  return async ({ name, bytes }, caller) => {
    const item = await library.save({ name, source: 'artifact',
      ...(caller.origin === 'renderer' ? {} : { link: { kind: 'chat', targetId: caller.scope } }),
      stage: ({ name: staged }) => files.stageBytes({ name: staged, bytes }) });
    return { name: item.name, reference: `LIB:${item.id}`, page: `#/library/${item.id}` };
  };
}

export function wireSkillLearning({ ipcMain, assertSender, registry, publishChange, pluginsChanged, sharedFiles, ...ports }:
  Omit<Parameters<typeof registerSkillLearningIpc>[0], 'changed' | 'learning'> &
  Omit<Parameters<typeof bindSkillLearning>[0], 'changed'> & {
    publishChange: ServicePorts['publishChange']; pluginsChanged: () => void; sharedFiles: DesktopLibrary;
  }) {
  const changed = () => publishChange({ channel: skillsChangedChannel });
  const learning = bindSkillLearning({ ...ports, changed });
  registerSkillLearningIpc({ registry, ipcMain, assertSender, skills: ports.skills, learning,
    changed: () => { changed(); pluginsChanged(); } });
  registerSkillCreate({ registry, skills: ports.skills, changed });
  registerLearnedSkillList(registry, ports.skills);
  registerSkillExport({ registry, skills: ports.skills, save: saveSharedSkill(sharedFiles) });
  return learning;
}

export function bindAutoPlugins({ db, packages, values, publishChange }: {
  db: ReturnType<typeof openDesktopDatabase>['db']; packages: ReturnType<typeof createPluginPackages>;
  values: ReturnType<typeof createAppValues>; publishChange: ServicePorts['publishChange'];
}) {
  return createDesktopAutoPlugins({ db, packages, report: packages.report, readMode: () => values.read({ key: 'agentPlugins' }),
    writeMode: (mode) => { values.setAll({ entries: [['agentPlugins', mode]] }); publishChange({ channel: APP_DATA_CHANNELS.changed }); } });
}

/** Security guidance reviews successful writes and returns its advisory with the command result. */
export function wirePostWrite({ db, registry, packages, call, report }: { db: ReturnType<typeof openDesktopDatabase>['db']; packages: ReturnType<typeof createPluginPackages> } & {
  registry: DesktopRegistry; call: Parameters<typeof bindPostWrite>[0]['call']; report?: Parameters<typeof bindPostWrite>[0]['report'];
}) {
  const postWrite = bindPostWrite({ packages, call, audit: bindPluginAudit(db), report });
  registry.observeResults(async ({ id, input, caller, output }) => {
    // A read wrote nothing to check, and checking decodes every installed plugin.
    const risk = registry.describe(id)?.risk;
    if (risk === 'secret' || risk === 'read') return output;
    const warning = await postWrite({ operation: id, input, runId: caller.turn, signal: caller.signal });
    if (!warning) return output;
    await showPostWriteWarning(caller.tool?.options?.emitSurface, warning, report);
    return output && typeof output === 'object' && !Array.isArray(output) ? { ...output, warning } : { result: output, warning };
  });
  return postWrite;
}

export function mountCommandContributions({ registry, contributions }: {
  registry: CommandRegistrar<CommandCaller>; contributions: readonly CommandContribution<CommandCaller>[];
}) {
  for (const contribution of contributions) contribution.bind(registry);
}

export function pluginCommands({ packages, skills, autoPlugins, scopeOf }: {
  packages: ReturnType<typeof createPluginPackages>; skills: Parameters<typeof buildLearnedSkillTool>[0]['skills'];
  autoPlugins: ReturnType<typeof createDesktopAutoPlugins>; scopeOf: ChatScopeReader<PluginDiscoveryGrant>;
}) {
  return [buildPluginTool({ packages }), ...buildAutoPluginTools({ auto: autoPlugins, scopeOf }),
    ...buildPluginLayerTools({ packages }), buildLearnedSkillTool({ skills })];
}

/** Paid plugin actions (image and video generation) and plugin inspections become typed registry commands. */
export function mountPluginRuntime({ registry, ports, library, scopeOf, place, canWrite }: {
  registry: Parameters<typeof registerPluginInspection>[0]['registry'] & Parameters<typeof registerPluginInvocationCommands>[0]['registry']; ports: Omit<Parameters<typeof registerPluginInvocationCommands>[0], 'registry' | 'place' | 'canWrite'>;
  library: Parameters<typeof registerPluginActions>[0]['library']; scopeOf: Parameters<typeof registerPluginActions>[0]['scopeOf'];
  place: Parameters<typeof registerPluginInvocationCommands>[0]['place']; canWrite: (runId: string) => boolean;
}) {
  registerPluginInspection({ registry, packages: ports.packages, call: ports.call });
  registerPluginActions({ registry, packages: ports.packages, call: ports.call, router: ports.router,
    credentials: ports.credentials, library, scopeOf });
  registerPluginInvocationCommands({ ...ports, registry, place, canWrite });
}
