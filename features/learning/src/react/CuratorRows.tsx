import type { LearningEvent } from '@difm/contracts/learning';
import { keptSkill } from '../core/curator.js';
import { tidyUpText } from '../core/learning-i18n.js';
import { shortDate } from './LearningRows.js';
import type { LearningUi } from './learning-ui.js';
import { skillTitle } from './skill-view.js';
import { UnfoldRow, type Unfold } from './UnfoldRow.js';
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

export function CuratorRows({ ui, view, events, unfold }: {
  ui: LearningUi; view: LearningView; events: readonly LearningEvent[]; unfold: Unfold;
}) {
  const { t, date } = ui.useFormats();
  if (!events.length) return <div className="difm-card"><ui.EmptyState title={t(view.query ? 'Nothing matches' : tidyUpText.empty)} /></div>;
  return <ul className="difm-learning-list">
    {events.map((event) => <UnfoldRow key={event.id} event={event} unfold={unfold} className="difm-learning-curator-row"
      // An open row's actions are the labelled ones in its details, so they are not shown twice.
      actions={event.id !== unfold.openId && <CuratorActions ui={ui} view={view} event={event} />}>
      <span className={`difm-learning-status is-${event.status}`}>{t(status[event.status])}</span>
      <span className="difm-learning-text">
        <strong>{skillTitle(event)}</strong>
        <span className="difm-learning-reason">{curatorReason(t, event)}</span>
      </span>
      <span className="difm-learning-meta">{date(event.createdAt, shortDate)}</span>
    </UnfoldRow>)}
  </ul>;
}
