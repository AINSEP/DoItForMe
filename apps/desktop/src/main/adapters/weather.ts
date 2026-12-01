import { z } from 'zod';
import type { PublicWeb } from './public-web.ts';

const pointSchema = z.object({ properties: z.object({ forecast: z.url(), timeZone: z.string() }) });
const placeSchema = z.object({ results: z.array(z.object({
  name: z.string(), latitude: z.number(), longitude: z.number(), admin1: z.string().optional(),
})).optional() });
const periodSchema = z.object({
  name: z.string(), startTime: z.string(), isDaytime: z.boolean(), temperature: z.number(), temperatureUnit: z.enum(['F', 'C']),
  shortForecast: z.string(), probabilityOfPrecipitation: z.object({ value: z.number().nullable() }).optional(),
});
const forecastSchema = z.object({ properties: z.object({ updated: z.string().optional(), periods: z.array(periodSchema) }) });

type Period = z.infer<typeof periodSchema>;
type Context = Pick<Parameters<PublicWeb>[0], 'signal' | 'log'>;

export const weatherInput = z.strictObject({
  city: z.string().trim().min(2).max(120).describe('US city name. Expand LA to Los Angeles.'),
  state: z.string().trim().max(60).optional().describe('Full state or territory name when known.'),
  days: z.number().int().min(1).max(7).default(5),
  units: z.enum(['F', 'C']).default('F'),
});

async function findPlace({ read, context, city, state }: { read: PublicWeb; context: Context; city: string; state?: string }) {
  const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
  url.search = new URLSearchParams({ name: city, count: '20', countryCode: 'US', language: 'en' }).toString();
  const { text } = await read({ ...context, url: url.href });
  const { results = [] } = placeSchema.parse(JSON.parse(text));
  const match = results.find(({ admin1 }) => !state || admin1?.toLowerCase() === state.toLowerCase());
  if (!match) throw new Error('No matching US city was found. Use the city and full state name.');
  return match;
}

function forecastUrl({ value }: { value: string }) {
  const url = new URL(value);
  if (url.origin !== 'https://api.weather.gov' || !/^\/gridpoints\/[A-Z]+\/\d+,\d+\/forecast$/u.test(url.pathname)) {
    throw new Error('The NWS returned an unexpected forecast URL.');
  }
  return url.href;
}

export function convertTemperature({ value, from, to }: { value: number; from: 'F' | 'C'; to: 'F' | 'C' }) {
  if (from === to) return value;
  return to === 'C' ? (value - 32) * 5 / 9 : value * 9 / 5 + 32;
}

function periodTemperature({ period, units }: { period: Period; units: 'F' | 'C' }) {
  return convertTemperature({ value: period.temperature, from: period.temperatureUnit, to: units });
}

function forecastDays({ periods, days, units }: { periods: Period[]; days: number; units: 'F' | 'C' }) {
  return periods.flatMap((period, index) => {
    if (!period.isDaytime) return [];
    const night = periods[index + 1];
    const date = period.startTime.slice(0, 10);
    const low = night && !night.isDaytime ? periodTemperature({ period: night, units }) : null;
    const rain = [period, night?.isDaytime ? undefined : night].flatMap((part) => part?.probabilityOfPrecipitation?.value ?? []);
    return [{ date, name: period.name, high: periodTemperature({ period, units }), low, conditions: period.shortForecast,
      rain: rain.length ? Math.max(...rain) : null }];
  }).slice(0, days);
}

export function bindWeatherForecast({ read }: { read: PublicWeb }) {
  return async ({ data, ...context }: Context & { data: z.output<typeof weatherInput> }) => {
    const place = await findPlace({ read, context, ...data });
    const pointsUrl = `https://api.weather.gov/points/${place.latitude.toFixed(4)},${place.longitude.toFixed(4)}`;
    const point = pointSchema.parse(JSON.parse((await read({ ...context, url: pointsUrl })).text)).properties;
    const source = forecastUrl({ value: point.forecast });
    const forecast = forecastSchema.parse(JSON.parse((await read({ ...context, url: source })).text)).properties;
    const days = forecastDays({ periods: forecast.periods, days: data.days, units: data.units });
    if (!days.length) throw new Error('The NWS returned no daily forecast.');
    return { city: place.name, state: place.admin1, timeZone: point.timeZone, updated: forecast.updated,
      source, units: data.units, days };
  };
}
