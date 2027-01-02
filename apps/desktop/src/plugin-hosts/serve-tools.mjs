import { createMcpToolServer } from '@jini-ai/mcp';

/**
 * Runs the tools a bundled plugin exports from its `tools.mjs` over stdio. Each tool is `{ run(args, signal), inputSchema, … }`.
 * A plugin can also export `server`: `secret` never leaves in a reply, and `textResult: false` is for tools whose cards
 * show the structured result alone.
 */
export async function serveTools({ tools, server: { name = 'agent-plugin', secret, textResult = true } = {} }) {
  const scrub = (_, value) => secret && typeof value === 'string' ? value.replaceAll(secret, '[redacted]') : value;
  const safe = (value) => JSON.parse(JSON.stringify(value, scrub));
  // The runtime hides a thrown message behind a reference number, so the assistant is told here what went wrong.
  const handle = (run) => async ({ args, ctx }) => {
    try {
      const structuredContent = safe(await run(args, ctx.signal));
      return { content: textResult ? [{ type: 'text', text: JSON.stringify(structuredContent) }] : [], structuredContent };
    } catch (error) {
      return safe({ isError: true, content: [{ type: 'text', text: error instanceof Error ? error.message : 'The plugin could not finish this request. Check the input and try again.' }] });
    }
  };
  await createMcpToolServer({ name, version: '1.0.0', resolveBaseUrl: () => 'http://localhost',
    tools: Object.entries(tools).map(([name, { run, ...tool }]) => ({ name, description: name, ...tool, handler: handle(run) })),
  }, { resultPaging: false }).run({});
}
