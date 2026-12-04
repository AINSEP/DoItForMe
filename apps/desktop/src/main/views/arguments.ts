export function selectViewData(data: unknown, path: (string | number)[] = []): unknown {
  let value = data;
  for (const key of path) {
    if (!value || typeof value !== 'object' || !Object.hasOwn(value, key)) throw new Error('The binding path is missing in the source response.');
    value = (value as Record<string | number, unknown>)[key];
  }
  return value;
}
