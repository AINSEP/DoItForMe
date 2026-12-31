// The app's route in a page address: a real path over http, the part after '#' in a file: window and
// in links saved before the app had plain paths.
export function routeOfUrl(url) {
  const { protocol, hash, pathname, search } = new URL(url);
  if (hash.startsWith('#/')) return hash.slice(1);
  if (protocol === 'file:') return '/';
  return (pathname === '/index.html' ? '/' : pathname) + search;
}

/** Sends the open app to `route`, the way the browser's own back button tells it the address changed. */
export async function visitRoute({ page, route }) {
  await page.evaluate((next) => {
    if (location.protocol === 'file:') { location.hash = '#' + next; return; }
    history.pushState(null, '', next);
    dispatchEvent(new PopStateEvent('popstate'));
  }, route);
}
