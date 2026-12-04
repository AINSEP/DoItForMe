// Evaluated only in the isolated world's main frame, never in page JavaScript.
globalThis.difmIsolatedStep ??= (() => {
  let banner;
  const policy = createDocumentPolicy({ ignoredElement: () => banner, navigate: (url) => ({ destination: url }) });

  function showBanner(label) {
    if (!banner) {
      banner = document.createElement('div');
      banner.popover = 'manual';
      banner.setAttribute('role', 'status');
      for (const [name, value] of Object.entries({
        all: 'initial', display: 'block', position: 'fixed', inset: '0 0 auto', padding: '6px 14px',
        margin: '0', width: 'auto', background: '#dce0e5', color: '#18212b', font: '600 13px system-ui',
        'pointer-events': 'none',
      })) banner.style.setProperty(name, value, 'important');
      document.documentElement.append(banner);
      banner.showPopover();
    }
    banner.textContent = label;
    return { status: banner.isConnected && banner.matches(':popover-open') ? 'ok' : 'unavailable' };
  }

  return (command, input) => {
    if (command === 'banner') return showBanner(input.label);
    if (command === 'document_stop') return { reason: policy.documentStop() };
    if (!banner?.matches(':popover-open') || !banner.checkVisibility()) return { reason: 'manual_control' };
    if (command === 'form.plan') return policy.planSubmission(input);
    if (command === 'login.inspect' || command === 'login.fill') {
      const target = policy.inspectLogin(input);
      if (target.status !== 'ready') return { status: target.status, reason: target.reason };
      if (command === 'login.inspect') return { status: 'ready', action: target.action };
      if (input.action !== target.action) return { status: 'unavailable' };
      return policy.fillLogin(input, target);
    }
    const action = policy.inspect(command, input);
    if (!action) return { status: 'unavailable', instruction: 'Take a fresh snapshot. Check that the control is visible and enabled.' };
    if (command === 'tab.click' && action.reason === 'submit') {
      const plan = policy.planSubmission(input);
      if (['ready', 'validation_error'].includes(plan.status)) return {
        status: 'review_required', instruction: 'If the user requested submission, use tab.submit with this button reference to request review.',
      };
    }
    if (action.reason) return { reason: action.reason };
    return policy.perform(command, input, action);
  };
})();
