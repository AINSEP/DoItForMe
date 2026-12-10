import { CommandRefusal } from '@difm/commands';
import type { RecipeCatalogEntry, RecipePreview, RecipeValues, ScheduleProposal } from '@difm/contracts';
import type { TaskPlugins } from '../../../core/ports.ts';
import type { bindScheduleProposals } from '../proposals.ts';
import { listRecipes, resolveRecipe, type RecipeEntry } from './resolve.ts';

type Proposals = ReturnType<typeof bindScheduleProposals>;
const stale = () => new CommandRefusal('INPUT', 'This recipe changed since the preview. Preview it again.');

export function bindScheduleRecipes({ packages, proposals, now, defaultEngine, hasTool }: {
  packages: TaskPlugins; proposals: Proposals; now: () => number; defaultEngine: () => string | undefined;
  hasTool?: (plugin: string, tool: string) => boolean;
}) {
  const pending = new Map<string, { values: RecipeValues; revision: string }>();
  const entries = () => listRecipes({ plugins: packages.list(), hasTool });
  const revision = (entry: RecipeEntry) => JSON.stringify(entry.pluginIds.map((id) => [id, packages.enabled({ id }),
    packages.get({ id }).digest, packages.enablementRevision?.({ id })]));
  const resolve = (entry: RecipeEntry, values: RecipeValues, timeZone: string, engine = defaultEngine()) =>
    resolveRecipe({ ...entry, values, context: { timeZone, now: now(), defaultEngine: engine } });
  const read = ({ previewId }: { previewId: string }) => {
    const proposal = proposals.list().find(({ id }) => id === previewId);
    if (!proposal?.input.recipe) throw new CommandRefusal('INPUT', 'This recipe preview expired or was already reviewed.');
    return proposal;
  };
  function validate(proposal: ScheduleProposal) {
    const { input: { recipe, timezone, job } } = proposal;
    if (!recipe || job.handler !== 'run-prompt') return;
    const saved = pending.get(proposal.id);
    const entry = entries().find((entry) => entry.recipe.id === recipe.id && entry.source === recipe.source);
    if (!saved || !entry?.enabled || revision(entry) !== saved.revision) throw stale();
    if (resolve(entry, saved.values, timezone, job.input.engine).digest !== recipe.digest) throw stale();
  }
  return {
    list: ({ category, includeDisabled = false }: { category?: string; includeDisabled?: boolean } = {}): RecipeCatalogEntry[] =>
      entries().filter(({ recipe, enabled }) => (!category || recipe.category === category) && (enabled || includeDisabled))
        .map(({ recipe, source, sourceLabel, enabled, disabled, i18n }) => ({ recipe, source, sourceLabel, enabled, disabled, i18n })),
    preview: ({ recipeId, values, timeZone }: { recipeId: string; values: RecipeValues; timeZone: string }): RecipePreview => {
      const entry = entries().find(({ recipe }) => recipe.id === recipeId);
      if (!entry) throw new CommandRefusal('INPUT', 'This recipe is unavailable.');
      if (entry.disabled) throw new CommandRefusal('INPUT', entry.disabled.reason === 'plugin'
        ? `Turn on ${entry.disabled.plugin} to use this recipe.` : `Connect ${entry.disabled.plugin} and grant its required read tools to use this recipe.`);
      const result = resolve(entry, values, timeZone);
      const live = new Set(proposals.list().map(({ id }) => id));
      for (const id of pending.keys()) if (!live.has(id)) pending.delete(id);
      const { id } = proposals.propose({ input: result.input, recipeTitle: entry.recipe.title });
      pending.set(id, { values: result.values, revision: revision(entry) });
      return { previewId: id, recipe: result.input.recipe!, input: result.input, values: result.values, summary: result.summary, warnings: result.warnings };
    },
    read, validate,
    confirm: ({ previewId }: { previewId: string }) => {
      validate(read({ previewId }));
      const result = proposals.confirm({ id: previewId });
      pending.delete(previewId);
      return result;
    },
  };
}
