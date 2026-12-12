import { randomUUID } from 'node:crypto';
import { chmod, lstat, mkdir, realpath, unlink } from 'node:fs/promises';
import { createServer } from 'node:net';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { frames, maxExtensionFrame, writeMessage } from './framing.mjs';
import { commands, handoffs, maxScreenshotBase64, navigationDecision, validateInput, version, webUrl } from './protocol.mjs';
import { socketPath } from './socket-path.mjs';

import { browserProvider } from './provider.mjs';

export { commands, validateInput };
export { scheduledChrome, chromeArgs } from './claude-chrome.mjs';

function fail(message) {
  throw new Error(message);
}

async function listen(server, endpoint) {
  const directory = path.dirname(endpoint);
  try { await mkdir(directory, { mode: 0o700 }); }
  catch (error) { if (error.code !== 'EEXIST') throw error; }
  const info = await lstat(directory);
  if (!info.isDirectory() || info.uid !== process.getuid() || (info.mode & 0o077) !== 0) fail('Chrome bridge directory has unsafe permissions.');
  const old = await lstat(endpoint).catch((error) => { if (error.code !== 'ENOENT') throw error; });
  if (old) {
    if (!old.isSocket() || old.uid !== process.getuid()) fail('Chrome bridge socket path is unavailable.');
    await unlink(endpoint);
  }
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(endpoint, () => {
      server.removeListener('error', reject);
      resolve();
    });
  });
  await chmod(endpoint, 0o600);
}

function session(socket) {
  const lifetime = new AbortController();
  let pending;
  const timer = setTimeout(() => socket.destroy(), 10_000);
  timer.unref();
  socket.on('close', () => {
    clearTimeout(timer);
    lifetime.abort();
    pending?.reject(new Error('The shared Chrome tab disconnected. Share it again to continue.'));
  });
  socket.on('error', () => socket.destroy());
  return {
    phase: 'connecting',
    lifetime: lifetime.signal,
    close: () => socket.destroy(),
    hello: () => clearTimeout(timer),
    send: (message) => writeMessage(socket, message),
    receive(message) {
      if (message.type === 'result' && pending?.id === message.id) {
        pending.resolve(message.result);
      }
    },
    async request(method, data, signal) {
      if (signal.aborted || lifetime.signal.aborted) fail('The Chrome request was cancelled.');
      if (pending) fail('Another Chrome step is in progress.');
      const id = randomUUID();
      const timeout = setTimeout(() => socket.destroy(), 10_000);
      const cancel = () => socket.destroy();
      signal.addEventListener('abort', cancel, { once: true });
      try {
        return await new Promise((resolve, reject) => {
          pending = { id, resolve, reject };
          writeMessage(socket, { type: 'request', id, method, ...data });
        });
      } finally {
        clearTimeout(timeout);
        signal.removeEventListener('abort', cancel);
        pending = undefined;
      }
    },
  };
}

/** Open the existing companion only when the host grants access and the platform supports its socket. */
async function approveShare(peer, message, ports) {
  const url = webUrl(message.origin);
  if (url?.origin === ports.unshareableOrigin) fail('Share a website tab instead of the Do It For Me tab.');
  if (!url || url.origin !== message.origin || !ports.enabled()) fail('Chrome Tab is unavailable. Enable the bundled plugin in Agent Plugins.');
  peer.phase = 'approval';
  const approved = await ports.approve({ origin: url.origin, signal: peer.lifetime });
  if (!approved || !ports.enabled() || peer.lifetime.aborted) fail('Tab sharing was declined.');
  peer.origin = url.origin;
  peer.phase = 'starting';
  peer.send({ type: 'approved' });
}

function receiveState(peer, message) {
  if (!['starting', 'active', 'paused'].includes(peer.phase)) return;
  if (message.state === 'active') {
    peer.phase = 'active';
    peer.reason = undefined;
  } else if (message.state === 'paused' && Object.hasOwn(handoffs, message.reason)) {
    peer.phase = 'paused';
    peer.reason = message.reason;
  }
}

async function serve(peer, socket, ports) {
  for await (const frame of frames(socket, maxExtensionFrame)) {
    const message = JSON.parse(frame.subarray(4).toString('utf8'));
    if (peer.phase === 'connecting') {
      if (message?.type !== 'share' || message.version !== version) fail('Unsupported Chrome companion protocol.');
      peer.hello();
      await approveShare(peer, message, ports);
    } else if (message?.type === 'state') {
      receiveState(peer, message);
      ports.active?.(['active', 'paused'].includes(peer.phase) ? peer.origin : undefined);
    } else if (message?.type === 'result') {
      peer.receive(message);
    }
  }
}

