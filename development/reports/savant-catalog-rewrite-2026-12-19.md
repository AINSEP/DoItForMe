# Savant catalog rewrite

F03 · Uncontrolled resource consumption

The rewrite starts from `origin/main` at `7fb63d7c`. DIFM accepts catalogs of up to 512 tools, descriptions of up to 2,048 UTF-16 code units, up to 1 MiB of serialized catalog data, and up to 64 nesting levels. Discovery refuses catalogs that exceed a budget and retains the last usable catalog and grants. Plugin post-write declarations allow up to 64 tool names per mapping.

## Verification

| Focused catalog and approval suite | Passed | Failed |
| --- | ---: | ---: |
| Before the fix | 7 | 6 |
| After the fix | 13 | 0 |

The desktop suite passed all 319 tests, and the existing connection and OAuth adapter suites passed all four. The full gates and the pre-push quick checks passed.

Jini check: `@jini-ai/mcp/federation` for admission and registration.

JINI GAP: Expose configurable tool-count and serialized-byte budgets for paginated federation discovery.
