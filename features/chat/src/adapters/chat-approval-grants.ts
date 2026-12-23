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

type Grant = { approved: boolean; revision?: string };

/** Only input the card could show in full matches a grant. */
function exactGrant(grants: ReadonlyMap<string, Grant>, tool: string, input: unknown) {
  if (input === undefined || JSON.stringify(input) !== JSON.stringify(redactData(input))) return;
  return grants.get(approvalKey(tool, input));
}

export function chatApprovalGrants() {
  const chats = new Map<string, Map<string, Grant>>();
  return {
    decision(chat: string, { descriptor, input, batch, batchable, browserAccessChoice, rememberKey, revision }: ApprovalProposal) {
      if (batch || batchable === false || browserAccessChoice) return;
      const grants = chats.get(chat);
      if (!grants) return;
      const exact = exactGrant(grants, descriptor.id, input);
      // A target that changed since the checklist is asked about again.
      if (exact && exact.revision === revision) return exact.approved;
      if (rememberKey && grants.has('browser:' + rememberKey)) return true;
    },
    record(chat: string, decisions: readonly (readonly [key: string, approved: boolean, revision?: string])[]) {
      const grants = chats.get(chat) ?? new Map<string, Grant>();
      for (const [key, approved, revision] of decisions) {
        grants.delete(key);
        grants.set(key, { approved, revision });
      }
      while (grants.size > 256) grants.delete(grants.keys().next().value!);
      chats.delete(chat);
      chats.set(chat, grants);
      while (chats.size > 128) chats.delete(chats.keys().next().value!);
    },
  };
}
