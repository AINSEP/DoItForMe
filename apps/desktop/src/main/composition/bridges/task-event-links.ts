import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  bindEventLinks, bindEventReceiver, bindEventTaskCreation, bindIncomingEvents, bindTaskEventWebhook,
  verifyEventSignature, type TaskService,
} from '@difm/tasks/adapters';
import { bindLoopbackWebhook } from '../transport/loopback-webhook.ts';

function eventLinkPort(configured?: string) {
  const port = Number(configured);
  return Number.isInteger(port) && port >= 1024 && port <= 65_535 ? port : 47791;
}

export function bindTaskEventLinks({ db, tasks, configuredPort, secrets, changed, now = Date.now }: {
  db: DatabaseSync; tasks: TaskService; configuredPort?: string; now?: () => number;
  changed: () => void;
  secrets: Parameters<typeof bindEventReceiver>[0]['secrets'];
}) {
  const links = bindEventLinks(db);
  const events = bindIncomingEvents({ db, findLink: links.findLink, create: bindEventTaskCreation(db, tasks), now });
  const record: Parameters<typeof bindEventReceiver>[0]['record'] = (link, event) => {
    const accepted = events.record(link, event);
    if (accepted) changed();
    return accepted;
  };
  const receive = bindEventReceiver({ findLink: links.findLink, record, secrets, now, newId: randomUUID, verify: verifyEventSignature });
  const dispatch = bindTaskEventWebhook({ findLink: links.findLink, receive, now });
  const stop = new AbortController();
  const port = eventLinkPort(configuredPort);
  const listener = bindLoopbackWebhook({ port, active: links.any, signal: stop.signal, dispatch,
    // Receipt failures use fixed HTTP responses. Request data stays out of diagnostics.
    report: () => {},
    problemChanged: changed,
  });
  return {
    links, events, listener,
    address: (id: string) => `http://127.0.0.1:${port}/event-links/${id}`,
    close: async () => { stop.abort(); listener.stop(); await listener.drain(); },
  };
}
