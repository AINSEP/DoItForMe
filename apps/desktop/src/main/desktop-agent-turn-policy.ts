import type { AssistantHostRequired } from '@jini-ai/daemon/host';

export function bindDesktopTurnPolicy(): AssistantHostRequired<never, null, never>['turn'] {
  return {
    snapshotScope: () => null,
    readSignals: () => null,
    plan: ({ input, workDir }) => ({
      prompt: input.prompt,
      cwd: workDir,
      auditLocation: 'desktop-chat',
      allowPersonalMcpSetup: false,
      runOptions: {
        permissionMode: 'restricted',
        nativeToolAccess: false,
        nativeCapabilities: { userMcp: false, userSettings: false, web: false, workflows: false },
        systemPromptOverlay: 'You are the DoItForMe chat assistant. Reply with text only.',
      },
    }),
  };
}
