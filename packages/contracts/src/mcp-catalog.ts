export const maxMcpCatalogTools = 10_000;
export const maxMcpDescriptionLength = 16_384;
export const maxMcpCatalogBytes = 10 * 1024 * 1024;
const maxCatalogDepth = 64;
const encoder = new TextEncoder();

export class McpCatalogBudgetError extends Error {
  readonly code = 'MCP_CATALOG_BUDGET';

  constructor(message: string) {
    super(message);
    this.name = 'McpCatalogBudgetError';
  }
}

export function assertMcpCatalogCount(count: number, limit = maxMcpCatalogTools): void {
  if (count > limit) throw new McpCatalogBudgetError(`MCP catalog exceeds ${limit} tools.`);
}

type ChargeBytes = (count: number) => void;

function chargeScalar(value: unknown, charge: ChargeBytes): void {
  // UTF-16 length is a lower bound on the number of serialized UTF-8 bytes.
  // Check it before allocating any escaped string or UTF-8 buffer.
  if (typeof value === 'string' && value.length > maxMcpCatalogBytes) charge(value.length);
  charge(encoder.encode(JSON.stringify(value) ?? 'null').length);
}

function chargeArray(items: readonly unknown[], depth: number, charge: ChargeBytes): void {
  charge(2);
  for (let index = 0; index < items.length; index += 1) {
    if (index > 0) charge(1);
    chargeValue(items[index], depth, charge);
  }
}

function chargeObject(object: Record<string, unknown>, depth: number, charge: ChargeBytes): void {
  charge(2);
  let separator = 0;
  for (const key in object) {
    if (!Object.hasOwn(object, key)) continue;
    charge(separator + 1);
    chargeScalar(key, charge);
    chargeValue(object[key], depth, charge);
    separator = 1;
  }
}

function chargeValue(value: unknown, depth: number, charge: ChargeBytes): void {
  if (depth > maxCatalogDepth) throw new McpCatalogBudgetError(`MCP catalog exceeds ${maxCatalogDepth} levels of nesting.`);
  if (Array.isArray(value)) chargeArray(value, depth + 1, charge);
  else if (value !== null && typeof value === 'object') chargeObject(value as Record<string, unknown>, depth + 1, charge);
  else chargeScalar(value, charge);
}

/** Bound serialization of JSON data before storing it or processing schemas. */
export function assertMcpCatalogBytes(value: unknown): void {
  let remaining = maxMcpCatalogBytes;
  chargeValue(value, 0, (count) => {
    remaining -= count;
    if (remaining < 0) throw new McpCatalogBudgetError(`MCP catalog exceeds ${maxMcpCatalogBytes} serialized bytes.`);
  });
}

export function assertMcpCatalogBudget(tools: readonly { description?: string | undefined }[], limit = maxMcpCatalogTools): void {
  assertMcpCatalogCount(tools.length, limit);
  for (const tool of tools) {
    if ((tool?.description?.length ?? 0) > maxMcpDescriptionLength) {
      throw new McpCatalogBudgetError(`MCP tool description exceeds ${maxMcpDescriptionLength} characters.`);
    }
  }
  assertMcpCatalogBytes(tools);
}

/** Exclude all copies of ambiguous names and preserve the order of unique tools. */
export function uniqueMcpCatalogTools<T extends { name: string }>(tools: readonly T[]): T[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const { name } of tools) {
    if (seen.has(name)) duplicates.add(name);
    else seen.add(name);
  }
  return tools.filter(({ name }) => !duplicates.has(name));
}
