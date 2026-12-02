import type { z } from 'zod/v3';
import type { pieChartProps } from '../../contracts/chat-chart.ts';
import { NumericChart } from './ChatCharts.tsx';

export function PieChartFigure({ title, data }: z.infer<typeof pieChartProps>) {
  return <NumericChart style="pie" title={title} rows={data} />;
}
