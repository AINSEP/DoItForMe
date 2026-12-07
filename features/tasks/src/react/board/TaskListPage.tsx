import type { TaskUi } from '../ui.ts';
import type { ReactNode } from 'react';
import './task-list-page.css';

export const taskPageSize = 50;

export function TaskListPage({ ui, children, offset, count, more, goTo }: {
  children: ReactNode; offset: number; count: number | undefined; more: boolean; goTo: (offset: number) => void;
} & { ui: Pick<TaskUi, 'IconButton' | 'useFormats'> }) {
  const { IconButton, useFormats } = ui;
  const { t, number } = useFormats();
  const loading = count === undefined;
  const previous = !loading && offset > 0;
  const next = !loading && more;
  return <div data-difm-context-tab="list">
    {(loading || offset > 0 || more) && <nav className="difm-task-pages" aria-label={t('Task pages')} aria-busy={loading}>
      <IconButton label={t('Previous page')} icon="arrow-left-s-line" aria-disabled={!previous}
        onClick={() => { if (previous) goTo(Math.max(0, offset - taskPageSize)); }} />
      <span aria-live="polite">{count === undefined ? t('Loading tasks…') : t('Tasks {first}–{last}', { first: number(offset + 1), last: number(offset + count) })}</span>
      <IconButton label={t('Next page')} icon="arrow-right-s-line" aria-disabled={!next}
        onClick={() => { if (next) goTo(offset + taskPageSize); }} />
    </nav>}
    {children}
  </div>;
}
