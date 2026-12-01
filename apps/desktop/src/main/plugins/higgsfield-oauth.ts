import { randomBytes } from 'node:crypto';
import { createMcpOAuth, type McpOAuthVault } from '@difm/mcp-oauth';
import { createOAuthUrlGuard, startLoopbackAuthorizationReceiver } from '@jini-ai/oauth';
import { createSystemClock } from '@jini-ai/platform/system';
import type { McpConnectionAdapter } from '../external-mcp-adapter.ts';
import { higgsfieldEndpoint, higgsfieldPluginId, isHiggsfieldHosted, usesHiggsfieldOAuth } from './higgsfield-package.ts';

const discoveryOrigins = new Set(['https://mcp.higgsfield.ai', 'https://higgsfield.ai']);
const readTools = new Set(['models_explore', 'job_status', 'jobs_wait', 'show_generations', 'show_generation_by_ids']);

type Ports = {
  vault: McpOAuthVault;
  fetch: typeof globalThis.fetch; openBrowser: (input: { url: string }) => Promise<void>;
  confirmCall: NonNullable<ReturnType<McpConnectionAdapter['policy']>['confirmCall']>;
};

export function bindHiggsfieldMcp({ vault, fetch, openBrowser, confirmCall }: Ports): McpConnectionAdapter {
  const guard = createOAuthUrlGuard({ assertAllowed: ({ url }) => {
    if (!discoveryOrigins.has(url.origin)) throw new Error('Unexpected Higgsfield OAuth origin.');
  } });
  const oauth = createMcpOAuth({
    identity: { clientDisplayName: 'Do It For Me', softwareId: 'ai.difm.desktop' }, resourceUrl: higgsfieldEndpoint, guard,
    fetchFn: ({ url }, options) => fetch(url, { ...options, redirect: 'error' }),
    clock: createSystemClock(), randomBytesFn: ({ byteLength }) => randomBytes(byteLength),
    listen: startLoopbackAuthorizationReceiver, vault, openBrowser,
  });
  return {
    authorize: async (source) => {
      if (!usesHiggsfieldOAuth(source)) return;
      try { await oauth.authorize(); }
      catch { throw new Error('Higgsfield sign-in did not complete. Open the connect card to try again.'); }
    },
    bearerFor: (source) => usesHiggsfieldOAuth(source) ? async ({ url }, { signal } = {}) => {
      if (url !== higgsfieldEndpoint || signal?.aborted) return;
      const token = await oauth.bearer().catch(() => undefined);
      return signal?.aborted ? undefined : token;
    } : undefined,
    forget: (source) => { if (usesHiggsfieldOAuth(source)) oauth.forget(); },
    cancel: ({ pluginId }) => { if (pluginId === higgsfieldPluginId) oauth.cancel(); },
    requiresWrite: ({ source, tool }) => isHiggsfieldHosted(source) && !readTools.has(tool.name),
    policy: (source) => isHiggsfieldHosted(source) ? {
      hostConfirmation: ({ remoteName, declaredAnnotations }) =>
        readTools.has(remoteName) && declaredAnnotations?.readOnlyHint !== false ? 'none' : 'confirm',
      confirmCall,
    } : {},
    close: oauth.close,
  };
}
