import type { Translate } from './index.ts';

const messages = [
  [/^Files can be up to (\d+) MB\.$/u, 'Files can be up to {size} MB.', ['size']],
  [/^Open a workbook with 1 to (\d+) worksheets\.$/u, 'Open a workbook with 1 to {count} worksheets.', ['count']],
  [/^Invalid value for form field "(.+)"\.$/u, 'Invalid value for form field "{field}".', ['field']],
  [/^Text for form field "(.+)" must fit within (\d+) characters\.$/u, 'Text for form field "{field}" must fit within {count} characters.', ['field', 'count']],
  [/^Form field "(.+)" is read-only\.$/u, 'Form field "{field}" is read-only.', ['field']],
  [/^Unknown form field "(.+)"\.$/u, 'Unknown form field "{field}".', ['field']],
  [/^Unknown field: ([^.]+)\. Valid fields for ([^:]+): (.+)\.$/u, 'Unknown field: {field}. Valid fields for {type}: {fields}.', ['field', 'type', 'fields']],
  [/^Unknown field: (.+)\.$/u, 'Unknown field: {field}.', ['field']],
  [/^(.+) is required\.$/u, '{field} is required.', ['field']],
] as const;

export function diagnostic(message: string, t: Translate, number: (value: number) => string = String) {
  for (const [pattern, key, fields] of messages) {
    const match = pattern.exec(message);
    if (match) {
      const values = Object.fromEntries(fields.map((field, index) => {
        const value = match[index + 1] ?? '';
        return [field, field === 'size' || field === 'count' ? number(Number(value)) : value];
      }));
      return t(key, values);
    }
  }
  return t(message);
}
