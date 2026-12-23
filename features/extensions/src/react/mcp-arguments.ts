const invalid = 'Enter one argument per line, or a JSON array of strings.';

/** Only the kind of error: the parser's message can quote the text, and arguments may hold a key. */
function parserErrorName(error: unknown) {
  return error instanceof Error ? error.name : 'unknown';
}

function parseJsonArray(text: string): string[] {
  let value: unknown;
  // Replaced with the form's own message: the parser's text names a character position, not the fix.
  try { value = JSON.parse(text); } catch (error) { throw new Error(invalid, { cause: parserErrorName(error) }); }
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) throw new Error(invalid);
  return value;
}

/** One argument per line, so a path with spaces needs no quoting. A pasted JSON array still works,
 *  and anything that starts like one is rejected rather than saved as a literal argument. */
export function parseMcpArguments(text: string): string[] {
  const trimmed = text.trim();
  if (trimmed.startsWith('[')) return parseJsonArray(trimmed);
  return trimmed.split('\n').map((line) => line.trim()).filter(Boolean);
}
