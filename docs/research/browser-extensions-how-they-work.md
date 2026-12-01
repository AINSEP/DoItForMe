# How browser-control extensions and tools work

This is a read-only study of four local checkouts. Version and maturity notes describe those checkouts. The Playwright MCP package delegates to `playwright-core`, so its companion extension and backend details come from the sibling Playwright checkout cited by the DoItForMe design. That checkout is slightly newer than the dependency pinned by the MCP package. Web-only facts are labeled. CDP is the Chrome DevTools Protocol. MCP is the Model Context Protocol.

## TL;DR

- Copy Nanobrowser’s side panel and in-extension agent loop so AINSEP works with DoItForMe closed.
- Give DoItForMe an optional native messaging connection. Use the same browser policy for the panel and for external requests.
- Copy Playwright Extension’s single owner per tab. Show the current owner, group its tabs, and let the user take control back.
- Start with accessibility snapshots and document-bound refs. Add scoped text and masked screenshots for cases the snapshot misses.
- Borrow Nanobrowser’s target checks, approval UI, and handoff. Report what was dispatched separately from what changed.
- Copy Browser MCP’s reconnect and background-tab checks. Keep its broader tab discovery and raw tools out of the product API.
- Borrow Chrome DevTools MCP’s compact results and file references. Keep whole-profile debugging for development.

## Nanobrowser

**What it is.** A standalone Chrome and Edge extension. A React side panel talks to an agent loop in the MV3 service worker. The user supplies a model provider. The worker sends task context and browser observations to that provider. Tabs belong to a conversation. The extension can group them and show the same panel across the group.

```text
[User] <-> [Side panel] <-> [MV3 worker: agent loop] <-> [Model provider]
                                  |
                    [Browser controller + policy]
                                  |
                    [chrome.debugger / CDP] <-> [Conversation tabs]
```

**Manifest and attach.** Minimum Chrome 125. Required permissions are `debugger`, `tabs`, `sidePanel`, `storage`, `webNavigation`, `unlimitedStorage`, `alarms`, `offscreen`, `contextMenus`, and `scripting`. Host access is `<all_urls>`. `tabGroups`, `notifications`, `downloads`, and `downloads.open` are optional. `chrome.debugger` provides per-tab CDP. Puppeteer tracks frames and out-of-process iframes over that connection. A small in-page probe supports observation and actions. Normal control uses the debugger connection.

**Read and act.** It takes a CDP accessibility tree per frame and adds DOM and layout facts when needed. Refs point to browser node handles in a specific document. Only shown refs are accepted. It can return a compact outline, bounded page text, a diff, or a screenshot. It checks the target and dispatches mouse and key input through CDP. Navigation uses its Puppeteer-backed page adapter. Receipts distinguish input delivery, page reaction, and the expected result.

**Outside connection and safety.** The local revision has no external MCP, WebSocket, or native host. Ask is the default for detected writes. Auto can proceed, subject to site rules. Payment, access grants, and secret entry are handed to the user. The site settings offer Allow, Ask, and Block. The classifier is heuristic, and the gate enforces the result. Stop cancels pending work. Text uses masking and marked untrusted-content boundaries. The screenshot tool paints over detected sensitive regions and can refuse an image if masking fails. The product agent has no arbitrary page script, and uploads use user-provided attachments.

**Key files.** `wxt.config.ts`, `src/ui/manifest-permissions.ts`, `entrypoints/background.ts`, `src/extension/{run-manager,bindings,prompt-broker}.ts`, and `src/agent/{loop,prompt,tools}.ts`. For the driver, read `src/browser-control/host/{connection,page-port}.ts`, `src/browser-control/core/perception/{capture,masking}.ts`, `src/browser-control/core/tools/observe.ts`, and `src/browser-control/core/interaction/{classify,gate,key-guard,pointer}.ts`.

**Revision and license.** `f24c0cb`, package `0.3.0`. Apache-2.0 (`LICENSE`).

## Browser MCP

