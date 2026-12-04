import type { createAgentRuntimeBindings } from '@jini-ai/agent-runtime';
import { mkdir, symlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';

type Bindings = ReturnType<typeof createAgentRuntimeBindings>;

export function bindCodexSessionStore(bindings: Bindings, userData: string): Bindings {
  const store = resolve(userData, 'codex-state');
  const { strategies } = bindings;
  return { ...bindings, strategies: { ...strategies, for: (args) => {
    const slots = strategies.for(args);
    const home = slots.mcpHome;
    if (args.def.id !== 'codex' || !home) return slots;
    return { ...slots, mcpHome: { ...home, stage: (input, options) => home.stage({
      ...input, io: { ...input.io, linkSessionStore: async ({ runHome, sourceHome }) => {
        // A fresh staged home builds its own SQLite index before emitting stdout.
        // Scope that scan to DIFM rollouts. The native login is still owned by Codex.
        for (const name of ['sessions', 'archived_sessions']) {
          const target = join(store, name);
          await mkdir(target, { recursive: true, mode: 0o700 });
          await symlink(target, join(runHome, name), 'junction');
        }
        await symlink(resolve(sourceHome, 'auth.json'), join(runHome, 'auth.json'), 'file');
      } },
    }, options) } };
  } } };
}
