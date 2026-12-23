import { z } from 'zod';
import { mcpSourceInput, type ConnectorMatch, type ConnectorSearchResult } from '@difm/contracts';

const entry = z.strictObject({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
  title: z.string().trim().min(1).max(100),
  publisher: z.string().trim().min(1).max(100),
  description: z.string().trim().min(1).max(300),
  url: z.url({ protocol: /^https$/ }),
}).refine(({ url, title }) => mcpSourceInput.safeParse({ transport: 'http', url, label: title }).success, {
  path: ['url'], message: 'Use an address without credentials, a query or a fragment.',
});

const listing = ({ id, title, publisher, description, url }: z.infer<typeof entry>): ConnectorMatch => ({
  id: `directory:${id}`, name: id, publisher, title, description, version: '1', transport: 'remote', remoteUrl: url,
  auth: 'oauth', requiredHeaders: [], verifiedPublisher: true, source: 'curated',
});

/** Reads each entry on its own, so one mistake is named and the other services still show. */
export function readConnectorDirectory({ entries, query = '' }: { entries: readonly unknown[]; query?: string }): ConnectorSearchResult {
  const listings: ConnectorMatch[] = [];
  const problems: string[] = [];
  const wanted = query.toLowerCase();
  for (const [index, raw] of entries.entries()) {
    const parsed = entry.safeParse(raw);
    if (!parsed.success) {
      const fields = parsed.error.issues.map((issue) => issue.path.join('.') || 'entry');
      problems.push(`Connector entry ${index + 1} is not valid: ${[...new Set(fields)].join(', ')}.`);
    } else if ([parsed.data.id, parsed.data.title, parsed.data.description].some((text) => text.toLowerCase().includes(wanted))) {
      listings.push(listing(parsed.data));
    }
  }
  return { listings, nextCursor: null, problems };
}
