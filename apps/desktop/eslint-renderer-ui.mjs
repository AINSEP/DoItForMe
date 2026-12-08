import { parse } from 'postcss';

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
  if (value.type === 'LogicalExpression') {
    return value.operator === '&&' ? false : hasLabel(value.left) || hasLabel(value.right);
  }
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
  if (/^(?:Glyph|svg|RemixIcon|[A-Z]\w*Icon)$/u.test(name ?? '')) return 'icon';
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
    return name === 'aria-labelledby' && value?.type === 'Literal'
      ? typeof value.value === 'string' && Boolean(value.value.trim()) : hasLabel(value);
  })) context.report({ node: opening, messageId: 'name' });
}

const iconButtonName = {
  meta: { schema: [], messages: { name: 'Give the icon-only button a translated label, title, or accessible name.' } },
  create(context) {
    return {
      JSXElement(node) {
        const name = tag(node.openingElement);
        const opening = node.openingElement;
        const button = name === 'button' || expression(attr(opening, 'role')?.value)?.value === 'button';
        if (name === 'IconButton' || button && contentKind(node.children) === 'icon') namedButton(node, context);
      },
    };
  },
};

const closeProps = ['onClose', 'close', 'onCancel'];
const closeIcon = /^(?:close(?:-circle)?-(?:line|fill)|[x×✕✖])$/iu;

function hasHandler(opening, name) {
  const value = expression(attr(opening, name)?.value);
  return Boolean(value && !['Literal', 'JSXEmptyExpression'].includes(value.type) && value.name !== 'undefined');
}

function staticallyTrue(opening, name) {
  const value = attr(opening, name);
  return Boolean(value && (!value.value || ['true', true].includes(expression(value.value)?.value)));
}

function hiddenControl(opening) {
  if (staticallyTrue(opening, 'hidden') || staticallyTrue(opening, 'aria-hidden')) return true;
  const style = expression(attr(opening, 'style')?.value);
  return style?.type === 'ObjectExpression' && style.properties.some(({ key, value }) =>
    (key?.name ?? key?.value) === 'display' && value?.value === 'none' ||
    (key?.name ?? key?.value) === 'visibility' && value?.value === 'hidden');
}

function xGlyph(node) {
  if (node.type === 'JSXText') return closeIcon.test(node.value.trim());
  if (node.type === 'JSXExpressionContainer') return strings(node.expression).some((text) => closeIcon.test(text.trim()));
  if (node.type !== 'JSXElement') return node.children?.some(xGlyph);
  const opening = node.openingElement;
  if (staticallyTrue(opening, 'hidden')) return false;
  return /^(?:Close|X)Icon$/u.test(tag(opening) ?? '') ||
    strings(expression(attr(opening, 'name')?.value)).some((icon) => closeIcon.test(icon)) ||
    node.children.some(xGlyph);
}

function submitsDialog(opening) {
  const type = attr(opening, 'type');
  if (type && expression(type.value)?.value !== 'submit') return false;
  const method = attr(opening, 'formMethod');
  if (method) return expression(method.value)?.value === 'dialog';
  for (let parent = opening.parent.parent; parent; parent = parent.parent) {
    if (parent.type !== 'JSXElement') continue;
    if (isDialog(parent.openingElement)) return false;
    if (tag(parent.openingElement) === 'form') return expression(attr(parent.openingElement, 'method')?.value)?.value === 'dialog';
  }
  return false;
}

function closes(node) {
  const opening = node.openingElement;
  if (staticallyTrue(opening, 'disabled')) return false;
  if (tag(opening) === 'DialogX') return hasHandler(opening, 'onClose');
  if (tag(opening) === 'IconButton') {
    return hasHandler(opening, 'onClick') && strings(expression(attr(opening, 'icon')?.value)).some((icon) => closeIcon.test(icon));
  }
  if (tag(opening) !== 'button' || !(hasHandler(opening, 'onClick') || submitsDialog(opening))) return false;
  return node.children.some(xGlyph) || contentKind(node.children) === 'icon' && ['aria-label', 'title'].some((name) => {
    const label = expression(attr(opening, name)?.value);
    return label?.type === 'CallExpression' && strings(label.arguments[0]).some((value) => /^Close\b/u.test(value));
  });
}

