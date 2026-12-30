import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { useT } from '@jini-ai/ui';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, Pie, PieChart, Sector, Tooltip, XAxis, YAxis } from 'recharts';
import { circularChart, validSlices, type CatalogProps } from '@difm/contracts';
import './charts.css';

type Chart = CatalogProps<'Chart'>;
export type ChartUi = {
  useT: typeof useT;
  useFormats: () => { t: ReturnType<typeof useT>; locale: string; number: (value: number, options?: Intl.NumberFormatOptions) => string };
  displayValue: (value: number, locale: string, unit?: string) => string;
};
const palette = Array.from({ length: 8 }, (_, index) => `var(--chart-color-${index + 1})`);
/** Past the palette, a slice takes its colour mixed with the text colour, so the first 24 all differ. */
export function sliceColor(index: number) {
  const base = palette[index % palette.length]!;
  const round = Math.floor(index / palette.length) % 3;
  return round ? `color-mix(in oklab, ${base} ${round === 1 ? 65 : 40}%, var(--fg))` : base;
}
const mainColor = palette[0];
const compareColor = palette[1];
const axis = { fill: 'var(--muted)', fontSize: 12 };
const tooltip = { background: 'var(--surface)', borderColor: 'var(--border-strong)', color: 'var(--fg)', borderRadius: 'var(--r-sm)' };

function tooltipValue(ui: ChartUi, locale: string, unit?: string) {
  return (value: unknown) => typeof value === 'number' ? ui.displayValue(value, locale, unit) : String(value ?? '');
}

function useChartWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof ResizeObserver !== 'function') return;
    const measure = (width: number) => { if (width > 0) setWidth(Math.floor(width)); };
    measure(node.clientWidth);
    const observer = new ResizeObserver(([entry]) => { if (entry) measure(entry.contentRect.width); });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

function ChartLegend({ items }: { items: { label: string; color: string; value?: string }[] }) {
  return <ul className="difm-chart-legend difm-chat-pie-legend">{items.map(({ label, color, value }, index) =>
    <li key={index}><i aria-hidden="true" style={{ background: color }} /><span>{label}{value && <> {value}</>}</span></li>)}</ul>;
}

function CircularPlot({ chart, width, compact, ui }: { chart: Chart; width: number; compact: boolean; ui: ChartUi }) {
  const { locale } = ui.useFormats();
  const { style, unit } = chart;
  const rows = chart.rows.flatMap(({ name, value }) => value === null ? [] : [{ name, value }]);
  const height = compact ? 104 : Math.max(120, Math.min(530, Math.round(width * 0.68)));
  return <>
    <PieChart width={width} height={height} accessibilityLayer={!compact}>
      <Pie data={rows} nameKey="name" dataKey="value" outerRadius="94%"
        innerRadius={style === 'donut' ? '57%' : 0} isAnimationActive={false}
        shape={(slice) => <Sector {...slice} aria-label={[slice.name, ui.displayValue(Number(slice.value), locale, unit)].join(' ')}
          fill={sliceColor(slice.index)} stroke="var(--surface)" />} />
      {!compact && <Tooltip formatter={tooltipValue(ui, locale, unit)} contentStyle={tooltip} itemStyle={{ color: 'var(--fg)' }} />}
    </PieChart>
    {!compact && <ChartLegend items={rows.map(({ name, value }, index) => ({
      label: name, value: ui.displayValue(value, locale, unit), color: sliceColor(index),
    }))} />}
  </>;
}

