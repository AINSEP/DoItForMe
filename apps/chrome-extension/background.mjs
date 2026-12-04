import { handoffs, maxScreenshotBase64, nativeHost, version, webUrl } from './protocol.mjs';

let shared;
let lastMessage = '';
const unavailable = { status: 'unavailable' };

function sendPage(grant, method, data = {}, documentId = grant.documentId) {
  if (!documentId) return Promise.resolve(unavailable);
  return chrome.tabs.sendMessage(grant.tabId, { ...data, method, channel: 'difm-tab-document', grant: grant.id }, { documentId })
    .catch(() => unavailable);
}

function setBadge(grant, text) {
  void chrome.action.setBadgeText({ tabId: grant.tabId, text }).catch(() => {});
}

function stop(grant, message = '') {
  if (shared !== grant) return;
  shared = undefined;
  lastMessage = message;
  grant.port.disconnect();
  setBadge(grant, '');
  void sendPage(grant, 'stop');
  if (grant.debugging) void chrome.debugger.detach({ tabId: grant.tabId }).catch(() => {});
}

function post(grant, message) {
  if (shared === grant) grant.port.postMessage(message);
}

function state(grant) {
  post(grant, { type: 'state', state: grant.reason ? 'paused' : 'active', reason: grant.reason });
  setBadge(grant, grant.reason ? 'PAUSE' : 'AI');
}

function eligible(tab, origin) {
  return !tab.incognito && !tab.discarded && webUrl(tab.url)?.origin === origin &&
    (!tab.pendingUrl || webUrl(tab.pendingUrl)?.origin === origin);
}

async function syncDocument(grant) {
  if (shared !== grant || !grant.approved) return false;
  const tab = await chrome.tabs.get(grant.tabId);
  if (shared !== grant || !eligible(tab, grant.origin) || tab.status !== 'complete') return false;
  const revision = grant.revision;
  const [injection] = await chrome.scripting.executeScript({ target: { tabId: grant.tabId }, files: ['content.js'] });
  if (!injection?.documentId || shared !== grant || revision !== grant.revision) return false;
  const result = await sendPage(grant, 'activate', { origin: grant.origin, reason: grant.reason }, injection.documentId);
  if (shared !== grant || revision !== grant.revision || result.status !== 'ok') {
    if (shared !== grant) void sendPage(grant, 'stop', {}, injection.documentId);
    return false;
  }
  grant.documentId = injection.documentId;
  return true;
}

async function capture(grant, documentId, result) {
  const target = { tabId: grant.tabId };
  const css = { target: { tabId: grant.tabId, documentIds: [documentId] }, files: ['screenshot.css'], origin: 'USER' };
  const before = await sendPage(grant, 'captureCheck', {}, documentId);
  if (before.reason) return { reason: before.reason };
  if (before.status !== 'ok' || shared !== grant) return { ...result, result: { ...result.result, screenshotStatus: 'Select the shared tab to capture a screenshot.' } };
  try {
    await chrome.debugger.attach(target, '1.3');
    grant.debugging = true;
    if (shared !== grant) return unavailable;
    await chrome.scripting.insertCSS(css);
    const masked = await sendPage(grant, 'prepareCapture', {}, documentId);
    if (masked.reason) return { reason: masked.reason };
    if (masked.status !== 'ok' || masked.url !== before.url || shared !== grant || grant.documentId !== documentId) return unavailable;
    const { data } = await chrome.debugger.sendCommand(target, 'Page.captureScreenshot', { format: 'jpeg', quality: 50, fromSurface: true });
    const after = await sendPage(grant, 'verifyCapture', {}, documentId);
    if (after.reason) return { reason: after.reason };
    if (after.status !== 'ok' || after.url !== before.url || shared !== grant || grant.documentId !== documentId) return unavailable;
    if (typeof data === 'string' && data.length <= maxScreenshotBase64) return { ...result, result: { ...result.result, screenshot: data } };
  } catch {
    // If another debugger holds the tab, accessible text is still available.
  } finally {
    await sendPage(grant, 'clearCapture', {}, documentId);
    await chrome.scripting.removeCSS(css).catch(() => {});
    if (grant.debugging) {
      grant.debugging = false;
      await chrome.debugger.detach(target).catch(() => {});
    }
  }
  if (shared !== grant || grant.documentId !== documentId) return unavailable;
  return { ...result, result: { ...result.result, screenshotStatus: 'Chrome could not capture this tab.' } };
}

async function handleRequest(grant, message) {
  if (!grant.approved) return unavailable;
  if (message.method === 'handoff' && Object.hasOwn(handoffs, message.reason)) {
    grant.reason = message.reason;
    grant.pausing = true;
    await sendPage(grant, 'pause', { reason: grant.reason });
    grant.pausing = false;
    state(grant);
    return { status: 'ok' };
  }
  if (grant.reason || !['probe', 'apply', 'loginProbe'].includes(message.method)) return unavailable;
  const tab = await chrome.tabs.get(grant.tabId);
  if (shared !== grant || !eligible(tab, grant.origin)) return unavailable;
  if (tab.status !== 'complete' || grant.navigating === grant.revision) return { status: 'loading' };
  if (!grant.documentId && !await syncDocument(grant)) return { status: 'loading' };
  const { documentId, revision } = grant;
  if (message.method === 'apply' && message.credentials) grant.filledLogin = true;
  const result = await sendPage(grant, message.method, { input: message.input, command: message.command,
    ticket: message.ticket, text: message.text, credentials: message.credentials, approved: message.approved }, documentId);
  if (shared !== grant) return unavailable;
  if (['navigating', 'submitting'].includes(result?.result?.status)) grant.navigating = revision;
  return !grant.filledLogin && result?.result?.status === 'ok' && ['tab.snapshot', 'tab.screenshot'].includes(result?.command) ? capture(grant, documentId, result) : result;
}

