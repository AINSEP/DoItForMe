import { useFormats } from '../i18n/index.ts';
import { displayValue } from '../i18n/numbers.ts';
import { Pie, PieChart, Sector } from 'recharts';
import type { z } from 'zod/v3';
import type { pieChartProps } from '../../contracts/chat-chart.ts';

const colors = ['#3865ce', '#d36c31', '#168573', '#9652b6', '#b8900b', '#c64e6a'];

export function PieChartFigure({ title, data, unit }: z.infer<typeof pieChartProps> & { unit?: string }) {
  const { t, locale } = useFormats();
  return <figure className="difm-chat-pie" aria-label={title ?? t('Pie chart')}>
    {title && <figcaption>{title}</figcaption>}
    <PieChart width={200} height={200} style={{ maxWidth: '100%' }}>
      <Pie data={data} nameKey="name" dataKey="value" outerRadius="90%" isAnimationActive={false}
        shape={(slice) => <Sector {...slice} aria-label={`${slice.name} ${displayValue(Number(slice.value), locale, unit)}`}
          fill={colors[slice.index % colors.length]} />} />
    </PieChart>
    <ul className="difm-chat-pie-legend">
      {data.map(({ name, value }, index) => <li key={index}>
        <span aria-hidden="true" style={{ backgroundColor: colors[index % colors.length] }} />{name} {displayValue(value, locale, unit)}
      </li>)}
    </ul>
  </figure>;
}
