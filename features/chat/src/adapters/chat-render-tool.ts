import { chatTableRowLimit, omitRedundantLiteralTypes } from '@difm/contracts';
import { randomUUID } from 'node:crypto';
import { validatedA2uiMessage } from '@jini-ai/agentic/render-surface';
import { ToolInputError, type SurfaceEmitter, type ToolRegistration } from '@jini-ai/core';
import { A2UI_DISPLAY_ONLY_PROPERTY, createLabCatalog, parseAgentToRendererMessage } from '@jini-ai/protocol/a2ui';
import { z } from 'zod';
import { pieChartComponentId, pieChartSurface, renderUiToolId } from '@difm/contracts';
import { circularChart, validSlices } from '@difm/contracts';
import { dataViewComponentId, dataViewRoot } from '@difm/contracts';
import type { SurfaceSnapshot } from '@difm/contracts';

const pie = z.strictObject({
  id: z.literal('root'), component: z.literal(pieChartComponentId), title: z.string().min(1).max(120).optional(),
  data: z.array(z.strictObject({ name: z.string().min(1).max(80), value: z.number().min(0) })).min(1).max(24),
});
const renderInput = z.strictObject({
  surfaceId: z.uuid().optional(),
  components: z.array(z.union([dataViewRoot, pie])).length(1),
});
const chartExample = dataViewRoot.parse({ id: 'root', component: dataViewComponentId,
  blocks: [{ type: 'chart', style: 'bar', rows: [{ name: 'Monday', value: 4 }] }] });
const descriptor = {
  id: renderUiToolId,
  description: `Create or update an inline A2UI data surface in chat showing tables (up to ${chatTableRowLimit} rows), cards, lists, charts, approved Library images, forms, or links.\nUse when: Presenting structured tables, visual charts, cards, lists, or approved Library images inline in chat, or updating an existing inline surface by reusing its surfaceId. When the user asks to change a chart or surface already shown in this chat, always pass its surfaceId so that card updates; without it a second card appears. Chart example: ${JSON.stringify({ components: [chartExample] })}. Chart blocks take style and rows directly, not a nested props object.\nDon't use when: Displaying large task lists over ${chatTableRowLimit} rows — use task.open to open the paginated Tasks page and link to its route instead; saving a persistent playground visualization card — use visualization.saveCard instead; creating a multi-slide presentation — use deck.create instead; building a calculator or anything that must recalculate when a value changes (form blocks never calculate) — use view.place with a Spreadsheet component instead.\nArguments: components (required 1-element array containing either a dataViewRoot with id "root" and blocks, or a pieChartComponentId root with title? and 1-24 data slices), surfaceId (optional UUID of an existing surface from this chat to replace in place).\nReturns: Object { rendered: true, surfaceId, updated } when emitted, or { rendered: false, message } if this run has no A2UI surface channel.\nSide effects: Emits A2UI display-only surface messages to the active chat UI. Does not mutate persisted workspace records.\nFails when: Throws ToolInputError if input fails schema validation, surfaceId is not an existing surface in this chat, pie/donut slices lack a finite positive total or include comparison values, or an image block uses an unapproved Library reference; Error if emitted A2UI message validation fails; denied by policy if principal.id is not "desktop-operator".\nKeywords: render chart, inline table card, show visual surface. Examples: "Show this monthly breakdown as a bar chart in chat"; "Render a clean summary table of these results".`,
  readOnly: true,
  inputSchema: z.toJSONSchema(renderInput, { target: 'draft-7', override: omitRedundantLiteralTypes }),
} satisfies ToolRegistration['descriptor'];

const catalogId = createLabCatalog({}).catalogId;
type RenderInput = z.output<typeof renderInput>;
type RootComponent = RenderInput['components'][number];

export async function emitChatSurface({ emit, root, surfaceId, create }: {
  emit: SurfaceEmitter; root: RootComponent; surfaceId: string; create: boolean;
}) {
  const initial = { version: 'v1.0', createSurface: { surfaceId, catalogId, surfaceProperties: { [A2UI_DISPLAY_ONLY_PROPERTY]: true } } };
  const update = { version: 'v1.0', updateComponents: { surfaceId, components: [root] } };
  for (const raw of create ? [initial, update] : [update]) {
    const message = validatedA2uiMessage({ message: raw, label: renderUiToolId, parseAgentMessage: parseAgentToRendererMessage });
    await emit({ channel: 'a2ui', payload: { message } });
  }
}

