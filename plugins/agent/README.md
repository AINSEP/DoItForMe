# Agentic plugins

Portable manifests, skills, references, and MCP declarations. Vendor requests run in the plugin's stdio server. Do It For Me discovers bundles from their manifests and uses `extensions.difm` for host contributions such as guidance, task types, feed parsers, channel settings, and OAuth approval policy.

Bundled plugins can declare read-only chat tools or host-service methods. The host starts those methods from the installed revision and supplies secrets only for an explicitly connected channel or OAuth account. Skills and manifests contain no credentials. The host owns durable records, grants and approvals.

## Speech-to-text providers

A bundled agent plugin can contribute `extensions.difm.speechToText` with `server`, `tool`, `origin`, `credentialTarget`, and `maxBytes`. Declare the server as a local stdio entry in `mcp.json` and the target as an API-key credential card. The tool is reserved for the host.

After a per-file approval, the desktop host passes the selected Library blob's absolute `file` path and its `name`, `mime`, and byte `size` to the provider. The process receives only the scoped API key in `DIFM_PLUGIN_API_KEY`. The provider returns MCP structured content `{ segments: [{ startMs, endMs, text }] }` with integer offsets in milliseconds. Use an empty array for silence and a safe tool error for failures. The host validates and saves segments as WebVTT. Keep provider endpoints, format requirements, and API behavior in the plugin.
