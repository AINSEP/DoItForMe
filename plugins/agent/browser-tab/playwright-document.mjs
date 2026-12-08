// The same DOM policy used by the Chrome companion, in a private CDP world.
// No script execution or raw CDP is exposed to the agent.
export function builtInDocument(createDocumentPolicy) {
  const policy = createDocumentPolicy({ ignoredElement: () => null, navigate: (url) => ({ status: 'navigate', url }) });
  return (command, input, approved) => {
    const action = policy.inspect(command, input);
    if (!action) return { status: 'unavailable', instruction: 'Take a fresh tab.snapshot and use a current reference.' };
    if (action.reason) return { reason: action.reason };
    if (action.mode === 'login') return { reason: 'sign_in' };
    if (command === 'tab.submit') {
      return approved ? policy.submitForm(input, action.element, approved) : policy.planSubmission(input);
    }
    if (command === 'tab.screenshot') return { status: 'capture' };
    return policy.perform(command, input, action);
  };
}
