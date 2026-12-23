import { z } from 'zod';

export const connectorSearchInput = z.strictObject({
  source: z.enum(['directory', 'registry']),
  query: z.string().trim().max(100).optional(),
  cursor: z.string().min(1).max(500).optional(),
});

/** One outside service that can be added by address. The shape the connectors page reads. */
export type ConnectorMatch = {
  readonly id: string;
  readonly name: string;
  readonly publisher: string;
  readonly title: string;
  readonly description: string;
  readonly version: string;
  readonly transport: 'remote';
  readonly remoteUrl: string;
  readonly auth: 'oauth' | 'headers' | 'none' | 'unknown';
  readonly requiredHeaders: readonly string[];
  readonly verifiedPublisher: boolean;
  readonly source: 'registry' | 'curated';
};

export type ConnectorSearchResult = {
  readonly listings: readonly ConnectorMatch[];
  readonly nextCursor: string | null;
  /** Directory entries that are written wrongly and so are not listed. */
  readonly problems: readonly string[];
};
