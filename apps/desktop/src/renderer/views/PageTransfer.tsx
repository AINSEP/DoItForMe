import { useT } from '@jini-ai/ui';
import { useState, type FormEvent } from 'react';
import type { ImportReview } from '../../contracts/page-transfer.ts';
import type { PersistedView, ViewTarget, ViewsBridge } from '../../contracts/views.ts';
import { describeError } from './live-data.ts';
import { PageDialog } from './PageDialog.tsx';
import { viewHash } from './routes.ts';

export async function downloadPage(bridge: ViewsBridge, page: ViewTarget) {
  const bundle = await bridge.request({ type: 'pageExport', id: page.id, revision: page.revision });
  const url = URL.createObjectURL(new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${bundle.draft.spec.title.replace(/[^\p{L}\p{N} _-]/gu, '_')}.difm-page.json`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

function ReviewChoices({ review, apply, back, busy }: {
  review: ImportReview; apply: (form: FormData) => void; back: () => void; busy: boolean;
}) {
  const t = useT();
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

function BundleInput({ source, setSource, inspect, report, busy }: {
  source: string; setSource: (value: string) => void; inspect: () => void; report: (message: string) => void; busy: boolean;
}) {
  const t = useT();
  return <form className="difm-block-settings" onSubmit={(event) => { event.preventDefault(); inspect(); }}>
    <label>{t('JSON file')} <input type="file" accept=".json,application/json" onChange={(event) => {
      const file = event.currentTarget.files?.[0];
      if (!file) return;
      if (file.size > 500_000) { report('Choose a JSON bundle under 500 KB.'); return; }
      void file.text().then((content) => { setSource(content); report(''); }).catch(() => report('Could not read the file.'));
    }} /></label>
    <label>{t('Page JSON')} <textarea required value={source} onChange={(event) => setSource(event.target.value)} maxLength={500_000} rows={10} spellCheck={false} /></label>
    <button type="submit" className="difm-button" disabled={busy}>{t('Review dependencies')}</button>
  </form>;
}

export function ImportPage({ bridge, close }: { bridge: ViewsBridge; close: () => void }) {
  const t = useT();
  const [source, setSource] = useState('');
  const [review, setReview] = useState<ImportReview>();
  const [busy, setBusy] = useState(false);
  const [error, report] = useState('');
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    report('');
    try { await work(); }
    catch (problem) { report(describeError(problem, 'Could not import the page.')); }
    finally { setBusy(false); }
  };
  return <PageDialog title={t('Import page JSON')} close={close}>
    {review ? <ReviewChoices review={review} busy={busy} back={() => setReview(undefined)} apply={(form) => void run(async () => {
      const read = (keys: string[]) => Object.fromEntries(keys.map((key) => [key, String(form.get(key) ?? '')]));
      const page: PersistedView = await bridge.request({ type: 'pageImport', token: review.token, choices: {
        collections: read(review.collections.map(({ key }) => key)),
        references: read(review.dependencies.filter(({ needsMapping }) => needsMapping).map(({ key }) => key)),
      } });
      close();
      location.hash = viewHash(page.id);
    })} /> : <BundleInput source={source} setSource={setSource} report={report} busy={busy}
      inspect={() => void run(async () => setReview(await bridge.request({ type: 'pageImportReview', source })))} />}
    {error && <p role="alert">{error}</p>}
    <footer><button type="button" className="difm-button" onClick={close}>{t('Cancel import')}</button></footer>
  </PageDialog>;
}
