import { eventLinkCopy } from '../../core/tasks-i18n.ts';
import { CommandRefusal } from '@difm/commands';
import type { EventLinkChange, EventLinkConfig, EventLinkDisposition, EventLinkDispositionResult, EventLinkOverview, EventLinkTargetCheck } from '../../core/event-links/settings.ts';
import type { bindIncomingEvents } from './events.ts';
import type { bindEventLinks, SavedEventLink } from './links.ts';

type Vault = {
  create: (id: string, profile: EventLinkConfig['profile']) => Promise<void>;
  replace: (id: string, profile: EventLinkConfig['profile'], endNow: boolean) => Promise<void>;
  endOverlap: (id: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  status: (id: string) => Promise<{ unseen: boolean; overlap: boolean }>;
  reveal: (id: string) => Promise<string | undefined>;
};
type Ports = {
  links: ReturnType<typeof bindEventLinks>; events: ReturnType<typeof bindIncomingEvents>; vault: Vault;
  targets: () => EventLinkTargetCheck[]; newId: () => string; address: (id: string) => string;
  unavailable: () => boolean; changed: () => void;
};

async function safe<T>(work: () => Promise<T>) {
  try { return await work(); } catch (error) {
    if (error instanceof CommandRefusal) throw error;
    throw new CommandRefusal('UNAVAILABLE');
  }
}

const retryFailures = {
  'target-unavailable': eventLinkCopy.retryMissingTarget,
  'unusable-fields': eventLinkCopy.retryInvalidFields,
} as const;

function retryResult(id: string, reason: keyof typeof retryFailures | undefined): EventLinkDispositionResult {
  return { id, action: 'retry', created: !reason, ...(reason && { message: retryFailures[reason] }) };
}

function checkTarget(target: EventLinkTargetCheck | undefined, priority: EventLinkConfig['priority']) {
  if (!target || (priority && !target.priority)) throw new CommandRefusal('INPUT');
  if (target.missing.length) {
    throw new CommandRefusal('INPUT', eventLinkCopy.unfillableTarget.replace('{name}', target.name).replace('{fields}', target.missing.join(', ')));
  }
  if (target.priorityRequired && !priority) throw new CommandRefusal('INPUT', eventLinkCopy.priorityNeeded.replace('{name}', target.name));
}

function offered(targets: EventLinkTargetCheck[]) {
  return targets.filter(({ missing }) => !missing.length).map(({ missing: _missing, ...target }) => target);
}

function bindLinkManagement({ links, vault, newId, changed, targets }: Ports) {
  const getLink = (id: string) => {
    const link = links.findLink(id);
    if (!link) throw new CommandRefusal('INPUT');
    return link;
  };
  const targetName = (id: string) => targets().find((target) => target.id === id)?.name ?? id;
  const remove = async (link: SavedEventLink) => {
    if (!links.setPaused(link, true)) throw new CommandRefusal('CHANGED');
    changed();
    await vault.remove(link.id);
    if (!links.remove(getLink(link.id))) throw new CommandRefusal('CHANGED');
  };
  return {
    getLink, targetName,
    create: (config: EventLinkConfig) => safe(async () => {
      checkTarget(targets().find(({ id }) => id === config.targetId), config.priority);
      const id = newId();
      await vault.create(id, config.profile);
      try { links.add(id, config); } catch (error) {
        await vault.remove(id);
        throw error;
      }
      changed();
      return { id, name: config.name, message: eventLinkCopy.created };
    }),
    change: ({ id, action, endNow }: EventLinkChange) => safe(async () => {
      const link = getLink(id);
      if (action === 'delete') await remove(link);
      else {
        if (action === 'replace') await vault.replace(id, link.profile, endNow === true);
        if (action === 'end-overlap') await vault.endOverlap(id);
        if (!links.setPaused(link, action === 'pause' || (action !== 'resume' && link.paused))) throw new CommandRefusal('CHANGED');
      }
      changed();
      return { id, action };
    }),
  };
}

export function bindEventLinkSettings(ports: Ports) {
  const { links, events, vault, targets, address, unavailable, changed } = ports;
  const management = bindLinkManagement(ports);
  return {
    ...management, targets,
    pendingEvents: (linkId: string) => events.pending(linkId),
    getEvent: (id: string) => {
      const event = events.find(id);
      if (!event) throw new CommandRefusal('INPUT');
      return event;
    },
    overview: (owner: boolean): Promise<EventLinkOverview> => safe(async () => {
      const saved = await Promise.all(links.list().map(async ({ revision: _revision, ...link }) => ({
        ...link, address: address(link.id), targetName: management.targetName(link.targetId), ...await vault.status(link.id),
        pending: events.pending(link.id),
        // GitHub signs the body only, so its delivery id cannot be trusted to tell two deliveries apart.
        ...(link.profile === 'github' && { note: eventLinkCopy.githubDuplicates }),
      })));
      const attention = events.attention().map(({ details: _details, title, ...event }) => ({ ...event, title: owner ? title : null }));
      return { links: saved, targets: offered(targets()), attention, listenerUnavailable: unavailable() };
    }),
    event: ({ id, action }: EventLinkDisposition): Promise<EventLinkDispositionResult> => safe(async () => {
      const handled = action === 'retry' ? events.retry(id) : events.dismiss(id);
      if (!handled) throw new CommandRefusal('INPUT');
      changed();
      return action === 'retry' ? retryResult(id, events.failure(id)) : { id, action };
    }),
    reveal: (id: string) => safe(async () => {
      management.getLink(id);
      const secret = await vault.reveal(id);
      changed();
      return secret ?? null;
    }),
  };
}
