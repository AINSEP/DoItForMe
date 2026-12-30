const calendarGuidance = 'For in-app event or appointment requests, use calendar.create from any page. If search does not list it, describe calendar.create directly to check availability. Resolve relative dates from the current workspace time and send local date-times in the workspace or requested zone. Ask for a missing timed start. When only the start is given, confirm the saved end too. For a move with no new end, send only start to calendar.update. Confirm a local save only after success. Do not substitute a task, reminder, browser or outside calendar. Use Google only if explicitly requested.';

function calendarTurnGuidance(context: { timeZone?: string } | null) {
  if (!context) return calendarGuidance;
  const timeZone = context.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const date = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeStyle: 'medium', timeZone }).format(Date.now());
  return `Current workspace time: ${date} (${timeZone}). ${calendarGuidance}`;
}

export const calendarTurnRouting = { turn: calendarTurnGuidance, move: 'When moving an event and exactly one required fact is missing, ask only for that fact without speculating about other events.' };
