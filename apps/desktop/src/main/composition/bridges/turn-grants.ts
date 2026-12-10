import type { BrowserTurnGrant, PluginDiscoveryGrant, PluginTurnGrant, TaskInvocationScope } from '@difm/contracts';

export function browserTurnGrant(scope: BrowserTurnGrant | null): BrowserTurnGrant | null {
  if (!scope) return null;
  const { browserControl, browserAccess, libraryChatId, approveInChat } = scope;
  return { browserControl, browserAccess, libraryChatId, approveInChat };
}

export function pluginTurnGrant(scope: (Omit<PluginTurnGrant, 'task'> & Pick<TaskInvocationScope, 'task'>) | null): PluginTurnGrant | null {
  if (!scope) return null;
  const { libraryChatId, toolProfile, approveInChat, scheduled, channelMessage, phone, task, approvedFileIds, activeFileIds, reportProgress } = scope;
  return { libraryChatId, toolProfile, approveInChat, scheduled, channelMessage, phone: phone && { check: () => phone.check() },
    task: task ? true : undefined, approvedFileIds, activeFileIds, reportProgress };
}

export function pluginDiscoveryGrant(scope: PluginDiscoveryGrant | null): PluginDiscoveryGrant | null {
  if (!scope) return null;
  const { toolProfile, agentPlugins } = scope;
  return { toolProfile, agentPlugins: agentPlugins && { turnId: agentPlugins.turnId } };
}
