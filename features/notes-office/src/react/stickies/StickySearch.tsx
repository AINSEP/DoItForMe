import { useCallback } from 'react';
import { taskHash } from '@difm/contracts';
import type { StickySearchUi } from './ports.js';
import './stickies.css';

export function StickySearch({ query, ui }: { query: string; ui: StickySearchUi }) {
  const t = ui.useT();
  const { invoke, useNotesRead } = ui;
  const read = useCallback(() => invoke('stickies.list', { query }), [invoke, query]);
  const matches = useNotesRead({ bridge: ui.events, read });
  if (matches?.error) return <p role="alert">{t(matches.error)}</p>;
  if (!matches?.value?.items.length) return null;
  return <section className="difm-sticky-search" aria-label={t('Matching stickies')}>
    <h2>{t('Matching stickies')}</h2>
    <ul>{matches.value.items.map(({ id, title, text }) => <li key={id}>
      <a href={taskHash({ panel: 'stickies', stickyId: id })}>{text.trim() ? title : t('Untitled sticky')}</a>
    </li>)}</ul>
  </section>;
}
