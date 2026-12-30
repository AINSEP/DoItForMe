import type { TaskUi } from '../ui.ts';
import type { ActionReviewBridge } from '../ui.ts';
import { MeetingActionReview } from './MeetingActionReview.tsx';

export default function ActionItemsPage({ ui, bridge }: { bridge?: ActionReviewBridge } & { ui: TaskUi }) {
  const { EmptyState, Glyph, PageHeading, usePageHash, useT } = ui;
  const t = useT();
  const hash = usePageHash();
  if (!bridge) return <EmptyState title={t('Open Do It For Me in the desktop app to review action items')} />;
  return <div className="difm-page difm-action-page">
    <PageHeading title={t('Action Items')} actions={<a className="difm-icon-button" href="#/agent-plugins"
      aria-label={t('Agent Plugins')} title={t('Agent Plugins')}><Glyph name="plug-line" size={16} /></a>} />
    <MeetingActionReview ui={ui} key={hash} bridge={bridge} />
  </div>;
}
