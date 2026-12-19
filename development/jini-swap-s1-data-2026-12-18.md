# S1 data and web Jini swaps

- Row 44 skipped. The published OAuth token store seals a token set and generation. The MCP adapter requires one revisioned write for both the token set and the client registration, including the client secret, token endpoint and resource. Existing sealed rows still use their original reader.
- Row 46 migrates the trace provider's owned async transaction to the Jini SQLite kernel. Synchronous immediate, deferred and savepoint callers retain the compatibility helper. The trace test covers rollback, nested ownership refusal and serialization of independent transactions.
- Row 52 uses the Jini local staged writer for verified atomic publication and the object store for deletion. DIFM retains digest keys, bounded reads, staging and reference cleanup. Publishing the same digest can atomically replace the existing file with the same verified bytes.
- Row 56 uses the Jini guarded client and Node ports for pinned public reads and single-hop HTTPS probes. Desktop retains its reachability rules, limits, text MIME checks and source attribution. Jini strips custom headers across origins and bounds decoded response bytes.

Read Jini's capabilities guide and checked the published declarations installed from the DIFM lockfile. Local verification used Oxlint and tsrs. The first tsrs run needed workspace declarations, which were prepared using tsrs. The repository's test suites run in GitHub Actions.

The first CI gates run reached the rationale guard, which required moving the private-connection comment alongside the replacement binding.
