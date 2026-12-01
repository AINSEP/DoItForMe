import { randomUUID } from 'node:crypto';
import { validatedA2uiMessage } from '@jini-ai/agentic/render-surface';
import { ToolInputError, type ToolRegistration } from '@jini-ai/core';
import { A2UI_DISPLAY_ONLY_PROPERTY, createLabCatalog, parseAgentToRendererMessage } from '@jini-ai/protocol/a2ui';
import { z } from 'zod';
import { pieChartComponentId, pieChartSurface, renderUiToolId } from '../contracts/chat-chart.ts';
import { dataViewRoot } from '../contracts/chat-ui.ts';
import type { SurfaceSnapshot } from '../contracts/chat-ui-events.ts';
import { convertTemperature } from './adapters/weather.ts';

const pie = z.strictObject({
  id: z.literal('root'), component: z.literal(pieChartComponentId), title: z.string().min(1).max(120).optional(),
  data: z.array(z.strictObject({ name: z.string().min(1).max(80), value: z.number().min(0) })).min(1).max(24),
});
const renderInput = z.strictObject({
  surfaceId: z.uuid().optional().describe('Supply the existing surface ID when editing. Every update replaces its root component.'),
  components: z.array(z.union([dataViewRoot, pie])).length(1).optional(),
  units: z.enum(['F', 'C']).optional().describe('For a weather unit-only edit, supply units and surfaceId and omit components.'),
});
const descriptor = {
  id: renderUiToolId,
  description: 'Create or update an inline A2UI data surface. Supports weather tiles with a temperature chart, cards, lists, tables, line/bar/pie charts, Library images, forms and map links. For edits reuse surfaceId. For a weather unit change send only surfaceId and units.',
  readOnly: true,
  inputSchema: z.toJSONSchema(renderInput, { target: 'draft-7' }),
} satisfies ToolRegistration['descriptor'];

const catalogId = createLabCatalog({}).catalogId;
type RenderInput = z.output<typeof renderInput>;
type RootComponent = NonNullable<RenderInput['components']>[number];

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
      const root = renderRoot({ input: parsed, existing });
      validateRoot({ root, runId: run.id, allowedImage });
      if (!emitSurface) return { rendered: false, message: 'This run has no A2UI surface channel.' };
      const surfaceId = existingId ?? newId();
      const create = { version: 'v1.0', createSurface: { surfaceId, catalogId, surfaceProperties: { [A2UI_DISPLAY_ONLY_PROPERTY]: true } } };
      const update = { version: 'v1.0', updateComponents: { surfaceId, components: [root] } };
      for (const raw of existingId ? [update] : [create, update]) {
        const message = validatedA2uiMessage({ message: raw, label: renderUiToolId, parseAgentMessage: parseAgentToRendererMessage });
        await emitSurface({ channel: 'a2ui', payload: { message } });
      }
      return { rendered: true, surfaceId, updated: Boolean(existingId) };
    },
  };
}

function parseSurfaceInput({ input }: { input: unknown }) {
  const parsed = renderInput.safeParse(input);
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  throw new ToolInputError({ message: `Invalid surface at ${issue?.path.join('.') || 'input'}. ${issue?.message}` });
}

function convertWeather({ existing, units }: { existing: SurfaceSnapshot; units: 'F' | 'C' }) {
  const parsed = z.array(dataViewRoot).length(1).safeParse(existing.components);
  const root = parsed.success ? parsed.data[0] : undefined;
  if (!root?.blocks.some(({ type }) => type === 'weather')) throw new ToolInputError({ message: 'This surface has no weather block.' });
  const blocks = root.blocks.map((block) => {
    if (block.type !== 'weather' || block.units === units) return block;
    const days = block.days.map((day) => ({ ...day, high: convertTemperature({ value: day.high, from: block.units, to: units }),
      low: day.low === null ? null : convertTemperature({ value: day.low, from: block.units, to: units }) }));
    return { ...block, units, days };
  });
  return { ...root, blocks };
}

function renderRoot({ input, existing }: { input: RenderInput; existing?: SurfaceSnapshot }): RootComponent {
  const { components, units } = input;
  if (components && !units) return components[0]!;
  if (units && existing && !components) return convertWeather({ existing, units });
  throw new ToolInputError({ message: 'Supply components, or supply surfaceId and units for a weather unit change.' });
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
    if (block.type === 'chart' && block.style === 'pie' && !pieChartSurface.safeParse({
      components: [{ id: 'root', component: pieChartComponentId, data: block.rows }],
    }).success) throw new ToolInputError({ message: 'Pie slices must have a finite positive total and omit comparison values.' });
  }
}

export const chartRenderTool = buildChatRenderTool({ surfaces: () => [], allowedImage: () => false });
export const chartToolCatalog = {
  describe: ({ id }: { id: string }) => id === renderUiToolId ? { ...descriptor, source: 'desktop', sideEffects: 'none' as const } : null,
  search: ({ query }: { query: string }) => /pie|chart|draw|render|visual|card|table|form|map|weather|image|list/i.test(query)
    ? [{ id: renderUiToolId, description: descriptor.description, source: 'desktop', score: 1, readOnly: true }] : [],
};
