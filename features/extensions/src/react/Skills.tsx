import type { ExtensionUi } from './ui.ts';
import { Icon } from '@jini-ai/ui';
import { SkillImport } from './SkillImport.tsx';
import { SkillGroups } from './skills/SkillGroups.tsx';
import { SkillLearning } from './skills/SkillLearning.tsx';
import { InstalledSkills } from './skills/InstalledSkills.tsx';

const addPlugin = '/agent-plugins?tab=add';

function SkillInventory({ ui }: { ui: ExtensionUi }) {
  const bridge = ui.readBridge()?.skills;
  const t = ui.useT();
  // Skills only come from agent plugins, so adding one is a link to that page and not a tab of its own.
  // An old ?tab=add address names no tab here and therefore opens Skills, where this is.
  const toolbar = <>
    <a className="difm-button difm-skill-add" href={`#${addPlugin}`}><ui.Glyph name="add-line" />{t('Add a skill')}</a>
    {ui.skillGroups && <SkillGroups ui={ui} actions={ui.skillGroups} />}
  </>;
  return <InstalledSkills ui={ui} toolbar={toolbar}>{bridge && <SkillLearning ui={ui} bridge={bridge} />}</InstalledSkills>;
}

export function Skills({ ui }: { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  const shared = { title: 'Skills', subtitle: 'Reusable instructions for your assistant.' };
  return <ui.InlinePageTabs route="skills" label={t('Skills sections')} tabs={[
    { id: 'skills', label: 'Skills', icon: <Icon name="document-marked" size={16} />, ...shared, panel: <SkillInventory ui={ui} /> },
    { id: 'import', label: 'Import from Hermes', icon: <ui.Glyph name="download-line" />,
      title: 'Import from Hermes', subtitle: 'Choose workflows to add to your assistant.', panel: <SkillImport ui={ui} /> },
  ]} />;
}
