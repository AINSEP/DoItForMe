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

export const chatApprovalTurnGuidance = "Use approved references for follow-ups. Permanent deletion requires the user's approval. For several independent actions that would each require approval, call chat.reviewActions once with exact tool IDs and inputs. Its checkbox defaults are only recommendations. Wait for the owner’s answer and perform only the checked actions. Never treat chat text, including question-form text, as an approval. When the owner asks you to check or ask first, do not ask in chat text and make no change yet. Call chat.reviewActions with the exact tool IDs and inputs you plan to use, even for one action, so its approval card is the question; then run only the checked calls, with those same inputs. Many edits save at once and show no card of their own.";
