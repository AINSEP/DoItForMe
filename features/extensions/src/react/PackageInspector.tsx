import type { PackageActions } from './ui-actions.ts';
import type { ExtensionUi } from './ui.ts';
import { useEffect, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { resolveTabBarKeyTarget } from '@jini-ai/ui/tab-strip';
import { PackageFilesModal } from '@jini-ai/admin/screens/plugins/PackageFilesModal';
import { operationError, type InstalledPackage } from '@difm/contracts';
import { PluginData, PluginImprovements, PluginNotes, usePluginLayers } from './PluginLayerViews.tsx';
import { PluginControlSettings } from './agent-plugins/PluginControlSettings.tsx';
import { useInspectorFocus } from './inspector-focus.ts';
import { packageSetupText } from './package-setup.ts';
import './package-inspector.css';

export function usePackageFile({ bridge, id, files, initialFile }: { bridge: PackageActions; id: string; files: readonly string[]; initialFile?: string }) {
  const [file, setFile] = useState(() => initialFile ?? (files.includes('plugin.json') ? 'plugin.json' : files[0]));
  const [result, setResult] = useState<{ file: string; content: string | null; unavailableReason?: string }>();
  useEffect(() => {
    if (!file) return;
    let current = true;
    void bridge.runFile({ id: id, file }).then((content) => {
      if (current) setResult({ file, content });
    }).catch((error: unknown) => {
      if (current) setResult({ file, content: null, unavailableReason: operationError({ error, fallback: 'The package operation could not finish.' }) });
    });
    return () => { current = false; };
  }, [bridge, file, id]);
  const selected = result?.file === file ? result : undefined;
  return { file, setFile, selected };
}

export function PackageFileFrame({ wrapper, children, singleFile }: {
  wrapper: RefObject<HTMLDivElement | null>; children: ReactNode; singleFile?: boolean;
}) {
  return createPortal(<div ref={wrapper} className={singleFile ? 'difm-package-single-file' : undefined}
    onKeyDown={movePreviewTab}>{children}</div>, document.body);
}

export function PackageInspector({ ui, useInspectorFocusHook = useInspectorFocus, usePluginLayersHook = usePluginLayers, usePackageFileHook = usePackageFile, bridge, plugin, onClose, onRemoved }: {
  bridge: PackageActions; plugin: InstalledPackage; onClose: () => void; onRemoved: () => void;
} & { ui: ExtensionUi; useInspectorFocusHook?: typeof useInspectorFocus; usePluginLayersHook?: typeof usePluginLayers; usePackageFileHook?: typeof usePackageFile }) {
  const { useT, usePluginText } = ui;
  const t = useT();
  const pluginText = usePluginText(plugin.i18n);
  const wrapper = useInspectorFocusHook();
  const dismiss = () => { if (!document.querySelector('dialog:modal')) onClose(); };
  const layerProps = { bridge, plugin, ...usePluginLayersHook({ bridge, plugin }) };
  const { file, setFile, selected } = usePackageFileHook({ bridge, id: plugin.id, files: plugin.files });
  const controls = plugin.bundled && plugin.contributions?.scopedControls;
  return <PackageFileFrame wrapper={wrapper}><PackageFilesModal title={pluginText(plugin.name)} subtitle={t('{id} · {version}', { id: plugin.id, version: plugin.version })} onClose={dismiss}
    listNotice={packageSetupText(plugin, t, pluginText)}
    additionalViews={[
      ...(controls ? [{ id: 'settings', label: t('Settings'), custom: <PluginControlSettings ui={ui} id={plugin.id} enabled={plugin.enabled}
        controls={controls} bridge={bridge} /> }] : []),
      { id: 'improvements', label: t('Local improvements'), custom: <PluginImprovements ui={ui} {...layerProps} /> },
      { id: 'notes', label: t('Notes'), custom: <PluginNotes ui={ui} {...layerProps} /> },
      { id: 'data', label: t('Data'), custom: <PluginData ui={ui} {...layerProps} onClose={onClose} onRemoved={onRemoved} /> },
    ]}
    handlePrefix={`${plugin.family}-plugin-file`} t={t} onSelectFile={setFile}
    files={plugin.files.map((relativePath) => ({ relativePath, content: null }))}
    selectedFile={selected ? { ...selected, relativePath: selected.file, unavailableReason: selected.unavailableReason && t(selected.unavailableReason) } : null}
    status={{ role: 'status', text: t(file ? 'Reading file…' : 'This package contains no files.') }} /></PackageFileFrame>;
}

function movePreviewTab(event: KeyboardEvent<HTMLDivElement>) {
  if (!(event.target instanceof HTMLButtonElement)) return;
  const list = event.target.closest('[data-preview-modal-tabs]');
  if (!list) return;
  const tabs = [...list.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  const items = tabs.map((tab, index) => ({ id: String(index), label: tab.textContent ?? '' }));
  const index = resolveTabBarKeyTarget({ tabs: items, activeId: String(tabs.indexOf(event.target)), key: event.key });
  if (index === null) return;
  const next = tabs[index];
  if (!next) return;
  event.preventDefault();
  next.focus();
  next.click();
}
