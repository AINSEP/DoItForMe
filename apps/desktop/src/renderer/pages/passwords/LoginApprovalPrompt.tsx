import { useMemo } from 'react';
import { LoginApprovalPrompt as Prompt } from '@difm/secrets-vault/react';
import type { LoginsBridge } from '@difm/contracts';
import { vaultLoginActions } from '../../bridge.ts';
import { WorkspaceDialog } from '../../shared/WorkspaceDialog.tsx';

export function LoginApprovalPrompt({ bridge }: { bridge?: LoginsBridge }) {
  const actions = useMemo(() => bridge && vaultLoginActions(bridge), [bridge]);
  return <Prompt bridge={actions} WorkspaceDialog={WorkspaceDialog} />;
}
