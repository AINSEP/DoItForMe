import type { ReactNode } from 'react';
import { IconButton } from '../../../renderer/components/IconButton.tsx';
import './task-list-page.css';
import { useFormats } from '../../../renderer/i18n/index.ts';

export const taskPageSize = 50;

export function TaskListPage({ children, offset, count, more, goTo }: {
  children: ReactNode; offset: number; count: number; more: boolean; goTo: (offset: number) => void;
}) {
  const { t, number } = useFormats();
  return <div data-difm-context-tab="list">
    {(offset > 0 || more) && <nav className="difm-task-pages" aria-label={t('Task pages')}>
      <IconButton label={t('Previous page')} icon="arrow-left-s-line" disabled={offset === 0} onClick={() => goTo(Math.max(0, offset - taskPageSize))} />
      <span aria-live="polite">{t('Tasks {first}–{last}', { first: number(offset + 1), last: number(offset + count) })}</span>
      <IconButton label={t('Next page')} icon="arrow-right-s-line" disabled={!more} onClick={() => goTo(offset + taskPageSize)} />
    </nav>}
    {children}
  </div>;
}
