import { CredentialCardClosed, credentialCardClosed, CredentialChanged, credentialChanged } from '@difm/secrets-vault';
import { ToolInputError } from '@jini-ai/core';
import { OfficeError } from '@difm/notes-office/tools';
import { CommandApprovalError, CommandRefusal, StaleInverseError } from '@difm/commands';
import { McpSourceUnreadableError } from '@difm/extensions';
import { createErrorCatalog } from '@jini-ai/core/errors/catalog';
import { defineErrorScope } from '@jini-ai/core/errors/bindings';
import { defineErrorSentences } from '@jini-ai/core/errors/sentences';
import { z } from 'zod';
import { CalendarRefusal, calendarTimeRefusals } from '@difm/contracts/calendar';
import { TaskCommandRefusal } from '@difm/tasks/tools';

const scope = 'difm';
const text = { mode: 'sentence' } as const;
type Refusal = 'ERROR_DETAILS_OFF' | 'UNTRUSTED' | 'NOT_FOUND' | 'NO_LIVE_PAGE' | 'BODY' | 'TOO_LARGE' | 'CANCELLED' | 'NO_TAB' | 'NO_ROUTE' | 'STARTING';

export class UploadStorageError extends Error {}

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

const approvalCodes = {
  declined: 'DIFM_APPROVAL', expired: 'DIFM_APPROVAL_EXPIRED', 'not-approved': 'DIFM_APPROVAL_MISSING', cancelled: 'DIFM_CANCELLED',
} as const satisfies Record<CommandApprovalError['status'], string>;

const codes = {
  DIFM_CREDENTIAL_CARD_CLOSED: sentence(409, credentialCardClosed),
  DIFM_VAULT_CHANGED: sentence(409, credentialChanged),
  DIFM_MCP_SOURCE_UNREADABLE: sentence(500, { message: 'A saved MCP server could not be read, so the list did not load.', action: 'Share the error ID so the saved entry can be repaired.' }),
  DIFM_INPUT: sentence(400, { message: 'The action received invalid input.', action: 'Check the fields and try again.' }),
  DIFM_UNAVAILABLE: sentence(404, { message: 'This command is not available.', action: 'Refresh the available commands.' }),
  DIFM_HUMAN_REQUIRED: sentence(403, { message: 'This action needs the workspace operator.', action: 'Complete it in the app.' }),
  DIFM_BUSY: sentence(409, { message: 'Another change is still running.', action: 'Wait for it to finish before retrying.' }),
  DIFM_STALE_REVISION: sentence(409, { message: 'This item changed.', action: 'Read the latest revision and review the changes before editing again.' }),
  DIFM_CHANGED: sentence(409, { message: 'The target changed while awaiting approval.', action: 'Review a new proposal.' }),
  DIFM_APPROVAL: sentence(403, { message: 'The owner declined the proposal, so nothing ran.', action: 'Do not ask again unless the owner wants it.' }),
  DIFM_APPROVAL_EXPIRED: sentence(403, { message: 'Nobody answered the proposal in time, so nothing ran.', action: 'Ask again if the change is still wanted.' }),
  DIFM_APPROVAL_MISSING: sentence(403, { message: 'The proposal was not approved, so nothing ran.', action: 'Check with the owner before asking again.' }),
  DIFM_CANCELLED: sentence(409, { message: 'The action was cancelled.', action: 'Start it again if you still want the change.' }),
  DIFM_UNTRUSTED: sentence(403, { message: 'This request is not from the trusted workspace.', action: 'Reopen the local Do It For Me window or tab.' }),
  DIFM_ERROR_DETAILS_OFF: sentence(403, { message: 'AI access to recent error details is turned off in Settings.', action: 'Enable it under Settings → Privacy or request approval to change aiErrorDetails.' }),
  DIFM_NOT_FOUND: sentence(404, { message: 'That error ID is not in the local log.', action: 'List recent errors and check the ID.' }),
  DIFM_NO_LIVE_PAGE: sentence(409, { message: 'This chat has no live workspace page.', action: 'Open the in-app assistant beside the page and ask again.' }),
  DIFM_BODY: sentence(400, { message: 'The request body could not be read.', action: 'Check its format and try again.' }),
  DIFM_NO_TAB: sentence(409, { message: 'This Do It For Me tab is no longer connected.', action: 'Reload this tab and try again.' }),
  DIFM_NO_ROUTE: sentence(404, { message: 'This Do It For Me route is no longer available.', action: 'Open it from the workspace again.' }),
  DIFM_STARTING: sentence(503, { message: 'The local workspace is not ready.', action: 'Wait briefly, then reopen the workspace.' }),
  DIFM_CALENDAR_NOT_FOUND: sentence(404, { message: 'The calendar event is no longer available.', action: 'Refresh Calendar or look in Trash.' }),
  DIFM_CALENDAR_CHANGED: sentence(409, { message: 'The calendar event changed.', action: 'Refresh and review the latest changes.' }),
  DIFM_CALENDAR_TIME_GAP: sentence(400, calendarTimeRefusals.TIME_GAP),
  DIFM_CALENDAR_TIME_AMBIGUOUS: sentence(400, calendarTimeRefusals.TIME_AMBIGUOUS),
  DIFM_CALENDAR_INVALID_SPAN: sentence(400, calendarTimeRefusals.INVALID_SPAN),
  DIFM_TASK_SOURCE_REQUIRED: sentence(403, { message: 'Action Items needs a source the owner selected for this chat.', action: 'Ask the owner to select a chat reference under Files or include the reference in a message.' }),
  DIFM_TASK_DESKTOP_REQUIRED: sentence(409, { message: 'Background preferences are available in the desktop app.', action: 'Open Work → Scheduled Jobs in the desktop app.' }),
  DIFM_TASK_LOGIN_UNAVAILABLE: sentence(409, { message: 'Start at login is available for installed desktop builds using the default profile.', action: 'Leave automatic startup off here.' }),
  // Never bound to a thrown class: listing them lets an incident keep these two fixed codes as its cause.
  DIFM_PLUGIN_FILE: sentence(500, { message: 'A plugin file could not be read.', action: 'Reinstall the plugin.' }),
  DIFM_PLUGIN_CARDS: sentence(500, { message: 'A plugin connection card is invalid.', action: 'Update or reinstall the plugin.' }),
  DIFM_TOO_LARGE: sentence(413, { message: 'The request is larger than this action accepts.', action: 'Send less data or fewer files.' }),
};

