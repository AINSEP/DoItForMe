# Jini 0.7.39 and legacy MCP OAuth grants without a resource

The pinned pnpm 10.33.2 resolved all 120 workspace declarations to 0.7.39. Frozen installation passed without peer warnings.

Jini's published integrations types and implementation accept a host `discoveryUrl` for static evidence that omits `resource`. The host's guarded HTTP transport remains in effect. A verified grant preserves its client and token endpoint, stores a null OAuth resource, and refreshes through `@jini-ai/oauth` without a resource parameter. Exact endpoint mismatch blocks only the affected grant and keeps its envelope. A retryable discovery error leaves the old grant usable.

Usable schema 1 rows still use compatible read and refresh when discovery returns `OAUTH_GRANT_DISCOVERY_UNAVAILABLE`, when issuer-less evidence has no discovery transport, or when issuer-less static evidence has neither a stored resource nor an explicit discovery URL. Google Calendar and the HTTP proxy path use the declared endpoint. The managed Gmail stdio declaration has a local command and OAuth provider endpoints, so issuer-less rows keep their current login. No provider endpoint is substituted for an MCP URL.

The focused OAuth run passed 12 and failed 3 of 15 tests on the base. All 15 passed after the change. One assertion from #186 covered the old unconditional no-resource fallback. Its test now exercises the same fallback directly through a vault caller without discovery. Other pre-existing tests stayed unchanged.

Jini check: `@jini-ai/integrations/api-connections` `migrateGrant` and `@jini-ai/oauth` `refreshAccessToken`.

JINI GAP: Verify authenticated legacy static grants for local MCP transports from a trusted configured issuer when no MCP discovery URL exists, retaining exact token-endpoint matching and resource omission.
