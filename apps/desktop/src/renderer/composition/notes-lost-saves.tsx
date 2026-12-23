import { useSyncExternalStore } from 'react';
import { useT } from '@jini-ai/ui';
import { dropLostDraft, readLostDrafts, subscribeLostDrafts, type LostDraft } from '../shared/note-saves.ts';
import { usePageHash } from '../shared/page-hash.ts';

function LostSave({ draft }: { draft: LostDraft }) {
  const t = useT();
  const { key, title, body } = draft;
  return <p>{title || t('New note')}: {t('Your last note changes were not saved.')}{' '}
    {body === undefined ? <a href="#/notes">{t('Open Notes')}</a>
      : <button type="button" className="difm-button" onClick={() => void navigator.clipboard.writeText(body)}>{t('Copy draft text')}</button>}{' '}
    <button type="button" className="difm-button" onClick={() => dropLostDraft(key)}>{t('Discard unsaved draft')}</button></p>;
}

export function LostNoteSaves() {
  const drafts = useSyncExternalStore(subscribeLostDrafts, readLostDrafts, readLostDrafts);
  const onNotes = usePageHash().startsWith('#/notes');
  // The Notes page offers to reopen these itself.
  const shown = drafts.filter((draft) => !onNotes || draft.body !== undefined);
  if (!shown.length) return null;
  return <div role="alert" className="difm-preference-status">{shown.map((draft) => <LostSave key={draft.key} draft={draft} />)}</div>;
}
