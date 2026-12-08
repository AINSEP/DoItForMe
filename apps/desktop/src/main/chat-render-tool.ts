import { chatTableRowLimit, omitRedundantLiteralTypes } from '@difm/contracts';
import { randomUUID } from 'node:crypto';
import { validatedA2uiMessage } from '@jini-ai/agentic/render-surface';
import { ToolInputError, type SurfaceEmitter, type ToolRegistration } from '@jini-ai/core';
import { A2UI_DISPLAY_ONLY_PROPERTY, createLabCatalog, parseAgentToRendererMessage } from '@jini-ai/protocol/a2ui';
import { z } from 'zod';
import { pieChartComponentId, pieChartSurface, renderUiToolId } from '../contracts/chat-chart.ts';
import { circularChart, validSlices } from '../contracts/view-catalog.ts';
import { dataViewComponentId, dataViewRoot } from '../contracts/chat-ui.ts';
import type { SurfaceSnapshot } from '../contracts/chat-ui-events.ts';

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
  description: `Create or update an inline A2UI data surface. Supports tables of up to ${chatTableRowLimit} rows, cards, lists, charts, Library images, forms and links. For larger task lists, use task.open to open the paginated Tasks page and link to its route. To edit, reuse surfaceId and supply the replacement root. Chart example: ${JSON.stringify({ components: [chartExample] })}. Chart blocks take style and rows directly, not a nested props object.`,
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
