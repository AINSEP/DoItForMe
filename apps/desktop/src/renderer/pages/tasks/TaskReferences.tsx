import { QueuePagination } from '../../../features/tasks-run/renderer/index.ts';
import { useFormats } from '../../i18n/index.ts';
import { useT } from '@jini-ai/ui';
import { IconButton } from '../../shared/IconButton.tsx';
import { useCallback, useState, type FormEvent } from 'react';
import type { ReferenceData, TasksBridge } from '../../../contracts/tasks.ts';
import { useTaskAction, useTaskQuery } from '../../shared/task-query.ts';

type Kind = 'answer' | 'fact' | 'site';
type ReferenceWrite = Parameters<TasksBridge['saveReference']>[0];
type Entry = { key: string; value: string; detail?: string; typeId?: string | null };
const labels: Record<Kind, { label: string; key: string }> = {
  answer: { label: 'Saved answers', key: 'Question' },
  fact: { label: 'Profile facts', key: 'Fact' },
  site: { label: 'Site notes', key: 'Domain' },
};

function entriesFor({ data, kind }: { data: ReferenceData; kind: Kind }): Entry[] {
  switch (kind) {
    case 'answer': return data.answers.map(({ key, answer, typeId }) => ({ key, value: answer, typeId, detail: typeId ? 'This task type' : 'Global' }));
    case 'fact': return data.facts.map(({ key, value, source }) => ({ key, value, detail: source }));
    case 'site': return data.sites.map(({ domain, notes }) => ({ key: domain, value: notes }));
  }
}

function readReference({ fields, kind, typeId }: { fields: FormData; kind: Kind; typeId: string | undefined }): ReferenceWrite {
  const read = (key: string) => String(fields.get(key) ?? '');
  const key = read('key');
  const value = read('value');
  if (kind === 'site') return { kind, domain: key, value };
  if (kind === 'fact') return { kind, key, value, source: read('source') };
  return { kind, key, value, ...(fields.get('scope') === 'type' && typeId ? { typeId } : {}) };
}

function ReferenceForm({ bridge, kind, typeId, entry, onSaved }: {
  bridge: TasksBridge; kind: Kind; typeId: string | undefined; entry: Entry | undefined; onSaved: () => void;
}) {
  const t = useT();
  const { run, busy, error } = useTaskAction();
  const values: Entry = entry ?? { key: '', value: '' };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const input = readReference({ fields: new FormData(event.currentTarget), kind, typeId });
    run({ work: async () => { await bridge.saveReference(input); onSaved(); } });
  };
  return <form className="difm-task-form" onSubmit={submit}>
    <fieldset disabled={busy}>
      <label>{t(labels[kind].key)}<input name="key" required readOnly={Boolean(entry)} defaultValue={values.key} maxLength={kind === 'site' ? 253 : 120} /></label>
      {kind === 'answer' && typeId && <label>{t('Scope')}<select name="scope" defaultValue={values.typeId === null ? 'global' : 'type'}>
        <option value="global">{t('Global')}</option><option value="type">{t('This task type')}</option>
      </select></label>}
      {kind === 'fact' && <label>{t('Source')}<input name="source" defaultValue={values.detail} required maxLength={120} /></label>}
      <label className="difm-task-wide">{kind === 'answer' ? t('Answer') : t('Text')}
        <textarea name="value" required defaultValue={values.value} maxLength={16000} rows={4} />
      </label>
    </fieldset>
    {error && <p role="alert">{t(error)}</p>}
    <button type="submit" className="difm-button is-primary" disabled={busy}>{t('Save')}</button>
  </form>;
}

export function TaskReferences({ bridge, typeId, onClose }: { bridge: TasksBridge; typeId: string | undefined; onClose: () => void }) {
  const { t, number } = useFormats();
  const [page, setPage] = useState(0);
  const [kind, setKind] = useState<Kind>('answer');
  const [entry, setEntry] = useState<Entry>();
  const [revision, setRevision] = useState(0);
  const read = useCallback(() => bridge.references(typeId ? { typeId } : {}), [bridge, typeId]);
  const { data, error, refresh } = useTaskQuery({ bridge, read });
  const reset = () => { setEntry(undefined); setRevision((value) => value + 1); };
  const entries = data ? entriesFor({ data, kind }) : [];
  const limit = 25;
  const current = Math.min(page, Math.max(0, Math.ceil(entries.length / limit) - 1));
  return <section className="difm-card difm-task-section">
    <div className="difm-task-section-heading"><h2>{t('Reference data')}</h2>
      <IconButton className="difm-button" label={t('Back to tasks')} icon="arrow-left-line" onClick={onClose} /></div>
    <label className="difm-task-reference-category">{t('Category')}<select value={kind} onChange={(event) => { setKind(event.target.value as Kind); setPage(0); reset(); }}>
      {Object.entries(labels).map(([key, value]) => <option key={key} value={key}>{t(value.label)}</option>)}
    </select></label>
    {error && <p role="alert">{t(error)}</p>}
    <div className="difm-reference-layout">
      <div>
        <QueuePagination label={t('Page {page}', { page: number(current + 1) })}
          previous={current > 0} next={(current + 1) * limit < entries.length}
          onPrevious={() => setPage(current - 1)} onNext={() => setPage(current + 1)} />
        {data && <div className="difm-task-reference-list">{entries.slice(current * limit, (current + 1) * limit).map((entry) =>
          <button type="button" className="difm-button" title={entry.key} key={JSON.stringify([entry.key, entry.typeId])}
            onClick={() => { setEntry(entry); setRevision((value) => value + 1); }}>
            <span>{entry.key}</span>{entry.detail && <small>{kind === 'answer' ? t(entry.detail) : entry.detail}</small>}
          </button>)}</div>}
      </div>
      <div className="difm-task-section">
        <div className="difm-task-section-heading"><h3>{entry ? t('Edit entry') : t('New entry')}</h3>
          {entry && <button type="button" className="difm-button" onClick={reset}>{t('New entry')}</button>}</div>
        <ReferenceForm key={revision} bridge={bridge} kind={kind} typeId={typeId} entry={entry} onSaved={() => { reset(); refresh(); }} />
      </div>
    </div>
  </section>;
}
