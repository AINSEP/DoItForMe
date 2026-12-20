# Jini 0.7.37 and MCP OAuth cutover

Upgraded all workspace Jini declarations to 0.7.37 with pnpm 10.33.2. The frozen install passed with no peer warnings.

The published integrations types and implementation confirm that `migrateGrant` verifies the resource with RFC 9728, finds the issuer with RFC 8414, and requires the exact stored token endpoint. Transient discovery failures return a retryable error without blocking the row. DIFM supplies the legacy credentials and the connection's existing guarded HTTP transport.

The focused OAuth run on main (`17f4a451`) passed 12 tests and failed the 3 new discovery tests. All 15 passed with the cutover. The existing OAuth tests were left intact. Legacy static rows without issuer evidence and temporarily unavailable discovery still use the compatible path.
