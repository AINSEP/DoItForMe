export type ReviewModelChoice = { model: string | null; reasoning: string | null; why: string };
export type ModelRow = { id: string; reasoning?: readonly { id: string }[]; cost?: { input: number; output: number } | undefined };

type Pick = { agentId: string; models: readonly ModelRow[]; selectedModel?: string | null };

function costsLess(cost: ModelRow['cost'], current: ModelRow['cost']) {
  if (!cost || !current || cost.input < 0 || cost.output < 0) return false;
  return cost.input <= current.input && cost.output <= current.output
    && (cost.input < current.input || cost.output < current.output);
}

function cheaperModel({ models, selectedModel }: Pick): Omit<ReviewModelChoice, 'reasoning'> {
  const baseline = selectedModel ?? models[0]?.id ?? null;
  let choice = models.find(({ id }) => id === baseline);
  // Without a known token mix, neither input nor output may get more expensive.
  for (const row of models) {
    if (costsLess(row.cost, choice?.cost)) choice = row;
  }
  if (choice && choice.id !== baseline) return { model: choice.id, why: 'lower published token prices' };
  return { model: baseline, why: 'no cheaper model known, using the selected one' };
}

// Cheaper model of the same engine. Codex has no cheaper model at the same price tier, so the lever is reasoning effort.

// Stay on the same engine. When prices cannot distinguish models, the lever is reasoning effort.
export function pickReviewModel({ overrideModel, overrideReasoning, reasoningOptions = [], ...rest }: Pick & {
  reasoningOptions?: readonly string[]; overrideModel?: string | null; overrideReasoning?: string | null;
}): ReviewModelChoice {
  const override = overrideModel && rest.models.some(({ id }) => id === overrideModel);
  const choice = override ? { model: overrideModel, why: 'chosen in Learning settings' } : cheaperModel(rest);
  const levels = rest.models.find(({ id }) => id === choice.model)?.reasoning;
  // An explicit empty list suppresses engine-wide effort choices for this model.
  const low = levels ? levels.some(({ id }) => id === 'low') : reasoningOptions.includes('low');
  return { ...choice, reasoning: overrideReasoning ?? (low ? 'low' : null) };
}
