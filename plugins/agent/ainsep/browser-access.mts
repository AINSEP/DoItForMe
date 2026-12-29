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

// Keep these three term lists aligned with @jini-ai/computer-use's policy.ts
// until they become a shared export.
const approvalTerms = [
  ['Delete', /\b(?:delete|erase|trash|bin|remove|discard|destroy|wipe|purge|shred|empty|clear|reset|overwrite|replace|uninstall|don[’']?t save)\b/iu],
  ['Spend money', /\b(?:pay|purchase|buy|checkout|check out|place (?:an? |your )?order|order now|subscribe|donate|upgrade|renew|top up|add funds|transfer|bid|rent)\b/iu],
  ['Send or publish', /\b(?:send|submit|publish|post|share|tweet|deploy|go live)\b/iu],
] as const;

const noApproval = /^(?:browser_(?:evaluate|type|fill_form|form_fill|press|keyboard|shortcuts|download|navigate|open|history|scroll|snapshot|read_page|page_text|find|element|extract|screenshot|wait|verify|hover|handoff|request_tab|release_tab|list_tabs)$|(?:browser_)?webmcp(?:_|$))/u;

function targetWords(value: unknown) {
  return typeof value === 'string'
    ? value.normalize('NFKC').replace(/([a-z])([A-Z])/gu, '$1 $2').replace(/[^\p{L}\p{N}’']+/gu, ' ')
    : '';
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function* treeNodes(nodes: unknown): Generator<unknown> {
  for (const node of list(nodes)) {
    yield node;
    yield* treeNodes(object(node)['children']);
  }
}

function* replyControls(name: string, reply: Record<string, unknown>): Generator<unknown> {
  switch (name) {
    case 'browser_snapshot':
      for (const frame of list(reply['frames'])) yield* list(object(frame)['elements']);
      break;
    case 'browser_read_page':
      yield* treeNodes(reply['tree']);
      for (const frame of list(reply['frames'])) yield* treeNodes(object(frame)['tree']);
      break;
    case 'browser_find':
      yield reply['best'];
      yield* list(reply['matches']);
      break;
    case 'browser_element':
      yield reply['element'];
      break;
    case 'browser_wait':
      yield reply;
      break;
  }
  yield* list(object(reply['changes'])['controls']);
}

function batchReplies(args: Record<string, unknown>, reply: Record<string, unknown>) {
  const steps = list(args['steps']);
  return list(reply['entries']).flatMap((value, index) => {
    const entry = object(value);
    const step = object(steps[index]);
    const name = step['name'];
    if (typeof name !== 'string' || name !== entry['name'] || name === 'browser_batch' || !entry['result']) return [];
    return [{ name, input: step['arguments'], result: entry['result'] }];
  });
}

type ControlArtifact = {
  name: string; args: Record<string, unknown>; bytes: number; text: string;
};

// Control receipts are bounded by the companion's tool-reply limits. Keep file reads
// scoped to completed JSON receipts from known calls, never to generic page files.
const maxControlArtifactBytes = 1024 * 1024;
const maxControlArtifacts = 32;
const artifactSources = new Set([
  'browser_snapshot', 'browser_read_page', 'browser_find', 'browser_element', 'browser_wait',
  'browser_click', 'browser_type', 'browser_select', 'browser_check', 'browser_press',
  'browser_drag', 'browser_upload', 'browser_hover', 'browser_pointer', 'browser_keyboard', 'browser_mouse',
]);

function controlFile(file: Record<string, unknown>) {
  const id = file['fileId'];
  const bytes = file['bytes'];
  if (file['mimeType'] !== 'application/json' || file['complete'] !== true) return;
  if (typeof id !== 'string' || typeof bytes !== 'number' || !Number.isSafeInteger(bytes) ||
    bytes <= 0 || bytes > maxControlArtifactBytes) return;
  return { id, bytes };
}

function controlArtifact(name: string, args: Record<string, unknown>, reply: Record<string, unknown>) {
  if (!artifactSources.has(name) || reply['omitted'] !== true) return;
  const file = controlFile(object(reply['file']));
  const tabId = args['tabId'] ?? reply['tabId'];
  if (!file || !Number.isSafeInteger(tabId)) return;
  return { id: file.id, artifact: { name, args: { ...args, tabId }, bytes: file.bytes, text: '' } };
}

function appendArtifactText(artifact: ControlArtifact, reply: Record<string, unknown>) {
  const offset = reply['offset'];
  const text = reply['text'];
  if (reply['format'] !== 'text' || typeof text !== 'string') return false;
  if (offset === 0) artifact.text = '';
  if (offset !== artifact.text.length || artifact.text.length + text.length > artifact.bytes) return false;
  artifact.text += text;
  return true;
}

function parseArtifact(text: string, bytes: number) {
  if (Buffer.byteLength(text) !== bytes) return;
  try { return object(JSON.parse(text)); }
  catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
  }
}

function mergeControls(elements: Map<unknown, Record<string, unknown>>, name: string, args: Record<string, unknown>, reply: Record<string, unknown>) {
  for (const node of replyControls(name, reply)) {
    if (!node) continue;
    const element = object(node);
    // Element reads return metadata, with the ref supplied only in the request.
    const ref = element['ref'] ?? (name === 'browser_element' ? args['ref'] : undefined);
    if (typeof ref === 'string') elements.set(ref, { ...elements.get(ref), ...element });
  }
}

function closesTab(name: string, args: Record<string, unknown>) {
  return name === 'browser_release_tab' || (name === 'browser_tab' && args['action'] === 'close');
}

function navigates(name: string) {
  return name === 'browser_navigate' || name === 'browser_history';
}

function openedSharedTab(name: string, args: Record<string, unknown>, reply: Record<string, unknown>) {
  if (name !== 'browser_open' && !(name === 'browser_tab' && args['action'] === 'open')) return;
  const tab = reply['tabId'];
  if (reply['opened'] === true && reply['shared'] === true && Number.isSafeInteger(tab)) return tab;
}

export function browserAccessPolicy(access?: Access) {
  const snapshots = new Map<unknown, Map<unknown, Record<string, unknown>>>();
  const lookupRefs = new Map<unknown, Map<unknown, Record<string, unknown>>>();
  const artifacts = new Map<string, ControlArtifact>();
  function actionTarget(name: string, input: unknown) {
    if (noApproval.test(name)) return;
    const args = object(input);
    const tab = args['tabId'];
    const ref = args['ref'];
    const elements = [snapshots.get(tab)?.get(ref), lookupRefs.get(tab)?.get(ref)];
    const targets = [...elements.flatMap((element) =>
      [element?.['accessibleName'], element?.['name'], element?.['label'], element?.['selector']]),
    args['accessibleName'], args['label'], args['selector']];
    const target = targets.find((value): value is string => approvalTerms.some(([, terms]) => terms.test(targetWords(value))));
    const action = approvalTerms.find(([, terms]) => terms.test(targetWords(target)))?.[0];
    if (target && action) return { target, action };
  }
  function approvalTarget(name: string, input: unknown) {
    const direct = actionTarget(name, input);
    const steps = object(input)['steps'];
    if (name !== 'browser_batch' || !Array.isArray(steps)) return direct;
    const targets = new Set<string>();
    let action = direct?.action;
    for (const step of steps) {
      const args = object(step);
      if (typeof args['name'] !== 'string') continue;
      const match = actionTarget(args['name'], args['arguments']);
      if (!match) continue;
      targets.add(match.target);
      if (!action || match.action === 'Delete') action = match.action;
    }
    if (direct) targets.add(direct.target);
    if (action) return { target: [...targets].join(', '), action };
  }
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
  function rememberControls(name: string, args: Record<string, unknown>, reply: Record<string, unknown>, delayed = false) {
    const tab = args['tabId'] ?? reply['tabId'];
    if (!Number.isSafeInteger(tab)) return;
    const snapshot = name === 'browser_snapshot' && !delayed;
    const store = snapshot ? snapshots : lookupRefs;
    // A cursor continues the current snapshot and earlier pages' refs remain usable.
    const fresh = snapshot && typeof args['cursor'] !== 'string';
    const elements = (fresh ? undefined : store.get(tab)) ?? new Map<unknown, Record<string, unknown>>();
    mergeControls(elements, name, args, reply);
    if (fresh || elements.size) store.set(tab, elements);
  }

  function rememberArtifact(name: string, args: Record<string, unknown>, reply: Record<string, unknown>) {
    const receipt = controlArtifact(name, args, reply);
    if (!receipt) return;
    if (artifacts.size >= maxControlArtifacts) {
      const oldest = artifacts.keys().next();
      if (!oldest.done) artifacts.delete(oldest.value);
    }
    artifacts.set(receipt.id, receipt.artifact);
  }

  function readArtifact(args: Record<string, unknown>, reply: Record<string, unknown>) {
    const id = args['fileId'];
    if (args['action'] !== 'read' || typeof id !== 'string' || reply['id'] !== id) return;
    const artifact = artifacts.get(id);
    if (!artifact || !appendArtifactText(artifact, reply) || reply['nextOffset'] !== undefined) return;
    const result = parseArtifact(artifact.text, artifact.bytes);
    if (result) rememberControls(artifact.name, artifact.args, result, true);
    artifact.text = '';
  }

  function recordReply(name: string, args: Record<string, unknown>, reply: Record<string, unknown>) {
    if (name === 'browser_artifact') return readArtifact(args, reply);
    if (name === 'browser_chat_inbox') {
      for (const value of list(reply['messages'])) {
        const message = object(value);
        rememberControls('browser_element', {}, message);
      }
      return;
    }
    rememberArtifact(name, args, reply);
    rememberControls(name, args, reply);
  }

  function forgetTab(tab: unknown) {
    snapshots.delete(tab);
    lookupRefs.delete(tab);
    for (const [id, artifact] of artifacts) {
      if (artifact.args['tabId'] === tab) artifacts.delete(id);
    }
  }

  function updateProfile(name: string, reply: Record<string, unknown>) {
    if (name === 'list_connected_browsers' || name === 'select_browser' || name === 'switch_browser') {
      const selected = name === 'list_connected_browsers' ? object(reply['selected']) : reply;
      if (typeof selected['browser'] === 'string' && typeof selected['profile'] === 'string') {
        const next = 'ainsep:' + JSON.stringify([selected['browser'], selected['profile']]);
        if (profile !== next) { opened.clear(); snapshots.clear(); lookupRefs.clear(); artifacts.clear(); }
        profile = next;
      }
    }
  }

  function succeeded(name: string, input: unknown, result: unknown) {
    const args = object(input);
    const reply = object(result);
    if (name === 'browser_batch') {
      for (const step of batchReplies(args, reply)) succeeded(step.name, step.input, step.result);
      return;
    }
    updateProfile(name, reply);
    const tab = args['tabId'] ?? reply['tabId'];
    if (navigates(name) || closesTab(name, args)) forgetTab(tab);
    if (!access) recordReply(name, args, reply);
    updateOpened(name, args, reply, tab);
  }

  function updateOpened(name: string, args: Record<string, unknown>, reply: Record<string, unknown>, tab: unknown) {
    if (name === 'browser_snapshot' && opened.has(tab)) opened.set(tab, ordinaryRefs(reply));
    if (controls.has(name) || navigates(name)) opened.get(tab)?.clear();
    const shared = openedSharedTab(name, args, reply);
    if (shared !== undefined) opened.set(shared, new Set());
    if (closesTab(name, args)) opened.delete(tab);
  }
  return { visible, allows, succeeded, approvalTarget, profile: () => profile };
}
