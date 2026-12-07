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
    if (signIn || sensitivity(headingText) === 'sign_in') return 'sign_in';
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
      const item = { ref: reference(element), role: nativeSubmit(element) ? 'submit' : role(element), name: safeName(element), enabled: actionability(element), options,
        checked: element instanceof HTMLInputElement && ['checkbox', 'radio'].includes(element.type) ? element.checked : undefined,
        selected: element instanceof HTMLSelectElement && !element.multiple ? element.selectedOptions[0]?.label.trim().slice(0, 200) : undefined };
      budget -= JSON.stringify(item).length;
      if (budget < 0) break;
      items.push(item);
      if (items.length === 120) break;
    }
    // Bound retained references while keeping current-page refs stable across snapshots.
    const keep = new Set(items.map(({ ref }) => ref));
    for (const key of elements.keys()) if (!keep.has(key)) elements.delete(key);
    const alerts = [...document.querySelectorAll('[role="alert"],[aria-live="assertive"]')]
      .filter(visible).slice(0, 8).map((alert) => cleanText(alert, 300));
    return { status: 'ok', url: location.origin + location.pathname, title: document.title.slice(0, 240),
      text: cleanText(document.body, 10_000), controls: items, ...(alerts.length ? { alerts } : {}) };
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

  function nativeSubmit(element) {
    return (element instanceof HTMLButtonElement || element instanceof HTMLInputElement) && element.type === 'submit' && element.form;
  }

  function formDestination(element, method) {
    const { form } = element;
    const action = webUrl(element.hasAttribute('formaction') ? element.formAction : form.action);
    const target = element.getAttribute('formtarget') || form.target || document.querySelector('base[target]')?.target;
    const verb = element.getAttribute('formmethod') || form.method;
    if (!action || action.origin !== location.origin || action.hash || (target && target !== '_self') || verb.toLowerCase() !== method) return;
    return action;
  }

  function searchDestination(element) {
    const action = formDestination(element, 'get');
    if (!action || action.search || element.name || targetReason(element) || !/\b(?:search|buscar|búsqueda)\b/iu.test(safeName(element))) return;
    const fields = [...element.form.elements].filter((field) => field.name && actionability(field));
    if (fields.length !== 1) return;
    const [field] = fields;
    if (!(field instanceof HTMLInputElement) || !['search', 'text'].includes(field.type) || !visible(field) ||
        targetReason(field) || !/^(q|query|search)$/iu.test(field.name) || field.value.length > 200) return;
    action.searchParams.set(field.name, field.value);
    return navigationDecision(action.href, location.origin) ? undefined : action.href;
  }

  function clickDecision(element) {
    if (nativeSubmit(element)) {
      const url = searchDestination(element);
      return url ? { mode: 'link', url } : { mode: 'review_form' };
    }
    if (element.matches('input[type="image"]')) return { reason: 'submit' };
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
      (element instanceof HTMLInputElement && ['text', 'search', 'url', 'tel', 'email', 'number', 'date'].includes(element.type));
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
      const url = webUrl(input.url)?.href;
      if (url === location.href && !navigationDecision(url, location.origin)) return { url, mode: 'current_document' };
      const reason = destinationStop(input.url);
      return reason ? { reason, url: input.url } : { url, mode: 'link' };
    }
    if (command === 'tab.snapshot' || command === 'tab.screenshot' || command === 'tab.scroll') return {};
    const element = elements.get(input.ref);
    if (command === 'tab.wait_for') return input.ref && !element ? null : {};
    if (!visible(element) || !actionability(element)) return null;
    if (command === 'tab.extract_table') return element.matches('table,[role="table"],[role="grid"]') ? { element } : null;
    if (command === 'tab.submit') return nativeSubmit(element) ? { element, mode: 'review_form' } : { reason: 'manual_control' };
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

  function planSubmission(input) {
    const reason = documentStop();
    if (reason) return { reason };
    const button = elements.get(input.ref);
    if (!visible(button) || !actionability(button) || !nativeSubmit(button)) return { status: 'unavailable' };
    const action = formDestination(button, 'post');
    const { form } = button;
    const label = safeName(button);
    let pathname;
    try { pathname = action && decodeURIComponent(action.pathname); }
    catch { return { reason: 'submit' }; }
    const category = pathname && sensitivity(pathname + ' ' + label);
    const irreversible = /\b(?:delete|cancel|transfer|reset|unsubscribe|upload|approve|commit|give access|eliminar|borrar|cancelar|transferir)\b/iu;
    if (!action || action.search || !label || (category && category !== 'submit') ||
        irreversible.test([action.pathname, label, form.id, form.getAttribute('aria-label')].join(' ').replace(/[_/-]/gu, ' ')) ||
        (button.getAttribute('formenctype') || form.enctype) !== 'application/x-www-form-urlencoded') return { reason: category || 'submit' };
    const fields = [...form.elements].filter((field) => field.name && actionability(field) && (!nativeSubmit(field) || field === button));
    if (fields.length > 30 || fields.some((field) => !visible(field) || (field !== button && (targetReason(field) ||
        !(supportedField(field) || field instanceof HTMLSelectElement ||
          field instanceof HTMLInputElement && ['checkbox', 'radio'].includes(field.type)))))) return { reason: 'submit' };
    const invalid = [...form.elements].filter((field) => field.willValidate && !field.validity.valid);
    if (invalid.length) return { status: 'validation_error', fields: invalid.slice(0, 8).map((field) =>
      ({ name: safeName(field), message: field.validationMessage.slice(0, 200) })) };
    // Reading controls directly also avoids firing the site's formdata event during review.
    const values = fields.flatMap((field) => {
      if (['checkbox', 'radio'].includes(field.type) && !field.checked) return [];
      const entries = field instanceof HTMLSelectElement ? [...field.selectedOptions].filter(availableOption).map((option) => option.value) : [field.value];
      return entries.map((value) => ({ label: safeName(field) || field.name, name: field.name, value }));
    });
    if (JSON.stringify(values).length > 6000) return { reason: 'submit' };
    return { status: 'ready', url: action.href, label, fields: values };
  }

  function submitForm(input, button, approved) {
    const form = button.form;
    const plan = planSubmission(input);
    if (!form || JSON.stringify(plan) !== JSON.stringify(approved)) return { status: 'unavailable',
      instruction: 'The form changed during review. Take a fresh snapshot and ask for approval again.' };
    // Submit the reviewed values through a fresh form so the site's submit handlers cannot change the draft.
    const submission = document.createElement('form');
    Object.assign(submission, { method: 'post', action: plan.url, target: '_self' });
    for (const { name, value } of plan.fields) {
      const field = document.createElement('input');
      Object.assign(field, { type: 'hidden', name, value });
      submission.append(field);
    }
    submission.hidden = true;
    document.body.append(submission);
    try { HTMLFormElement.prototype.submit.call(submission); }
    finally { submission.remove(); }
    return { status: 'submitting', instruction: 'Take a fresh snapshot to confirm the result or read any validation errors.' };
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
    if (mode === 'login') return { status: 'login_required', site: location.origin, controls: login.controls(),
      instruction: 'Use a matching saved login only if the user asked to sign in. This result lists saved-login controls. For guest access, ask the user to check the visible options and continue in Chrome.' };
    if (mode === 'review_form') return { status: 'approval_required', ref: input.ref,
      instruction: 'This control submits a form. Use tab.submit with this ref to show the owner the reviewed fields and destination. Nothing was sent.' };
    if (mode === 'current_document') return { status: 'navigated', url };
    if (mode === 'link') {
      return navigate(url);
    }
    switch (command) {
      case 'tab.snapshot': return snapshot();
      case 'tab.screenshot': return { status: 'ok' };
      case 'tab.click':
        element.checked = mode === 'radio' || !element.checked;
        return { status: 'staged', ref: input.ref };
      case 'tab.fill': {
        if (element.type === 'date' && input.text && !/^\d{4}-\d{2}-\d{2}$/u.test(input.text)) {
          return { status: 'invalid_value', ref: input.ref, expected: 'YYYY-MM-DD' };
        }
        const previous = element.value;
        element.value = input.text;
        if (element.value === input.text) return { status: 'staged', ref: input.ref, accepted: true };
        element.value = previous;
        return { status: 'invalid_value', ref: input.ref, expected: element.type === 'date' ? 'YYYY-MM-DD (valid date)' : element.type };
      }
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
    inspect, perform, documentStop, randomHex, planSubmission, submitForm,
    inspectLogin(input) {
      const reason = documentStop();
      if (reason !== 'sign_in') return reason ? { reason } : { status: 'unavailable' };
      return login.inspect(input);
    },
    fillLogin: login.apply,
    clear() { ids = new WeakMap(); elements = new Map(); },
  };
}
