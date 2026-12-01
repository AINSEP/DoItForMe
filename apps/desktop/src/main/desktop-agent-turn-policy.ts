import type { AssistantHostRequired } from '@jini-ai/daemon/host';
import { pieChartComponentId, renderUiToolId } from '../contracts/chat-chart.ts';

export function usesScopedChatMcp({ id }: { id: string }) {
  return id === 'codex' || id === 'claude';
}

const chartPrompt = `When asked for a pie chart, call ${renderUiToolId} with ` +
  `{"components":[{"id":"root","component":"${pieChartComponentId}","data":[{"name":"Example","value":1}]}]}. ` +
  `Use the user's data. If needed, call execute_delegated_tool with toolId ${renderUiToolId} and the same input.`;

export type DesktopRunScope = { externalWritesAllowed: boolean };

export function bindDesktopTurnPolicy({ readPath, toolIds = [renderUiToolId], pluginGuidance = () => '', allowExternalWrites = () => true }: {
  readPath: () => string | undefined; toolIds?: readonly string[];
  pluginGuidance?: (scope: DesktopRunScope) => string; allowExternalWrites?: () => boolean;
}): AssistantHostRequired<DesktopRunScope, null, never>['turn'] {
  return {
    snapshotScope: () => ({ externalWritesAllowed: allowExternalWrites() }),
    readSignals: () => null,
    plan: ({ input, workDir, scope }) => {
      const path = readPath();
      const scopedMcp = usesScopedChatMcp({ id: input.agentId });
      return {
        prompt: input.prompt,
        cwd: workDir,
        auditLocation: 'desktop-chat',
        allowPersonalMcpSetup: false,
        runOptions: {
          permissionMode: 'restricted',
          ...(path === undefined ? {} : { credentialEnv: { PATH: path } }),
          ...(scopedMcp ? {
            nativeToolAccess: false,
            nativeCapabilities: { userMcp: false, userSettings: false, web: false, workflows: false },
          } : {}),
          ...(input.agentId === 'claude' ? { allowedTools: [...toolIds.map((id) => `mcp__jini__${id}`), 'mcp__jini__execute_delegated_tool', 'mcp__jini__read_tool_result'] } : {}),
          systemPromptOverlay: `You are the Do It For Me chat assistant. ${scopedMcp ? `${chartPrompt} Use list_external_mcp_tools to discover granted external MCP capabilities.${pluginGuidance(scope ?? { externalWritesAllowed: false })}` : 'Reply with text only.'}`,
        },
      };
    },
  };
}
