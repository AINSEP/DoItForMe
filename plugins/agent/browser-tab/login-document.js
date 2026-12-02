// The same private document operations run in an isolated world in each browser provider.
function createLoginDocument({ visible, actionable, reference, resolve, name }) {
  const usernamePattern = /(?:^|[\W_])(?:username|user|login|email|identifier|account)(?:$|[\W_])/iu;
  const unsafeForm = /\b(?:search|chat|compose|comment|message|register|reset|change|new password|payment|checkout)\b/iu;
  const candidate = (field) => field instanceof HTMLInputElement && visible(field) && actionable(field) && !field.readOnly;
  const currentPassword = (field) => candidate(field) && field.type === 'password' &&
    !field.autocomplete.split(/\s+/u).includes('new-password');
  const username = (field) => candidate(field) && ['text', 'email', 'tel'].includes(field.type) &&
    (field.autocomplete.split(/\s+/u).includes('username') || field.type === 'email' ||
      (!field.autocomplete && usernamePattern.test([field.name, field.id, name(field)].join(' '))));
  const submit = (button) => (button instanceof HTMLButtonElement || button instanceof HTMLInputElement) &&
    button.type === 'submit' && visible(button) && actionable(button);

  function loginForm(form, button) {
    if (!form || unsafeForm.test([form.id, form.className, form.getAttribute('aria-label'), form.action].join(' ').replace(/[_-]/gu, ' '))) return;
    const override = (attr, fallback) => button?.hasAttribute(attr) ? button.getAttribute(attr) : fallback;
    const action = webUrl(new URL(override('formaction', form.action) || location.href, document.baseURI).href);
    const method = override('formmethod', form.method).toLowerCase();
    const target = override('formtarget', form.target || document.querySelector('base[target]')?.target || '');
    if (action?.origin !== location.origin || method !== 'post' || (target && target !== '_self')) return;
    const fields = [...form.elements];
    const signInPage = sensitivity(location.pathname + ' ' + document.title) === 'sign_in';
    const usernameStep = signInPage && fields.some((field) => username(field) && field.autocomplete.split(/\s+/u).includes('username'));
    if (!fields.some(currentPassword) && !usernameStep) return;
    if (fields.some((field) => field.matches('input[autocomplete~="new-password"],input[autocomplete="one-time-code"],input[autocomplete^="cc-"]') && visible(field))) return;
    return action.href;
  }

  function inspect(input) {
    if (location.origin !== input.origin) return { status: 'origin_mismatch' };
    const user = input.usernameRef ? resolve(input.usernameRef) : undefined;
    const password = input.passwordRef ? resolve(input.passwordRef) : undefined;
    const button = input.submitRef ? resolve(input.submitRef) : undefined;
    if ((input.usernameRef && !username(user)) || (input.passwordRef && !currentPassword(password)) ||
        (input.submitRef && !submit(button))) return { status: 'unavailable' };
    const form = password?.form ?? user?.form;
    if (user && user.form !== form || button && button.form !== form) return { status: 'unavailable' };
    const action = loginForm(form, button);
    return action ? { status: 'ready', action, form, user, password, button } : { status: 'unavailable' };
  }

  function controls() {
    return [...document.querySelectorAll('input,button')].flatMap((field) => {
      const button = submit(field);
      if (!(button || currentPassword(field) || username(field)) || !loginForm(field.form, button ? field : undefined)) return [];
      return [{ ref: reference(field), role: button ? 'submit' : field.type === 'password' ? 'password' : 'username' }];
    }).slice(0, 120);
  }

  function apply(input, target, prior = target) {
    if (['form', 'user', 'password', 'button', 'action'].some((key) => target[key] !== prior[key])) return { status: 'unavailable' };
    const { user, password, button, form } = target;
    if ((user && typeof input.username !== 'string') || (password && typeof input.password !== 'string')) return { status: 'unavailable' };
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    if (user) set.call(user, input.username);
    if (password) set.call(password, input.password);
    if (user && user.value !== input.username || password && password.value !== input.password) return { status: 'unavailable' };
    for (const field of [user, password].filter(Boolean)) field.dispatchEvent(new Event('input', { bubbles: true }));
    if (!button) return { status: 'filled' };
    const fresh = inspect(input);
    if (fresh.status !== 'ready' || fresh.action !== target.action || fresh.form !== form || fresh.button !== button ||
        fresh.password !== password || (password && password.value !== input.password) || !form.checkValidity()) return { status: 'filled' };
    form.requestSubmit(button);
    return { status: 'submitted' };
  }

  return { controls, inspect, apply };
}
