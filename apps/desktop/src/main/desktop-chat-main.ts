import type { PdfApi } from '@difm/pdf';
import { randomBytes } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { redactSecrets, type ToolRegistration } from '@jini-ai/core';
import { createErrorCatalog } from '@jini-ai/core/errors/catalog';
import { mintToolErrorId } from '@jini-ai/core/errors/error-id';
import { createErrorReporter, type ErrorReporterPorts } from '@jini-ai/core/errors/reporter';
import { createAgentExecutor, type EventLog } from '@jini-ai/daemon';
import { createAssistantHost, type AssistantHost, type AssistantHostRequired } from '@jini-ai/daemon/host';
import { createNodeCredentialCrypto } from '@jini-ai/daemon/run-credentials';
import { createSystemClock } from '@jini-ai/platform/system';
import { applyToJobsPluginId } from '../contracts/plugins.ts';
import type { ChatMessage } from '@jini-ai/chat';
import { buildPdfTools } from './pdf/tools.ts';
import type { PdfLibrary } from './pdf/library.ts';
import { bindTaskExternalReads, bindTaskRunStop, scopeDesktopTools, visibleDesktopTools } from './task-runner-host.ts';
import { buildTaskRunTools } from './task-runner-tools.ts';
import { buildTaskTools } from './tasks/tools.ts';
import type { TaskService } from './tasks/service.ts';
import { buildPluginLayerTools, buildPluginTool, describePluginGuidance } from './plugins/tools.ts';
import type { PluginPackages } from './plugins/packages.ts';
import type { ChatDatabasePorts } from './chat-database.ts';
import type { ExternalMcp } from './external-mcp.ts';
import { buildExternalMcpTools } from './external-mcp-tools.ts';
import { assistantBridge } from './assistant-bridge.ts';
import { chartRenderTool, chartToolCatalog } from './chat-render-tool.ts';
import type { createDesktopAgentRuntime } from './desktop-agent-runtime.ts';
import { bindDesktopTurnPolicy, usesScopedChatMcp, type DesktopRunScope } from './desktop-agent-turn-policy.ts';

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

function bindDesktopExecutor({ startupToolIds }: { startupToolIds: (input: { runId: string }) => readonly string[] }): typeof createAgentExecutor {
  return (required, options = {}) => {
    const { mcpJsonInjection, ...unbridgedOptions } = options;
    if (!mcpJsonInjection) throw new Error('The assistant requires staged CLI configuration.');
    const unbridged = createAgentExecutor(required, unbridgedOptions);
    const isolated = createAgentExecutor(required, {
      ...unbridgedOptions,
      mcpJsonInjection: { ...mcpJsonInjection, startupToolIds },
    });
    return {
      ...isolated,
      run: (input, optional) => (usesScopedChatMcp({ id: input.agentId }) ? isolated : unbridged).run(input, optional),
    };
  };
}

type DesktopPdf = { api: PdfApi; library: PdfLibrary };

type DesktopRuntime = Awaited<ReturnType<typeof createDesktopAgentRuntime>>;

function taskGuidance({ externalWritesAllowed }: DesktopRunScope) {
  const basics = ' For task work, start with list_task_types. Read the relevant skills and use typed task tools to save records and drafts.';
  return externalWritesAllowed ? basics : basics + ' External tools are read-only. Never submit an application. Leave submission and confirmation to the user.';
}

function allowExternalWrites({ packages, tasks }: { packages: PluginPackages; tasks: TaskService }) {
  return !packages.enabled({ id: applyToJobsPluginId })
    && !tasks.types.list().some(({ enabled, readOnlyExternalTools }) => enabled && readOnlyExternalTools);
}

function desktopRegistrations({ packages, tasks, mcp, extraTools }: {
  packages: PluginPackages; tasks: TaskService; mcp: ExternalMcp; extraTools: ToolRegistration[];
}) {
  const builtIns = [buildPluginTool({ packages }), ...buildPluginLayerTools({ packages }), ...buildTaskTools({ tasks }), ...extraTools];
  return (ports: Omit<Parameters<typeof buildExternalMcpTools>[0], 'mcp'>) =>
    [chartRenderTool, ...buildExternalMcpTools({ mcp, ...ports }), ...builtIns];
}

