import { ToolInputError } from '@jini-ai/core';
import { CommandApprovalError, CommandRefusal } from '@difm/commands';
import { createErrorCatalog } from '@jini-ai/core/errors/catalog';
import { defineErrorScope } from '@jini-ai/core/errors/bindings';
import { defineErrorSentences } from '@jini-ai/core/errors/sentences';
import { z } from 'zod';
import { CalendarRefusal } from '../../../features/calendar/contracts/index.ts';

const scope = 'difm';
const text = { mode: 'sentence' } as const;
type Refusal = 'UNTRUSTED' | 'NOT_FOUND' | 'NO_LIVE_PAGE' | 'BODY' | 'TOO_LARGE' | 'CANCELLED' | 'NO_TAB' | 'NO_ROUTE' | 'STARTING';

export class RequestRefusal extends Error {
  readonly code: Refusal;
  constructor(code: Refusal) {
    super(code);
    this.code = code;
  }
}

function sentence(status: number, { message, action }: { message: string; action: string }) {
  return { status, message, action, audience: 'anyone', retryable: false } as const;
}

const codes = {
  DIFM_INPUT: sentence(400, { message: 'The action received invalid input.', action: 'Check the fields and try again.' }),
  DIFM_UNAVAILABLE: sentence(404, { message: 'This command is not available.', action: 'Refresh the available commands.' }),
  DIFM_HUMAN_REQUIRED: sentence(403, { message: 'This action needs the workspace operator.', action: 'Complete it in the app.' }),
  DIFM_BUSY: sentence(409, { message: 'Another change is still running.', action: 'Wait for it to finish before retrying.' }),
  DIFM_CHANGED: sentence(409, { message: 'The target changed while awaiting approval.', action: 'Review a new proposal.' }),
  DIFM_APPROVAL: sentence(403, { message: 'The proposal was declined or expired.', action: 'Ask for a new proposal if you still want the change.' }),
  DIFM_CANCELLED: sentence(409, { message: 'The action was cancelled.', action: 'Start it again if you still want the change.' }),
  DIFM_UNTRUSTED: sentence(403, { message: 'This request is not from the trusted workspace.', action: 'Reopen the local DIFM window or tab.' }),
  DIFM_NOT_FOUND: sentence(404, { message: 'That error ID is not in the local log.', action: 'List recent errors and check the ID.' }),
  DIFM_NO_LIVE_PAGE: sentence(409, { message: 'This chat has no live workspace page.', action: 'Open the in-app assistant beside the page and ask again.' }),
  DIFM_BODY: sentence(400, { message: 'The request body could not be read.', action: 'Check its format and try again.' }),
  DIFM_NO_TAB: sentence(409, { message: 'This DIFM tab is no longer connected.', action: 'Reload this tab and try again.' }),
  DIFM_NO_ROUTE: sentence(404, { message: 'This DIFM route is no longer available.', action: 'Open it from the workspace again.' }),
  DIFM_STARTING: sentence(503, { message: 'The local workspace is not ready.', action: 'Wait briefly, then reopen the workspace.' }),
  DIFM_TOO_LARGE: sentence(413, { message: 'The request is larger than this action accepts.', action: 'Send less data or fewer files.' }),
  DIFM_CALENDAR_CONNECT: sentence(409, { message: 'Calendar has no usable Google Calendar connection. It cannot save standalone local events.', action: 'Connect Google Calendar and grant access in Integrations.' }),
  DIFM_CALENDAR_RECONNECT: sentence(409, { message: 'The saved Google Calendar connection could not be restored.', action: 'Check the account connection in Integrations.' }),
  DIFM_CALENDAR_WRITE: sentence(403, { message: 'Google Calendar is connected, but this event action has no write grant.', action: 'Grant the specific write access in Integrations.' }),
  DIFM_CALENDAR_READ_ONLY: sentence(403, { message: 'This chat has read-only access to integrations.', action: 'Use a chat that permits external writes or make the change yourself.' }),
};

export const catalog = createErrorCatalog({
  sentences: [defineErrorSentences({ domain: 'DIFM', codes })],
  scopes: [defineErrorScope({ scope, bindings: [
    { error: CommandRefusal, codes: ['DIFM_INPUT', 'DIFM_UNAVAILABLE', 'DIFM_HUMAN_REQUIRED', 'DIFM_BUSY', 'DIFM_CHANGED'],
      codeOf: ({ error }) => 'DIFM_' + (error as CommandRefusal).code, text },
    { error: CommandApprovalError, codes: ['DIFM_APPROVAL', 'DIFM_CANCELLED'],
      codeOf: ({ error }) => (error as CommandApprovalError).status === 'cancelled' ? 'DIFM_CANCELLED' : 'DIFM_APPROVAL', text },
    { error: RequestRefusal, codes: ['DIFM_UNTRUSTED', 'DIFM_NOT_FOUND', 'DIFM_NO_LIVE_PAGE', 'DIFM_BODY', 'DIFM_TOO_LARGE', 'DIFM_CANCELLED',
      'DIFM_NO_TAB', 'DIFM_NO_ROUTE', 'DIFM_STARTING'],
      codeOf: ({ error }) => 'DIFM_' + (error as RequestRefusal).code, text },
    { error: CalendarRefusal, codes: ['DIFM_CALENDAR_CONNECT', 'DIFM_CALENDAR_RECONNECT', 'DIFM_CALENDAR_WRITE', 'DIFM_CALENDAR_READ_ONLY'],
      codeOf: ({ error }) => 'DIFM_CALENDAR_' + (error as CalendarRefusal).code, text },
    { error: z.ZodError, code: 'DIFM_INPUT', text },
    { error: ToolInputError, code: 'DIFM_INPUT', text },
  ] })],
});

export function catalogStartupCopy(profileInUse: boolean) {
  return profileInUse
    ? '[DIFM_PROFILE_IN_USE] Close the other DIFM instance or select a different data folder.'
    : '[DIFM_STARTUP] Check that the local port and DIFM data folder are available, then reopen DIFM.';
}
