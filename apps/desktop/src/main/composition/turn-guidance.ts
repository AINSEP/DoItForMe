import { NAVIGATION_TURN_GUIDANCE } from '@jini-ai/agentic/core';
import { adminTurnGuidance } from '@difm/admin/tools';
import { chatDataTurnGuidance, openEditorTurnGuidance, phoneTurnGuidance, chatApprovalTurnGuidance } from '@difm/chat/tools';
import { documentTurnGuidance, openPdfTurnGuidance } from '@difm/documents/tools';
import { extensionTurnGuidance } from '@difm/extensions/tools';
import { attachmentTurnGuidance, downloadTurnGuidance, foldersTurnGuidance } from '@difm/library-media/tools';
import { docEditorTurnGuidance } from '@difm/notes-office/tools';
import { credentialTurnGuidance, secretsPageTurnGuidance } from '@difm/secrets-vault/tools';
import { taskTurnGuidance } from '@difm/tasks/tools';
import { viewTurnGuidance } from '@difm/views-design/tools';

export type CalendarTurnRouting = {
  /** Stable guidance for the system prompt. */
  turn: string;
  /** The clock line that goes with each turn's message. */
  time: (context: { timeZone?: string }) => string;
  move: string;
};

export type TurnGuidance = ReturnType<typeof collectTurnGuidance>;

export function collectTurnGuidance(calendar?: CalendarTurnRouting) {
  return {
    attachments: attachmentTurnGuidance,
    download: downloadTurnGuidance,
    approvals: chatApprovalTurnGuidance,
    trash: adminTurnGuidance.trash,
    activity: adminTurnGuidance.activity,
    workspaceHealth: [adminTurnGuidance.workspaceHealth, calendar?.move, adminTurnGuidance.triage,
      taskTurnGuidance.inbox, taskTurnGuidance.proposal].filter(Boolean).join(' '),
    workspaceNavigation: foldersTurnGuidance + ' ' + viewTurnGuidance.section,
    phone: phoneTurnGuidance(extensionTurnGuidance.phoneSourceRead),
    data: chatDataTurnGuidance(extensionTurnGuidance.sourceRead),
    openEditor: openEditorTurnGuidance,
    editors: { doc: docEditorTurnGuidance, sheet: documentTurnGuidance.sheetEditor,
      deck: documentTurnGuidance.deckEditor, page: viewTurnGuidance.pageEditor },
    pdfSigning: documentTurnGuidance.pdfSigning,
    openPdf: openPdfTurnGuidance,
    destination: [documentTurnGuidance.namedDeck, taskTurnGuidance.open, taskTurnGuidance.reminder].join(' '),
    calendar: calendar?.turn ?? '',
    calendarTime: calendar?.time ?? (() => ''),
    watch: taskTurnGuidance.watch,
    schedule: taskTurnGuidance.schedule,
    actionItems: taskTurnGuidance.actionItems,
    credentials: credentialTurnGuidance,
    secretsPage: secretsPageTurnGuidance,
    views: viewTurnGuidance.views,
    pages: viewTurnGuidance.pages,
    resultPage: NAVIGATION_TURN_GUIDANCE + viewTurnGuidance.result,
    pageForm: viewTurnGuidance.form,
    background: extensionTurnGuidance.background,
    sourceRead: extensionTurnGuidance.sourceRead,
    visualSource: extensionTurnGuidance.visualSource,
    actionRoute: extensionTurnGuidance.actionRoute,
  };
}
