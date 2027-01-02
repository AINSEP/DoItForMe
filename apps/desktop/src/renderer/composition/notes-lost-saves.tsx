import { useState, useSyncExternalStore } from 'react';
import { useT } from '@jini-ai/ui';
import { dropLostDraft, readLostDrafts, subscribeLostDrafts, type LostDraft } from '../shared/note-saves.ts';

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

// No page reopens a lost draft itself, so every one is listed here, whichever page is open.
export function LostNoteSaves() {
  const drafts = useSyncExternalStore(subscribeLostDrafts, readLostDrafts, readLostDrafts);
  if (!drafts.length) return null;
  return <div role="alert" className="difm-preference-status">{drafts.map((draft) => <LostSave key={draft.key} draft={draft} />)}</div>;
}
