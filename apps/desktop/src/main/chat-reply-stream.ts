import { replyPreview, redactSecrets } from '../contracts/redaction.ts';

type Append = (delta: string) => void;

export function createReplyStream(append: Append) {
  let sent = '';
  const publish = (text: string) => {
    if (!text.startsWith(sent) || text.length === sent.length) return;
    const delta = text.slice(sent.length);
    sent = text;
    append(delta);
  };
  return {
    preview: (raw: string) => publish(replyPreview(raw)),
    /** Publish all text so far. Use at the end of the reply and where a tool call ends a message. */
    finish: (raw: string) => publish(redactSecrets({ input: raw })),
  };
}
