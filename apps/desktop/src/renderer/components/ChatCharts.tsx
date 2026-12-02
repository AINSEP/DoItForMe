import { useFormats } from '../i18n/index.ts';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { ReactNode } from 'react';
import type { CatalogProps } from '../../contracts/view-catalog.ts';
import { displayValue } from '../i18n/numbers.ts';
import { PieChartFigure } from './ChatPieChart.tsx';

type Chart = CatalogProps<'Chart'>;

function ChartSeries({ chart, axes }: { chart: Chart; axes: ReactNode }) {
  const { t } = useFormats();
  const { style, rows, series = t('Value'), comparisonSeries } = chart;
  if (style === 'bar') return <BarChart data={rows}>
    {axes}
    <Bar dataKey="value" name={series} fill="#426bd1" isAnimationActive={false} />
    {comparisonSeries && <Bar dataKey="comparison" name={comparisonSeries} fill="#1e9385" isAnimationActive={false} />}
  </BarChart>;
  if (style === 'area') return <AreaChart data={rows}>
    {axes}
    <Area dataKey="value" name={series} stroke="#426bd1" fill="#426bd140" isAnimationActive={false} />
    {comparisonSeries && <Area dataKey="comparison" name={comparisonSeries} stroke="#1e9385" fill="#1e938540" isAnimationActive={false} />}
  </AreaChart>;
  return <LineChart data={rows} margin={{ right: 18 }}>
    {axes}
    <Line dataKey="value" name={series} stroke="#c15829" strokeWidth={2} isAnimationActive={false} />
    {comparisonSeries && <Line dataKey="comparison" name={comparisonSeries} stroke="#426bd1" strokeWidth={2} isAnimationActive={false} />}
  </LineChart>;
}

export function NumericChart(chart: Chart) {
  const { locale, t } = useFormats();
  const { style, rows, comparisonSeries, unit } = chart;
  if (style === 'pie') {
    if (rows.some(({ value }) => value < 0) || rows.every(({ value }) => value === 0)) {
      return <p role="status">{t('Pie charts need nonnegative values and a positive total.')}</p>;
    }
    return <PieChartFigure data={rows} unit={unit} />;
  }
  const axes = <>
    <CartesianGrid strokeDasharray="3 3" vertical={false} />
    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
    <YAxis width={64} tickFormatter={(value: number) => displayValue(value, locale, unit)} domain={['auto', 'auto']} />
    <Tooltip formatter={(value) => typeof value === 'number' ? displayValue(value, locale, unit) : String(value ?? '')} />
    {comparisonSeries && <Legend />}
  </>;
  return <div className="difm-data-chart">
    <ResponsiveContainer width="100%" height={245} minWidth={0}>
      <ChartSeries chart={chart} axes={axes} />
    </ResponsiveContainer>
  </div>;
}
