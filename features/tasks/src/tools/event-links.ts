import { eventLinkCopy, eventLinkTaskCopy } from '../core/tasks-i18n.ts';
import { revisionBinding } from '@difm/commands';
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

function approval(name: string, board: string, action: string) {
  return { title: action + ' event link', detail: eventLinkCopy.approval, confirmLabel: action,
    rows: [{ label: eventLinkTaskCopy.source, value: name }, { label: eventLinkCopy.approvalTarget, value: board }] };
}

function linkRisk(action: 'pause' | 'resume' | 'replace' | 'end-overlap' | 'delete') {
  switch (action) {
    case 'delete': return 'destructive';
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
  registry.register(command({ id: 'eventLink.create', input: eventLinkConfig, output: jsonOutput, risk: 'external',
    requiresRendererApproval: true, agentNeedsPerson: true, serialize,
    description: 'Create an event link targeting an enabled task board or list from eventLink.overview. Choose standard or github and map named JSON fields for title and optional details. Set a fallback title and optional default priority and labels. Asks for approval before opening the link. The result points the person to the Event links panel to view its signing secret once.\nKeywords: create event link, connect incoming webhook, auto-create task. Examples: "Create a GitHub event link for my To-dos"; "Set up a Standard Webhooks link using the subject field".',
    approvalBinding: revisionBinding('1', 'event-link-target', eventLinkConfig, ({ targetId }) => JSON.stringify(settings.targets().find(({ id }) => id === targetId) ?? null)),
    approval: ({ name, targetId }) => approval(name, settings.targetName(targetId), 'Create'),
    apply: settings.create }));
  registry.register(command({ id: 'eventLink.change', input: eventLinkChange, output: jsonOutput, risk: 'external',
    requiresRendererApproval: true, agentNeedsPerson: ({ action }) => linkRisk(action) !== 'local-reversible',
    riskFor: ({ action }) => linkRisk(action), serialize,
    description: 'Manage an event link by ID from eventLink.overview. Actions are pause, resume, replace, end-overlap, and delete. Replacing starts a 24-hour overlap unless endNow is true. End-overlap invalidates the previous secret immediately. Resume, replace, and delete ask for approval. The Event links panel shows a replacement signing secret once.\nKeywords: pause event link, resume webhook, rotate event secret, delete event link. Examples: "Pause the GitHub event link"; "Replace the event secret and end the old one now".',
    approvalBinding: revisionBinding('1', 'event-link', eventLinkChange, ({ id }) => {
      const link = settings.getLink(id);
      return JSON.stringify([link.revision, settings.targetName(link.targetId)]);
    }),
    approval: ({ id, action }) => {
      const link = settings.getLink(id);
      return approval(link.name, settings.targetName(link.targetId), action === 'replace' ? 'Replace secret for' : action === 'resume' ? 'Resume' : 'Delete');
    },
    apply: settings.change }));
  registry.register(command({ id: 'eventLink.event', input: eventLinkDisposition, output: jsonOutput,
    risk: 'local-reversible', serialize,
    description: 'Retry or dismiss an incoming event that needs attention using its ID from eventLink.overview. Retry uses the saved task fields and original link and creates a task if the target is available. Dismiss resolves the event with no task.\nKeywords: retry incoming event, dismiss failed webhook delivery. Examples: "Retry the event after I restore its task board"; "Dismiss the failed incoming event".',
    apply: settings.event }));
}
