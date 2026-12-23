import type { LearningEvent } from '@difm/contracts/learning';
import { keptSkill } from '../core/curator.js';
import { tidyUpText } from '../core/learning-i18n.js';
import { shortDate } from './LearningRows.js';
import type { LearningUi } from './learning-ui.js';
import { skillTitle } from './skill-view.js';
import type { LearningView } from './use-learning-view.js';

const status = { applied: 'Archived', pending: 'Archive suggested', rejected: 'Not saved', undone: 'Undone' } as const;

export function curatorReason(t: ReturnType<LearningUi['useT']>, event: LearningEvent) {
  const kept = keptSkill(event.riskReasons[0]);
  return kept ? t(tidyUpText.overlap, { name: kept.replace(/^learned:/u, '') }) : t(tidyUpText.unused);
}

function CuratorActions({ ui, view, event }: { ui: LearningUi; view: LearningView; event: LearningEvent }) {
  const t = ui.useT();
  const { IconButton } = ui;
  if (event.canUndo) return <IconButton icon="arrow-go-back-line" label={t('Undo')} disabled={view.busy}
    onClick={() => { void view.undo(event.id); }} />;
  if (event.status !== 'pending') return null;
  return <div className="difm-learning-actions">
    <IconButton icon="check-line" label={t('Accept')} disabled={view.busy}
      onClick={() => { void view.decide({ id: event.id, accept: true }); }} />
    <IconButton icon="close-line" label={t('Discard')} disabled={view.busy}
      onClick={() => { void view.decide({ id: event.id, accept: false }); }} />
  </div>;
}

export function CuratorRows({ ui, view, events }: { ui: LearningUi; view: LearningView; events: readonly LearningEvent[] }) {
  const { t, date } = ui.useFormats();
  if (!events.length) return <div className="difm-card"><ui.EmptyState title={t(view.query ? 'Nothing matches' : tidyUpText.empty)} /></div>;
  return <ul className="difm-learning-list">
    {events.map((event) => <li key={event.id} className="difm-learning-curator-row">
      <div>
        <strong>{skillTitle(event)}</strong>
        <p className="difm-learning-meta">{t(status[event.status])} · {date(event.createdAt, shortDate)}</p>
        <p>{curatorReason(t, event)}</p>
      </div>
      <CuratorActions ui={ui} view={view} event={event} />
    </li>)}
  </ul>;
}
