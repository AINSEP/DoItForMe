# Agentic plugins

Portable manifests, skills, references, and MCP declarations. Vendor requests run in the plugin's stdio server. Do It For Me discovers bundles from their manifests and uses `extensions.difm` for host contributions such as guidance, task types, feed parsers, channel settings, and OAuth approval policy.

Bundled plugins can declare read-only chat tools or host-service methods. The host starts those methods from the installed revision and supplies secrets only for an explicitly connected channel or OAuth account. Skills and manifests contain no credentials. The host owns durable records, grants and approvals.
