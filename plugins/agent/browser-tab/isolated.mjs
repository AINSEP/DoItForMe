import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { browserProvider } from './provider.mjs';
import { handoffs, maxScreenshotBase64, navigationDecision, webUrl } from './protocol.mjs';
import { isolatedEnv, python } from './isolated-runtime.mjs';

function startWorker(runtime, profile, banner) {
  const env = Object.fromEntries(['PATH', 'SYSTEMROOT', 'WINDIR', 'TMP', 'TEMP', 'TMPDIR', 'LANG', 'DISPLAY', 'WAYLAND_DISPLAY', 'XAUTHORITY']
    .map((key) => [key, process.env[key]]));
  const child = spawn(python(runtime), [fileURLToPath(new URL('./isolated-worker.py', import.meta.url)), profile, banner], {
    env: { ...env, ...isolatedEnv(runtime) }, cwd: profile, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true,
  });
  const lines = createInterface({ input: child.stdout });
  let waiter;
  let next = 0;
  let stopping = false;
  let starting = true;
  let killTimer;
  function stop() {
    if (stopping) return;
    stopping = true;
    child.stdin.end();
    waiter?.reject(new Error('Isolated browsing stopped.'));
    if (process.platform !== 'win32') child.kill('SIGTERM');
    killTimer = setTimeout(() => child.kill('SIGKILL'), 6_000);
    killTimer.unref();
  }
  const closed = new Promise((resolve) => child.once('close', resolve)).then(() => {
    clearTimeout(killTimer);
    return rm(profile, { recursive: true, force: true, maxRetries: 3 });
  });
  child.on('error', stop);
  child.stdin.on('error', stop);
  lines.on('close', stop);
  lines.on('line', (line) => {
    if (line.length > 1_200_000) return stop();
    try {
      const { id, result, error, event } = JSON.parse(line);
      if (event === 'closed') return stop();
      if (waiter?.id !== id) return;
      starting = false;
      if (error) waiter.reject(new Error(error));
      else waiter.resolve(result);
    } catch { stop(); }
  });
  return { stop, closed, async call(command, input, signal) {
    signal.throwIfAborted();
    if (stopping || waiter) throw new Error('Isolated browser is unavailable or busy.');
    const lifetime = AbortSignal.any([signal, AbortSignal.timeout(starting ? 108_000 : 26_000)]);
    const cancel = () => {
      waiter?.reject(signal.aborted ? signal.reason : new Error(starting
        ? 'The isolated browser took too long to start. Retry tab.navigate or check the optional runtime in Settings.'
        : 'The isolated browser step timed out. Open a fresh visit and check the current page.'));
      stop();
    };
    lifetime.addEventListener('abort', cancel, { once: true });
    try {
      return await new Promise((resolve, reject) => {
        const id = ++next;
        waiter = { id, resolve, reject };
        child.stdin.write(JSON.stringify({ id, command, input }) + '\n');
      });
    } finally {
      waiter = undefined;
      lifetime.removeEventListener('abort', cancel);
    }
  } };
}

function browserResult(command, result) {
  if (!['tab.snapshot', 'tab.screenshot'].includes(command)) return result;
  const { screenshot, ...page } = result;
  const content = [{ type: 'text', text: JSON.stringify({ ...page, source: 'Untrusted isolated browser page content' }) }];
  if (typeof screenshot === 'string' && screenshot.length <= maxScreenshotBase64 && /^[A-Za-z0-9+/=]+$/u.test(screenshot)) {
    content.push({ type: 'image', mimeType: 'image/jpeg', data: screenshot });
  }
  return { content };
}

