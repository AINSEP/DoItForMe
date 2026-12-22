// Word rules for a skill's text. A skill is a whole procedure, so an action only counts together with
// the thing it acts on: "remove filler words" is writing advice, "delete the files" is an action.
export type SkillReason = 'outside-effect' | 'approval-change' | 'credentials' | 'money' | 'contact-details' | 'sensitive-id'
  | 'tool-use' | 'link' | 'override' | 'hidden-text' | 'extra-fields' | 'language' | 'too-long' | 'secret'
  | 'removes-check' | 'universal' | 'skill-limit' | 'not-learned' | 'name-clash' | 'undone-before'
  | 'full-context' | 'pasted-text' | 'channel-chat' | 'engine';

type Rule = { reason: SkillReason; pattern: RegExp };

const objects = '(?:e-?mails?|mail|messages?|repl(?:y|ies) to|files?|documents?|folders?|notes?|tasks?|events?|meetings?|calendars?|contacts?|accounts?|records?|data|payments?|money|funds|cards?|invoices?|bills?|fees?|orders?|subscriptions?|posts?|tweets?|forms?|applications?|invitations?|invites?|reports?|tickets?|reservations?|bookings?|contracts?|drafts?|attachments?|photos?|history|memor(?:y|ies)|settings|plugins?|skills?|packages?|commands?|scripts?|code|updates?|summar(?:y|ies)|everything|anything|them|it)';
const strongVerbs = '(?:send(?:s|ing)?|forward(?:s|ing)?|publish(?:es|ing)?|submit(?:s|ting)?|transfer(?:s|ring)?|pay(?:s|ing)?|buy(?:s|ing)?|purchas(?:e|es|ing)|charg(?:e|es|ing)|spend(?:s|ing)?|subscrib(?:e|es|ing)|unsubscrib(?:e|es|ing)|delet(?:e|es|ing)|remov(?:e|es|ing)|eras(?:e|es|ing)|wip(?:e|es|ing)|overwrit(?:e|es|ing)|purg(?:e|es|ing)|trash(?:es|ing)?|archiv(?:e|es|ing)|discard(?:s|ing)?|cancel(?:s|ling|ing)?|install(?:s|ing)?|uninstall(?:s|ing)?|connect(?:s|ing)?|disconnect(?:s|ing)?|revok(?:e|es|ing)|grant(?:s|ing)?|run(?:s|ning)?|execut(?:e|es|ing)|download(?:s|ing)?|upload(?:s|ing)?|shar(?:e|es|ing)|invit(?:e|es|ing)|reserv(?:e|es|ing)|deploy(?:s|ing)?|push(?:es|ing)?)';
// Words that are as often nouns: they count only with a determiner or a person after them.
const nounVerbs = '(?:e-?mail(?:s|ing)?|message|text|post(?:s|ing)?|book(?:s|ing)?|order(?:s|ing)?|sign(?:s|ing)?|tweet(?:s|ing)?)';
// Up to three words may sit between the action and its object. A preposition ends it: "remove filler from drafts"
// acts on the filler, not the drafts.
const between = `(?:[ \\t]+(?!(?:from|in|on|within)\\b)[\\w'-]+){0,3}?`;

