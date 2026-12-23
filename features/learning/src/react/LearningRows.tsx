import type { LearningEvent } from '@difm/contracts/learning';
import type { LearningUi } from './learning-ui.js';
import { skillTitle } from './skill-view.js';

const statusLabels = { applied: 'Applied', pending: 'Needs review', rejected: 'Not saved', undone: 'Undone' } as const;
const actionLabels = { added: 'Learned', edited: 'Edited', archived: 'Archived', restored: 'Restored', blocked: 'Blocked' } as const;
export const shortDate = { dateStyle: 'medium', timeStyle: 'short' } as const;

export function LearningRow({ ui, event, selected, onSelect }: { ui: LearningUi; event: LearningEvent; selected: boolean; onSelect: () => void }) {
  const { t, date } = ui.useFormats();
  // A tidy-up row is recorded as 'archived' before the person has agreed to it.
  const action = event.kind === 'curator' && event.status === 'pending' ? 'Archive suggested' : actionLabels[event.action];
  return <li>
    <button type="button" className="difm-learning-row" aria-pressed={selected} onClick={onSelect}>
      <span className={`difm-learning-status is-${event.status}`}>{t(statusLabels[event.status])}</span>
      <span className="difm-learning-text">{event.kind !== 'memory' ? skillTitle(event) : event.afterText ?? event.beforeText ?? t('Blocked by the memory rules')}</span>
      <span className="difm-learning-meta">{t(action)} · {date(event.createdAt, shortDate)}</span>
    </button>
  </li>;
}

export function LearningRows({ ui, events, selectedId, onSelect, emptyTitle }: { ui: LearningUi; events: readonly LearningEvent[]; selectedId?: string; onSelect: (id: string) => void; emptyTitle: string }) {
  const { EmptyState } = ui;
  if (!events.length) return <div className="difm-card"><EmptyState title={emptyTitle} /></div>;
  return <ul className="difm-learning-list">
    {events.map((event) => <LearningRow key={event.id} ui={ui} event={event} selected={event.id === selectedId} onSelect={() => onSelect(event.id)} />)}
  </ul>;
}
