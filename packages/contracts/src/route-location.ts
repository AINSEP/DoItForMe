/**
 * @file The one place a page reads and writes its own address. Browser code only.
 *
 * A route is `/page?query`. Served over http that is the real path, through Jini's router with an empty
 * base. The packaged app loads from `file://`, where the browser refuses to push another path, so there
 * the same route follows `#` (that window has no address bar).
 */
import { adminHref, currentRoutePath } from '@jini-ai/admin/core';
import { installInternalLinkInterceptor, navigate, NAVIGATION_EVENT, subscribeToRoute } from '@jini-ai/admin/browser';
import { redirectLegacyHashUrl } from '@jini-ai/admin/shell/lib/router';

// Empty, not '/': Jini joins base and path, and '/' gives `//dashboard`.
const base = '';

function inFile(win: Window) { return win.location.protocol === 'file:'; }

export function readRoute(win: Window = window): string {
  if (inFile(win)) return win.location.hash.startsWith('#/') ? win.location.hash.slice(1) : '/';
  const path = currentRoutePath({ pathname: win.location.pathname }, { base });
  return (path === '/index.html' ? '/' : path) + win.location.search;
}

/** What an anchor's `href` needs for a route. */
export function routeHref(route: string, win: Window = window): string {
  return inFile(win) ? '#' + route : adminHref({ routePath: route }, { base });
}

/** A file in the renderer's public folder. A relative address would break on a two-part path. */
export function assetHref(name: string, win: Window = window): string {
  return (inFile(win) ? './' : '/') + name;
}

export function openRoute(route: string, { replace = false, win = window }: { replace?: boolean; win?: Window } = {}): void {
  if (!inFile(win)) { navigate({ routePath: route, window: win }, { base, replace }); return; }
  if (win.location.hash === '#' + route) return;
  if (!replace) { win.location.hash = route; return; }
  win.history.replaceState(win.history.state, '', '#' + route);
  win.dispatchEvent(new Event(NAVIGATION_EVENT));
}

/**
 * Calls `listener` after the address changes. Over http `openRoute` calls it before returning, so a
 * listener that needs the new page on screen has to defer.
 */
export function subscribeRoute(listener: () => void, win: Window = window): () => void {
  if (!inFile(win)) return subscribeToRoute({ window: win, onChange: listener });
  // Not popstate as well: the browser fires both for one hash change.
  win.addEventListener('hashchange', listener);
  win.addEventListener(NAVIGATION_EVENT, listener);
  return () => {
    win.removeEventListener('hashchange', listener);
    win.removeEventListener(NAVIGATION_EVENT, listener);
  };
}

/** Old saved `#/page` links, when the app is served over http. */
function redirectOldHashLink(event?: Event) {
  // Any path, not only '/': an old `#/...` link in a note or chat can be clicked on any page, and the app
  // has no `#/...` in-page link to lose. Jini replaces the address silently, so subscribers are told here.
  if (!redirectLegacyHashUrl({ base, fromAnyPath: true })) return;
  // A history push already tells subscribers. Let that event reach them with the corrected address.
  if (event?.type !== NAVIGATION_EVENT) window.dispatchEvent(new Event(NAVIGATION_EVENT));
}

/** The route a plain click asks for, when it is on a link to one. */
function clickedRoute(event: MouseEvent): string | undefined {
  const anchor = (event.target as Element | null)?.closest?.('a');
  if (!anchor || anchor.hasAttribute('download') || event.defaultPrevented || event.button !== 0) return;
  const href = anchor.getAttribute('href');
  return href?.startsWith('/') && !href.startsWith('//') ? href : undefined;
}

// Under file://, `/page` would point at the disk root, so it has to become `#/page`.
function fileLinkHandler(win: Window) {
  return (event: MouseEvent) => {
    const route = clickedRoute(event);
    if (!route) return;
    event.preventDefault();
    // A saved web link already carries its route after the hash.
    openRoute(route.startsWith('/#/') ? route.slice(2) : route, { win });
  };
}

/** Same-window links to a route change the page without loading it again. */
export function installRouteLinks(win: Window = window): () => void {
  if (!inFile(win)) {
    redirectOldHashLink();
    win.addEventListener('hashchange', redirectOldHashLink);
    // Internal links such as /#/tasks use pushState, which never fires hashchange.
    win.addEventListener(NAVIGATION_EVENT, redirectOldHashLink, true);
    const stop = installInternalLinkInterceptor({ window: win, document: win.document }, { base });
    return () => {
      stop();
      win.removeEventListener('hashchange', redirectOldHashLink);
      win.removeEventListener(NAVIGATION_EVENT, redirectOldHashLink, true);
    };
  }
  const click = fileLinkHandler(win);
  win.document.addEventListener('click', click);
  return () => win.document.removeEventListener('click', click);
}
