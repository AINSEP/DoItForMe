import { useId, useRef, useState } from 'react';
import { InstallTabCard, InstallTabOption, ZipDropZone } from '@jini-ai/admin/shell/components/InstallTabCard/InstallTabCard';
import { useZipDrop } from '@jini-ai/admin/shell/components/InstallTabCard/use-zip-drop.hooks';
import '@jini-ai/admin/shell/components/InstallTabCard/install-tab-card.css';
import { applyToJobsPluginId, maxPackageBytes, type PackagePreview, type PluginBridge, type PluginFamily } from '../../contracts/plugins.ts';
import { Glyph } from '../components/ShellChrome.tsx';

type InstallState = { phase: 'idle' | 'busy' | 'error' | 'installed'; message?: string } | { phase: 'review'; preview: PackagePreview };

function usePackageInstall({ bridge, family }: { bridge: PluginBridge; family: PluginFamily }) {
  const [state, setState] = useState<InstallState>({ phase: 'idle' });
  const pending = useRef(false);
  async function run({ operation }: { operation: () => Promise<InstallState> }) {
    if (pending.current) return;
    pending.current = true;
    setState({ phase: 'busy' });
    try { setState(await operation()); }
    catch (error) { setState({ phase: 'error', message: packageError({ error }) }); }
    finally { pending.current = false; }
  }
  return {
    state, pending,
    preview: ({ files }: { files: File[] }) => void run({ operation: async () => {
      const [file] = files;
      if (files.length !== 1 || !file || !/\.zip$/i.test(file.name) || !file.size || file.size > maxPackageBytes) {
        throw new Error('Choose one ZIP package up to 32 MiB.');
      }
      const preview = await bridge.preview({ family, bytes: new Uint8Array(await file.arrayBuffer()) });
      return { phase: 'review', preview };
    } }),
    previewBundled: () => void run({ operation: async () => ({
      phase: 'review', preview: await bridge.previewBundled({ id: applyToJobsPluginId }),
    }) }),
    install: ({ preview }: { preview: PackagePreview }) => void run({ operation: async () => {
      await bridge.install({ token: preview.token });
      return { phase: 'installed', message: preview.update ? `${preview.name} updated.` : `${preview.name} installed and switched off.` };
    } }),
  };
}

export function packageError({ error }: { error: unknown }) {
  if (!(error instanceof Error)) return 'The package operation could not finish.';
  return error.message.replace(/^Error invoking remote method '[^']+': (?:\w*Error: )?/, '');
}

export function PackageInstall({ bridge, family }: { bridge: PluginBridge; family: PluginFamily }) {
  const titleId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const { state, preview, previewBundled, install, pending } = usePackageInstall({ bridge, family });
  const busy = state.phase === 'busy';
  const drop = useZipDrop({ onDropFiles: preview, isLocked: () => pending.current });
  return <InstallTabCard titleId={titleId} title={family === 'agent' ? 'Add an agent plugin' : 'Add a plugin'}
    lede="Review a package before installing or updating it. New plugins start disabled.">
    {family === 'agent' && <InstallTabOption>
      <div className="jini-install-tab-review difm-package-review">
        <div><strong>Apply to Jobs</strong><p>Screen roles, draft application materials, and track submissions.</p></div>
        <button type="button" className="difm-button" disabled={busy} onClick={previewBundled}>Review bundled plugin</button>
      </div>
    </InstallTabOption>}
    <InstallTabOption>
      <ZipDropZone drop={drop} glyph={<Glyph name="upload-cloud-2-line" />} title="Drop a .zip package here"
        hint="Up to 32 MiB" busy={busy} chooseLabel="Choose a file" inputLabel="Upload a .zip"
        chooseProps={{ className: 'difm-button' }} onChoose={() => inputRef.current?.click()} inputRef={inputRef} onFileChange={({ currentTarget }) => {
          const files = Array.from(currentTarget.files ?? []);
          currentTarget.value = '';
          if (files.length) preview({ files });
        }} />
      {busy && <p role="status">Reading package…</p>}
      {state.phase === 'review' ? <div className="jini-install-tab-review difm-package-review">
        <div><strong>{state.preview.name}</strong><p>{state.preview.id} · {state.preview.version}</p></div>
        <button type="button" className="difm-button is-primary" onClick={() => install({ preview: state.preview })}>{state.preview.update ? 'Update plugin' : 'Install plugin'}</button>
      </div> : state.message && <p className={state.phase === 'error' ? 'jini-install-tab-alert' : 'jini-install-tab-success'}
        role={state.phase === 'error' ? 'alert' : 'status'}>{state.message}</p>}
    </InstallTabOption>
  </InstallTabCard>;
}
