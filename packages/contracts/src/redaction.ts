import { redactSecrets as redactWithJini, redactSecretsWithCounts } from '@jini-ai/core';

type Options = NonNullable<Parameters<typeof redactWithJini>[1]>;
const credentialField = /^(?:(?:.*[_-])?(?:password|passwd|secret|api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|private[_-]?key|authorization|cookie|set-cookie|bearer|credential)|token|otp|cvv)$/i;
const marker = '[REDACTED:credential]';

// Each app process owns a single profile. Exact values stay in memory and never cross IPC.

// App-minted values (vault key, OAuth and session tokens) are always remembered. A user's saved
// secret is remembered under its record id, so Trash or turning "Redact in chat" off forgets it.
const appSecrets = new Set<string>();
const userSecrets = new Map<string, ReadonlySet<string>>();
let knownSecrets: readonly string[] = [];

export const exactSecretMinimum = { length: 8, lettersOnly: 12 } as const;
export const tooShortToRedact = 'Too short to hide in chat. Values need at least 8 characters, or 12 when they are only letters.';

/** Short values and short plain words ("ad", "Jordan") would hide ordinary text; only patterns cover them. */
export function exactRedactable(value: string | undefined | null): value is string {
  if (!value || value.length < exactSecretMinimum.length) return false;
  return !(value.length < exactSecretMinimum.lettersOnly && /^\p{L}+$/u.test(value));
}

function refresh() {
  knownSecrets = [...new Set([...appSecrets, ...[...userSecrets.values()].flatMap((values) => [...values])])];
}

/** Remember an app-minted value, or one value of a user secret under `owner` (its vault record id). */
export function rememberSecret(value: string | undefined, owner?: string) {
  if (!exactRedactable(value)) return;
  if (owner === undefined) appSecrets.add(value);
  else userSecrets.set(owner, new Set([...userSecrets.get(owner) ?? [], value]));
  refresh();
}

/** For Jini's run lifecycle, which must mask saved values before it cuts a failure text to length. */
export function knownSecretValues() {
  return knownSecrets;
}

/** Stop redacting every value remembered for one user secret (Trash, delete or "Redact in chat" off). */
export function forgetSecret(owner: string) {
  if (userSecrets.delete(owner)) refresh();
}

function policy(options: Options): Options {
  return { redactPii: false, ...options, exactSecrets: [...knownSecrets, ...(options.exactSecrets ?? [])] };
}

export function redactSecrets(input: { input: string }, options: Options = {}) {
  return redactWithJini(input, policy(options));
}

export function redactUserText({ text }: { text: string }, { secretField = false } = {}) {
  if (secretField && text) return { text: marker, secretRedacted: true, count: 1 };
  const { redacted, counts } = redactSecretsWithCounts({ input: text }, policy({}));
  const count = Object.values(counts).reduce((sum, count) => sum + count, 0);
  return { text: redacted, secretRedacted: count > 0, count };
}

type Redact = (text: string) => string;

// Records repeat their field names and most short values. Each string costs a full rule pass, so one
// disclosure redacts each distinct short string once. Nothing is kept between calls: saved secrets change.
function remembering(options: Options): Redact {
  const seen = new Map<string, string>();
  return (text) => {
    if (text.length > 80) return redactSecrets({ input: text }, options);
    let safe = seen.get(text);
    if (safe === undefined) seen.set(text, safe = redactSecrets({ input: text }, options));
    return safe;
  };
}

function redactValue(value: unknown, options: Options, redact: Redact): unknown {
  if (typeof value === 'string') return redact(value);
  if (Array.isArray(value)) return value.map((item: unknown) => redactValue(item, options, redact));
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => {
    const safeKey = redact(key);
    const secret = item != null && (credentialField.test(key) || /(?:Password|Token|ApiKey|Secret|Credential|PrivateKey)$/.test(key));
    return [safeKey, secret && options.policy !== 'exact-only' ? marker : redactValue(item, options, redact)];
  }));
}

/** Use on JSON data at disclosure boundaries, where credential fields must be safe even for arbitrary values. */
export function redactData<T>(value: T, options: Options = {}): T {
  return redactValue(value, options, remembering(options)) as T;
}

export function redactError(error: unknown): string {
  if (error instanceof Error) return redactSecrets({ input: error.stack ?? error.message });
  return typeof error === 'string' ? redactSecrets({ input: error }) : 'No error details are available. Retry once, then check the local diagnostics.';
}

// Leave complete words behind the streaming boundary. Credential-shaped or labeled
// text is held for the final pass, where the scrubber can see the entire value.
const credentialCue = /(?:-----BEGIN|\bBearer\b|(?:[\w-]*(?:password|passwd|secret|token|credential|key|auth(?:orization)?|cookie)|pwd)["']?\s*[:=]|\/\/[^/\s?#]*:|[?&#;][\w.-]*=)/iu;

export function replyPreview(raw: string) {
  let end = raw.length - 64;
  if (end <= 0) return '';
  const cue = credentialCue.exec(raw);
  if (cue) end = Math.min(end, cue.index);
  // A remembered value can span words or lines. Check occurrences and incomplete
  // tails at the proposed character boundary before releasing any part of them.
  for (const secret of knownSecrets) end = secretBoundary(raw, end, secret);
  const boundary = raw.lastIndexOf(' ', end);
  if (boundary < 0) return '';
  const candidate = raw.slice(0, boundary + 1);
  const safe = redactSecrets({ input: candidate });
  return redactSecrets({ input: raw }).startsWith(safe) ? safe : '';
}

function secretBoundary(raw: string, end: number, secret: string) {
  const from = Math.max(0, end - secret.length + 1);
  const match = raw.indexOf(secret, from);
  if (match !== -1 && match < end) end = match;
  const tail = raw.slice(Math.max(from, raw.length - secret.length + 1));
  for (let size = tail.length; size > raw.length - end; size--) {
    if (secret.startsWith(tail.slice(-size))) return raw.length - size;
  }
  return end;
}
