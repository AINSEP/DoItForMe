import type { providerTurnAdapters, runProviderToolTurn, ProviderToolCall, ProviderToolDescriptor,
  ProviderToolResult, ProviderTurnEvent } from '@jini-ai/agent-runtime/providers/tool-turn';
import type { createAgentExecutor } from '@jini-ai/daemon';
import type { z } from 'zod';

type Factory = typeof createAgentExecutor;
type Run = ReturnType<Factory>['run'];
type Lifecycle = Parameters<Factory>[0]['lifecycle'];
type Bridge = NonNullable<NonNullable<Parameters<Factory>[1]>['mcpJsonInjection']>;
type Catalog = (input: { runId: string }) => readonly ProviderToolDescriptor[];
type RunAgentPayload = Extract<Parameters<Lifecycle['emit']>[0]['input'], { event: 'agent' }>['data'];
type ExtensionReporter = (input: { operation: string; error: unknown }) => void;
type Provider = Pick<Parameters<typeof runProviderToolTurn>[0], 'protocol' | 'model' | 'apiKey'>;
type FastApiKeys = { resolve: (model?: string) => Promise<Provider | undefined> };
type Runtime = {
  z: typeof z;
  classifyAgentServiceFailure: typeof import('@jini-ai/agent-runtime').classifyAgentServiceFailure;
  fastApiLabel: string;
  providerTurnAdapters: typeof providerTurnAdapters;
  runProviderToolTurn: typeof runProviderToolTurn;
  redactCardNumbers: (input: { input: string }) => string;
  redactData: <T>(input: T, options: { exactSecrets: readonly string[] }) => T;
  redactSecrets: (input: { input: string }, options?: { exactSecrets: readonly string[] }) => string;
  rememberSecret: (value: string) => void;
};
type CommandExecutor = (caller: { runId: string; bearer: string; daemonUrl: string }, request: { name: string; input?: unknown; signal?: AbortSignal }) => Promise<ProviderToolResult> | undefined;
type Ports = { executeCommand: CommandExecutor; keys: FastApiKeys; bridge: Bridge; lifecycle: Lifecycle; catalog: Catalog; report?: ExtensionReporter };

