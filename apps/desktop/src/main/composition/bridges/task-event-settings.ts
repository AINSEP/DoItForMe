import { randomUUID } from 'node:crypto';
import { eventLinkId, eventLinkRequest } from '@difm/tasks';
import { bindEventLinkSettings, type TaskService } from '@difm/tasks/adapters';
import { registerEventLinkCommands } from '@difm/tasks/tools';
import { eventLinkChannel, eventLinkRevealChannel } from '../../../contracts/event-links.ts';
import { userCall, type DesktopRegistry } from '../../commands/service.ts';
import { createCheckedIpc } from '../transport/handle-ipc.ts';
import type { bindTaskEventLinks } from './task-event-links.ts';
import type { bindEventLinkVault } from './vault-event-links.ts';

export function mountEventLinkSettings({ ipc, registry, tasks, runtime, vault, changed, nativeReveal }: {
  ipc: Parameters<typeof createCheckedIpc>[0]; registry: DesktopRegistry; tasks: TaskService;
  runtime: ReturnType<typeof bindTaskEventLinks>; vault: ReturnType<typeof bindEventLinkVault>; changed: () => void; nativeReveal: boolean;
}) {
  const settings = bindEventLinkSettings({ ...runtime, vault, newId: randomUUID,
    targets: () => tasks.types.list().filter(({ enabled }) => enabled).map(({ id, name, fields }) =>
      ({ id, name, priority: fields.some(({ key }) => key === 'priority') })),
    unavailable: () => runtime.listener.problem() !== null,
    changed: () => { runtime.listener.sync(); changed(); },
  });
  registerEventLinkCommands({ registry, settings });
  const checked = createCheckedIpc(ipc);
  checked.handlePort(eventLinkChannel, eventLinkRequest, (request) => {
    const caller = userCall();
    switch (request.action) {
      case 'overview': return registry.invoke('eventLink.overview', {}, caller);
      case 'create': return registry.invoke('eventLink.create', request.input, caller);
      case 'change': return registry.invoke('eventLink.change', request.input, caller);
      case 'event': return registry.invoke('eventLink.event', request.input, caller);
    }
  });
  if (nativeReveal) checked.handlePort(eventLinkRevealChannel, eventLinkId, ({ id }) => settings.reveal(id));
}