function bindDesktopTools({ registrations, externalWritesAllowed, pdf, tasks, packages, stop }: {
  registrations: ReturnType<typeof desktopRegistrations>; externalWritesAllowed: () => boolean; pdf?: DesktopPdf; tasks: TaskService; packages: PluginPackages;
  stop: ReturnType<typeof bindTaskRunStop>;
}) {
  const pdfDescriptors = pdf ? buildPdfTools({ ...pdf, allowed: () => false }) : [];
  const taskDescriptors = buildTaskRunTools({ tasks, packages, taskScope: () => undefined, stop });
  const descriptors = [...registrations({ externalWritesAllowed }), ...pdfDescriptors, ...taskDescriptors].map(({ descriptor }) => descriptor);
  const toolIds = descriptors.map(({ id }) => id);
  const externalDescriptors = descriptors.slice(1).map((descriptor) => ({ ...descriptor, description: descriptor.description ?? descriptor.id, source: 'desktop' }));
  const tools: AssistantHostRequired<DesktopRunScope, null, ChatMessage>['tools'] = {
    build: ({ scopeOf }) => [
      ...scopeDesktopTools({ scopeOf, tools: [
        ...registrations({ externalWritesAllowed: ({ runId }) => scopeOf({ runId })?.externalWritesAllowed === true && externalWritesAllowed(),
          taskRead: bindTaskExternalReads({ scopeOf, runner: tasks.runner }) }),
        ...(pdf ? buildPdfTools({ ...pdf, allowed: ({ runId, id }) => scopeOf({ runId })?.pdfFileIds?.includes(id) === true }) : []),
      ] }),
      ...buildTaskRunTools({ tasks, packages, taskScope: (input) => scopeOf(input)?.task, stop }),
    ],
    catalog: () => ({
      describe: ({ id }) => chartToolCatalog.describe({ id }) ?? externalDescriptors.find((tool) => tool.id === id) ?? null,
      search: ({ query }) => [...chartToolCatalog.search({ query }), ...externalDescriptors
        .filter(({ description, id }) => `${id} ${description}`.toLowerCase().includes(query.toLowerCase()))
        .map((tool) => ({ ...tool, score: 1 }))],
    }),
    executorOptions: { delegate: { onAuthorize: ({ tool }) => toolIds.includes(tool.id) ? 'allow' : 'deny' } },
    auditListDescription: 'Desktop tool audit (not exposed over IPC or HTTP).',
  };
  return { tools, toolIds };
}

async function startHost({ runtime, userData, appVersion, conversations, eventLog, mcp, packages, tasks, pdf, extraTools }: {
  tasks: TaskService; mcp: ExternalMcp; pdf?: DesktopPdf; packages: PluginPackages; runtime: DesktopRuntime; userData: string; appVersion: string; conversations: ChatDatabasePorts['conversations']; eventLog: EventLog; extraTools: ToolRegistration[];
}) {
  const externalWritesAllowed = () => allowExternalWrites({ packages, tasks });
  const registrations = desktopRegistrations({ mcp, packages, tasks, extraTools });
  let host: AssistantHost<DesktopRunScope> | undefined;
  const stop = bindTaskRunStop({ lifecycle: () => host?.lifecycle });
  const { tools, toolIds } = bindDesktopTools({ registrations, externalWritesAllowed, pdf, tasks, packages, stop });
  host = await createAssistantHost<DesktopRunScope, null, ChatMessage>({
    app: assistantBridge,
    identity: { principal: { id: 'desktop-operator', roles: ['owner'] }, contextRef: 'desktop-chat', auditWorkspaceId: 'difm' },
    run: {
      workDir: path.join(userData, 'chat-work'),
      ensureDirectory: async ({ path }) => { await mkdir(path, { recursive: true }); },
      eventLog,
      lifecycleOptions: {},
      hostEnv: runtime.hostEnv,
      runtime: runtime.execution,
      agentRuntime: runtime.bindings,
      executorOptions: {},
    },
    tools,
    conversations,
    credentials: createNodeCredentialCrypto({}),
    mcp: {
      launch: {
        command: process.execPath, args: [fileURLToPath(import.meta.resolve('@jini-ai/mcp/bin'))],
        env: { ELECTRON_RUN_AS_NODE: '1' },
      },
      prepare: () => {},
    },
    turn: bindDesktopTurnPolicy({ readPath: runtime.readPath, toolIds, allowExternalWrites: externalWritesAllowed,
      isPdfShared: pdf?.library.isShared, pluginGuidance: (scope) => describePluginGuidance({ packages }) + taskGuidance(scope) }),
    diagnostics: {
      versions: { app: appVersion, jini: '0.7.3-next.3' },
      createReporter: desktopReporter,
      redact: ({ text }) => redactSecrets({ input: text }),
      startFailureMessage: 'The selected agent could not start. Check its CLI installation and login.',
    },
    shutdown: { deadline: () => ({ signal: AbortSignal.timeout(10_000), dispose: () => {} }) },
  }, { makeAgentExecutor: bindDesktopExecutor({
    startupToolIds: (input) => visibleDesktopTools({ scope: host?.scopeOf(input) ?? null, toolIds }),
  }) });
  return host;
}

export async function createDesktopChat({ userData, appVersion, readyRuntime, conversations, eventLog, mcp, packages, tasks, pdf, extraTools = [] }: {
  userData: string; appVersion: string; readyRuntime: Promise<DesktopRuntime>; mcp: ExternalMcp; packages: PluginPackages; tasks: TaskService; pdf?: DesktopPdf;
  conversations: ChatDatabasePorts['conversations']; eventLog: Promise<EventLog>; extraTools?: ToolRegistration[];
}) {
  const runtime = await readyRuntime;
  try {
    const host = await startHost({ runtime, userData, appVersion, conversations, eventLog: await eventLog, mcp, packages, tasks, pdf, extraTools });
    return {
      host,
      isAgentInstalled: runtime.isAgentInstalled,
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
