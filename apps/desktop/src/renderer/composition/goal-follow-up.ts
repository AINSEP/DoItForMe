import { invoke, readBridge } from '../bridge.ts';

/** A chat goal waits for this window to claim its next try. One claim wins; the prompt goes out as a normal chat message. */
export const goalFollowUp = {
  async next({ conversationId }: { conversationId: string }) {
    const goal = await invoke('goal.get', { subject: { kind: 'chat', conversationId } }).catch(() => undefined);
    const attemptNo = goal?.attempts.at(-1)?.attemptNo;
    if (goal?.state !== 'continuing' || !attemptNo) return undefined;
    const claim = await invoke('goal.claimContinuation', { goalId: goal.id, attemptNo });
    return claim.won ? claim.prompt : undefined;
  },
  onChanged(listener: () => void) {
    return readBridge({ win: window })?.tasks?.onChanged({ listener }) ?? (() => {});
  },
};
