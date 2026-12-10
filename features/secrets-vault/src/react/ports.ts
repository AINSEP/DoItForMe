import type { ComponentType, FormEventHandler, InputHTMLAttributes, ReactNode } from 'react';
import type { ApiKeysBridge, LoginRequest, LoginResults, SecretSummary, SecretsBridge } from '@difm/contracts';

export type VaultDialogUi = {
  WorkspaceDialog: ComponentType<{ title: string; size?: 'small' | 'medium'; pending?: boolean; onClose: () => void; children: ReactNode }>;
  WorkspaceConfirmation: ComponentType<{ title: string; confirmLabel: string; body: ReactNode; pending?: boolean;
    tone?: 'danger'; onCancel: () => void; onConfirm: () => void | Promise<void> }>;
  DialogForm: ComponentType<{ onSubmit: FormEventHandler<HTMLFormElement>; actions: ReactNode; children: ReactNode }>;
  VaultSecretInput: ComponentType<InputHTMLAttributes<HTMLInputElement> & { label: string; toggleLabels: { show: string; hide: string } }>;
  IconButton: ComponentType<{ label: string; icon: string; disabled?: boolean; onClick: () => void }>;
};

export type VaultPageUi = VaultDialogUi & {
  PageHeading: ComponentType<{ kicker: string; title: string; description: string }>;
  EmptyState: ComponentType<{ title: string }>;
  TabBar: ComponentType<{ tabs: { id: string; label: string }[]; active: string; select: (id: string) => void; group: string; label: string }>;
  TabPanel: ComponentType<{ active: string; group: string; children: ReactNode }>;
  ApiKeysDialog: ComponentType<{ bridge: ApiKeysBridge; openLink?: (input: { url: string }) => Promise<void>;
    initialSection: 'custom'; close: () => void; managed: () => void; saved: () => void }>;
};

export type LoginViewActions = {
  run<R extends LoginRequest>(input: R): Promise<LoginResults[R['action']]>;
  onChanged(listener: () => void): () => void;
  copyText(value: string): Promise<void>;
  saveCsv(): Promise<void>;
  /** Turns "Redact in chat" on or off for one website password through logins.set_redact_in_chat. */
  runSetRedact?(input: { id: string; on: boolean }): Promise<void>;
};
export type SecretViewActions = {
  list(): Promise<SecretSummary[]>;
  runCreate(input: Parameters<SecretsBridge['create']>[0]): Promise<void>;
  runRotate(input: Parameters<SecretsBridge['rotate']>[0]): Promise<void>;
  runDelete(input: Parameters<SecretsBridge['delete']>[0]): Promise<void>;
  /** Turns "Redact in chat" on or off through the secrets.set_redact_in_chat command. */
  runSetRedact?(input: Parameters<SecretsBridge['delete']>[0] & { on: boolean }): Promise<void>;
};
export type KeyViewActions = {
  apiKeys?: ApiKeysBridge;
  openLink?: (input: { url: string }) => Promise<void>;
  runOpen?: () => Promise<void>;
};
