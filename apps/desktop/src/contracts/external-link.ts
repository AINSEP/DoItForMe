export function externalLink(raw: string) {
  if (!/^https?:\/\//iu.test(raw) || raw.length > 2048 || !URL.canParse(raw)) return;
  const url = new URL(raw);
  if (url.username || url.password) return;
  return url;
}
