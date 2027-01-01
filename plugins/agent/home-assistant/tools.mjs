import { withHomeAssistant } from './connection.mjs';
import { actions, applyControl, planControl } from './controls.mjs';
import { entityIdPattern, grantOptions, inventory } from './inventory.mjs';
import { getStates, listAreas, listDevices, listEntities } from './reads.mjs';

const str = (pattern, maxLength = 230) => ({ type: 'string', minLength: 1, maxLength, ...(pattern && { pattern: pattern.source }) });
const number = (minimum, maximum, type = 'integer') => ({ type, minimum, maximum });
const object = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const offset = number(0, 1_000_000);
const paging = { offset, limit: number(1, 12) };
const area = { area_id: str(/^[\w.:-]+$/u) };
const entity = { entity_id: str(entityIdPattern) };
const entityFilters = { ...area, ...entity, device_id: str(/^[\w.:-]+$/u), domain: str(/^[a-z0-9_]+$/u, 60) };
const controlFields = {
  set_brightness: { brightness_pct: number(0, 100) },
  set_temperature: { temperature: number(-100, 300, 'number'), unit: str(/^[CF]$/u, 1) },
};

function fitsValue(rule, value) {
  if (rule.type === 'object') return value && typeof value === 'object' && !Array.isArray(value);
  if (rule.type === 'string') return typeof value === 'string' && value.length >= rule.minLength && value.length <= rule.maxLength &&
    (!rule.pattern || new RegExp(rule.pattern, 'u').test(value));
  return (rule.type === 'integer' ? Number.isSafeInteger(value) : Number.isFinite(value)) && value >= rule.minimum && value <= rule.maximum;
}

function check({ properties, required }, args) {
  if (!args || typeof args !== 'object' || Array.isArray(args) || !required.every((key) => Object.hasOwn(args, key)) ||
      !Object.entries(args).every(([key, value]) => Object.hasOwn(properties, key) && fitsValue(properties[key], value))) {
    throw new Error('Use the required Home Assistant arguments from the plugin skill.');
  }
  return args;
}

function tool(description, inputSchema, run, readOnly = true) {
  return { description, inputSchema, annotations: { readOnlyHint: readOnly, openWorldHint: true },
    run: (args, signal) => {
      check(inputSchema, args);
      return withHomeAssistant(signal, (request) => run(request, args));
    } };
}

function read(description, fields, fn) {
  return tool(description, object(fields), async (request, args) => fn(await inventory(request), args));
}

function controlArgs(name, args) {
  if (!Object.hasOwn(actions, name)) throw new Error('Unknown Home Assistant control.');
  const fields = { ...entity, ...controlFields[name] };
  return check(object(fields, Object.keys(fields)), args);
}

const record = { type: 'object' };
const writeSchema = object({ arguments: record, fingerprint: str(/^[a-f0-9]{64}$/u, 64) }, ['arguments', 'fingerprint']);
export const server = { name: 'home-assistant', secret: process.env.DIFM_PLUGIN_API_KEY, textResult: false };

export const tools = {
  list_areas: read('List Home Assistant rooms.', paging, listAreas),
  list_devices: read('List Home Assistant devices, optionally by room.', { ...area, ...paging }, listDevices),
  list_entities: read('List Home Assistant entities with their devices and rooms.', { ...entityFilters, ...paging }, listEntities),
  get_states: read('Read current Home Assistant state for matching entities.', { ...entityFilters, ...paging, state: str(undefined, 80) }, getStates),
  control_inventory: read('List control targets. The app uses this to check a new connection.', { offset }, (snapshot, { offset = 0 }) => grantOptions(snapshot, offset)),
  review_control: tool('Resolve an exact control target for host grant and approval checks.',
    object({ tool: str(/^[a-z_]+$/u, 64), arguments: record }, ['tool', 'arguments']),
    async (request, { tool, arguments: args }) => (await planControl(request, tool, controlArgs(tool, args))).review),
  ...Object.fromEntries(Object.entries(actions).map(([name, { label }]) => [name,
    tool(label, writeSchema, (request, { arguments: args, fingerprint }) => applyControl(request, name, controlArgs(name, args), fingerprint), false)])),
};
