import { askChoiceToolId, choiceUriPrefix, redactSecrets } from '@difm/contracts';
import { parseUIResource } from '@jini-ai/protocol/mcp-ui';
import { viewRevisionPath } from '@difm/contracts';
import { secretCard } from '@difm/contracts';
import type { RunEndPayload, RunProtocolEvent } from '@jini-ai/protocol';
import type { ChatReplyEvent, ChatSurfaceEvent } from '@difm/contracts';
import { credentialCardDirective } from '@difm/contracts';

type Status = NonNullable<RunEndPayload['status']>;
export type Reply = { content: string; events: ChatReplyEvent[]; status: Status; credentialRequest?: string };
type Event = Pick<Extract<RunProtocolEvent, { kind: 'agent' }>, 'kind' | 'payload'>
  | Pick<Extract<RunProtocolEvent, { kind: 'error' }>, 'kind' | 'payload'>;
type Publish = (event: { kind: 'text'; text: string } | ChatSurfaceEvent) => void;

const textAuthStarts = ['not logged in', 'please run /login', 'authentication required'];
const authError = /\b(?:not logged in|please run \/login|unauthorized|authentication (?:failed|required|error)|(?:invalid|missing) api key|incorrect api key|(?:status(?: code)?[ :]+|http\s+)401)\b/i;
const authCodes = new Set(['UNAUTHORIZED', 'AUTH_REQUIRED', 'AGENT_AUTH_REQUIRED', 'AUTHENTICATION_FAILED']);
const signIn: Readonly<Record<string, string>> = {
  claude: 'Sign in to Claude Code. Run claude in your terminal and enter /login, then send your message again.',
  'fast-api': 'Check the saved provider key and model access in API keys, then retry.',
  codex: 'Sign in to Codex. Run codex login in your terminal, then send your message again.',
};
const anySignIn = 'Sign in to the selected CLI in your terminal, then send your message again.';
/** Every sign-in notice a failed reply can carry. */
export const signInNotices: readonly string[] = [...Object.values(signIn), anySignIn];

function possibleAuthText({ text }: { text: string }) {
  const start = text.trimStart().toLowerCase();
  return start.length <= 512 && textAuthStarts.some((prefix) => prefix.startsWith(start) || start.startsWith(prefix));
}

function signInRequired({ status, explicit, text }: { status?: Status; explicit: boolean; text: string }) {
  return status === 'failed' && (explicit || authError.test(text));
}

function projectSurface({ payload, choiceCalls }: {
  payload: Extract<Event, { kind: 'agent' }>['payload']; choiceCalls: Map<string, boolean>;
}): ChatSurfaceEvent | undefined {
  if (payload.type === 'tool_use' && payload.name === askChoiceToolId && payload.toolOrigin === 'bridge') choiceCalls.set(payload.id, false);
  if (payload.type === 'tool_result') choiceCalls.delete(payload.toolUseId);
  if (payload.type === 'a2ui') return { kind: 'ext', name: 'a2ui', data: payload.message };
  if (payload.type !== 'mcp-ui') return;
  const resource = choiceCalls.has(payload.toolUseId) ? parseUIResource({ value: payload.resource }) : undefined;
  if (resource?.resource.uri.startsWith(choiceUriPrefix)) {
    choiceCalls.set(payload.toolUseId, true);
    return { kind: 'ext', name: 'mcp-ui', data: resource };
  }
  return projectCredentialCard(payload.resource);
}

export function projectCredentialCard(resource: unknown): ChatSurfaceEvent | undefined {
  const data = (resource as { difmSecretCard?: unknown } | null)?.difmSecretCard;
  const parsed = secretCard.safeParse(data);
  if (parsed.success) return { kind: 'ext', name: 'mcp-ui', data: parsed.data };
}

function forcedFailure({ forced, status, error, text, eventCount }: {
  forced: boolean; status?: Status; error: string; text: string; eventCount: number;
}) {
  return forced && status === 'succeeded' && (Boolean(error) || (!text.trim() && eventCount === 0));
}

function replyFailure({ agentId, auth, error }: { agentId: string; auth: boolean; error: string }) {
  if (auth) return signIn[agentId] ?? anySignIn;
  return error.trim() || 'The assistant could not finish the reply. You can retry your message.';
}

function persistentSurface(event: ChatSurfaceEvent) {
  const body = event.data as { updateDataModel?: { path?: string } } | null;
  return event.name !== 'a2ui' || body?.updateDataModel?.path !== viewRevisionPath;
}

function couldBeCredentialDirective(text: string) {
  const start = text.trimStart();
  return credentialCardDirective.startsWith(start) || start.startsWith(credentialCardDirective);
}

function credentialReply({ held, events, status }: { held: string; events: ChatReplyEvent[]; status?: Status }): Reply | undefined {
  const directive = held.trimStart();
  if (!directive.startsWith(credentialCardDirective)) return;
  const credentialRequest = directive.slice(credentialCardDirective.length).trim();
  return { content: '', events, status: status ?? 'failed', ...(status === 'succeeded' ? { credentialRequest } : {}) };
}

export function createChatRunProjection({ agentId, push, allowCredentialDirective }: { agentId: string; push?: Publish; allowCredentialDirective?: boolean }) {
  let [content, held, error] = ['', '', ''];
  let needsSignIn = false;
  const events: ChatReplyEvent[] = [];
  const choiceCalls = new Map<string, boolean>();
  const text = ({ delta }: { delta: string }) => {
    if (!delta) return;
    if (!content) {
      held += delta;
      if (allowCredentialDirective && couldBeCredentialDirective(held)) {
        held = held.slice(0, 1024);
        return;
      }
      if (possibleAuthText({ text: held })) return;
      delta = held;
      held = '';
    }
    content += delta;
    push?.({ kind: 'text', text: delta });
  };
  const recordError = (payload: Extract<Event, { kind: 'error' }>['payload']) => {
    error ||= payload.message;
    needsSignIn ||= authCodes.has(payload.error?.code ?? '') || authError.test(payload.message);
  };
  const accept = ({ kind, payload }: Event) => {
    if (kind === 'error') recordError(payload);
    else if (payload.type === 'text_delta') text({ delta: payload.delta });
    else {
      const surface = projectSurface({ payload, choiceCalls });
      if (!surface) return;
      if (persistentSurface(surface)) events.push(surface);
      push?.(surface);
    }
  };
  const finish = ({ status, forced = false }: { status?: Status; forced?: boolean }): Reply => {
    const card = allowCredentialDirective && credentialReply({ held, events, status });
    if (!card && forcedFailure({ forced, status, error, text: content + held, eventCount: events.length })) status = 'failed';
    const auth = signInRequired({ status, explicit: needsSignIn, text: held });
    // Keep directives private even on failure, while still recording the terminal reason.
    if (status === 'failed') events.push({ kind: 'status', code: 'run_terminal', label: redactSecrets({ input: replyFailure({ agentId, auth, error }) }) });
    if (card) return card;
    return finalText({ content, held, auth, push, status, events });
  };
  return { accept, awaitingChoice: () => [...choiceCalls.values()].includes(true), finish };
}

function finalText({ content, held, auth, push, status, events }: {
  content: string; held: string; auth: boolean; push?: Publish; status?: Status; events: ChatReplyEvent[];
}): Reply {
  if (held && !auth) {
    content += held;
    push?.({ kind: 'text', text: held });
  }
  content = redactSecrets({ input: content });
  if (!status) content = [content, 'This reply was interrupted when Do It For Me closed.'].filter(Boolean).join('\n\n');
  return { content, events, status: status ?? 'failed' };
}
