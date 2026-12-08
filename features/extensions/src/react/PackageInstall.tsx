import type { PackageActions } from './ui-actions.ts';
import type { ExtensionUi } from './ui.ts';
import { useId, useRef, useState } from 'react';
import { InstallTabCard, InstallTabOption, ZipDropZone } from '@jini-ai/admin/shell/components/InstallTabCard/InstallTabCard';
import '@jini-ai/admin/shell/components/InstallTabCard/install-tab-card.css';
import { maxPackageBytes, type PackagePreview, type PluginFamily } from '@difm/contracts';
import { PluginCatalog } from './PluginCatalog.tsx';

type InstallState = { phase: 'idle' | 'busy' | 'error'; message?: string } | { phase: 'review'; preview: PackagePreview } | { phase: 'complete'; preview: PackagePreview };

function usePackageInstall({ bridge, family }: { bridge: PackageActions; family: PluginFamily }) {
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
    previewBundled: (id: string) => void run({ operation: async () => ({
      phase: 'review', preview: await bridge.previewBundled({ id }),
    }) }),
    install: ({ preview }: { preview: PackagePreview }) => void run({ operation: async () => {
      await bridge.runInstall({ token: preview.token });
      return { phase: 'complete', preview };
    } }),
  };
}

export function packageError({ error }: { error: unknown }) {
  if (!(error instanceof Error)) return 'The package operation could not finish.';
  return error.message.replace(/^Error invoking remote method '[^']+': (?:\w*Error: )?/, '');
}

export function PackageInstall({ ui, usePackageInstallHook = usePackageInstall, bridge, family }: { bridge: PackageActions; family: PluginFamily } & { ui: ExtensionUi; usePackageInstallHook?: typeof usePackageInstall }) {
  const { useT, useZipDrop } = ui;
  const t = useT();
  const titleId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const { state, preview, previewBundled, install, pending } = usePackageInstallHook({ bridge, family });
  const busy = state.phase === 'busy';
  const drop = useZipDrop({ onDropFiles: preview, isLocked: () => pending.current });
  return <InstallTabCard titleId={titleId} title={family === 'agent' ? t('Add an agent plugin') : t('Add a plugin')}
    lede={t('Review a package before installing or updating it. New plugins start disabled.')}>
    {family === 'agent' && <InstallTabOption><PluginCatalog ui={ui} bridge={bridge} busy={busy} preview={previewBundled} /></InstallTabOption>}
    <InstallTabOption>
      <ZipDropZone drop={drop} glyph={<ui.Glyph name="upload-cloud-2-line" />} title={t('Drop a .zip package here')}
        hint={t('Up to 32 MiB')} busy={busy} chooseLabel={t('Choose a file')} inputLabel={t('Upload a .zip')}
        chooseProps={{ className: 'difm-button' }} onChoose={() => inputRef.current?.click()} inputRef={inputRef} onFileChange={({ currentTarget }) => {
          const files = Array.from(currentTarget.files ?? []);
          currentTarget.value = '';
          if (files.length) preview({ files });
        }} />
      {busy && <p role="status">{t('Reading package…')}</p>}
      <InstallResult ui={ui} state={state} install={install} />
    </InstallTabOption>
  </InstallTabCard>;
}


function InstallResult({ ui, state, install }: { state: InstallState; install: (input: { preview: PackagePreview }) => void } & { ui: ExtensionUi }) {
  const { useT, usePluginText } = ui;
  const t = useT();
  const pluginText = usePluginText('preview' in state ? state.preview.i18n : undefined);
  return state.phase === 'review' ? <div className="jini-install-tab-review difm-package-review">
        <div><strong>{pluginText(state.preview.name)}</strong><p>{state.preview.id} · {t(state.preview.version)}</p></div>
        <button type="button" className="difm-button is-primary" onClick={() => install({ preview: state.preview })}>{state.preview.update ? t('Update plugin') : t('Install plugin')}</button>
      </div> : state.phase === 'complete' ? <p className="jini-install-tab-success" role="status">
        {t(state.preview.update ? '{name} updated.' : '{name} installed and switched off.', { name: pluginText(state.preview.name) })}
      </p> : state.message && <p className="jini-install-tab-alert" role="alert">{t(state.message)}</p>;
}
