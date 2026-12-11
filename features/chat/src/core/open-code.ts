import type { AgentSelection, DesktopAgentSummary } from '@difm/contracts';

// An omitted model would let the CLI choose a public free model on the first turn.
export function providerSelection(selection: AgentSelection, agents: DesktopAgentSummary[]) {
  if (selection.agentId !== 'opencode') return selection;
  const models = agents.find(({ id }) => id === selection.agentId)?.models ?? [];
  const model = !selection.model || selection.model === 'default' ? models[0]?.id : selection.model;
  return models.some(({ id }) => id === model) ? { ...selection, model } : undefined;
}
