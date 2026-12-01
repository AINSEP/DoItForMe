import { useRef, useState } from 'react';
import { Icon } from '@jini-ai/ui';
import { InstallTabCard, InstallTabFieldRow, InstallTabOption } from '@jini-ai/admin/shell/components/InstallTabCard/InstallTabCard';
import { InlinePageTabs } from './InlinePageTabs.tsx';
import { EmptyState } from './PageLayout.tsx';

function SkillSources() {
  const [preview, setPreview] = useState('');
  const files = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);

  function previewFiles({ picked }: { picked: FileList | null }) {
    const count = picked?.length ?? 0;
    if (count > 0) setPreview(`${count} ${count === 1 ? 'file' : 'files'} selected for preview.`);
  }

  return (
    <InstallTabCard titleId="difm-skill-install-title" title="Add a skill">
      <InstallTabOption>
        <InstallTabFieldRow inputId="difm-skill-url" type="url" label="GitHub URL"
          placeholder="https://github.com/owner/skill" inputProps={{ name: 'url', required: true }}
          action={{ label: 'Preview GitHub skill', primary: true }} actionProps={{ className: 'difm-button is-primary' }}
          onSubmit={(event) => { event.preventDefault(); setPreview('GitHub skill installation is unavailable in this preview.'); }} />
        <div className="difm-skill-uploads">
          <button className="difm-button" type="button" onClick={() => files.current?.click()}>Upload files</button>
          <button className="difm-button" type="button" onClick={() => folder.current?.click()}>Upload folder</button>
        </div>
        <input ref={files} type="file" multiple hidden onChange={(event) => previewFiles({ picked: event.currentTarget.files })} />
        <input ref={folder} type="file" multiple hidden webkitdirectory="" onChange={(event) => previewFiles({ picked: event.currentTarget.files })} />
        {preview && <p className="difm-package-note" role="status">{preview}</p>}
      </InstallTabOption>
    </InstallTabCard>
  );
}

export function Skills() {
  const shared = { title: 'Skills', subtitle: 'Reusable instructions for your assistant.' };
  return (
    <>
      <InlinePageTabs route="skills" label="Skills sections" kicker="Add-ons" tabs={[
        { id: 'skills', label: 'Skills', icon: <Icon name="document-marked" size={16} />, ...shared,
          panel: <div className="difm-card difm-skills-empty"><EmptyState title="No skills installed yet"
            hint="Add a GitHub skill or upload files to get started."
            action={<a className="difm-button is-primary" href="#/skills?tab=add">Add a skill</a>} /></div> },
        { id: 'add', label: 'Add a skill', ...shared, panel: <SkillSources /> },
      ]} />
      <p className="difm-package-note difm-skills-hint">Skills are portable instructions for agents such as Codex.</p>
    </>
  );
}
