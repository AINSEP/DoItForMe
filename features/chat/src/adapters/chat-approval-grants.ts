import { createHash } from 'node:crypto';
import { redactData, type ApprovalProposal } from '@difm/contracts';

function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.entries(value).filter(([, item]) => item !== undefined)
    .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([key, entry]) => JSON.stringify(key) + ':' + canonical(entry)).join(',') + '}';
  return JSON.stringify(value) ?? 'null';
}

export function approvalKey(tool: string, target: unknown) {
  return 'action:' + createHash('sha256').update(canonical([tool, target])).digest('hex');
}

export function chatApprovalGrants() {
  const chats = new Map<string, Map<string, boolean>>();
  return {
    decision(chat: string, { descriptor, input, batch, batchable, browserAccessChoice, rememberKey }: ApprovalProposal) {
      if (batch || batchable === false || browserAccessChoice) return;
      const grants = chats.get(chat);
      if (!grants) return;
      const exact = input !== undefined && JSON.stringify(input) === JSON.stringify(redactData(input))
        ? grants.get(approvalKey(descriptor.id, input)) : undefined;
      if (exact !== undefined) return exact;
      if (rememberKey && grants.has('browser:' + rememberKey)) return true;
    },
    record(chat: string, decisions: readonly (readonly [string, boolean])[]) {
      const grants = chats.get(chat) ?? new Map<string, boolean>();
      for (const [key, value] of decisions) {
        grants.delete(key);
        // Only an approval is a standing grant. A denial must be asked again next time.
        if (value) grants.set(key, value);
      }
      while (grants.size > 256) grants.delete(grants.keys().next().value!);
      chats.delete(chat);
      chats.set(chat, grants);
      while (chats.size > 128) chats.delete(chats.keys().next().value!);
    },
  };
}
