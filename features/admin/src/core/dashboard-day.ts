type Bounds = { start: string; end: string; timeZone: string };

function firstInstant(day: string, dateFormat: Intl.DateTimeFormat) {
  const utc = Date.parse(day + 'T00:00:00Z');
  let before = utc - 36 * 60 * 60_000;
  let after = utc + 36 * 60 * 60_000;
  while (after - before > 1_000) {
    const middle = Math.floor((before + after) / 2 / 1_000) * 1_000;
    if (dateFormat.format(middle) < day) before = middle;
    else after = middle;
  }
  return after;
}

export function dashboardDay(now: number, requestedZone?: string): { date: string; bounds: Bounds; timeZone: string } {
  let timeZone = requestedZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  try { new Intl.DateTimeFormat('en', { timeZone }); }
  catch (error) { if (!(error instanceof RangeError)) throw error; timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone; }
  const dateFormat = new Intl.DateTimeFormat('sv-SE', { timeZone, dateStyle: 'short' });
  const date = dateFormat.format(now);
  const tomorrow = new Date(Date.parse(date + 'T00:00:00Z') + 86_400_000).toISOString().slice(0, 10);
  const time = new Intl.DateTimeFormat('en-GB', { timeZone, hourCycle: 'h23', hour: '2-digit',
    minute: '2-digit', second: '2-digit', timeZoneName: 'longOffset' });
  const timestamp = (day: string) => {
    const instant = firstInstant(day, dateFormat);
    const parts = time.formatToParts(instant);
    const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((entry) => entry.type === type)?.value ?? '';
    return `${dateFormat.format(instant)}T${part('hour')}:${part('minute')}:${part('second')}${part('timeZoneName').slice(3) || 'Z'}`;
  };
  return { date, timeZone, bounds: { start: timestamp(date), end: timestamp(tomorrow), timeZone } };
}
