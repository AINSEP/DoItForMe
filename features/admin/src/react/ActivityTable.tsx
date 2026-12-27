import type { AdminUi } from './ports.ts';
import type { ActivityRow } from '@difm/contracts';
import './activity-table.css';

const columns = [
  ['Time', '14.5%'], ['Tool', '11%'], ['Who', '12.5%'], ['Agent and run', '11%'], ['Source', '11%'],
  ['Risk', '6%'], ['Approval', '9%'], ['Outcome', '9%'], ['Duration', '7%'], ['Input digest', '9%'],
] as const;

// The log records the local person's authority under an internal id; any other id is shown as it is.
export const principalName = (principal: string) => principal === 'desktop-operator' ? 'You' : principal;

export function ActivityTable({ ui, rows, labels }: { rows: ActivityRow[]; labels: Readonly<Record<string, string>> } & { ui: AdminUi }) {
  const { useFormats } = ui;
  const { t, date, number } = useFormats();
  const label = (value: string) => t(labels[value] ?? value);
  return <div className="difm-card difm-task-table difm-activity-table"><table aria-label={t('Assistant activity')}>
    <colgroup>{columns.map(([name, width]) => <col key={name} style={{ width }} />)}</colgroup>
    <thead><tr>{columns.map(([name]) => <th key={name} scope="col" title={t(name)}>{t(name)}</th>)}</tr></thead>
    <tbody>{rows.map((row) => {
      const at = date(new Date(row.at), { dateStyle: 'medium', timeStyle: 'short' });
      const operation = row.tool === 'integration.call' ? t('Call integration tool') : t(row.operationLabel || 'Unknown operation');
      const tool = [operation, row.loginSite, row.loginUsername].filter(Boolean).join(' · ');
      const run = row.runDisplay?.title || t('Run');
      const agent = row.agent || '—';
      const duration = row.durationMs === null ? '—' : t('{value1} ms', { value1: number(row.durationMs) });
      return <tr key={row.cursor}>
        <td title={at}><time dateTime={row.at}>{at}</time></td>
        <td title={[row.tool, row.loginSite, row.loginUsername].filter(Boolean).join(' · ')}>{tool}</td>
        <td data-label={t('Who')} title={row.principal}>{t(principalName(row.principal))}</td>
        <td data-label={t('Agent and run')} title={`${agent} · ${row.runId}`}>{agent} · {row.runDisplay?.href ? <a href={row.runDisplay.href}>{run}</a> : run}</td>
        <td data-label={t('Source')} title={label(row.source)}>{label(row.source)}</td>
        <td data-label={t('Risk')} title={label(row.risk)}>{label(row.risk)}</td>
        <td data-label={t('Approval')} title={label(row.approval)}>{label(row.approval)}</td>
        <td data-label={t('Outcome')} title={label(row.outcome)}>{label(row.outcome)}</td>
        <td data-label={t('Duration')} title={duration}>{duration}</td>
        <td data-label={t('Input digest')} title={row.digest}><code>{row.digest}</code></td>
      </tr>;
    })}</tbody>
  </table></div>;
}
