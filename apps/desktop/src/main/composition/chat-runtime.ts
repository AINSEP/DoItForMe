import { legacyInput } from '../../features/command-gate/main/index.ts';
import { filesGuidance, filesKeywords } from '../../features/files/main/index.ts';
import { createDesktopChat } from '../desktop-chat-main.ts';
import { bindMessageTools } from '../messaging-tools.ts';
import { buildLearnedSkillTool } from '../plugins/learned-skill-tool.ts';
import { bindScheduleTools } from '../scheduler/tools.ts';
import type { startDesktopLibrary } from '../library-wiring.ts';
import type { createDesktopIntegrations } from './integrations.ts';
import type { prepareWorkspace } from './workspace.ts';
import type { bindWorkspaceCredentials } from './bridges/vault-extensions.ts';
import type { ServicePorts } from './ports.ts';
import { slices } from './manifest.ts';

export function stageChat({ ports, integrations, workspace, communication, library, credentialRequests, schedules }: {
  ports: ServicePorts;
  integrations: Awaited<ReturnType<typeof createDesktopIntegrations>>;
  workspace: Awaited<ReturnType<typeof prepareWorkspace>>;
  communication: ReturnType<typeof slices.messagingNotify.wireChannelRuns>;
  library: Awaited<ReturnType<typeof startDesktopLibrary>>;
  credentialRequests: ReturnType<typeof bindWorkspaceCredentials>['credentialRequests'];
  schedules: ReturnType<typeof slices.schedules.startSchedules>;
}) {
  const { userData, appVersion, publishChange, observeEvalEvent, evalBrowser } = ports;
  const { db, commands, mcp, packages, tasks, fastApi, skills, cards, secrets, values, confirm } = integrations;
  const { readyRuntime, conversations, historyReady, pdf, memory, notes, views, activity, browser, postWrite, pluginTools } = workspace;
  const { phoneArtifacts, messaging } = communication;
  const openPage = (route: string) => commands.navigate({ page: route.slice(2) });
  // Delay the MCP snapshot until the shared registry has all app and feature contributions.
  let startChat!: () => void;
  const catalogReady = new Promise<void>((resolve) => { startChat = resolve; });
  const ready = catalogReady.then(() => createDesktopChat({
    registry: commands.registry, legacyInput, userData, appVersion, readyRuntime, conversations, eventLog: historyReady, mcp, packages, tasks,
    isPdfShared: pdf.library.isShared, memory, notes, library, observeEvalEvent, evalBrowser,
    views: { ...views, openPage, openOffice: openPage },
    activity, fastApi, skills, phoneArtifacts, browser, postWrite, featureGuidance: { prompt: filesGuidance, keywords: filesKeywords },
    autoPlugins: slices.extensions.bindAutoPlugins({ db, packages, values, publishChange }),
    credentialTools: { cards, secrets, request: credentialRequests.tool },
    pluginTools: { ...pluginTools, requestCredential: credentialRequests.tool.handler },
    extraTools: [buildLearnedSkillTool({ skills }), ...bindScheduleTools({ schedules })],
    messageTools: ({ externalWritesAllowed }) => bindMessageTools({ messaging, confirm, externalWritesAllowed }),
  }));
  return { ready, startChat };
}
