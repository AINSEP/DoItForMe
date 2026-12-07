import type { createAgentRuntimeBindings } from '@jini-ai/agent-runtime';

type Bindings = ReturnType<typeof createAgentRuntimeBindings>;
const idPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/iu;

function conversationId(line: string) {
  try {
    const frame = JSON.parse(line) as { event?: unknown; conversation_id?: unknown } | null;
    const id = frame?.event === 'init' ? frame.conversation_id : undefined;
    if (typeof id === 'string' && idPattern.test(id)) return id;
  } catch { /* The original parser handles malformed frames. */ }
}

export function bindAntigravityResume(bindings: Bindings): Bindings {
  const { defs, streams } = bindings;
  return { ...bindings,
    defs: { ...defs, get: (input) => {
      const def = defs.get(input);
      if (!def || input.id !== 'antigravity') return def;
      return { ...def, resumesSessionViaCli: true, buildArgs: (required, options) => {
        const args = def.buildArgs(required, options);
        const sessionId = options?.runtimeContext?.resumeSessionId;
        const scoped = options?.options?.nativeCapabilities?.userMcp === true;
        const resume = sessionId && idPattern.test(sessionId) ? ['--conversation', sessionId] : [];
        // Headless default mode honors Request Review instead of auto-running native commands.
        return [...(scoped ? ['--mode=default', '--disable-slash-commands'] : []), ...resume, ...args];
      } };
    } },
    streams: { ...streams, jsonEvents: (input) => {
      if (input.kind !== 'antigravity') return streams.jsonEvents(input);
      let sessionId: string | undefined;
      const parser = streams.jsonEvents({ ...input, onEvent: (event) => {
        input.onEvent(sessionId && event.type === 'status' && event.label === 'initializing' ? { ...event, sessionId } : event);
      } });
      // Jini's agy stdout policy supplies one sanitized NDJSON line per feed.
      return { ...parser, feed: ({ chunk }) => {
        if (!sessionId && chunk.includes('"conversation_id"')) sessionId = conversationId(chunk);
        parser.feed({ chunk });
      } };
    } },
  };
}
