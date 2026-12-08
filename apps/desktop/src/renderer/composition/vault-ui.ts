import type { VaultDialogUi } from '@difm/secrets-vault/react';
import { DialogForm, WorkspaceConfirmation, WorkspaceDialog } from '../shared/WorkspaceDialog.tsx';
import { IconButton } from '../shared/IconButton.tsx';
import { VaultSecretInput } from '../components/VaultSecretInput.tsx';

export const vaultDialogUi = { DialogForm, WorkspaceConfirmation, WorkspaceDialog, IconButton, VaultSecretInput } satisfies VaultDialogUi;
