import { useChatPaneAgentControl, type UseChatPaneResult } from '@jini-ai/chat/react/chat-pane';

/**
 * Which messages did the person write? Jini's composer cannot say yet (the composer, sendPrompt and the
 * Continue button all start a run the same way), so the app matches the text its composer sent.
 * Anything unmatched counts as not typed and waits for review.
 * Delete this module when @jini-ai/chat reports the origin of a send.
 */
const sendCap = 8;
const insertCap = 50;
const sends = new Map<string, string[]>();
/** Not per chat: a draft holding any of these was not wholly written by the person. */
let inserted: string[] = [];

/** Call wherever code, not the person, puts or sends text. */
export function noteInsertedText(text: string) {
  if (text.trim()) inserted = [...inserted, text.trim()].slice(-insertCap);
}

/** The composer's own send: `draft` as the person sees it, `sent` as it will leave after redaction. */
export function noteComposerSend({ conversationId, draft, sent }: { conversationId: string; draft: string; sent: string }) {
  const text = sent.trim();
  if (!text || inserted.some((part) => draft.includes(part))) return;
  sends.set(conversationId, [...(sends.get(conversationId) ?? []), text].slice(-sendCap));
}

/** Whether the composer sent exactly this text. Each send matches once, so a replay or a copy by code does not. */
export function takeTyped({ conversationId, prompt }: { conversationId: string; prompt: string }) {
  const waiting = sends.get(conversationId) ?? [];
  const at = waiting.indexOf(prompt.trim());
  if (at < 0) return false;
  sends.set(conversationId, waiting.toSpliced(at, 1));
  return true;
}

/** Jini's agent control writes drafts and sends prompts through the pane, so note both as they pass. */
export function notingPane(pane: UseChatPaneResult): UseChatPaneResult {
  return { ...pane,
    sendPrompt: (prompt) => { noteInsertedText(prompt); return pane.sendPrompt(prompt); },
    composer: { ...pane.composer, setDraft: (text) => { noteInsertedText(text); pane.composer.setDraft(text); } },
  };
}

export function useNotingAgentControl(input: Parameters<typeof useChatPaneAgentControl>[0], options: Parameters<typeof useChatPaneAgentControl>[1],
  useControl = useChatPaneAgentControl) {
  return useControl({ ...input, pane: notingPane(input.pane) }, options);
}

export function notingInsertions<H extends { insertText: (text: string) => void }>(composer: { current: H | null }) {
  return { get current() {
    const handle = composer.current;
    return handle && { ...handle, insertText: (text: string) => { noteInsertedText(text); handle.insertText(text); } };
  } };
}