async function nativeMessage(grant, message) {
  if (shared !== grant) return;
  if (message?.type === 'approved' && !grant.approved) {
    grant.approved = true;
    if (await syncDocument(grant)) state(grant);
    else stop(grant, 'Chrome could not activate this tab. Open a regular HTTP or HTTPS page and try again.');
    return;
  }
  if (message?.type === 'denied') {
    stop(grant, message.message);
    return;
  }
  if (message?.type === 'request' && typeof message.id === 'string') {
    const result = await handleRequest(grant, message).catch(() => unavailable);
    post(grant, { type: 'result', id: message.id, result });
  }
}

function startShare(tab) {
  if (shared) return 'Stop the current share before sharing another tab.';
  const url = webUrl(tab.url);
  if (!url || !eligible(tab, url.origin) || tab.status !== 'complete') return 'Open a regular HTTP or HTTPS page and wait for it to load.';
  const port = chrome.runtime.connectNative(nativeHost);
  const grant = { port, tabId: tab.id, origin: url.origin, id: crypto.randomUUID(), revision: 0 };
  shared = grant;
  lastMessage = '';
  port.onDisconnect.addListener(() => {
    const error = chrome.runtime.lastError;
    stop(grant, error ? 'Could not connect to the app. Check native host registration and open Do It For Me.' : 'The app disconnected. Share the tab again to continue.');
  });
  port.onMessage.addListener((message) => {
    void nativeMessage(grant, message).catch(() => stop(grant, 'The Chrome share ended. Share this tab again to retry.'));
  });
  setBadge(grant, 'ASK');
  post(grant, { type: 'share', version, origin: grant.origin });
}

async function resume(grant, fromPopup) {
  if (shared !== grant || !grant.reason || grant.resuming || grant.pausing) return;
  grant.resuming = true;
  try {
    if (!grant.documentId && (!fromPopup || !await syncDocument(grant))) {
      return 'Return to the originally shared site and open this popup again. To use another site, stop and share it separately.';
    }
    const documentId = grant.documentId;
    const result = await sendPage(grant, 'resume', {}, documentId);
    if (shared !== grant || grant.documentId !== documentId) return 'The tab changed. Try Resume AI again.';
    if (result.status !== 'ok') return handoffs[result.reason] ?? 'The tab is unavailable. Return to the shared page and try again.';
    grant.reason = undefined;
    lastMessage = '';
    state(grant);
  } finally {
    grant.resuming = false;
  }
}

chrome.tabs.onRemoved.addListener((tabId) => { if (shared?.tabId === tabId) stop(shared); });
chrome.tabs.onReplaced.addListener((_added, removed) => { if (shared?.tabId === removed) stop(shared); });
chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  const grant = shared;
  if (grant?.tabId !== tabId) return;
  if (change.status === 'loading' || change.url || change.discarded) {
    grant.revision++;
    grant.documentId = undefined;
    if (!eligible(tab, grant.origin) && !grant.reason) {
      stop(grant, 'The tab left the shared site. Share it again to continue.');
      return;
    }
  }
  if ((change.status === 'complete' || change.url) && tab.status === 'complete' && eligible(tab, grant.origin) && grant.approved) {
    void syncDocument(grant).catch(() => {});
  }
});
chrome.debugger.onDetach.addListener(({ tabId }, reason) => {
  if (shared?.tabId === tabId && reason === 'canceled_by_user') stop(shared);
});

async function popup(message) {
  const [tab] = await chrome.tabs.query({ currentWindow: true, active: true });
  const grant = shared;
  let error;
  if (message.action === 'stop' && grant) stop(grant);
  if (message.action === 'share' && tab?.id === message.tabId && Number.isInteger(tab.id)) error = startShare(tab);
  if (message.action === 'resume' && grant && tab?.id === grant.tabId) error = await resume(grant, true);
  if (error) lastMessage = error;
  const url = webUrl(tab?.url);
  return {
    tabId: tab?.id, origin: url?.origin, canShare: !shared && !!url && eligible(tab, url.origin) && tab.status === 'complete',
    status: !shared ? 'idle' : !shared.approved ? 'approval' : shared.reason ? 'paused' : 'active',
    sharedOrigin: shared?.origin, isThisTab: shared?.tabId === tab?.id,
    canResume: !!shared?.reason && shared.tabId === tab?.id && url?.origin === shared.origin,
    instruction: handoffs[shared?.reason], message: error ?? lastMessage,
  };
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id) return;
  if (message?.channel === 'difm-tab-popup' && sender.url === chrome.runtime.getURL('popup.html')) {
    void popup(message).then(respond, () => respond({ status: 'idle', message: 'Chrome could not complete this request.' }));
    return true;
  }
  const grant = shared;
  if (message?.channel === 'difm-tab-banner' && grant && message.grant === grant.id && sender.frameId === 0 &&
      sender.tab?.id === grant.tabId && sender.documentId === grant.documentId) {
    if (message.action === 'stop') stop(grant);
    if (message.action === 'resume') void resume(grant, false).catch(() => {});
    respond({ ok: true });
  }
});
