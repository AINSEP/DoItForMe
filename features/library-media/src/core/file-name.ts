// A short trailing dot-suffix counts as an extension; a leading dot (".env") does not.
const extension = /\.[a-z0-9]{1,8}$/i;

export function splitFileName(name: string) {
  const match = extension.exec(name);
  if (!match || match.index === 0) return { base: name, extension: '' };
  return { base: name.slice(0, match.index), extension: match[0] };
}

/** Renames keep the original file extension, so a file never silently changes type. */
export function keepExtension(original: string, next: string) {
  const trimmed = next.trim();
  const { extension: kept } = splitFileName(original);
  if (!kept || !trimmed || trimmed.toLowerCase().endsWith(kept.toLowerCase())) return trimmed;
  return trimmed + kept;
}
