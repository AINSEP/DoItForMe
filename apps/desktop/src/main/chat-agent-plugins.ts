import { randomUUID } from 'node:crypto';
import type { ChatAgUiApprovals } from './chat-ag-ui-approvals.ts';
import type { ChatAgUiTurn } from './chat-ag-ui-turn.ts';
import { describeLoaded, type AutoPluginLoaded } from './plugins/auto-plugin-report.ts';
import type { AutoPluginTurn } from './plugins/auto-plugin-runs.ts';

/** A compact tool row in the live reply naming the auto-loaded plugins, their scores and matched words. */
function projectLoaded(turn: ChatAgUiTurn, loaded: AutoPluginLoaded) {
  const id = 'agent-plugins-' + randomUUID();
  turn.project({ kind: 'tool_use', id, name: 'agent_plugin.auto', input: {
    plugins: loaded.plugins.map(({ id: pluginId, score, matched }) => ({ id: pluginId, score, matched })), delivery: loaded.variant, bytes: loaded.bytes,
  } });
  turn.project({ kind: 'tool_result', toolUseId: id, content: describeLoaded(loaded), isError: false });
}

/** Per-turn Agent Plugin ports for an app chat: Ask mode uses the existing in-chat confirmation card. */
export function chatAgentPluginTurn({ turn, approvals, signal }: { turn: ChatAgUiTurn; approvals?: ChatAgUiApprovals; signal: AbortSignal }): AutoPluginTurn {
  return {
    turnId: randomUUID(), signal,
    ...(approvals ? { ask: ({ matches, signal: asked }) => approvals.request({ turn, signal: AbortSignal.any([asked, signal]),
      title: 'Use Agent Plugin guidance?',
      message: 'Load guidance from the matching Agent Plugins for this reply? Decline to answer without it.',
      detail: matches.map(({ name, why }) => `${name}: ${why}`).join('\n') }) } : {}),
    report: (loaded) => { projectLoaded(turn, loaded); },
    notice: (text) => { if (text) turn.project({ kind: 'text', text: text + '\n\n' }); },
  };
}