function hasCloseControl(node) {
  if (!node) return false;
  if (node.type === 'JSXElement') {
    const opening = node.openingElement;
    if (hiddenControl(opening) || isDialog(opening) || requiresClose(opening)) return false;
    if (closes(node) || hasCloseControl(expression(attr(opening, 'closeControl')?.value))) return true;
  }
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
        if (requiresClose(node) && !names.some((name) => hasHandler(node, name))) context.report({ node, messageId: 'handler' });
      },
      JSXElement(node) {
        if (isDialog(node.openingElement) && !node.children.some(hasCloseControl)) {
          context.report({ node: node.openingElement, messageId: 'control' });
        }
      },
    };
  },
};

const mime = /(?<![\w/.-])(?:application|audio|chemical|example|font|image|inode|message|model|multipart|text|video|x-[\w-]+)\/[\w.+-]+\b/iu;
const mimeField = /^(?:mime|mimeType|mediaType|contentType)$/iu;

function displaysMime(node) {
  if (!node) return false;
  if (typeof node.value === 'string') return mime.test(node.value);
  if (node.type === 'Identifier') return mimeField.test(node.name);
  if (node.type === 'MemberExpression') {
    return mimeField.test(node.computed ? node.property.value : node.property.name);
  }
  if (node.type === 'ConditionalExpression') return displaysMime(node.consequent) || displaysMime(node.alternate);
  if (node.type === 'LogicalExpression') return displaysMime(node.right) || node.operator !== '&&' && displaysMime(node.left);
  if (node.type === 'BinaryExpression' && node.operator === '+') return displaysMime(node.left) || displaysMime(node.right);
  if (node.type === 'TemplateLiteral') return strings(node).some((value) => mime.test(value)) || node.expressions.some(displaysMime);
  if (node.type === 'CallExpression' && /^(?:t|translate|String)$/u.test(node.callee.name ?? '')) {
    return node.arguments.some((arg) => arg.type === 'ObjectExpression'
      ? arg.properties.some(({ value }) => displaysMime(value)) : displaysMime(arg));
  }
  if (['TSAsExpression', 'TSNonNullExpression', 'ChainExpression'].includes(node.type)) return displaysMime(node.expression);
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
// Only literal channels count. A token-driven function such as rgb(var(--channels) / .5) is not a literal.
const functionalColor = /(?<![\w-])(?:rgba?|hsla?)\(\s*(?=[^()]*\d)(?:[-+.%\d,e\s]|deg|grad|rad|turn|none|\/)+\)/iu;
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
  meta: { schema: [], messages: { color: 'Use a theme token for hex colors.', functionalColor: 'Use a theme token for RGB and HSL colors.', font: 'Use a theme token for font families.' } },
  create(context) {
    const check = (node, property, value) => {
      if (hex.test(value)) context.report({ node, messageId: 'color' });
      if (functionalColor.test(value)) context.report({ node, messageId: 'functionalColor' });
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
      locations.set(`${line}:${lines[at].length + 1}`, { column, evidence: JSON.stringify([node.parent.selector ?? node.parent.name, node.prop, node.value]) });
      lines[at] += `style(${JSON.stringify(node.prop)}, ${JSON.stringify(node.value)}); `;
    });
    return [{ text: lines.join('\n'), filename: 'styles.js' }];
  },
  postprocess([messages], filename) {
    const locations = cssLocations.get(filename);
    cssLocations.delete(filename);
    return messages.map((message) => {
      const location = locations?.get(`${message.line}:${message.column}`);
      if (!location) return message;
      const { endLine: _line, endColumn: _column, ...rest } = message;
      return { ...rest, ...location };
    });
  },
};

export const rendererUiRules = { 'icon-button-name': iconButtonName, 'dialog-close': dialogClose, 'visible-mime': visibleMime, 'theme-values': themeValues };
export const rendererCssProcessor = cssProcessor;
