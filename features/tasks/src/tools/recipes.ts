import { defaultBrowserAccess, type DesktopScheduleInput, recipeConfirmInput, recipeListInput, recipePreviewInput } from '@difm/contracts';
import type { DesktopSchedules } from '../adapters/schedule/service.ts';
import { command, jsonOutput, type TaskCommandSink } from './shared.ts';

function timingLabel({ timing, timezone }: DesktopScheduleInput) {
  if (timing.kind === 'once') return `${new Intl.DateTimeFormat('en', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: timezone,
  }).format(timing.at)} · ${timezone}`;
  if (!('time' in timing)) return timezone;
  const cadence = timing.kind === 'weekly'
    ? new Intl.DateTimeFormat('en', { weekday: 'long', timeZone: 'UTC' }).format(Date.UTC(2026, 0, 4 + timing.weekday))
    : timing.kind === 'weekdays' ? 'Weekdays' : 'Daily';
  return `${cadence} at ${timing.time} · ${timezone}`;
}

// Read the port per call: registration must not require a recipes service (older Schedules ports and registry-only tests have none).
export function registerRecipeCatalog(registry: TaskCommandSink, schedules: Pick<DesktopSchedules, 'recipes'>) {
  const recipes = () => schedules.recipes;
  registry.register(command({ id: 'schedule.recipes', output: jsonOutput, input: recipeListInput, risk: 'read',
    description: 'List ready-made schedule recipes, their source, slots and defaults. Pass includeDisabled to see why an unavailable recipe cannot be used.',
    apply: (request) => recipes().list(request) }));
  registry.register(command({ id: 'schedule.previewRecipe', output: jsonOutput, input: recipePreviewInput, risk: 'local-reversible',
    description: 'Resolve a recipe and its slot values to an exact, uncommitted schedule proposal. Use schedule.createFromRecipe for approval. A person can also confirm or use schedule.dismiss in Proposals.',
    apply: (request, { timeZone }) => recipes().preview({ ...request, timeZone: timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone }) }));
  registry.register(command({ id: 'schedule.createFromRecipe', output: jsonOutput, input: recipeConfirmInput, risk: 'external',
    description: 'Ask the owner to approve the exact preview from schedule.previewRecipe. If the recipe or required access changed, preview again. Do not ask for separate confirmation.',
    approvalCopy: { title: 'Save a schedule', summary: 'Save this schedule with the timing, job and delivery shown below.', actionVerb: 'Save schedule' },
    revision: (request) => {
      const proposal = recipes().read(request);
      recipes().validate(proposal);
      return JSON.stringify(proposal.input);
    },
    approval: (request) => {
      const { input, recipeTitle } = recipes().read(request);
      const access = input.job.handler === 'run-prompt' ? input.job.input.browserAccess ?? defaultBrowserAccess : undefined;
      return { title: 'Save a schedule', confirmLabel: 'Save schedule', detail: JSON.stringify(input, null, 2), browserAccess: access,
        rows: [{ label: 'Schedule', value: input.name }, { label: 'Timing', value: timingLabel(input) },
          { label: 'Source recipe', value: `${recipeTitle ?? input.recipe?.id} · ${input.recipe?.source}` },
          { label: 'Browser access', value: access === 'none' ? 'None' : 'Read-only' }] };
    },
    approvalDetails: (request) => ({ input: recipes().read(request).input }),
    apply: (request) => recipes().confirm(request) }));
}
