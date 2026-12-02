const safeId = /^[\w.:-]{1,230}$/u;
export const entityIdPattern = /^[a-z0-9_]+\.[a-z0-9_]+$/u;
const powerDomains = new Set(['light', 'switch', 'fan', 'climate', 'input_boolean']);
const automationDomains = new Set(['scene', 'script']);
const opaqueDetail = 'This can affect multiple devices. A room grant does not cover it.';

export function short(value, fallback, max = 100) {
  const cleaned = typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, ' ').trim() : '';
  return (cleaned || fallback)?.slice(0, max) ?? fallback;
}

function records(raw, id) {
  if (!Array.isArray(raw)) throw new Error('Home Assistant returned an invalid inventory.');
  return new Map(raw.filter((item) => typeof item?.[id] === 'string' && safeId.test(item[id])).map((item) => [item[id], item]));
}

export async function inventory(request) {
  const [areaRows, deviceRows, entityRows, stateRows] = await Promise.all([
    request('config/area_registry/list'), request('config/device_registry/list'), request('config/entity_registry/list'), request('get_states'),
  ]);
  const areas = records(areaRows, 'area_id');
  const devices = records(deviceRows, 'id');
  const entities = records(entityRows, 'entity_id');
  const states = records(stateRows, 'entity_id');
  const entityIds = new Set([...entities.keys(), ...states.keys()]);
  return { areas, devices, entities: [...entityIds].filter((id) => entityIdPattern.test(id)).map((id) => {
    const entry = entities.get(id);
    const reading = states.get(id);
    const device = devices.get(entry?.device_id);
    const area = areas.get(entry?.area_id ?? device?.area_id);
    const domain = id.split('.')[0];
    const attributes = reading?.attributes ?? {};
    const name = short(entry?.name ?? attributes.friendly_name ?? entry?.original_name, id);
    const state = short(reading?.state, 'unknown', 80);
    const disabled = Boolean(entry?.disabled_by || device?.disabled_by);
    const aggregate = entry?.platform === 'group' || Array.isArray(attributes.entity_id) || Array.isArray(attributes.entity_ids);
    return { id, name, domain, entry, reading, device, area, attributes, state, disabled, aggregate };
  }).sort((a, b) => a.id.localeCompare(b.id)) };
}

export const areaName = (area) => short(area.name, area.area_id, 120);
export const deviceName = (device) => short(device.name_by_user ?? device.name, device.id, 120);

export function controlScopes(entity) {
  const { id, name, domain, reading, disabled, aggregate, area, device, entry } = entity;
  if (disabled || !reading) return;
  if (automationDomains.has(domain)) {
    const key = safeId.test(entry?.id ?? '') ? entry.id : id;
    return { resource: { kind: 'resource', id: `entity:${key}`, label: `${domain === 'scene' ? 'Scene' : 'Script'} · ${name}`,
      detail: `${id.slice(0, 150)} · ${opaqueDetail}` } };
  }
  if (!powerDomains.has(domain) || aggregate) return;
  const resource = device
    ? { kind: 'resource', id: `device:${device.id}`, label: deviceName(device), detail: device.id }
    : { kind: 'resource', id: `entity:${safeId.test(entry?.id ?? '') ? entry.id : id}`, label: name, detail: id };
  const collection = area && { kind: 'collection', id: area.area_id, label: areaName(area) };
  return { resource, ...(collection && { collection }) };
}

export function grantOptions(snapshot, offset) {
  const rooms = [...snapshot.areas.values()].map((area) => ({ kind: 'collection', id: area.area_id, label: areaName(area), detail: area.area_id }));
  const targets = new Map();
  for (const entity of snapshot.entities) {
    const scopes = controlScopes(entity);
    if (scopes) targets.set(scopes.resource.id, scopes.resource);
  }
  const byLabel = (a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id);
  const options = [...rooms.sort(byLabel), ...[...targets.values()].sort(byLabel)];
  const limit = 16;
  return { options: options.slice(offset, offset + limit), nextOffset: offset + limit < options.length ? offset + limit : null };
}

export function stateDetails({ attributes, state, reading }) {
  const result = { state, lastChanged: short(reading.last_changed, null, 40) };
  for (const key of ['brightness', 'temperature', 'current_temperature', 'min_temp', 'max_temp']) {
    if (Number.isFinite(attributes[key])) result[key] = attributes[key];
  }
  const unit = short(attributes.unit_of_measurement ?? attributes.temperature_unit, null, 12);
  if (unit) result.unit = unit;
  return result;
}
