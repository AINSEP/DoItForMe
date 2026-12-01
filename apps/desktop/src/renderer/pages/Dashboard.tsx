import { Glyph } from '../components/ShellChrome.tsx';
import { PageHeading } from './PageLayout.tsx';

const overview = [
  { label: 'Chats', value: 0, detail: 'conversations' },
  { label: 'Plugins', value: 0, detail: 'installed' },
  { label: 'Skills', value: 0, detail: 'available to agents' },
  { label: 'Integrations', value: 0, detail: 'connected servers' },
];

function OverviewStats() {
  return (
    <dl className="difm-dashboard-stats difm-card">
      {overview.map(({ label, value, detail }) => (
        <div key={label}><dt>{label}</dt><dd>{value}</dd><small>{detail}</small></div>
      ))}
    </dl>
  );
}

export function Dashboard({ onOpenChat }: { onOpenChat: () => void }) {
  return (
    <div className="difm-page difm-dashboard">
      <PageHeading kicker="Overview" title="Dashboard" description="Your assistant and workspace at a glance."
        actions={<><button className="difm-button is-primary" onClick={onOpenChat}>Open assistant</button>
          <a className="difm-button" href="#/settings">Settings <Glyph name="arrow-right-up-line" /></a></>} />
      <div className="difm-dashboard-body">
        <OverviewStats />
        <section className="difm-card difm-dashboard-assistant">
          <header><h2>Assistant</h2><button className="difm-link" onClick={onOpenChat}>Open</button></header>
          <div><small>Local agent</small><strong>Codex</strong><p>Ask your assistant to help with a task.</p></div>
        </section>
        <details className="difm-card difm-dashboard-recent">
          <summary><Glyph name="arrow-right-s-line" /> <strong>Recently updated</strong></summary>
          <p>No recent activity.</p>
        </details>
      </div>
    </div>
  );
}
