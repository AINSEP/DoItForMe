import { useEffect, useState, type ComponentProps } from 'react';
import type { DashboardSummary } from '@difm/contracts';
import { Dashboard as DashboardView } from '@difm/admin/react';
import { pageDashboard } from '../shared/page-context-marks.ts';
import { invoke, readBridge } from '../bridge.ts';
import { useNotificationParameter } from '../shared/page-hash.ts';
import { adminUi } from './admin-ui.ts';

function useDashboard() {
  const [summary, setSummary] = useState<DashboardSummary>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const bridge = readBridge({ win: window });
    if (!bridge) { setFailed(true); return; }
    let active = true;
    let pending = false;
    let dirty = false;
    const refresh = () => {
      if (pending) { dirty = true; return; }
      pending = true;
      void invoke('dashboard.get', {}).then((data) => {
        if (active) { setSummary(data); setFailed(false); }
      }).catch((error: unknown) => {
        if (active) setFailed(Boolean(error) || error === undefined);
      }).finally(() => {
        pending = false;
        if (active && dirty) { dirty = false; refresh(); }
      });
    };
    const sources = [bridge.notifications, bridge.chat.approvals, bridge.notes, bridge.tasks, bridge.calendar,
      bridge.schedules, bridge.pdf, bridge.phoneRuns, bridge.plugins, bridge.trash,
      // Learned items arrive and are decided through memory changes.
      bridge.memory];
    const stops = sources.map((source) => source?.onChanged?.({ listener: refresh }));
    const timer = window.setInterval(refresh, 60_000);
    refresh();
    return () => { active = false; window.clearInterval(timer); stops.forEach((stop) => stop?.()); };
  }, []);
  return { summary, failed };
}

export function Dashboard({ calendarExtra }: Pick<ComponentProps<typeof DashboardView>, 'calendarExtra'>) {
  const { summary, failed } = useDashboard();
  const notification = useNotificationParameter({ key: 'notification' });
  useEffect(() => {
    if (notification) void invoke('notification.open', { id: notification }).catch((error: unknown) => {
      // R1d already recorded command failures. There is no extra navigation on refusal.
      if (!(error instanceof Error)) return;
    });
  }, [notification]);
  return <DashboardView ui={adminUi} summary={summary} failed={failed} calendarExtra={calendarExtra}
    publication={summary && pageDashboard(summary)} markRead={(id) => invoke('notification.read', { id })} />;
}
