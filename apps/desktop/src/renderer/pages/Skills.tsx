import { usePluginText } from '../i18n/plugin-text.ts';
import type { InstalledPackage } from '../../contracts/plugins.ts';
import { useT } from '@jini-ai/ui';
import { Icon } from '@jini-ai/ui';
import { Glyph } from '../shared/IconButton.tsx';
import { readBridge } from '../bridge.ts';
import { InlinePageTabs } from './InlinePageTabs.tsx';
import { EmptyState } from '../shared/PageLayout.tsx';
import { SkillImport } from './SkillImport.tsx';
import { SkillLearning } from './skills/SkillLearning.tsx';
import { useInstalledPackages } from './PackageList.tsx';

const addPlugin = '/agent-plugins?tab=add';

function SkillRow({ plugin, skill }: { plugin: InstalledPackage; skill: InstalledPackage['skills'][number] }) {
  const t = usePluginText(plugin.i18n);
  return <li className="difm-skill-row"><strong>{t(skill.name)}</strong><small>{t(plugin.name)}</small></li>;
}

function InstalledSkills() {
  const t = useT();
  const bridge = readBridge({ win: window })?.plugins;
  const { packages, error } = useInstalledPackages({ bridge });
  const skills = packages?.filter(({ enabled }) => enabled).flatMap((plugin) => plugin.skills.map((skill) => ({ skill, plugin })));
  if (!bridge) return <div className="difm-card"><EmptyState title={t('Open Do It For Me in Electron to see installed skills')} /></div>;
  if (error) return <p role="alert">{t(error)}</p>;
  if (!skills) return <p role="status">{t('Loading skills…')}</p>;
  if (!skills.length) return <div className="difm-card"><EmptyState title={t('No skills from enabled plugins')}
    hint={t('Install and enable an agent plugin that contains skills.')} action={<a className="difm-button" href={`#${addPlugin}`}>{t('Add an agent plugin')}</a>} /></div>;
  return <ul className="difm-package-list">{skills.map(({ plugin, skill }) => <SkillRow key={`${plugin.id}/${skill.file}`} {...{ plugin, skill }} />)}</ul>;
}

function SkillInventory() {
  const bridge = readBridge({ win: window })?.skills;
  return <>{bridge && <SkillLearning bridge={bridge} />}<InstalledSkills /></>;
}

export function Skills() {
  const t = useT();
  const shared = { title: 'Skills', subtitle: 'Reusable instructions for your assistant.' };
  return <InlinePageTabs route="skills" label={t('Skills sections')} kicker={t('Add-ons')} tabs={[
    { id: 'skills', label: 'Skills', icon: <Icon name="document-marked" size={16} />, ...shared, panel: <SkillInventory /> },
    { id: 'import', label: 'Import from Hermes', icon: <Glyph name="download-line" />,
      title: 'Import from Hermes', subtitle: 'Choose workflows to add to your assistant.', panel: <SkillImport /> },
    { id: 'add', label: 'Add a skill', icon: <Glyph name="add-line" />, ...shared, panel: <div className="difm-card"><EmptyState title={t('Add skills through an agent plugin')}
      action={<a className="difm-button" href={`#${addPlugin}`}>{t('Add an agent plugin')}</a>} /></div> },
  ]} />;
}
