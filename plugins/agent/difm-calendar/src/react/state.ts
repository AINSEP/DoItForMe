import { useCallback, useEffect, useRef, useState } from 'react';
import type { CalendarBridge, CalendarContext, CalendarRead } from '@difm/contracts/calendar';

const initial: CalendarRead = { bounds: null, entries: [], google: 'unavailable', sync: 'idle', canCreate: false, canUpdate: false, configured: false, existing: 0, pending: 0, revision: '', approvalRequired: false };
import type { CalendarPagePorts } from '../../../../../apps/desktop/src/renderer/composition/calendar-ui.ts';

function useCalendarReads({ bridge, onTasksChanged, onSchedulesChanged }: CalendarPagePorts, reportError: (error: unknown) => void) {
  const [context, setContext] = useState<CalendarContext>();
  const [data, setData] = useState(initial);
  const requestNumber = useRef(0);
  const runRead = useCallback(async (read: () => Promise<CalendarRead>) => {
    const number = ++requestNumber.current;
    try {
      const result = await read();
      if (number === requestNumber.current) setData(result);
    } catch (error) { if (number === requestNumber.current) reportError(error); }
  }, [reportError]);

  useEffect(() => {
    let active = true;
    let sequence = 0;
    const read = () => {
      const number = ++sequence;
      void bridge.request({ action: 'context', input: undefined }).then((result) => {
        if (!active || number !== sequence) return;
        setContext(result);
        return runRead(() => bridge.request({ action: 'read', input: {} }));
      }).catch(reportError);
    };
    const close = [bridge.onChanged({ listener: read }), onTasksChanged?.({ listener: read }), onSchedulesChanged?.({ listener: read })];
    read();
    return () => { active = false; close.forEach((stop) => stop?.()); };
  }, [bridge, onTasksChanged, onSchedulesChanged, reportError, runRead]);

  return { context, data, runRead };
}

export function useCalendarState(ports: CalendarPagePorts) {
  const { bridge } = ports;
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const reportError = useCallback((error: unknown) => {
    setNotice({ text: error instanceof Error ? error.message : 'The action could not be completed.', error: true });
  }, []);
  const { context, data, runRead } = useCalendarReads(ports, reportError);
  const save = async (operation: () => Promise<unknown>) => {
    setSaving(true);
    setNotice(undefined);
    try { await operation(); setNotice({ text: 'Calendar saved.' }); return true; }
    catch (error) { reportError(error); return false; }
    finally { setSaving(false); }
  };
  const refresh = async () => {
    setRefreshing(true);
    setNotice(undefined);
    try { await runRead(() => bridge.request({ action: 'refresh', input: {} })); }
    finally { setRefreshing(false); }
  };
  return { context, data, notice, refreshing, saving, reportError, runRead, refresh, save };
}
