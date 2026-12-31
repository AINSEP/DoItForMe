// Evaluation reports are committed to a public repository, so text is redacted on its way out.
// Checks keep reading the raw values: a leaked-secret check must see exactly what the model wrote.
import os from 'node:os';
import { redactDiagnosticDetail, redactSecrets, redactValue } from '@jini-ai/core/redaction';
import { appPageNames } from '@difm/contracts';
import { stripControlSequences } from '@jini-ai/core/text';

// Read once: the cloud fixture later points HOME into its throwaway run folder.
const HOME = os.homedir();
const shortenHome = (text) => HOME.length > 1 ? text.replaceAll(HOME, '~') : text;

/** Masks secrets and personal data and shortens this machine's home folder; keeps the layout. */
export function redactText(value) {
  return redactSecrets({ input: shortenHome(String(value)) }, { redactPii: true });
}

/** Same as redactText for every string and key of a JSON value. */
export function redactData(value) {
  return JSON.parse(shortenHome(JSON.stringify(redactValue({ value }, { redactPii: true }))));
}

// Jini's path rule would also blank app routes (/tasks) and the ' / ' between joined notes. Neither
// is a path on this machine, so their slash is set aside while the rule runs.
const routeSlash = new RegExp(`(?<![\\w/.~-])/(?=(?:${appPageNames.join('|')}|view-[a-z0-9-]+)(?![\\w-]|\\.\\w))`, 'gu');
function maskPaths(line) {
  const held = line.replace(routeSlash, '\u0000').replaceAll(' / ', ' \u0000 ');
  // Jini's diagnostic redactor returns a first line only, so it gets one line at a time.
  return redactDiagnosticDetail({ input: held }, { maxLength: Infinity }).replaceAll('\u0000', '/');
}

/** One capped line of free text with every absolute path masked too. Redacts before it cuts. */
export function safeDiagnostic(value, maxLength = 300) {
  const masked = redactText(stripControlSequences({ text: String(value ?? '') }));
  const line = masked.split(/\r?\n/u).map(maskPaths).join(' ').replace(/\s+/gu, ' ').trim();
  return line.length > maxLength ? line.slice(0, maxLength - 1) + '…' : line;
}

/** The message of anything thrown or rejected, raw. Redact it where it is written out. */
export function errorMessage(error) {
  if (typeof error?.message === 'string' && error.message) return error.message;
  if (typeof error === 'string' && error) return error;
  return `Non-Error value thrown (${error === null ? 'null' : typeof error}).`;
}
