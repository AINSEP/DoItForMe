import { openRoute, readRoute } from '@difm/contracts/route-location';
import { operationError } from '@difm/contracts';
import { useId, useState, type ComponentType, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { viewHash, viewIdFromHash, type PersistedView, type ViewDraft, type ViewSummary, type ViewTarget, type ViewsBridge } from '@difm/contracts';
import { hasEditablePageParameters } from './PageParameterFields.tsx';
import { TemplateUpgrade } from './TemplateUpgrade.tsx';
import { viewSamples } from '../../core/views/samples.ts';
import type { Translate } from '../types.ts';

export type ViewsUi = {
  t: Translate;
  commands: {
    create: (draft: ViewDraft) => Promise<PersistedView>;
    edit: (input: ViewTarget & { draft: ViewDraft }) => Promise<PersistedView>;
    save: (target: ViewTarget) => Promise<PersistedView>;
    undo: (target: ViewTarget) => Promise<PersistedView>;
    restore: (target: ViewTarget) => Promise<PersistedView>;
    pin: (input: ViewTarget & { pinned: boolean }) => Promise<PersistedView>;
    download: (target: ViewTarget) => Promise<void>;
    upgrade: React.ComponentProps<typeof TemplateUpgrade>['upgrade'];
    trash: (target: ViewTarget) => Promise<PersistedView>;
    loadSample: (sample: string) => Promise<{ id: string }>;
  };
  PageHeading: ComponentType<{ title: string; description?: string; actions?: ReactNode }>;
  Glyph: ComponentType<{ name: string }>;
  TabBar: ComponentType<{ tabs: { id: string; label: string; icon: ReactNode }[]; active: string; group: string; label: string; select: (id: string) => void }>;
  TabPanel: ComponentType<{ group: string; active: string; children: ReactNode }>;
  EmptyState: ComponentType<{ title: string; hint: string }>;
  IconButton: ComponentType<{ className: string; icon: string; label: string; disabled: boolean; onClick: () => void }>;
  ViewEditor: ComponentType<{ view?: PersistedView; settingsOnly?: boolean; onClose: () => void; onSave: (draft: ViewDraft, revision?: number) => Promise<void> }>;
  CanvasEditor: ComponentType<{ bridge: ViewsBridge; view: PersistedView; close: () => void; save: (draft: ViewDraft, revision: number) => Promise<void> }>;
  ViewCanvas: ComponentType<{ bridge: ViewsBridge; view: PersistedView; visible: boolean }>;
  useView(bridge: ViewsBridge, id: string, includeTrash: boolean): {
    view?: PersistedView; error: string; retry: () => void; setView: Dispatch<SetStateAction<PersistedView | undefined>>;
  };
};

/** Opened from Views it returns to the saved list; opened from the sidebar it returns to all saved pages. */
function BackLink({ back, t }: { back?: Section; t: Translate }) {
  if (back === 'saved') return <a href={sectionHash.saved}>{t('Back to saved views')}</a>;
  return back ? null : <a href="/custom">{t('All saved pages')}</a>;
}

function ViewWorkspace({ bridge, id, ui, back }: { bridge: ViewsBridge; id: string; ui: ViewsUi; back?: Section }) {
  const { t, PageHeading, CanvasEditor, ViewCanvas, ViewEditor, commands } = ui;
  const { view, error, setView, retry } = ui.useView(bridge, id, true);
  const [editor, openEditor] = useState<'canvas' | 'settings' | undefined>(() =>
    new URLSearchParams(readRoute().split('?')[1]).has('edit') ? 'canvas' : undefined);
  const [status, report] = useState('');
  const [working, setWorking] = useState(false);
  if (error) return <><p role="alert">{t(error)}</p>
    <button type="button" className="difm-button" onClick={retry}>{t('Retry')}</button></>;
  if (!view) return <p role="status">{t('Loading view…')}</p>;
  const target = { id, revision: view.revision };
  const disabled = Boolean(editor) || working;
  const pin = async (current: PersistedView) => {
    const updated = await commands.pin({ ...target, pinned: !current.pinned });
    openRoute(viewHash(id, updated.pinned));
    return updated;
  };
  const change = async (perform: () => Promise<PersistedView>) => {
    setWorking(true);
    report('');
    try { setView(await perform()); }
    catch (problem) { report(operationError({ error: problem, fallback: 'Could not update the view.' })); }
    finally { setWorking(false); }
  };
  const close = () => openEditor(undefined);
  const save = async (draft: ViewDraft, revision = view.revision) => {
    setView(await commands.edit({ id, revision, draft }));
    close();
  };
  if (view.trashed) return <TrashedPage ui={ui} view={view} status={status} working={working}
    restore={() => void change(() => commands.restore(target))} />;
  return <section className="difm-views-page">
    <BackLink back={back} t={t} />
    <PageHeading title={view.spec.title} actions={<WorkspaceControls ui={ui} view={view} disabled={disabled}
      edit={() => openEditor('canvas')} settings={() => openEditor('settings')}
      undo={() => void change(() => commands.undo(target))}
      pin={() => void change(() => pin(view))}
      save={() => void change(() => commands.save(target))}
      download={() => {
        report('');
        void commands.download(target).catch((problem) => report(operationError({ error: problem, fallback: 'Could not export the page.' })));
      }} />} />
    {status && <p role="alert">{t(status)}</p>}
    {!view.saved && <p className="difm-views-hint" role="note">{t('This is an unsaved copy. Change it with Edit canvas, then Save to Views to keep it.')}</p>}
    {!editor && <TemplateUpgrade t={t} upgrade={commands.upgrade} view={view} onUpdate={setView} />}
    {editor === 'settings' && <ViewEditor view={view} settingsOnly onClose={close} onSave={save} />}
    {editor === 'canvas' ? <CanvasEditor bridge={bridge} view={view} close={close} save={save} />
      : <ViewCanvas bridge={bridge} view={view} visible />}
  </section>;
}

function TrashedPage({ view, status, working, restore, ui }: { view: PersistedView; status: string; working: boolean; restore: () => void; ui: ViewsUi }) {
  const { t, PageHeading } = ui;
  return <section className="difm-views-page">
    <PageHeading title={view.spec.title} />
    <p>{t('This page is in Trash.')}</p>
    <button className="difm-button" type="button" disabled={working} onClick={restore}>{t('Restore page')}</button>
    {status && <p role="alert">{t(status)}</p>}
  </section>;
}

function WorkspaceControls({ ui, view, disabled, edit, settings, undo, pin, save, download }: {
  ui: ViewsUi; view: PersistedView; disabled: boolean; edit: () => void; settings: () => void;
  undo: () => void; pin: () => void; save: () => void; download: () => void;
}) {
  const { t, IconButton } = ui;
  return <div className="difm-view-controls">
    {hasEditablePageParameters(view.params) && <IconButton className="difm-icon-button" icon="settings-3-line" label={t('Page settings')}
      disabled={disabled} onClick={settings} />}
    <button type="button" className="difm-button" disabled={disabled} onClick={edit}>{t('Edit canvas')}</button>
    <button type="button" className="difm-button" disabled={disabled || !view.canUndo} onClick={undo}>{t('Undo edit')}</button>
    <button type="button" className="difm-button" disabled={disabled} onClick={pin}>{view.pinned ? t('Unpin') : t('Pin to Custom')}</button>
    {!view.saved && <button type="button" className="difm-button" disabled={disabled} onClick={save}>{t('Save to Views')}</button>}
    <button type="button" className="difm-button" disabled={disabled || !view.saved} onClick={download}>{t('Export JSON')}</button>
  </div>;
}

type Section = 'new' | 'saved' | 'samples';
const sectionHash: Record<Section, string> = { new: '/views?tab=new', saved: '/views?tab=saved', samples: '/views?tab=samples' };
const draftHash = (id: string) => `/views?tab=new&view=${encodeURIComponent(id)}`;

/** A view link without a tab opens in Saved; a loaded sample or a new draft opens in New. */
function activeSection(query: URLSearchParams): Section {
  const tab = query.get('tab');
  return tab === 'new' || tab === 'samples' ? tab : 'saved';
}

function NewView({ ui }: { ui: ViewsUi }) {
  const { t, ViewEditor, Glyph, commands } = ui;
  const [creating, setCreating] = useState(false);
  return <div className="difm-views-start">
    <p>{t('Start from a blank view, or copy a sample and change it.')}</p>
    <div className="difm-views-start-actions">
      <button type="button" className="difm-button is-primary" aria-disabled={creating} onClick={() => { if (!creating) setCreating(true); }}>
        <Glyph name="add-line" />{t('Start a blank view')}</button>
      <a className="difm-button" href={sectionHash.samples}><Glyph name="layout-grid-line" />{t('Browse samples')}</a>
    </div>
    {creating && <ViewEditor onClose={() => setCreating(false)} onSave={async (draft) => {
      const { id } = await commands.create(draft);
      setCreating(false);
      openRoute(draftHash(id));
    }} />}
  </div>;
}

type SavedList = { views: ViewSummary[]; error: string; retry?: () => void };

function SavedViews({ views, error, retry, ui }: SavedList & { ui: ViewsUi }) {
  const { t, IconButton, EmptyState, Glyph, commands } = ui;
  const [trashed, setTrashed] = useState<PersistedView>();
  const [status, report] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (perform: () => Promise<PersistedView | undefined>) => {
    setBusy(true);
    report('');
    try { setTrashed(await perform()); }
    catch (problem) { report(operationError({ error: problem, fallback: 'Could not update the view.' })); }
    finally { setBusy(false); }
  };
  return <div className="difm-views-saved">
    {(error || status) && <p role="alert">{t(error || status)}</p>}
    {error && <button type="button" className="difm-button" onClick={retry}>{t('Retry')}</button>}
    {views.length ? <ul className="difm-view-list">{views.map(({ id, title, pinned, revision }) => <li key={id}>
      <a href={viewHash(id, pinned)}>{title}</a>{pinned && <span className="difm-view-badge">{t('Pinned')}</span>}
      <IconButton className="difm-button is-ghost" icon="delete-bin-line" label={t('Move to Trash')} disabled={busy}
        onClick={() => void run(() => commands.trash({ id, revision }))} />
    </li>)}</ul> : !error && <div className="difm-views-empty">
      <EmptyState title={t('No saved views yet')} hint={t('Copy a sample, build one in New, or ask the assistant to make one.')} />
      <a className="difm-button" href={sectionHash.samples}><Glyph name="layout-grid-line" />{t('Browse samples')}</a>
    </div>}
    {trashed && <div className="difm-views-toast" role="status">{t('View moved to Trash.')}
      <button type="button" className="difm-button" disabled={busy}
        onClick={() => void run(async () => { await commands.restore({ id: trashed.id, revision: trashed.revision }); return undefined; })}>{t('Undo')}</button>
    </div>}
  </div>;
}

function ViewSamples({ ui }: { ui: ViewsUi }) {
  const { t, Glyph, commands } = ui;
  const [loading, setLoading] = useState('');
  const [status, report] = useState('');
  const load = async (sample: string) => {
    setLoading(sample);
    report('');
    try { openRoute(draftHash((await commands.loadSample(sample)).id)); }
    catch (problem) { report(operationError({ error: problem, fallback: 'Could not copy this sample.' })); }
    finally { setLoading(''); }
  };
  return <div className="difm-views-samples">
    <p>{t('Ready-made examples. Using one makes your own copy in New; the sample stays as it is.')}</p>
    {status && <p role="alert">{t(status)}</p>}
    <ul className="difm-view-sample-list">{viewSamples.map(({ id, title, purpose }) => <li key={id} className="difm-view-sample">
      <div><strong>{t(title)}</strong><p>{t(purpose)}</p></div>
      <button type="button" className="difm-button" disabled={Boolean(loading)} onClick={() => void load(id)}>
        <Glyph name="file-copy-line" />{t('Use this sample')}</button>
    </li>)}</ul>
  </div>;
}

function ViewsHome({ bridge, saved, ui, hash }: { bridge: ViewsBridge; saved: SavedList; ui: ViewsUi; hash: string }) {
  const { t, PageHeading, TabBar, TabPanel, Glyph } = ui;
  const group = useId();
  const query = new URLSearchParams(hash.split('?')[1]);
  const active = activeSection(query);
  const open = viewIdFromHash(hash) ?? '';
  const sections = [
    { id: 'new', label: t('New'), icon: <Glyph name="add-line" /> },
    { id: 'saved', label: t('Saved'), icon: <Glyph name="bookmark-line" /> },
    { id: 'samples', label: t('Samples'), icon: <Glyph name="layout-grid-line" /> },
  ];
  return <section className="difm-page difm-views-home">
    <PageHeading title={t('Views')}
      description={t('A view is a page built from your live app data, like open tasks or today’s calendar, that you can save and pin to the sidebar.')} />
    <TabBar tabs={sections} active={active} group={group} label={t('Views sections')}
      select={(id) => { if (id !== active || open) openRoute(sectionHash[id as Section]); }} />
    <TabPanel group={group} active={active}>
      {open && active !== 'samples' ? <ViewWorkspace ui={ui} key={open} bridge={bridge} id={open} back={active} />
        : active === 'new' ? <NewView ui={ui} />
        : active === 'saved' ? <SavedViews ui={ui} {...saved} /> : <ViewSamples ui={ui} />}
    </TabPanel>
  </section>;
}

/** Pinned pages render bare; the Views page itself has New | Saved | Samples tabs. */
export function ViewsPage({ bridge, saved, pinnedId, hash, ui }: {
  bridge?: ViewsBridge; saved: SavedList; pinnedId?: string; hash: string; ui: ViewsUi;
}) {
  if (!bridge) return <p role="status">{ui.t('Views are unavailable.')}</p>;
  return pinnedId ? <ViewWorkspace ui={ui} key={pinnedId} bridge={bridge} id={pinnedId} />
    : <ViewsHome ui={ui} bridge={bridge} saved={saved} hash={hash} />;
}
