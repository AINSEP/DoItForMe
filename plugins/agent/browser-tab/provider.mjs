const operations = ['snapshot', 'navigate', 'click', 'fill', 'select', 'scroll', 'wait_for', 'extract_table', 'screenshot'];

export function browserProvider({ run, stop, origin }) {
  const commands = Object.fromEntries(operations.map((operation) =>
    [operation, (step) => run({ ...step, command: `tab.${operation}` })]));
  return { ...commands, stop, origin, capabilities: Object.freeze(Object.fromEntries(operations.map((operation) => [operation, true]))) };
}
