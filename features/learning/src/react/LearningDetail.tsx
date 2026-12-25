import { useState } from 'react';
import type { LearningEvent } from '@difm/contracts/learning';
import type { LearningUi } from './learning-ui.js';
import type { LearningView } from './use-learning-view.js';
import { SkillDiff } from './skill-view.js';
import { curatorReason } from './CuratorRows.js';

const triggerLabels = { 'thumbs-up': 'You liked a reply', correction: 'You corrected the assistant', remember: 'You asked it to remember', periodic: 'Routine review',
  curator: 'Tidy-up', manual: 'You made this change', ai: 'The assistant suggested it' } as const;
const reasonLabels: Record<string, string> = { 'outside-effect': 'Could send or change something outside the app', 'approval-change': 'Changes when the assistant asks you first',
  credentials: 'Mentions logins or keys', money: 'Mentions money', 'contact-details': 'Contains contact details', 'sensitive-id': 'Mentions sensitive personal details', 'write-policy': 'Not allowed by the memory rules',
  'tool-use': 'Mentions tools or commands', link: 'Contains a link, address or file path', override: 'Tries to override instructions', 'hidden-text': 'Contains hidden or unusual text',
  'extra-fields': 'Has settings beyond a name and description', language: 'Is not in English', 'too-long': 'Is very long', secret: 'May contain a secret', 'removes-check': 'Removes a check or a limit',
  universal: 'Would apply to every chat', 'skill-limit': 'Too many skills were added by themselves', 'not-learned': 'Changes a skill the assistant did not write', 'name-clash': 'A skill with this name exists',
  'undone-before': 'You turned down a change to this skill', 'full-context': 'Drawn from more than your own words', 'pasted-text': 'Your message held pasted or very long text',
  'channel-chat': 'The chat did not come only from this app', engine: 'This engine cannot review your words on their own' };

function SourceChat({ ui, event }: { ui: LearningUi; event: LearningEvent }) {
  const t = ui.useT();
  const { sourceConversationId, sourceMessageId } = event;
  if (!sourceConversationId) return null;
  const message = sourceMessageId ? '&message=' + encodeURIComponent(sourceMessageId) : '';
  return <div><dt>{t('From')}</dt><dd><a href={'#/chat?conversation=' + encodeURIComponent(sourceConversationId) + message}>{t('Open the chat')}</a></dd></div>;
}

function Facts({ ui, event }: { ui: LearningUi; event: LearningEvent }) {
  const t = ui.useT();
  // A tidy-up entry's reason says why it was made, whether or not it waits.
  const why = event.kind === 'curator' ? curatorReason(t, event) : t(triggerLabels[event.trigger]);
  // The date is not repeated here: the row above the details already shows it.
  return <dl className="difm-learning-facts">
    <div><dt>{t('Why')}</dt><dd>{why}</dd></div>
    {event.kind !== 'curator' && event.riskReasons.length > 0 && <div><dt>{t('Needs your OK because')}</dt><dd>{event.riskReasons.map((reason) => t(reasonLabels[reason] ?? reason)).join(', ')}</dd></div>}
    {event.kind === 'memory' && event.afterText !== null && event.beforeText && <div><dt>{t('Before')}</dt><dd className="difm-learning-text-full">{event.beforeText}</dd></div>}
    <SourceChat ui={ui} event={event} />
  </dl>;
}

function Editor({ ui, event, view, onDone }: { ui: LearningUi; event: LearningEvent; view: LearningView; onDone: () => void }) {
  const t = ui.useT();
  const { IconButton } = ui;
  const [text, setText] = useState(event.afterText ?? '');
  const save = () => { void view.edit({ id: event.id, text }).then((saved) => { if (saved) onDone(); }); };
  return <div className="difm-learning-editor">
    <label>{t('Text')}<textarea value={text} maxLength={500} rows={3} onChange={(change) => setText(change.target.value)} /></label>
    <div className="difm-learning-actions">
      <IconButton className="difm-button is-primary" icon="check-line" label={t('Save')} disabled={view.busy || !text.trim()} onClick={save}>{t('Save')}</IconButton>
      <IconButton className="difm-button" icon="close-line" label={t('Cancel')} onClick={onDone}>{t('Cancel')}</IconButton>
    </div>
  </div>;
}

