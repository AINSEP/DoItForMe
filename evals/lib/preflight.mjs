import { catalogEngineFailure } from './failure.mjs';

export const engineId = (engine) => engine === 'agy' ? 'antigravity' : engine;

export async function waitForEngine(page, engine, timeout = 90_000) {
  try {
    await page.waitForFunction(async (id) => (await window.difm.chat.listAgents())
      .some((agent) => agent.id === id && agent.available === true), engineId(engine), { timeout, polling: 1000 });
  } catch (error) {
    throw catalogEngineFailure(engine, timeout, error);
  }
}

export function inventoryModel(agent, model) {
  if (!Array.isArray(agent?.models) || typeof model !== 'string' || !model.trim()) return;
  const matches = agent.models.filter((entry) => entry?.id === model);
  if (matches.length !== 1) return;
  if (agent.requireExplicitModelChoice && !/^[^/\s]+\/[^\s]+$/u.test(model)) return;
  return matches[0];
}

export function requestedSelection(agent, selection, requested) {
  const selected = selection?.agentId === agent.id ? selection.model : undefined;
  const fallback = agent.defaultModelResolution?.status === 'resolved' ? agent.defaultModelResolution.id : undefined;
  const id = requested ?? (selected === 'default' ? fallback : selected ?? fallback);
  const configured = inventoryModel(agent, id);
  return { family: agent.id, requested: id, resolvedId: configured?.resolvedId, configured: Boolean(configured) && id !== 'default' };
}
