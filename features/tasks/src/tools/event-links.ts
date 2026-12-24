import { eventLinkCopy, eventLinkTaskCopy } from '../core/tasks-i18n.ts';
import { redactSecrets } from '@difm/contracts';
import { revisionBinding } from '@difm/commands';
import type { z } from 'zod';
import { eventLinkChange, eventLinkConfig, eventLinkDisposition } from '../core/event-links/settings.ts';
import type { bindEventLinkSettings } from '../adapters/event-links/settings.ts';
import { command, emptyInput, jsonOutput, type TaskCommandSink } from './shared.ts';

type Settings = ReturnType<typeof bindEventLinkSettings>;

function serializeEventChanges() {
  let writes = Promise.resolve();
  return <T,>(work: () => Promise<T>) => {
    const next = writes.then(work);
    writes = next.then(() => undefined, () => undefined);
    return next;
  };
}

type LinkAction = z.output<typeof eventLinkChange>['action'];

const changeTitles = {
  replace: 'Replace secret for', resume: 'Resume', delete: 'Delete', 'end-overlap': 'End previous secret for', pause: 'Pause',
} as const satisfies Record<LinkAction, string>;

function approval(name: string, board: string, action: string, detail: string = eventLinkCopy.approval) {
  return { title: action + ' event link', detail, confirmLabel: action,
    rows: [{ label: eventLinkTaskCopy.source, value: name }, { label: eventLinkCopy.approvalTarget, value: board }] };
}

function changeCard(settings: Settings, { id, action, endNow }: z.output<typeof eventLinkChange>) {
  const link = settings.getLink(id);
  const board = settings.targetName(link.targetId);
  const count = String(settings.pendingEvents(id));
  const warnings: Partial<Record<LinkAction, string>> = {
    delete: eventLinkCopy.deleteWarning.replace('{count}', count),
    'end-overlap': eventLinkCopy.endOverlapWarning,
    ...(endNow && { replace: eventLinkCopy.endOverlapWarning }),
  };
  const card = approval(link.name, board, changeTitles[action], warnings[action]);
  return action === 'delete' ? { ...card, rows: [...card.rows, { label: eventLinkCopy.eventsRow, value: count }] } : card;
}

function dismissCard(settings: Settings, id: string) {
  const event = settings.getEvent(id);
  const link = settings.getLink(event.linkId);
  return { title: 'Dismiss incoming event', detail: eventLinkCopy.dismissWarning, confirmLabel: 'Dismiss',
    rows: [{ label: eventLinkCopy.eventRow, value: redactSecrets({ input: event.title ?? eventLinkCopy.untitledEvent }) },
      { label: eventLinkTaskCopy.source, value: link.name },
      { label: eventLinkCopy.approvalTarget, value: settings.targetName(link.targetId) }] };
}

/** The state an approval was given for: a card approved for one state does not run on another. */
function changeState(settings: Settings, id: string) {
  const link = settings.getLink(id);
  return JSON.stringify([link.revision, settings.targetName(link.targetId), settings.pendingEvents(id)]);
}

function eventState(settings: Settings, { id, action }: z.output<typeof eventLinkDisposition>) {
  if (action !== 'dismiss') return action;
  const event = settings.getEvent(id);
  return JSON.stringify([event, settings.getLink(event.linkId).revision]);
}

function linkRisk(action: LinkAction) {
  switch (action) {
    case 'delete':
    case 'end-overlap': return 'destructive';
    case 'resume':
    case 'replace': return 'external';
    default: return 'local-reversible';
  }
}

export function registerEventLinkCommands({ registry, settings }: { registry: TaskCommandSink; settings: Settings }) {
  const serialize = serializeEventChanges();
  registry.register(command({ id: 'eventLink.overview', input: emptyInput, output: jsonOutput, risk: 'read',
    description: 'List saved event links, task boards or lists available as targets, and incoming events that need attention. Includes link IDs, signing profiles, state and local addresses. View a newly created signing secret in the Event links panel.\nKeywords: event links, incoming webhooks, failed event deliveries. Examples: "Show my event links"; "Which incoming events need attention?".',
    apply: (_, { actor }) => settings.overview(actor === 'user') }));
  registry.register(command({ id: 'eventLink.create', approvalCopy: { title: 'Create this event link?', summary: 'Opens an address where another service can send events that become tasks.', actionVerb: 'Create' }, input: eventLinkConfig, output: jsonOutput, risk: 'external',
    requiresRendererApproval: true, agentNeedsPerson: true, serialize,
    description: 'Create an event link targeting an enabled task board or list from eventLink.overview. Only boards and lists whose required fields an event can fill are offered. Choose standard or github and map named JSON fields for title and optional details. Set a fallback title and optional default priority and labels. Asks for approval before opening the link. The result points the person to the Event links panel to view its signing secret once.\nKeywords: create event link, connect incoming webhook, auto-create task. Examples: "Create a GitHub event link for my To-dos"; "Set up a Standard Webhooks link using the subject field".',
    approvalBinding: revisionBinding('1', 'event-link-target', eventLinkConfig, ({ targetId }) => JSON.stringify(settings.targets().find(({ id }) => id === targetId) ?? null)),
    approval: ({ name, targetId }) => approval(name, settings.targetName(targetId), 'Create'),
    apply: settings.create }));
  registry.register(command({ id: 'eventLink.change', approvalCopy: { title: 'Change this event link?', summary: 'Changes, pauses or deletes the link. A deleted link’s waiting events are removed and cannot be restored.', actionVerb: 'Confirm' }, input: eventLinkChange, output: jsonOutput, risk: 'external',
    // The assistant gets a card for these; the person's own clicks do not.
    agentNeedsPerson: ({ action }) => linkRisk(action) !== 'local-reversible',
    riskFor: ({ action }) => linkRisk(action), serialize,
    description: 'Manage an event link by ID from eventLink.overview. Actions are pause, resume, replace, end-overlap, and delete. Replacing starts a 24-hour overlap unless endNow is true. End-overlap invalidates the previous secret immediately. Resume, replace, end-overlap, and delete ask for approval. Deleting also removes the link\'s waiting and failed events. The Event links panel shows a replacement signing secret once.\nKeywords: pause event link, resume webhook, rotate event secret, delete event link. Examples: "Pause the GitHub event link"; "Replace the event secret and end the old one now".',
    approvalBinding: revisionBinding('2', 'event-link', eventLinkChange, ({ id }) => changeState(settings, id)),
    approval: (input) => changeCard(settings, input),
    apply: settings.change }));
  registry.register(command({ id: 'eventLink.event', input: eventLinkDisposition, output: jsonOutput,
    risk: 'local-reversible', serialize,
    riskFor: ({ action }) => action === 'dismiss' ? 'destructive' : 'local-reversible',
    agentNeedsPerson: ({ action }) => action === 'dismiss',
    approvalBinding: revisionBinding('1', 'event-link-event', eventLinkDisposition, (input) => eventState(settings, input)),
    approval: ({ id }) => dismissCard(settings, id),
    description: 'Retry or dismiss an incoming event that needs attention using its ID from eventLink.overview. Retry uses the saved task fields and original link and creates a task if the target is available. Dismiss resolves the event with no task and asks for approval.\nKeywords: retry incoming event, dismiss failed webhook delivery. Examples: "Retry the event after I restore its task board"; "Dismiss the failed incoming event".',
    apply: settings.event }));
}
