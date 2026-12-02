import { useT } from '@jini-ai/ui';
import { useEffect, useState } from 'react';
import type { SavedChart } from '../../contracts/app-data.ts';
import { readBridge } from '../bridge.ts';
import { PieChartFigure } from '../components/ChatSurfaces.tsx';
import { PageHeading } from './PageLayout.tsx';
import './playground.css';

function PlaygroundCanvas() {
  const t = useT();
  return <section data-jini-part="playground.page">
    <p>{t('Studio')}</p>
    <h1>{t('Playground')}</h1>
    <p>{t('Ask the assistant to build anything — try “Show a pie chart of my data.”')}</p>
    <section>
      <h2>{t('Canvas')}</h2>
      <div data-jini-part="playground.canvas" className="jini-playground-canvas" />
      <p data-jini-part="playground.empty" className="jini-playground-empty">{t('Nothing drawn yet — ask the assistant.')}</p>
    </section>
  </section>;
}

function chartFromHash() {
  return new URLSearchParams(window.location.hash.split('?', 2)[1]).get('chart');
}

function useSavedCharts() {
  const [charts, setCharts] = useState<SavedChart[]>([]);
  const [id, setId] = useState(chartFromHash);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const bridge = readBridge({ win: window })?.appData;
    let current = true;
    const load = () => {
      setId(chartFromHash());
      void bridge?.listCharts().then((rows) => { if (current) setCharts(rows); })
        .catch(() => { if (current) setNotice('Could not load saved visualizations.'); });
    };
    load();
    window.addEventListener('hashchange', load);
    return () => { current = false; window.removeEventListener('hashchange', load); };
  }, []);
  return { charts, active: charts.find((chart) => chart.id === id), notice };
}

export function Playground() {
  const t = useT();
  const { charts, active, notice } = useSavedCharts();
  if (!charts.length && !notice) return <PlaygroundCanvas />;
  return <section className="difm-page">
    <PageHeading title={t('Playground')} kicker={t('Studio')} />
    {notice && <p role="alert">{t(notice)}</p>}
    {active && <div className="difm-card"><PieChartFigure {...active.spec.components[0]} /></div>}
    {charts.length > 0 && <section className="difm-card">
      <h2>{t('Saved charts')}</h2>
      <ul>{charts.map(({ id, spec }) => <li key={id}>
        <a href={`#/playground?chart=${id}`}>{spec.components[0].title ?? spec.components[0].data.map(({ name }) => name).join(', ')}</a>
      </li>)}</ul>
    </section>}
  </section>;
}
