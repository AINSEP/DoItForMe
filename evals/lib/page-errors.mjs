// Uncaught renderer errors seen while one case ran. They are evidence beside the grade, never the
// grade itself. A batch reuses its page, so each case starts a new, bounded buffer.
import { errorMessage, safeDiagnostic } from './redact.mjs';

const limit = 20;
const length = 240;
const buffers = new WeakMap();

function record(buffer, error) {
  if (buffer.messages.length >= limit) buffer.dropped++;
  else buffer.messages.push(safeDiagnostic(errorMessage(error).split('\n', 1)[0], length));
}

export function beginPageErrors(page) {
  if (!buffers.has(page)) page.on('pageerror', (error) => record(buffers.get(page), error));
  const buffer = { messages: [], dropped: 0 };
  buffers.set(page, buffer);
  return buffer;
}

/** The fields an attempt carries, or none when the page raised nothing. */
export function pageErrorEvidence(buffer) {
  if (!buffer?.messages.length) return {};
  return { pageErrors: buffer.messages, ...(buffer.dropped ? { pageErrorsDropped: buffer.dropped } : {}) };
}