**What it is.** An extension and a local daemon that let outside AI apps use signed-in Chrome profiles. Each client starts a small MCP process over stdio. It forwards one `browser` tool to the shared daemon. The tool can run a batch of commands. Each connected profile has its own CDP bridge and Playwright connection.

```text
[Agent] <-> MCP stdio <-> [Thin process]
                                |
                       token-authenticated loopback WS
                                |
                 [Daemon: tools + Playwright + CDP bridge]
                                |
                       paired loopback WS
                                |
                 [Popup + MV3 worker] <-> chrome.debugger <-> [Tabs]
                 [Frame-removal content script, idle until asked]
```

**Manifest and attach.** MV3. Permissions are `alarms`, `debugger`, `scripting`, `storage`, `tabGroups`, `tabs`, and `webNavigation`, with `<all_urls>` host access. The daemon opens background tabs and groups them by app. It claims Playwright targets on use and handles popups. The worker attaches `chrome.debugger` to eligible tabs. The bridge presents browser-level CDP to Playwright. The extension reports eligible tab titles and URLs to the paired daemon, and `tab list` includes them. Session selection and ownership live in the daemon. The all-frame content script is for removing extension iframes that block attachment. On-demand injection is the fallback for tabs without the script.

**Read and act.** Playwright’s AI-mode ARIA tree provides refs. The daemon takes a full snapshot, then applies requested scope, depth, search, or interactive filtering. It also reads rendered text with `innerText` and takes screenshots through CDP. It resolves refs or locators, uses Playwright for clicks, fill, typing, and navigation, and offers separate fill and key-input commands. It checks background-tab visibility before input and screenshots. Some input paths use forced Playwright actions.

**Outside connection and safety.** The worker dials a loopback WebSocket. It verifies a signed daemon challenge. First pairing requires the user to compare a six-digit code and click Allow. The daemon checks the extension Origin and the HTTP Host. The extension enforces Pause and rejects privileged pages, extension stores, and some browser-wide CDP commands. Incognito and local file access depend on Chrome settings. Pairing is the approval step. The reviewed path has no general per-site approval, per-write gate, or sensitive-page masking. Page `eval` is exposed, raw CDP is optional, and the server README says file tools can access paths available to the client user.

**Key files.** `apps/extension/wxt.config.ts`, `apps/extension/src/entrypoints/frames.content.ts`, `packages/protocol/src/index.ts`, and `packages/extension-core/src/background/{browser-control,connection,debugger,exposure,cdp-policy,pairing}.ts`. Read `packages/mcp/README.md`, `packages/mcp/src/relay/{server,bridge,browser-slot}.ts`, and `packages/mcp/src/commands/{engine,snapshot,actions,commands,hidden-tabs}.ts` for the relay and tool behavior.

**Revision and license.** `a51ddc4`, MCP `2.5.0`, extension `2.2.3`. Apache-2.0 (`LICENSE`).

## Playwright MCP and Playwright Extension

**What it is.** Microsoft’s MCP wrapper for Playwright. It can launch a persistent or isolated profile, connect to Chromium CDP, or use a companion extension for an existing Chrome or Edge profile. The diagram shows the extension path.

```text
[Agent] <-> MCP stdio / HTTP <-> [Playwright MCP + browser backend]
                                             |
                                      [Playwright CDP relay]
                                             |
                                         loopback WS
                                             |
[Connect / Manage pages] <-> [MV3 worker] <-> chrome.debugger <-> [Owned tabs]
```

**Manifest and attach.** The server itself needs no extension manifest. The companion is MV3 with `debugger`, `activeTab`, `tabs`, `tabGroups`, `storage`, and `<all_urls>` host access. The worker attaches `chrome.debugger` to owned tabs. One registry owns the assignment. A client can get tabs the user selects, tabs it creates, popups, or tabs added to its group. The worker only relays commands and events for that client’s tabs. Normal page automation runs through Playwright and CDP.

