type Access = 'read-only' | 'full' | 'none';

const session = new Set(['list_connected_browsers', 'select_browser', 'switch_browser', 'browser_open', 'browser_list_tabs']);
const pageReads = new Set(['browser_snapshot', 'browser_page_text', 'browser_read_page']);
const full = new Set(['browser_find', 'browser_element', 'browser_extract', 'browser_wait', 'browser_verify', 'browser_screenshot',
  'browser_click', 'browser_type', 'browser_select', 'browser_check', 'browser_fill_form', 'browser_form_fill',
  'browser_navigate', 'browser_history', 'browser_scroll', 'browser_download', 'browser_pdf', 'browser_hover',
  'browser_drag', 'browser_handoff', 'browser_page_metrics', 'browser_release_tab']);

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}

export function browserAccessPolicy(access?: Access) {
  const opened = new Set<unknown>();
  let profile: string | undefined;
  const visible = (name: string) => access === undefined || (access !== 'none' &&
    (session.has(name) || pageReads.has(name) || name === 'browser_tab' || (access === 'full' && full.has(name))));
  function allows(name: string, input: unknown) {
    if (!access) return true;
    if (!visible(name)) return false;
    const args = object(input);
    if (name === 'select_browser' || name === 'switch_browser') return ['chrome', 'chromium', 'chrome-for-testing'].includes(String(args['browser']));
    if (session.has(name)) return true;
    if (!opened.has(args['tabId'])) return false;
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
    if (name === 'browser_open' || (name === 'browser_tab' && args['action'] === 'open')) {
      if (Number.isSafeInteger(reply['tabId']) && reply['shared'] === true) opened.add(reply['tabId']);
    } else if (name === 'browser_release_tab' || (name === 'browser_tab' && args['action'] === 'close')) {
      opened.delete(args['tabId']);
    }
  }
  return { visible, allows, succeeded, profile: () => profile };
}
