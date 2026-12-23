import type { ExtensionUi } from './ui.ts';
import type { InstalledPackage } from '@difm/contracts';
import { Icon } from '@jini-ai/ui';
import { SkillImport } from './SkillImport.tsx';
import { SkillGroups } from './skills/SkillGroups.tsx';
import { SkillLearning } from './skills/SkillLearning.tsx';
import { useInstalledPackages } from './PackageList.tsx';

const addPlugin = '/agent-plugins?tab=add';

function SkillRow({ ui, plugin, skill }: { plugin: InstalledPackage; skill: InstalledPackage['skills'][number] } & { ui: ExtensionUi }) {
  const { usePluginText } = ui;
  const t = usePluginText(plugin.i18n);
  return <li className="difm-skill-row"><strong>{t(skill.name)}</strong><small>{t(plugin.name)}</small></li>;
}

function InstalledSkills({ ui, useInstalledPackagesHook = useInstalledPackages }: { ui: ExtensionUi; useInstalledPackagesHook?: typeof useInstalledPackages }) {
  const { useT } = ui;
  const t = useT();
  const bridge = ui.readBridge()?.plugins;
  const { packages, error, retry } = useInstalledPackagesHook({ bridge });
  const skills = packages?.filter(({ enabled }) => enabled).flatMap((plugin) => plugin.skills.map((skill) => ({ skill, plugin })));
  if (!bridge) return <div className="difm-card"><ui.EmptyState title={t('Open Do It For Me in the desktop app to see installed skills')} /></div>;
  // A failed load hides the list, so Retry stays available even if a later refresh filled it behind the message.
  if (error) return <>
    <p role="alert">{t(error)}</p>
    <button className="difm-button" type="button" onClick={retry}>{t('Retry')}</button>
  </>;
  if (!skills) return <p role="status">{t('Loading skills…')}</p>;
  if (!skills.length) return <div className="difm-card"><ui.EmptyState title={t('No skills from enabled plugins')}
    hint={t('Install and enable an agent plugin that contains skills.')} /></div>;
  return <ul className="difm-package-list">{skills.map(({ plugin, skill }) => <SkillRow ui={ui} key={`${plugin.id}/${skill.file}`} {...{ plugin, skill }} />)}</ul>;
}

function SkillInventory({ ui }: { ui: ExtensionUi }) {
  const bridge = ui.readBridge()?.skills;
  const t = ui.useT();
  // Skills only come from agent plugins, so adding one is a link to that page and not a tab of its own.
  // An old ?tab=add address names no tab here and therefore opens Skills, where this is.
  return <>
    <a className="difm-button difm-skill-add" href={`#${addPlugin}`}><ui.Glyph name="add-line" />{t('Add a skill')}</a>
    {ui.skillGroups && <SkillGroups ui={ui} actions={ui.skillGroups} />}
    {bridge && <SkillLearning ui={ui} bridge={bridge} />}<InstalledSkills ui={ui} />
  </>;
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
