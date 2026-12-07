import { APP_DATA_CHANNELS } from '../../../contracts/app-data.ts';
import { type DesktopRegistry } from '../../commands/service.ts';
import { skillsChangedChannel } from '../../../contracts/skills.ts';
import { registerLearnedSkillList } from '../../plugins/learned-skill-tool.ts';
import { registerSkillCreate } from '../../plugins/skill-create-command.ts';
import { bindSkillLearning } from '../../plugins/skill-learning.ts';
import { registerSkillLearningIpc } from '../../plugins/skill-learning-ipc.ts';
import { createPluginPackages } from '../../plugins/packages.ts';
import { registerSkillImports } from '../../skills/commands.ts';
import { registerPluginIpc } from '../../plugins/ipc.ts';
import { bindPluginAudit, bindPostWrite, showPostWriteWarning } from '../../plugins/post-write.ts';
import { createAppValues } from '../../app-values.ts';
import { openDesktopDatabase } from '../../desktop-database.ts';
import { createDesktopAutoPlugins } from '../../plugins/auto-plugin-runs.ts';
import type { ServicePorts } from '../ports.ts';

export function wirePluginCommands(ports: Parameters<typeof registerPluginIpc>[0]) {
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
  return createDesktopAutoPlugins({ db, packages, readMode: () => values.read({ key: 'agentPlugins' }),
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