**Read and act.** Playwright builds an AI-mode ARIA snapshot from the page DOM. Roles, names, states, visible text, and frame-aware refs let an agent locate elements. The MCP backend can take screenshots and return targeted text through evaluation. Click, fill, type, and navigate use Playwright locators and page APIs, with actionability checks on normal locator clicks. Common actions can return a fresh snapshot.

**Outside connection and safety.** The MCP server uses stdio by default and supports HTTP. The connect page asks the user to grant tabs. The worker opens the loopback WebSocket. A profile token can automate connection approval and starts the client with a blank tab. The Manage page can disconnect clients or rotate the token. The worker refuses selected CDP methods that affect the browser beyond the tab. The MCP README documents workspace file limits, origin filters that do not cover redirects, and best-effort text redaction. The MCP tool set includes page evaluation. The reviewed path has no consumer-style per-write approval, general screenshot masking, or prompt-injection defense.

**Key files.** In `playwright-mcp`, read `README.md`, `package.json`, `cli.js`, `index.js`, and `tests/click.spec.ts`. In the sibling `playwright` checkout, read `packages/extension/{manifest.json,design.md}`, `packages/extension/src/{tabRegistry,ownedTab,cdpPolicy}.ts`, `packages/extension/src/ui/connect.tsx`, `packages/playwright-core/src/server/chromium/crExtensionRelay.ts`, `packages/injected/src/ariaSnapshot.ts`, and `packages/playwright-core/src/tools/backend/{tab,snapshot,form,screenshot,response}.ts`.

**Revision and license.** MCP `2337aff`, package `0.0.86`. Sibling Playwright `a804c19`, companion manifest `0.6.0`. Apache-2.0 in both checkouts (`LICENSE`).

## Chrome DevTools MCP

**What it is.** Google’s Chrome debugging and automation server. Puppeteer drives Chrome through a browser-level connection. Tools also cover console output, network requests, and performance traces.

```text
[Agent] <-> MCP stdio <-> [Node server + Puppeteer]
                                    |
                         browser-level debugger connection
                                    |
                           [Chrome profile and pages]
```

**Manifest and attach.** It needs no browser extension or extension permissions. It normally launches Chrome with a dedicated profile. It can also connect to a browser URL or a CDP WebSocket. On Chrome 144 or later, `--autoConnect` can attach to running Chrome after the user enables remote debugging and approves the connection in Chrome. The server can see all open windows in the selected profile. It lists pages and selects a page by ID. There is no per-agent tab ownership in Chrome.

**Read and act.** Puppeteer reads a text accessibility snapshot that includes iframes. It assigns a `uid` using the document loader and backend node identity and reuses it while that identity stays present. The current snapshot resolves actions back to DOM handles. The server also exposes screenshots and page text through script evaluation. It can save large results to files. It clicks and fills via Puppeteer handles or locators, supports coordinate clicks and keyboard input, and navigates with the Puppeteer page API.

**Outside connection and safety.** The agent starts an MCP process over stdio. No extension relay or native messaging host is required. Chrome can approve attachment as a whole. The server has optional URL patterns, tool category controls, JavaScript evaluation controls, and network-header redaction. File tools can be limited to workspace roots. The reviewed path has no site-by-site user prompts, high-impact action confirmation, general page masking, or prompt-injection defense. The README warns that browser data is visible to the MCP client. Usage statistics are enabled by default and can be disabled.

**Key files.** `src/bin/chrome-devtools-mcp-main.ts`, `src/BrowserManager.ts`, `src/McpContext.ts`, `src/TextSnapshot.ts`, `src/McpPage.ts`, `src/tools/{snapshot,screenshot,input,pages,script}.ts`, and `docs/{configuration,advanced-usage,design-principles}.md`.

**Revision and license.** `597b029`, package `1.14.0`. Apache-2.0 (`LICENSE`).

## Comparison

Setup and maturity are assessments of the checked-out docs, release packaging, and tests. No setup or live tests were performed.

