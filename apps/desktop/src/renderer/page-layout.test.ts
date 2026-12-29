/// <reference types="vite/client" />
import assert from 'node:assert/strict';
import { channel } from 'node:diagnostics_channel';
import { before, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { chromium } from 'playwright-core';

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
    await import('./styles/base.css');
    await import('./components/assistant.css');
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
    await import('@difm/views-design/react');
    await import('@difm/secrets-vault/react');
    await (await import('@difm/chat/react')).loadMemoryPage();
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
  const declaredIn = (query: string, selector: string, property: string) => {
    const sheet = window.document.styleSheets[0];
    assert.ok(sheet);
    for (const rule of Array.from(sheet.cssRules)) {
      if (!(rule instanceof window.CSSMediaRule) || rule.conditionText !== query) continue;
      for (const inner of Array.from(rule.cssRules)) {
        if (inner instanceof window.CSSStyleRule && inner.selectorText === selector) return inner.style.getPropertyValue(property);
      }
    }
    assert.fail(`${query} ${selector}`);
  };
  return { style, padding, declaredIn };
}

it('lets list, detail and install surfaces use the entire page content box', () => {
  const classes = ['difm-card difm-task-section', 'difm-examples', 'difm-pdfs-list', 'difm-deck-list',
    'difm-page difm-inline-settings', 'jini-install-tab-card card', 'difm-file-viewer-text', 'difm-page difm-dashboard',
    'difm-slide-embed', 'difm-card difm-memory-editor', 'difm-card difm-playground-form', 'difm-card difm-secret-card'];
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

it('fits conversation history inside a narrow chat column in both inline and drawer layouts', async () => {
  const markup = `<section class="difm-chat" data-view="page" style="width: min(560px, 100%); height: 400px; overflow: hidden">
    <div class="difm-chat-conversation"></div>
    <aside class="difm-chat-history"><div class="difm-past-chats">
      <header class="difm-past-chats-head"><h2>A very long translated conversation history heading</h2>
        <div class="difm-past-chats-head-actions"><button class="difm-icon-button">+</button></div>
      </header>
    </div></aside>
  </section>`;
  const { declaredIn } = layout(markup);
  assert.equal(declaredIn('(max-width: 759px)', '.difm-chat-history', 'position'), 'absolute');

  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent(markup);
    await page.addStyleTag({ content: sheets.join('\n') });
    for (const [viewport, expectedWidth, expectedConversationWidth] of [[900, 232, 328], [375, 320, 375]] as const) {
      await page.setViewportSize({ width: viewport, height: 600 });
      const chat = await page.locator('.difm-chat').boundingBox();
      const conversation = await page.locator('.difm-chat-conversation').boundingBox();
      const history = await page.locator('.difm-chat-history').boundingBox();
      const action = await page.getByRole('button', { name: '+' }).boundingBox();
      assert.ok(chat && conversation && history && action);
      assert.equal(history.width, expectedWidth);
      assert.equal(conversation.width, expectedConversationWidth);
      assert.equal(history.x + history.width, chat.x + chat.width);
      assert.ok(action.x + action.width <= chat.x + chat.width);
    }
  } finally {
    await browser.close();
  }
});

it('applies one density-aware inline gutter to Slides, including in fullscreen', async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent(`<main class="difm-page-content">
      <section class="difm-slides-editor"><header class="difm-slide-toolbar"></header></section>
    </main>`);
    await page.addStyleTag({ content: sheets.join('\n') });
    for (const [gutter, fullscreen] of [[16, false], [24, true]] as const) {
      const insets = await page.evaluate(([size, full]) => {
        document.documentElement.style.setProperty('--jini-space-4', `${size}px`);
        const host = document.querySelector('.difm-page-content')!;
        const toolbar = document.querySelector('.difm-slide-toolbar')!;
        toolbar.toggleAttribute('data-fullscreen', full);
        return [getComputedStyle(host).paddingInlineStart, getComputedStyle(toolbar).paddingInlineStart];
      }, [gutter, fullscreen] as const);
      assert.deepEqual(insets, ['0px', `${gutter}px`]);
    }
  } finally {
    await browser.close();
  }
});

it('keyboard focus marks Library and dialog controls without outlining their containers', async (t) => {
  const browser = await chromium.launch({ executablePath: process.env.DIFM_CHROMIUM_PATH || process.env.DIFM_TEST_CHROMIUM || chromium.executablePath() });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setContent(`
    <div class="difm-folders-workspace">
      <div class="difm-folders-scroll" role="region" aria-label="Folders" tabindex="0">
        <button class="difm-folders-tile-name">Open folder</button>
      </div>
      <div role="dialog" aria-label="Folder details" tabindex="-1"><button>Close</button></div>
    </div>`);
  await page.addStyleTag({ path: fileURLToPath(import.meta.resolve('@jini-ai/ui/styles/variables.css')) });
  await page.addStyleTag({ content: sheets.join('\n') });

  const folders = page.getByRole('region', { name: 'Folders' });
  const open = page.getByRole('button', { name: 'Open folder' });
  const dialog = page.getByRole('dialog');
  const close = dialog.getByRole('button', { name: 'Close' });
  const outline = (element: typeof open) => element.evaluate(node => getComputedStyle(node).outlineStyle);

  const edge = () => folders.evaluate(node => getComputedStyle(node).borderBlockStartWidth);
  assert.equal(await edge(), '0px');
  await page.keyboard.press('Tab');
  assert.ok(await folders.evaluate(node => node.matches(':focus-visible')));
  assert.equal(await outline(folders), 'none');
  assert.equal(await edge(), '2px');
  await page.keyboard.press('Tab');
  assert.ok(await open.evaluate(node => node.matches(':focus-visible')));
  assert.equal(await outline(open), 'solid');

  await dialog.focus();
  assert.ok(await dialog.evaluate(node => node.matches(':focus-visible')));
  assert.equal(await outline(dialog), 'none');
  await page.keyboard.press('Tab');
  assert.ok(await close.evaluate(node => node.matches(':focus-visible')));
  assert.equal(await outline(close), 'solid');

  await page.emulateMedia({ forcedColors: 'active' });
  assert.equal(await edge(), '0px');
  await folders.focus();
  assert.equal(await outline(folders), 'none');
  assert.equal(await edge(), '2px');
});
