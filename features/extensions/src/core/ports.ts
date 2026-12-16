import type { AskChatApproval, BrowserControl, ChatContextSlot, ChatToolProfile, PhoneScope, VaultReference, VaultCredentialUse, VaultActor } from '@difm/contracts';
export type { AskChatApproval };

export interface ExtensionChatScope extends Pick<ChatContextSlot, 'libraryChatId'> {
  approveInChat?: AskChatApproval;
  scheduled?: boolean;
  channelMessage?: boolean;
  phone?: Partial<Pick<PhoneScope, 'check' | 'confirm'>>;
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