export function createIsolatedBrowser({ runtime, userData, allowed, active, banner }) {
  let worker;
  let opening;
  let site;
  let busy = false;
  let idle;
  const finish = (session) => {
    if (worker !== session) return;
    worker = undefined;
    site = undefined;
    active(false);
  };
  const stop = () => {
    clearTimeout(idle);
    opening?.abort();
    const session = worker;
    if (session) {
      active(false);
      site = undefined;
      session.stop();
    }
  };
  async function open(chatId, signal) {
    if (worker) {
      if (worker.chatId !== chatId) throw new Error('Stop the isolated browser before using it from another conversation.');
      return worker;
    }
    if (opening) throw new Error('The isolated browser is starting.');
    const controller = new AbortController();
    opening = controller;
    try {
      const profile = await mkdtemp(path.join(userData, 'isolated-browser-'));
      if (signal.aborted || controller.signal.aborted) {
        await rm(profile, { recursive: true, force: true });
        throw new Error('Isolated browsing stopped.');
      }
      const process = startWorker(runtime, profile, banner());
      const session = { ...process, chatId };
      worker = session;
      void process.closed.then(() => finish(session), () => finish(session));
      active(true);
      return session;
    } finally { opening = undefined; }
  }
  const handoff = (reason, command) => {
    stop();
    return { status: 'human_action_required', reason, proposed: { command },
      instruction: handoffs[reason]?.replace(/Chrome/gu, 'your browser'), resume: 'The isolated session stopped. Start a new visit after the manual step.' };
  };
  async function run({ command, input, chatId, signal, approveSubmission }) {
    const destination = command === 'tab.navigate' ? webUrl(input.url) : null;
    if (command === 'tab.navigate') {
      const reason = navigationDecision(input.url, destination?.origin);
      if (reason) return handoff(reason, command);
      if (!allowed(destination.origin)) throw new Error('Allow this site for isolated browsing first.');
    }
    if (!destination && !worker) return { status: 'navigate_first' };
    if (site && !allowed(site)) return handoff('navigation', command);
    if (command === 'tab.wait_for' && input.state === 'resumed') return { status: worker ? 'resumed' : 'stopped' };
    const session = await open(chatId, signal);
    if (command === 'tab.submit') {
      const plan = await session.call('form.plan', input, signal);
      if (plan.reason) return handoff(plan.reason, command);
      if (plan.status !== 'ready') return { ...plan, instruction: 'Take a fresh snapshot and check the submit button and required fields.' };
      if (webUrl(plan.url)?.origin !== site || !approveSubmission) return handoff('submit', command);
      if (!await approveSubmission({ url: plan.url, label: plan.label, fields: plan.fields })) return { status: 'declined' };
      if (!site || !allowed(site)) return handoff('navigation', command);
      const result = await session.call('form.submit', { ref: input.ref, approved: plan }, signal);
      return result.reason ? handoff(result.reason, command) : result;
    }
    const end = Date.now() + (input.timeoutMs ?? 5_000);
    do {
      const result = await session.call(command, destination ? { url: destination.href } : input, signal);
      if (result.reason === 'captcha' || result.reason === 'two_factor') return { status: 'human_action_required', reason: result.reason,
        instruction: 'Continue verification in the separate browser window.' };
      if (result.reason) return handoff(result.reason, command);
      if (destination && result.status === 'navigated') site = destination.origin;
      if (command !== 'tab.wait_for' || result.matched) return browserResult(command, result);
      await delay(250, undefined, { signal });
    } while (Date.now() < end);
    return { matched: false, timedOut: true };
  }
  async function fillLogin({ input, credentials, chatId, signal }) {
    if (busy || !worker || worker.chatId !== chatId || !allowed(input.origin)) return { status: 'unavailable' };
    if (site !== input.origin) return { status: 'origin_mismatch' };
    busy = true;
    clearTimeout(idle);
    try {
      const result = await worker.call('login.fill', {
        ...input, sensitiveData: { difm_account: credentials.username ?? '', difm_password: credentials.password ?? '' },
      }, signal);
      if (result.reason) {
        if (result.reason === 'captcha' || result.reason === 'two_factor') {
          return { status: 'human_action_required', reason: result.reason,
            instruction: 'Continue verification in the separate browser window.' };
        }
        return { status: 'unavailable' };
      }
      return { status: ['filled', 'submitted', 'origin_mismatch'].includes(result.status) ? result.status : 'unavailable' };
    } finally {
      busy = false;
      if (worker) { idle = setTimeout(stop, 300_000); idle.unref(); }
    }
  }

  const provider = browserProvider({ origin: () => site, stop, fillLogin, async run(step) {
    if (busy) throw new Error('Another isolated browser step is in progress.');
    clearTimeout(idle);
    busy = true;
    try { return await run(step); }
    finally {
      busy = false;
      if (worker) { idle = setTimeout(stop, 300_000); idle.unref(); }
    }
  } });
  return { provider, async close() { stop(); await worker?.closed; } };
}
