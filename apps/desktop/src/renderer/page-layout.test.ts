/// <reference types="vite/client" />
import assert from 'node:assert/strict';
import { channel } from 'node:diagnostics_channel';
import { before, it } from 'node:test';
import { JSDOM } from 'jsdom';

const sheets: string[] = [];
before(async () => {
  const styles = channel('difm.test.renderer.styles');
  const collect = (css: unknown) => {
    assert.ok(typeof css === 'string');
    sheets.push(css);
  };
  styles.subscribe(collect);
  try {
    // Node does not follow CSS @imports. Include the shell partials, then load feature
    // styles through the same public React entries and lazy loaders as the renderer.
    await import('./styles.css');
    await import('./styles/themes.css');
    await import('./pages/pages.css');
    await import('./examples/examples.css');
    await import('@difm/admin/react');
    await import('@difm/tasks/react');
    await (await import('@difm/library-media/react')).loadFoldersWorkspace();
    const documents = await import('@difm/documents/react');
    await documents.loadPdfsPage();
    await documents.loadSlidesPage();
    await (await import('@difm/notes-office/react')).loadOfficePage();
    await (await import('@difm/learning/react')).loadLearningPage();
    await import('../../../../plugins/agent/difm-calendar/src/react/calendar-page.tsx');
  } finally {
    styles.unsubscribe(collect);
  }
});

function layout(markup: string, pageAttributes = '') {
  const css = sheets.join('\n');
  const { window } = new JSDOM(`<style>${css}</style><main class="difm-page-content"${pageAttributes ? ' ' + pageAttributes : ''}>${markup}</main>`, { url: 'https://difm.test/' });
  const style = (selector: string) => {
    const element = window.document.querySelector(selector);
    assert.ok(element, selector);
    return window.getComputedStyle(element);
  };
  // JSDOM computes unresolved padding shorthands as zero. Check the declared token directly.
  const rules = () => {
    const sheet = window.document.styleSheets[0];
    assert.ok(sheet);
    return Array.from(sheet.cssRules).filter((rule): rule is CSSStyleRule => rule instanceof window.CSSStyleRule);
  };
  // The last declaration wins, and only rules whose first selector is exactly this one count.
  // One helper for the whole file: the chat-panel case (#86) reads declared(selector, property) too.
  const declared = (selector: string, property: string) => {
    let value = '';
    for (const rule of rules()) {
      if (rule.selectorText.split(',')[0]!.trim() !== selector) continue;
      value = rule.style.getPropertyValue(property) || value;
    }
    return value;
  };
  const padding = (selector: string) => declared(selector, 'padding');
  return { style, padding, rules, declared };
}

it('lets list, detail and install surfaces use the entire page content box', () => {
  const classes = ['difm-card difm-task-section', 'difm-examples', 'difm-pdfs-list', 'difm-deck-list',
    'difm-page difm-inline-settings', 'jini-install-tab-card card', 'difm-file-viewer-text'];
  const { style } = layout(classes.map(name => `<section class="${name}"></section>`).join(''));
  for (const name of classes) {
    const surface = style('.' + name.replaceAll(' ', '.'));
    for (const property of ['width', 'inline-size', 'max-width', 'max-inline-size']) {
      assert.match(surface.getPropertyValue(property), /^(?:auto|none|100%)?$/u, name + ' ' + property);
    }
  }
});

it('limits prose inside full-width task and file cards', () => {
  const { style } = layout('<div class="difm-card difm-task-section"><p></p></div><div class="difm-file-viewer-text"><pre></pre></div>');
  assert.equal(style('p').maxInlineSize, '72ch');
  assert.equal(style('pre').maxInlineSize, '72ch');
});

