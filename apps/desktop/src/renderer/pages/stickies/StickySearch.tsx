import { useT } from '@jini-ai/ui';
import { useCallback } from 'react';
import { taskHash } from '../../../features/tasks-run/contracts/index.ts';
import { invoke, readBridge } from '../../bridge.ts';
import { useNotesRead } from '../notes/shared.ts';
import './stickies.css';

export function StickySearch({ query }: { query: string }) {
  const t = useT();
  const notes = readBridge({ win: window })?.notes;
  const read = useCallback(() => invoke('stickies.list', { query }), [query]);
  const matches = useNotesRead({ bridge: notes, read });
  if (matches?.error) return <p role="alert">{t(matches.error)}</p>;
  if (!matches?.value?.items.length) return null;
  return <section className="difm-sticky-search" aria-label={t('Matching stickies')}>
    <h2>{t('Matching stickies')}</h2>
    <ul>{matches.value.items.map(({ id, title, text }) => <li key={id}>
      <a href={taskHash({ panel: 'stickies', stickyId: id })}>{text.trim() ? title : t('Untitled sticky')}</a>
    </li>)}</ul>
  </section>;
}
