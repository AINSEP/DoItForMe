import { failureCopy } from './run-failure-i18n.js';

/** A plan limit resets within a week. A later time is not one the person can act on, so it is not shown. */
const maxAheadMs = 8 * 24 * 60 * 60 * 1000;
let language = () => 'en';

/** The host says which language the person chose. Notices are written where no screen is at hand. */
export function bindNoticeLanguage(read: () => string) {
  language = read;
}

export function isLimitNotice(message: string) {
  return message === failureCopy.limit || message.startsWith(failureCopy.limit + ' ');
}

/**
 * The saved reply keeps this text, and may be read days later. So it names a clock time, with the day when that is
 * not today, and speaks of what was set then: never "today", "tomorrow" or "in two hours".
 */
export function limitNotice(resetsAtMs: unknown, now = Date.now()) {
  if (typeof resetsAtMs !== 'number' || !Number.isFinite(resetsAtMs)) return failureCopy.limit;
  if (resetsAtMs <= now || resetsAtMs - now > maxAheadMs) return failureCopy.limit;
  const reset = new Date(resetsAtMs);
  const today = reset.toDateString() === new Date(now).toDateString();
  const clock = { hour: 'numeric', minute: '2-digit' } as const;
  const time = today ? reset.toLocaleTimeString(language(), clock)
    : reset.toLocaleString(language(), { month: 'short', day: 'numeric', ...clock });
  const sentence = (today ? failureCopy.limitReset : failureCopy.limitResetOnDay).replace('{time}', time);
  // Some languages already end a time with a full stop.
  return `${failureCopy.limit} ${sentence.replace(/\.\.$/u, '.')}`;
}