type SurfacePorts = {
  surfaces: (input: { runId: string }) => readonly SurfaceSnapshot[] | undefined;
  allowedImage: (input: { runId: string; reference: string }) => boolean;
};

export function buildChatRenderTool({ surfaces, allowedImage }: SurfacePorts, { newId = randomUUID } = {}): ToolRegistration {
  return {
    descriptor,
    policy: { authorize: ({ principal }) => principal.id === 'desktop-operator' ? 'allow' : 'deny' },
    handler: async ({ input, run }, { emitSurface } = {}) => {
      const parsed = parseSurfaceInput({ input });
      const existingId = parsed.surfaceId;
      const authorized = surfaces({ runId: run.id });
      const existing = authorized?.find(({ surfaceId }) => surfaceId === existingId);
      if (!authorized || (existingId && !existing)) throw new ToolInputError({ message: 'Use an existing surface ID from this chat.' });
      const root = parsed.components[0]!;
      validateRoot({ root, runId: run.id, allowedImage });
      if (!emitSurface) return { rendered: false, message: 'This run has no A2UI surface channel.' };
      const surfaceId = existingId ?? newId();
      await emitChatSurface({ emit: emitSurface, root, surfaceId, create: !existingId });
      return { rendered: true, surfaceId, updated: Boolean(existingId) };
    },
  };
}

function parseSurfaceInput({ input }: { input: unknown }) {
  const parsed = renderInput.safeParse(input);
  if (parsed.success) return parsed.data;
  const issue = surfaceInputIssue(input, parsed.error.issues[0]);
  const path = issue?.path ?? [];
  throw new ToolInputError({ message: `Invalid surface at ${path.join('.') || 'input'}. ${issue?.message}` });
}

function firstUnknownKey(issue: z.core.$ZodIssue) {
  if (issue.code === 'unrecognized_keys' && 'keys' in issue && Array.isArray(issue.keys)) return issue.keys[0];
}

function dataViewIssue(input: unknown) {
  const root = (input as { components?: unknown[] }).components?.[0];
  if ((root as { component?: unknown } | null)?.component !== dataViewComponentId) return undefined;
  const issues = dataViewRoot.safeParse(root).error?.issues ?? [];
  return issues.find((row) => firstUnknownKey(row) === 'props') ?? issues[0];
}

function surfaceInputIssue(input: unknown, fallback: z.core.$ZodIssue | undefined) {
  if (fallback?.code !== 'invalid_union' || fallback.path.join('.') !== 'components.0') return fallback;
  const issue = dataViewIssue(input);
  if (!issue) return fallback;
  const key = firstUnknownKey(issue);
  return { ...issue, path: [...fallback.path, ...issue.path, ...(key ? [key] : [])] };
}

function validateRoot({ root, runId, allowedImage }: Pick<SurfacePorts, 'allowedImage'> & {
  root: RootComponent; runId: string;
}) {
  if (root.component === pieChartComponentId) {
    if (!pieChartSurface.safeParse({ components: [root] }).success) {
      throw new ToolInputError({ message: 'Pie slices must have a finite positive total.' });
    }
    return;
  }
  for (const block of root.blocks) {
    if (block.type === 'image' && !allowedImage({ runId, reference: block.reference })) {
      throw new ToolInputError({ message: 'The image must be an approved Library reference.' });
    }
    if (block.type === 'chart' && circularChart(block.style) &&
      (!validSlices(block.rows) || block.rows.some(({ comparison }) => comparison !== undefined))) {
      throw new ToolInputError({ message: 'Pie and donut slices must have a finite positive total and omit comparison values.' });
    }
  }
}

export const chartRenderTool = buildChatRenderTool({ surfaces: () => [], allowedImage: () => false });
export const chartToolCatalog = {
  describe: ({ id }: { id: string }) => id === renderUiToolId ? { ...descriptor, source: 'desktop', sideEffects: 'none' as const } : null,
  search: ({ query }: { query: string }) => /pie|chart|draw|render|visual|card|table|form|map|image|list/i.test(query)
    ? [{ id: renderUiToolId, description: descriptor.description, source: 'desktop', score: 1, readOnly: true }] : [],
};
