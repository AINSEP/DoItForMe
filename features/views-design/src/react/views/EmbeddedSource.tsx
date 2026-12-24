import type { OfficeKind, OfficeItem } from '@difm/contracts';
import type { Translate } from '../types.ts';
import { describeError } from '../../core/errors.ts';
import { useEffect, useState } from 'react';

type Option = { reference: string; name: string };

export function EmbeddedSource({ kind, initial, t, list }: { kind: OfficeKind; initial: string; t: Translate;
  list(kind: OfficeKind, query: string): Promise<OfficeItem[]>;
}) {
  const [query, search] = useState('');
  const [options, setOptions] = useState<Option[]>([]);
  const [value, choose] = useState(initial);
  const [status, report] = useState('');
  const [attempt, setAttempt] = useState(0);
  const retry = () => { report(''); setAttempt((count) => count + 1); };
  useEffect(() => {
    let live = true;
    void list(kind, query).then((result) => { if (live) { setOptions(result.map(({ id, title }) => ({ reference: `OFFICE:${id}`, name: title }))); report(''); } })
      .catch((error: unknown) => { if (live) report(describeError(error, 'Could not load sources.')); });
    return () => { live = false; };
  }, [kind, list, query, attempt]);
  return <>
    <label>{t('Search sources')} <input type="search" value={query} maxLength={240} onChange={(event) => search(event.target.value)} /></label>
    <label>{t('Source')} <select value={value} onChange={(event) => choose(event.target.value)}>
      <option value="">{kind === 'Spreadsheet' ? t('New workbook') : t('New document')}</option>
      {value && !options.some(({ reference }) => reference === value) && <option value={value}>{value}</option>}
      {options.map(({ reference, name }) => <option value={reference} key={reference}>{name}</option>)}
    </select></label>
    <label>{t('Source reference')} <input name="reference" value={value} onChange={(event) => choose(event.target.value)} maxLength={42} /></label>
    {status && <><p role="status">{status}</p><button type="button" className="difm-button" onClick={retry}>{t('Retry')}</button></>}
  </>;
}
