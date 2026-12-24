import { redactUserText as redactKnownSecrets } from './redaction.ts';
import { redactUserText, type RedactUserText } from '@jini-ai/chat/core';
import { scanTextForSecrets } from '@jini-ai/observability/redaction/secrets-only';

const removed = '[token removed]';
export const credentialCardDirective = 'DIFM_CREDENTIAL_CARD ';
const extraShapes = /(?<![\w-])(?:\d{6,12}:[\w-]{30,}|GOCSPX-[\w-]{20,}|[\w-]{10,}\.apps\.googleusercontent\.com)(?![\w-])/g;
const labeled = /(\b(?:api[ -]?key|(?:access|verify|bearer|bot)[ -]?token|token|(?:app|client)[ -]?secret|password)(?:["']?\s*[:=]\s*|\s+is\s+)[`"']?)([\w./+=~-]{8,})/gi;

export const redactChatCredentials: RedactUserText = ({ text }, options) => {
  let masked = text.replace(extraShapes, removed).replace(labeled, (match, prefix: string, value: string) =>
    /[:=]/.test(prefix) || /\d|[_+/=~-]/.test(value) ? prefix + removed : match);
  // Use the shared scanner's exact matches, starting with the longest so overlapping
  // provider patterns cannot leave the tail of a value in the transcript.
  const hits = scanTextForSecrets({ text: masked }).sort((a, b) => b.value.length - a.value.length);
  for (const { value } of hits) masked = masked.replaceAll(value, removed);
  const known = redactKnownSecrets({ text: masked }, options);
  const result = redactUserText({ text: known.text }, options);
  const count = known.count + result.count + (masked === text ? 0 : masked.split(removed).length - text.split(removed).length);
  return { text: result.text, secretRedacted: count > 0, count };
};
