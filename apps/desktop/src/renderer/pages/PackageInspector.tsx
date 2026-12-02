import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PackageFilesModal } from '@jini-ai/admin/screens/plugins/PackageFilesModal';
import type { InstalledPackage, PluginBridge } from '../../contracts/plugins.ts';
import { PluginData, PluginImprovements, PluginNotes, usePluginLayers } from './PluginLayerViews.tsx';
import { packageError } from './PackageInstall.tsx';
import { PluginControlSettings } from './agent-plugins/PluginControlSettings.tsx';
import './package-inspector.css';

function useInspectorFocus() {
  const wrapper = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const app = document.getElementById('root');
    const opener = document.activeElement;
    const previouslyInert = app?.inert ?? false;
    if (app) app.inert = true;
    wrapper.current?.querySelector<HTMLElement>('[data-preview-modal-close]')?.focus();
    return () => {
      if (app) app.inert = previouslyInert;
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);
  return wrapper;
}

export function PackageInspector({ bridge, plugin, onClose, onRemoved }: {
  bridge: PluginBridge; plugin: InstalledPackage; onClose: () => void; onRemoved: () => void;
}) {
  const wrapper = useInspectorFocus();
  const layerProps = { bridge, plugin, ...usePluginLayers({ bridge, plugin }) };
  const [file, setFile] = useState(() => plugin.files.includes('plugin.json') ? 'plugin.json' : plugin.files[0]);
  const [result, setResult] = useState<{ file: string; content: string | null; unavailableReason?: string }>();
  useEffect(() => {
    if (!file) return;
    let current = true;
    void bridge.file({ id: plugin.id, file }).then((content) => {
      if (current) setResult({ file, content });
    }).catch((error: unknown) => {
      if (current) setResult({ file, content: null, unavailableReason: packageError({ error }) });
    });
    return () => { current = false; };
  }, [bridge, file, plugin.id]);
  const selected = result?.file === file ? result : undefined;
  const controls = plugin.bundled && plugin.contributions?.scopedControls;
  return createPortal(<div ref={wrapper}><PackageFilesModal title={plugin.name} subtitle={`${plugin.id} · ${plugin.version}`} onClose={onClose}
    additionalViews={[
      ...(controls ? [{ id: 'settings', label: 'Settings', custom: <PluginControlSettings id={plugin.id} enabled={plugin.enabled}
        controls={controls} bridge={bridge} /> }] : []),
      { id: 'improvements', label: 'Local improvements', custom: <PluginImprovements {...layerProps} /> },
      { id: 'notes', label: 'Notes', custom: <PluginNotes {...layerProps} /> },
      { id: 'data', label: 'Data', custom: <PluginData {...layerProps} onClose={onClose} onRemoved={onRemoved} /> },
    ]}
    handlePrefix={`${plugin.family}-plugin-file`} t={(key) => key} onSelectFile={setFile}
    files={plugin.files.map((relativePath) => ({ relativePath, content: null }))}
    selectedFile={selected ? { ...selected, relativePath: selected.file } : null}
    status={{ role: 'status', text: file ? 'Reading file…' : 'This package contains no files.' }} /></div>, document.body);
}
