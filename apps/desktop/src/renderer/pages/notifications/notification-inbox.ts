import { useEffect, useState } from 'react';
import type { NotificationInbox, NotificationsBridge } from '../../../contracts/notifications.ts';
import { taskError } from '../tasks/task-query.ts';
import { externalLink } from '../../../contracts/external-link.ts';
import { notificationHash } from './notification-location.ts';

function subscribeInbox({ bridge, update, report, setOpen }: {
  bridge: NotificationsBridge; update: (value: NotificationInbox) => void; report: (message: string) => void; setOpen: (open: boolean) => void;
}) {
  let generation = 0;
  const refresh = () => {
    const request = ++generation;
    void bridge.request({ action: 'inbox' }).then((snapshot) => {
      if (generation !== request) return;
      update(snapshot);
      report('');
      if (snapshot.open) {
        const action = snapshot.open;
        if ('dismiss' in action) setOpen(false);
        else if (action.target.kind === 'inbox') setOpen(true);
        else {
          setOpen(false);
          const post = action.postUrl && externalLink(action.postUrl);
          if (post) window.open(post.href, '_blank', 'noopener,noreferrer');
          else window.location.hash = notificationHash({ target: action.target });
        }
        void bridge.request({ action: 'acknowledge', token: action.token }).catch((error: unknown) => report(taskError({ error })));
      }
    }).catch((error: unknown) => { if (generation === request) report(taskError({ error })); });
  };
  const dispose = bridge.onChanged({ listener: refresh });
  refresh();
  return () => { generation += 1; dispose(); };
}

export function useNotificationInbox({ bridge, setOpen }: { bridge: NotificationsBridge; setOpen: (open: boolean) => void }) {
  const [snapshot, setSnapshot] = useState<NotificationInbox>();
  const [error, setError] = useState('');
  useEffect(() => subscribeInbox({ bridge, update: setSnapshot, report: setError, setOpen }), [bridge, setOpen]);
  return { snapshot, error, report: setError };
}
