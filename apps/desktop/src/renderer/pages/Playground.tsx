import { Suspense, useId, useState } from 'react';
import { useT } from '@jini-ai/ui';
import { createAdmin } from '@jini-ai/admin/core/module';
import { playground } from '@jini-ai/admin/playground/react';
import { createMemoryPlaygroundTargets } from '@jini-ai/admin/playground/adapters/memory';
import { TabBar, TabPanel } from '../components/SectionTabs.tsx';
import { Glyph } from '../shared/IconButton.tsx';
import type { DifmBridge } from '../../contracts/bridge.ts';
import { readBridge } from '../bridge.ts';
import { usePageHash } from '../shared/page-hash.ts';
import { PageHeading } from '../shared/PageLayout.tsx';
import { NewChart } from './playground/NewChart.tsx';
import { SavedCharts } from './playground/SavedCharts.tsx';
import { chartHash } from './playground/routes.ts';
import './playground.css';

const module = playground({});
const admin = createAdmin({ modules: [module], ports: { playgroundTargets: createMemoryPlaygroundTargets({}) } },
  { permissions: ['playground.read'] });
const description = admin.describe().pages.find(({ path }) => path === module.pages.playground.path);
const { Page, tabs } = module.react.pages.playground;

function PlaygroundCanvas() {
  const t = useT();
  const [open, setOpen] = useState(false);
  if (!description) return null;
  return <details className="difm-playground-developer" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>{t('Developer playground')}</summary>
    {open && <module.react.Provider admin={admin}>
      <Suspense fallback={<p role="status">{t('Loading Playground…')}</p>}>
        <Page description={description} tabs={tabs} />
      </Suspense>
    </module.react.Provider>}
  </details>;
}

const sections = [
  { id: 'new', label: 'New', icon: <Glyph name="add-circle-line" /> },
  { id: 'saved', label: 'Saved', icon: <Glyph name="bookmark-line" /> },
];

function PlaygroundBody({ active, chart, bridge }: { active: string; chart: string; bridge?: DifmBridge }) {
  const t = useT();
  const store = bridge?.appData;
  if (!bridge || !store) return <p role="status">{t('Saved charts are unavailable.')}</p>;
  return <>
    <div hidden={active !== 'new'}>
      <NewChart bridge={bridge} onSaved={(id) => { location.hash = chartHash(id); }} />
      <PlaygroundCanvas />
    </div>
    {active === 'saved' && <SavedCharts bridge={store} active={chart} />}
  </>;
}

export function Playground() {
  const t = useT();
  const group = useId();
  const hash = usePageHash();
  const query = new URLSearchParams(hash.split('?')[1]);
  const chart = query.get('chart') ?? '';
  const active = chart || query.get('tab') === 'saved' ? 'saved' : 'new';
  const bridge = readBridge({ win: window });
  return <section className="difm-page difm-playground">
    <PageHeading title={t('Playground')} kicker={t('Studio')} />
    <TabBar tabs={sections} active={active} group={group} label={t('Playground sections')}
      select={(id) => { if (id !== active) location.hash = id === 'saved' ? chartHash() : '#/playground?tab=new'; }} />
    <TabPanel group={group} active={active}>
      <PlaygroundBody active={active} chart={chart} bridge={bridge} />
    </TabPanel>
  </section>;
}
