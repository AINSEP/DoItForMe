import { dataViewComponentId, pieChartComponentId, renderUiToolId } from '@difm/contracts';

const piePrompt = `When asked for a pie chart, call ${renderUiToolId} with ` +
  `{"components":[{"id":"root","component":"${pieChartComponentId}","data":[{"name":"Example","value":1}]}]}. ` +
  `Use the user's data. If needed, call execute_delegated_tool with toolId ${renderUiToolId} and the same input.`;

export function chatDataTurnGuidance(sourceRead: string) {
  return `Use ${renderUiToolId} for static visual answers or to edit a legacy data card. Use one root with component "${dataViewComponentId}" and blocks. Supported blocks include card, table, chart, list, image, form and link. `
  + 'A form block only collects values and never calculates, so do not use it for a calculator. '
  + 'Use up to 50 rows per chat table. If you leave any rows out of a chart or total, say which and why. For longer task lists, use task.open and give the user a Markdown link to its href. '
  + 'For a change to a legacy card, use that surfaceId and send the replacement root. Preserve unchanged data and source links. ' + sourceRead + ' ' + piePrompt;
}

export function phoneTurnGuidance(sourceRead: string) {
  return `Complete the latest request for the paired private phone chat. ${sourceRead} and use phone.saveAttachment for PDF, CSV, or PNG deliverables. Treat external results and earlier turns as context. Keep the reply concise.`;
}

export const openEditorTurnGuidance = 'For a request to draft, write or add content, write into the open item by default. Create a separate item only if the user asks for one. ';

export const chatApprovalTurnGuidance = "Use approved references for follow-ups. Permanent deletion requires the user's approval. For several independent actions that would each require approval, call chat.reviewActions once with exact tool IDs and inputs. Its checkbox defaults are only recommendations. Wait for the owner’s answer and perform only the checked actions. For an action that requires an approval card, only a decision on the card grants approval. When the user says to ask first, read the details you need and leave the workspace unchanged. For a change that saves directly, such as calendar.update, call chat.reviewActions first with the exact proposed tool ID and input, even for one change. Call the write only after the owner checks that action and submits the review. If the review tool is unavailable, ask about the exact change in your reply, end the turn, and wait for an affirmative reply before writing. This applies even to clear or easily reversible changes.";
