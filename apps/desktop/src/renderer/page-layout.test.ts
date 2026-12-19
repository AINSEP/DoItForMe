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
    await import('./components/assistant.css');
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

function layout(markup: string) {
  const css = sheets.join('\n');
  const { window } = new JSDOM(`<style>${css}</style><main class="difm-page-content">${markup}</main>`, { url: 'https://difm.test/' });
  const style = (selector: string) => {
    const element = window.document.querySelector(selector);
    assert.ok(element, selector);
    return window.getComputedStyle(element);
  };
  // JSDOM computes unresolved padding shorthands as zero. Check the declared token directly.
  const padding = (selector: string) => {
    const sheet = window.document.styleSheets[0];
    assert.ok(sheet);
    for (const rule of Array.from(sheet.cssRules)) {
      if (rule instanceof window.CSSStyleRule && rule.selectorText === selector) return rule.style.getPropertyValue('padding');
    }
    assert.fail(selector);
  };
  return { style, padding };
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

it('lets chat yield width to its history panel while keeping the heading on one line', () => {
  const { style } = layout(`<section class="difm-chat" data-view="page">
    <div class="difm-chat-conversation"></div>
    <aside class="difm-chat-history"><header class="difm-past-chats-head"><h2>Chats</h2></header></aside>
  </section>`);
  const conversation = style('.difm-chat-conversation');
  assert.equal(conversation.flexBasis, '360px');
  assert.equal(conversation.minWidth, '0px');
  assert.ok(['', '0', '0px'].includes(conversation.minInlineSize), `transcript keeps no hard minimum: ${conversation.minInlineSize}`);
  assert.equal(style('.difm-chat-history').minInlineSize, 'min(232px, 100%)');
  assert.equal(style('h2').textOverflow, 'ellipsis');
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
