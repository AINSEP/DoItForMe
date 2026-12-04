import { useEffect, useState } from 'react';
import type { NotificationInbox, NotificationsBridge } from '../../../contracts/notifications.ts';
import { taskError } from '../tasks/task-query.ts';
import { notificationHash } from './notification-location.ts';

function subscribeInbox({ bridge, update, report, reveal }: {
  bridge: NotificationsBridge; update: (value: NotificationInbox) => void; report: (message: string) => void; reveal: () => void;
}) {
  let generation = 0;
  const refresh = () => {
    const request = ++generation;
    void bridge.request({ action: 'inbox' }).then((snapshot) => {
      if (generation !== request) return;
      update(snapshot);
      report('');
      if (snapshot.open) {
        const { target, token } = snapshot.open;
        if (target.kind === 'inbox') reveal();
        else window.location.hash = notificationHash({ target });
        void bridge.request({ action: 'acknowledge', token }).catch((error: unknown) => report(taskError({ error })));
      }
    }).catch((error: unknown) => { if (generation === request) report(taskError({ error })); });
  };
  const dispose = bridge.onChanged({ listener: refresh });
  refresh();
  return () => { generation += 1; dispose(); };
}

export function useNotificationInbox({ bridge, reveal }: { bridge: NotificationsBridge; reveal: () => void }) {
  const [snapshot, setSnapshot] = useState<NotificationInbox>();
  const [error, setError] = useState('');
  useEffect(() => subscribeInbox({ bridge, update: setSnapshot, report: setError, reveal }), [bridge, reveal]);
  return { snapshot, error, report: setError };
}
