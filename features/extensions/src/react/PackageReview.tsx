import type { ExtensionUi } from './ui.ts';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { PackageFilesModal } from '@jini-ai/admin/screens/plugins/PackageFilesModal';
import { noSkillFindings, skillFindingText } from '../core/skills-i18n.ts';
import type { ReviewedPreview } from '../core/package-review.ts';
import { useInspectorFocus } from './inspector-focus.ts';
import './package-inspector.css';

/**
 * Review a package before it is installed: the same read-only files modal the eye icon opens for installed plugins,
 * with Install (or Update) and Cancel in its header. New plugins install enabled.
 */
export function PackageReview({ ui, preview, busy, onInstall, onCancel, useFocusHook = useInspectorFocus }: {
  preview: ReviewedPreview; busy: boolean; onInstall: () => void; onCancel: () => void;
} & { ui: ExtensionUi; useFocusHook?: typeof useInspectorFocus }) {
  const { useT, usePluginText } = ui;
  const t = useT();
  const pluginText = usePluginText(preview.i18n);
  const wrapper = useFocusHook();
  const files = preview.files ?? [];
  const [path, setPath] = useState(() => files.find(({ relativePath }) => relativePath === 'plugin.json')?.relativePath ?? files[0]?.relativePath);
  const selected = files.find(({ relativePath }) => relativePath === path);
  const name = pluginText(preview.name);
  const installNotice = preview.update ? t('Installing replaces the current version. Your notes and data stay.') : t('New plugins start enabled.');
  const reviewNotice = preview.findings?.length ? preview.findings.map((finding) => t(skillFindingText[finding])).join(' ')
    : preview.findings && t(noSkillFindings);
  const dismiss = () => { if (!busy && !document.querySelector('dialog:modal')) onCancel(); };
  return createPortal(<div ref={wrapper} className="difm-package-review-modal"><PackageFilesModal title={t('Review {v1}', { v1: name })}
    subtitle={t('{id} · {version}', { id: preview.id, version: preview.version })} onClose={dismiss}
    headerExtras={<span className="difm-package-review-actions">
      <button type="button" className="difm-button" disabled={busy} onClick={onCancel}>{t('Cancel')}</button>
      <button type="button" className="difm-button is-primary" disabled={busy} onClick={onInstall}>
        {preview.update ? t('Update plugin') : t('Install plugin')}</button>
    </span>}
    listNotice={[installNotice, reviewNotice].filter(Boolean).join(' ')}
    handlePrefix={`${preview.family}-plugin-review-file`} t={t} onSelectFile={setPath} files={files}
    selectedFile={selected ? { ...selected, unavailableReason: selected.unavailableReason && t(selected.unavailableReason) } : null}
    status={{ role: 'status', text: t('This package contains no files.') }} /></div>, document.body);
}
