// Decides whether a case may start its first model turn. A problem here is the harness's:
// a server that is not answering, a detached page, or a fixture that was never seeded or no
// longer verifies in the live tables. Only a case that actually ran can fail the app.

const short = (text, max = 300) => {
  const value = String(text ?? '').replace(/\s+/gu, ' ').trim();
  return value.length > max ? value.slice(0, max - 1) + '…' : value;
};

/** A stored timestamp and a pattern are the same instant when both parse, else exact text. */
export function sameInstant(a, b) {
  const x = Date.parse(a);
  const y = Date.parse(b);
  return Number.isFinite(x) && Number.isFinite(y) ? x === y : a === b;
}

/**
 * Finds the Library item a drop just created. With no returned ID, an item that already
 * existed before the drop cannot prove this seed landed.
 */
export function findSeededItem({ items = [], name, id, before = new Set() }) {
  const named = items.filter((item) => item.name === name);
  if (id) return named.find((item) => item.id === id && !before.has(item.id));
  return named.find((item) => !before.has(item.id));
}

/** Expected Library seeds must exist by exact ID; a same-name older file does not count. */
export function libraryProblems({ expected = [], actual = [] } = {}) {
  return expected.flatMap((want) => {
    const label = `${want.name ?? want.id}${want.id ? ` (${want.id})` : ''}`;
    const matches = actual.filter((item) => (want.id ? item.id === want.id : item.name === want.name));
    if (!matches.length) return [`The seeded Library file ${label} is missing.`];
    if (matches.length > 1) return [`The Library file ${label} is ambiguous: ${matches.length} matches.`];
    if (want.name && matches[0].name !== want.name) {
      return [`The Library item ${want.id ?? matches[0].id} is named ${matches[0].name}, not ${want.name}.`];
    }
    return [];
  });
}

export function matchesCalendarRow(row, want) {
  return (want.id === undefined || row.id === want.id) &&
    (want.title === undefined || row.title === want.title) &&
    (want.start === undefined || sameInstant(row.start, want.start)) &&
    (want.end === undefined || sameInstant(row.end, want.end));
}

/**
 * Expected Calendar seeds must match live rows one to one. Two seeds with the same title
 * (for example across a DST change) need two distinct rows, never one shared row.
 */
export function calendarProblems({ expected = [], actual = [] } = {}) {
  const assignments = new Map();
  return expected.flatMap((want) => {
    if (assignCalendarRow(want, actual, assignments, new Set())) return [];
    return [`The seeded Calendar event ${want.title ?? want.id} at ${want.start ?? '?'} is missing from the live Calendar.`];
  });
}

function assignCalendarRow(want, actual, assignments, visited) {
  for (const [index, row] of actual.entries()) {
    if (visited.has(index) || !matchesCalendarRow(row, want)) continue;
    visited.add(index);
    if (assignments.has(index) && !assignCalendarRow(assignments.get(index), actual, assignments, visited)) continue;
    assignments.set(index, want);
    return true;
  }
  return false;
}

export function verifiedCalendarSeed(saved, actual) {
  const rows = saved?.id ? actual.filter(({ id }) => id === saved.id) : [];
  if (rows.length !== 1 || !matchesCalendarRow(rows[0], saved)) {
    throw Object.assign(new Error('The saved Calendar seed differs from the Calendar receipt.'), {
      code: 'EVAL_SEED_CALENDAR_MISMATCH',
    });
  }
  return rows[0];
}

export function preflight({ serverAnswered, pageAttached, library, calendar } = {}) {
  const problems = [
    ...(serverAnswered ? [] : ['The app server is not answering.']),
    ...(pageAttached ? [] : ['The browser page is not attached.']),
    ...libraryProblems(library),
    ...calendarProblems(calendar),
  ];
  return { ok: problems.length === 0, problems, reason: short(problems.join(' ')) };
}
