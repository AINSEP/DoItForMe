import { ResourceTable } from '@jini-ai/ui/resource-monitor';
import type { MemoryProcess, MemoryReading, MemorySnapshot } from '@difm/contracts';
import type { AdminUi } from './ports.ts';
import './memory-usage.css';

type Translate = ReturnType<AdminUi['useT']>;
type Formatters = ReturnType<AdminUi['useFormats']>;
type TableProcess = Omit<MemoryProcess, 'memoryMetric'> & { memoryMetric?: NonNullable<MemoryProcess['memoryMetric']> };
type TableReading = Omit<MemoryReading, 'memoryMetric'> & { memoryMetric?: NonNullable<MemoryReading['memoryMetric']> };

const noStop = () => {};
const approximate = (metric: MemoryReading['memoryMetric'] | undefined) => metric === 'rss' || metric === 'mixed-rss' || metric === 'mixed';
const roles = {
  main: 'Main process', renderer: 'Renderer', gpu: 'GPU process', 'app-helper': 'App helper',
  'browser-host': 'Browser host', 'agent-engine': 'Agent engine', child: 'Child process',
} as const;

function warnings(metrics: Pick<MemoryReading, 'memoryWarning' | 'cpuWarning'> | undefined, t: Translate) {
  if (!metrics) return '';
  return [metrics.memoryWarning && t('High memory'), metrics.cpuWarning && t('Sustained high CPU')].filter(Boolean).join(' · ');
}

function formatMemory(bytes: number, { number, t }: Formatters) {
  const gb = bytes >= 100_000_000;
  const value = number(bytes / (gb ? 1_000_000_000 : 1_000_000), { maximumFractionDigits: gb ? 2 : 1 });
  return t(gb ? '{value} GB' : '{value} MB', { value });
}

export function MemoryMenuEntry({ ui, snapshot, open }: { ui: AdminUi; snapshot: MemorySnapshot | null; open: () => void }) {
  const formats = ui.useFormats();
  const { t } = formats;
  const { IconButton } = ui;
  const bytes = snapshot?.rssBytes;
  const summary = bytes == null ? t('Unavailable') : (approximate(snapshot?.memoryMetric) ? '~' : '') + formatMemory(bytes, formats);
  const label = t('Open memory breakdown');
  return <div className="difm-settings-row difm-memory-entry">
    <span>{t('App memory')} <strong>{summary}</strong></span>
    <IconButton icon="dashboard-3-line" label={label} onClick={open} aria-haspopup="dialog" />
  </div>;
}

function MemoryTable({ snapshot, ui }: { snapshot: MemorySnapshot; ui: AdminUi }) {
  const formats = ui.useFormats();
  const { t, number } = formats;
  const groups = snapshot.groups.map(({ id, metrics, processes }) => ({
    id, title: id === 'app' ? t('App') : t('Child processes'), stop: null,
    metrics: { ...metrics, memoryMetric: metrics.memoryMetric ?? undefined },
    processes: processes.map((row) => {
      const notice = warnings(row, t);
      const name = row.name || t('Unnamed process');
      return { ...row, name: notice ? name + ' · ' + notice : name, memoryMetric: row.memoryMetric ?? undefined };
    }),
  }));
  return <ResourceTable<TableReading, TableProcess> groups={groups} onStop={noStop}
    labels={{ caption: t('App process resources'), process: t('Process'), pid: t('PID'), memory: t('Memory'), cpu: t('CPU'), actions: t('Actions'), unavailable: t('Unavailable') }}
    format={{
      memory: ({ bytes, reading }) => {
        const value = formatMemory(bytes, formats);
        return approximate(reading.memoryMetric) ? t('{value} approx.', { value }) : value;
      },
      cpu: ({ percent }) => number(percent / 100, { style: 'percent', maximumFractionDigits: 1 }),
      warning: ({ metrics }) => warnings(metrics, t), role: ({ role }) => t(roles[role]),
    }} />;
}

export function MemoryUsage({ snapshot, close, ui }: { snapshot: MemorySnapshot | null; close: () => void; ui: AdminUi }) {
  const formats = ui.useFormats();
  const { t } = formats;
  const { WorkspaceModal } = ui;
  const bytes = snapshot?.rssBytes;
  const warning = warnings(snapshot ?? undefined, t);
  const value = bytes == null ? t('Unavailable') : formatMemory(bytes, formats);
  const total = approximate(snapshot?.memoryMetric) ? t('{value} approx.', { value }) : value;
  return <WorkspaceModal size="large" onClose={close} title={t('App memory and CPU')}>
    <div className="difm-dialog-body difm-memory-usage">
      <p>{t('Total app memory')} <strong>{total}</strong>{warning && <span className="difm-memory-warning"> · {warning}</span>}</p>
      {snapshot?.groups.length ? <MemoryTable snapshot={snapshot} ui={ui} /> : <p role="status">{t('Process readings are unavailable.')}</p>}
      <p>{t('Only this app and its child processes are included. Browser mode does not count your browser. RSS can count shared memory more than once.')}</p>
      <p>{t('CPU is measured across samples. 100% is one fully used CPU core.')}</p>
    </div>
  </WorkspaceModal>;
}
