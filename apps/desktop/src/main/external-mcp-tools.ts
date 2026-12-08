import { buildExternalMcpTools as createCatalog } from '@difm/extensions/tools';
import { observeExternalRisk } from './composition/bridges/admin-activity.ts';
import { callWithCredential, type CredentialTools } from './external-mcp-elicitation.ts';
import { callTaskExternalRead, taskReadAllowed } from './task-runner-external.ts';

export type { ExternalWriteGate } from '@difm/extensions/tools';

export function buildExternalMcpTools({ credentials, ...ports }: Omit<Parameters<typeof createCatalog>[0], 'host' | 'credentialCall'> & {
  credentials?: CredentialTools;
}) {
  return createCatalog({
    ...ports, credentialCall: credentials && ((input) => callWithCredential({ ...input, credentials })),
    host: { observeRisk: observeExternalRisk, callTaskExternalRead, taskReadAllowed },
  });
}
