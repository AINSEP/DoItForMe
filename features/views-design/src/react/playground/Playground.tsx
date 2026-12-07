import { useId } from 'react';
import { NewChart } from './NewChart.tsx';
import { SavedCharts } from './SavedCharts.tsx';
import { chartHash } from './routes.ts';
import type { ChartSources, ChartStore, PlaygroundUi } from './ports.ts';
import './playground.css';

export function PlaygroundPage({ hash, sources, store, ui }: {
  hash: string; sources?: ChartSources; store?: ChartStore; ui: PlaygroundUi;
}) {
  const { PageHeading, TabBar, TabPanel, Glyph, t } = ui;
  const group = useId();
  const query = new URLSearchParams(hash.split('?')[1]);
  const chart = query.get('chart') ?? '';
  const active = chart || query.get('tab') === 'saved' ? 'saved' : 'new';
  const sections = [
    { id: 'new', label: 'New', icon: <Glyph name="add-circle-line" /> },
    { id: 'saved', label: 'Saved', icon: <Glyph name="bookmark-line" /> },
  ];
  return <section className="difm-page difm-playground">
    <PageHeading title={t('Playground')} kicker={t('Studio')} />
    <TabBar tabs={sections} active={active} group={group} label={t('Playground sections')}
      select={(id) => { if (id !== active) location.hash = id === 'saved' ? chartHash() : '#/playground?tab=new'; }} />
    <TabPanel group={group} active={active}>
      <PlaygroundBody ui={ui} active={active} chart={chart} sources={sources} store={store} />
    </TabPanel>
  </section>;
}

function PlaygroundBody({ active, chart, ui, sources, store }: {
  active: string; chart: string; ui: PlaygroundUi; sources?: ChartSources; store?: ChartStore;
}) {
  const { t, DeveloperCanvas } = ui;
  if (!sources || !store) return <p role="status">{t('Saved charts are unavailable.')}</p>;
  return <>
    <div hidden={active !== 'new'}>
      <NewChart ui={ui} bridge={sources} store={store} onSaved={(id) => { location.hash = chartHash(id); }} />
      <DeveloperCanvas />
    </div>
    {active === 'saved' && <SavedCharts ui={ui} bridge={store} active={chart} />}
  </>;
}
