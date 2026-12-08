import { bindTaskRunStop as bindStop, scopeDesktopTools as scopeTools } from '@difm/tasks/tools';
import { desktopToolsForRun } from '@difm/chat/tools';

export { bindTaskExternalReads, taskTurnPlan, visibleDesktopTools } from '@difm/tasks/tools';

export function scopeDesktopTools(ports: Omit<Parameters<typeof scopeTools>[0], 'phoneToolAllowed'>) {
  return scopeTools({ ...ports, phoneToolAllowed: (id) => desktopToolsForRun({ profile: 'phone', toolIds: [id] }).length > 0 });
}

type Stop = Parameters<typeof bindStop>[0]['cancel'];

export function bindTaskRunStop({ lifecycle, report }: Omit<Parameters<typeof bindStop>[0], 'cancel'> & { lifecycle: () => { cancel: Stop } | undefined }) {
  return bindStop({ cancel: (input) => lifecycle()?.cancel(input), report });
}