/** Offered only when the reply taught more than one thing that can still be undone. */
function UndoGroup({ ui, event, view }: { ui: LearningUi; event: LearningEvent; view: LearningView }) {
  const t = ui.useT();
  const { IconButton } = ui;
  const group = view.page?.events.filter(({ canUndo, sourceRunId }) => canUndo && sourceRunId === event.sourceRunId) ?? [];
  if (!event.canUndo || !event.sourceRunId || group.length < 2) return null;
  return <IconButton className="difm-button" icon="arrow-go-back-line" label={t('Undo all from this reply')} disabled={view.busy}
    onClick={() => { void view.undoGroup(event.id); }}>{t('Undo all from this reply')}</IconButton>;
}

function Actions({ ui, event, view, onEdit }: { ui: LearningUi; event: LearningEvent; view: LearningView; onEdit: () => void }) {
  const t = ui.useT();
  const { IconButton } = ui;
  const editable = event.kind === 'memory' && event.afterText !== null && (event.status === 'pending' || (event.status === 'applied' && event.action !== 'blocked'));
  return <div className="difm-learning-actions">
    {event.status === 'pending' && <>
      <IconButton className="difm-button is-primary" icon="check-line" label={t('Accept')} disabled={view.busy} onClick={() => { void view.decide({ id: event.id, accept: true }); }}>{t('Accept')}</IconButton>
      <IconButton className="difm-button" icon="close-line" label={t('Discard')} disabled={view.busy} onClick={() => { void view.decide({ id: event.id, accept: false }); }}>{t('Discard')}</IconButton>
    </>}
    {event.canUndo && <IconButton className="difm-button" icon="arrow-go-back-line" label={t('Undo')} disabled={view.busy}
      onClick={() => { void view.undo(event.id); }}>{t('Undo')}</IconButton>}
    <UndoGroup ui={ui} event={event} view={view} />
    {editable && <IconButton className="difm-button" icon="edit-line" label={t('Edit')} disabled={view.busy} onClick={onEdit}>{t('Edit')}</IconButton>}
  </div>;
}

/** A memory's text is already in its row, so only a skill file or a tidy-up's old skill is shown here. */
function Content({ ui, event }: { ui: LearningUi; event: LearningEvent }) {
  const t = ui.useT();
  if (event.kind === 'skill') return <SkillDiff event={event} label={t('Skill changes')} />;
  if (event.kind === 'curator' && event.beforeText) return <p className="difm-learning-text-full">{event.beforeText}</p>;
  return null;
}

export function LearningDetail({ ui, event, view, onClose }: { ui: LearningUi; event: LearningEvent; view: LearningView; onClose: () => void }) {
  const t = ui.useT();
  const { IconButton } = ui;
  const [editing, setEditing] = useState(false);
  return <div className="difm-learning-detail" role="region" aria-label={t('Learning details')}>
    <Content ui={ui} event={event} />
    <Facts ui={ui} event={event} />
    {event.undoReason && <p>{t(event.undoReason)}</p>}
    {event.kind === 'curator' && event.status === 'pending' && <p>{t('Accept to archive this skill. You can undo it.')}</p>}
    <div className="difm-learning-detail-foot">
      {editing ? <Editor ui={ui} event={event} view={view} onDone={() => setEditing(false)} /> : <Actions ui={ui} event={event} view={view} onEdit={() => setEditing(true)} />}
      <IconButton icon="close-line" label={t('Close details')} onClick={onClose} />
    </div>
  </div>;
}
