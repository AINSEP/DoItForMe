import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { z } from 'zod';
import type { chartBlock } from '../../contracts/chat-ui.ts';
import { PieChartFigure } from './ChatPieChart.tsx';

type Chart = z.infer<typeof chartBlock>;

export function NumericChart({ style, rows, series, comparisonSeries, unit }: Chart) {
  if (style === 'pie') return <PieChartFigure data={rows} />;
  const common = <>
    <CartesianGrid strokeDasharray="3 3" vertical={false} />
    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
    <YAxis width={44} unit={unit} domain={['auto', 'auto']} />
    <Tooltip />
    {comparisonSeries && <Legend />}
  </>;
  return <div className="difm-data-chart">
    <ResponsiveContainer width="100%" height={245} minWidth={0}>
      {style === 'bar' ? <BarChart data={rows}>
        {common}
        <Bar dataKey="value" name={series ?? 'Value'} fill="#426bd1" isAnimationActive={false} />
        {comparisonSeries && <Bar dataKey="comparison" name={comparisonSeries} fill="#1e9385" isAnimationActive={false} />}
      </BarChart> : <LineChart data={rows} margin={{ right: 18 }}>
        {common}
        <Line dataKey="value" name={series ?? 'Value'} stroke="#c15829" strokeWidth={2} isAnimationActive={false} />
        {comparisonSeries && <Line dataKey="comparison" name={comparisonSeries} stroke="#426bd1" strokeWidth={2} isAnimationActive={false} />}
      </LineChart>}
    </ResponsiveContainer>
  </div>;
}
