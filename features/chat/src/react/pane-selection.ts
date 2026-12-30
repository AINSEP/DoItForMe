import { resolveChatPaneSelection } from '@jini-ai/chat/react/chat-pane';
import { defaultAgentSelection, isPickerEngine, type AgentSelection, type DesktopAgentSummary } from '@difm/contracts';
import { providerSelection, unchosenSelection } from '../core/open-code.js';

export function chatPaneAgent({ modelCatalog, ...agent }: DesktopAgentSummary) {
  if (!modelCatalog) return agent;
  // The pane's older source enum needs a cache label for previously observed CLI models.
  const source = modelCatalog.source === 'history' ? 'cli-cache' : modelCatalog.source;
  return { ...agent, modelCatalog: { ...modelCatalog, source } };
}

export function localSelection(selection: AgentSelection | undefined, agents: ReturnType<typeof chatPaneAgent>[]) {
  const requested = selection && isPickerEngine({ id: selection.agentId })
    ? providerSelection(selection, agents) ?? unchosenSelection(selection, agents) : undefined;
  // ChatPane reports automatic corrections through the same callback as user picks.
  // Resolve against each inventory snapshot here so temporary fallbacks stay display-only.
  const shown = resolveChatPaneSelection({ agents, requested: requested ?? defaultAgentSelection });
  // The pane never picks an OpenCode model itself, so a fallback to OpenCode gets its default here.
  return providerSelection(shown, agents) ?? shown;
}
