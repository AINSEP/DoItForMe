import type { FilesUi } from './ui.js';
import { useT } from '@jini-ai/ui';
import { useState } from 'react';
import type { FilesActions } from './use-files.js';

export function LabelsEditor({ useTHook = useT, ui, tags = [], target, files, busy, run }: {
  tags?: string[]; target: { folderId: string } | { key: string }; files: FilesActions; busy: boolean;
  run: (work: () => Promise<string | void>) => void;
} & { useTHook?: typeof useT; ui: FilesUi }) {
  const { IconButton } = ui;
  const t = useTHook();
  const [label, setLabel] = useState('');
  return <div className="difm-folder-label-editor">
    {tags.length > 0 && <ul className="difm-folder-label-editor-list">
      {tags.map((name) => <li className="difm-folders-label" key={name} title={name}><span>{name}</span>
        <IconButton icon="close-line" label={t('Remove label {label}', { label: name })} disabled={busy}
          onClick={() => run(async () => { await files.run({ type: 'label-remove', target, label: name }); return t('Label removed.'); })} />
      </li>)}
    </ul>}
    <form onSubmit={(event) => {
      event.preventDefault();
      run(async () => {
        await files.run({ type: 'label-add', target, label });
        setLabel('');
        return t('Label added.');
      });
    }}>
      <label>{t('Label')}<input required value={label} maxLength={48} onChange={(event) => setLabel(event.target.value)} /></label>
      <button type="submit" className="difm-button" disabled={!label.trim() || busy}>{t('Add label')}</button>
    </form>
  </div>;
}