| Project | Connection | Tab model | Page reading | Actions | Safety | Setup friction | Maturity | License |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Nanobrowser | Internal extension messaging and model API | Conversation-owned tabs and optional groups | CDP AX and DOM, text, masked screenshots | Guarded CDP input, Puppeteer navigation | Site rules, write approvals, handoff, masking | Extension and model setup | Store extension, `0.3.0`, dedicated browser fixtures | Apache-2.0 |
| Browser MCP | MCP stdio, local daemon, paired WebSocket | App groups, background tabs, multiple profiles, eligible-tab discovery | Playwright AI ARIA refs, text, screenshots | Batched commands and Playwright actions | Pairing, Stop, privileged-page and CDP restrictions | Extension, MCP config, compare code | Published `2.5.0` server, reconnect tests and evals | Apache-2.0 |
| Playwright MCP | MCP stdio or HTTP, launch or CDP, optional WebSocket extension | Persistent or isolated profile, exclusive ownership in extension mode | Playwright AI ARIA refs, evaluation, screenshots | Typed tools and Playwright locators | Scoped extension grants, CDP restrictions, file roots, best-effort redaction | MCP config, plus extension approval for signed-in tabs | Published `0.0.86` wrapper, established automation engine | Apache-2.0 |
| Chrome DevTools MCP | MCP stdio, browser-level Puppeteer connection | Dedicated profile by default, whole selected profile when attaching | AX snapshots with UIDs, evaluation, screenshots, DevTools data | Puppeteer handles, keyboard and pointer input | Attach consent, configurable URL and tool restrictions | MCP config, plus Chrome consent for live profile | Published `1.14.0` tool, broad debugging support and tests | Apache-2.0 |

### Other comparisons (web only)

