import { openRoute } from '@difm/contracts/route-location';
import { operationError } from '@difm/contracts';
import { useEffect, useState } from 'react';
import type { InboxActions, NotificationReads } from '../ports.ts';
import type { NotificationInbox, NotificationOpen } from '@difm/contracts';
import { externalLink } from '@difm/contracts';
import { notificationHash } from '@difm/contracts';

function navigate(action: NotificationOpen, setOpen: (open: boolean) => void) {
  if ('dismiss' in action) return setOpen(false);
  if (action.target.kind === 'inbox') return setOpen(true);
  setOpen(false);
  const post = action.postUrl && externalLink(action.postUrl);
  if (post) window.open(post.href, '_blank', 'noopener,noreferrer');
  else openRoute(notificationHash({ target: action.target }));
}

function subscribeInbox({ reads, update, report, setOpen, actions }: {
  reads: NotificationReads; actions: InboxActions; update: (value: NotificationInbox) => void; report: (message: string) => void; setOpen: (open: boolean) => void;
}) {
  let generation = 0;
  const refresh = () => {
    const request = ++generation;
    void reads.inbox().then((snapshot) => {
      if (generation !== request) return;
      update(snapshot);
      report('');
      if (snapshot.open) {
        const action = snapshot.open;
        navigate(action, setOpen);
        void actions.acknowledge(action.token).catch((error: unknown) => report(operationError({ error, fallback: 'The task operation could not finish.' })));
      }
    }).catch((error: unknown) => { if (generation === request) report(operationError({ error, fallback: 'The task operation could not finish.' })); });
  };
  const dispose = reads.onChanged({ listener: refresh });
  refresh();
  return () => { generation += 1; dispose(); };
}

export function useNotificationInbox({ reads, setOpen, actions }: { reads: NotificationReads; setOpen: (open: boolean) => void; actions: InboxActions }) {
  const [snapshot, setSnapshot] = useState<NotificationInbox>();
  const [error, setError] = useState('');
  useEffect(() => subscribeInbox({ reads, update: setSnapshot, report: setError, setOpen, actions }), [reads, setOpen, actions]);
  return { snapshot, error, report: setError };
}
