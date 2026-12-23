import { operationError } from '@difm/contracts';
import type { PackageActions } from './ui-actions.ts';
import type { ExtensionUi } from './ui.ts';
import { useId, useRef, useState, type DragEvent } from 'react';
import { InstallTabCard, InstallTabOption, ZipDropZone } from '@jini-ai/admin/shell/components/InstallTabCard/InstallTabCard';
import '@jini-ai/admin/shell/components/InstallTabCard/install-tab-card.css';
import { maxPackageBytes, type PluginFamily } from '@difm/contracts';
import type { ReviewedPreview } from '../core/package-review.ts';
import { PackageReview } from './PackageReview.tsx';
import { droppedFolder, packageFolderFiles, zipFolder, type FolderFile } from './folder-package.ts';

type InstallState = { phase: 'idle' | 'busy' | 'error'; message?: string } | { phase: 'review'; preview: ReviewedPreview; installing?: boolean } | { phase: 'complete'; preview: ReviewedPreview };

export function usePackageInstall({ bridge, family }: { bridge: PackageActions; family: PluginFamily }) {
  const [state, setState] = useState<InstallState>({ phase: 'idle' });
  const pending = useRef(false);
  async function run({ operation, keep }: { operation: () => Promise<InstallState>; keep?: InstallState }) {
    if (pending.current) return;
    pending.current = true;
    setState(keep ?? { phase: 'busy' });
    try { setState(await operation()); }
    catch (error) { setState({ phase: 'error', message: operationError({ error, fallback: 'The package operation could not finish.' }) }); }
    finally { pending.current = false; }
  }
  const upload = async (bytes: Uint8Array): Promise<InstallState> => ({ phase: 'review', preview: await bridge.preview({ family, bytes }) });
  return {
    state, pending, busy: state.phase === 'busy',
    preview: ({ files }: { files: File[] }) => void run({ operation: async () => {
      const [file] = files;
      if (files.length !== 1 || !file || !/\.zip$/i.test(file.name) || !file.size || file.size > maxPackageBytes) {
        throw new Error('Choose one ZIP package or one plugin folder, up to 32 MiB.');
      }
      return upload(new Uint8Array(await file.arrayBuffer()));
    } }),
    previewFolder: ({ files }: { files: FolderFile[] }) => void run({ operation: async () => {
      const packaged = packageFolderFiles(files);
      if (!packaged.length) throw new Error('Choose one ZIP package or one plugin folder, up to 32 MiB.');
      return upload(await zipFolder(packaged, { maxBytes: maxPackageBytes }));
    } }),
    previewBundled: (id: string) => void run({ operation: async () => ({
      phase: 'review', preview: await bridge.previewBundled({ id }),
    }) }),
    install: ({ preview }: { preview: ReviewedPreview }) => void run({ keep: { phase: 'review', preview, installing: true }, operation: async () => {
      await bridge.runInstall({ token: preview.token });
      return { phase: 'complete', preview };
    } }),
    cancel: () => { if (!pending.current) setState({ phase: 'idle' }); },
  };
}

export function packageError({ error }: { error: unknown }) {
  if (!(error instanceof Error)) return 'The package operation could not finish.';
  return error.message.replace(/^Error invoking remote method '[^']+': (?:\w*Error: )?/, '').replace(/^Cannot run operation [\w.]+\. /, '');
}

export function PackageInstall({ ui, usePackageInstallHook = usePackageInstall, bridge, family }: { bridge: PackageActions; family: PluginFamily } & { ui: ExtensionUi; usePackageInstallHook?: typeof usePackageInstall }) {
  const { useT, useZipDrop } = ui;
  const t = useT();
  const titleId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);
  const install = usePackageInstallHook({ bridge, family });
  const { busy, preview, previewFolder, pending } = install;
  const zipDrop = useZipDrop({ onDropFiles: preview, isLocked: () => pending.current });
  const drop = { ...zipDrop, onDrop: (event: DragEvent<HTMLElement>) => {
    const items = event.dataTransfer.items;
    const hasFolder = Array.from(items ?? []).some((item) => (item as DataTransferItem & { webkitGetAsEntry?: () => { isDirectory: boolean } | null })
      .webkitGetAsEntry?.()?.isDirectory);
    if (!hasFolder) return zipDrop.onDrop(event);
    event.preventDefault();
    zipDrop.onDragLeave();
    if (pending.current) return;
    void droppedFolder(items).then((files) => files && previewFolder({ files }));
  } };
  return <InstallTabCard titleId={titleId} title={family === 'agent' ? t('Add an agent plugin') : t('Add a plugin')}
    lede={t('Drop a plugin folder or .zip package. You review its files before anything is installed, and new plugins start enabled.')}>
    <InstallTabOption>
      <ZipDropZone drop={drop} glyph={<ui.Glyph name="upload-cloud-2-line" />} title={t('Drop a plugin folder or .zip package here')}
        hint={t('Up to 32 MiB')} busy={busy} chooseLabel={t('Choose a file')} inputLabel={t('Upload a .zip')}
        chooseProps={{ className: 'difm-button' }} onChoose={() => inputRef.current?.click()} inputRef={inputRef} onFileChange={({ currentTarget }) => {
          const files = Array.from(currentTarget.files ?? []);
          currentTarget.value = '';
          if (files.length) preview({ files });
        }}
        folder={{ label: t('Choose a folder'), inputLabel: t('Upload a plugin folder'), inputRef: folderRef, chooseProps: { className: 'difm-button' },
          onChoose: () => folderRef.current?.click(), onFilesChange: ({ currentTarget }) => {
            const files = Array.from(currentTarget.files ?? []).map((file) => ({ path: file.webkitRelativePath || file.name, file }));
            currentTarget.value = '';
            if (files.length) previewFolder({ files });
          } }} />
      {busy && <p role="status">{t('Reading package…')}</p>}
      <InstallOutcome ui={ui} install={install} />
    </InstallTabOption>
  </InstallTabCard>;
}

/** The review modal while a package is staged, then a one-line result. Shared by Add a plugin and Downloaded. */
export function InstallOutcome({ ui, install }: { install: ReturnType<typeof usePackageInstall> } & { ui: ExtensionUi }) {
  const { useT, usePluginText } = ui;
  const t = useT();
  const { state } = install;
  const pluginText = usePluginText('preview' in state ? state.preview.i18n : undefined);
  if (state.phase === 'review') return <PackageReview ui={ui} preview={state.preview} busy={state.installing === true}
    onInstall={() => install.install({ preview: state.preview })} onCancel={install.cancel} />;
  if (state.phase === 'complete') return <p className="jini-install-tab-success" role="status">
    {t(state.preview.update ? '{name} updated.' : '{name} installed and enabled.', { name: pluginText(state.preview.name) })}
  </p>;
  return state.phase === 'error' && state.message ? <p className="jini-install-tab-alert" role="alert">{t(state.message)}</p> : null;
}
