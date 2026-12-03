import { redactData, redactSecrets } from '../contracts/redaction.ts';

/**
 * What a chat tool row may show. The persisted event log never keeps a tool's full raw output:
 * a failed call keeps a short redacted error, a successful call a one-line summary, and the input
 * keeps its redacted arguments with long values cut.
 */
const maxError = 300;
const maxLine = 160;
const maxString = 300;
const maxItems = 20;
const maxDepth = 4;
const listed = 5;

function capString(value: string) {
  return value.length > maxString ? `${value.slice(0, maxString)}… (${value.length} chars)` : value;
}

function capValue(value: unknown, depth: number): unknown {
  if (typeof value === 'string') return capString(value);
  if (!value || typeof value !== 'object') return value;
  if (depth >= maxDepth) return Array.isArray(value) ? `[${value.length} items]` : '{…}';
  if (Array.isArray(value)) {
    const items = value.slice(0, maxItems).map((item) => capValue(item, depth + 1));
    return value.length > maxItems ? [...items, `… ${value.length - maxItems} more`] : items;
  }
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, capValue(item, depth + 1)]));
}

/** The redacted tool arguments with long strings and lists cut, so a row shows what the model sent. */
export function displayInput(input: unknown): unknown {
  if (input === undefined) return null;
  return capValue(redactData(input), 0);
}

function oneLine(text: string) {
  return text.replace(/\s+/gu, ' ').trim();
}

function parseJson(text: string): unknown {
  const trimmed = text.trim();
  if (!/^[[{]/u.test(trimmed)) return undefined;
  try { return JSON.parse(trimmed) as unknown; } catch { return undefined; }
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

const valueKeys = new Set(['output', 'result', 'data', 'structuredContent', 'structured_content']);
const envelopeKeys = new Set([...valueKeys, 'ok', 'status', 'content', 'isError', 'executionId', 'truncated']);

/** MCP and command envelopes wrap the real value; peel the common ones. */
function unwrap(value: unknown): unknown {
  let current = value;
  for (let step = 0; step < 4; step += 1) {
    const object = record(current);
    const keys = object ? Object.keys(object) : [];
    const inner = keys.find((key) => valueKeys.has(key));
    if (!object || !inner || keys.some((key) => !envelopeKeys.has(key))) return current;
    current = object[inner];
  }
  return current;
}

function labelOf(item: unknown) {
  const object = record(item);
  if (!object) return typeof item === 'string' || typeof item === 'number' ? String(item) : undefined;
  const label = ['id', 'name', 'title', 'key', 'command'].map((key) => object[key]).find((value) => typeof value === 'string' || typeof value === 'number');
  return label === undefined ? undefined : String(label);
}

function nounFor(tool: string) {
  if (/search_commands$/u.test(tool)) return ['command', 'commands'];
  if (/search_tools$/u.test(tool)) return ['tool', 'tools'];
  return ['result', 'results'];
}

function listSummary(items: unknown[], tool: string) {
  const [one, many] = nounFor(tool);
  if (!items.length) return `Found no ${many}.`;
  const labels = items.map(labelOf).filter((label): label is string => Boolean(label)).slice(0, listed);
  const more = items.length > labels.length && labels.length ? ', …' : '';
  return `Found ${items.length} ${items.length === 1 ? one : many}${labels.length ? `: ${labels.join(', ')}${more}` : '.'}`;
}

function arrayIn(object: Record<string, unknown>) {
  const key = Object.keys(object).find((name) => Array.isArray(object[name]) && ['items', 'results', 'rows', 'matches', 'commands', 'tools', 'entries'].includes(name));
  return key ? object[key] as unknown[] : undefined;
}

function objectSummary(object: Record<string, unknown>, tool: string) {
  const items = arrayIn(object);
  if (items) return listSummary(items, tool);
  const label = labelOf(object);
  if (label) return `Returned ${label}.`;
  const keys = Object.keys(object);
  return keys.length ? `Returned ${keys.slice(0, 6).join(', ')}${keys.length > 6 ? ', …' : ''}.` : 'Returned an empty object.';
}

/** Jini's read_tool_result answers a JSON header line, then the page of text. */
function pageSummary(line: string) {
  const header = record(parseJson(line));
  if (typeof header?.totalChars !== 'number' || typeof header.offset !== 'number') return;
  const end = typeof header.nextOffset === 'number' ? header.nextOffset : header.totalChars;
  return `Read characters ${header.offset}–${end} of ${header.totalChars}.`;
}

function textSummary(text: string) {
  const lines = text.split(/\r?\n/u).filter((line) => line.trim());
  if (!lines.length) return 'Finished with no output.';
  const page = pageSummary(lines[0]!);
  if (page) return page;
  const first = oneLine(lines[0]!);
  const line = first.length > maxLine ? `${first.slice(0, maxLine)}…` : first;
  return lines.length > 1 ? `${line} (+${lines.length - 1} more lines)` : line;
}

function valueSummary(value: unknown, tool: string) {
  if (value === null) return 'Returned nothing.';
  if (Array.isArray(value)) return listSummary(value, tool);
  const object = record(value);
  if (object) return objectSummary(object, tool);
  return textSummary(String(value));
}

/** A short line for the tool row; never the full raw output. JSON is redacted by field too, so a
 *  credential-named field never reaches the row even when its value matches no secret pattern. */
export function resultSummary({ tool, content, isError }: { tool: string; content: string; isError?: boolean }) {
  const text = redactSecrets({ input: content });
  const parsed = parseJson(text);
  const safe = parsed === undefined ? undefined : redactData(parsed);
  if (isError) {
    const message = oneLine(safe === undefined ? text : JSON.stringify(safe)) || 'The tool failed without an error message.';
    return `Error: ${message.length > maxError ? `${message.slice(0, maxError)}…` : message}`;
  }
  const summary = safe === undefined ? textSummary(text) : valueSummary(unwrap(safe), tool);
  return redactSecrets({ input: summary });
}
