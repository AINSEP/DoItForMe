// Bundled after the shared protocol, in Chrome's isolated world in the main frame.
(() => {
  if (globalThis.difmTabCompanion) return;
  globalThis.difmTabCompanion = true;
  const mark = randomHex(4);
  const controls = 'a[href], button, input, textarea, select, summary, [contenteditable], [role="button"], [role="link"], [role="checkbox"], table, [role="table"], [role="grid"]';
  const privateContent = 'input,textarea,select,option,[contenteditable],[role="textbox"],iframe,frame,object,embed,canvas,video,audio,svg,script,style,template,noscript';
  let state;
  let sequence = 0;
  let ids = new WeakMap();
  let elements = new Map();
  let banner;
  let watchBanner;
  const captureMask = 'data-difm-mask-capture';
  const masked = new Set();

  function randomHex(bytes) {
    return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (value) => value.toString(16).padStart(2, '0')).join('');
  }

  function visible(element) {
    return element?.isConnected && !element.closest('[inert],[aria-hidden="true"]') &&
      element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  }

  function clear() {
    clearCaptureMask();
    state = undefined;
    watchBanner?.disconnect();
    banner?.remove();
    banner = undefined;
    ids = new WeakMap();
    elements = new Map();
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
    style.textContent = 'div{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;padding:8px 16px;background:#1a2851;color:#fff;font:600 14px system-ui;box-shadow:0 1px 5px #0005} span{flex:1;min-width:220px} button{color:#172033;background:white;border:1px solid white;border-radius:4px;padding:5px 12px;font:inherit;cursor:pointer} button:focus-visible{outline:2px solid #fbd569;outline-offset:2px}';
    const row = document.createElement('div');
    const label = document.createElement('span');
    label.setAttribute('role', 'status');
    label.textContent = state.reason ? 'AI is paused. ' + handoffs[state.reason] : 'AI is controlling this tab';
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

  function safeName(element) {
    const attr = element.getAttribute('aria-label');
    const labelledBy = element.getAttribute('aria-labelledby')?.split(/\s+/u).slice(0, 6);
    const named = labelledBy?.map((id) => cleanText(document.getElementById(id), 100)).join(' ').trim();
    const label = element.labels ? Array.from(element.labels).map((node) => cleanText(node, 100)).join(' ').trim() : '';
    const text = cleanText(element, 140);
    const nativeLabel = element instanceof HTMLInputElement && ['button', 'submit', 'reset'].includes(element.type) ? element.defaultValue : '';
    return (attr || named || label || nativeLabel || element.getAttribute('alt') || text || element.getAttribute('title') ||
      element.getAttribute('placeholder') || '').trim().slice(0, 140);
  }

  function cleanText(root, max) {
    if (!root || root.matches(privateContent) || !visible(root)) return '';
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (node.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT;
        return node === banner || node.matches(privateContent) || !visible(node) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
      },
    });
    const parts = [];
    let remaining = max;
    for (let i = 0; i < 4000 && remaining > 0 && walker.nextNode(); i++) {
      const value = walker.currentNode.textContent.trim().replace(/\s+/gu, ' ').slice(0, remaining);
      if (value) {
        parts.push(value);
        remaining -= value.length + 1;
      }
    }
    return parts.join(' ');
  }

  function documentStop() {
    const route = location.hostname + location.pathname;
    const category = sensitivity(route);
    if (category === 'sign_in' || category === 'captcha') return category;
    const challenge = [...document.querySelectorAll('iframe, [id*="captcha" i], [class*="captcha" i], [data-sitekey]')]
      .some((node) => visible(node) && (node.hasAttribute('data-sitekey') ||
        sensitivity([node.id, node.className, node.title, node.getAttribute('src')].join(' ')) === 'captcha'));
    if (challenge) return 'captcha';
    const signIn = [...document.querySelectorAll('input[type="password"],input[autocomplete*="password"],input[autocomplete="one-time-code"],input[autocomplete="username"]')].some(visible);
    if (signIn) return 'sign_in';
    const headings = [...document.querySelectorAll('h1,h2,[role="heading"]')].filter(visible).slice(0, 12);
    const title = sensitivity([document.title, ...headings.map((heading) => cleanText(heading, 150))].join(' '));
    if (title === 'captcha' || title === 'sign_in') return title;
    if (category === 'payment' || [...document.querySelectorAll('input[autocomplete*="cc-"]')].some(visible)) return 'payment';
  }

  function reference(element) {
    let ref = ids.get(element);
    if (!ref || !elements.has(ref)) {
      ref = `r${mark}-${++sequence}`;
      ids.set(element, ref);
      elements.set(ref, element);
    }
    return ref;
  }

  function role(element) {
    const declared = element.getAttribute('role');
    if (declared) return declared.slice(0, 30);
    if (element instanceof HTMLInputElement) return element.type;
    return { A: 'link', BUTTON: 'button', SELECT: 'combobox', TEXTAREA: 'textbox', TABLE: 'table' }[element.tagName] ?? element.tagName.toLowerCase();
  }

  function snapshot() {
    const items = [];
    let budget = 16_000;
    for (const element of document.querySelectorAll(controls)) {
      if (!visible(element)) continue;
      const options = element instanceof HTMLSelectElement
        ? [...element.options].filter(availableOption).slice(0, 25).map((option) => option.label.trim().slice(0, 200))
        : undefined;
      const item = { ref: reference(element), role: role(element), name: safeName(element), enabled: actionability(element), options };
      budget -= JSON.stringify(item).length;
      if (budget < 0) break;
      items.push(item);
      if (items.length === 120) break;
    }
    // Bound retained references while keeping current-page refs stable across snapshots.
    const keep = new Set(items.map(({ ref }) => ref));
    for (const key of elements.keys()) if (!keep.has(key)) elements.delete(key);
    return { status: 'ok', url: location.origin + location.pathname, title: document.title.slice(0, 240),
      text: cleanText(document.body, 10_000), controls: items };
  }

  function actionability(element) {
    return !element.matches(':disabled') && !element.closest('[aria-disabled="true"],[inert]');
  }

  function unobstructed(element) {
    const { left, top, right, bottom } = element.getBoundingClientRect();
    const x = (Math.max(0, left) + Math.min(innerWidth, right)) / 2;
    const y = (Math.max(0, top) + Math.min(innerHeight, bottom)) / 2;
    if (left >= innerWidth || top >= innerHeight || right <= 0 || bottom <= 0) return false;
    return element.contains(document.elementFromPoint(x, y));
  }

  function targetReason(element) {
    const { form } = element;
    const labels = [safeName(element), element.getAttribute('aria-description'), element.title, element.id, element.getAttribute('name'),
      element.getAttribute('autocomplete'), element.getAttribute('formaction'), element.getAttribute('data-action'),
      form?.getAttribute('action'), form?.getAttribute('aria-label'), form?.id];
    const category = sensitivity(labels.join(' '));
    if (category) return category;
    if (element.matches('input[type="password"],[autocomplete="one-time-code"]')) return 'sign_in';
    if (element.matches('input[type="file"],[autocomplete^="cc-"],[autocomplete="new-password"],[autocomplete="current-password"]') ||
        /\b(?:secret|token|code|card|ssn|pin)\b/iu.test(labels.join(' ').replace(/[^\p{L}\p{N}]+/gu, ' '))) return 'sensitive_field';
  }

  function destinationStop(value) {
    const reason = navigationDecision(value, location.origin);
    if (reason) return reason;
    const url = new URL(value);
    // A navigation tool cannot be used as an alternate way to send a visible form.
    const handlers = document.querySelectorAll('form[action],button[formaction],input[formaction]');
    const explicit = [...handlers].some((element) => {
      if (!visible(element)) return false;
      const destination = element instanceof HTMLFormElement ? element.action : element.formAction;
      const target = webUrl(destination);
      return target?.origin === url.origin && target.pathname === url.pathname;
    });
    if (explicit || (url.search && url.pathname === location.pathname &&
        [...document.forms].some((form) => !form.hasAttribute('action') && visible(form)))) return 'submit';
  }

  function clickDecision(element) {
    if (element.matches('button[type="submit"],input[type="submit"],input[type="image"]') ||
        (element instanceof HTMLButtonElement && element.form && element.type === 'submit')) return { reason: 'submit' };
    if (element instanceof HTMLAnchorElement) {
      if (element.hasAttribute('download') || (element.target && element.target !== '_self') ||
          (document.querySelector('base[target]') && !element.target)) return { reason: 'manual_control' };
      const reason = destinationStop(element.href);
      return reason ? { reason, url: element.href } : { url: element.href, mode: 'link' };
    }
    if (element instanceof HTMLInputElement && ['checkbox', 'radio'].includes(element.type)) return { mode: element.type };
    return { reason: 'manual_control' };
  }

  function supportedField(element) {
    if (element.readOnly) return false;
    return element instanceof HTMLTextAreaElement ||
      (element instanceof HTMLInputElement && ['text', 'search', 'url', 'tel', 'email', 'number'].includes(element.type));
  }

  function availableOption(option) {
    return !option.disabled && !option.closest('optgroup:disabled') && !option.hidden;
  }

  function inspect(command, input) {
    const reason = documentStop();
    if (reason) return { reason };
    if (command === 'tab.navigate') {
      const reason = destinationStop(input.url);
      return reason ? { reason, url: input.url } : { url: new URL(input.url).href, mode: 'link' };
    }
    if (command === 'tab.snapshot' || command === 'tab.scroll') return {};
    const element = elements.get(input.ref);
    if (command === 'tab.wait_for') return input.ref && !element ? null : {};
    if (!visible(element) || !actionability(element)) return null;
    if (command === 'tab.extract_table') return element.matches('table,[role="table"],[role="grid"]') ? { element } : null;
    const targetStop = targetReason(element);
    if (targetStop) return { reason: targetStop };
    if (command === 'tab.click') {
      const decision = clickDecision(element);
      return decision.reason || unobstructed(element) ? { ...decision, element } : null;
    }
    if (command === 'tab.fill') return supportedField(element) ? { element } : { reason: 'sensitive_field' };
    if (command === 'tab.select') {
      if (!(element instanceof HTMLSelectElement) || element.multiple) return { reason: 'manual_control' };
      const options = Array.from(element.options).filter((option) => option.label.trim() === input.label && availableOption(option));
      const reason = sensitivity(input.label);
      if (reason) return { reason };
      return options.length === 1 ? { element, option: options[0] } : null;
    }
    return null;
  }

  function extractTable(element) {
    const rows = [...element.querySelectorAll('tr,[role="row"]')].filter((row) =>
      visible(row) && row.closest('table,[role="table"],[role="grid"]') === element);
    return {
      rows: rows.slice(0, 30).map((row) => [...row.children]
        .filter((cell) => visible(cell) && cell.matches('td,th,[role="cell"],[role="gridcell"],[role="columnheader"],[role="rowheader"]'))
        .slice(0, 12).map((cell) => cleanText(cell, 120))),
      truncated: rows.length > 30 || rows.some((row) => row.children.length > 12),
    };
  }

  function perform(command, input, action) {
    const { element, option, mode, url } = action;
    if (mode === 'link') {
      location.assign(url);
      return { status: 'navigating' };
    }
    switch (command) {
      case 'tab.snapshot': return snapshot();
      case 'tab.click':
        element.checked = mode === 'radio' || !element.checked;
        return { status: 'staged', ref: input.ref };
      case 'tab.fill':
        element.value = input.text;
        return { status: 'staged', ref: input.ref, accepted: element.value === input.text };
      case 'tab.select':
        element.selectedIndex = option.index;
        return { status: 'staged', ref: input.ref };
      case 'tab.scroll': {
        const amount = input.pixels ?? 500;
        const left = input.direction === 'left' ? -amount : input.direction === 'right' ? amount : 0;
        const top = input.direction === 'up' ? -amount : input.direction === 'down' ? amount : 0;
        window.scrollBy({ left, top, behavior: 'instant' });
        return { status: 'scrolled' };
      }
      case 'tab.wait_for': {
        const present = input.ref ? visible(elements.get(input.ref)) : cleanText(document.body, 24_000).includes(input.text);
        return { matched: input.state === 'hidden' ? !present : present };
      }
      case 'tab.extract_table': return extractTable(element);
    }
  }

  function probe(message) {
    const { command, input } = message;
    if (!validateInput(command, command === 'tab.fill' ? { ...input, text: '' } : input)) return { status: 'unavailable' };
    const action = inspect(command, input);
    if (!action) return { status: 'unavailable' };
    if (action.reason) return { reason: action.reason, url: action.url };
    const ticket = randomHex(16);
    state.ticket = { ticket, command, input, action, expires: Date.now() + 10_000 };
    return { status: 'ready', ticket, url: action.url };
  }

  function apply(message) {
    const pending = state.ticket;
    state.ticket = undefined;
    if (!pending || message.ticket !== pending.ticket || pending.expires < Date.now()) return { status: 'unavailable' };
    const { command } = pending;
    const input = command === 'tab.fill' ? { ...pending.input, text: message.text } : pending.input;
    if (!validateInput(command, input)) return { status: 'unavailable' };
    const fresh = inspect(command, input);
    if (fresh?.reason) return { reason: fresh.reason, url: fresh.url };
    if (!fresh || ['element', 'option', 'mode', 'url'].some((key) => fresh[key] !== pending.action[key])) return { status: 'unavailable' };
    return { status: 'ok', command, result: perform(command, input, fresh) };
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
      if (state?.grant === message.grant && state.reason === message.reason && visible(banner) && banner.matches(':popover-open')) return { status: 'ok' };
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
      if (reason) return { reason };
      state.reason = undefined;
      installBanner();
      return { status: 'ok' };
    }
    if (message.method === 'clearCapture') {
      clearCaptureMask();
      return { status: 'ok' };
    }
    if (state.reason || !banner?.matches(':popover-open') || !visible(banner)) return { status: 'unavailable' };
    if (message.method === 'captureCheck') return captureCheck();
    if (message.method === 'prepareCapture') return prepareCapture();
    if (message.method === 'verifyCapture') return verifyCapture();
    if (message.method === 'probe') return probe(message);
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
