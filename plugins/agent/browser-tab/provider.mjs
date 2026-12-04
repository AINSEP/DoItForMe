const operations = ['snapshot', 'navigate', 'click', 'fill', 'submit', 'select', 'scroll', 'wait_for', 'extract_table', 'screenshot'];

export function browserProvider({ run, stop, origin, fillLogin }) {
  const commands = Object.fromEntries(operations.map((operation) =>
    [operation, (step) => run({ ...step, command: `tab.${operation}` })]));
  return { ...commands, stop, origin, fillLogin, capabilities: Object.freeze(Object.fromEntries(operations.map((operation) => [operation, true]))) };
}
