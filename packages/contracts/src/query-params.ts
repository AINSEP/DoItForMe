export interface QueryParams extends Iterable<[string, string]> {
  get(name: string): string | null;
  set(name: string, value: string): void;
  toString(): string;
}

// Both hosts provide WHATWG form encoding. Keep the platform type surface here
// so the codecs share exact escaping rules without a Node or DOM dependency.
export const QueryParams = (globalThis as typeof globalThis & {
  URLSearchParams: new (input?: string | [string, string][]) => QueryParams;
}).URLSearchParams;
