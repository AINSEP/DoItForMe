const site = document.getElementById('site');
const status = document.getElementById('status');
const message = document.getElementById('message');
const share = document.getElementById('share');
const resume = document.getElementById('resume');
const stop = document.getElementById('stop');
let tabId;
let busy = false;
let revision = 0;

async function update(action = 'status') {
  if (busy) return;
  const request = ++revision;
  const acting = action !== 'status';
  if (acting) {
    busy = true;
    for (const button of [share, resume, stop]) button.disabled = true;
  }
  try {
    const response = await chrome.runtime.sendMessage({ channel: 'difm-tab-popup', action, tabId });
    if (request !== revision) return;
    const { origin, sharedOrigin, isThisTab, canShare, canResume, instruction } = response;
    tabId = response.tabId;
    site.textContent = sharedOrigin ?? origin ?? 'No website selected';
    status.textContent = {
      idle: canShare ? 'Share this tab to let Do It For Me read and interact with the page.' : 'Open a supported website to share it.',
      approval: 'Allow this share in the Do It For Me desktop app.',
      active: isThisTab ? 'AI is controlling this tab.' : 'AI is controlling the other shared tab.',
      paused: instruction ?? 'AI is paused.',
    }[response.status];
    message.textContent = response.message ?? '';
    message.hidden = !message.textContent;
    share.hidden = !canShare;
    resume.hidden = !canResume;
    stop.hidden = response.status === 'idle';
  } catch {
    if (request !== revision) return;
    message.textContent = 'Chrome Companion is unavailable. Reopen this popup and try again.';
    message.hidden = false;
  } finally {
    if (acting) {
      for (const button of [share, resume, stop]) button.disabled = false;
      busy = false;
    }
  }
}

share.addEventListener('click', () => void update('share'));
resume.addEventListener('click', () => void update('resume'));
stop.addEventListener('click', () => void update('stop'));
await update();
setInterval(() => void update(), 650);