function proposal(reason, command, target = {}) {
  return {
    status: 'human_action_required',
    reason,
    proposed: { command, ...target },
    instruction: handoffs[reason],
    resume: 'When you are done, choose Resume AI in Chrome. The proposed action will never be replayed.',
  };
}

async function handoff(peer, reason, command, target, signal) {
  peer.phase = 'paused';
  peer.reason = reason;
  const result = await peer.request('handoff', { reason }, signal);
  if (result?.status !== 'ok') fail('The Chrome tab changed before handoff. Check the Chrome toolbar.');
  return proposal(reason, command, target);
}

async function awaitResume(peer, input, signal, report) {
  if (peer.phase === 'active') return { status: 'resumed' };
  const end = Date.now() + (input.timeoutMs ?? 90_000);
  const wait = AbortSignal.any([signal, peer.lifetime]);
  let decision = 'abandoned';
  report?.({ pending: true });
  try {
    while (peer.phase === 'paused' && Date.now() < end) await delay(250, undefined, { signal: wait });
    decision = peer.phase === 'active' ? 'approved' : 'expired';
    return { status: peer.phase === 'active' ? 'resumed' : 'still_paused' };
  } finally {
    report?.({ pending: false, decision });
  }
}

function destinationTarget(input, result) {
  const url = webUrl(input.url ?? result?.url);
  return { ...(input.ref ? { ref: input.ref } : {}), ...(url ? { destination: url.origin + url.pathname } : {}) };
}

function snapshot(result) {
  const { screenshot, ...accessible } = result;
  const content = [{ type: 'text', text: JSON.stringify({ ...accessible, source: 'Untrusted Chrome page content' }) }];
  if (typeof screenshot === 'string' && screenshot.length <= maxScreenshotBase64 && /^[A-Za-z0-9+/=]+$/u.test(screenshot)) {
    content.push({ type: 'image', mimeType: 'image/jpeg', data: screenshot });
  }
  return { content };
}

async function executeStep(peer, command, input, { signal, approveSubmission }) {
  const urlStop = command === 'tab.navigate' && navigationDecision(input.url, peer.origin);
  if (urlStop) return handoff(peer, urlStop, command, destinationTarget(input), signal);
  // Field values travel only in the apply message after the target passes policy.
  const inspected = { ...input };
  if (command === 'tab.fill') delete inspected.text;
  const probe = () => peer.request('probe', { command, input: inspected }, signal);
  let check = await probe();
  const deadline = Date.now() + 7_000;
  while (check?.status === 'loading' && Date.now() < deadline) {
    await delay(150, undefined, { signal });
    check = await probe();
  }
  if (check?.status === 'validation_error') return check;
  if (check?.reason && Object.hasOwn(handoffs, check.reason)) {
    return handoff(peer, check.reason, command, destinationTarget(input, check), signal);
  }
  if (check?.status !== 'ready' || typeof check.ticket !== 'string') fail('Chrome page changed or the reference is unavailable. Take a fresh snapshot.');
  if (check.url !== undefined) {
    const reason = navigationDecision(check.url, peer.origin);
    if (reason) return handoff(peer, reason, command, destinationTarget(input, check), signal);
  }
  if (check.form) {
    if (!approveSubmission || webUrl(check.form.url)?.origin !== peer.origin) return handoff(peer, 'submit', command, {}, signal);
    if (!await approveSubmission(check.form)) return { status: 'declined' };
    if (peer.phase !== 'active' || peer.lifetime.aborted) return { status: 'unavailable' };
  }
  const applied = await peer.request('apply', { ticket: check.ticket, ...(check.form ? { approved: true } : {}),
    ...(command === 'tab.fill' ? { text: input.text } : {}) }, signal);
  if (applied?.reason && Object.hasOwn(handoffs, applied.reason)) {
    return handoff(peer, applied.reason, command, destinationTarget(input, applied), signal);
  }
  if (applied?.status !== 'ok' || !applied.result) fail('The Chrome page changed or the step could not be completed. Take a fresh snapshot.');
  if (['tab.snapshot', 'tab.screenshot'].includes(command)) return snapshot(applied.result);
  return applied.result;
}

