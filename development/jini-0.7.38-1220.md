# Jini 0.7.38 and legacy static MCP OAuth

All workspace Jini packages use 0.7.38. The frozen lockfile install passed with pnpm 10.33.2 and emitted no peer warnings.

The installed `migrateGrant` contract accepts authenticated static evidence with a stored OAuth resource. Jini checks the resource and issuer metadata and requires an exact match for the sealed token endpoint. Successful cutover preserves the binding, client, resource and tokens. Contrary evidence blocks the binding and retains the envelope. `OAUTH_GRANT_DISCOVERY_UNAVAILABLE` leaves the grant usable and eligible for retry on the next use.

Legacy static proxy and managed stdio grants that omitted the OAuth resource still use the compatible read and refresh path. Jini requires a resource to start discovery. A stored issuer can still support direct migration when the rest of the sealed evidence matches.

Jini check: `@jini-ai/integrations/api-connections` `migrateGrant` and `@jini-ai/oauth` `OAuthHttpPorts`.

JINI GAP: Verify issuer provenance for authenticated legacy static grants issued without an OAuth resource while preserving resource omission during refresh.

The focused OAuth run on `8ca32ef0` passed 16 and failed 3 of 19 tests. The three regressions passed with the fix, for 19 passed and zero failed. Existing OAuth tests stayed unchanged.

The follow-up adds a synthetic expired legacy static grant. During a discovery outage, it refreshes through compatible storage and keeps both rotated tokens. When discovery recovers, the next use migrates the row with those tokens. The expanded focused run passed 16 and failed 4 of 20 on origin/main, and passed all 20 on the PR branch. The compatibility path already supported the outage, so the follow-up changes only tests and this report.
