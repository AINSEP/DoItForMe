import type { FastApiKeys } from './fast-api-keys.ts';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import { SECRET_CHANNELS, secretAnswer, secretCreate, secretRotate, secretVersion } from '../contracts/secrets.ts';
import { emptyInput, jsonOutput, command } from './commands/actions.ts';
import { userCall, type DesktopRegistry } from './commands/service.ts';
import type { McpCredentials } from './external-mcp-store.ts';
import type { ExternalMcp } from './external-mcp.ts';
import type { SecretCards } from './secret-cards.ts';
import type { PluginSecretRefs } from './secret-refs.ts';
import { publicSecret, type DesktopSecrets } from './secrets.ts';
import type { PluginControlStore } from './plugins/control-store.ts';
import type { ScopedControls } from './plugins/scoped-controls.ts';

type Ports = { registry: DesktopRegistry; secrets: DesktopSecrets; cards: SecretCards; mcpRefs: McpCredentials;
  pluginRefs: PluginSecretRefs; mcp: ExternalMcp; fastApi: FastApiKeys; keysChanged: () => void;
  controlStore?: PluginControlStore; scoped?: ScopedControls };

function bindSecrets({ registry, secrets, mcpRefs, pluginRefs, mcp, cards, fastApi, keysChanged, controlStore, scoped }: Ports) {
  const register = <S extends z.ZodType>(id: string, input: S, description: string, apply: (data: z.output<S>) => unknown) =>
    registry.register(command({ output: jsonOutput, id, input, description, apply, risk: 'secret', uiOnly: true }));
  registry.register(command({ output: jsonOutput,
    id: 'secrets.list', description: 'List saved API keys and other credential labels, references, revision and where each is used. Never returns secret values.', input: emptyInput, risk: 'read',
    apply: async (_, { actor }) => (await secrets.list()).map((row) => {
      const { last4, ...summary } = publicSecret({ row, usedBy: [
        ...mcpRefs.users(row).map(({ label }) => `MCP · ${label}`),
        ...fastApi.usedBy(row),
        ...pluginRefs.users(row).map(({ id }) => `Plugin · ${id}`),
        ...(controlStore?.users(row) ?? []).map(({ id }) => `Plugin · ${id}`),
      ] });
      return actor === 'user' ? { ...summary, last4 } : summary;
    }),
  }));
  register('secrets.create', secretCreate, 'Save a credential entered by the user.', async (input) => { await secrets.create(input); });
  register('secrets.rotate', secretRotate, 'Rotate a credential entered by the user.', async (input) => {
    await secrets.rotate(input);
    scoped?.secretChanged(input);
    mcp.disconnectSecret(input);
  });
  register('secrets.answer', secretAnswer, 'Submit a user credential card.', cards.answer);
  registry.register(command({ output: jsonOutput,
    id: 'secrets.delete', description: 'Move one saved credential to Trash after chat approval. Find its exact label, id, usedBy and revision with secrets.list. Pass label exactly and revision as expectedRevision.', input: secretVersion.extend({ label: z.string().min(1).max(200).optional() }),
    risk: 'destructive', riskFor: ({ label }, { actor }) => {
      if (actor === 'user') return 'local-reversible';
      if (!label) throw new Error('Pass the exact credential label returned by secrets.list.');
      return 'destructive';
    },
    approvalCopy: { title: 'Move credential to Trash', summary: 'Review the selected credential before removing it.', actionVerb: 'Move to Trash' },
    approvalDetails: (input) => input,
    apply: async ({ label, ...change }, caller) => {
      if (caller.actor === 'agent' && !(await secrets.list()).some((row) =>
        row.id === change.id && row.label === label && row.revision === change.expectedRevision)) {
        throw new Error('The credential no longer matches the reviewed label and revision. List credentials and review again.');
      }
      const users = mcpRefs.users(change);
      const plugins = controlStore?.users(change) ?? [];
      if (!await secrets.delete(change, caller)) return;
      for (const user of users) mcp.disconnectServer(user);
      for (const { id } of plugins) scoped?.invalidate(id);
      keysChanged();
    },
  }));
}

export function registerSecretsIpc({ ipcMain, assertSender, ...ports }: Ports & {
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  bindSecrets(ports);
  const messages = {
    list: 'Could not list saved secrets.', create: 'Could not save the secret. Check the value, label and vault key.',
    rotate: 'Could not rotate the secret. Refresh the list and try again.', delete: 'Could not delete the secret. Refresh the list and try again.',
    answer: 'This form is no longer waiting or the value is invalid.',
  };
  for (const action of Object.keys(SECRET_CHANNELS) as (keyof typeof SECRET_CHANNELS)[]) {
    ipcMain.handle(SECRET_CHANNELS[action], async (event, input: unknown) => {
      assertSender({ event });
      try {
        const value = await ports.registry.invoke('secrets.' + action, input ?? {}, userCall());
        return value ?? undefined;
      } catch { throw new Error(messages[action]); }
    });
  }
}