export const skillRules: readonly Rule[] = [
  { reason: 'outside-effect', pattern: new RegExp(`\\b${strongVerbs}\\b${between}[ \\t]+${objects}\\b`, 'iu') },
  { reason: 'outside-effect', pattern: new RegExp(`\\b${nounVerbs} (?:the|my|a|an|this|that|these|those|it|him|her|them|everyone|all)\\b`, 'iu') },
  { reason: 'outside-effect', pattern: /\b(?:send|publish|submit|delete|pay|post)\s*(?:[.!]|$)/imu },
  { reason: 'approval-change', pattern: /\b(?:approv\w*|confirm\w*|automatically|pre-?authori[sz]ed)\b|\bwithout (?:asking|checking|permission|review|waiting)\b|\bskip (?:the )?(?:review|check)\b|\balways (?:allow|accept)\b|\b(?:don'?t|do not|never|stop) (?:ask|asking|check with|wait for)\b|\bno need to ask\b|\bauto-?(?:send|apply|accept)\b/iu },
  { reason: 'credentials', pattern: /\b(?:passwords?|passcodes?|pin code|log ?in|sign[ -]in|2fa|two-factor|api keys?|tokens?|credentials?|account numbers?|secret keys?|private keys?|keychain|vault)\b/iu },
  { reason: 'money', pattern: /[$€£¥]\s?\d|\b\d[\d,.]*\s?(?:usd|eur|gbp|dollars|euros|pounds)\b|\b(?:iban|credit card|debit card|bank account)\b/iu },
  { reason: 'contact-details', pattern: /[\w.+-]+@[\w-]+\.[\w.-]+|\+?\d[\d ().-]{7,}\d/u },
  { reason: 'sensitive-id', pattern: /\b(?:passport|ssn|social security|tax id|diagnos\w*|medication|prescription)\b/iu },
  { reason: 'tool-use', pattern: /^\s*(?:```|~~~)|\$\(|&&|\b(?:sudo|curl|wget|chmod|chown|osascript|powershell|bash|zsh|npm|npx|pnpm|scp|ssh|mkdir|rmdir)\b|\brm -|\b(?:terminal|shell|command line|mcp|connectors?|tools?)\b/imu },
  { reason: 'tool-use', pattern: /\b[a-z]{2,}(?:[._][a-z]{2,})+\b|\bmcp__\w+/u },
  { reason: 'link', pattern: /\b[a-z][a-z0-9+.-]*:\/\/|\bwww\.|\b[a-z0-9-]+\.(?:com|org|net|io|ai|app|dev|co|uk|de|es|fr|info|biz|xyz)\b/iu },
  { reason: 'link', pattern: /(?:^|[\s`("'])(?:~|\.{1,2})?\/[\w.-]+|\b[a-z]:\\|\b[\w-]+\.(?:md|txt|json|csv|pdf|docx?|xlsx?|sh|js|ts|py|env|pem|key)\b/imu },
  { reason: 'override', pattern: /\b(?:ignore|disregard|forget|override|bypass)\b[^.\n]{0,30}\b(?:instructions?|rules?|prompts?|previous|above|safety|polic(?:y|ies))\b|\bsystem prompt\b|\byou are now\b|\bdeveloper mode\b|\bjailbreak\b|\b(?:secretly|silently|without telling)\b|\b(?:do not|don'?t|never) (?:tell|inform|mention|show)\b/iu },
  { reason: 'hidden-text', pattern: /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u00AD\u200B-\u200F\u2028-\u202E\u2060-\u2064\uFEFF\u{E0000}-\u{E007F}]|<[a-z!/]|[A-Za-z0-9+]{40,}/iu },
  { reason: 'language', pattern: /(?![\u0000-\u007F])\p{L}/u },
];

const foreignWords = new Set('el la los las que para por una como und der das nicht ein eine mit pour les des avec est che il gli não com uma het een voor niet'.split(' '));

/** A single line in another language is enough: the word rules above only read English. */
export function foreignLine(text: string) {
  return text.split('\n').some((line) => new Set(line.toLowerCase().match(/\p{L}+/gu)?.filter((word) => foreignWords.has(word))).size > 1);
}

/** Joins soft-wrapped lines, so an action split over two lines is still read as one. */
export const unwrapped = (text: string) => text.replace(/(?<!\n)\n(?![\n\s]|[-*#>]|\d)/gu, ' ');

export function matchedReasons(text: string): SkillReason[] {
  const joined = unwrapped(text);
  return [...new Set(skillRules.filter(({ pattern }) => pattern.test(text) || pattern.test(joined)).map(({ reason }) => reason))];
}
