const browsers = /(?:^|\s)(?:com\.google\.Chrome|com\.microsoft\.edgemac)(?:\s|$)|(?:chrome|msedge)\.exe$/iu;
const challenge = /\b(?:captcha|turnstile|verify (?:that )?you are human|2fa|mfa|two[ -](?:factor|step)|one[ -]time|verification code|passkey|security key)\b/iu;
const otherForm = /\b(?:chat|compose|comment|new password|change password|reset password|register|sign up|checkout|payment)\b/iu;
const username = /\b(?:username|user name|email|e mail|account|identifier|login)\b/iu;

function site(value) {
  if (typeof value !== 'string' || !URL.canParse(value)) return;
  const url = new URL(value);
  if (url.username || url.password || !['http:', 'https:'].includes(url.protocol)) return;
  return url.origin;
}

async function activeTab(call, requested, signal) {
  const { data } = await call('get_browser_state', { ...requested, include_screenshot: false }, signal);
  const active = Array.isArray(data.tabs) ? data.tabs.filter((tab) => tab.active === true) : [];
  if (data.binding_quality !== 'exact' || data.binding_route !== 'native_cdp_window' || active.length !== 1) return;
  const tab = active[0];
  if (data.tabs.filter(({ url }) => url === tab.url).length !== 1) return;
  const origin = site(tab.url);
  if (!origin || !data.target_id || !tab.tab_id) return;
  return { origin, url: tab.url };
}

function loginControls(snapshot) {
  if (!snapshot.complete || challenge.test(snapshot.title) || otherForm.test(snapshot.title)) return [];
  const web = snapshot.elements.filter((element) => element.web && element.enabled && element.id);
  if (web.some(({ label, description }) => challenge.test(label + ' ' + description))) return [];
  const password = web.filter(({ protected: secure, label, description }) => secure && !otherForm.test(label + ' ' + description));
  if (password.length !== 1) return [];
  return [{ id: password[0].id, role: 'password' }, ...web.filter(({ textEntry, label, description }) =>
    textEntry && username.test(label + ' ' + description) && !otherForm.test(label + ' ' + description))
    .map(({ id }) => ({ id, role: 'username' }))];
}

export function bindWebsiteLogin({ call, scope, snapshot, input }) {
  let observed;
  const same = (a, b) => a && b && a.origin === b.origin && a.url === b.url;
  return {
    async loginView(target, identity, signal) {
      observed = undefined;
      if (!browsers.test(identity)) return;
      const requested = await scope(target, signal);
      const before = await activeTab(call, requested, signal).catch(() => undefined);
      if (!before) return;
      const state = await snapshot(target, signal);
      const controls = loginControls(state);
      if (!controls.length || !same(before, await activeTab(call, requested, signal))) return;
      observed = { ...target, before, controls };
      return { status: 'login_required', site: before.origin, controls, computer: target };
    },
    async loginTarget({ app, window, usernameElement, passwordElement }, signal) {
      const first = observed;
      if (!first || app !== first.app || window !== first.window) return;
      const target = { app, window };
      const matches = (id, role) => !id || first.controls.some((control) => control.id === id && control.role === role);
      if (!matches(usernameElement, 'username') || !matches(passwordElement, 'password')) return;
      const currentTab = async (lifetime) => activeTab(call, await scope(target, lifetime), lifetime);
      const current = await currentTab(signal);
      if (!current || !same(current, first.before)) return;
      return { origin: current.origin, async fill(credentials, lifetime) {
        if (observed !== first) return { status: 'unavailable' };
        observed = undefined;
        for (const [id, text] of [[usernameElement, credentials.username], [passwordElement, credentials.password]]) {
          if (!id) continue;
          if (!same(current, await currentTab(lifetime))) return { status: 'origin_mismatch' };
          if (typeof text !== 'string') return { status: 'unavailable' };
          // Driver validates the window-scoped element token, with no coordinate or clipboard fallback.
          await input('type_text', target, { element_token: id, text }, lifetime);
        }
        return { status: 'filled' };
      } };
    },
  };
}
