import { useT } from '@jini-ai/ui';
import { useEffect, useState } from 'react';
import { readBridge } from '../bridge.ts';
import { describeError } from './live-data.ts';

type Option = { reference: string; name: string };

async function findSources(kind: 'Spreadsheet' | 'Document', query: string): Promise<Option[]> {
  const views = readBridge({ win: window })?.views;
  if (!views) return [];
  const items = await views.request({ type: 'office', command: { type: 'list', kind, search: query } });
  return items.map(({ id, title }) => ({ reference: `OFFICE:${id}`, name: title }));
}

export function EmbeddedSource({ kind, initial }: { kind: 'Spreadsheet' | 'Document'; initial: string }) {
  const t = useT();
  const [query, search] = useState('');
  const [options, setOptions] = useState<Option[]>([]);
  const [value, choose] = useState(initial);
  const [status, report] = useState('');
  useEffect(() => {
    let live = true;
    void findSources(kind, query).then((result) => { if (live) { setOptions(result); report(''); } })
      .catch((error: unknown) => { if (live) report(describeError(error, 'Could not load sources.')); });
    return () => { live = false; };
  }, [kind, query]);
  return <>
    <label>{t('Search sources')} <input type="search" value={query} maxLength={240} onChange={(event) => search(event.target.value)} /></label>
    <label>{t('Source')} <select value={value} onChange={(event) => choose(event.target.value)}>
      <option value="">{kind === 'Spreadsheet' ? t('New workbook') : t('New document')}</option>
      {value && !options.some(({ reference }) => reference === value) && <option value={value}>{value}</option>}
      {options.map(({ reference, name }) => <option value={reference} key={reference}>{name}</option>)}
    </select></label>
    <label>{t('Source reference')} <input name="reference" value={value} onChange={(event) => choose(event.target.value)} maxLength={42} /></label>
    {status && <p role="status">{status}</p>}
  </>;
}
