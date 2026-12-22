import { CommandRefusal, type ApprovalPreview } from '@difm/commands';
import { browserAccessOptions, defaultBrowserAccess, redactSecrets, type DesktopSchedule, type DesktopScheduleInput, type ScheduleContext } from '@difm/contracts';
import type { SentDelivery } from '../adapters/schedule/ports.ts';

type Row = { label: string; value: string };
type Targets = ScheduleContext['deliveryTargets'];
export type ScheduleCardPorts = { deliveryTargets: () => Targets };

/** Cards are redacted but never shortened: the person is approving all of the text. */
export const cardText = (input: string) => redactSecrets({ input });

function jobRow(job: DesktopScheduleInput['job']): Row {
  switch (job.handler) {
    case 'reminder': return { label: 'Reminder text', value: cardText(job.input.text) };
    case 'run-prompt': return { label: 'Prompt', value: cardText(job.input.prompt) };
    case 'watch-url': return { label: 'Checks this page', value: cardText(job.input.url) };
    case 'watch-feed': return { label: 'Checks for new posts', value: cardText([job.input.url, ...(job.input.keywords ?? [])].join('\n')) };
    case 'chat-retention': return { label: 'Cleans up old chats', value: `${job.input.thresholdBytes} bytes` };
  }
}

/** Only a prompt run can use the browser, and full access lets it act without asking. */
function accessRows(job: DesktopScheduleInput['job']): Row[] {
  if (job.handler !== 'run-prompt') return [];
  const access = job.input.browserAccess ?? defaultBrowserAccess;
  return [{ label: 'Browser access', value: browserAccessOptions.find(({ value }) => value === access)!.label }];
}

function destination(delivery: DesktopScheduleInput['delivery'], targets: Targets) {
  if (!delivery) return 'Run log only';
  if (delivery.kind === 'desktop') return 'Desktop notification';
  const target = targets.find(({ id, pairingId }) => id === delivery.id && pairingId === delivery.pairingId);
  return target?.label ?? `${delivery.id} (not paired now)`;
}

/** The card for starting or resuming a saved schedule or watch: its name, its job and where results go. */
export function scheduleCard(ports: ScheduleCardPorts, schedule: DesktopSchedule, confirmLabel: string, extra: Row[] = []): ApprovalPreview {
  const targets = schedule.delivery?.kind === 'channel' ? ports.deliveryTargets() : [];
  return { title: confirmLabel, confirmLabel, detail: cardText(schedule.name), rows: [
    jobRow(schedule.job), { label: 'Delivers to', value: destination(schedule.delivery, targets) },
    ...accessRows(schedule.job), ...extra,
  ] };
}

/** A retry resends a stored message, so the card shows that message and destination, not the schedule's current ones. */
export function retryCard(sent: SentDelivery | undefined): ApprovalPreview {
  if (!sent) throw new CommandRefusal('INPUT', 'This delivery is no longer available.');
  return { title: 'Retry delivery', confirmLabel: 'Retry delivery', detail: cardText(sent.title ?? 'Scheduled delivery'), rows: [
    { label: 'Delivers to', value: cardText(sent.label ?? 'Destination not recorded') },
    { label: 'Message', value: cardText(sent.body ?? 'Message not recorded') },
  ] };
}
