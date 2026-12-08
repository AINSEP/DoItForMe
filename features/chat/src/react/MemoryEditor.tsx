import type { MemoryChats, MemoryUi } from './memory-ui.js';
import { useState } from 'react';
import { memoryKinds, memoryTextLimit, type MemoryDraft, type MemoryEntry } from '@difm/memory/model';

export const kindLabels = { fact: 'Fact', preference: 'Preference', instruction: 'Instruction' };

export type { MemoryChats } from './memory-ui.js';

function ScopeSelector({ ui, chats, conversationId, busy, setConversationId }: {
  ui: MemoryUi; chats: MemoryChats; conversationId: string; busy: boolean; setConversationId: (id: string) => void;
}) {
  const t = ui.useT();
  return <label>{t('Scope')}
      <select value={conversationId} disabled={busy} onChange={(event) => setConversationId(event.target.value)}>
        <option value="">{t('All runs')}</option>
        {conversationId && !chats.some(({ id }) => id === conversationId) && <option value={conversationId}>{t('Unavailable chat')}</option>}
        {chats.map(({ id, title }) => <option key={id} value={id}>{title ?? t('Untitled chat')} · {id.slice(0, 8)}</option>)}
      </select>
    </label>;
}

export function MemoryEditor({ ui, entry, chats, busy, onSave, onCancel }: {
  ui: MemoryUi; entry?: MemoryEntry; chats: MemoryChats; busy: boolean; onSave: (input: MemoryDraft) => void; onCancel: () => void;
}) {
  const t = ui.useT();
  const [text, setText] = useState(entry?.text ?? '');
  const [kind, setKind] = useState(entry?.kind ?? 'fact');
  const [conversationId, setConversationId] = useState(entry?.conversationId ?? '');
  return <form className="difm-card difm-memory-editor" onSubmit={(event) => { event.preventDefault(); onSave({ text, kind, conversationId }); }}>
    <h2>{entry ? t('Edit memory') : t('Add memory')}</h2>
    <label>{t('Kind')}
      <select {...ui.kindControl(t('Kind'))} value={kind} disabled={busy} onChange={(event) => {
        const selected = memoryKinds.find((item) => item === event.target.value);
        if (selected) setKind(selected);
      }}>
        {memoryKinds.map((item) => <option key={item} value={item}>{t(kindLabels[item])}</option>)}
      </select>
    </label>
    <ScopeSelector ui={ui} chats={chats} conversationId={conversationId} busy={busy} setConversationId={setConversationId} />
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
