import type { z } from 'zod/v3';
import type { pieChartProps } from '@difm/contracts';

type PieChartProps = z.infer<typeof pieChartProps>;
import { NumericChart, type ChartUi } from './ChatCharts.js';

export function PieChartFigure({ title, data, ui }: PieChartProps & { ui: ChartUi }) {
  return <NumericChart style="pie" title={title} rows={data} ui={ui} />;
}
