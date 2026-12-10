export type ReviewModelChoice = { model: string | null; reasoning: string | null; why: string };
type ModelRow = { id: string };

type Pick = { agentId: string; models: readonly ModelRow[]; selectedModel?: string | null };

function cheaperModel({ agentId, models, selectedModel }: Pick): Omit<ReviewModelChoice, 'reasoning'> {
  const has = (id: string) => models.some((item) => item.id === id);
  if (agentId === 'claude' && has('haiku')) return { model: 'haiku', why: 'smallest Claude model' };
  const sol = agentId === 'codex' ? ['gpt-6.2-sol', 'gpt-6.1-sol'].find(has) : undefined;
  if (sol) return { model: sol, why: 'no cheaper Codex model, low reasoning effort instead' };
  const low = models.find(({ id }) => /-low$/u.test(id));
  if (low) return { model: low.id, why: 'lowest-effort variant' };
  return { model: selectedModel ?? null, why: 'no cheaper model known, using the selected one' };
}

// Cheaper model of the same engine. Codex has no cheaper model at the same price tier, so the lever is reasoning effort.
export function pickReviewModel({ overrideModel, overrideReasoning, reasoningOptions = [], ...rest }: Pick & {
  reasoningOptions?: readonly string[]; overrideModel?: string | null; overrideReasoning?: string | null;
}): ReviewModelChoice {
  const reasoning = overrideReasoning ?? (rest.agentId === 'codex' && reasoningOptions.includes('low') ? 'low' : null);
  if (overrideModel && rest.models.some(({ id }) => id === overrideModel)) return { model: overrideModel, reasoning, why: 'chosen in Learning settings' };
  return { ...cheaperModel(rest), reasoning };
}
