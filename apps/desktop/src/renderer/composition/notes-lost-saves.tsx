import { useState, useSyncExternalStore } from 'react';
import { useT } from '@jini-ai/ui';
import { dropLostDraft, readLostDrafts, subscribeLostDrafts, type LostDraft } from '../shared/note-saves.ts';
import { usePageHash } from '../shared/page-hash.ts';

function LostSave({ draft }: { draft: LostDraft }) {
  const t = useT();
  const { key, title, body } = draft;
  const [copyProblem, setCopyProblem] = useState('');
  // Also catches a browser with no clipboard at all.
  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); setCopyProblem(''); }
    catch (error) {
      setCopyProblem(error instanceof DOMException && error.name === 'NotAllowedError'
        ? t('Clipboard permission was denied. Select the text below to copy it.')
        : t('Could not copy the text. Select it below and copy it yourself.'));
    }
  };
  return <div><p>{title || t('New note')}: {t('Your last note changes were not saved.')}{' '}
    {body !== undefined && <button type="button" className="difm-button" onClick={() => void copy(body)}>{t('Copy draft text')}</button>}{' '}
    <button type="button" className="difm-button" onClick={() => dropLostDraft(key)}>{t('Discard unsaved draft')}</button></p>
    {copyProblem && <label>{copyProblem}
      <textarea readOnly rows={6} value={body} /></label>}
  </div>;
}

export function LostNoteSaves() {
  const drafts = useSyncExternalStore(subscribeLostDrafts, readLostDrafts, readLostDrafts);
  const onNotes = usePageHash().startsWith('#/notes');
  // The Notes page offers to reopen these itself.
  const shown = drafts.filter((draft) => !onNotes || draft.body !== undefined);
  if (!shown.length) return null;
  return <div role="alert" className="difm-preference-status">{shown.map((draft) => <LostSave key={draft.key} draft={draft} />)}</div>;
}
