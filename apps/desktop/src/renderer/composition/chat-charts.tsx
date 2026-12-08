import { type ComponentProps } from 'react';
import { useT } from '@jini-ai/ui';
import { NumericChart as Chart, PieChartFigure as Pie, type ChartUi } from '@difm/chat/react';
import { useFormats } from '../i18n/index.ts';
import { displayValue } from '../i18n/numbers.ts';

const ui: ChartUi = { useT, useFormats, displayValue };
export function NumericChart(props: Omit<ComponentProps<typeof Chart>, 'ui'>) {
  return <Chart {...props} ui={ui} />;
}

export function PieChartFigure(props: Omit<ComponentProps<typeof Pie>, 'ui'>) {
  return <Pie {...props} ui={ui} />;
}
