import { serve } from './rpc.mjs';

const geocoder = 'https://geocoding-api.open-meteo.com/v1/search';
const nws = 'https://api.weather.gov';
const openMeteo = 'https://api.open-meteo.com/v1/forecast';

class ProviderHttpError extends Error {
  constructor(status) {
    super(`HTTP ${status}`);
    this.status = status;
  }
}

function providerFailure(provider, error) {
  if (error instanceof ProviderHttpError) {
    return new Error(`${provider} returned HTTP ${error.status}. Please try again later.`, { cause: error });
  }
  if (error?.name === 'TimeoutError') return new Error(`${provider} timed out. Please try again later.`, { cause: error });
  return new Error(`${provider} did not return usable data. Please try again later.`, { cause: error });
}

async function fromProvider(name, signal, request) {
  try {
    return await request();
  } catch (error) {
    signal.throwIfAborted();
    throw providerFailure(name, error);
  }
}

async function read(url, signal) {
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
    headers: { 'User-Agent': 'Do It For Me Weather (https://doitfor.me)', Accept: 'application/geo+json, application/json' } });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new ProviderHttpError(response.status);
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

function normalize(value) {
  return value?.trim().normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

function matchesPlace(place, state, countryCode) {
  if (!Number.isFinite(place.latitude) || !Number.isFinite(place.longitude)) return false;
  if (!place.name || !place.country_code || (countryCode && place.country_code !== countryCode)) return false;
  return !state || [place.admin1, place.admin2].some((region) => normalize(region) === state);
}

function placeLabel(place) {
  return [place.name, place.admin2, place.admin1, place.country_code].filter(Boolean).join(', ');
}

async function resolvePlace(city, state, countryCode, signal) {
  const useLosAngelesAlias = /^LA$/i.test(city) && (!countryCode || countryCode === 'US');
  const name = useLosAngelesAlias ? 'Los Angeles' : city;
  const country = useLosAngelesAlias ? 'US' : countryCode;
  const url = new URL(geocoder);
  url.search = new URLSearchParams({ name, count: '20', language: 'en' });
  if (country) url.searchParams.set('countryCode', country);
  const { results = [] } = await fromProvider('Open-Meteo location search', signal, () => read(url, signal));
  const matches = results.filter((place) => matchesPlace(place, normalize(state), country));
  const exact = matches.filter((place) => normalize(place.name) === normalize(name));
  const candidates = exact.length ? exact : matches;
  if (!candidates.length) throw new Error('No matching city was found. Check the spelling and try the full city name with its region or country.');
  if (candidates.length > 1) {
    const options = candidates.slice(0, 5).map(placeLabel).join('; ');
    throw new Error(`Multiple locations match "${city}". Please specify the region or country. Possible matches: ${options}.`);
  }
  return candidates[0];
}

async function usForecast(place, days, units, signal) {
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

const weatherConditions = new Map([
  [0, 'Clear'], [1, 'Mainly clear'], [2, 'Partly cloudy'], [3, 'Overcast'],
  [45, 'Fog'], [48, 'Depositing rime fog'],
  [51, 'Light drizzle'], [53, 'Moderate drizzle'], [55, 'Dense drizzle'],
  [56, 'Light freezing drizzle'], [57, 'Dense freezing drizzle'],
  [61, 'Light rain'], [63, 'Moderate rain'], [65, 'Heavy rain'],
  [66, 'Light freezing rain'], [67, 'Heavy freezing rain'],
  [71, 'Light snowfall'], [73, 'Moderate snowfall'], [75, 'Heavy snowfall'], [77, 'Snow grains'],
  [80, 'Light rain showers'], [81, 'Moderate rain showers'], [82, 'Heavy rain showers'],
  [85, 'Light snow showers'], [86, 'Heavy snow showers'],
  [95, 'Thunderstorm'], [96, 'Thunderstorm with light hail'], [99, 'Thunderstorm with heavy hail'],
]);

const weekday = new Intl.DateTimeFormat('en', { weekday: 'long', timeZone: 'UTC' });

function roundedOrNull(value) {
  return Number.isFinite(value) ? Math.round(value) : null;
}

function internationalDay(date, daily, index) {
  return {
    name: weekday.format(new Date(date + 'T00:00:00Z')),
    date,
    high: roundedOrNull(daily.temperature_2m_max[index]),
    low: roundedOrNull(daily.temperature_2m_min[index]),
    conditions: weatherConditions.get(daily.weather_code[index]) ?? null,
    rain: roundedOrNull(daily.precipitation_probability_max[index]),
  };
}

async function internationalForecast(place, days, units, signal) {
  const source = new URL(openMeteo);
  source.search = new URLSearchParams({
    latitude: String(place.latitude),
    longitude: String(place.longitude),
    daily: 'temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max',
    temperature_unit: units === 'F' ? 'fahrenheit' : 'celsius',
    timezone: 'auto',
    forecast_days: String(days),
  });
  const { timezone, daily } = await read(source, signal);
  const forecasts = daily?.time?.slice(0, days).map((date, index) => internationalDay(date, daily, index));
  if (!forecasts?.length) throw new Error('The forecast source returned no daily data.');
  return { city: place.name, state: place.admin1, countryCode: place.country_code, timeZone: timezone,
    source: source.href, units, days: forecasts };
}

function validateLocation(city, state, countryCode) {
  if (typeof city !== 'string' || city.trim().length < 2 || city.length > 120 ||
      (state !== undefined && (typeof state !== 'string' || state.length > 60))) {
    throw new Error('Provide a city name and, optionally, its full state or region name.');
  }
  if (countryCode !== undefined && (typeof countryCode !== 'string' || !/^[a-z]{2}$/i.test(countryCode))) {
    throw new Error('Provide a two-letter ISO country code, such as US, FR or JP.');
  }
}

async function forecast({ city, state, countryCode, days = 5, units = 'F' }, signal) {
  validateLocation(city, state, countryCode);
  if (!Number.isInteger(days) || days < 1 || days > 7 || !['F', 'C'].includes(units)) {
    throw new Error('Choose 1 to 7 forecast days and units F or C.');
  }
  const place = await resolvePlace(city.trim(), state, countryCode?.toUpperCase(), signal);
  if (place.country_code === 'US') {
    return fromProvider('US National Weather Service forecast', signal, () => usForecast(place, days, units, signal));
  }
  return fromProvider('Open-Meteo forecast', signal, () => internationalForecast(place, days, units, signal));
}

serve({ weather_forecast: {
  description: 'Fetch a live multi-day weather forecast for a city with daily highs, lows, conditions, and precipitation chance.\nUse when: the user asks for current or upcoming daily weather, temperatures, or rain/snow chances for any US or international city.\nDon\'t use when: searching general web pages or weather news articles — use web.search instead; fetching a specific webpage URL — use web.fetch instead.\nArguments: city (required, 2-120 chars; "LA" resolves to Los Angeles, US), optional state (full state or region name, max 60 chars; supply for shared city names), optional countryCode (two-letter ISO code like US, FR, JP), optional days (1-7, default 5), optional units (F default or C).\nReturns: object with city, state, optional countryCode (non-US), timeZone, optional updated (US NWS), source URL, units (F or C), and days array of { name, date, high, low, conditions, rain }.\nSide effects: none locally (read-only HTTPS requests to Open-Meteo geocoding and US National Weather Service or Open-Meteo forecast); does NOT modify workspace state.\nFails when: city, state, countryCode, days, or units fail validation, no city matches, multiple locations match without state/countryCode, or the weather provider returns non-2xx HTTP, times out (8 s), exceeds 1 MB, returns an unexpected forecast URL/temperature, or returns no daily data.\nKeywords: weather forecast, city temperature, rain chance. Example requests: "What is the weather in Seattle this week?"; "Will it rain in Tokyo tomorrow in Celsius?".',
  annotations: { readOnlyHint: true },
  inputSchema: { type: 'object', properties: { city: { type: 'string' }, state: { type: 'string', description: 'Full state or region name' },
    countryCode: { type: 'string', description: 'Two-letter ISO country code, such as US, FR or JP' },
    days: { type: 'integer', minimum: 1, maximum: 7 }, units: { enum: ['F', 'C'] } }, required: ['city'], additionalProperties: false },
  run: forecast,
} });
