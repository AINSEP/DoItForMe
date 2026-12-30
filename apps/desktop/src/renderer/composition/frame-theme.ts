const tokens = ['--bg', '--fg', '--muted', '--surface', '--surface-2', '--border', '--border-strong'];

type Root = Pick<HTMLElement, 'dataset'>;
type Watch = (root: Root, changed: () => void) => () => void;

const observeTheme: Watch = (root, changed) => {
  const observer = new MutationObserver(changed);
  observer.observe(root as HTMLElement, { attributes: true, attributeFilter: ['data-theme', 'data-color-scheme', 'data-jini-theme', 'style'] });
  return () => observer.disconnect();
};

/** Sandboxed view frames can't read the app's stylesheet, so send them the resolved theme, now and on every change. */
export function sendFrameTheme(port: Pick<MessagePort, 'postMessage'>, root: Root = document.documentElement,
  styles = (): Pick<CSSStyleDeclaration, 'getPropertyValue'> => getComputedStyle(root as HTMLElement), watch = observeTheme) {
  const send = () => {
    const computed = styles();
    port.postMessage({ difmTheme: {
      scheme: root.dataset['theme'] === 'dark' ? 'dark' : 'light',
      tokens: Object.fromEntries(tokens.map((name) => [name, computed.getPropertyValue(name).trim()])),
    } });
  };
  send();
  return watch(root, send);
}
