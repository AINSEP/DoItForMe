import { useId } from 'react';
import { NewChart } from './NewChart.tsx';
import { SavedCharts } from './SavedCharts.tsx';
import { CanvasBoard, canvasHash } from './Canvas.tsx';
import { chartHash } from './routes.ts';
import type { CanvasCommands, ChartSources, ChartStore, PlaygroundUi } from './ports.ts';
import './playground.css';

type Section = 'canvas' | 'manual' | 'saved';
const sectionHash: Record<Section, string> = { canvas: canvasHash, manual: '#/playground?tab=manual', saved: chartHash() };

/** Canvas is the default; a chart link or the Saved tab opens Saved; old "New" links land on Manual. */
function activeSection(query: URLSearchParams): Section {
  const tab = query.get('tab');
  if (query.get('chart') || tab === 'saved') return 'saved';
  return tab === 'manual' || tab === 'new' ? 'manual' : 'canvas';
}

export function PlaygroundPage({ hash, sources, store, canvas, ui }: {
  hash: string; sources?: ChartSources; store?: ChartStore; canvas?: CanvasCommands; ui: PlaygroundUi;
}) {
  const { PageHeading, TabBar, TabPanel, Glyph, t } = ui;
  const group = useId();
  const query = new URLSearchParams(hash.split('?')[1]);
  const active = activeSection(query);
  const sections = [
    { id: 'canvas', label: t('Canvas'), icon: <Glyph name="layout-masonry-line" /> },
    { id: 'manual', label: t('Manual'), icon: <Glyph name="edit-box-line" /> },
    { id: 'saved', label: t('Saved'), icon: <Glyph name="bookmark-line" /> },
  ];
  return <section className="difm-page difm-playground">
    <PageHeading title={t('Playground')} kicker={t('Studio')} />
    <TabBar tabs={sections} active={active} group={group} label={t('Playground sections')}
      select={(id) => { if (id !== active) location.hash = sectionHash[id as Section]; }} />
    <TabPanel group={group} active={active}>
      <PlaygroundBody ui={ui} active={active} chart={query.get('chart') ?? ''} sources={sources} store={store} canvas={canvas} />
    </TabPanel>
  </section>;
}

function PlaygroundBody({ active, chart, ui, sources, store, canvas }: {
  active: Section; chart: string; ui: PlaygroundUi; sources?: ChartSources; store?: ChartStore; canvas?: CanvasCommands;
}) {
  const { t, DeveloperCanvas } = ui;
  if (!sources || !store || !canvas) return <p role="status">{t('Saved charts are unavailable.')}</p>;
  return <>
    {active === 'canvas' && <CanvasBoard ui={ui} canvas={canvas}><DeveloperCanvas /></CanvasBoard>}
    <div hidden={active !== 'manual'}>
      <NewChart ui={ui} bridge={sources} add={(chart) => canvas.add({ spec: { chart } })}
        onAdded={() => { location.hash = canvasHash; }} />
    </div>
    {active === 'saved' && <SavedCharts ui={ui} bridge={store} canvas={canvas} active={chart} />}
  </>;
}
