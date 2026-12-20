import { randomUUID } from 'node:crypto';
import { approvalLifetimeMs, type LoginApproval, type LoginDecision } from '@difm/contracts';
import type { ToolExecutionOptions } from '@jini-ai/core';

type ApprovalCaller = { signal?: AbortSignal; tool?: { options?: ToolExecutionOptions } };

export function createLoginApprovals(changed: () => void) {
  const pending = new Map<string, { approval: LoginApproval; finish: (decision: LoginDecision) => void }>();
  return {
    async ask(details: Omit<LoginApproval, 'id'>, caller: ApprovalCaller) {
      const signal = caller.signal;
      if (!signal || signal.aborted) return 'deny';
      const id = randomUUID();
      const report = caller.tool?.options?.onApprovalStateChange;
      return new Promise<LoginDecision>((resolve) => {
        const expire = () => finish('deny', 'expired');
        const timer = setTimeout(expire, approvalLifetimeMs);
        timer.unref();
        const finish = (decision: LoginDecision, status: 'declined' | 'approved' | 'expired' = decision === 'deny' ? 'declined' as const : 'approved' as const) => {
          pending.delete(id);
          clearTimeout(timer);
          signal.removeEventListener('abort', expire);
          report?.({ pending: false, decision: status });
          resolve(decision);
          changed();
        };
        pending.set(id, { approval: { id, ...details }, finish });
        signal.addEventListener('abort', expire, { once: true });
        report?.({ pending: true });
        changed();
      });
    },
    list: () => [...pending.values()].map(({ approval }) => approval),
    decide: ({ id, decision }: { id: string; decision: LoginDecision }) => { pending.get(id)?.finish(decision); },
    close: () => { for (const { finish } of pending.values()) finish('deny'); },
  };
}
