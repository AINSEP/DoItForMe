import { lazy, Suspense, type ComponentProps } from 'react';
import { useT } from '@jini-ai/ui';
import { loadNumericChart, loadPieChartFigure, type ChartUi } from '@difm/chat/react';
import { useFormats } from '../i18n/index.ts';
import { displayValue } from '../i18n/numbers.ts';

const Chart = lazy(loadNumericChart);
const Pie = lazy(loadPieChartFigure);
const ui: ChartUi = { useT, useFormats, displayValue };
export function NumericChart(props: Omit<ComponentProps<typeof Chart>, 'ui'>) {
  return <Suspense fallback={null}><Chart {...props} ui={ui} /></Suspense>;
}

export function PieChartFigure(props: Omit<ComponentProps<typeof Pie>, 'ui'>) {
  return <Suspense fallback={null}><Pie {...props} ui={ui} /></Suspense>;
}
