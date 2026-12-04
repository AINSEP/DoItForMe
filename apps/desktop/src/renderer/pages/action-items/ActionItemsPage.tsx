import { Glyph } from '../../components/IconButton.tsx';
import { useT } from '@jini-ai/ui';
import type { NotesBridge } from '../../../contracts/notes.ts';
import { MeetingActionReview } from '../../../features/meeting/renderer/index.ts';
import { usePageHash } from '../notes/shared.ts';
import { EmptyState, PageHeading } from '../PageLayout.tsx';

export default function ActionItemsPage({ bridge }: { bridge?: NotesBridge }) {
  const t = useT();
  const hash = usePageHash();
  if (!bridge) return <EmptyState title={t('Open Do It For Me in Electron to review action items')} />;
  return <div className="difm-page difm-action-page">
    <PageHeading title={t('Action Items')} actions={<a className="difm-icon-button" href="#/agent-plugins"
      aria-label={t('Agent Plugins')} title={t('Agent Plugins')}><Glyph name="plug-line" size={16} /></a>} />
    <MeetingActionReview key={hash} bridge={bridge} />
  </div>;
}
