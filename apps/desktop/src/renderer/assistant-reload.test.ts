import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { it } from 'node:test';
import * as React from 'react';
import { JSDOM } from 'jsdom';
import { turnPrompt } from '@difm/chat';

const view = 'c88e1b6a-5449-4fc7-a52a-910b815908e6';
const selected = { kind: 'component', id: view, node: 'agenda', title: 'Agenda' } as const;
const route = '#/view-' + view;

function documentAt(hash: string) {
  return new JSDOM('<main class="difm-page-content"></main>', { url: 'https://difm.test/' + hash });
}

it('carries the active view, page and selected item into the next assistant prompt after reload', async (test) => {
  const install = ({ window }: JSDOM) => Object.assign(globalThis, {
    window, document: window.document, location: window.location, sessionStorage: window.sessionStorage, React,
  });
  const original = documentAt(route);
  const reloaded = documentAt(route);
  test.after(() => {
    original.window.close();
    reloaded.window.close();
    for (const key of ['window', 'document', 'location', 'sessionStorage', 'React']) Reflect.deleteProperty(globalThis, key);
  });
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      const result = next(specifier, context);
      // Give the pre-reload renderer its own selection module instance.
      return context.parentURL === import.meta.url && specifier === './shared/assistant-selection.ts'
        ? { ...result, url: result.url + '?before-reload' } : result;
    },
    // Vite handles styles in the app. This check only needs the renderer's DOM and context.
    load: (url, context, next) => url.endsWith('.css')
      ? { format: 'module', source: 'export {};', shortCircuit: true } : next(url, context),
  });
  test.after(() => hooks.deregister());
  install(original);
  const before = await import('./shared/assistant-selection.ts');
  before.selectAssistantObject(selected);
  assert.deepEqual(before.readAssistantObject(), selected);

  // Reload creates a new document and JS module graph, but retains this tab's session storage.
  for (const key of Object.keys(original.window.sessionStorage)) {
    reloaded.window.sessionStorage.setItem(key, original.window.sessionStorage.getItem(key)!);
  }
  install(reloaded);
  const { currentAssistantContext, clearAssistantObject, assistantContextAt } = await import('./assistant-context.ts');
  const context = currentAssistantContext();
  assert.equal(context.activeViewId, view);
  assert.equal(context.workspace?.recordId, view);
  assert.equal(context.pageContext.route, route);
  assert.deepEqual(context.assistantContext.object, selected);
  const prompt = turnPrompt({ agentId: 'codex', prompt: 'Update this item.', ...context }, {
    history: [], priorAttachments: { prompt: '' }, approved: { prompt: '' }, referenceText: '', surfaceText: '',
  }, () => '');
  assert.ok(prompt.includes(route));
  assert.ok(prompt.includes(JSON.stringify(selected)));
  assert.equal(assistantContextAt('#/dashboard').object, undefined);
  clearAssistantObject(view, 'component', 'agenda');
  assert.equal(currentAssistantContext().assistantContext.object, undefined);
  assert.equal(reloaded.window.sessionStorage.length, 0);
});
