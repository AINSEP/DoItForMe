import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { act, useRef } from 'react';
import type { ChartUi } from '../react/ChatCharts.js';

const translate = (key: string) => key;
const ui = {
  useT: () => translate,
  useFormats: () => ({ t: translate, locale: 'en-US', number: String }),
  displayValue: (value: number, locale: string, unit?: string) =>
    new Intl.NumberFormat(locale, { style: 'currency', currency: unit }).format(value),
} as unknown as ChartUi;

// jsdom has no layout, so the chart gets a fixed width.
const useWidth = () => ({ ref: useRef<HTMLDivElement>(null), width: 320 });

// Recharts batches its store updates on the next animation frame.
const settle = () => act(() => new Promise<void>((resolve) => { setTimeout(resolve, 50); }));

for (const style of ['pie', 'donut'] as const) {
  test(`${style} tooltip shows the same formatted value as the legend and slice label`, async (t) => {
    const { window } = new JSDOM('<main></main>', { pretendToBeVisual: true });
    const globals = {
      window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true,
      HTMLElement: window.HTMLElement, Element: window.Element,
      requestAnimationFrame: window.requestAnimationFrame.bind(window),
      cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    };
    Object.assign(globalThis, globals);
    // React DOM and Recharts read the DOM globals when first imported.
    const { createRoot } = await import('react-dom/client');
    const { NumericChart } = await import('../react/ChatCharts.js');
    const container = window.document.querySelector('main')!;
    const root = createRoot(container);
    t.after(() => {
      act(() => root.unmount());
      for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
      window.close();
    });

    act(() => root.render(<NumericChart style={style} unit="USD" ui={ui} useWidth={useWidth}
      rows={[{ name: 'Rent', value: 1234.5 }, { name: 'Food', value: 300 }]} />));
    await settle();
    const slice = container.querySelector('path[aria-label^="Rent "]');
    assert.ok(slice);
    act(() => { slice.dispatchEvent(new window.MouseEvent('mouseover', { bubbles: true })); });
    await settle();

    const shown = '$1,234.50';
    assert.equal(container.querySelector('.recharts-tooltip-item-value')?.textContent, shown);
    assert.equal(container.querySelector('.difm-chart-legend li')?.textContent, `Rent ${shown}`);
    assert.equal(slice.getAttribute('aria-label'), `Rent ${shown}`);
  });
}

test('Slices past the eighth get their own shade', async () => {
  const { sliceColor } = await import('../react/ChatCharts.js');
  assert.equal(sliceColor(0), 'var(--chart-color-1)');
  assert.equal(new Set(Array.from({ length: 24 }, (_, index) => sliceColor(index))).size, 24);
});

test('the chat surfaces give cards a way to hear that a chart was drawn', async () => {
  const { bindChatSurfaces } = await import('../react/ChatSurfaces.js');
  const { ChartDrawReportContext } = await import('@jini-ai/ui/charts/react');
  const { surfaces } = bindChatSurfaces({ entries: [] } as unknown as Parameters<typeof bindChatSurfaces>[0]);
  assert.equal(surfaces.interactiveUi?.DrawReportProvider, ChartDrawReportContext.Provider);
});
