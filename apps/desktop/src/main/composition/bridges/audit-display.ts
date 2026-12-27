import type { ActionAudit, ActivityRow, ActivityRunDisplay } from '@difm/contracts';
import type { DesktopRegistry } from '../../commands/service.ts';
import type { createDesktopIntegrations } from '../integrations.ts';
import type { openChatHistory } from '../slices/chat.ts';
import type { ServicePorts } from '../ports.ts';

type Ports = Pick<Awaited<ReturnType<typeof createDesktopIntegrations>>, 'tasks' | 'packages' | 'mcp'>
  & Pick<ReturnType<typeof openChatHistory>, 'conversations' | 'runs'>;

export function displayAuditRows({ registry, tasks, packages, mcp, conversations, runs, diagnostics }: Ports & {
  registry: DesktopRegistry;
  diagnostics?: ServicePorts['diagnostics'];
}) {
  async function runLabels(rows: readonly { runId: string }[]) {
    const ids = new Set(rows.map(({ runId }) => runId));
    const links = [...ids].map((id) => [id, runs.link(id)] as const);
    const chats = links.some(([, link]) => link) ? await Promise.resolve().then(() => conversations.list({})).catch((error: unknown) => {
      diagnostics?.record({ operation: 'activity.readChatTitles', error });
      return [];
    }) : [];
    const titles = new Map(chats.map(({ id, title }) => [id, title]));
    return new Map(links.map(([id, link]) => {
      const title = link && titles.get(link.conversationId);
      const chat = link && titles.has(link.conversationId) ? {
        ...(title ? { title } : {}),
        href: `#/chat?conversation=${encodeURIComponent(link.conversationId)}&message=${encodeURIComponent(link.messageId)}`,
      } : undefined;
      const task = tasks.summaryForRun(id);
      const display: ActivityRunDisplay | undefined = task
        ? { title: task.title, href: `#/tasks/${encodeURIComponent(task.id)}` }
        : chat;
      return [id, display] as const;
    }));
  }

  function operationLabel(id: string) {
    return registry.describe(id)?.description.split(/\n/u, 1)[0]?.trim();
  }

  return {
    async activity(rows: ActivityRow[]) {
      const labels = await runLabels(rows);
      return rows.map((row) => ({ ...row, runDisplay: labels.get(row.runId), operationLabel: operationLabel(row.tool) }));
    },
    async actions(rows: ActionAudit[]) {
      const labels = await runLabels(rows);
      const plugins = new Map(packages.list().map(({ id, name }) => [id, name]));
      return rows.map((row) => {
        const { mode, target } = row;
        const targetName = mode === 'plugin' ? plugins.get(target) ?? mcp.catalog({ id: target })?.source.config.label
          : mode === 'browser-tab' ? (URL.canParse(target) ? new URL(target).hostname : undefined)
          : target;
        return { ...row, targetName, operationLabel: operationLabel(row.operation), runDisplay: labels.get(row.runId) };
      });
    },
  };
}
