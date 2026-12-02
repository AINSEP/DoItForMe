import { redactSecrets as redactWithJini, redactSecretsWithCounts } from '@jini-ai/core';

type Options = NonNullable<Parameters<typeof redactWithJini>[1]>;
const credentialField = /^(?:(?:.*[_-])?(?:password|passwd|secret|api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|private[_-]?key|authorization|cookie|set-cookie|bearer|credential)|token|otp|cvv)$/i;
const marker = '[REDACTED:credential]';

// Each app process owns a single profile. Exact values stay in memory and never cross IPC.
const knownSecrets = new Set<string>();

export function rememberSecret(value: string | undefined) {
  if (value) knownSecrets.add(value);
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

function redactField([key, value]: [string, unknown], options: Options): [string, unknown] {
  const safeKey = redactSecrets({ input: key }, options);
  const secret = value != null && (credentialField.test(key) || /(?:Password|Token|ApiKey|Secret|Credential|PrivateKey)$/.test(key));
  return [safeKey, secret && options.policy !== 'exact-only' ? marker : redactData(value, options)];
}

/** Use on JSON data at disclosure boundaries, where credential fields must be safe even for arbitrary values. */
export function redactData<T>(value: T, options: Options = {}): T {
  if (typeof value === 'string') return redactSecrets({ input: value }, options) as T;
  if (Array.isArray(value)) return value.map((item: unknown) => redactData(item, options)) as T;
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) return value;
  return Object.fromEntries(Object.entries(value).map((entry) => redactField(entry, options))) as T;
}

export function redactError(error: unknown): string {
  if (error instanceof Error) return redactSecrets({ input: error.stack ?? error.message });
  return typeof error === 'string' ? redactSecrets({ input: error }) : 'The operation failed.';
}
