import type { ChatFailureReporter } from '@difm/contracts';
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

export function bindTaskEventLinks({ db, tasks, configuredPort, secrets, changed, report, now = Date.now }: {
  db: DatabaseSync; tasks: TaskService; configuredPort?: string; now?: () => number;
  changed: () => void; report?: ChatFailureReporter;
  secrets: Parameters<typeof bindEventReceiver>[0]['secrets'];
}) {
  const links = bindEventLinks(db);
  const events = bindIncomingEvents({ db, findLink: links.findLink, create: bindEventTaskCreation(db, tasks), now });
  const record: Parameters<typeof bindEventReceiver>[0]['record'] = (link, event) => {
    const accepted = events.record(link, event);
    if (accepted) changed();
    return accepted;
  };
  const receiptFailure = (error: unknown) => {
    const storage = error instanceof Error && 'code' in error && error.code === 'ERR_SQLITE_ERROR';
    const unavailable = error instanceof Error && error.message === 'Event link credential is unavailable.';
    report?.({ operation: 'eventLink.receive', error: storage || unavailable ? error : new Error('Could not receive the event.') });
  };
  const receive = bindEventReceiver({ onFailure: receiptFailure, findLink: links.findLink, record, secrets, now, newId: randomUUID, verify: verifyEventSignature });
  const dispatch = bindTaskEventWebhook({ findLink: links.findLink, receive, now });
  const stop = new AbortController();
  const port = eventLinkPort(configuredPort);
  const listener = bindLoopbackWebhook({ port, active: links.any, signal: stop.signal, dispatch,
    // Receipt failures use fixed HTTP responses. Request data stays out of diagnostics.
    report: (phase, error) => {
      if (phase === 'receive') receiptFailure(error);
      else report?.({ operation: 'eventLink.listen', error });
    },
    problemChanged: changed,
  });
  return {
    links, events, listener,
    address: (id: string) => `http://127.0.0.1:${port}/event-links/${id}`,
    close: async () => { stop.abort(); listener.stop(); await listener.drain(); },
  };
}
