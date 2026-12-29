import { createHash } from 'node:crypto';
import { cards } from './cards.mjs';
import { ServiceRejected } from './connection.mjs';
import { controlScopes, inventory } from './inventory.mjs';

export const actions = Object.freeze({
  turn_on: { service: 'turn_on', label: 'Turn on' },
  turn_off: { service: 'turn_off', label: 'Turn off' },
  set_brightness: { service: 'turn_on', domain: 'light', label: 'Set brightness' },
  set_temperature: { service: 'set_temperature', domain: 'climate', label: 'Set target temperature' },
  run_scene: { service: 'turn_on', domain: 'scene', label: 'Run scene' },
  run_script: { service: 'turn_on', domain: 'script', label: 'Start script' },
});

async function temperatureData(request, entity, { temperature, unit }) {
  const { state, attributes } = entity;
  if (state === 'heat_cool' || !Number.isInteger(attributes.supported_features) || !(attributes.supported_features & 1)) {
    throw new Error('This climate entity does not accept a single target temperature in its current mode.');
  }
  const nativeUnit = attributes.temperature_unit ?? (await request('get_config'))?.unit_system?.temperature;
  if (nativeUnit !== `°${unit}`) throw new Error('Use the temperature unit configured in Home Assistant.');
  const { min_temp: min, max_temp: max } = attributes;
  if (!Number.isFinite(min) || !Number.isFinite(max) || temperature < min || temperature > max) {
    throw new Error('Choose a temperature within the entity’s reported range.');
  }
  return { temperature };
}

export async function planControl(request, tool, args) {
  const action = actions[tool];
  const snapshot = await inventory(request);
  const entity = snapshot.entities.find(({ id }) => id === args.entity_id);
  const scopes = entity && controlScopes(entity);
  if (!scopes || (action.domain ? action.domain !== entity.domain : ['scene', 'script'].includes(entity.domain))) {
    throw new Error('Choose one supported control entity of the right type. Groups are unavailable for direct controls.');
  }
  if (['unavailable', 'unknown'].includes(entity.state) && !['scene', 'script'].includes(entity.domain)) {
    throw new Error('The device state is unavailable. No control was sent.');
  }
  const serviceData = tool === 'set_temperature' ? await temperatureData(request, entity, args)
    : tool === 'set_brightness' ? { brightness_pct: args.brightness_pct } : {};
  const service = { domain: entity.domain, service: action.service, target: { entity_id: entity.id }, service_data: serviceData };
  const fingerprint = createHash('sha256').update(JSON.stringify({ service, resource: scopes.resource.id,
    entry: entity.entry?.id, collection: scopes.collection?.id, unit: args.unit })).digest('hex');
  const askFirst = ['scene', 'script'].includes(entity.domain);
  return { review: { ...scopes, destination: entity.id, fingerprint, ...(askFirst && { askFirst }) }, service, entity, action };
}

export async function applyControl(request, tool, args, fingerprint) {
  let plan;
  try { plan = await planControl(request, tool, args); }
  catch (error) { return { status: 'not_applied', message: error.message }; }
  if (plan.review.fingerprint !== fingerprint) return { status: 'not_applied', message: 'The target or its room changed before dispatch. Review the target again.' };
  const { entity, action, service } = plan;
  let status = 'accepted';
  let message = tool === 'run_script' ? 'Home Assistant accepted the script start.' : 'Home Assistant accepted the request.';
  try { await request('call_service', service); }
  catch (error) {
    status = error instanceof ServiceRejected ? 'failed' : 'unknown';
    message = status === 'failed' ? 'Home Assistant reported an error. Check the device before trying again.'
      : 'Home Assistant did not confirm the outcome. Check live state before trying again.';
  }
  return { status, entityId: entity.id, message, view: cards(action.label, [{ title: entity.name, text: `${message} ${entity.id}` }]) };
}
