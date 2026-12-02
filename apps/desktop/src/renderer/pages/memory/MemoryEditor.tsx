import { useT } from '@jini-ai/ui';
import { useState } from 'react';
import { memoryKinds, memoryTextLimit, type MemoryDraft, type MemoryEntry } from '@difm/memory/model';

export const kindLabels = { fact: 'Fact', preference: 'Preference', instruction: 'Instruction' };

export function MemoryEditor({ entry, busy, onSave, onCancel }: {
  entry?: MemoryEntry; busy: boolean; onSave: (input: MemoryDraft) => void; onCancel: () => void;
}) {
  const t = useT();
  const [text, setText] = useState(entry?.text ?? '');
  const [kind, setKind] = useState(entry?.kind ?? 'fact');
  return <form className="difm-card difm-memory-editor" onSubmit={(event) => { event.preventDefault(); onSave({ text, kind }); }}>
    <h2>{entry ? t('Edit memory') : t('Add memory')}</h2>
    <label>{t('Kind')}
      <select value={kind} disabled={busy} onChange={(event) => {
        const selected = memoryKinds.find((item) => item === event.target.value);
        if (selected) setKind(selected);
      }}>
        {memoryKinds.map((item) => <option key={item} value={item}>{t(kindLabels[item])}</option>)}
      </select>
    </label>
    <label>{t('Memory text')}
      <textarea value={text} rows={4} maxLength={memoryTextLimit} required disabled={busy}
        onChange={(event) => setText(event.target.value)} />
    </label>
    <div className="difm-memory-actions">
      <button type="submit" className="difm-button is-primary" disabled={busy || !text.trim()}>{t('Save memory')}</button>
      <button type="button" className="difm-button" disabled={busy} onClick={onCancel}>{t('Cancel')}</button>
    </div>
  </form>;
}