- **mcp-chrome (hangwin).** The MIT-licensed extension uses a registered native messaging bridge. Its docs show local Streamable HTTP and stdio MCP options, CSS-selector actions, and page text and screenshots. It is a packaging reference for a third-party host. [Project README](https://github.com/hangwin/mcp-chrome/blob/master/README.md) · [Contributor docs](https://github.com/hangwin/mcp-chrome/blob/master/docs/CONTRIBUTING.md)
- **Browser Use.** The upstream 1.0 README describes a Python agent that generates code against raw CDP. It supports fresh local, existing Chrome, and hosted browsers. Its programmatic action surface is broader than the one proposed here. [Browser Use README](https://github.com/browser-use/browser-use/blob/main/README.md)
- **Stagehand.** Browserbase’s MIT-licensed SDK offers `observe`, `act`, and `extract`. `observe` can return a selector and intended method before an action runs. This is a useful interface comparison for separating discovery from execution. [Stagehand overview](https://www.browserbase.com/stagehand/) · [Observe documentation](https://docs.stagehand.dev/v3/basics/observe)

## Claude in Chrome (web only)

- The toolbar button opens a side-panel chat. Users can ask Claude to read or compare tabs, navigate, click, type, and fill forms. Users can drag tabs into Claude’s group to share them. Anthropic documents permissions including `sidePanel`, `scripting`, `debugger`, `tabs`, `tabGroups`, and `nativeMessaging`. [Getting started](https://support.claude.com/en/articles/12012173-get-started-with-claude-in-chrome)
- The Cowork side panel defaults to automatic review. The user can choose manual approval or skip mode. On sites that require additional approval, the user can allow once, always allow, or decline. Site grants can be revoked. Some actions still ask, including sensitive input and granting access. Purchases and financial transactions are prohibited. Anthropic documents site blocks for categories such as adult and known pirated content, and approval before accessing financial sites. [Permissions guide](https://support.claude.com/en/articles/12902446-claude-in-chrome-permissions-guide) · [Safety guide](https://support.claude.com/en/articles/12902428-use-claude-in-chrome-safely)
- Claude Code can connect with `--chrome` or `/chrome`. On first enablement it installs a native messaging host configuration and prompts the user to connect. Its documented `claude-in-chrome` MCP tools can work in visible, session-grouped tabs that share the user’s login state. Login or CAPTCHA can trigger a user handoff. [Claude Code integration](https://code.claude.com/docs/en/chrome)

## Recommendations for AINSEP in Chrome

### Architecture to copy

```text
[Side-panel chat + in-extension agent] -------------------+
                                                         |
[Outside agent] <-> MCP <-> [DoItForMe + native host]     |
                                    |                    |
                           Chrome native messaging       |
                                    |                    |
                                    v                    v
                          [Extension-owned session policy and tools]
                                            |
                                   chrome.debugger / CDP
                                            |
                                       [Owned tabs]
```

- **Standalone changes the controller’s placement.** DoItForMe’s proposal puts the browser engine in Electron and excludes `sidePanel` in v1. For AINSEP, follow Nanobrowser and keep the Chrome controller and agent path in the extension. Let DoItForMe translate its MCP tools to typed extension requests. Keep the Electron pane’s engine placement independent. Share tool contracts and expected policy behavior across both surfaces.
- **Keep ownership and Stop close to Chrome.** The design’s one-owner rule agrees with Playwright Extension. Copy its ownership registry and tab sharing. Borrow Browser MCP’s visibility checks and reconnect behavior. Keep unshared tab metadata out of the external API. Use native messaging first, as the design proposes. Anthropic’s docs now confirm the Claude Code host registration precedent. Browser MCP is the source for the optional paired WebSocket fallback.
- **Copy the observation format and enforce ref scope.** Keep Playwright-style roles and names and filter the result after capture. Browser MCP strips the main-frame prefix and restores it from the latest snapshot. That mapping alone cannot distinguish an old short token from the same token reissued in a new document. Keep document identity in the ref namespace. Borrow Nanobrowser’s masked image output, typed stale-ref errors, and action receipts.
- **Keep approvals and masking in the browser path.** Both entry points should use the same gates and visible takeover. DoItForMe’s proposal would permit payment after approval. Nanobrowser hands it to the user, and Claude prohibits agent payments. Start with user takeover for payment and credential entry. Mask sensitive outputs and require explicit file selection. Page-content markers help the model identify data. Target and permission checks provide enforcement.

### What to avoid

- Keep whole-profile CDP, caller-supplied scripts, raw CDP, and unrestricted file paths out of the agent API. A trusted transport still needs tab, site, and action checks.
- Treat an extension iframe that blocks attachment as a visible failure first. Browser MCP’s full workaround uses a persistent all-frame script and alters the page. DoItForMe’s on-demand-only design would copy only its fallback.
- Choose the site rule key explicitly. DoItForMe proposes an exact host. Nanobrowser’s `src/browser-control/core/site.ts` drops the scheme and leading `www.` and keeps nondefault ports. A credential grant needs the exact origin of the target frame.
- Keep named tools in v1. Browser MCP’s eval found lower token use for batches, but its typed baseline lacked drag, dialogs, and tabs and returned full snapshots after actions. Compare tools with matching capabilities and output budgets before choosing a batch interface. `browsermcp/packages/mcp/eval/RESULTS.md`.

### Open questions

- Who owns an active tab when the side panel and DoItForMe both request it? What happens to pending approval on transfer, disconnect, or worker restart?
- Should sharing a tab grant read access to every new origin reached from it? What should happen when a redirect, popup, or embedded frame crosses a site boundary?
- Can an in-extension controller match the actionability and frame handling of the proposed Playwright driver? Which actions need Nanobrowser-style last-moment checks to keep the approved target and actual target aligned?
- How does a user verify which desktop app is paired, revoke it, and recover when the native host is missing or blocked? Which users need the WebSocket fallback?
- Which model providers can standalone mode support, and which text, images, and history may be sent to each one? What reliably masks sensitive data in both text and screenshots on dynamic pages?

Design compared against [DoItForMe’s browser extension proposal](../browser-extension-design.md).
