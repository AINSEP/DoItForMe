import { page } from './cards.mjs';
import { areaName, deviceName, stateDetails } from './inventory.mjs';

const location = (area) => area ? areaName(area) : 'No room';
const iconlessTile = ({ name, id }) => ({ title: name, text: id });

export function listAreas({ areas }, args) {
  const rows = [...areas.values()].map((area) => ({ id: area.area_id, name: areaName(area) }));
  return page('Home Assistant rooms', rows.sort((a, b) => a.name.localeCompare(b.name)), args, iconlessTile);
}

export function listDevices({ areas, devices }, args) {
  const rows = [...devices.values()].filter(({ area_id }) => !args.area_id || args.area_id === area_id)
    .map((device) => ({ id: device.id, name: deviceName(device), areaId: device.area_id ?? null, area: location(areas.get(device.area_id)), disabled: Boolean(device.disabled_by) }));
  return page('Home Assistant devices', rows.sort((a, b) => a.name.localeCompare(b.name)), args,
    ({ name, area, disabled }) => ({ title: name, text: [area, disabled && 'Disabled'].filter(Boolean).join(' · ') }));
}

function entitiesInScope(entities, { area_id, device_id, domain, entity_id }) {
  return entities.filter(({ id, device, area, domain: type }) => (!area_id || area_id === area?.area_id) &&
    (!device_id || device_id === device?.id) && (!domain || domain === type) && (!entity_id || entity_id === id));
}

function describeEntity({ id, name, domain, device, area, disabled }) {
  return { id, name, domain, deviceId: device?.id ?? null, areaId: area?.area_id ?? null, area: location(area), disabled };
}

export function listEntities({ entities }, args) {
  const rows = entitiesInScope(entities, args).map(describeEntity);
  return page('Home Assistant entities', rows, args,
    ({ name, id, area, disabled }) => ({ title: name, text: [id, area, disabled && 'Disabled'].filter(Boolean).join(' · ') }));
}

export function getStates({ entities }, args) {
  const rows = entitiesInScope(entities, args).filter(({ reading, state }) => reading && (!args.state || state === args.state))
    .map((entity) => ({ ...describeEntity(entity), ...stateDetails(entity) }));
  return page('Home Assistant states', rows, args, ({ name, id, area, state, brightness, temperature, unit }) => ({
    title: name, text: [state, area, brightness !== undefined && `${Math.round(brightness * 100 / 255)}% brightness`,
      temperature !== undefined && `Target ${temperature}${unit ? ` ${unit}` : ''}`, id].filter(Boolean).join(' · '),
  }));
}
