import type { BrowserControl, ChatContextSlot, ChatToolProfile, VaultReference, VaultCredentialUse, VaultActor } from '@difm/contracts';
import type { ToolDescriptor } from '@jini-ai/core';

export type AskChatApproval = (proposal: {
  descriptor: Pick<ToolDescriptor, 'id' | 'inputSchema' | 'metadata'>;
  input?: unknown;
  details?: readonly { label: string; value: string; translateValue?: boolean }[];
  danger?: boolean;
  timeoutMs?: number;
  remember?: { label: string; accepted: () => void };
  signal: AbortSignal;
}) => Promise<boolean>;

export interface ExtensionChatScope extends Pick<ChatContextSlot, 'libraryChatId'> {
  approveInChat?: AskChatApproval;
  scheduled?: boolean;
  channelMessage?: boolean;
  phone?: unknown;
  toolProfile?: ChatToolProfile;
  browserChat?: true;
  browserControl?: BrowserControl;
  browserFixture?: true;
}

export type TrashActor = VaultActor;
export type PluginSecretRefs = { get(input: { pluginId: string; target: string }): string | undefined };
export type VaultStatusUse = VaultCredentialUse & { list(): Promise<readonly { id: string; label: string }[]> };
export type VaultScopedWrites = VaultCredentialUse & {
  create(input: { label: string; value: string; replaces?: VaultReference & { expectedRevision: number }; attach: (value: { id: string }) => void }): Promise<string>;
  delete(input: VaultReference): Promise<boolean>;
};

export type PublicWeb = (input: { url: string; signal: AbortSignal; log: (entry: { origin: string; status?: number }) => void }) =>
  Promise<{ text: string; contentType: string; url: string; canonicalUrl: string; observedAt: string }>;
