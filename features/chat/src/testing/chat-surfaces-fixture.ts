import assert from 'node:assert/strict';
import { it } from 'node:test';
import { createLabCatalog } from '@jini-ai/protocol/a2ui';
import { pieChartComponentId } from '@difm/contracts';

const data = [{ name: 'A', value: 30 }, { name: 'B', value: 50 }, { name: 'C', value: 20 }];
const component = { id: 'root', component: pieChartComponentId, data };

export function registerChatSurfaceFixture({ callTool, renderRun }: {
  callTool: (input: { input: unknown }) => Promise<{ result: unknown; messages: unknown[] }>;
  renderRun: (input: { messages: unknown[]; inspect: (main: HTMLElement) => void }) => Promise<void>;
}) {
  it('renders Recharts sectors and their values from a fake assistant_render_ui run', async () => {
    const { result, messages } = await callTool({ input: { components: [component] } });
    assert.match(JSON.stringify(result), /Pie chart sent/);
    await renderRun({ messages, inspect: (main) => {
      const sectors = [...main.querySelectorAll('.recharts-pie-sector path[d]')];
      assert.equal(sectors.length, 3, main.innerHTML);
      assert.deepEqual(sectors.map((sector) => sector.getAttribute('aria-label')), ['A 30', 'B 50', 'C 20']);
      assert.deepEqual([...main.querySelectorAll('.difm-chat-pie-legend li')].map((node) => node.textContent), ['A 30', 'B 50', 'C 20']);
    } });
  });

  it('rejects invalid chart input and shows a clear refusal for malformed incoming surface data', async () => {
    const invalid = { ...component, data: [{ name: 'A', value: -30 }] };
    await assert.rejects(callTool({ input: { components: [invalid] } }), /Invalid pie chart surface at components\.0\.data\.0\.value/);
    const surfaceId = 'bad-surface';
    const messages = [
      { version: 'v1.0', createSurface: { surfaceId, catalogId: createLabCatalog({}).catalogId } },
      { version: 'v1.0', updateComponents: { surfaceId, components: [invalid] } },
    ];
    await renderRun({ messages, inspect: (main) => {
      assert.match(main.querySelector('.a2ui-surface-refused')?.textContent ?? '', /A2UI surface refused.*value/i);
      assert.equal(main.querySelector('.recharts-pie'), null);
    } });
  });
}
