import { Icon } from '@jini-ai/ui';
import { InlinePageTabs } from './InlinePageTabs.tsx';
import { EmptyState } from './PageLayout.tsx';

export function Skills() {
  const shared = { title: 'Skills', subtitle: 'Reusable instructions for your assistant.' };
  return <InlinePageTabs route="skills" label="Skills sections" kicker="Add-ons" tabs={[
    { id: 'skills', label: 'Skills', icon: <Icon name="document-marked" size={16} />, ...shared,
      panel: <div className="difm-card difm-skills-empty"><EmptyState title="No skills installed yet"
        hint="Skill installation is currently unavailable." /></div> },
    { id: 'add', label: 'Add a skill', ...shared,
      panel: <div className="difm-card"><EmptyState title="Skill installation is currently unavailable" /></div> },
  ]} />;
}