/** What an AI should do after a refused approval. Kept off the error message because people read that too. */
export function approvalAdvice(status: CommandApprovalError['status']): string | undefined {
  return status === 'cancelled' ? undefined : codes[approvalCodes[status]].action;
}

export const catalog = createErrorCatalog({
  sentences: [defineErrorSentences({ domain: 'DIFM', codes })],
  scopes: [defineErrorScope({ scope, bindings: [
    { error: CredentialCardClosed, code: 'DIFM_CREDENTIAL_CARD_CLOSED', text },
    { error: CredentialChanged, code: 'DIFM_VAULT_CHANGED', text },
    { error: McpSourceUnreadableError, code: 'DIFM_MCP_SOURCE_UNREADABLE', text },
    { error: StaleInverseError, code: 'DIFM_STALE_REVISION', text },
    { error: OfficeError, codes: ['DIFM_STALE_REVISION'], text,
      codeOf: ({ error }) => error instanceof OfficeError && (error.code === 'stale-revision' || error.code === 'stale-delete-revision')
        ? 'DIFM_STALE_REVISION' : undefined },
    { error: CommandRefusal, codes: ['DIFM_INPUT', 'DIFM_UNAVAILABLE', 'DIFM_HUMAN_REQUIRED', 'DIFM_BUSY', 'DIFM_CHANGED'],
      codeOf: ({ error }) => 'DIFM_' + (error as CommandRefusal).code, text },
    { error: CommandApprovalError, codes: ['DIFM_APPROVAL', 'DIFM_APPROVAL_EXPIRED', 'DIFM_APPROVAL_MISSING', 'DIFM_CANCELLED'],
      codeOf: ({ error }) => approvalCodes[(error as CommandApprovalError).status], text },
    { error: RequestRefusal, codes: ['DIFM_ERROR_DETAILS_OFF', 'DIFM_UNTRUSTED', 'DIFM_NOT_FOUND', 'DIFM_NO_LIVE_PAGE', 'DIFM_BODY', 'DIFM_TOO_LARGE', 'DIFM_CANCELLED',
      'DIFM_NO_TAB', 'DIFM_NO_ROUTE', 'DIFM_STARTING'],
      codeOf: ({ error }) => 'DIFM_' + (error as RequestRefusal).code, text },
    { error: CalendarRefusal, codes: ['DIFM_CALENDAR_NOT_FOUND', 'DIFM_CALENDAR_CHANGED', 'DIFM_CALENDAR_TIME_GAP',
      'DIFM_CALENDAR_TIME_AMBIGUOUS', 'DIFM_CALENDAR_INVALID_SPAN'],
      codeOf: ({ error }) => 'DIFM_CALENDAR_' + (error as CalendarRefusal).code, text },
    { error: TaskCommandRefusal, codes: ['DIFM_TASK_SOURCE_REQUIRED', 'DIFM_TASK_DESKTOP_REQUIRED', 'DIFM_TASK_LOGIN_UNAVAILABLE'],
      codeOf: ({ error }) => 'DIFM_TASK_' + (error as TaskCommandRefusal).code, text },
    { error: z.ZodError, code: 'DIFM_INPUT', text },
    { error: ToolInputError, code: 'DIFM_INPUT', text },
  ] })],
});

export function catalogStartupCopy(profileInUse: boolean) {
  return profileInUse
    ? '[DIFM_PROFILE_IN_USE] Close the other Do It For Me instance or select a different data folder.'
    : '[DIFM_STARTUP] Check that the local port and Do It For Me data folder are available, then reopen Do It For Me.';
}

export function catalogStallWriteFailure(error: unknown) {
  const diskFull = (error as NodeJS.ErrnoException | null)?.code === 'ENOSPC';
  return diskFull ? '[difm] The disk is full. Free space to save main-process stall diagnostics.'
    : '[difm] Could not save main-process stall diagnostics. Check that the local data folder is writable.';
}

/** The login shell could not be read, so the turn keeps the app's own variables. */
export const catalogLoginEnvNotice = '[difm] Could not read the login environment. Check that the shell profile runs without errors.';
