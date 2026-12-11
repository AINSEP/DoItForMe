// Metadata is executable data, not free-form instructions for the driver to ignore.

// The 30 owner demo-script cases plus demo-script-todo-ambiguous; a changed count means a case was lost or added silently.
export const DEMO_CASE_COUNT = 31;

const requirements = {
  'local-calendar': ['local-calendar'],
  'docs-new': ['docs-exports'],
  'docs-pending': ['pending-doc'],
  slides: ['pptx', 'packaged-powerpoint'],
  sheets: ['xlsx'],
  signing: ['signing-artifacts'],
  inbox: ['inbox-evidence'],
  todo: ['todo-reload'],
  'todo-create': [],
  files: ['files-reload'],
  stickies: ['sticky-state', 'native-sticky-window'],
  reminders: ['reminder-delivery', 'native-notification'],
  memory: ['memory-scope'],
  today: ['dashboard', 'calendar-disabled', 'packaged-dashboard'],
  chrome: ['chrome-extraction', 'native-chrome-picker'],
};
export const nativeDemoCheckpoints = new Set([
  'packaged-powerpoint', 'native-sticky-window', 'native-notification', 'packaged-dashboard', 'native-chrome-picker',
]);

const ownerSteps = {
  'docs-new': 'accept-doc-suggestions',
  signing: 'type-synthetic-signature',
  memory: 'decide-memory',
};

export function validateDemoMetadata(c, where) {
  const die = (message) => { throw new Error(`${where}: ${message}`); };
  if (c.suite !== 'demo') {
    if (c.clock || c.fixtureRequirements || c.fixtureCheckpoints || c.ownerCheckpoint || c.turns.some((t) => t.ownerCheckpoint))
      die('demo metadata requires the demo suite.');
    return;
  }
  if (!c.file.startsWith('demo-script-') || !c.id.startsWith('demo-script-') || c.skip ||
      !c.engines.includes('codex') || c.demo || Boolean(c.browserFixture) !== (c.fixtureRequirements === 'chrome'))
    die('expected an unskipped, isolated demo-script case with Codex support.');
  const { clock, fixtureRequirements, fixtureCheckpoints } = c;
  if (!clock || Object.keys(clock).sort().join() !== 'now,timeZone' ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(clock.now) ||
      !Number.isFinite(Date.parse(clock.now)) ||
      new Date(clock.now).toISOString() !== (clock.now.includes('.') ? clock.now : clock.now.replace(/Z$/, '.000Z')) ||
      typeof clock.timeZone !== 'string' || !Intl.supportedValuesOf('timeZone').includes(clock.timeZone))
    die('clock needs a valid UTC instant and IANA time zone.');
  const expected = Object.hasOwn(requirements, fixtureRequirements) && requirements[fixtureRequirements];
  if (!expected) die(`unknown fixtureRequirements: ${fixtureRequirements}`);
  if (!Array.isArray(fixtureCheckpoints) || fixtureCheckpoints.length !== expected.length ||
      expected.some((id) => fixtureCheckpoints.filter((step) => step?.id === id && typeof step.instructions === 'string' && step.instructions.trim()).length !== 1))
    die(`fixtureCheckpoints must declare exactly: ${expected.join(', ')}.`);
  const owners = c.turns.filter((t) => t.ownerCheckpoint !== undefined);
  const allowed = ownerSteps[fixtureRequirements];
  const expectedOwner = allowed === 'decide-memory' ? (c.id.endsWith('-accept') ? 'accept-memory' : 'reject-memory') : allowed;
  if (c.ownerCheckpoint !== undefined || owners.length !== (allowed ? 1 : 0) || owners.some(({ ownerCheckpoint: step }) =>
    (!step || typeof step.instructions !== 'string' || !step.instructions.trim() ||
      step.action !== expectedOwner)))
    die('missing or invalid scoped ownerCheckpoint.');
  if (c.knownRed && !['todo', 'issue', 'key', 'reason'].every((key) => typeof c.knownRed[key] === 'string' && c.knownRed[key].trim()))
    die('knownRed is traceability only and requires todo, issue, key and reason.');
}
