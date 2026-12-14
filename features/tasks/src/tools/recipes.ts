import { recipeConfirmInput, recipeListInput, recipePreviewInput } from '@difm/contracts';
import type { DesktopSchedules } from '../adapters/schedule/service.ts';
import { command, jsonOutput, type TaskCommandSink } from './shared.ts';

// Read the port per call: registration must not require a recipes service (older Schedules ports and registry-only tests have none).
export function registerRecipeCatalog(registry: TaskCommandSink, schedules: Pick<DesktopSchedules, 'recipes'>) {
  const recipes = () => schedules.recipes;
  registry.register(command({ id: 'schedule.recipes', output: jsonOutput, input: recipeListInput, risk: 'read',
    description: 'List ready-made schedule recipes, their source, slots and defaults. Pass includeDisabled to see why an unavailable recipe cannot be used.',
    apply: (request) => recipes().list(request) }));
  registry.register(command({ id: 'schedule.previewRecipe', output: jsonOutput, input: recipePreviewInput, risk: 'local-reversible',
    description: 'Resolve a recipe and its slot values to an exact, uncommitted schedule proposal. Use schedule.createFromRecipe to save it. A person can also confirm or use schedule.dismiss in Proposals.',
    apply: (request, { timeZone }) => recipes().preview({ ...request, timeZone: timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone }) }));
  registry.register(command({ id: 'schedule.createFromRecipe', output: jsonOutput, input: recipeConfirmInput, risk: 'local-reversible',
    description: 'Save the exact preview from schedule.previewRecipe. If the recipe or required access changed, preview again.',
    apply: (request) => recipes().confirm(request) }));
}
