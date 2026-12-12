import type { ToolAttemptEvent } from '@jini-ai/core/contracts/site/daemon-tool-audit';
import type { ChatFailureReporter } from '@difm/contracts';
import type { ToolRegistration } from '@jini-ai/core';
import type { AssistantBridgeAppPort } from '@jini-ai/daemon/host';
import type { EventLog, RunAgentPayload } from '@jini-ai/protocol';

type Authenticated = Extract<ReturnType<Parameters<AssistantBridgeAppPort['prepare']>[0]['authenticate']>, { allowed: true }>;

export type CommandActivitySink = {
  observeSearch?(attempt: ToolAttemptEvent): void;
  wrap(registrations: readonly ToolRegistration[]): ToolRegistration[];
  dispatch(input: { request: Request; caller: Authenticated['caller']; handle: () => Promise<Response> }): Promise<Response>;
};

type RunEventObserver = (input: { runId: string; event: string; data: unknown }) => void;

export type BindChatActivity = (input: {
  eventLog: EventLog;
  observeStartup: RunEventObserver;
  forgetStartup: (runId: string) => void;
  observePhone: (runId: string, payload: RunAgentPayload) => void;
}) => {
  audit: CommandActivitySink;
  activityLog: {
    log: EventLog;
    hasReplyText: (runId: string) => boolean;
    textForRun: (runId: string) => string;
    rawTextForRun: (runId: string) => string;
  };
  report: ChatFailureReporter;
  setUnavailable: (tools: readonly import('@jini-ai/mcp').UnavailableTool[]) => void;
  gapToolId: string;
};
