export type ReviewModelChoice = { model: string | null; reasoning: string | null; why: string };
type ModelRow = { id: string };

// Cheaper model of the same engine. Codex has no cheaper model at the same price tier, so the lever is reasoning effort.
export function pickReviewModel({ agentId, models, reasoningOptions = [], overrideModel, overrideReasoning, selectedModel }: {
  agentId: string; models: readonly ModelRow[]; reasoningOptions?: readonly string[];
  overrideModel?: string | null; overrideReasoning?: string | null; selectedModel?: string | null;
}): ReviewModelChoice {
  const has = (id: string) => models.some((item) => item.id === id);
  const reasoning = overrideReasoning ?? (reasoningOptions.includes('low') && agentId === 'codex' ? 'low' : null);
  if (overrideModel && has(overrideModel)) return { model: overrideModel, reasoning, why: 'chosen in Learning settings' };
  if (agentId === 'claude' && has('haiku')) return { model: 'haiku', reasoning, why: 'smallest Claude model' };
  if (agentId === 'codex') {
    const sol = ['gpt-6.2-sol', 'gpt-6.1-sol'].find(has);
    if (sol) return { model: sol, reasoning, why: 'no cheaper Codex model, low reasoning effort instead' };
  }
  const low = models.find(({ id }) => /-low$/u.test(id));
  if (low) return { model: low.id, reasoning, why: 'lowest-effort variant' };
  return { model: selectedModel ?? null, reasoning, why: 'no cheaper model known, using the selected one' };
}
