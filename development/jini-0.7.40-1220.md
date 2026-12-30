# Jini 0.7.40 and managed stdio OAuth grants

Updated all 120 workspace Jini declarations. Frozen installation passed with pnpm 10.33.2 and no peer warnings.

The published integrations types expose `configuredIssuer` for legacy grants without a resource or discovery URL. Jini verifies the exact issuer and sealed token endpoint against metadata and retains resource omission. The bundled managed stdio declaration provides the trust anchor. Metadata requests use a separate issuer-origin guard, while sign-in and token refresh retain their existing endpoint checks. A mismatch blocks the affected binding and retains its sealed grant.

Compatible read and refresh remain for usable schema 1 grants deferred by `OAUTH_GRANT_DISCOVERY_UNAVAILABLE` and for usable schema 1 grants lacking sealed issuer evidence and a way to establish it. The latter includes callers without a discovery transport and static evidence with no resource, discovery URL, or configured issuer.

Focused OAuth tests on `d66a71d9` with the new regression tests were 15 passed and 4 failed. On the branch all 19 passed. The existing OAuth tests stayed unchanged.

Jini check: `@jini-ai/integrations/api-connections` `migrateGrant` with `configuredIssuer` and `@jini-ai/oauth` `refreshAccessToken`.
