import { createRequire } from 'node:module';

// Vite uses PostCSS for the same renderer stylesheets.
const { parse } = createRequire(import.meta.resolve('vite'))('postcss');

const tag = (node) => node?.name?.name ?? node?.name?.property?.name;
const attr = (node, name) => node.attributes.find((entry) => entry.name?.name === name);
const expression = (value) => value?.type === 'JSXExpressionContainer' ? value.expression : value;
const containsWords = /\p{L}/u;

function strings(node) {
  if (typeof node?.value === 'string') return [node.value];
  if (node?.type === 'TemplateLiteral') return node.quasis.map(({ value }) => value.cooked ?? '');
  if (node?.type === 'ConditionalExpression') return [...strings(node.consequent), ...strings(node.alternate)];
  if (node?.type === 'LogicalExpression' || node?.type === 'BinaryExpression') return [...strings(node.left), ...strings(node.right)];
  return [];
}

function hasLabel(value) {
  if (!value || value.type === 'JSXEmptyExpression') return false;
  if (value.type === 'Literal') return false; // Static UI labels must go through the translator.
  if (value.type === 'TemplateLiteral') {
    return value.quasis.every(({ value: part }) => !containsWords.test(part.cooked ?? '')) && value.expressions.some(hasLabel);
  }
  if (value.type === 'BinaryExpression' && value.operator === '+') {
    const parts = [value.left, value.right];
    return parts.some(hasLabel) && parts.every((part) => part.type === 'Literal' ? !containsWords.test(String(part.value)) : hasLabel(part));
  }
  if (value.type === 'TSAsExpression' || value.type === 'TSNonNullExpression') return hasLabel(value.expression);
  if (value.type === 'ConditionalExpression') return hasLabel(value.consequent) && hasLabel(value.alternate);
  return !['undefined', 'null'].includes(value.name);
}

function buttonContent(node) {
  if (node.type === 'JSXText') return node.value.trim() ? 'text' : undefined;
  if (node.type === 'JSXExpressionContainer') return buttonContent(node.expression);
  if (node.type === 'ConditionalExpression') return contentKind([node.consequent, node.alternate]);
  if (node.type === 'LogicalExpression' && node.operator === '&&') return buttonContent(node.right);
  if (node.type === 'JSXEmptyExpression' || node.type === 'Literal' && !node.value) return undefined;
  if (node.type !== 'JSXElement' && node.type !== 'JSXFragment') return 'text';
  const name = tag(node.openingElement);
  if (/^(?:Glyph|svg|RemixIcon)$/u.test(name ?? '')) return 'icon';
  return contentKind(node.children ?? []);
}

function contentKind(children) {
  const kinds = children.map(buttonContent);
  return kinds.includes('text') ? 'text' : kinds.includes('icon') ? 'icon' : undefined;
}

function namedButton(node, context) {
  const opening = node.openingElement;
  const names = tag(opening) === 'IconButton' ? ['label'] : ['aria-label', 'aria-labelledby', 'title', 'data-tooltip'];
  if (!names.some((name) => {
    const value = expression(attr(opening, name)?.value);
    return name === 'aria-labelledby' ? value && value.value !== '' : hasLabel(value);
  })) context.report({ node: opening, messageId: 'name' });
}

const iconButtonName = {
  meta: { schema: [], messages: { name: 'Give the icon-only button a translated label, title, or accessible name.' } },
  create(context) {
    return {
      JSXElement(node) {
        const name = tag(node.openingElement);
        if (name === 'IconButton' || name === 'button' && contentKind(node.children) === 'icon') namedButton(node, context);
      },
    };
  },
};

