import type { VaultSummary } from '@jini-ai/core/contracts/vault';

/** "Redact in chat" is off unless the owner turns it on for this secret (owner decision 2026-12-09). */
export function redactsInChat({ meta }: Pick<VaultSummary, 'meta'>) {
  return meta['redactInChat'] === true;
}

export function credentialWorksFor({ meta }: VaultSummary): string[] {
  const value = meta['worksFor'];
  return Array.isArray(value) ? value as string[] : [];
}

export function publicSecret({ row, usedBy }: { row: VaultSummary & { redactable?: boolean }; usedBy: string[] }) {
  const { id, label, last4, revision } = row;
  const worksFor = credentialWorksFor(row);
  return { id, label, last4, revision, usedBy, ...(worksFor.length ? { worksFor } : {}),
    redactInChat: redactsInChat(row), ...(row.redactable === undefined ? {} : { redactable: row.redactable }) };
}
