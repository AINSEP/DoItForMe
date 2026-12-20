import assert from 'node:assert/strict';
import { dirname } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium, type Browser, type Page } from 'playwright-core';

async function previewPage(browser: Browser, script: string) {
  const page = await browser.newPage();
  await page.setContent('<div id="root"></div>');
  await page.addScriptTag({ content: script });
  await page.locator('#open').click();
  return page;
}

async function activeId(page: Page) {
  return page.evaluate(() => document.activeElement?.id);
}

async function bundlePreviewFixture() {
  const { outputFiles } = await build({
    stdin: {
      resolveDir: dirname(fileURLToPath(import.meta.url)),
      loader: 'tsx',
      contents: `
        import { useState } from 'react';
        import { createRoot } from 'react-dom/client';
        import { PreviewModalShell } from '@jini-ai/ui/preview-modal-shell';
        import { useWorkspaceModalFocus } from './workspace-overlay-focus.ts';

        function Fixture() {
          useWorkspaceModalFocus();
          const [open, setOpen] = useState(false);
          const [consumed, setConsumed] = useState(false);
          return <>
            <button id="open" onClick={() => setOpen(true)}>Open</button>
            {open && <PreviewModalShell title="Fixture" onClose={() => setOpen(false)}
              primaryAction={{ label: 'First', testId: 'first', onClick() {} }}
              views={[{ id: 'demo', label: 'Demo', custom:
                <button id="last" onKeyDown={(event) => {
                  if (event.key === 'Tab' && event.currentTarget.hasAttribute('data-consume-tab')) {
                    event.preventDefault();
                    setConsumed(true);
                  }
                }}>Last</button>
              }]} />}
            <button id="after">After</button>
            <output>{consumed ? 'Consumed' : ''}</output>
          </>;
        }

        createRoot(document.getElementById('root')).render(<Fixture />);
      `,
    },
    bundle: true,
    write: false,
    jsx: 'automatic',
  });
  const [bundle] = outputFiles;
  assert.ok(bundle, 'Expected a browser bundle for the preview fixture');
  return bundle.text;
}

test('workspace preview keyboard navigation', async (t) => {
  const script = await bundlePreviewFixture();
  const browser = await chromium.launch({ executablePath: process.env.DIFM_TEST_CHROMIUM || chromium.executablePath() });
  t.after(() => browser.close());

  await t.test('Tab wraps from the last control to the first', async (child) => {
    const page = await previewPage(browser, script);
    child.after(() => page.close());
    await page.locator('#last').focus();
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-testid')), 'first');
  });

  await t.test('Shift+Tab wraps from the first control to the last', async (child) => {
    const page = await previewPage(browser, script);
    child.after(() => page.close());
    await page.getByTestId('first').focus();
    await page.keyboard.press('Shift+Tab');
    assert.equal(await activeId(page), 'last');
  });

  await t.test('a control can consume Tab', async (child) => {
    const page = await previewPage(browser, script);
    child.after(() => page.close());
    await page.locator('#last').focus();
    await page.locator('#last').evaluate((button) => button.setAttribute('data-consume-tab', ''));
    await page.keyboard.press('Tab');
    assert.equal(await page.locator('output').textContent(), 'Consumed');
    assert.equal(await activeId(page), 'last');
  });

  await t.test('closing the preview restores normal Tab navigation', async (child) => {
    const page = await previewPage(browser, script);
    child.after(() => page.close());
    await page.locator('[data-preview-modal-close]').click();
    await page.locator('#open').focus();
    await page.keyboard.press('Tab');
    assert.equal(await activeId(page), 'after');
  });
});
