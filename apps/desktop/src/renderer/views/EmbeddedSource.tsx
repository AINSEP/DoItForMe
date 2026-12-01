import { useEffect, useState } from 'react';
import { readBridge } from '../bridge.ts';
import { describeError } from './live-data.ts';

type Option = { reference: string; name: string };

async function findSources(kind: 'Spreadsheet' | 'Document', query: string): Promise<Option[]> {
  const bridge = readBridge({ win: window });
  if (!bridge) return [];
  if (kind === 'Spreadsheet') {
    const { sheets } = bridge;
    if (!sheets) return [];
    const lists = await Promise.all((['csv', 'xlsx'] as const).map((format) => sheets.request({ type: 'list', format, query, offset: 0 })));
    return lists.flatMap(({ items }) => items.map(({ id, name }) => ({ reference: `LIB:${id}`, name })));
  }
  const [notes, files] = await Promise.all([
    bridge.notes.listLibrary({ query }),
    bridge.library.request({ type: 'list', filter: { query: query || '.docx', limit: 100, offset: 0 } }),
  ]);
  return [...notes.filter(({ kind, image }) => (kind === 'note' || kind === 'document') && !image)
    .map(({ kind, id, title }) => ({ reference: `${kind === 'note' ? 'NOTE' : 'DOC'}:${id}`, name: title })),
  ...files.items.filter(({ name }) => /\.docx$/iu.test(name)).map(({ id, name }) => ({ reference: `LIB:${id}`, name }))];
}

export function EmbeddedSource({ kind, initial }: { kind: 'Spreadsheet' | 'Document'; initial: string }) {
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
    <label>Search sources <input type="search" value={query} maxLength={240} onChange={(event) => search(event.target.value)} /></label>
    <label>Source <select value={value} onChange={(event) => choose(event.target.value)}>
      <option value="">{kind === 'Spreadsheet' ? 'New workbook' : 'New document'}</option>
      {value && !options.some(({ reference }) => reference === value) && <option value={value}>{value}</option>}
      {options.map(({ reference, name }) => <option value={reference} key={reference}>{name}</option>)}
    </select></label>
    <label>Source reference <input name="reference" value={value} onChange={(event) => choose(event.target.value)} maxLength={42} /></label>
    {status && <p role="status">{status}</p>}
  </>;
}
