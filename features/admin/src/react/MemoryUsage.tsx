import { ResourceMonitorDialog } from '@jini-ai/ui/resource-monitor';
import '@jini-ai/ui/resource-monitor.css';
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

/** Jini's dialog names its own title and empty line; this app's words say which processes these are. */
const appWords: Record<string, string> = {
  'Process monitor': 'App memory and CPU', 'No processes to display.': 'Process readings are unavailable.',
};

export function MemoryUsage({ snapshot, close, ui }: { snapshot: MemorySnapshot | null; close: () => void; ui: AdminUi }) {
  const formats = ui.useFormats();
  const { t, number } = formats;
  const useDialogT = () => (key: string, vars?: Record<string, string | number>) => t(appWords[key] ?? key, vars);
  const groups = (snapshot?.groups ?? []).map(({ id, metrics, processes }) => ({
    id, title: id === 'app' ? t('App') : t('Child processes'), stop: null,
    metrics: { ...metrics, memoryMetric: metrics.memoryMetric ?? undefined },
    processes: processes.map((row) => {
      const notice = warnings(row, t);
      const name = row.name || t('Unnamed process');
      return { ...row, name: notice ? name + ' · ' + notice : name, memoryMetric: row.memoryMetric ?? undefined };
    }),
  }));
  return <ResourceMonitorDialog<TableReading, TableProcess> open onClose={close} useTHook={useDialogT} groups={groups} onStop={noStop}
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
