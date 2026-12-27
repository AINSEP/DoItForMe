import { operationError } from '@difm/contracts';
import type { PackageActions } from './ui-actions.ts';
import type { ExtensionUi } from './ui.ts';
import { useEffect, useState } from 'react';
import type { InstalledPackage, PluginLayers, PluginOverlay } from '@difm/contracts';

type Ports = { bridge: PackageActions; plugin: InstalledPackage };
type Change = (input: { operation: () => Promise<void> }) => void;

export function usePluginLayers({ bridge, plugin }: Ports) {
  const [layers, setLayers] = useState<PluginLayers>();
  const [noteDraft, setNoteDraft] = useState<string>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () => bridge.runLayers({ id: plugin.id });
  useEffect(() => {
    let active = true;
    void load().then((value) => { if (active) setLayers(value); }).catch((error: unknown) => {
      if (active) setError(operationError({ error, fallback: 'The package operation could not finish.' }));
    });
    return () => { active = false; };
  }, [bridge, plugin.id, plugin.version]);
  const change: Change = ({ operation }) => {
    setBusy(true);
    setError('');
    void operation().then(load).then(setLayers).catch((error: unknown) => setError(operationError({ error, fallback: 'The package operation could not finish.' }))).finally(() => setBusy(false));
  };
  const saveNote = () => {
    if (noteDraft === undefined) return;
    change({ operation: async () => {
      await bridge.runSaveNotes({ id: plugin.id, content: noteDraft });
      setNoteDraft((current) => current === noteDraft ? undefined : current);
    } });
  };
  const note = { value: noteDraft ?? layers?.notes ?? '', dirty: noteDraft !== undefined && noteDraft !== layers?.notes,
    edit: setNoteDraft, save: saveNote };
  return { layers, busy, error, change, note };
}

