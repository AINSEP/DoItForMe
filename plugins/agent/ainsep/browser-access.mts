type Access = 'read-only' | 'full' | 'none';

const session = new Set(['list_connected_browsers', 'select_browser', 'switch_browser', 'browser_open', 'browser_list_tabs']);
const pageReads = new Set(['browser_snapshot', 'browser_page_text', 'browser_read_page']);
const full = new Set(['browser_find', 'browser_element', 'browser_extract', 'browser_wait', 'browser_verify', 'browser_screenshot',
  'browser_click', 'browser_type', 'browser_select', 'browser_check', 'browser_fill_form', 'browser_form_fill',
  'browser_navigate', 'browser_history', 'browser_scroll', 'browser_download', 'browser_pdf', 'browser_hover',
  'browser_press', 'browser_resize', 'browser_diagnostics', 'browser_upload', 'browser_list_attachments',
  'browser_drag', 'browser_handoff', 'browser_page_metrics', 'browser_release_tab']);

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}

const controls = new Set(['browser_click', 'browser_type', 'browser_select', 'browser_check', 'browser_press',
  'browser_drag', 'browser_upload', 'browser_fill_form', 'browser_form_fill']);
const humanOnly = /\b(?:password|passkey|sign ?in|log ?in|oauth|sso|captcha|verification code|one time code|2fa|pay|payment|checkout|buy|purchase|place order|credit card|debit card|cvv|iniciar sesión|contraseña|pagar)\b/iu;

function protectedTarget(value: unknown) {
  const words = JSON.stringify(value ?? '').normalize('NFKC').replace(/([a-z])([A-Z])/gu, '$1 $2').replace(/[^\p{L}\p{N}]+/gu, ' ');
  return humanOnly.test(words);
}

function ordinaryRefs(reply: Record<string, unknown>) {
  const refs = new Set<unknown>();
  for (const item of Array.isArray(reply['frames']) ? reply['frames'] : []) {
    const frame = object(item);
    if (protectedTarget([frame['url'], frame['title']])) continue;
    for (const element of Array.isArray(frame['elements']) ? frame['elements'] : []) {
      const ref = object(element)['ref'];
      if (typeof ref === 'string' && !protectedTarget(element)) refs.add(ref);
    }
  }
  return refs;
}

// Unattended input needs an inspected control. Selectors, raw key streams and
// scripts could target a login or payment field without a checked reference.
function ordinaryControl(args: Record<string, unknown>, refs?: Set<unknown>) {
  if (!refs || args['selector'] || args['paths'] || protectedTarget(args['label'])) return false;
  if (Array.isArray(args['fields'])) return args['fields'].every((field) => refs.has(object(field)['ref']));
  return refs.has(args['ref']) && (!args['targetRef'] || refs.has(args['targetRef']));
}

export function browserAccessPolicy(access?: Access) {
  const opened = new Map<unknown, Set<unknown>>();
  let profile: string | undefined;
  const visible = (name: string) => access === undefined || (access !== 'none' &&
    (session.has(name) || pageReads.has(name) || name === 'browser_tab' || (access === 'full' && full.has(name))));
  function allows(name: string, input: unknown) {
    if (!access) return true;
    if (!visible(name)) return false;
    const args = object(input);
    if (name === 'select_browser' || name === 'switch_browser') return ['chrome', 'chromium', 'chrome-for-testing'].includes(String(args['browser']));
    if (args['url'] && protectedTarget(args['url'])) return false;
    if (session.has(name)) return true;
    if (!opened.has(args['tabId'])) return false;
    if (controls.has(name)) return ordinaryControl(args, opened.get(args['tabId']));
    if (name === 'browser_tab') return access === 'full' || args['action'] === 'close';
    return true;
  }
  function succeeded(name: string, input: unknown, result: unknown) {
    const args = object(input);
    const reply = object(result);
    if (name === 'list_connected_browsers' || name === 'select_browser' || name === 'switch_browser') {
      const selected = name === 'list_connected_browsers' ? object(reply['selected']) : reply;
      if (typeof selected['browser'] === 'string' && typeof selected['profile'] === 'string') {
        const next = 'ainsep:' + JSON.stringify([selected['browser'], selected['profile']]);
        if (profile !== next) opened.clear();
        profile = next;
      }
    }
    const tab = args['tabId'];
    if (name === 'browser_snapshot' && opened.has(tab)) opened.set(tab, ordinaryRefs(reply));
    if (controls.has(name) || name === 'browser_navigate' || name === 'browser_history') opened.get(tab)?.clear();
    if (name === 'browser_open' || (name === 'browser_tab' && args['action'] === 'open')) {
      if (reply['opened'] === true && Number.isSafeInteger(reply['tabId']) && reply['shared'] === true) opened.set(reply['tabId'], new Set());
    } else if (name === 'browser_release_tab' || (name === 'browser_tab' && args['action'] === 'close')) {
      opened.delete(args['tabId']);
    }
  }
  return { visible, allows, succeeded, profile: () => profile };
}
