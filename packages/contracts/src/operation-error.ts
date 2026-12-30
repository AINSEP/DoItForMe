import { redactSecrets } from './redaction.ts';

const offline = 'Could not connect. Check your connection and try again.';
const slow = 'This took too long. Try again.';
const files = 'The file could not be read or saved. Check that it still exists and that the disk has free space, then try again.';

// Only text the browser, Node, the database or the desktop bridge writes. Anything else is left as it is,
// so a message that already says something useful is never hidden. A null copy means the caller's fallback.
const raw: readonly (readonly [RegExp, string | null])[] = [
  [/^(Failed to fetch|fetch failed|Load failed|NetworkError when attempting to fetch resource\.?|net::ERR_[A-Z_]+)$/, offline],
  [/^(connect|getaddrinfo|read|write) (ECONNREFUSED|ECONNRESET|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|EPIPE)\b/, offline],
  [/^(The operation was aborted due to timeout|signal timed out)\.?$/, slow],
  // Cancelled, not slow: only say what failed.
  [/^(This operation was aborted|The operation was aborted|The user aborted a request|signal is aborted without reason)\.?$/, null],
  [/^(ENOENT|EACCES|EPERM|ENOSPC|EEXIST|EISDIR|ENOTDIR|EMFILE|EBUSY|EROFS): /, files],
  [/^Cannot (read|set) propert(y|ies) .*of (undefined|null)|^[\w$.]+ is (not a function|not defined|not iterable|undefined|null)$/, null],
  [/^Unexpected (token|end of JSON input|non-whitespace character after JSON)|is not valid JSON$/, null],
  [/^(SQLITE_[A-Z_]+|(UNIQUE|FOREIGN KEY|NOT NULL|CHECK) constraint failed|database is locked$|no such (table|column): )/, null],
  [/^\[\s*\{\s*"(code|expected|origin|validation)":/, null],
  [/^(HTTP( error)? \d{3}|Request failed with status( code)? \d{3})\.?$/, null],
  [/^(reply was never sent|An object could not be cloned\.?)$/, null],
];

/**
 * The words to show for a caught error: its own message when that is already plain, otherwise what failed
 * and, where we know it, what to do next. The result is a translation key or the original message.
 * `fallback` says what the caller was doing. Replaced text goes to the log, with secrets removed.
 */
export function operationError({ error, fallback }: { error: unknown; fallback: string }) {
  if (!(error instanceof Error)) return fallback;
  // An input refusal names the internal operation; show only the readable reason. Other codes stay: some screens show them on purpose.
  const message = error.message.replace(/^Error invoking remote method '[^']+': (?:\w*Error: )?/u, '')
    .replace(/^(?:\[DIFM_INPUT\] )?Cannot run operation [\w.-]+\. /u, '');
  const match = raw.find(([pattern]) => pattern.test(message));
  if (!match) return message || fallback;
  console.warn(fallback, redactSecrets({ input: error.message }));
  return match[1] ?? fallback;
}
