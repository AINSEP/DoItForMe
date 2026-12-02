import { Icon } from '@jini-ai/ui';
import { Glyph } from '../components/ShellChrome.tsx';
import { readBridge } from '../bridge.ts';
import { InlinePageTabs } from './InlinePageTabs.tsx';
import { EmptyState } from './PageLayout.tsx';
import { SkillImport } from './SkillImport.tsx';
import { SkillLearning } from './skills/SkillLearning.tsx';
import { useInstalledPackages } from './PackageList.tsx';

const addPlugin = '/agent-plugins?tab=add';

function InstalledSkills() {
  const bridge = readBridge({ win: window })?.plugins;
  const { packages, error } = useInstalledPackages({ bridge });
  const skills = packages?.filter(({ enabled }) => enabled).flatMap((plugin) => plugin.skills.map((skill) => ({ skill, plugin })));
  if (!bridge) return <div className="difm-card"><EmptyState title="Open Do It For Me in Electron to see installed skills" /></div>;
  if (error) return <p role="alert">{error}</p>;
  if (!skills) return <p role="status">Loading skills…</p>;
  if (!skills.length) return <div className="difm-card"><EmptyState title="No skills from enabled plugins"
    hint="Install and enable an agent plugin that contains skills." action={<a className="difm-button" href={`#${addPlugin}`}>Add an agent plugin</a>} /></div>;
  return <ul className="difm-package-list">{skills.map(({ plugin, skill }) => <li className="difm-skill-row" key={`${plugin.id}/${skill.file}`}>
    <strong>{skill.name}</strong><small>{plugin.name}</small>
  </li>)}</ul>;
}

function SkillInventory() {
  const bridge = readBridge({ win: window })?.skills;
  return <>{bridge && <SkillLearning bridge={bridge} />}<InstalledSkills /></>;
}

export function Skills() {
  const shared = { title: 'Skills', subtitle: 'Reusable instructions for your assistant.' };
  return <InlinePageTabs route="skills" label="Skills sections" kicker="Add-ons" tabs={[
    { id: 'skills', label: 'Skills', icon: <Icon name="document-marked" size={16} />, ...shared, panel: <SkillInventory /> },
    { id: 'import', label: 'Import from Hermes', icon: <Glyph name="download-line" />,
      title: 'Import from Hermes', subtitle: 'Choose workflows to add to your assistant.', panel: <SkillImport /> },
    { id: 'add', label: 'Add a skill', icon: <Glyph name="add-line" />, ...shared, panel: <div className="difm-card"><EmptyState title="Add skills through an agent plugin"
      action={<a className="difm-button" href={`#${addPlugin}`}>Add an agent plugin</a>} /></div> },
  ]} />;
}
