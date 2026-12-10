import type { BrowserAccess, DesktopScheduleInput, ScheduleProposal } from '@difm/contracts';

export function bindScheduleProposals({ now, newId, changed, validate, save }: {
  now: () => number; newId: () => string; changed: () => void;
  validate: (input: { input: DesktopScheduleInput }) => void;
  save: (input: { input: DesktopScheduleInput }) => unknown;
}) {
  const pending = new Map<string, ScheduleProposal & { expiresAt: number }>();
  const list = () => {
    for (const [id, proposal] of pending) {
      if (proposal.expiresAt <= now()) pending.delete(id);
    }
    return [...pending.values()].map(({ id, input }) => ({ id, input }));
  };
  const dismiss = ({ id }: { id: string }) => { pending.delete(id); changed(); };
  return {
    list, dismiss,
    propose: ({ input }: { input: DesktopScheduleInput }) => {
      validate({ input });
      if (list().length >= 20) throw new Error('Review the pending proposals in Work → Scheduled Jobs first.');
      const id = newId();
      pending.set(id, { id, input, expiresAt: now() + 60 * 60_000 });
      changed();
      return { id, status: 'awaiting confirmation', message: 'Review the exact schedule in Work → Scheduled Jobs to confirm creation.' };
    },
    confirm: ({ id, browserAccess }: { id: string; browserAccess?: BrowserAccess }) => {
      const proposal = list().find((item) => item.id === id);
      if (!proposal) throw new Error('This proposal expired or was already reviewed.');
      const { input } = proposal;
      const job = input.job;
      const schedule = save({ input: browserAccess && job.handler === 'run-prompt'
        ? { ...input, job: { ...job, input: { ...job.input, browserAccess } } } : input });
      dismiss({ id });
      return schedule;
    },
  };
}
