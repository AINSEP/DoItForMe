import type { ExtensionContribution, VaultDiagnostics } from '@difm/contracts';
import { type TrashService } from '../../trash/service.ts';
import { skillsChangedChannel } from '../../../contracts/skills.ts';
import { createSkillLearningStore } from '../../plugins/skill-learning-store.ts';
import { TASK_CHANNELS } from '../../../contracts/tasks.ts';
import { desktopTaskPluginId, desktopTaskState, todoDefinition } from '../../action-items/todo.ts';
import { createTaskService } from '../../tasks/service.ts';
import { createPluginLayers } from '../../plugins/layers.ts';
import { bindPluginTaskData } from '../../plugins/task-contributions.ts';
import { createPluginRegistry } from '../../plugins/registry.ts';
import { createPluginPackages } from '../../plugins/packages.ts';
import { PLUGIN_CHANNELS } from '../../../contracts/plugins.ts';
import { openDesktopDatabase } from '../../desktop-database.ts';
import type { ServicePorts } from '../ports.ts';

export function startTaskPlugins({ db, userData, bundledDir, publishChange, trash, evalBrowser, diagnostics }: Pick<ServicePorts, 'userData' | 'bundledDir' | 'publishChange' | 'evalBrowser'> & { db: ReturnType<typeof openDesktopDatabase>['db']; trash: TrashService; diagnostics?: { record: VaultDiagnostics } }) {
  const registry = createPluginRegistry({ db });
  const tasks = createTaskService({ db, pluginState: (input) => input.id === desktopTaskPluginId ? desktopTaskState : registry.get(input), changed: () => publishChange({ channel: TASK_CHANNELS.changed }) });
  tasks.types.register({ pluginId: desktopTaskPluginId, definitions: [todoDefinition] });
  const skills = createSkillLearningStore({ db, userData, changed: () => publishChange({ channel: skillsChangedChannel }) });
  const taskData: ExtensionContribution<ReturnType<typeof bindPluginTaskData>> = {
    id: 'tasks', entry: bindPluginTaskData({ db, tasks, registry, trash }),
  };
  const packages = createPluginPackages({ db, userData, registry, trash, changed: () => publishChange({ channel: PLUGIN_CHANNELS.changed }), layers: createPluginLayers({ db, trash, changed: () => publishChange({ channel: PLUGIN_CHANNELS.changed }) }),
    bundledDir, skills, report: diagnostics?.record,
    disabledPlugins: evalBrowser ? ['browser-tab', ...(!evalBrowser.ainsep ? ['ainsep'] : [])] : undefined,
    taskData: taskData.entry,
  });
  return { tasks, packages, skills };
}
