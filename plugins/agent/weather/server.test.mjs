import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

function mockFetch() {
  const places = {
    'Los Angeles': [{ name: 'Los Angeles', admin1: 'California', country_code: 'US', latitude: 34, longitude: -118 }],
    Paris: [
      { name: 'Paris', admin1: 'Île-de-France', country_code: 'FR', latitude: 48.85, longitude: 2.35 },
      { name: 'Paris', admin1: 'Texas', country_code: 'US', latitude: 33.66, longitude: -95.55 },
    ],
    Tokyo: [{ name: 'Tokyo', admin1: 'Tokyo', country_code: 'JP', latitude: 35.68, longitude: 139.69 }],
  };
  function geocode(url) {
    const country = url.searchParams.get('countryCode');
    const results = places[url.searchParams.get('name')] ?? [];
    return Response.json({ results: results.filter((place) => !country || country === place.country_code) });
  }

  function noaa(url) {
    if (url.href === 'https://api.weather.gov/points/34.0000,-118.0000') {
      return Response.json({ properties: { forecast: 'https://api.weather.gov/gridpoints/LOX/1,2/forecast', timeZone: 'America/Los_Angeles' } });
    }
    if (url.href === 'https://api.weather.gov/gridpoints/LOX/1,2/forecast') {
      return Response.json({ properties: { updated: '2026-12-19T00:00:00Z', periods: [
        { name: 'Today', isDaytime: true, startTime: '2026-12-19T06:00:00-08:00', temperature: 68, temperatureUnit: 'F', shortForecast: 'Sunny', probabilityOfPrecipitation: { value: 5 } },
        { isDaytime: false, temperature: 50, temperatureUnit: 'F', probabilityOfPrecipitation: { value: 10 } },
      ] } });
    }
  }

  function openMeteo(url) {
    const params = url.searchParams;
    if (url.hostname === 'api.open-meteo.com' && url.pathname === '/v1/forecast') {
      const latitude = params.get('latitude');
      if (latitude === '35.68' && params.get('temperature_unit') === 'fahrenheit') return new Response(null, { status: 503 });
      const timezone = { '48.85': 'Europe/Paris', '35.68': 'Asia/Tokyo' }[latitude];
      if (timezone && params.get('timezone') === 'auto' && params.get('temperature_unit') === 'celsius'
          && params.get('forecast_days') === '1'
          && params.get('daily') === 'temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max') {
        return Response.json({ timezone, daily: {
          time: ['2026-12-19'], temperature_2m_max: [16], temperature_2m_min: [null],
          weather_code: [61], precipitation_probability_max: [35],
        } });
      }
    }
  }

  globalThis.fetch = async (input) => {
    const url = new URL(input);
    if (url.hostname === 'geocoding-api.open-meteo.com') return geocode(url);
    const response = noaa(url) ?? openMeteo(url);
    if (response) return response;
    throw new Error('Unexpected synthetic request: ' + url.href);
  };
}

async function callForecast(args) {
  const preload = 'data:text/javascript,' + encodeURIComponent('(' + mockFetch.toString() + ')()');
  const server = fileURLToPath(new URL('./server.mjs', import.meta.url));
  const child = spawn(process.execPath, ['--import', preload, server], { stdio: ['pipe', 'pipe', 'inherit'] });
  const closed = once(child, 'close');
  const lines = createInterface({ input: child.stdout });
  const reply = once(lines, 'line');
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call',
    params: { name: 'weather_forecast', arguments: args } }) + '\n');
  try {
    const [line] = await Promise.race([reply, closed.then(([code]) => { throw new Error('Weather server exited: ' + code); })]);
    return JSON.parse(line).result;
  } finally {
    child.stdin.end();
    await closed;
  }
}

test('US forecasts preserve the LA alias, NOAA source and temperature conversion', async () => {
  const result = await callForecast({ city: 'LA', state: 'California', days: 1, units: 'C' });
  assert.equal(result.isError, undefined);
  assert.equal(result.structuredContent.source, 'https://api.weather.gov/gridpoints/LOX/1,2/forecast');
  assert.deepEqual(result.structuredContent.days, [
    { name: 'Today', date: '2026-12-19', high: 20, low: 10, conditions: 'Sunny', rain: 10 },
  ]);
});

for (const [city, countryCode, timezone] of [['Paris', 'FR', 'Europe/Paris'], ['Tokyo', 'JP', 'Asia/Tokyo']]) {
  test(city + ' uses Open-Meteo daily forecasts with a local date and null lows', async () => {
    const result = await callForecast({ city, countryCode, days: 1, units: 'C' });
    assert.equal(result.isError, undefined, result.content[0].text);
    assert.equal(result.structuredContent.city, city);
    assert.equal(result.structuredContent.countryCode, countryCode);
    assert.equal(result.structuredContent.timeZone, timezone);
    assert.match(result.structuredContent.source, /^https:\/\/api\.open-meteo\.com\/v1\/forecast\?/);
    assert.deepEqual(result.structuredContent.days, [
      { name: 'Saturday', date: '2026-12-19', high: 16, low: null, conditions: 'Light rain', rain: 35 },
    ]);
  });
}

test('shared city names prompt for a region or country', async () => {
  const result = await callForecast({ city: 'Paris' });
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /specify.*region or country/i);
  assert.match(result.content[0].text, /Paris, Île-de-France, FR/);
  assert.match(result.content[0].text, /Paris, Texas, US/);
});

test('provider outages identify the source and give a next action', async () => {
  const result = await callForecast({ city: 'Tokyo', countryCode: 'JP' });
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /Open-Meteo forecast.*HTTP 503.*try again later/i);
});
