import { viewRevisionPath } from '../contracts/chat-ag-ui.ts';
import { secretCard } from '../contracts/secrets.ts';
import type { RunEndPayload, RunProtocolEvent } from '@jini-ai/protocol';
import type { ChatReplyEvent, ChatSurfaceEvent } from '../contracts/bridge.ts';

type Status = NonNullable<RunEndPayload['status']>;
export type Reply = { content: string; events: ChatReplyEvent[]; status: Status };
type Event = Pick<Extract<RunProtocolEvent, { kind: 'agent' }>, 'kind' | 'payload'>
  | Pick<Extract<RunProtocolEvent, { kind: 'error' }>, 'kind' | 'payload'>;
type Publish = (event: { kind: 'text'; text: string } | ChatSurfaceEvent) => void;

const textAuthStarts = ['not logged in', 'please run /login', 'authentication required'];
const authError = /\b(?:not logged in|please run \/login|unauthorized|authentication (?:failed|required|error)|(?:invalid|missing) api key|incorrect api key|(?:status(?: code)?[ :]+|http\s+)401)\b/i;
const authCodes = new Set(['UNAUTHORIZED', 'AUTH_REQUIRED', 'AGENT_AUTH_REQUIRED', 'AUTHENTICATION_FAILED']);
const signIn: Readonly<Record<string, string>> = {
  claude: 'Sign in to Claude Code. Run claude in your terminal and enter /login, then send your message again.',
  codex: 'Sign in to Codex. Run codex login in your terminal, then send your message again.',
};

function possibleAuthText({ text }: { text: string }) {
  const start = text.trimStart().toLowerCase();
  return start.length <= 512 && textAuthStarts.some((prefix) => prefix.startsWith(start) || start.startsWith(prefix));
}

function signInRequired({ status, explicit, text }: { status?: Status; explicit: boolean; text: string }) {
  return status === 'failed' && (explicit || authError.test(text));
}

function projectSurface({ payload }: { payload: Extract<Event, { kind: 'agent' }>['payload'] }): ChatSurfaceEvent | undefined {
  if (payload.type === 'a2ui') return { kind: 'ext', name: 'a2ui', data: payload.message };
  if (payload.type !== 'mcp-ui') return;
  const data = (payload.resource as { difmSecretCard?: unknown } | null)?.difmSecretCard;
  const parsed = secretCard.safeParse(data);
  if (parsed.success) return { kind: 'ext', name: 'mcp-ui', data: parsed.data };
}

function persistentSurface(event: ChatSurfaceEvent) {
  const body = event.data as { updateDataModel?: { path?: string } } | null;
  return event.name !== 'a2ui' || body?.updateDataModel?.path !== viewRevisionPath;
}

export function createChatRunProjection({ agentId, push }: { agentId: string; push?: Publish }) {
  let content = '';
  let held = '';
  let error = '';
  let needsSignIn = false;
  const events: ChatReplyEvent[] = [];
  const text = ({ delta }: { delta: string }) => {
    if (!content) {
      held += delta;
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
      const surface = projectSurface({ payload });
      if (!surface) return;
      if (persistentSurface(surface)) events.push(surface);
      push?.(surface);
    }
  };
  const finish = ({ status }: { status?: Status }): Reply => {
    const auth = signInRequired({ status, explicit: needsSignIn, text: held });
    if (held && !auth) {
      content += held;
      push?.({ kind: 'text', text: held });
    }
    if (!status) content = [content, 'This reply was interrupted when Do It For Me closed.'].filter(Boolean).join('\n\n');
    const message = auth ? signIn[agentId] ?? 'Sign in to the selected CLI in your terminal, then send your message again.' : error;
    if (status === 'failed' && message) events.push({ kind: 'status', code: 'run_terminal', label: message });
    return { content, events, status: status ?? 'failed' };
  };
  return { accept, finish };
}
