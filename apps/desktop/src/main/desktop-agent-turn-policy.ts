import type { AssistantHostRequired } from '@jini-ai/daemon/host';

export function usesEmptyMcpConfig({ id }: { id: string }) {
  return id === 'codex' || id === 'claude';
}

export function bindDesktopTurnPolicy({ readPath }: { readPath: () => string | undefined }): AssistantHostRequired<never, null, never>['turn'] {
  return {
    snapshotScope: () => null,
    readSignals: () => null,
    plan: ({ input, workDir }) => {
      const path = readPath();
      const emptyMcpConfig = usesEmptyMcpConfig({ id: input.agentId });
      return {
        prompt: input.prompt,
        cwd: workDir,
        auditLocation: 'desktop-chat',
        allowPersonalMcpSetup: false,
        runOptions: {
          permissionMode: 'restricted',
          ...(path === undefined ? {} : { credentialEnv: { PATH: path } }),
          ...(emptyMcpConfig ? {
            nativeToolAccess: false,
            nativeCapabilities: { userMcp: false, userSettings: false, web: false, workflows: false },
          } : {}),
          systemPromptOverlay: 'You are the DoItForMe chat assistant. Reply with text only.',
        },
      };
    },
  };
}
