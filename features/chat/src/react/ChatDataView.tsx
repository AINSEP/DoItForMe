import { recordFailureCopy, reportRendererFailure } from './failures.js';
import type { ComponentType } from 'react';
import type { useT } from '@jini-ai/ui';
import { useEffect, useState, type FormEvent } from 'react';
import { z as catalog } from 'zod/v3';
import type { z } from 'zod';
import { dataViewComponentId, dataViewProps, type uiBlock } from '@difm/contracts';
import './chat-data-view.css';

type Block = z.infer<typeof uiBlock>;
type Table = Extract<Block, { type: 'table' }>;
export type DataViewUi = {
  useT: typeof useT;
  openLink: (url: string) => Promise<void>;
  preview: (id: string) => Promise<{ thumbnail?: Uint8Array } | undefined>;
  copyText: (value: string) => Promise<void>;
  renderChart: (chart: Omit<Extract<Block, { type: 'chart' }>, 'type'>) => React.ReactNode;
  ViewTable: ComponentType<{ columns: Table['columns']; rows: (string | number | boolean | null)[][];
    containerClassName: string; renderCell: (row: number, column: number) => React.ReactNode }>;
  tableClass: string;
};

function ExternalLink({ url, label, ui }: { url: string; label: string; ui: DataViewUi }) {
  const t = ui.useT();
  const [error, setError] = useState(false);
  const open = () => {
    void ui.openLink(url).catch((error: unknown) => { reportRendererFailure(error, 'Open a card link'); setError(true); });
  };
  return <><button type="button" role="link" className="difm-data-link" onClick={open}>{label}</button>
    {error && <span role="status">{t('Could not open this link.')}</span>}</>;
}

function DataForm({ fields, ui }: Extract<Block, { type: 'form' }> & { ui: DataViewUi }) {
  const t = ui.useT();
  const [status, setStatus] = useState('');
  async function copy({ event }: { event: FormEvent<HTMLFormElement> }) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const answer = fields.map(({ label, kind }, index) => `${label}: ${kind === 'checkbox' ? (t(form.has(String(index)) ? 'Yes' : 'No')) : form.get(String(index))}`).join('\n');
    try { await ui.copyText(answer); setStatus('Copied. Paste the values into chat when ready.'); }
    catch (error) { setStatus(recordFailureCopy(error, 'Could not copy the values.')); }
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

export function LibraryImage({ reference, alt, ui }: Pick<Extract<Block, { type: 'image' }>, 'reference' | 'alt'> & { ui: DataViewUi }) {
  const t = ui.useT();
  const [preview, setPreview] = useState<string>();
  useEffect(() => {
    let current = true;
    let url: string | undefined;
    void ui.preview(reference.slice(4))
      .then((result) => { if (current && result?.thumbnail) {
        url = URL.createObjectURL(new Blob([new Uint8Array(result.thumbnail)], { type: 'image/jpeg' }));
        setPreview(url);
      } })
      .catch((error: unknown) => reportRendererFailure(error, 'Load a Library preview'));
    return () => { current = false; if (url) URL.revokeObjectURL(url); };
  }, [reference, ui]);
  return preview ? <img className="difm-data-image" src={preview} alt={alt} /> : <p>{alt} {' '}{t('· Preview unavailable')}</p>;
}

function DataTable({ columns, rows, ui }: Table & { ui: DataViewUi }) {
  const values = rows.map((row) => row.map((value) => value && typeof value === 'object' ? value.label : value));
  return <ui.ViewTable columns={columns} rows={values} containerClassName={ui.tableClass} renderCell={(row, column) => {
    const value = rows[row]?.[column];
    return value && typeof value === 'object' ? <ExternalLink ui={ui} key={value.url} {...value} /> : undefined;
  }} />;
}

function DataBlock({ block, ui }: { block: Block; ui: DataViewUi }) {
  switch (block.type) {
    case 'card': return <p>{block.text}</p>;
    case 'chart': {
      const { type: _, ...chart } = block;
      return ui.renderChart(chart);
    }
    case 'list': return <ul>{block.items.map((item, index) => <li key={index}>{item}</li>)}</ul>;
    case 'table': return <DataTable ui={ui} {...block} />;
    case 'image': return <LibraryImage ui={ui} {...block} />;
    case 'form': return <DataForm ui={ui} {...block} />;
    case 'link':
    case 'map': return <ExternalLink ui={ui} url={block.url} label={block.label} />;
  }
}

function ChatDataView({ props, ui }: { props: Record<string, unknown>; ui: DataViewUi }) {
  const t = ui.useT();
  const parsed = dataViewProps.safeParse({ title: props.title, blocks: props.blocks });
  if (!parsed.success) return <p role="status">{t('This data card could not be displayed.')}</p>;
  const { title, blocks } = parsed.data;
  return <div className="difm-data-view" aria-label={title ?? t('Assistant data')}>
    {title && <h3>{title}</h3>}
    {blocks.map((block, index) => <section key={index}>
      {block.type !== 'chart' && block.title && <h4>{block.title}</h4>}
      <DataBlock ui={ui} block={block} />
    </section>)}
  </div>;
}

export const bindDataView = (ui: DataViewUi) => ({
  id: dataViewComponentId, provider: 'desktop', capabilities: ['interactive data'],
  propsSchema: catalog.object({ title: catalog.string().optional(), blocks: catalog.array(catalog.unknown()) })
    .refine((props) => dataViewProps.safeParse(props).success),
  Component: (props: Record<string, unknown>) => <ChatDataView props={props} ui={ui} />,
});
