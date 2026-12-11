import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { it } from 'node:test';
import { JSDOM } from 'jsdom';

function layout(markup: string) {
  const css = [
    'styles.css', 'pages/pages.css', 'examples/examples.css',
    '../../../../features/documents/src/react/pdfs/pdfs.css',
    '../../../../features/documents/src/react/slides/slides.css',
    '../../../../features/admin/src/react/settings.css',
    '../../../../features/library-media/src/react/files/viewer.css',
    '../../../../features/tasks/src/react/board/tasks.css',
  ].map(path => readFileSync(new URL(path, import.meta.url), 'utf8')).join('\n');
  const { window } = new JSDOM(`<style>${css}</style><main class="difm-page-content">${markup}</main>`, { url: 'https://difm.test/' });
  return (selector: string) => {
    const element = window.document.querySelector(selector);
    assert.ok(element, selector);
    return window.getComputedStyle(element);
  };
}

it('lets list, detail and install surfaces use the entire page content box', () => {
  const classes = ['difm-card difm-task-section', 'difm-examples', 'difm-pdfs-list', 'difm-deck-list',
    'difm-page difm-inline-settings', 'jini-install-tab-card card', 'difm-file-viewer-text'];
  const style = layout(classes.map(name => `<section class="${name}"></section>`).join(''));
  for (const name of classes) {
    const surface = style('.' + name.replaceAll(' ', '.'));
    for (const property of ['width', 'inline-size', 'max-width', 'max-inline-size']) {
      assert.match(surface.getPropertyValue(property), /^(?:auto|none|100%)?$/u, name + ' ' + property);
    }
  }
});

it('limits prose inside full-width task and file cards', () => {
  const style = layout('<div class="difm-card difm-task-section"><p></p></div><div class="difm-file-viewer-text"><pre></pre></div>');
  assert.equal(style('p').maxInlineSize, '72ch');
  assert.equal(style('pre').maxInlineSize, '72ch');
});
