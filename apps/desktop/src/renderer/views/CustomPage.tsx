import { useEffect, useState, type FormEvent } from 'react';
import type { CatalogMatch, TemplateReview } from '../../contracts/plugin-ui.ts';
import type { PersistedView, ViewRequest, ViewSummary, ViewsBridge } from '../../contracts/views.ts';
import { PageHeading } from '../pages/PageLayout.tsx';
import { PluginPageAccess } from './PluginPageAccess.tsx';
import { ImportPage } from './PageTransfer.tsx';
import { PageDialog } from './PageDialog.tsx';
import { ViewCanvas } from './ViewCanvas.tsx';
import { describeError } from './live-data.ts';
import { viewHash } from './routes.ts';
import './views.css';

type Manage = Extract<ViewRequest, { type: 'pin' | 'rename' | 'duplicate' | 'reorder' | 'undoReorder' | 'trash' }>;
type Run = (input: Manage) => Promise<PersistedView | undefined>;

function useCustomRoute() {
  const read = () => new URLSearchParams(location.hash.split('?')[1]);
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const listener = () => setRoute(read());
    window.addEventListener('hashchange', listener);
    return () => window.removeEventListener('hashchange', listener);
  }, []);
  return route;
}

function PageRow({ page, run, busy, up, down }: { page: ViewSummary; run: Run; busy: boolean; up: boolean; down: boolean }) {
  const [renaming, setRenaming] = useState(false);
  const { id, revision, title, pinned } = page;
  const target = { id, revision };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next = String(new FormData(event.currentTarget).get('title') ?? '');
    void run({ type: 'rename', ...target, title: next }).then((updated) => { if (updated) setRenaming(false); });
  };
  if (page.trashed) return <li><strong>{title}</strong><button className="difm-button" disabled={busy} type="button"
    onClick={() => void run({ type: 'trash', ...target, trashed: false })}>Restore</button></li>;
  return <li>
    {renaming ? <form className="difm-view-controls" onSubmit={submit}>
      <input aria-label="Page title" name="title" defaultValue={title} maxLength={120} required autoFocus />
      <button className="difm-button" disabled={busy}>Save name</button>
      <button className="difm-button" type="button" onClick={() => setRenaming(false)}>Cancel</button>
    </form> : <a href={viewHash(id, pinned)}>{title}</a>}
    <div className="difm-view-controls">
      <button className="difm-button" type="button" disabled={busy}
        onClick={() => void run({ type: 'pin', ...target, pinned: !pinned })}>{pinned ? 'Unpin' : 'Pin'}</button>
      <button className="difm-button" type="button" disabled={busy || renaming} onClick={() => setRenaming(true)}>Rename</button>
      <button className="difm-button" type="button" disabled={busy} onClick={() => void run({ type: 'duplicate', ...target })}>Duplicate</button>
      <button className="difm-button" type="button" disabled={busy || !up} onClick={() => void run({ type: 'reorder', ...target, direction: 'up' })}>Move up</button>
      <button className="difm-button" type="button" disabled={busy || !down} onClick={() => void run({ type: 'reorder', ...target, direction: 'down' })}>Move down</button>
      <button className="difm-button" type="button" disabled={busy} onClick={() => void run({ type: 'trash', ...target, trashed: true })}>Trash</button>
    </div>
  </li>;
}

function SavedPageList({ bridge, pages, trashed }: { bridge: ViewsBridge; pages: ViewSummary[]; trashed: boolean }) {
  const [busy, setBusy] = useState(false);
  const [notice, report] = useState('');
  const [undo, setUndo] = useState<PersistedView>();
  const [move, setMove] = useState<PersistedView>();
  const run: Run = async (input) => {
    setBusy(true);
    report('');
    setMove(undefined);
    if (input.type !== 'trash') setUndo(undefined);
    try {
      const updated = await bridge.request(input);
      switch (input.type) {
        case 'trash':
          setUndo(updated.trashed ? updated : undefined);
          report(updated.trashed ? 'Page moved to Trash.' : 'Page restored.');
          break;
        case 'reorder':
          if (updated.revision !== input.revision) setMove(updated);
          report('Page order updated.');
          break;
        case 'undoReorder': report('Previous order restored.'); break;
        case 'duplicate': report('A copy was added to your saved pages.'); break;
      }
      return updated;
    } catch (error) { report(describeError(error, 'Could not update the page.')); }
    finally { setBusy(false); }
  };
  const pinCount = pages.filter(({ pinned }) => pinned).length;
  return <>
    {notice && <p role="status">{notice} {move && <button className="difm-button" type="button" disabled={busy}
      onClick={() => void run({ type: 'undoReorder', id: move.id, revision: move.revision })}>Undo move</button>} {undo && <button className="difm-button" type="button" disabled={busy}
      onClick={() => void run({ type: 'trash', id: undo.id, revision: undo.revision, trashed: false })}>Undo trash</button>}</p>}
    {pages.length ? <ul className="difm-custom-list">{pages.map((page, index) => <PageRow key={page.id} page={page}
      run={run} busy={busy} up={page.pinned && index > 0} down={page.pinned && index < pinCount - 1} />)}</ul>
      : <p>{trashed ? 'Trash is empty.' : 'Save a page from chat or add a template to get started.'}</p>}
  </>;
}