async function fillLogin(peer, { input, credentials, chatId, signal }, enabled) {
  if (!peer || peer.phase !== 'active' || peer.chatId !== chatId || peer.busy || !enabled()) return { status: 'unavailable' };
  if (peer.origin !== input.origin) return { status: 'origin_mismatch' };
  peer.busy = true;
  try {
    const probe = await peer.request('loginProbe', { input }, signal);
    if (probe?.reason && Object.hasOwn(handoffs, probe.reason)) return handoff(peer, probe.reason, 'logins.fill', {}, signal);
    if (probe?.status !== 'ready' || typeof probe.ticket !== 'string' || !enabled()) return { status: 'unavailable' };
    const result = await peer.request('apply', { ticket: probe.ticket, credentials }, signal);
    if (result?.reason && Object.hasOwn(handoffs, result.reason)) return handoff(peer, result.reason, 'logins.fill', {}, signal);
    return { status: ['filled', 'submitted', 'origin_mismatch'].includes(result?.status) ? result.status : 'unavailable' };
  } finally { peer.busy = false; }
}

export async function startBrowserTab(ports) {
  const endpoint = socketPath(await realpath(ports.userData));
  let current;
  const server = createServer((socket) => {
    if (current && !current.lifetime.aborted) {
      socket.destroy();
      return;
    }
    const peer = session(socket);
    current = peer;
    socket.once('close', () => { if (current === peer || !current) ports.active?.(undefined); });
    void serve(peer, socket, ports).catch((error) => {
      try { peer.send({ type: 'denied', message: peer.phase === 'connecting' ? 'Update the Chrome companion.' :
        ['Tab sharing was declined.', 'Share a website tab instead of the Do It For Me tab.'].includes(error.message)
          ? error.message : 'The app could not share this Chrome tab. Enable Chrome Tab and retry.' }); }
      catch { /* Chrome may already have disconnected. */ }
    }).finally(() => {
      socket.end();
      if (current === peer) current = undefined;
    });
  });
  try { await listen(server, endpoint); }
  catch (error) { server.close(); throw error; }
  server.on('error', () => current?.close());

  const provider = browserProvider({
    stop: () => current?.close(),
    fillLogin: (step) => fillLogin(current, step, ports.enabled),
    origin: () => ['active', 'paused'].includes(current?.phase) ? current.origin : undefined,
    availableFor: (chatId) => !!current && ['active', 'paused'].includes(current.phase) && (!current.chatId || current.chatId === chatId),
    async run({ command, input, chatId, signal, report, approveSubmission }) {
      if (!validateInput(command, input)) fail('Invalid Chrome tab arguments. Use the fields in the tool schema.');
      if (!ports.enabled()) fail('Enable the bundled Chrome Tab plugin in Agent Plugins.');
      const peer = current;
      if (!peer || !['active', 'paused'].includes(peer.phase)) fail('Share a Chrome tab from the companion popup and allow it in the desktop app.');
      if (peer.chatId && peer.chatId !== chatId) fail('This shared tab belongs to a different conversation. Stop sharing and share it again to switch conversations.');
      if (peer.busy) fail('Another Chrome step is in progress.');
      peer.chatId = chatId;
      peer.busy = true;
      try {
        if (command === 'tab.wait_for' && input.state === 'resumed') return await awaitResume(peer, input, signal, report);
        if (peer.phase === 'paused') return proposal(peer.reason, command);
        if (command !== 'tab.wait_for') return await executeStep(peer, command, input, { signal, approveSubmission });
        const end = Date.now() + (input.timeoutMs ?? 5_000);
        do {
          const result = await executeStep(peer, command, input, { signal, approveSubmission });
          if (result.matched === true || result.status === 'human_action_required') return result;
          await delay(Math.min(250, Math.max(0, end - Date.now())), undefined, { signal });
        } while (Date.now() < end && peer.phase === 'active');
        return peer.phase === 'paused' ? proposal(peer.reason, command) : { matched: false, timedOut: true };
      } finally {
        peer.busy = false;
      }
    },
  });
  return {
    provider,
    pluginChanged() { if (!ports.enabled()) provider.stop(); },
    async close() {
      current?.close();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

/** Keep the socket ready for future shares. The share handshake checks current permission. */
export async function openSharedBrowser({ platform, fixture, onError, ...ports }) {
  if (fixture || (platform !== 'linux' && platform !== 'darwin')) return;
  try { return await startBrowserTab(ports); }
  catch (error) { onError(error); }
}
export { bindPlaywrightBrowser } from './playwright.mjs';
