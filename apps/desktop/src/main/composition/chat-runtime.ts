import type { ErrorReporter } from '@jini-ai/core/errors/reporter';
import { bindRunCommands, type RunCommandResources } from './chat-commands.ts';
import { filesGuidance, filesKeywords } from '../../features/files/main/index.ts';
import { createDesktopChat } from '../desktop-chat-main.ts';
import type { ServicePorts } from './ports.ts';
import { slices } from './manifest.ts';

type ChatStagePorts = RunCommandResources & { ports: ServicePorts; reporter: ErrorReporter };

export function stageChat(resources: ChatStagePorts) {
  const { ports, integrations, workspace } = resources;
  const { userData, appVersion, publishChange, observeEvalEvent, evalBrowser } = ports;
  const { db, commands, packages, tasks, fastApi, skills, values } = integrations;
  const { readyRuntime, conversations, historyReady, pdf, memory, activity, browser, postWrite } = workspace;
  // Delay the MCP snapshot until the shared registry has all app and feature contributions.
  let startChat!: () => void;
  const catalogReady = new Promise<void>((resolve) => { startChat = resolve; });
  const ready = catalogReady.then(() => {
    const autoPlugins = slices.extensions.bindAutoPlugins({ db, packages, values, publishChange });
    return createDesktopChat({
      registry: commands.registry, reporter: resources.reporter, userData, appVersion, readyRuntime, conversations, eventLog: historyReady, packages, tasks,
      isPdfShared: pdf.library.isShared, memory, observeEvalEvent, evalBrowser,
      activity, fastApi, skills, browser, postWrite, autoPlugins, featureGuidance: { prompt: filesGuidance, keywords: filesKeywords },
      bindCommands: bindRunCommands({ ...resources, autoPlugins }),
    });
  });
  return { ready, startChat };
}
