import { useT } from '@jini-ai/ui';
import { useMemo } from 'react';
import { Passwords as PasswordsView } from '@difm/secrets-vault/react';
import type { LoginsBridge } from '@difm/contracts';
import { vaultLoginActions } from '../../bridge.ts';
import { vaultDialogUi } from '../../composition/vault-ui.ts';

export function Passwords({ bridge }: { bridge: LoginsBridge }) {
  const actions = useMemo(() => vaultLoginActions(bridge), [bridge]);
  return <PasswordsView bridge={actions} ui={vaultDialogUi} useTranslate={useT} />;
}
