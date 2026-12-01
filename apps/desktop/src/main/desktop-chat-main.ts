import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { redactSecrets } from '@jini-ai/core';
import { createErrorCatalog } from '@jini-ai/core/errors/catalog';
import { mintToolErrorId } from '@jini-ai/core/errors/error-id';
import { createErrorReporter, type ErrorReporterPorts } from '@jini-ai/core/errors/reporter';
import { createAgentExecutor, createInMemoryEventLog } from '@jini-ai/daemon';
import { createAssistantHost } from '@jini-ai/daemon/host';
import { createJsonConversationStore } from '@jini-ai/daemon/host/store/json';
import { createNodeCredentialCrypto } from '@jini-ai/daemon/run-credentials';
import { createDurableJsonFile, createNodeDurableJsonPorts } from '@jini-ai/platform/fs/durable-json';
import { createSystemClock } from '@jini-ai/platform/system';
import type { ChatMessage } from '@jini-ai/chat';
import { assistantBridgeLease } from './assistant-bridge-lease.ts';
import { createDesktopAgentRuntime } from './desktop-agent-runtime.ts';
import { bindDesktopTurnPolicy, usesEmptyMcpConfig } from './desktop-agent-turn-policy.ts';
import { createAgentSelectionStore } from './desktop-agent-selection.ts';

function desktopReporter({ versions }: Pick<ErrorReporterPorts, 'versions'>) {
  return createErrorReporter({
    versions,
    ids: { newId: () => mintToolErrorId({ randomHex: ({ bytes }) => randomBytes(bytes).toString('hex') }) },
    clock: createSystemClock(),
    logger: console,
    observability: { reportError: () => {} },
    catalog: createErrorCatalog({ sentences: [], scopes: [] }),
  });
}

function createConversations({ userData }: { userData: string }) {
  const file = createDurableJsonFile({
    ...createNodeDurableJsonPorts({}),
    filePath: path.join(userData, 'chats', 'conversations.json'),
    notices: { prefix: 'difm-chat', lockTimeout: () => 'Could not lock the chat history file.' },
  });
  return createJsonConversationStore<ChatMessage>({ file, now: Date.now, newId: randomUUID });
}

const makeTextOnlyExecutor: typeof createAgentExecutor = (required, options = {}) => {
  const { mcpJsonInjection, ...unbridgedOptions } = options;
  if (!mcpJsonInjection) throw new Error('The assistant requires staged CLI configuration.');
  const unbridged = createAgentExecutor(required, unbridgedOptions);
  // Codex and Claude use Jini's staging and cleanup with an empty TOML or JSON config.
  const isolated = createAgentExecutor(required, {
    ...unbridgedOptions,
    mcpJsonInjection: {
      ...mcpJsonInjection, probeOnFailure: false,
      writeFile: ({ path: configPath }) => writeFile(configPath, configPath.endsWith('.json') ? '{"mcpServers":{}}' : '', { mode: 0o600 }),
    },
  });
  return {
    ...isolated,
    run: (input, optional) => (usesEmptyMcpConfig({ id: input.agentId }) ? isolated : unbridged).run(input, optional),
  };
};

type DesktopRuntime = Awaited<ReturnType<typeof createDesktopAgentRuntime>>;

function startHost({ runtime, userData, appVersion, conversations }: {
  runtime: DesktopRuntime; userData: string; appVersion: string; conversations: ReturnType<typeof createConversations>;
}) {
  return createAssistantHost<never, null, ChatMessage>({
    app: assistantBridgeLease,
    identity: { principal: { id: 'desktop-operator', roles: ['owner'] }, contextRef: 'desktop-chat', auditWorkspaceId: 'difm' },
    run: {
      workDir: path.join(userData, 'chat-work'),
      ensureDirectory: async ({ path }) => { await mkdir(path, { recursive: true }); },
      eventLog: createInMemoryEventLog({}),
      lifecycleOptions: {},
      hostEnv: runtime.hostEnv,
      runtime: runtime.execution,
      agentRuntime: runtime.bindings,
      executorOptions: {},
    },
    tools: {
      build: () => [],
      catalog: () => ({ search: () => [], describe: () => null }),
      executorOptions: {},
      auditListDescription: 'Desktop tool audit (not exposed over IPC or HTTP).',
    },
    conversations,
    credentials: createNodeCredentialCrypto({}),
    mcp: { launch: { command: process.execPath }, prepare: () => {} },
    turn: bindDesktopTurnPolicy({ readPath: runtime.readPath }),
    diagnostics: {
      versions: { app: appVersion, jini: '0.7.3-next.3' },
      createReporter: desktopReporter,
      redact: ({ text }) => redactSecrets({ input: text }),
      startFailureMessage: 'The selected agent could not start. Check its CLI installation and login.',
    },
    shutdown: { deadline: () => ({ signal: AbortSignal.timeout(10_000), dispose: () => {} }) },
  }, { makeAgentExecutor: makeTextOnlyExecutor });
}

export async function createDesktopChat({ userData, appVersion }: { userData: string; appVersion: string }) {
  const runtime = await createDesktopAgentRuntime({ baseEnv: process.env });
  const conversations = createConversations({ userData });
  try {
    const host = await startHost({ runtime, userData, appVersion, conversations });
    return {
      host, conversations,
      listAgents: runtime.listAgents,
      isAgentInstalled: runtime.isAgentInstalled,
      selection: createAgentSelectionStore({ userData }),
      close: async () => {
        try { await host.close({}); } finally { await runtime.dispose(); }
      },
    };
  } catch (error) {
    await runtime.dispose();
    throw error;
  }
}

export type DesktopChat = Awaited<ReturnType<typeof createDesktopChat>>;
