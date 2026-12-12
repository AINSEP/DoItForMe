import { sensitivity, webUrl } from './protocol.mjs';

export const chromeArgs = ['--claude-in-chrome-mcp'];
const reads = new Set(['tabs_context_mcp', 'read_page', 'get_page_text']);
const supported = new Set([...reads, 'tabs_create_mcp', 'tabs_close_mcp', 'navigate', 'computer', 'form_input', 'resize_window']);
const protectedStep = (value) => ['sign_in', 'captcha', 'payment'].includes(sensitivity(value));
const text = (result) => Array.isArray(result.content)
  ? result.content.filter((part) => part.type === 'text').map((part) => part.text).join('\n') : '';

function createdTab(result) {
  // Only a create receipt can confer ownership. Tab lists and page text are untrusted.
  const id = result.structuredContent?.tabId ?? Number(/\btab(?:\s+with)?(?:\s+id)?[: #]*(\d+)\b/iu.exec(text(result))?.[1]);
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

function permittedAction(name, args, refs) {
  if (name === 'resize_window') return true;
  if (name === 'form_input') return refs.has(args.ref);
  if (name !== 'computer' || args.coordinate || args.text || args.save_to_disk || args.modifiers) return false;
  if (['scroll', 'wait'].includes(args.action)) return true;
  return refs.has(args.ref) && ['left_click', 'right_click', 'double_click', 'triple_click', 'scroll_to', 'hover'].includes(args.action);
}

export function scheduledChrome(session, access, refuse) {
  const owned = new Map();
  let busy = false;
  function check(name, args) {
    if (access === 'none' || !supported.has(name)) return false;
    if (name === 'tabs_create_mcp') return true;
    if (name === 'tabs_context_mcp') return !args.createIfEmpty;
    const tab = owned.get(args.tabId);
    if (!tab) return false;
    if (reads.has(name) || name === 'tabs_close_mcp') return true;
    if (name === 'navigate') return (tab.blank || access === 'full') && webUrl(args.url) && !protectedStep(args.url);
    return access === 'full' && permittedAction(name, args, tab.refs);
  }
  function record(name, args, result) {
    if (name === 'tabs_create_mcp') {
      const id = createdTab(result);
      if (id) owned.set(id, { blank: true, refs: new Set() });
    }
    if (name === 'tabs_close_mcp') owned.delete(args.tabId);
    if (name !== 'read_page') return;
    const tab = owned.get(args.tabId);
    tab.refs.clear();
    const tree = text(result);
    if (protectedStep(tree)) return;
    for (const match of tree.matchAll(/\bref_\d+\b/gu)) tab.refs.add(match[0]);
  }
  return {
    listTools: async () => (await session.listTools()).filter(({ name }) => access !== 'none' && supported.has(name)),
    async callTool(request, options) {
      const { name, arguments: args } = request;
      if (busy || !check(name, args)) throw refuse();
      // Consume the single read-only navigation before awaiting I/O, even on timeout.
      busy = true;
      try {
        const tab = owned.get(args.tabId);
        if (tab && !reads.has(name)) { tab.blank = false; tab.refs.clear(); }
        const call = name === 'tabs_context_mcp' ? { name, arguments: { createIfEmpty: false } } : request;
        const result = await session.callTool(call, options);
        if (!result.isError) record(name, args, result);
        return result;
      } finally { busy = false; }
    },
    async close() {
      try {
        for (const tabId of owned.keys()) await session.callTool({ name: 'tabs_close_mcp', arguments: { tabId } }, { signal: AbortSignal.timeout(2000) });
      } finally { await session.close({}); }
    },
  };
}