const closeProps = ['onClose', 'close', 'onCancel'];
const closeIcon = /^(?:close(?:-circle)?-(?:line|fill)|x)$/iu;
function closes(node) {
  const opening = node.openingElement;
  if (tag(opening) === 'DialogX') return Boolean(attr(opening, 'onClose'));
  if (!attr(opening, 'onClick')) return false;
  if (tag(opening) === 'IconButton') return strings(expression(attr(opening, 'icon')?.value)).some((icon) => closeIcon.test(icon));
  return tag(opening) === 'button' && ['aria-label', 'title'].some((name) => {
    const label = expression(attr(opening, name)?.value);
    return label?.type === 'CallExpression' && strings(label.arguments[0]).some((value) => /^Close\b/u.test(value));
  });
}

function hasCloseControl(node) {
  if (!node) return false;
  if (node.type === 'JSXElement' && closes(node)) return true;
  if (node.children?.some(hasCloseControl)) return true;
  if (node.type === 'JSXExpressionContainer') return hasCloseControl(node.expression);
  if (node.type === 'ConditionalExpression') return hasCloseControl(node.consequent) && hasCloseControl(node.alternate);
  return false;
}

function requiresClose(opening) {
  const name = tag(opening) ?? '';
  return /^[A-Z]/u.test(name) && /(?:Dialog|Drawer|Sheet|Modal|Confirmation)$/u.test(name);
}

function isDialog(opening) {
  const role = expression(attr(opening, 'role')?.value);
  return tag(opening) === 'dialog' || strings(role).some((value) => /^(?:alert)?dialog$/u.test(value));
}

const dialogClose = {
  meta: { schema: [], messages: {
    handler: 'Give this dialog, sheet, or drawer a close handler.',
    control: 'Render a visible close control wired to the dialog dismissal.',
  } },
  create(context) {
    return {
      JSXOpeningElement(node) {
        const names = tag(node) === 'WorkspaceDialog' ? ['onClose'] : closeProps;
        if (requiresClose(node) && !names.some((name) => {
          const value = expression(attr(node, name)?.value);
          return value && value.type !== 'Literal' && value.name !== 'undefined';
        })) context.report({ node, messageId: 'handler' });
      },
      JSXElement(node) {
        if (isDialog(node.openingElement) && !node.children.some(hasCloseControl)) {
          context.report({ node: node.openingElement, messageId: 'control' });
        }
      },
    };
  },
};

const mime = /\b(?:application|audio|font|image|model|text|video)\/[\w.+-]+\b/iu;

function displaysMime(node) {
  if (!node) return false;
  if (strings(node).some((value) => mime.test(value))) return true;
  if (node.type === 'MemberExpression' || node.type === 'Identifier') {
    return /^(?:mime|mimeType)$/iu.test(node.property?.name ?? node.name ?? '');
  }
  if (node.type === 'ConditionalExpression') return displaysMime(node.consequent) || displaysMime(node.alternate);
  if (node.type === 'LogicalExpression' || node.type === 'BinaryExpression') return displaysMime(node.left) || displaysMime(node.right);
  if (node.type === 'TemplateLiteral') return node.expressions.some(displaysMime);
  if (node.type === 'CallExpression' && /^(?:t|translate)$/u.test(node.callee.name ?? '')) return node.arguments.some(displaysMime);
  return false;
}

const visibleMime = {
  meta: { schema: [], messages: { mime: 'Show a translated file type label instead of a MIME identifier.' } },
  create(context) {
    const check = (node, value) => { if (displaysMime(value)) context.report({ node, messageId: 'mime' }); };
    return {
      JSXText: (node) => check(node, node),
      JSXExpressionContainer(node) {
        if (node.parent.type !== 'JSXAttribute') check(node, node.expression);
      },
      JSXAttribute(node) {
        if (/^(?:title|aria-label|alt|label|placeholder|description|message|tooltip|heading)$/u.test(node.name.name)) {
          check(node, expression(node.value));
        }
      },
    };
  },
};

