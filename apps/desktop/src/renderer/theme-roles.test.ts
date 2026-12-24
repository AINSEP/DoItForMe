import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { it } from 'node:test';
import { JSDOM } from 'jsdom';
import { list, parse, type Declaration as CssDeclaration } from 'postcss';

const root = path.resolve(import.meta.dirname, '../../../..');

const pages: Record<string, string[]> = {
  Slides: ['features/documents/src/react/slides/slides.css', 'features/documents/src/react/slides/slide-dialogs.css'],
  Sheets: ['features/documents/src/react/sheets/sheets.css', 'features/views-design/src/react/views/embedded-editors.css'],
  'Docs toolbar': ['apps/desktop/src/renderer/styles/jini-editors.css'],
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

type Declaration = { file: string; selector: string; property: string; value: string; conditional: boolean };

/** Whether a rule applies only at some widths or in some media, so it is an override and not the base role. */
function isConditional(declaration: CssDeclaration) {
  for (let node = declaration.parent as { type: string; name?: string; parent?: unknown } | undefined; node; node = node.parent as typeof node) {
    if (node.type === 'atrule' && /^(?:container|media)$/u.test(node.name ?? '')) return true;
  }
  return false;
}

function declarations(css: string, file: string): Declaration[] {
  const found: Declaration[] = [];
  parse(css, { from: file }).walkDecls((declaration) => {
    const { parent, prop, value } = declaration;
    const selector = parent?.type === 'rule' ? parent.selector : '';
    found.push({ file, selector, property: prop.toLowerCase(), value, conditional: isConditional(declaration) });
  });
  return found;
}

const all = Object.values(pages).flat().flatMap((file) =>
  declarations(readFileSync(path.join(root, file), 'utf8'), file));

const paintProperty = /^(?:--|(?:-webkit-)?(?:background|border|outline|fill|stroke|mask|filter|box-shadow|text-shadow|text-decoration|column-rule)|.*color$)/u;
const colorLiteral = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|device-cmyk)\(/iu;
const globalValue = /^(?:inherit|initial|unset|revert|revert-layer)$/iu;
const colorProbe = new JSDOM('<div></div>').window.document.createElement('div').style;

function described({ file, selector, property, value }: Declaration) {
  return `${file}: ${selector} { ${property}: ${value} }`;
}

function literalColor({ property, value }: Declaration) {
  const bare = value.replace(/url\([^)]*\)/giu, '').replace(/--[\w-]+/gu, '');
  if (colorLiteral.test(bare)) return true;
  if (!paintProperty.test(property)) return false;
  return (bare.match(/[a-z-]+/giu) ?? []).some((word) => {
    if (/^(?:transparent|currentcolor)$/iu.test(word) || globalValue.test(word)) return false;
    colorProbe.color = '';
    colorProbe.color = word;
    return colorProbe.color !== '';
  });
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
    assert.equal(literalColor(declaration), false, described(declaration));
    if (/^font(-family)?$/u.test(property)) {
      assert.ok(!literalFont(property, value), described(declaration));
    }
    if (/^font(?:-size)?$/u.test(property)) {
      assert.doesNotMatch(value, rawFontSize, described(declaration));
    }
  }
});

it('rejects literal colours in nested rules, custom properties and token fallbacks', () => {
  const css = `@media (width < 800px) {
    .sample { --local-ink: #abc; text-shadow: 0 0 2px oklch(50% 0.1 240);
      background: var(--surface, var(--other, rebeccapurple)); outline: 1px solid var(--border); }
  }`;
  assert.deepEqual(declarations(css, 'fixture.css').filter(literalColor).map(({ property }) => property),
    ['--local-ink', 'text-shadow', 'background']);
});

function declared(selector: string, property: string) {
  const wanted = list.comma(selector);
  const matches = all.filter((entry) => !entry.conditional && entry.property === property
    && list.comma(entry.selector).some((part) => wanted.includes(part)));
  assert.ok(matches.length, `${selector} ${property}`);
  return matches.at(-1)!.value;
}

it('paints the restyled surfaces with the shared surface, hover and selected roles', () => {
  const surfaces: [string, string, string][] = [
    [':root .document-editor-toolbar', 'background', 'var(--surface)'],
    ['.difm-slides-editor', 'background', 'var(--surface)'],
    ['.difm-file-viewer-content', 'background', 'var(--surface)'],
    ['.difm-key-form', 'background', 'var(--surface)'],
    ['.difm-overlay-conflict', 'background', 'var(--surface)'],
    ['.difm-notification-item[data-unread="true"]', 'background', 'var(--selected-bg)'],
  ];
  for (const [selector, property, expected] of surfaces) {
    assert.equal(declared(selector, property), expected, `${selector} ${property}`);
  }
  assert.match(declared(':root .document-editor-toolbar', 'border'), /var\(--border\)/u);
  assert.match(declared(':root .document-editor-group + .document-editor-group', 'border-inline-start'), /var\(--border\)/u);
});

it('gives the Trash and Library tables the shared list row', () => {
  for (const table of ['.difm-trash-table', '.difm-library-table']) {
    assert.match(declared(`${table} th, ${table} td`, 'border-block-end'), /var\(--border\)/u, table);
    assert.match(declared(`${table} thead th`, 'background'), /var\(--surface-2\)/u, table);
  }
  assert.equal(declared('.difm-trash-table tbody tr:hover > *', 'background'), 'var(--hover-bg)');
  assert.equal(declared('.difm-library-table tbody tr:hover td', 'background'), 'var(--hover-bg)');
});

it('keeps toolbar and icon buttons on the shared button roles', () => {
  assert.match(declared(':root .jini-office-docs-simple-tool:hover:not(:disabled)', 'background'), /var\(--hover-bg\)/u);
  assert.match(declared(':root .jini-office-docs-simple-tool[aria-pressed=\'true\']', 'background'), /var\(--selected-bg\)/u);
  for (const { file, selector, property, value } of all) {
    if (!selector.includes('difm-icon-button') || !/^(?:width|height)$/u.test(property)) continue;
    assert.match(value, /var\(/u, `${file}: ${selector} { ${property}: ${value} }`);
  }
});
