import { randomUUID } from 'node:crypto';
import { validatedA2uiMessage } from '@jini-ai/agentic/render-surface';
import { ToolInputError, type ToolRegistration } from '@jini-ai/core';
import { A2UI_DISPLAY_ONLY_PROPERTY, createLabCatalog, parseAgentToRendererMessage } from '@jini-ai/protocol/a2ui';
import { pieChartComponentId, pieChartSurface, renderUiToolId } from '../contracts/chat-chart.ts';

const descriptor = {
  id: renderUiToolId,
  description: 'Draw a pie chart inline. Pass one root component with data as an array of {name, value} slices. ' +
    'Use a finite, nonnegative number for each slice and a positive total.',
  readOnly: true,
  inputSchema: {
    type: 'object', required: ['components'], additionalProperties: false,
    properties: { components: { type: 'array', minItems: 1, maxItems: 1, items: {
      type: 'object', required: ['id', 'component', 'data'], additionalProperties: false,
      properties: {
        id: { const: 'root' }, component: { const: pieChartComponentId }, title: { type: 'string', minLength: 1, maxLength: 120 },
        data: { type: 'array', minItems: 1, maxItems: 24, items: {
          type: 'object', required: ['name', 'value'], additionalProperties: false,
          properties: { name: { type: 'string', minLength: 1, maxLength: 80 }, value: { type: 'number', minimum: 0 } },
        } },
      },
    } } },
  },
} as const satisfies ToolRegistration['descriptor'];

const catalogId = createLabCatalog({}).catalogId;
export const chartToolCatalog = {
  describe: ({ id }: { id: string }) => id === renderUiToolId ? { ...descriptor, source: 'desktop', sideEffects: 'none' as const } : null,
  search: ({ query }: { query: string }) => /pie|chart|draw|render|visual/i.test(query)
    ? [{ id: renderUiToolId, description: descriptor.description, source: 'desktop', score: 1, readOnly: true }] : [],
};

export const chartRenderTool: ToolRegistration = {
  descriptor,
  policy: { authorize: ({ principal }) => principal.id === 'desktop-operator' ? 'allow' : 'deny' },
  handler: async ({ input }, { emitSurface } = {}) => {
    const parsed = pieChartSurface.safeParse(input);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new ToolInputError({ message: `Invalid pie chart surface at ${issue?.path.join('.') || 'input'}. ${issue?.message}` });
    }
    if (!emitSurface) return { rendered: false, message: 'This run has no A2UI surface channel.' };
    const surfaceId = randomUUID();
    const messages = [
      { version: 'v1.0', createSurface: { surfaceId, catalogId, surfaceProperties: { [A2UI_DISPLAY_ONLY_PROPERTY]: true } } },
      { version: 'v1.0', updateComponents: { surfaceId, components: parsed.data.components } },
    ].map((message) => validatedA2uiMessage({ message, label: renderUiToolId, parseAgentMessage: parseAgentToRendererMessage }));
    for (const message of messages) await emitSurface({ channel: 'a2ui', payload: { message } });
    return { rendered: true, message: 'Pie chart sent to the Do It For Me chat.' };
  },
};
