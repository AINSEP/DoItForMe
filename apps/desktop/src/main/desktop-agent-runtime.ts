import { AGENT_DEFS, createAgentRuntimeBindings, createNativeAgentRuntime, runtimeSupportsExternalTools } from '@jini-ai/agent-runtime';
import { createAgentInventory } from '@jini-ai/agent-runtime/inventory';
import { orFallback } from '@jini-ai/core/errors/idioms';
import { createAtomicWriterPort, createFileLockPort } from '@jini-ai/node-adapters/fs';
import { createProcessControlPort, nodeCommandShell, nodeSpawnPort } from '@jini-ai/node-adapters/process';
import { backupOriginalOnce, withFileLock, writeFileAtomicAsync, writeJsonFileAtomicAsync } from '@jini-ai/platform/fs';
import { readLoginShellEnvironment } from '@jini-ai/platform/child-environment';
import { listProcessSnapshots, stopProcesses, waitForProcessExit } from '@jini-ai/platform/process';
import { CODEX_AGENT_ID } from '../contracts/bridge.ts';

function bindDesktopExecution({ env }: { env: NodeJS.ProcessEnv }) {
  return {
    spawn: nodeSpawnPort,
    processes: createProcessControlPort({ functions: { listProcessSnapshots, stopProcesses, waitForProcessExit } }),
    fileLock: createFileLockPort({ withFileLock }),
    writer: createAtomicWriterPort({ writeFileAtomicAsync, writeJsonFileAtomicAsync, backupOriginalOnce }),
    commandShell: nodeCommandShell({ env }),
  };
}

function bindCodexRuntime({ runtime }: { runtime: ReturnType<typeof createNativeAgentRuntime> }) {
  const bindings = createAgentRuntimeBindings({ runtime });
  return {
    ...bindings,
    defs: {
      ...bindings.defs,
      get: ({ id }: { id: string }) => {
        if (id !== CODEX_AGENT_ID) return null;
        const def = bindings.defs.get({ id });
        // next.3 omits the isolation declaration even though Codex has a staged-home adapter.
        if (def?.externalMcpInjection !== 'codex-toml') return null;
        return { ...def, mcpIsolation: { perRun: 'DIFM staged home, verified with Codex CLI 0.169.0 on 2026-11-29' } };
      },
    },
  };
}

export async function createDesktopAgentRuntime({ baseEnv }: { baseEnv: NodeJS.ProcessEnv }) {
  const login = await readLoginShellEnvironment({
    baseEnv,
    excludedPrefixes: ['DIFM_', 'JINI_'],
    excludedKeys: ['DATABASE_URL'],
  });
  // Keep launch discovery and the child on the same PATH without passing through login-shell secrets.
  const env = { ...baseEnv, PATH: login['PATH'] ?? baseEnv['PATH'] };
  const runtime = createNativeAgentRuntime({ env }, { codex: { disablePlugins: true } });
  return {
    hostEnv: env,
    execution: bindDesktopExecution({ env }),
    bindings: bindCodexRuntime({ runtime }),
    listAgents: createAgentInventory({
      defs: AGENT_DEFS.filter(({ id }) => id === CODEX_AGENT_ID),
      resolveLaunch: runtime.resolveAgentLaunch,
      probeModels: runtime.probeAgentModels,
      supportsTools: ({ def }) => runtimeSupportsExternalTools({ def }),
      orFallback,
    }),
    dispose: () => runtime.dispose({}),
  };
}
