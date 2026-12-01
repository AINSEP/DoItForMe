import { serve } from './rpc.mjs';

const endpoint = 'https://mcp.higgsfield.ai/mcp';
const federation = process.env.DIFM_MCP_CLIENT_MODULE ?? '@jini-ai/mcp/federation';

async function withSession({ credential, signal, run }) {
  if (typeof credential !== 'string' || !/^[\x21-\x7e]{1,16000}$/u.test(credential)) return { signInRequired: true };
  const client = await import(federation);
  let session;
  try {
    session = await client.connectMcpHttpSession({
      messages: client.defaultFederationMessages,
      exchange: client.createFetchMcpHttpExchange({
        fetch: (url, init) => fetch(url, { ...init, redirect: 'error', signal: AbortSignal.any([signal, init?.signal ?? signal]) }),
      }),
      spec: { url: endpoint, headers: {} }, requestTimeoutMs: 25_000,
      clientInfo: { name: 'Do It For Me', version: '1.0.0' },
      bearerToken: async () => credential,
    });
    const value = await run(session);
    return { value: JSON.parse(JSON.stringify(value).replaceAll(credential, '[redacted]')) };
  } catch (error) {
    if (error instanceof client.McpAuthFailedError) return { signInRequired: true };
    throw new Error('The Higgsfield request did not complete.');
  } finally {
    await session?.close({});
  }
}

const props = { type: 'object', properties: { credential: { type: 'string' }, tool: { type: 'string' }, args: { type: 'object' } }, required: ['credential'] };
serve({
  proxy_list: { inputSchema: props, run: (input, signal) => withSession({ credential: input.credential, signal,
    run: (session) => session.listTools() }) },
  proxy_call: { inputSchema: props, run: (input, signal) => withSession({ credential: input.credential, signal,
    run: (session) => session.callTool({ name: input.tool, arguments: input.args }, { signal }) }) },
});
