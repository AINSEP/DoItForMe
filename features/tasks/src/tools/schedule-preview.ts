import { CommandRefusal, type ApprovalPreview } from '@difm/commands';
import { redactSecrets, type DesktopSchedule, type DesktopScheduleInput, type ScheduleContext } from '@difm/contracts';

type Row = { label: string; value: string };
type Targets = ScheduleContext['deliveryTargets'];
export type ScheduleCardPorts = { deliveryTargets: () => Targets };

const safe = (input: string) => redactSecrets({ input });
export const cardText = (input: string) => {
  const text = safe(input);
  return text.length > 2000 ? text.slice(0, 2000) + '…' : text;
};

function jobRow(job: DesktopScheduleInput['job']): Row {
  switch (job.handler) {
    case 'reminder': return { label: 'Reminder text', value: cardText(job.input.text) };
    case 'run-prompt': return { label: 'Prompt', value: cardText(job.input.prompt) };
    case 'watch-url': return { label: 'Checks this page', value: cardText(job.input.url) };
    case 'watch-feed': return { label: 'Checks for new posts', value: cardText([job.input.url, ...(job.input.keywords ?? [])].join('\n')) };
    case 'chat-retention': return { label: 'Cleans up old chats', value: `${job.input.thresholdBytes} bytes` };
  }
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
  return { title: confirmLabel, confirmLabel, detail: safe(schedule.name), rows: [
    jobRow(schedule.job), { label: 'Delivers to', value: destination(schedule.delivery, targets) }, ...extra,
  ] };
}

/** A retry resends a stored message, so the card shows that message and destination, not the schedule's current ones. */
export function retryCard(sent: { title: string; body: string; label: string } | undefined): ApprovalPreview {
  if (!sent) throw new CommandRefusal('INPUT', 'This delivery is no longer available.');
  return { title: 'Retry delivery', confirmLabel: 'Retry delivery', detail: safe(sent.title), rows: [
    { label: 'Delivers to', value: safe(sent.label) }, { label: 'Message', value: cardText(sent.body) },
  ] };
}
