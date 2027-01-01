import { databaseWrites } from '../search/database-write.ts';
import type { ObservabilityPort } from '@jini-ai/core/contracts/observability';
import type { CommandRunBinding } from '../desktop-chat-main.ts';
import { buildWorkspaceSectionTool } from '@difm/chat/tools';
import { buildChatRenderTool } from '../chat-render-tool.ts';
import { buildExternalMcpTools } from '../external-mcp-tools.ts';
import { bindTaskExternalReads } from '@difm/tasks/tools';
import { bindPluginFiles } from './bridges/messaging-files.ts';
import { createNodeGuardedHttpPorts } from '@jini-ai/platform/http/guarded';
import { bindPublicWeb } from '../adapters/public-web.ts';
import { buildWebTools } from '@difm/extensions/tools';
import { bindViewPlacement } from '@difm/views-design/tools';
import { commandContribution } from './command-contribution.ts';
import { taskInvocationScope } from './bridges/tasks-run.ts';
import { pluginDiscoveryGrant, pluginTurnGrant } from './bridges/turn-grants.ts';
import { bindChatPages } from './bridges/views-chat.ts';
import type { startDesktopLibrary } from './bridges/library-resources.ts';
import type { createDesktopIntegrations } from './integrations.ts';
import type { prepareWorkspace } from './workspace.ts';
import type { bindWorkspaceCredentials } from './bridges/vault-extensions.ts';
import { slices } from './manifest.ts';
import { workspaceFileGrants } from '../workspace-files.ts';
import { appSearch } from '../search/app-search.ts';
import { databaseSearch } from '../search/database-search.ts';

export type RunCommandResources = {
  integrations: Awaited<ReturnType<typeof createDesktopIntegrations>>;
  workspace: Awaited<ReturnType<typeof prepareWorkspace>>;
  communication: ReturnType<typeof slices.messagingNotify.wireChannelRuns>;
  library: Awaited<ReturnType<typeof startDesktopLibrary>>;
  credentialRequests: ReturnType<typeof bindWorkspaceCredentials>['credentialRequests'];
  schedules: ReturnType<typeof slices.schedules.startSchedules>;
};

type Resources = RunCommandResources & { observability?: ObservabilityPort; autoPlugins: ReturnType<typeof slices.extensions.bindAutoPlugins> };

export function bindRunCommands({ integrations, workspace, library, credentialRequests, communication, schedules, autoPlugins, observability }: Resources): CommandRunBinding {
  const { commands: { registry }, tasks, packages, skills, mcp, confirm, cards, secrets } = integrations;
  const { pluginTools, views, notes, memory } = workspace;
  const { messaging, phoneArtifacts, report } = communication;
  const read = bindPublicWeb({ ...createNodeGuardedHttpPorts({}), observability });
  return ({ scopeOf, stop, externalWritesAllowed }) => {
    const pages = bindChatPages({ scopeOf, library, views: { ...views, openPage: (route) => integrations.commands.navigate({ page: route.slice(1) }) } });
    const { chatForRun, allowedImage } = pages;
    const taskScopeOf = (input: { runId: string }) => taskInvocationScope(scopeOf(input));
    const backgroundScope = (input: { runId: string }) => {
      const scope = scopeOf(input);
      return Boolean(scope?.scheduled || scope?.channelMessage);
    };
    slices.extensions.mountPluginRuntime({ registry, library, scopeOf: (input) => pluginTurnGrant(scopeOf(input)), place: bindViewPlacement(pages),
      ports: { ...pluginTools, requestCredential: credentialRequests.request },
      canWrite: (runId) => externalWritesAllowed({ runId }) });
    slices.extensions.mountCommandContributions({ registry, contributions: [
      commandContribution('chat', [buildWorkspaceSectionTool(scopeOf)]),
      commandContribution('views-design', slices.viewsDesign.viewCommands(pages)),
      commandContribution('notes-office', [...slices.notesOffice.officeCommands(pages), ...notes.buildTools({ scopeOf })]),
      commandContribution('extensions', [...slices.extensions.pluginCommands({ packages, skills, autoPlugins, scopeOf: (input) => pluginDiscoveryGrant(scopeOf(input)) }),
        ...buildExternalMcpTools({ mcp, credentials: { cards, secrets }, router: pluginTools.router, externalWritesAllowed,
          files: bindPluginFiles({ library, scopeOf, report }),
          taskRead: bindTaskExternalReads({ scopeOf: taskScopeOf, runner: tasks.runner }), phoneScope: (input) => scopeOf(input)?.phone, backgroundScope }),
        ...buildWebTools({ read, active: ({ runId }) => Boolean(chatForRun(runId)),
          log: ({ runId, origin, status }) => console.info('[difm] public GET', { runId, origin, status }) })]),
      commandContribution('secrets-vault', [credentialRequests.definition]),
      commandContribution('messaging-notify', slices.messagingNotify.messagingCommands({ messaging, confirm, externalWritesAllowed, phoneArtifacts, scopeOf, library, report })),
      commandContribution('schedules', slices.schedules.scheduleCommands({ schedules })),
      commandContribution('memory', memory.tools(chatForRun)),
      commandContribution('app', [appSearch({ registry, waiting: memory.waiting(chatForRun),
        report: (error) => console.warn('[difm] app search area failed', error) }), ...databaseSearch({ app: integrations.file, chats: workspace.chats.file }),
        ...databaseWrites(integrations.file, integrations.approveActive, integrations.databaseDialog)]),
      commandContribution('library-media', slices.libraryMedia.libraryCommands({ library, tasks, packages, scopeOf, stickies: notes.stickies })),
      commandContribution('documents', slices.documents.sheetCommands({ ...library,
        chatForRun: (input) => scopeOf(input)?.libraryChatId, approvedFiles: (input) => workspaceFileGrants(scopeOf(input)),
      })),
      commandContribution('tasks', slices.tasks.taskCommands({ tasks, packages, scopeOf: taskScopeOf, stop })),
    ] });
    // Live A2UI is a surface emission channel with its original startup descriptor.
    return buildChatRenderTool({
      surfaces: ({ runId }) => chatForRun(runId) ? scopeOf({ runId })?.surfaces ?? [] : undefined,
      allowedImage: ({ runId, reference }) => allowedImage(runId, reference),
    });
  };
}
