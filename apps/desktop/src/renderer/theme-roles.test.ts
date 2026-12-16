import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { it } from 'node:test';

const root = path.resolve(import.meta.dirname, '../../../..');

const pages: Record<string, string[]> = {
  Slides: ['features/documents/src/react/slides/slides.css', 'features/documents/src/react/slides/slide-dialogs.css'],
  Sheets: ['features/documents/src/react/sheets/sheets.css', 'features/views-design/src/react/views/embedded-editors.css'],
  'Docs toolbar': ['packages/editor/src/editor.css'],
  Library: [
    'features/library-media/src/react/library.css',
    'features/library-media/src/react/files/files.css',
    'features/library-media/src/react/files/viewer.css',
    'features/library-media/src/react/files/viewer-sheet.css',
    'features/library-media/src/react/files/folder-picker.css',
    'features/library-media/src/react/files/card-actions.css',
    'features/library-media/src/react/ocr/scan.css',
  ],
  Plugins: [
    'features/extensions/src/react/packages.css',
    'features/extensions/src/react/package-inspector.css',
    'features/extensions/src/react/skills/skills.css',
    'features/extensions/src/react/integrations.css',
    'features/extensions/src/react/action-modes/action-modes.css',
    'features/extensions/src/react/agent-plugins/computer-use.css',
  ],
  Secrets: [
    'features/secrets-vault/src/react/secrets.css',
    'features/secrets-vault/src/react/api-keys/api-keys.css',
    'features/secrets-vault/src/react/passwords/passwords.css',
  ],
  Trash: ['features/admin/src/react/trash.css'],
  'Notifications popover': ['features/messaging-notify/src/react/notifications/notifications.css'],
};

type Declaration = { file: string; selector: string; property: string; value: string };

function withoutComments(css: string) {
  return css.replace(/\/\*[\s\S]*?\*\//gu, '');
}

function ruleEnd(css: string, open: number) {
  let depth = 0;
  for (let at = open; at < css.length; at++) {
    if (css[at] === '{') depth++;
    if (css[at] === '}' && --depth === 0) return at;
  }
  return css.length;
}

function walk(css: string, visit: (selector: string, body: string) => void) {
  let at = 0;
  while (at < css.length) {
    const open = css.indexOf('{', at);
    if (open < 0) return;
    const end = ruleEnd(css, open);
    const selector = css.slice(at, open).trim();
    const body = css.slice(open + 1, end);
    if (selector.startsWith('@')) walk(body, visit);
    else visit(selector, body);
    at = end + 1;
  }
}

function declarations(): Declaration[] {
  const found: Declaration[] = [];
  for (const file of Object.values(pages).flat()) {
    walk(withoutComments(readFileSync(path.join(root, file), 'utf8')), (selector, body) => {
      for (const entry of body.split(';')) {
        const colon = entry.indexOf(':');
        if (colon < 0) continue;
        found.push({ file, selector, property: entry.slice(0, colon).trim(), value: entry.slice(colon + 1).trim() });
      }
    });
  }
  return found;
}

const all = declarations();

const colorProperty = /^(?:color|background(?:-color)?|border(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?(?:-color)?|outline(?:-color)?|box-shadow|text-shadow|fill|stroke|accent-color|caret-color|text-decoration-color)$/u;
const colorLiteral = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?)\(/iu;
const colorWord = /\b(?:white|black|gray|grey|silver|red|green|blue|yellow|orange|purple|pink|brown|navy|teal|olive|maroon|lime|aqua|fuchsia)\b/iu;
const globalValue = /^(?:inherit|initial|unset|revert|revert-layer)$/iu;

function described({ file, selector, property, value }: Declaration) {
  return `${file}: ${selector} { ${property}: ${value} }`;
}

const variable = /var\(\s*--[\w-]+\s*(?:,\s*([^()]*(?:\([^()]*\)[^()]*)*))?\)/u;

function tokenValue(value: string) {
  let text = value;
  while (variable.test(text)) text = text.replace(variable, (_match, fallback: string | undefined) => fallback ?? '');
  return text.replace(/url\([^()]*\)/gu, '');
}

const fontToken = /var\(\s*--[\w-]+\s*\)$/u;
const rawFontSize = /(?<![\w.-])\d*\.?\d+(?:px|rem)\b/iu;

function literalFont(property: string, value: string) {
  if (globalValue.test(value)) return false;
  const token = fontToken.exec(value);
  if (/^font-?family$/iu.test(property)) return token?.index !== 0;
  return property.toLowerCase() === 'font' && (!token || value.slice(0, token.index).trimEnd().endsWith(','));
}

it('keeps every colour and font in the restyled pages on theme tokens', () => {
  for (const declaration of all) {
    const { property, value } = declaration;
    if (colorProperty.test(property)) {
      const bare = tokenValue(value);
      assert.doesNotMatch(bare, colorLiteral, described(declaration));
      assert.doesNotMatch(bare, colorWord, described(declaration));
    }
    if (/^font(-family)?$/u.test(property)) {
      assert.ok(!literalFont(property, value), described(declaration));
    }
    if (/^font(?:-size)?$/u.test(property)) {
      assert.doesNotMatch(value, rawFontSize, described(declaration));
    }
  }
});

function selectorParts(selector: string) {
  return selector.split(',').map((part) => part.trim());
}

function declared(selector: string, property: string) {
  const wanted = selectorParts(selector);
  const matches = all.filter((entry) => entry.property === property && selectorParts(entry.selector).some((part) =>
    wanted.some((want) => part.startsWith(want) && !part.slice(want.length).startsWith('::'))));
  assert.ok(matches.length, `${selector} ${property}`);
  return matches.at(-1)!.value;
}

it('paints the restyled surfaces with the shared surface, hover and selected roles', () => {
  const surfaces: [string, string, string][] = [
    ['.difm-editor-toolbar', 'background', 'var(--surface)'],
    ['.difm-slides-editor', 'background', 'var(--surface)'],
    ['.difm-file-viewer-content', 'background', 'var(--surface)'],
    ['.difm-key-form', 'background', 'var(--surface)'],
    ['.difm-overlay-conflict', 'background', 'var(--surface)'],
    ['.difm-notification-item[data-unread="true"]', 'background', 'var(--selected-bg)'],
  ];
  for (const [selector, property, expected] of surfaces) {
    assert.equal(declared(selector, property), expected, `${selector} ${property}`);
  }
  assert.match(declared('.difm-editor-toolbar', 'border'), /var\(--border\)/u);
  assert.match(declared('.difm-editor-group + .difm-editor-group', 'border-inline-start'), /var\(--border\)/u);
});

it('gives the Trash and Library tables the shared list row', () => {
  for (const table of ['.difm-trash-table', '.difm-library-table']) {
    assert.match(declared(`${table} th, ${table} td`, 'border-block-end'), /var\(--border\)/u, table);
    assert.match(declared(`${table} tbody tr:hover`, 'background'), /var\(--hover-bg\)/u, table);
    assert.match(declared(`${table} thead th`, 'background'), /var\(--surface-2\)/u, table);
  }
});

it('keeps toolbar and icon buttons on the shared button roles', () => {
  assert.match(declared('.difm-simple-tool:hover', 'background'), /var\(--hover-bg\)/u);
  assert.match(declared('.difm-simple-tool[aria-pressed=\'true\']', 'background'), /var\(--selected-bg\)/u);
  for (const { file, selector, property, value } of all) {
    if (!selector.includes('difm-icon-button') || !/^(?:width|height)$/u.test(property)) continue;
    assert.match(value, /var\(/u, `${file}: ${selector} { ${property}: ${value} }`);
  }
});