function CatalogList({ bridge }: { bridge: ViewsBridge }) {
  const [query, setQuery] = useState('');
  const [entries, setEntries] = useState<CatalogMatch[]>();
  const [error, report] = useState('');
  useEffect(() => {
    let active = true;
    const read = () => void bridge.request({ type: 'templateSearch', query }).then((matches) => {
      if (active) { setEntries(matches); report(''); }
    }).catch((problem: unknown) => { if (active) report(describeError(problem, 'Could not load templates.')); });
    const off = bridge.onChanged({ listener: read });
    read();
    return () => { active = false; off(); };
  }, [bridge, query]);
  return <section className="difm-template-catalog" aria-label="Template catalog">
    <label>Search templates <input type="search" value={query} onChange={(event) => setQuery(event.currentTarget.value)} /></label>
    {error && <p role="alert">{error}</p>}
    {entries?.length === 0 && <p>No matching templates or plugin pages.</p>}
    <ul className="difm-custom-list">{entries?.map((entry) => <li key={entry.qualifiedId}>
      <div><strong>{entry.title}</strong><p>{entry.description}</p>
        <small>{entry.kind === 'template' ? 'Editable template' : 'Plugin page'} · {entry.publisher} · {entry.version} · {entry.enabled ? 'Enabled' : 'Available'}</small>
      </div>
      <CatalogAction entry={entry} bridge={bridge} />
    </li>)}</ul>
  </section>;
}

function CatalogAction({ entry, bridge }: { entry: CatalogMatch; bridge: ViewsBridge }) {
  if (!entry.compatible) return <span>Requires a newer host</span>;
  if (entry.kind === 'template') return <a className="difm-button" href={`#/custom?template=${encodeURIComponent(entry.qualifiedId)}`}>Preview template</a>;
  if (entry.enabled && entry.trust === 'stub') return <a className="difm-button" href={`#/plugin/${entry.pluginId}/${entry.routeKey}`}>Open stub</a>;
  return <PluginPageAccess page={entry} bridge={bridge} />;
}

function ReviewContents({ review, bridge }: { review: TemplateReview; bridge: ViewsBridge }) {
  const view: PersistedView = { ...review.preview, id: review.token, revision: 1, publishedRevision: null,
    source: 'ai-composed', saved: false, pinned: false, pinOrder: 0, trashed: false, canUndo: false };
  return <>
    <div><h2>{review.entry.title}</h2><p>{review.entry.description}</p>
      <small>{review.entry.publisher} · {review.entry.version}{!review.entry.enabled && !review.blockers.length && ' · Adding this template enables its bundled UI package'}</small></div>
    <div className="difm-view-card">
      <strong>Layout preview</strong><ViewCanvas bridge={bridge} view={view} visible={false} fixture preview />
    </div>
    <p>Components · {review.components.join(', ')}</p>
    {review.entry.collections.map(({ id, title, fields }) => <section key={id}>
      <h3>Collection proposal · {title}</h3>
      <ul>{fields.map((field) => <li key={field.id}>{field.title} · {field.type}{field.required && ' · Required'}
        {field.options && ` · ${field.options.join(', ')}`}
        {field.default !== undefined && ` · Default ${JSON.stringify(field.default)}`}</li>)}</ul>
    </section>)}
    {review.blockers.map((blocker) => <p role="status" key={blocker}>{blocker}</p>)}
  </>;
}

