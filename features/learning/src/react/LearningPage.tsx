import type { LearningUi } from './learning-ui.js';
import type { LearningTab, LearningView } from './use-learning-view.js';
import { LearningRows } from './LearningRows.js';
import { LearningDetail } from './LearningDetail.js';
import './learning.css';

function Tabs({ ui, view }: { ui: LearningUi; view: LearningView }) {
  const t = ui.useT();
  const pending = view.page?.pendingCount ?? 0;
  const tabs: readonly { id: LearningTab; label: string }[] = [{ id: 'needs-review', label: t('Needs review') }, { id: 'feed', label: t('Feed') }];
  return <div className="difm-learning-actions" role="group" aria-label={t('Learning view')}>
    {tabs.map(({ id, label }) => <button key={id} type="button" className="difm-button" aria-pressed={view.tab === id} onClick={() => view.setTab(id)}>
      {label}{id === 'needs-review' && pending > 0 && <span className="difm-learning-count">{pending}</span>}</button>)}
  </div>;
}

function Settings({ ui, view }: { ui: LearningUi; view: LearningView }) {
  const t = ui.useT();
  const { settings } = view;
  if (!settings) return null;
  return <div className="difm-learning-settings">
    <label><input type="checkbox" checked={settings.autoApply} disabled={view.busy} onChange={(event) => { void view.saveSettings({ autoApply: event.target.checked }); }} />{t('Save safe things right away')}</label>
    <label><input type="checkbox" checked={settings.paused} disabled={view.busy} onChange={(event) => { void view.saveSettings({ paused: event.target.checked }); }} />{t('Pause background learning')}</label>
    <span className="difm-learning-meta">{t('Reviews today: {used} of {cap}', { used: settings.reviewsToday, cap: settings.dailyCap })}</span>
  </div>;
}

function Pager({ ui, view }: { ui: LearningUi; view: LearningView }) {
  const t = ui.useT();
  const { IconButton } = ui;
  const next = view.page?.nextOffset ?? null;
  if (view.offset === 0 && next === null) return null;
  return <nav aria-label={t('Learning results')} className="difm-learning-actions">
    <IconButton icon="arrow-left-s-line" label={t('Previous')} disabled={view.offset === 0 || view.busy} onClick={() => view.setOffset(Math.max(0, view.offset - 30))} />
    <IconButton icon="arrow-right-s-line" label={t('Next')} disabled={next === null || view.busy} onClick={() => { if (next !== null) view.setOffset(next); }} />
  </nav>;
}

export default function LearningPage({ ui }: { ui: LearningUi }) {
  const t = ui.useT();
  const { PageHeading } = ui;
  const view = ui.useLearningView();
  const events = view.page?.events ?? [];
  return <div className="difm-page difm-learning-page">
    <PageHeading title={t('Learning')} description={t('What the assistant learned from your chats. Undo or edit anything; risky things wait here for your OK.')} />
    {view.error && <p role="alert">{t(view.error)}</p>}
    {view.targetKey && <p className="difm-learning-meta">{t('History of one memory.')} <a href="#/learning">{t('Show everything')}</a></p>}
    <Tabs ui={ui} view={view} />
    <input type="search" aria-label={t('Search learning')} placeholder={t('Search learning')} value={view.query} maxLength={240} onChange={(event) => view.setQuery(event.target.value)} />
    {view.tab === 'needs-review' && <p className="difm-learning-meta">{t('Memory suggestions and skill proposals that need your decision.')}
      {' '}<button type="button" className="difm-link" onClick={() => ui.openPage('memory')}>{t('Open Memory')}</button>
      {' · '}<button type="button" className="difm-link" onClick={() => ui.openPage('skills')}>{t('Open Skills')}</button></p>}
    <div className="difm-learning-body">
      {view.page ? <LearningRows ui={ui} events={events} selectedId={view.selectedId} onSelect={view.select}
        emptyTitle={view.query ? t('Nothing matches') : view.tab === 'needs-review' ? t('Nothing needs your review') : t('Nothing learned yet')} /> : <p role="status">{t('Loading…')}</p>}
      {view.selected && <LearningDetail key={view.selected.id} ui={ui} event={view.selected} view={view} onClose={() => view.select(undefined)} />}
    </div>
    <Pager ui={ui} view={view} />
    <Settings ui={ui} view={view} />
  </div>;
}
