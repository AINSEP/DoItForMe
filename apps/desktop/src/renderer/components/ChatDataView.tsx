import { useEffect, useState, type FormEvent } from 'react';
import { z as catalog } from 'zod/v3';
import type { z } from 'zod';
import { dataViewComponentId, dataViewProps, weatherBlock, type uiBlock } from '../../contracts/chat-ui.ts';
import { readBridge } from '../bridge.ts';
import { NumericChart } from './ChatCharts.tsx';
import './chat-data-view.css';

type Weather = z.infer<typeof weatherBlock>;
type Block = z.infer<typeof uiBlock>;

function ExternalLink({ url, label }: { url: string; label: string }) {
  const [error, setError] = useState(false);
  const open = () => {
    const bridge = readBridge({ win: window })?.chat;
    if (!bridge?.openPublicLink) { setError(true); return; }
    void bridge.openPublicLink({ url }).catch(() => setError(true));
  };
  return <><button type="button" role="link" className="difm-data-link" onClick={open}>{label}</button>
    {error && <span role="status">Could not open this link.</span>}</>;
}

function weatherIcon({ conditions }: { conditions: string }) {
  if (/thunder/i.test(conditions)) return '⛈️';
  if (/snow|ice|sleet/i.test(conditions)) return '🌨️';
  if (/rain|shower|drizzle/i.test(conditions)) return '🌧️';
  if (/fog|haze|smoke/i.test(conditions)) return '🌫️';
  if (/partly|mostly sunny/i.test(conditions)) return '🌤️';
  if (/cloud|overcast/i.test(conditions)) return '☁️';
  if (/sunny|clear/i.test(conditions)) return '☀️';
  return '🌡️';
}

function WeatherCard({ days, units, source }: Weather) {
  const unit = `°${units}`;
  const rows = days.map(({ name, high, low }) => ({ name, value: Math.round(high), comparison: low === null ? undefined : Math.round(low) }));
  return <>
    <ol className="difm-weather-days">{days.map(({ date, name, high, low, conditions, rain }) =>
      <li key={date}>
        <strong>{name}</strong>
        <span className="difm-weather-icon" aria-hidden="true">{weatherIcon({ conditions })}</span>
        <span>{conditions}</span>
        <span className="difm-weather-temperatures">High {Math.round(high)}{unit}<span>Low {low === null ? '—' : `${Math.round(low)}${unit}`}</span></span>
        <small>{rain === null ? 'Rain chance unavailable' : `${rain}% chance of precipitation`}</small>
      </li>)}</ol>
    <NumericChart type="chart" style="line" series="High" comparisonSeries="Low" rows={rows} unit={unit} />
    <ExternalLink url={source} label="National Weather Service forecast" />
  </>;
}

function DataForm({ fields }: Extract<Block, { type: 'form' }>) {
  const [status, setStatus] = useState('');
  async function copy({ event }: { event: FormEvent<HTMLFormElement> }) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const answer = fields.map(({ label, kind }, index) => `${label}: ${kind === 'checkbox' ? (form.has(String(index)) ? 'Yes' : 'No') : form.get(String(index))}`).join('\n');
    try { await navigator.clipboard.writeText(answer); setStatus('Copied. Paste the values into chat when ready.'); }
    catch { setStatus('Could not copy the values.'); }
  }
  return <form className="difm-data-form" onSubmit={(event) => void copy({ event })}>
    {fields.map(({ label, kind, value }, index) => <label key={index}>{label}
      <input name={String(index)} type={kind} defaultValue={kind === 'checkbox' ? undefined : value}
        defaultChecked={kind === 'checkbox' ? value === 'true' : undefined} />
    </label>)}
    <button type="submit" className="difm-button">Copy form values</button>
    {status && <span role="status">{status}</span>}
  </form>;
}

function LibraryImage({ reference, alt }: Extract<Block, { type: 'image' }>) {
  const [preview, setPreview] = useState<string>();
  useEffect(() => {
    let current = true;
    let url: string | undefined;
    void readBridge({ win: window })?.library.request({ type: 'preview', id: reference.slice(4) })
      .then(({ thumbnail }) => { if (current && thumbnail) {
        url = URL.createObjectURL(new Blob([new Uint8Array(thumbnail)], { type: 'image/jpeg' }));
        setPreview(url);
      } })
      .catch(() => {});
    return () => { current = false; if (url) URL.revokeObjectURL(url); };
  }, [reference]);
  return preview ? <img className="difm-data-image" src={preview} alt={alt} /> : <p>{alt} · Preview unavailable</p>;
}

function DataTable({ columns, rows }: Extract<Block, { type: 'table' }>) {
  return <div className="difm-data-table"><table><thead><tr>{columns.map((column, index) =>
    <th key={index} scope="col">{column}</th>)}</tr></thead><tbody>{rows.map((row, index) =>
    <tr key={index}>{columns.map((_, column) => <td key={column}>{row[column] ?? '—'}</td>)}</tr>)}</tbody></table></div>;
}

function DataBlock({ block }: { block: Block }) {
  switch (block.type) {
    case 'card': return <p>{block.text}</p>;
    case 'chart': return <NumericChart {...block} />;
    case 'weather': return <WeatherCard {...block} />;
    case 'list': return <ul>{block.items.map((item, index) => <li key={index}>{item}</li>)}</ul>;
    case 'table': return <DataTable {...block} />;
    case 'image': return <LibraryImage {...block} />;
    case 'form': return <DataForm {...block} />;
    case 'map': return <ExternalLink url={block.url} label={block.label} />;
  }
}

function ChatDataView({ props }: { props: Record<string, unknown> }) {
  const parsed = dataViewProps.safeParse({ title: props.title, blocks: props.blocks });
  if (!parsed.success) return <p role="status">This data card could not be displayed.</p>;
  const { title, blocks } = parsed.data;
  return <div className="difm-data-view" aria-label={title ?? 'Assistant data'}>
    {title && <h3>{title}</h3>}
    {blocks.map((block, index) => <section key={index}>
      {block.title && <h4>{block.title}</h4>}
      <DataBlock block={block} />
    </section>)}
  </div>;
}

export const dataViewEntry = {
  id: dataViewComponentId, provider: 'desktop', capabilities: ['interactive data'],
  propsSchema: catalog.object({ title: catalog.string().optional(), blocks: catalog.array(catalog.unknown()) })
    .refine((props) => dataViewProps.safeParse(props).success),
  Component: (props: Record<string, unknown>) => <ChatDataView props={props} />,
};