function TemplateReviewPanel({ bridge, contribution }: { bridge: ViewsBridge; contribution: string }) {
  const [review, setReview] = useState<TemplateReview>();
  const [error, report] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    void bridge.request({ type: 'templateReview', contribution }).then((result) => {
      if (active) setReview(result);
    }).catch((problem: unknown) => { if (active) report(describeError(problem, 'Could not preview the template.')); });
    return () => { active = false; };
  }, [bridge, contribution]);
  const install = async (token: string) => {
    setBusy(true);
    report('');
    try { const page = await bridge.request({ type: 'templateInstall', token }); location.hash = viewHash(page.id, true); }
    catch (problem) { report(describeError(problem, 'Could not add the template.')); }
    finally { setBusy(false); }
  };
  return <section className="difm-template-catalog" aria-label="Template review">
    <a href="#/custom?catalog=1">Back to template catalog</a>
    {error && <p role="alert">{error}</p>}
    {!review && !error && <p role="status">Loading template…</p>}
    {review && <><ReviewContents review={review} bridge={bridge} />
      <button type="button" className="difm-button" disabled={busy || Boolean(review.blockers.length)}
        onClick={() => void install(review.token)}>Add to Custom</button></>}
  </section>;
}

export function CustomPage({ bridge, pages, error }: { bridge: ViewsBridge; pages: ViewSummary[]; error: string }) {
  const route = useCustomRoute();
  const contribution = route.get('template');
  const trashed = route.has('trash');
  const catalog = route.has('catalog');
  const [dialog, setDialog] = useState<'new' | 'import'>();
  const [trash, setTrash] = useState<ViewSummary[]>([]);
  const [trashError, reportTrash] = useState('');
  useEffect(() => {
    if (!trashed) return;
    let active = true;
    const read = () => void bridge.request({ type: 'list', trashed: true }).then((rows) => {
      if (active) { setTrash(rows); reportTrash(''); }
    }).catch((problem: unknown) => { if (active) reportTrash(describeError(problem, 'Could not load Trash.')); });
    const off = bridge.onChanged({ listener: read });
    read();
    return () => { active = false; off(); };
  }, [bridge, trashed]);
  return <section className="difm-views-page">
    <PageHeading title="Custom" actions={<div className="difm-view-controls">
      <button type="button" className="difm-button" onClick={() => setDialog('new')}>New page</button>
      <button type="button" className="difm-button" onClick={() => setDialog('import')}>Import JSON</button>
    </div>} />
    {dialog === 'new' && <NewPage bridge={bridge} close={() => setDialog(undefined)} />}
    {dialog === 'import' && <ImportPage bridge={bridge} close={() => setDialog(undefined)} />}
    <nav className="difm-view-controls" aria-label="Custom pages">
      <a href="#/custom" className="difm-button" aria-current={!catalog && !contribution && !trashed ? 'page' : undefined}>Saved pages</a>
      <a href="#/custom?catalog=1" className="difm-button" aria-current={catalog || contribution ? 'page' : undefined}>Template catalog</a>
      <a href="#/custom?trash=1" className="difm-button" aria-current={trashed ? 'page' : undefined}>Trash</a>
    </nav>
    <CustomContent bridge={bridge} pages={pages} error={trashed ? trashError : error}
      trash={trash} trashed={trashed} catalog={catalog} contribution={contribution} />
  </section>;
}

function CustomContent({ bridge, pages, error, trash, trashed, catalog, contribution }: {
  bridge: ViewsBridge; pages: ViewSummary[]; error: string; trash: ViewSummary[]; trashed: boolean; catalog: boolean; contribution: string | null;
}) {
  if (contribution) return <TemplateReviewPanel key={contribution} bridge={bridge} contribution={contribution} />;
  if (catalog) return <CatalogList bridge={bridge} />;
  return <>{error && <p role="alert">{error}</p>}<SavedPageList key={String(trashed)} bridge={bridge} pages={trashed ? trash : pages} trashed={trashed} /></>;
}

function NewPage({ bridge, close }: { bridge: ViewsBridge; close: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, report] = useState('');
  const create = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const title = String(new FormData(event.currentTarget).get('title') ?? '');
    setBusy(true);
    report('');
    try {
      const page = await bridge.request({ type: 'create', draft: {
        spec: { title, root: 'root', nodes: [{ id: 'root', component: 'Stack', props: {} }] }, bindings: [], params: {},
      } });
      close();
      location.hash = viewHash(page.id);
    } catch (problem) { report(describeError(problem, 'Could not create the page.')); }
    finally { setBusy(false); }
  };
  return <PageDialog title="New page" close={close}>
    <form className="difm-block-settings" onSubmit={(event) => void create(event)}>
      <label>Page title <input name="title" required maxLength={120} autoFocus /></label>
      {error && <p role="alert">{error}</p>}
      <div className="difm-view-controls"><button className="difm-button" disabled={busy}>Create page</button>
        <button className="difm-button" type="button" onClick={close}>Cancel</button></div>
    </form>
  </PageDialog>;
}