it('shares density-aware gutters, section gaps and card insets across page layouts', () => {
  const pages = ['difm-page difm-learning-page', 'difm-office-list', 'difm-deck-list', 'difm-pdfs-list', 'difm-calendar', 'difm-trash'];
  const { style, padding } = layout(pages.map(name => `<div class="${name}"></div>`).join('') +
    '<section class="difm-card difm-task-section"><div class="difm-empty-state"></div></section>');
  const root = style(':root');
  for (const role of ['--card-inset', '--section-gap']) {
    assert.equal(root.getPropertyValue(role), 'var(--jini-space-4)');
  }
  assert.equal(padding('.difm-page-content'), 'var(--difm-compact-page-gutter)');
  for (const name of pages) {
    assert.equal(style('.' + name.replaceAll(' ', '.')).gap, 'var(--section-gap)', name);
  }
  assert.equal(padding('.difm-card'), 'var(--card-inset)');
  assert.equal(style('section').gap, 'var(--card-gap)');
  assert.equal(style('.difm-empty-state').padding, '0px');
});

it('keeps one page gutter: pages add no padding and full-bleed workspaces re-apply the same gutter', () => {
  const pages = ['difm-page', 'difm-office-list', 'difm-deck-list', 'difm-pdfs-list', 'difm-calendar', 'difm-trash'];
  const { padding, rules, declared } = layout(pages.map(name => `<div class="${name}"></div>`).join('') +
    '<section class="difm-slides-editor"><div class="difm-slide-toolbar"></div><div class="difm-slide-filmstrip"></div></section>');

  assert.equal(padding('.difm-page-content'), 'var(--difm-compact-page-gutter)');
  for (const name of pages) {
    for (const property of ['padding', 'padding-block', 'padding-inline']) {
      assert.equal(declared('.' + name, property), '', name + ' ' + property);
    }
  }

  // Workspaces that need the full page height zero the host gutter, never a different value.
  // JSDOM normalizes a zero shorthand to 0px, so accept either spelling of zero.
  const zero = (value: string) => ['', '0', '0px'].includes(value);
  const overrides = rules().filter(rule => rule.selectorText.startsWith('.difm-page-content') && rule.selectorText !== '.difm-page-content');
  assert.ok(overrides.length >= 3);
  for (const rule of overrides) {
    for (const property of ['padding', 'padding-block', 'padding-inline']) {
      assert.ok(zero(rule.style.getPropertyValue(property)), rule.selectorText + ' ' + property);
    }
  }

  // Their own chrome then supplies exactly the host gutter at the page edge.
  for (const name of ['difm-slide-toolbar', 'difm-slide-filmstrip', 'difm-slide-stage']) {
    assert.match(declared('.' + name, 'padding'), /var\(--difm-compact-page-gutter, var\(--space-4\)\)$/u, name);
  }
});

it('keeps one page gutter when the viewer embeds Slides or Office', () => {
  const { rules } = layout(
    '<div class="difm-file-viewer-content" data-type="deck"><section class="difm-slides-editor">' +
      '<div class="difm-slide-toolbar"></div><div class="difm-slide-filmstrip"></div><div class="difm-slide-stage"></div>' +
    '</section></div>' +
    '<div class="difm-file-viewer-content" data-type="document"><section class="difm-embedded-editor" data-office="true"></section></div>',
    'data-file-workspace="true"');

  // The viewer itself does not inset editor content; each editor aligns inside it.
  const deckContent = rules().find(rule => rule.selectorText.startsWith('.difm-file-viewer-content:is('));
  assert.ok(deckContent);
  assert.ok(['0', '0px'].includes(deckContent.style.getPropertyValue('padding-inline')));

  // The viewer margin aligns Office, but Slides already pads its own chrome, so it must not get both.
  const margins = rules().filter(rule => rule.selectorText.startsWith('.difm-file-viewer-content >'));
  assert.equal(margins.length, 1);
  assert.match(margins[0]!.selectorText, /difm-embedded-editor/u);
  assert.doesNotMatch(margins[0]!.selectorText, /difm-slides-editor/u);
  assert.equal(margins[0]!.style.getPropertyValue('margin-inline'), 'var(--difm-compact-page-gutter)');
});
