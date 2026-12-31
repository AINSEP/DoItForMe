import { JSDOM } from 'jsdom';
import { act, createElement } from 'react';

export async function mount(t, component, props) {
  const dom = new JSDOM('<main></main>', { url: 'https://fixture.invalid/' });
  const { window } = dom;
  const { document } = window;
  const globals = { window, document, location: window.location, HTMLElement: window.HTMLElement,
    MutationObserver: window.MutationObserver, IS_REACT_ACT_ENVIRONMENT: true };
  const prior = Object.getOwnPropertyDescriptors(globalThis);
  Object.assign(globalThis, globals);
  const { createRoot } = await import('react-dom/client');
  const main = document.querySelector('main');
  const root = createRoot(main);
  t.after(async () => {
    await act(async () => root.unmount());
    for (const key of Object.keys(globals)) {
      if (prior[key]) Object.defineProperty(globalThis, key, prior[key]);
      else Reflect.deleteProperty(globalThis, key);
    }
    window.close();
  });
  const render = (changes) => act(async () => root.render(createElement(component, { ...props, ...changes })));
  await render();
  const button = (label) => [...main.querySelectorAll('button')].find((el) =>
    el.getAttribute('aria-label') === label || el.textContent.trim() === label);
  const click = (label) => act(async () => button(label).click());
  return { main, button, click, render, window };
}

const translate = (text, values) => text.replace(/\{(\w+)\}/gu, (_, key) => values[key]);
export const ui = {
  useT: () => translate, useI18n: () => ({ t: translate, locale: 'en' }),
  IconButton: ({ label, disabled, onClick }) => createElement('button', { disabled, onClick }, label),
  ConfirmDialog: ({ open, cancelLabel, confirmLabel, onCancel, onConfirm }) => open && createElement('div', null,
    createElement('button', { onClick: onCancel }, cancelLabel),
    createElement('button', { onClick: onConfirm }, confirmLabel)),
};
