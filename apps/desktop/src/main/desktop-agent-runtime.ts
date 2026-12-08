import { createDesktopAgentRuntime as createRuntime, type BundledEngineLoader } from './composition/bridges/chat-adapters.ts';
import { usesScopedChatMcp } from './desktop-agent-turn-policy.ts';

import { geminiToolsEvalSetupHint, type GeminiTools } from '@difm/contracts';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { homedir } from 'node:os';
import { installOwnedJsonAgent, planAgentInstall, type McpLaunchSpec } from '@jini-ai/mcp';

type RuntimeBindings = Parameters<BundledEngineLoader>[0]['bindings'];

function bridgeLaunch(env: NodeJS.ProcessEnv): McpLaunchSpec {
  const electron = Boolean(process.versions.electron);
  // pnpm keeps the npm_* lifecycle names.
  const devNode = electron ? env['npm_node_execpath'] : undefined;
  return {
    // Electron dev and the Node eval host resolve the same connector from the same checkout.
    command: devNode || process.execPath, args: [fileURLToPath(import.meta.resolve('@jini-ai/mcp/bin'))],
    env: electron && !devNode ? { ELECTRON_RUN_AS_NODE: '1' } : {},
  };
}

const withEngineAdapters: BundledEngineLoader = async ({ bindings, bundledDir, userData, files, env }) => {
  if (!bundledDir || !userData) return { bindings };
  const adapters = join(bundledDir, 'engine-adapters');
  // The adapters ship outside app.asar and cannot resolve packages inside it.
  const mcpInstaller = { installOwnedJsonAgent, planAgentInstall };
  const [agy, codex, tools] = await Promise.all([
    import(pathToFileURL(join(adapters, 'native-session.mjs')).href) as Promise<{ bindAntigravityResume: (input: RuntimeBindings) => RuntimeBindings }>,
    import(pathToFileURL(join(adapters, 'session-store.mjs')).href) as Promise<{ bindCodexSessionStore: (input: RuntimeBindings, userData: string) => RuntimeBindings }>,
    import(pathToFileURL(join(adapters, 'workspace-tools.mjs')).href) as Promise<{ bindAntigravityTools: (input: {
      home: string; setupHint: string; launch: McpLaunchSpec; files: typeof files; bindings: RuntimeBindings; mcpInstaller: typeof mcpInstaller;
    }) => GeminiTools }>,
  ]);
  return { bindings: codex.bindCodexSessionStore(agy.bindAntigravityResume(bindings), userData),
    geminiTools: tools.bindAntigravityTools({ home: homedir(), setupHint: geminiToolsEvalSetupHint, launch: bridgeLaunch(env), files, bindings, mcpInstaller }) };
};

export const createDesktopAgentRuntime = (input: Omit<Parameters<typeof createRuntime>[0], 'usesScopedChatMcp' | 'loadEngines'>, options?: Parameters<typeof createRuntime>[1]) =>
  createRuntime({ ...input, usesScopedChatMcp, loadEngines: withEngineAdapters }, options);
