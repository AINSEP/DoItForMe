import { type DesktopRegistry } from '../../commands/service.ts';
import { jsonOutput, command } from '../../commands/actions.ts';
import { createDesktopSchedules } from '../../scheduler-wiring.ts';
import { registerWorkBrowserAccess, scheduleBackgroundCommand, type SchedulePower } from '@difm/tasks/tools';

export function startSchedules(options: Parameters<typeof createDesktopSchedules>[0], { registry, t, schedulePower }: {
  registry: DesktopRegistry; t: ((message: string) => string) | undefined; schedulePower?: SchedulePower;
}) {
  const schedules = createDesktopSchedules(options);
  registerWorkBrowserAccess(registry, options.tasks, schedules);
  registry.register(command({ output: jsonOutput, ...scheduleBackgroundCommand({
    read: () => schedules.readBackground?.(), save: schedules.saveBackground, t,
  }) }));
  const disconnect = schedulePower?.(schedules);
  return { ...schedules, close: () => { disconnect?.(); return schedules.close(); } };
}

export { bindScheduleTools as scheduleCommands } from '@difm/tasks/tools';
