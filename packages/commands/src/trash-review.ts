/** A person's own delete stays card-free because undo covers it. The assistant asks first. */
export const agentDestructive = (_: unknown, caller: { actor: 'user' | 'agent' }) =>
  caller.actor === 'agent' ? 'destructive' as const : 'local-reversible' as const;

/** The card names the item, so nobody approves a bare ID. */
export const trashReview = (kind: string, name: string) => ({
  title: `Move ${kind} to Trash?`, confirmLabel: 'Move to Trash',
  detail: `${name}\n\nIt goes to Trash, where you can restore it.`,
});
