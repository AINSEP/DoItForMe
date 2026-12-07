export function externalLink(raw: unknown) {
  if (typeof raw !== 'string' || raw.length > 2048 || !/^https?:\/\//iu.test(raw) || !URL.canParse(raw)) return;
  const url = new URL(raw);
  if (url.username || url.password) return;
  return url;
}

export async function openExternalSafe(raw: unknown, open: (url: string) => unknown) {
  const url = externalLink(raw);
  if (!url) throw new Error('Choose a valid HTTP or HTTPS link without credentials.');
  await open(url.href);
}
