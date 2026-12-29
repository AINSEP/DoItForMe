import type { Diagnostics } from './diagnostics/index.ts';
import { bindRunCommands, type RunCommandResources } from './chat-commands.ts';
import { filesGuidance, filesKeywords } from '@difm/library-media/tools';
import { bindTurnGuidance } from '@difm/extensions/tools';
import { bindChatActivity } from './bridges/chat-activity.ts';
import { bindTaskRuns } from './bridges/tasks-run.ts';
import { createDesktopChat } from '../desktop-chat-main.ts';
import { cliAccessSettings } from '../../contracts/app-data.ts';
import type { ServicePorts } from './ports.ts';
import { slices } from './manifest.ts';
import { databaseSearchGuidance } from '../search/database-search.ts';
import { collectTurnGuidance, type CalendarTurnRouting } from './turn-guidance.ts';

type ChatStagePorts = RunCommandResources & { ports: ServicePorts; calendarRouting?: CalendarTurnRouting;
  diagnostics: Pick<Diagnostics, 'reporter' | 'dispatch' | 'bindToolLookup' | 'traceEvents' | 'startupSpanSink' | 'queryObservability'> };

export function stageChat(resources: ChatStagePorts) {
  const { ports, integrations, workspace } = resources;
  const { userData, appVersion, publishChange, observeEvalEvent, evalBrowser, observeToolCatalog } = ports;
  const { db, commands, packages, tasks, fastApi, skills, values, approveActive } = integrations;
  const { readyRuntime, conversations, historyReady, pdf, memory, activity, browser, computer, postWrite } = workspace;
  // Delay the MCP snapshot until the shared registry has all app and feature contributions.
  let startChat!: () => void;
  const catalogReady = new Promise<void>((resolve) => { startChat = resolve; });
  const ready = catalogReady.then(() => {
    const autoPlugins = slices.extensions.bindAutoPlugins({ db, packages, values, publishChange });
    return createDesktopChat({
      registry: commands.registry, diagnostics: resources.diagnostics, userData, appVersion, readyRuntime, conversations, eventLog: historyReady, packages, tasks, taskRuns: bindTaskRuns(),
      isPdfShared: pdf.library.isShared, memory, evalBrowser, observeToolCatalog, routing: collectTurnGuidance(resources.calendarRouting),
      cliAccess: () => cliAccessSettings.optional().parse(values.read({ key: 'cliAccess' })), approveActive, queueApprovalCard: commands.confirmCard,
      bindActivity: bindChatActivity({ activity, registry: commands.registry, reporter: resources.diagnostics.reporter, observeEvalEvent }),
      agentPluginGuidance: bindTurnGuidance({ auto: autoPlugins, activity }),
      fastApi, skills, browser, endComputerRun: computer.endRun, postWrite, autoPlugins, featureGuidance: { prompt: filesGuidance + ' ' + databaseSearchGuidance, keywords: filesKeywords },
      bindCommands: bindRunCommands({ ...resources, autoPlugins, observability: resources.diagnostics.queryObservability }),
    });
  });
  return { ready, startChat };
}