function LayerStatus({ ui, error, layers }: Pick<ReturnType<typeof usePluginLayers>, 'error' | 'layers'> & { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  if (error) return <p role="alert">{t(error)}</p>;
  if (!layers) return <p role="status">{t('Reading plugin layers…')}</p>;
  return null;
}

function OverlaySources({ ui, overlay }: { overlay: PluginOverlay } & { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  if (!overlay.conflict) return null;
  return <div className="difm-overlay-conflict">
    <p role="status">{overlay.upstream === null ? t('This file was removed upstream. Your local copy is retained.') : t('The upstream file changed. Your local improvement is still active.')}</p>
    <details><summary>{t('Original package')}</summary><pre>{overlay.base}</pre></details>
    {overlay.upstream !== null && <details><summary>{t('Current package')}</summary><pre>{overlay.upstream}</pre></details>}
  </div>;
}

function OverlayEditor({ ui, bridge, plugin, file, overlay, change, busy }: Ports & {
  file: string; overlay: PluginOverlay | undefined; change: Change; busy: boolean;
} & { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  const [upstream, setUpstream] = useState<string>();
  const [content, setContent] = useState<string>();
  const [error, setError] = useState('');
  useEffect(() => {
    if (overlay?.upstream === null) return;
    let active = true;
    void bridge.runFile({ id: plugin.id, file }).then((value) => { if (active) setUpstream(value); })
      .catch((error: unknown) => { if (active) setError(operationError({ error, fallback: 'The package operation could not finish.' })); });
    return () => { active = false; };
  }, [bridge, file, overlay?.upstream, plugin.id]);
  const value = content ?? overlay?.content ?? upstream ?? '';
  return <>
    {error && <p role="alert">{t(error)}</p>}
    {overlay && <OverlaySources ui={ui} overlay={overlay} />}
    <label>{t('Local text')}<textarea rows={12} maxLength={16000} value={value} onChange={(event) => setContent(event.target.value)} /></label>
    <OverlayActions ui={ui} value={value} upstream={upstream} overlay={overlay} busy={busy}
      onSave={(expectedUpstream) => change({ operation: async () => {
        await bridge.runSaveImprovement({ id: plugin.id, file, content: value, expectedUpstream });
        setContent(undefined);
      } })}
      onRemove={() => change({ operation: async () => {
        await bridge.runRemoveImprovement({ id: plugin.id, file });
        setContent(undefined);
      } })} />
  </>;
}

function OverlayActions({ ui, value, upstream, overlay, busy, onSave, onRemove }: {
  value: string; upstream: string | undefined; overlay: PluginOverlay | undefined; busy: boolean;
  onSave: (upstream: string) => void; onRemove: () => void;
} & { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  const canSave = upstream !== undefined && !!value.trim() && value.length <= 16000;
  return <div className="difm-page-actions difm-plugin-layer-actions">
    <button type="button" className="difm-button is-primary" disabled={busy || !canSave}
      onClick={() => { if (upstream !== undefined) onSave(upstream); }}>{t('Save improvement')}</button>
    {overlay && <button type="button" className="difm-button" disabled={busy} onClick={onRemove}>
      {overlay.upstream === null ? t('Delete local copy') : t('Use package version')}
    </button>}
  </div>;
}

type LayerState = ReturnType<typeof usePluginLayers>;
type LayerProps = Ports & LayerState;

export function PluginImprovements({ ui, bridge, plugin, layers, error, change, busy }: LayerProps & { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  const [selected, select] = useState('');
  const files = new Set([
    ...plugin.skills.map(({ file }) => file),
    ...plugin.files.filter((file) => /^(?:prompts|skills)\/.+\.(?:md|txt)$/i.test(file)),
    ...(layers?.overrides.map(({ file }) => file) ?? []),
  ]);
  const file = files.has(selected) ? selected : [...files][0];
  const overlay = layers?.overrides.find((entry) => entry.file === file);
  return <div className="difm-plugin-layer">
    <LayerStatus ui={ui} error={error} layers={layers} />
    {layers && (file ? <>
      <label>{t('Skill or prompt')}<select value={file} onChange={(event) => select(event.target.value)}>
        {[...files].map((path) => <option key={path} value={path}>{path}{layers.overrides.some((entry) => entry.file === path && entry.conflict) ? t('(conflict)') : ''}</option>)}
      </select></label>
      <OverlayEditor ui={ui} key={file} bridge={bridge} plugin={plugin} file={file} overlay={overlay} change={change} busy={busy} />
    </> : <p>{t('This package has no editable skills or prompts.')}</p>)}
  </div>;
}

export function PluginNotes({ ui, layers, error, busy, note }: LayerProps & { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  return <div className="difm-plugin-layer">
    <LayerStatus ui={ui} error={error} layers={layers} />
    {layers && <>
      <label>{t('Plugin notes')}<textarea rows={12} maxLength={16000} value={note.value} onChange={(event) => note.edit(event.target.value)} /></label>
      <div className="difm-page-actions difm-plugin-layer-actions">
        <button type="button" className="difm-button is-primary" disabled={busy || !note.dirty} onClick={note.save}>{t('Save notes')}</button>
      </div>
    </>}
  </div>;
}

export function PluginData({ ui, bridge, plugin, layers, error, change, busy, onClose, onRemoved }: LayerProps & {
  onClose: () => void; onRemoved: () => void;
} & { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  const [confirm, setConfirm] = useState<'purge' | 'remove'>();
  const [removeError, setRemoveError] = useState('');
  const [removing, setRemoving] = useState(false);
  const pending = busy || removing;
  const remove = () => {
    setRemoving(true);
    void bridge.runRemove({ id: plugin.id }).then(onRemoved).catch((error: unknown) => setRemoveError(operationError({ error, fallback: 'The package operation could not finish.' })))
      .finally(() => setRemoving(false));
  };
  return <div className="difm-plugin-layer">
    <LayerStatus ui={ui} error={error} layers={layers} />
    {layers && <DataRecords ui={ui} counts={layers.data} onClose={onClose} />}
    {removeError && <p role="alert">{t(removeError)}</p>}
    <div className="difm-page-actions difm-plugin-layer-actions">
      {!plugin.bundled && <button type="button" className="difm-button" disabled={pending} onClick={() => setConfirm('remove')}>{t('Uninstall plugin')}</button>}
      {!!layers?.data.some(({ count }) => count > 0) && <button type="button" className="difm-button" disabled={pending}
        onClick={() => setConfirm('purge')}>{t('Move task data to Trash')}</button>}
    </div>
    {confirm && <ConfirmDataAction ui={ui} action={confirm} busy={pending} error={confirm === 'remove' ? removeError : error}
      onCancel={() => { setConfirm(undefined); setRemoveError(''); }}
      onConfirm={confirm === 'remove' ? remove : () => change({ operation: async () => {
        await bridge.runPurge({ id: plugin.id });
        setConfirm(undefined);
      } })} />}
  </div>;
}

function ConfirmDataAction({ ui, action, busy, error, onCancel, onConfirm }: {
  action: 'remove' | 'purge'; busy: boolean; error: string; onCancel: () => void; onConfirm: () => void;
} & { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  const remove = action === 'remove';
  return <ui.WorkspaceConfirmation title={t(remove ? 'Uninstall plugin?' : 'Move task data to Trash?')}
    confirmLabel={t(remove ? 'Uninstall plugin' : 'Confirm move to Trash')} tone="default" pending={busy}
    onCancel={onCancel} onConfirm={onConfirm}
    body={<>
      <p>{t(remove ? 'This removes the plugin package and its connections. Your tasks, notes, and local improvements will be kept.'
        : 'Move this plugin’s tasks, drafts, activity, and scoped saved answers to Trash?')}</p>
      {error && <p role="alert">{t(error)}</p>}
    </>} />;
}

function DataRecords({ ui, counts, onClose }: { counts: PluginLayers['data']; onClose: () => void } & { ui: ExtensionUi }) {
  const { useFormats } = ui;
  const { t, number } = useFormats();
  if (!counts.length) return <p>{t('This plugin has no task data.')}</p>;
  return <ul>{counts.map(({ typeId, label, count, installed }) => <li key={typeId}>
    {installed ? <a href={`#/tasks-${typeId}`} onClick={onClose}>{label}</a> : label} · {t(count === 1 ? '{count} task' : '{count} tasks', { count: number(count) })}
  </li>)}</ul>;
}
