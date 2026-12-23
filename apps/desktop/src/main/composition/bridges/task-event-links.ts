import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  bindEventLinks, bindEventReceiver, bindEventTaskCreation, bindIncomingEvents, bindTaskEventWebhook,
  migrateTaskEventLinks, verifyEventSignature, type TaskService,
} from '@difm/tasks/adapters';
import { bindLoopbackWebhook } from '../transport/loopback-webhook.ts';

function eventLinkPort(configured?: string) {
  const port = Number(configured);
  return Number.isInteger(port) && port >= 1024 && port <= 65_535 ? port : 47791;
}

export function bindTaskEventLinks({ db, tasks, configuredPort, secrets, now = Date.now }: {
  db: DatabaseSync; tasks: TaskService; configuredPort?: string; now?: () => number;
  secrets: Parameters<typeof bindEventReceiver>[0]['secrets'];
}) {
  migrateTaskEventLinks({ db });
  const links = bindEventLinks(db);
  const events = bindIncomingEvents({ db, findLink: links.findLink, create: bindEventTaskCreation(db, tasks), now });
  const receive = bindEventReceiver({ findLink: links.findLink, record: events.record, secrets, now, newId: randomUUID, verify: verifyEventSignature });
  const dispatch = bindTaskEventWebhook({ findLink: links.findLink, receive, now });
  const stop = new AbortController();
  const port = eventLinkPort(configuredPort);
  const listener = bindLoopbackWebhook({ port, active: () => links.list().length > 0, signal: stop.signal, dispatch,
    // Receipt failures use fixed HTTP responses. Request data stays out of diagnostics.
    report: () => {},
  });
  return {
    links, events, listener,
    address: (id: string) => `http://127.0.0.1:${port}/event-links/${id}`,
    close: async () => { stop.abort(); listener.stop(); await listener.drain(); },
  };
}
