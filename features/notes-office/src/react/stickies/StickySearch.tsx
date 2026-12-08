import { useCallback } from 'react';
import type { ReactNode } from 'react';
import { taskHash } from '@difm/contracts';
import type { StickySearchUi } from './ports.js';
import './stickies.css';

export function StickySearch({ query, ui, children }: { query: string; ui: StickySearchUi; children: (showEmpty: boolean) => ReactNode }) {
  const t = ui.useT();
  const { invoke, useNotesRead } = ui;
  const read = useCallback(() => invoke('stickies.list', { query }), [invoke, query]);
  const matches = useNotesRead({ bridge: ui.events, read });
  const items = matches?.value?.items;
  return <>
    {matches?.error && <p role="alert">{t(matches.error)}</p>}
    {items?.length ? <section className="difm-sticky-search" aria-label={t('Matching stickies')}>
      <h2>{t('Matching stickies')}</h2>
      <ul>{items.map(({ id, title, text }) => <li key={id}>
        <a href={taskHash({ panel: 'stickies', stickyId: id })}>{text.trim() ? title : t('Untitled sticky')}</a>
      </li>)}</ul>
    </section> : null}
    {children(items?.length === 0)}
  </>;
}