function countTokens(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function serviceError(event: Extract<ProviderTurnEvent, { type: 'error' }>) {
  // HTTP adapters also send the status on the event, outside the common turn type.
  return 'code' in event && typeof event.code === 'string' ? `HTTP ${event.code} ${event.message}` : event.message;
}

function bindProviderEvents({ lifecycle, runId, report, safeInput }: {
  safeInput: (input: unknown) => unknown;
  lifecycle: Lifecycle; runId: string; report?: ExtensionReporter;
}) {
  let writes = Promise.resolve<unknown>(undefined);
  let writeFailed = false;
  let providerError: string | undefined;
  let completedTokens = 0;
  let requestTokens = 0;
  const emit = (data: RunAgentPayload) => {
    writes = writes.then(() => lifecycle.emit({ runId, input: { event: 'agent', data } })).catch((error: unknown) => { writeFailed = true; report?.({ operation: 'extensions.fast_api.event', error }); });
  };
  return {
    emit,
    onEvent: (event: ProviderTurnEvent) => {
      if (event.type === 'error') providerError ??= serviceError(event);
      if (event.type === 'text_delta') emit({ type: 'text_delta', delta: event.delta });
      if (event.type === 'tool_use') emit({ type: event.type, id: event.id, name: event.name, input: safeInput(event.input) });
      if (event.type === 'tool_result') {
        // The delegated call already scrubbed its output before returning it to the provider.
        emit({ type: event.type, toolUseId: event.toolUseId, content: event.content, isError: event.isError });
        completedTokens += requestTokens;
        requestTokens = 0;
      }
      if (event.type === 'usage' && event.usage) {
        const { input_tokens, output_tokens, prompt_tokens, completion_tokens } = event.usage;
        requestTokens = Math.max(requestTokens, countTokens(input_tokens ?? prompt_tokens) + countTokens(output_tokens ?? completion_tokens));
        emit({ type: 'usage', usage: { input_tokens: completedTokens + requestTokens, output_tokens: 0 } });
      }
    },
    error: () => providerError,
    successful: async () => { await writes; return !writeFailed && providerError === undefined; },
  };
}

const turnFailed = 'The API turn could not finish. Check the provider key, model access and connection.';

type TurnOutcome = { code?: string; failure?: string; reason?: 'output_limit' };

// A cut-off reply ends as succeeded with its reason, so chat can say it is incomplete.
function turnOutcome({ stopReason, successful }: { stopReason: string | null; successful: boolean }): TurnOutcome {
  if (successful && stopReason === 'stop') return {};
  if (successful && stopReason === 'output_limit') return { reason: 'output_limit' };
  return { failure: apiFailure(stopReason) };
}

function apiFailure(stopReason: string | null) {
  return stopReason === 'max_tool_turns' ? 'The API turn reached its tool limit.' : turnFailed;
}

// The unpacked adapter cannot resolve the application dependencies inside ASAR.
export function bindFastApiRuntime({ z, fastApiLabel, classifyAgentServiceFailure, providerTurnAdapters, runProviderToolTurn, redactData, redactSecrets, redactCardNumbers, rememberSecret }: Runtime) {
  const blockSchema = z.union([
    z.object({ type: z.literal('text'), text: z.string() }),
    z.object({ type: z.literal('image'), mimeType: z.string(), data: z.string() }),
  ]);
  const toolResponse = z.object({
    result: z.object({ status: z.string(), output: z.unknown(), isError: z.boolean().optional() }).optional(),
    error: z.object({ message: z.string() }).optional(),
  });
  const contentEnvelope = z.object({ content: z.array(blockSchema), isError: z.boolean().optional() });

  function providerToolResult({ result, error }: z.infer<typeof toolResponse>, scrub: (text: string) => string): ProviderToolResult {
    if (!result) return { content: scrub(error?.message ?? 'The tool could not run.'), isError: true };
    const envelope = contentEnvelope.safeParse(result.output).data;
    if (!envelope || result.status !== 'completed') {
      return { content: scrub(JSON.stringify(result)), isError: result.status !== 'completed' || result.isError };
    }
    return { content: envelope.content.map((block) => block.type === 'text' ? { ...block, text: scrub(block.text) } : block),
      isError: envelope.isError ?? result.isError };
  }

  function bindDelegatedCall({ runId, bearer, bridge, signal, scrub, report, executeCommand }: {
    runId: string; bearer: string; bridge: Bridge; signal: AbortSignal; report?: ExtensionReporter; scrub: (text: string) => string; executeCommand: CommandExecutor;
  }) {
    return async ({ name, input, id }: ProviderToolCall): Promise<ProviderToolResult> => {
      signal.throwIfAborted();
      try {
        const command = executeCommand({ runId, bearer, daemonUrl: bridge.daemonUrl }, { name, input, signal });
        if (command) {
          const result = await command;
          const content = typeof result.content === 'string' ? scrub(result.content) : result.content.map((block) =>
            block.type === 'text' ? { ...block, text: scrub(block.text) } : block);
          return { content, isError: result.isError };
        }
        // CLI MCP callbacks enter this same run-authenticated route and tool executor.
        const response = await fetch(`${bridge.daemonUrl}/api/delegated-tool-calls`, {
          method: 'POST', redirect: 'error', signal, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bearer}` },
          body: JSON.stringify({ runId, toolUseId: id, toolId: name, input: input ?? {} }),
        });
        return providerToolResult(toolResponse.parse(await response.json()), scrub);
      } catch (error) {
        signal.throwIfAborted();
        report?.({ operation: 'extensions.fast_api.tool', error });
        return { content: 'The tool outcome is unavailable. Check the current state before retrying.', isError: true };
      }
    };
  }

  function bindApiTurn({ keys, bridge, lifecycle, catalog, report, executeCommand }: Ports) {
    return async ({ runId, prompt }: Parameters<Run>[0], options: Parameters<Run>[1], signal: AbortSignal): Promise<TurnOutcome> => {
      const provider = await keys.resolve(options?.model);
      const bearer = await bridge.credential?.({ runId });
      if (!provider || !bearer) return { failure: 'Save an API key for the selected preset in API keys.' };
      signal.throwIfAborted();
      rememberSecret(bearer);
      const scrub = (text: string) => redactCardNumbers({
        input: redactSecrets({ input: text }, { exactSecrets: [provider.apiKey, bearer] }),
      });
      const snapshot = () => catalog({ runId });
      const events = bindProviderEvents({ lifecycle, runId, report,
        safeInput: input => redactData(input, { exactSecrets: [provider.apiKey, bearer] }),
      });
      events.emit({ type: 'status', label: fastApiLabel, model: provider.model });
      try {
        const result = await runProviderToolTurn({
          ...provider, adapters: providerTurnAdapters, system: options?.systemPromptOverlay ?? '',
          messages: [{ role: 'user', content: prompt, images: options?.imageContents }],
          tools: snapshot(), executeTool: bindDelegatedCall({ runId, bearer, bridge, signal, scrub, report, executeCommand }),
          onEvent: events.onEvent,
        }, { signal, maxTokens: 2048, maxToolTurns: 6, getToolSnapshot: snapshot });
        const outcome = turnOutcome({ stopReason: result.stopReason, successful: await events.successful() });
        // Keep only the service category. Provider text may quote the request.
        const code = classifyAgentServiceFailure({ text: events.error() ?? '' });
        return code ? { ...outcome, code } : outcome;
      } finally {
        await events.successful();
      }
    };
  }

  function bindFastApiExecutor(ports: Ports): Run {
    const { lifecycle } = ports;
    const turn = bindApiTurn(ports);
    return async (input, options) => {
      const { runId } = input;
      const controller = new AbortController();
      const unsubscribe = lifecycle.onCancelRequested({ runId, listener: () => controller.abort() });
      const timeout = AbortSignal.timeout(5 * 60_000);
      const signal = AbortSignal.any([controller.signal, timeout]);
      let outcome: TurnOutcome = {};
      try { outcome = await turn(input, options, signal); }
      catch (error) { if (!signal.aborted) ports.report?.({ operation: 'extensions.fast_api.turn', error }); outcome = { failure: turnFailed }; }
      finally {
        unsubscribe();
        if (timeout.aborted) outcome = { failure: 'The API turn timed out.' };
        const { failure, reason, code } = outcome;
        try {
          if (failure && !controller.signal.aborted) await lifecycle.emit({ runId, input: { event: 'error', data: { message: failure, failure: code ? { code } : undefined } } });
        } finally {
          await lifecycle.finish({ runId, status: controller.signal.aborted ? 'cancelled' : failure ? 'failed' : 'succeeded',
            code: null, signal: null, resumable: false }, reason && !controller.signal.aborted ? { reason } : {});
        }
      }
    };
  }
  return bindFastApiExecutor;
}