function glyphWidth(character: string) {
  if (/[^ -~]|[MWmw@%&]/u.test(character)) return 12;
  return /[ ilI.,:'!]/u.test(character) ? 4 : 7;
}

function labelLines(label: string, width: number) {
  const lines: string[] = [];
  let remainder = Array.from(label);
  while (remainder.length) {
    let pixels = 0;
    let fit = 0;
    for (const character of remainder) {
      pixels += glyphWidth(character);
      if (pixels > width) break;
      fit += 1;
    }
    const wordEnd = fit < remainder.length ? remainder.slice(0, fit + 1).lastIndexOf(' ') : fit;
    const end = wordEnd > 0 ? wordEnd : Math.max(1, fit);
    lines.push(remainder.slice(0, end).join(''));
    remainder = Array.from(remainder.slice(end).join('').trimStart());
  }
  return lines;
}

function CategoryTick({ x, y, lines }: { x: number; y: number; lines: string[] }) {
  return <text x={x} y={y + 11} textAnchor="middle" fill={axis.fill} fontSize={axis.fontSize}>
    {lines.map((line, index) => <tspan key={index} x={x} dy={index ? 15 : 0}>{line}</tspan>)}
  </text>;
}

function SeriesPlot({ chart, width, height, axes }: { chart: Chart; width: number; height: number; axes: ReactNode }) {
  const { style, rows, series = 'Value', comparisonSeries } = chart;
  const frame = { data: rows, width, height, margin: { top: 12, left: 0, right: 12, bottom: 0 } };
  if (style === 'bar') return <BarChart {...frame}>
    {axes}
    <Bar dataKey="value" name={series} fill={mainColor} isAnimationActive={false} />
    {comparisonSeries && <Bar dataKey="comparison" name={comparisonSeries} fill={compareColor} isAnimationActive={false} />}
  </BarChart>;
  if (style === 'area') return <AreaChart {...frame}>
    {axes}
    <Area dataKey="value" name={series} stroke={mainColor} strokeWidth={2} fill={mainColor} fillOpacity={0.22} isAnimationActive={false} />
    {comparisonSeries && <Area dataKey="comparison" name={comparisonSeries} stroke={compareColor} fill={compareColor} fillOpacity={0.16} isAnimationActive={false} />}
  </AreaChart>;
  return <LineChart {...frame}>
    {axes}
    <Line dataKey="value" name={series} stroke={mainColor} strokeWidth={2} isAnimationActive={false} />
    {comparisonSeries && <Line dataKey="comparison" name={comparisonSeries} stroke={compareColor} strokeWidth={2} isAnimationActive={false} />}
  </LineChart>;
}

function cartesianSize(chart: Chart, available: number) {
  const categories = chart.rows.length;
  const lengths = chart.rows.map(({ name }) => Array.from(name).length).sort((a, b) => a - b);
  const typical = lengths[Math.floor((categories - 1) * 0.8)] ?? 0;
  const minimum = (lengths.at(-1) ?? 0) > 20 ? 72 : 50;
  const labelWidth = Math.min(114, Math.max(minimum, typical * 7 + 12));
  const yAxis = 52 + (chart.unit?.length ?? 0) * 12;
  const width = Math.max(available, categories * (labelWidth + 10) + yAxis + 12);
  const slot = (width - yAxis - 12) / categories;
  const lines = Math.max(...chart.rows.map(({ name }) => labelLines(name, slot - 8).length));
  const labels = lines * 15 + 12;
  const height = Math.max(220, Math.min(380, Math.round(available * 0.33))) + Math.min(categories, 80) * 2 + labels;
  return { width, height, yAxis, slot, labels };
}

function CartesianPlot({ chart, width, compact, ui }: { chart: Chart; width: number; compact: boolean; ui: ChartUi }) {
  const { t, locale, number } = ui.useFormats();
  if (compact) return <SeriesPlot chart={chart} width={width} height={104} axes={null} />;
  const { unit, comparisonSeries, style } = chart;
  const size = cartesianSize(chart, width);
  const padding = style === 'bar' ? undefined : { left: size.slot / 2, right: size.slot / 2 };
  const cursor = style === 'bar' ? { fill: 'var(--surface-3)' } : { stroke: 'var(--border-strong)' };
  const axes = <>
    <CartesianGrid stroke="var(--border)" vertical={false} />
    <XAxis dataKey="name" height={size.labels} interval={0} padding={padding} tickMargin={5} tickLine={false}
      axisLine={{ stroke: 'var(--border-strong)' }}
      tick={({ x, y, payload }) =>
        <CategoryTick x={Number(x)} y={Number(y)} lines={labelLines(String(payload.value), size.slot - 8)} />} />
    <YAxis width={size.yAxis} unit={unit}
      domain={style === 'bar' ? [(minimum) => Math.min(0, minimum), (maximum) => Math.max(0, maximum)] : ['auto', 'auto']}
      tick={axis} tickLine={false} axisLine={false}
      tickFormatter={(value: number) => number(value, { notation: 'compact', maximumFractionDigits: 1 })} />
    <Tooltip formatter={tooltipValue(ui, locale, unit)} cursor={cursor} contentStyle={tooltip} labelStyle={{ color: 'var(--fg)' }} itemStyle={{ color: 'var(--fg)' }} />
  </>;
  return <>
    <div className="difm-chart-scroll" tabIndex={size.width > width ? 0 : undefined}
      role={size.width > width ? 'region' : undefined} aria-label={size.width > width ? t('Scrollable chart') : undefined}>
      <SeriesPlot chart={chart} width={size.width} height={size.height} axes={axes} />
    </div>
    {comparisonSeries && <ChartLegend items={[
      { label: chart.series ?? t('Value'), color: mainColor! }, { label: comparisonSeries, color: compareColor! },
    ]} />}
  </>;
}

export function NumericChart({ compact = false, ui, useWidth = useChartWidth, ...chart }: Chart & { compact?: boolean; ui: ChartUi; useWidth?: typeof useChartWidth }) {
  const { ref, width } = useWidth();
  const t = ui.useT();
  const circle = circularChart(chart.style);
  if (circle && !validSlices(chart.rows)) return <p role="status">{t('Pie and donut charts need nonnegative values and a finite, positive total.')}</p>;
  const Plot = circle ? CircularPlot : CartesianPlot;
  const label = chart.title ?? t('Chart');
  return <ChartFrame title={chart.title} label={label} compact={compact} frame={ref}>
    <Plot chart={chart} width={width} compact={compact} ui={ui} />
  </ChartFrame>;
}

function ChartFrame({ title, label, compact, frame, children }: {
  title?: string; label: string; compact: boolean; frame: React.Ref<HTMLDivElement>; children: ReactNode;
}) {
  return <figure className="difm-chart" data-compact={compact || undefined} aria-hidden={compact || undefined} aria-label={label}>
    {!compact && title && <figcaption>{title}</figcaption>}
    <div className="difm-chart-width" ref={frame}>{children}</div>
  </figure>;
}
