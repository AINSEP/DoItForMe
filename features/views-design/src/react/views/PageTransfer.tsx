import { openRoute } from '@difm/contracts/route-location';
import { operationError } from '@difm/contracts';
import type { Translate } from '../types.ts';
import { useState, type FormEvent } from 'react';
import type { ImportReview } from '@difm/contracts';
import type { ImportChoices, PersistedView } from '@difm/contracts';
import type { PageDialog as Dialog } from '../types.ts';
import { viewHash } from '@difm/contracts';

function ReviewChoices({ t, review, apply, back, busy }: { t: Translate;
  review: ImportReview; apply: (form: FormData) => void; back: () => void; busy: boolean;
}) {
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    apply(new FormData(event.currentTarget));
  };
  return <form className="difm-block-settings" onSubmit={submit}>
    <h3>{review.title}</h3>
    <p>{t('Components ·')} {review.components.join(', ')}</p>
    {review.collections.map(({ key, schema, compatible }) => <section key={key} className="difm-view-card">
      <label>{schema.title} <select name={key} required defaultValue="">
        <option value="" disabled>{t('Choose a collection')}</option>
        <option value="new">{t('Create an empty collection')}</option>
        {compatible.map(({ id, title }) => <option key={id} value={id}>{title} · {id.slice(0, 8)}</option>)}
      </select></label>
      <ul>{schema.fields.map(({ id, title, type, required, options }) => <li key={id}>
        {title} · {type}{required && t(' · Required')}{options && t(' · {value1}', { value1: options.join(', ') })}
      </li>)}</ul>
    </section>)}
    {review.dependencies.map(({ key, label, needsMapping, issue }) => <section key={key}>
      {needsMapping ? <label>{label} <input name={key} required maxLength={128} placeholder={key.startsWith('LIB:') ? t('Workspace Library ID') : t('Workspace connection ID')} /></label>
        : <p>{label}</p>}
      {issue && <p role="status">{issue}</p>}
    </section>)}
    {!review.collections.length && !review.dependencies.length && <p>{t('This page has no workspace dependencies.')}</p>}
    <div className="difm-view-controls">
      <button type="submit" className="difm-button" disabled={busy}>{t('Import page')}</button>
      <button type="button" className="difm-button" onClick={back}>{t('Back to JSON')}</button>
    </div>
  </form>;
}

function BundleInput({ t, source, setSource, inspect, report, busy }: { t: Translate;
  source: string; setSource: (value: string) => void; inspect: () => void; report: (message: string) => void; busy: boolean;
}) {
  return <form className="difm-block-settings" onSubmit={(event) => { event.preventDefault(); inspect(); }}>
    <label>{t('JSON file')} <input type="file" accept=".json,application/json" onChange={(event) => {
      const file = event.currentTarget.files?.[0];
      if (!file) return;
      if (file.size > 500_000) { report('Choose a JSON bundle under 500 KB.'); return; }
      void file.text().then((content) => { setSource(content); report(''); }).catch((error: unknown) => report(operationError({ error, fallback: 'Could not read the file.' })));
    }} /></label>
    <label>{t('Page JSON')} <textarea required value={source} onChange={(event) => setSource(event.target.value)} maxLength={500_000} rows={10} spellCheck={false} /></label>
    <button type="submit" className="difm-button" disabled={busy}>{t('Review dependencies')}</button>
  </form>;
}

export function ImportPage({ t, PageDialog, reviewImport, applyImport, close }: { t: Translate; PageDialog: Dialog; reviewImport: (source: string) => Promise<ImportReview>; applyImport: (token: string, choices: ImportChoices) => Promise<PersistedView>; close: () => void }) {
  const [source, setSource] = useState('');
  const [review, setReview] = useState<ImportReview>();
  const [busy, setBusy] = useState(false);
  const [error, report] = useState('');
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    report('');
    try { await work(); }
    catch (problem) { report(operationError({ error: problem, fallback: 'Could not import the page.' })); }
    finally { setBusy(false); }
  };
  return <PageDialog title={t('Import page JSON')} close={close}>
    {review ? <ReviewChoices t={t} review={review} busy={busy} back={() => setReview(undefined)} apply={(form) => void run(async () => {
      const read = (keys: string[]) => Object.fromEntries(keys.map((key) => [key, String(form.get(key) ?? '')]));
      const page: PersistedView = await applyImport(review.token, {
        collections: read(review.collections.map(({ key }) => key)),
        references: read(review.dependencies.filter(({ needsMapping }) => needsMapping).map(({ key }) => key)),
      });
      close();
      openRoute(viewHash(page.id));
    })} /> : <BundleInput t={t} source={source} setSource={setSource} report={report} busy={busy}
      inspect={() => void run(async () => setReview(await reviewImport(source)))} />}
    {error && <p role="alert">{error}</p>}
    <footer><button type="button" className="difm-button" onClick={close}>{t('Cancel import')}</button></footer>
  </PageDialog>;
}
