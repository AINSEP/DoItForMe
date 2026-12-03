import { useT } from '@jini-ai/ui';
import { useEffect, useState, type FormEvent } from 'react';
import { z as catalog } from 'zod/v3';
import type { z } from 'zod';
import { chatTableClass } from '../../features/first-call/renderer/index.ts';
import { dataViewComponentId, dataViewProps, type uiBlock } from '../../contracts/chat-ui.ts';
import { readBridge } from '../bridge.ts';
import { ViewTable } from '../views/ViewTable.tsx';
import { NumericChart } from './ChatCharts.tsx';
import { OpenChartButton } from './OpenChartButton.tsx';
import './chat-data-view.css';

type Block = z.infer<typeof uiBlock>;

function ExternalLink({ url, label }: { url: string; label: string }) {
  const t = useT();
  const [error, setError] = useState(false);
  const open = () => {
    const bridge = readBridge({ win: window })?.chat;
    if (!bridge?.openPublicLink) { setError(true); return; }
    void bridge.openPublicLink({ url }).catch(() => setError(true));
  };
  return <><button type="button" role="link" className="difm-data-link" onClick={open}>{label}</button>
    {error && <span role="status">{t('Could not open this link.')}</span>}</>;
}

function DataForm({ fields }: Extract<Block, { type: 'form' }>) {
  const t = useT();
  const [status, setStatus] = useState('');
  async function copy({ event }: { event: FormEvent<HTMLFormElement> }) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const answer = fields.map(({ label, kind }, index) => `${label}: ${kind === 'checkbox' ? (t(form.has(String(index)) ? 'Yes' : 'No')) : form.get(String(index))}`).join('\n');
    try { await navigator.clipboard.writeText(answer); setStatus('Copied. Paste the values into chat when ready.'); }
    catch { setStatus('Could not copy the values.'); }
  }
  return <form className="difm-data-form" onSubmit={(event) => void copy({ event })}>
    {fields.map(({ label, kind, value }, index) => <label key={index}>{label}
      <input name={String(index)} type={kind} defaultValue={kind === 'checkbox' ? undefined : value}
        defaultChecked={kind === 'checkbox' ? value === 'true' : undefined} />
    </label>)}
    <button type="submit" className="difm-button">{t('Copy form values')}</button>
    {status && <span role="status">{t(status)}</span>}
  </form>;
}

export function LibraryImage({ reference, alt }: Pick<Extract<Block, { type: 'image' }>, 'reference' | 'alt'>) {
  const t = useT();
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
  return preview ? <img className="difm-data-image" src={preview} alt={alt} /> : <p>{alt} {' '}{t('· Preview unavailable')}</p>;
}

function DataTable({ columns, rows }: Extract<Block, { type: 'table' }>) {
  const values = rows.map((row) => row.map((value) => value && typeof value === 'object' ? value.label : value));
  return <ViewTable columns={columns} rows={values} containerClassName={chatTableClass} renderCell={(row, column) => {
    const value = rows[row]?.[column];
    return value && typeof value === 'object' ? <ExternalLink key={value.url} {...value} /> : undefined;
  }} />;
}

function DataBlock({ block }: { block: Block }) {
  switch (block.type) {
    case 'card': return <p>{block.text}</p>;
    case 'chart': {
      const { type: _, ...chart } = block;
      return <><NumericChart {...chart} /><OpenChartButton spec={{ chart }} /></>;
    }
    case 'list': return <ul>{block.items.map((item, index) => <li key={index}>{item}</li>)}</ul>;
    case 'table': return <DataTable {...block} />;
    case 'image': return <LibraryImage {...block} />;
    case 'form': return <DataForm {...block} />;
    case 'link':
    case 'map': return <ExternalLink url={block.url} label={block.label} />;
  }
}

function ChatDataView({ props }: { props: Record<string, unknown> }) {
  const t = useT();
  const parsed = dataViewProps.safeParse({ title: props.title, blocks: props.blocks });
  if (!parsed.success) return <p role="status">{t('This data card could not be displayed.')}</p>;
  const { title, blocks } = parsed.data;
  return <div className="difm-data-view" aria-label={title ?? t('Assistant data')}>
    {title && <h3>{title}</h3>}
    {blocks.map((block, index) => <section key={index}>
      {block.type !== 'chart' && block.title && <h4>{block.title}</h4>}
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
