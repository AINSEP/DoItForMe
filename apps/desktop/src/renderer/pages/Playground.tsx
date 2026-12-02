import { Suspense, useEffect, useState } from 'react';
import { createAdmin } from '@jini-ai/admin/core/module';
import { playground } from '@jini-ai/admin/playground/react';
import { createMemoryPlaygroundTargets } from '@jini-ai/admin/playground/adapters/memory';
import type { SavedChart } from '../../contracts/app-data.ts';
import { readBridge } from '../bridge.ts';
import { PieChartFigure } from '../components/ChatSurfaces.tsx';
import { PageHeading } from './PageLayout.tsx';
import './playground.css';

const module = playground({});
const admin = createAdmin({ modules: [module], ports: { playgroundTargets: createMemoryPlaygroundTargets({}) } },
  { permissions: ['playground.read'] });
const description = admin.describe().pages.find(({ path }) => path === module.pages.playground.path);
const { Page, tabs } = module.react.pages.playground;

function PlaygroundCanvas() {
  if (!description) throw new Error('The Jini Playground page is missing.');
  return (
    <module.react.Provider admin={admin}>
      <Suspense fallback={<p role="status">Loading Playground…</p>}>
        <Page description={description} tabs={tabs} />
      </Suspense>
    </module.react.Provider>
  );
}

function chartFromHash() {
  return new URLSearchParams(window.location.hash.split('?', 2)[1]).get('chart');
}

function useSavedCharts() {
  const [charts, setCharts] = useState<SavedChart[]>([]);
  const [id, setId] = useState(chartFromHash);
  const [notice, setNotice] = useState('');
  const [request, setRequest] = useState(0);
  useEffect(() => {
    const bridge = readBridge({ win: window })?.appData;
    let current = true;
    let sequence = 0;
    const load = () => {
      const started = ++sequence;
      setId(chartFromHash());
      void bridge?.listCharts().then((rows) => {
        if (!current || started !== sequence) return;
        setCharts(rows);
        setNotice('');
      }).catch(() => {
        if (current && started === sequence) setNotice('Could not load saved visualizations.');
      });
    };
    load();
    window.addEventListener('hashchange', load);
    return () => { current = false; window.removeEventListener('hashchange', load); };
  }, [request]);
  return { charts, active: charts.find((chart) => chart.id === id), notice, retry: () => setRequest((value) => value + 1) };
}

export function Playground() {
  const { charts, active, notice, retry } = useSavedCharts();
  if (!charts.length && !notice) return <PlaygroundCanvas />;
  return <section className="difm-page">
    <PageHeading title="Playground" kicker="Studio" />
    {notice && <div role="alert">
      <p>{notice}</p>
      <button type="button" className="difm-button" onClick={retry}>Retry</button>
    </div>}
    {active && <div className="difm-card"><PieChartFigure {...active.spec.components[0]} /></div>}
    {charts.length > 0 && <section className="difm-card">
      <h2>Saved charts</h2>
      <ul>{charts.map(({ id, spec }) => <li key={id}>
        <a href={`#/playground?chart=${id}`}>{spec.components[0].title ?? spec.components[0].data.map(({ name }) => name).join(', ')}</a>
      </li>)}</ul>
    </section>}
  </section>;
}
