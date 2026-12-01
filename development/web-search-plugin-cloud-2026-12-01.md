# Web Search plugin · 2026-12-01

Implemented on `local/web-search-plugin` from `89286f3`.

- The [Web Search bundle](../plugins/agent/web-search) follows the Weather stdio layout. Enable it in Agent Plugins to expose `web.search` through `invoke_plugin_tool`. It returns a `results` array with `title`, `url`, `snippet`, and `retrievedAt` for each match. DuckDuckGo HTML is the keyless default. Brave uses the existing host credential card and vault when selected. [DuckDuckGo HTML help](https://duckduckgo.com/duckduckgo-help-pages/features/non-javascript) · [Brave Web Search API](https://api-dashboard.search.brave.com/api-reference/web/search/get)
- Each call has an eight-second provider deadline, a one-megabyte response cap, and a default of five results with a maximum of ten. `allowDomains` and `denyDomains` are per-search filters for the result host and its subdomains. Deny rules win. The filters run after the provider responds, so a filtered search can return fewer results than requested.
- The research and comparison skills use the desktop's generic data view. Table cells can link to sources through the existing public-link bridge. The host resolves a named plugin vault reference only when the manifest's tool and argument condition match. The key goes to the scoped stdio child for that invocation.

The single local `npm run gates` run passed lint, typechecking, and production builds. Vite reported its existing large-chunk warning. Live provider responses, credential entry, and desktop rendering remain unverified.

## Owner hand-check

1. In an isolated local profile, enable Web Search and ask for five sources on a public topic. Confirm the run invokes `web.search` with DuckDuckGo, returns the expected fields, and displays clickable table sources. Check that a challenge or rate limit is surfaced as a provider error.
2. Ask for two results on a topic with known matches under a named domain, then exclude that same domain. Confirm subdomain matching, deny precedence, and an empty result for the overlapping lists. Try an input limit above ten and a domain containing a URL path to check validation.
3. Ask to compare two exact product models. Check the specifications and quoted prices against the linked manufacturer and retailer pages. Reload the chat and open a source from the restored table.
4. Ask to use Brave before a key is saved, then ask to connect Brave. Enter a key in the credential card and repeat the query. Check that Brave results render, the key stays out of chat and tool arguments, and subsequent keyless searches still use DuckDuckGo.
