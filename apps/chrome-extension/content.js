// Bundled after the shared protocol, in Chrome's isolated world in the main frame.
(() => {
  if (globalThis.difmTabCompanion) return;
  globalThis.difmTabCompanion = true;
  let state;
  let banner;
  let watchBanner;
  const { inspect, perform, documentStop, randomHex, planSubmission, submitForm, inspectLogin, fillLogin, clear: clearPolicy } = createDocumentPolicy({
    ignoredElement: () => banner,
    navigate(url) { location.assign(url); return { status: 'navigating' }; },
  });
  const captureMask = 'data-difm-mask-capture';
  const masked = new Set();

  function clear() {
    clearCaptureMask();
    state = undefined;
    watchBanner?.disconnect();
    banner?.remove();
    banner = undefined;
    clearPolicy();
  }

  function chromeAction(action) {
    if (!state) return;
    const { grant } = state;
    if (action === 'stop') clear();
    void chrome.runtime.sendMessage({ channel: 'difm-tab-banner', action, grant }).catch(clear);
  }

  function installBanner() {
    watchBanner?.disconnect();
    banner?.remove();
    banner = document.createElement('div');
    banner.setAttribute('popover', 'manual');
    for (const [key, value] of Object.entries({
      all: 'initial', position: 'fixed', inset: '0 0 auto', margin: '0', width: 'auto',
      display: 'block', color: '#172033', 'z-index': '2147483647',
    })) banner.style.setProperty(key, value, 'important');
    const shadow = banner.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = 'div{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;padding:8px 16px;background:#fbd569;color:#172033;font:600 14px system-ui;box-shadow:0 1px 5px #0005} span{flex:1;min-width:220px} button{color:#172033;background:white;border:1px solid white;border-radius:4px;padding:5px 12px;font:inherit;cursor:pointer} button:focus-visible{outline:2px solid #fbd569;outline-offset:2px}';
    const row = document.createElement('div');
    const label = document.createElement('span');
    label.setAttribute('role', 'status');
    label.textContent = state.reason ? 'AI is paused. ' + handoffs[state.reason] : 'AI is using this tab';
    row.append(label);
    if (state.reason) row.append(button('Resume AI', 'resume'));
    row.append(button('Stop', 'stop'));
    shadow.append(style, row);
    document.documentElement.append(banner);
    banner.showPopover();
    watchBanner = new MutationObserver(() => {
      if (!banner?.isConnected) chromeAction('stop');
    });
    watchBanner.observe(document.documentElement, { childList: true });
  }

  function button(label, action) {
    const control = document.createElement('button');
    control.type = 'button';
    control.textContent = label;
    control.addEventListener('click', (event) => { if (event.isTrusted) chromeAction(action); });
    return control;
  }

  function probeLogin(input) {
    const action = inspectLogin(input);
    if (action.status !== 'ready') return { status: action.status, reason: action.reason };
    const ticket = randomHex(16);
    state.ticket = { ticket, input, action, login: true, expires: Date.now() + 10_000 };
    return { status: 'ready', ticket };
  }

  function probe(message) {
    const { command, input } = message;
    if (!validateInput(command, command === 'tab.fill' ? { ...input, text: '' } : input)) return { status: 'unavailable' };
    const action = inspect(command, input);
    if (!action) return { status: 'unavailable' };
    if (action.reason) return { reason: action.reason, url: action.url };
    const form = action.mode === 'review_form' ? planSubmission(input) : undefined;
    if (form && form.status !== 'ready') return form.reason ? { reason: form.reason } : form;
    const ticket = randomHex(16);
    state.ticket = { ticket, command, input, action, form, expires: Date.now() + (form ? 110_000 : 10_000) };
    return { status: 'ready', ticket, url: action.url, form };
  }

  function apply(message) {
    const pending = state.ticket;
    state.ticket = undefined;
    if (!pending || message.ticket !== pending.ticket || pending.expires < Date.now()) return { status: 'unavailable' };
    if (pending.login) {
      const fresh = inspectLogin(pending.input);
      if (fresh.status !== 'ready') return { status: fresh.status, reason: fresh.reason };
      return fillLogin({ ...pending.input, ...message.credentials }, fresh, pending.action);
    }
    const { command } = pending;
    const input = command === 'tab.fill' ? { ...pending.input, text: message.text } : pending.input;
    if (!validateInput(command, input)) return { status: 'unavailable' };
    const fresh = inspect(command, input);
    if (fresh?.reason) return { reason: fresh.reason, url: fresh.url };
    if (!fresh || ['element', 'option', 'mode', 'url'].some((key) => fresh[key] !== pending.action[key])) return { status: 'unavailable' };
    if (pending.form && message.approved !== true) return { status: 'unavailable' };
    const result = pending.form ? submitForm(input, fresh.element, pending.form) : perform(command, input, fresh);
    return { status: 'ok', command, result };
  }

  function clearCaptureMask() {
    for (const element of masked) element.removeAttribute(captureMask);
    masked.clear();
  }

  function captureCheck() {
    const reason = documentStop();
    return reason ? { reason } : { status: document.visibilityState === 'visible' ? 'ok' : 'unavailable', url: location.href };
  }

  function shadowHosts() {
    const elements = document.querySelectorAll('*');
    if (elements.length > 10_000 || !chrome.dom?.openOrClosedShadowRoot) return null;
    return [...elements].filter((node) => node !== banner && chrome.dom.openOrClosedShadowRoot(node));
  }

  function prepareCapture() {
    clearCaptureMask();
    const hosts = shadowHosts();
    if (!hosts) return { status: 'unavailable' };
    for (const host of hosts) {
      if (host.hasAttribute(captureMask)) continue;
      host.setAttribute(captureMask, '');
      masked.add(host);
    }
    return captureCheck();
  }

  function verifyCapture() {
    const hosts = shadowHosts();
    if (!hosts || hosts.some((node) => !node.hasAttribute(captureMask))) return { status: 'unavailable' };
    return captureCheck();
  }

  function onMessage(message) {
    if (message.method === 'activate' && location.origin === message.origin && (!message.reason || Object.hasOwn(handoffs, message.reason))) {
      if (state?.grant === message.grant && state.reason === message.reason && banner?.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && banner.matches(':popover-open')) return { status: 'ok' };
      clear();
      state = { grant: message.grant, reason: message.reason };
      installBanner();
      return { status: 'ok' };
    }
    if (!state || message.grant !== state.grant) return { status: 'unavailable' };
    if (message.method === 'stop') {
      clear();
      return { status: 'ok' };
    }
    if (message.method === 'pause') {
      state.ticket = undefined;
      state.reason = message.reason;
      installBanner();
      return { status: 'ok' };
    }
    if (message.method === 'resume') {
      const reason = documentStop();
      if (reason && reason !== 'sign_in') return { reason };
      state.reason = undefined;
      installBanner();
      return { status: 'ok' };
    }
    if (message.method === 'clearCapture') {
      clearCaptureMask();
      return { status: 'ok' };
    }
    if (state.reason || !banner?.matches(':popover-open') || !banner?.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return { status: 'unavailable' };
    if (message.method === 'captureCheck') return captureCheck();
    if (message.method === 'prepareCapture') return prepareCapture();
    if (message.method === 'verifyCapture') return verifyCapture();
    if (message.method === 'probe') return probe(message);
    if (message.method === 'loginProbe') return probeLogin(message.input);
    if (message.method === 'apply') return apply(message);
    return { status: 'unavailable' };
  }

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id || message?.channel !== 'difm-tab-document') return;
    const result = onMessage(message);
    if (message.method !== 'prepareCapture' || result.status !== 'ok') {
      respond(result);
      return;
    }
    // Give the compositor a chance to paint the user stylesheet before CDP captures it.
    const timeout = setTimeout(() => respond({ status: 'unavailable' }), 1000);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      clearTimeout(timeout);
      respond(state?.grant === message.grant && !state.reason ? verifyCapture() : { status: 'unavailable' });
    }));
    return true;
  });
  addEventListener('pagehide', clear);
})();
