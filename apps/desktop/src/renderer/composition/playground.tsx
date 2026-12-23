import { Suspense, useState } from 'react';
import { useT } from '@jini-ai/ui';
import { createAdmin } from '@jini-ai/admin/core/module';
import { playground } from '@jini-ai/admin/playground/react';
import { createMemoryPlaygroundTargets } from '@jini-ai/admin/playground/adapters/memory';
import { PlaygroundPage, useChartActions, useChartEditor, useSavedCharts, useSheetFiles, useWorksheetNames, type CanvasCommands, type ChartLibrary } from '@difm/views-design/react';
import { TabBar, TabPanel } from '../components/SectionTabs.tsx';
import { NumericChart } from '../components/ChatCharts.tsx';
import { Glyph, IconButton } from '../shared/IconButton.tsx';
import { DialogForm, WorkspaceDialog } from '../shared/WorkspaceDialog.tsx';
import { EmptyState, PageHeading } from '../shared/PageLayout.tsx';
import { usePageHash } from '../shared/page-hash.ts';
import { invoke, readBridge } from '../bridge.ts';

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

const chartLibraries = new WeakMap<object, ChartLibrary>();
function chartLibrary(bridge: NonNullable<ReturnType<typeof readBridge>>['library']): ChartLibrary {
  const existing = chartLibraries.get(bridge);
  if (existing) return existing;
  const list: ChartLibrary = (filter) => bridge.request({ type: 'list', filter });
  chartLibraries.set(bridge, list);
  return list;
}

const noChanges = () => () => undefined;
/** The board and named saves go through the same typed commands the assistant calls. */
const canvas: CanvasCommands = {
  list: () => invoke('playground.canvas.list', {}),
  add: (input) => invoke('playground.canvas.add', input),
  move: (input) => invoke('playground.canvas.move', input),
  remove: (input) => invoke('playground.canvas.remove', input),
  restore: (input) => invoke('playground.canvas.restore', input),
  undo: () => invoke('playground.canvas.undo', {}),
  redo: () => invoke('playground.canvas.redo', {}),
  save: (input) => invoke('visualization.saveCard', input),
  search: (input) => invoke('visualization.search', input),
  open: (input) => invoke('visualization.open', input),
  onChanged: (input) => (readBridge({ win: window })?.appData?.onChartsChanged ?? noChanges)(input),
};

export function Playground() {
  const t = useT();
  const hash = usePageHash();
  const bridge = readBridge({ win: window });
  const appData = bridge?.appData;
  return <PlaygroundPage hash={hash} sources={bridge && { library: chartLibrary(bridge.library), sheets: bridge.sheets }}
    store={appData} canvas={canvas} ui={{ t, Glyph, IconButton, WorkspaceDialog, DialogForm, EmptyState, PageHeading, TabBar, TabPanel, NumericChart, DeveloperCanvas: PlaygroundCanvas,
      useSheetFiles, useWorksheetNames, useChartEditor, useChartActions, useSavedCharts: () => useSavedCharts(appData) }} />;
}
