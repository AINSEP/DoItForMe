// Shared document policy. Run in Chromium's isolated world in the main frame.
function createDocumentPolicy({ ignoredElement, navigate }) {
  const mark = randomHex(4);
  let sequence = 0;
  let ids = new WeakMap();
  let elements = new Map();
  const controls = 'a[href], button, input, textarea, select, summary, [contenteditable], [role="button"], [role="link"], [role="checkbox"], table, [role="table"], [role="grid"]';
  const privateContent = 'input,textarea,select,option,[contenteditable],[role="textbox"],iframe,frame,object,embed,canvas,video,audio,svg,script,style,template,noscript';
  function randomHex(bytes) {
    return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (value) => value.toString(16).padStart(2, '0')).join('');
  }

  function visible(element) {
    return element?.isConnected && !element.closest('[inert],[aria-hidden="true"]') &&
      element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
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
        return node === ignoredElement() || node.matches(privateContent) || !visible(node) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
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

  const login = createLoginDocument({ visible, actionable: actionability, reference, resolve: (ref) => elements.get(ref), name: safeName });

  function documentStop() {
    const route = location.hostname + location.pathname;
    const category = sensitivity(route);
    if (category === 'captcha') return category;
    const challenge = [...document.querySelectorAll('iframe, [id*="captcha" i], [class*="captcha" i], [data-sitekey]')]
      .some((node) => visible(node) && (node.hasAttribute('data-sitekey') ||
        sensitivity([node.id, node.className, node.title, node.getAttribute('src')].join(' ')) === 'captcha'));
    if (challenge) return 'captcha';
    const otp = [...document.querySelectorAll('input[autocomplete="one-time-code"],input[name*="otp" i],input[name*="2fa" i],input[id*="otp" i]')].some(visible);
    const headingText = [document.title, ...[...document.querySelectorAll('h1,h2,[role="heading"]')].filter(visible).slice(0, 12)
      .map((heading) => cleanText(heading, 150))].join(' ');
    if (otp || /\b(?:2fa|mfa|two[ -](?:factor|step)|one[ -]time (?:code|password)|verification code|passkey|security key)\b/iu.test(route + ' ' + headingText)) return 'two_factor';
    if (sensitivity(headingText) === 'captcha') return 'captcha';
    const signIn = [...document.querySelectorAll('input[type="password"],input[autocomplete*="password"],input[autocomplete="one-time-code"],input[autocomplete="username"]')].some(visible);
    if (signIn || category === 'sign_in' && sensitivity(headingText) === 'sign_in') return 'sign_in';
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
    if (reason === 'sign_in' && ['tab.snapshot', 'tab.screenshot'].includes(command)) {
      return { mode: 'login' };
    }
    if (reason && (reason !== 'sign_in' || command !== 'tab.navigate')) return { reason };
    if (command === 'tab.navigate') {
      const reason = destinationStop(input.url);
      return reason ? { reason, url: input.url } : { url: new URL(input.url).href, mode: 'link' };
    }
    if (command === 'tab.snapshot' || command === 'tab.screenshot' || command === 'tab.scroll') return {};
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
    if (mode === 'login') return { status: 'login_required', site: location.origin, controls: login.controls() };
    if (mode === 'link') {
      return navigate(url);
    }
    switch (command) {
      case 'tab.snapshot': return snapshot();
      case 'tab.screenshot': return { status: 'ok' };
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

  return {
    inspect, perform, documentStop, randomHex,
    inspectLogin(input) {
      const reason = documentStop();
      if (reason !== 'sign_in') return reason ? { reason } : { status: 'unavailable' };
      return login.inspect(input);
    },
    fillLogin: login.apply,
    clear() { ids = new WeakMap(); elements = new Map(); },
  };
}