const hex = /(?<![\w#-])#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{4}|[\da-f]{3})(?![\w-])/iu;
const cssLiteral = /url\((?:[^()"']|"[^"]*"|'[^']*')*\)|"(?:\\.|[^"])*"|'(?:\\.|[^'])*'/giu;
const fontToken = /var\(\s*--[\w-]+\s*\)$/u;
const globalValue = /^(?:inherit|initial|unset|revert|revert-layer)$/iu;
function literalFont(property, value) {
  if (globalValue.test(value)) return false;
  const variable = fontToken.exec(value);
  if (/^font-?family$/iu.test(property)) return variable?.index !== 0;
  return property.toLowerCase() === 'font' && (!variable || value.slice(0, variable.index).trimEnd().endsWith(','));
}

function styleProperty(node) {
  const parent = node.parent;
  if (parent.type === 'Property' && parent.value === node) return parent.key.name ?? parent.key.value;
  if (parent.type === 'AssignmentExpression' && parent.right === node) return parent.left.property?.name;
  if (parent.type === 'JSXAttribute') return parent.name.name;
  if (parent.type === 'JSXExpressionContainer' && parent.parent.type === 'JSXAttribute') return parent.parent.name.name;
  return '';
}

const themeValues = {
  meta: { schema: [], messages: { color: 'Use a theme token for hex colors.', font: 'Use a theme token for font families.' } },
  create(context) {
    const check = (node, property, value) => {
      if (hex.test(value)) context.report({ node, messageId: 'color' });
      if (literalFont(property, value.trim())) context.report({ node, messageId: 'font' });
    };
    const css = context.filename.endsWith('_styles.js');
    if (css) return {
      CallExpression(node) {
        const [property, value] = node.arguments;
        check(node, property.value, value.value.replace(cssLiteral, (literal) =>
          property.value.startsWith('font') && !literal.startsWith('url(') ? literal : ''));
      },
    };
    if (!context.filename.endsWith('.tsx')) return {};
    return {
      Literal(node) {
        if (typeof node.value === 'string' && !node.value.startsWith('data:image/svg+xml')) check(node, String(styleProperty(node) ?? ''), node.value);
      },
      TemplateLiteral(node) {
        const value = node.quasis.map((part) => part.value.cooked).join('…');
        if (!value.startsWith('data:image/svg+xml')) check(node, String(styleProperty(node) ?? ''), value);
      },
    };
  },
};

const cssLocations = new Map();
const cssProcessor = {
  supportsAutofix: false,
  preprocess(source, filename) {
    const lines = Array.from(source.split('\n'), () => '');
    const locations = new Map();
    cssLocations.set(filename, locations);
    let root;
    try { root = parse(source, { from: filename }); }
    catch (error) {
      lines[(error.line ?? 1) - 1] = 'const =';
      return [{ text: lines.join('\n'), filename: 'styles.js' }];
    }
    root.walk((node) => {
      const { line, column } = node.source.start;
      const at = line - 1;
      if (node.type === 'comment' && /^\s*eslint-disable(?:-next-line|-line)?\b/u.test(node.text)) {
        lines[at] += ` /* ${node.text} */ `;
      }
      if (node.type !== 'decl') return;
      locations.set(`${line}:${lines[at].length + 1}`, column);
      lines[at] += `style(${JSON.stringify(node.prop)}, ${JSON.stringify(node.value)}); `;
    });
    return [{ text: lines.join('\n'), filename: 'styles.js' }];
  },
  postprocess([messages], filename) {
    const locations = cssLocations.get(filename);
    cssLocations.delete(filename);
    return messages.map((message) => {
      const column = locations?.get(`${message.line}:${message.column}`);
      if (!column) return message;
      const { endLine: _line, endColumn: _column, ...rest } = message;
      return { ...rest, column };
    });
  },
};

export const rendererUiRules = { 'icon-button-name': iconButtonName, 'dialog-close': dialogClose, 'visible-mime': visibleMime, 'theme-values': themeValues };
export const rendererCssProcessor = cssProcessor;
