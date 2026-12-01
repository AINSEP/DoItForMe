import { serve } from './rpc.mjs';

const geocoder = 'https://geocoding-api.open-meteo.com/v1/search';
const nws = 'https://api.weather.gov';

async function read(url, signal) {
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
    headers: { 'User-Agent': 'Do It For Me Weather (https://doitfor.me)', Accept: 'application/geo+json, application/json' } });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error(`Forecast source returned HTTP ${response.status}.`);
  }
  const reader = response.body.getReader();
  const chunks = [];
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 1_000_000) throw new Error('Forecast response exceeded its size limit.');
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } finally {
    await reader.cancel();
  }
}

function temperature({ temperature: value, temperatureUnit: from }, units) {
  if (!Number.isFinite(value) || !['F', 'C'].includes(from)) throw new Error('Unexpected temperature from the forecast source.');
  if (from === units) return Math.round(value);
  return Math.round(units === 'C' ? (value - 32) * 5 / 9 : value * 9 / 5 + 32);
}

async function forecast({ city, state, days = 5, units = 'F' }, signal) {
  if (typeof city !== 'string' || city.trim().length < 2 || city.length > 120 ||
      (state !== undefined && (typeof state !== 'string' || state.length > 60)) ||
      !Number.isInteger(days) || days < 1 || days > 7 || !['F', 'C'].includes(units)) throw new Error('Invalid forecast arguments.');
  const url = new URL(geocoder);
  url.search = new URLSearchParams({ name: /^LA$/i.test(city.trim()) ? 'Los Angeles' : city, count: '20', countryCode: 'US', language: 'en' });
  const { results = [] } = await read(url, signal);
  const place = results.find(({ admin1, latitude, longitude }) => Number.isFinite(latitude) && Number.isFinite(longitude)
    && (!state || admin1?.toLowerCase() === state.toLowerCase()));
  if (!place) throw new Error('No matching US city was found. Try the full city and state names.');
  const { properties } = await read(`${nws}/points/${place.latitude.toFixed(4)},${place.longitude.toFixed(4)}`, signal);
  const source = new URL(properties.forecast);
  if (source.origin !== nws || source.username || source.password || source.search || source.hash
      || !/^\/gridpoints\/[A-Z]+\/\d+,\d+\/forecast$/u.test(source.pathname)) throw new Error('Unexpected forecast URL.');
  const { properties: { periods, updated } } = await read(source, signal);
  const forecasts = periods.flatMap((period, index) => {
    if (period.isDaytime !== true) return [];
    const night = periods[index + 1]?.isDaytime === false ? periods[index + 1] : undefined;
    const rain = [period, night].map((part) => part?.probabilityOfPrecipitation?.value).filter(Number.isFinite);
    return [{ name: period.name, date: period.startTime.slice(0, 10), high: temperature(period, units),
      low: night ? temperature(night, units) : null, conditions: period.shortForecast, rain: rain.length ? Math.max(...rain) : null }];
  }).slice(0, days);
  if (!forecasts.length) throw new Error('The forecast source returned no daily data.');
  return { city: place.name, state: place.admin1, timeZone: properties.timeZone, updated, source: source.href, units, days: forecasts };
}

serve({ weather_forecast: {
  description: 'Get a live US National Weather Service city forecast with highs, lows, and precipitation chance.',
  annotations: { readOnlyHint: true },
  inputSchema: { type: 'object', properties: { city: { type: 'string' }, state: { type: 'string' },
    days: { type: 'integer', minimum: 1, maximum: 7 }, units: { enum: ['F', 'C'] } }, required: ['city'], additionalProperties: false },
  run: forecast,
} });
