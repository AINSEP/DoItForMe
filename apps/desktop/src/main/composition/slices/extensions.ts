import { registerPluginActions } from '../../plugins/actions.ts';
import { registerPluginInvocationCommands } from '../../plugins/invoke-tool.ts';
import type { CommandContribution } from '@difm/contracts';
import type { CommandCaller } from '../../commands/service.ts';
import { buildPluginLayerTools, buildPluginTool } from '../../plugins/tools.ts';
import { buildAutoPluginTools } from '../../plugins/auto-plugin-tools.ts';
import { APP_DATA_CHANNELS } from '../../../contracts/app-data.ts';
import { type DesktopRegistry } from '../../commands/service.ts';
import { skillsChangedChannel } from '../../../contracts/skills.ts';
import { buildLearnedSkillTool, registerLearnedSkillList } from '../../plugins/learned-skill-tool.ts';
import { registerSkillCreate } from '../../plugins/skill-create-command.ts';
import { bindSkillLearning } from '../../plugins/skill-learning.ts';
import { registerSkillLearningIpc } from '../../plugins/skill-learning-ipc.ts';
import { createPluginPackages } from '../../plugins/packages.ts';
import { registerSkillImports } from '../../skills/commands.ts';
import { registerPluginIpc } from '../../plugins/ipc.ts';
import { bindPluginAudit, bindPostWrite, registerPluginInspection, showPostWriteWarning } from '../../plugins/post-write.ts';
import { createAppValues } from '../../app-values.ts';
import { openDesktopDatabase } from '../../desktop-database.ts';
import { createDesktopAutoPlugins } from '../../plugins/auto-plugin-runs.ts';
import type { ServicePorts } from '../ports.ts';

export function bindExtensions(ports: Parameters<typeof registerPluginIpc>[0]) {
  registerPluginIpc(ports);
  registerSkillImports(ports);
}

export function wireSkillLearning({ ipcMain, assertSender, registry, publishChange, pluginsChanged, ...ports }:
  Omit<Parameters<typeof registerSkillLearningIpc>[0], 'changed' | 'learning'> &
  Omit<Parameters<typeof bindSkillLearning>[0], 'changed'> & {
    publishChange: ServicePorts['publishChange']; pluginsChanged: () => void;
  }) {
  const changed = () => publishChange({ channel: skillsChangedChannel });
  const learning = bindSkillLearning({ ...ports, changed });
  registerSkillLearningIpc({ registry, ipcMain, assertSender, skills: ports.skills, learning,
    changed: () => { changed(); pluginsChanged(); } });
  registerSkillCreate({ registry, skills: ports.skills, changed });
  registerLearnedSkillList(registry, ports.skills);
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
export function wirePostWrite({ db, registry, packages, call }: { db: ReturnType<typeof openDesktopDatabase>['db']; packages: ReturnType<typeof createPluginPackages> } & {
  registry: DesktopRegistry; call: Parameters<typeof bindPostWrite>[0]['call'];
}) {
  const postWrite = bindPostWrite({ packages, call, audit: bindPluginAudit(db) });
  registry.observeResults(async ({ id, input, caller, output }) => {
    if (registry.describe(id)?.risk === 'secret') return output;
    const warning = await postWrite({ operation: id, input, runId: caller.turn, signal: caller.signal });
    if (!warning) return output;
    await showPostWriteWarning(caller.tool?.options?.emitSurface, warning);
    return output && typeof output === 'object' && !Array.isArray(output) ? { ...output, warning } : { result: output, warning };
  });
  return postWrite;
}

export function mountCommandContributions({ registry, contributions }: {
  registry: DesktopRegistry; contributions: readonly CommandContribution<CommandCaller>[];
}) {
  for (const contribution of contributions) contribution.bind(registry);
}

export function pluginCommands({ packages, skills, autoPlugins, scopeOf }: {
  packages: ReturnType<typeof createPluginPackages>; skills: Parameters<typeof buildLearnedSkillTool>[0]['skills'];
  autoPlugins: ReturnType<typeof createDesktopAutoPlugins>; scopeOf: Parameters<typeof buildAutoPluginTools>[0]['scopeOf'];
}) {
  return [buildPluginTool({ packages, scopeOf }), ...buildAutoPluginTools({ auto: autoPlugins, scopeOf }),
    ...buildPluginLayerTools({ packages }), buildLearnedSkillTool({ skills })];
}

/** Paid plugin actions (image and video generation) and plugin inspections become typed registry commands. */
export function mountPluginRuntime({ registry, ports, library, scopeOf, place, canWrite }: {
  registry: DesktopRegistry; ports: Omit<Parameters<typeof registerPluginInvocationCommands>[0], 'registry' | 'place' | 'canWrite'>;
  library: Parameters<typeof registerPluginActions>[0]['library']; scopeOf: Parameters<typeof registerPluginActions>[0]['scopeOf'];
  place: Parameters<typeof registerPluginInvocationCommands>[0]['place']; canWrite: (runId: string) => boolean;
}) {
  registerPluginInspection({ registry, packages: ports.packages, call: ports.call });
  registerPluginActions({ registry, packages: ports.packages, call: ports.call, router: ports.router,
    credentials: ports.credentials, library, scopeOf });
  registerPluginInvocationCommands({ ...ports, registry, place, canWrite });
}
