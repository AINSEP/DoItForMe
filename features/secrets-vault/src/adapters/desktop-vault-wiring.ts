import { mcpVaultKeyEnv, vaultKeyFiles } from '@difm/contracts';
import type { VaultRedaction } from './ports.ts';
import path from 'node:path';
import { AesGcmSecretSealer, EnvOrFileKeyring } from '@jini-ai/platform/secrets';

const keyEnvironmentName = mcpVaultKeyEnv;

export function omitDesktopVaultKey({ env }: { env: NodeJS.ProcessEnv }) {
  return Object.fromEntries(Object.entries(env).filter(([name]) => name.toUpperCase() !== keyEnvironmentName));
}

export function desktopMcpVaultCrypto({ userData, env, rememberSecret }: { userData: string; env: NodeJS.ProcessEnv; rememberSecret: VaultRedaction['rememberSecret'] }) {
  rememberSecret(env[keyEnvironmentName]?.trim());
  const keyring = new EnvOrFileKeyring({
    env: { read: ({ name }) => env[name] }, envVarName: keyEnvironmentName,
    keyFilePath: path.join(userData, vaultKeyFiles[2]), hkdfSalt: 'ai.difm.desktop/vault/v1',
    allowFileFallback: true, allowFileAutoGenerate: true,
  });
  return { keyring, sealer: new AesGcmSecretSealer({ keyring }), workspaceId: 'difm' };
}
