# Overnight lane A · 2026-12-01

## Job 1 · Bundle the Jini agent plugins

### What landed

Agent Plugins → Installed seeds 20 curated packages from the installed `@jini-ai/agent-plugins@0.7.3-next.3` exports. Each new row starts disabled. Seeding reconciles immutable package revisions by digest and preserves the enabled switch, local improvements, notes, and plugin data. A user-installed package with the same ID keeps precedence. DIFM supplies host guidance for Higgsfield and the two chart plugins.

Higgsfield's connect card starts browser OAuth. The desktop host seals credentials into `app.db` with Jini's AES-GCM sealer and an endpoint-bound vault record. Integrations manages individual tool grants. Jini federation freezes the proposed tool call for the native dialog, and DIFM rechecks the current connection, grants, and task policy before dispatch. Generation and unclassified Higgsfield operations require one confirmation per call. The reviewed discovery and polling tools use read grants when their live annotations permit it.

Included packages are `calendly`, `charts-echarts`, `charts-recharts`, `composio`, `ffmpeg-transcode`, `github`, `google-workspace`, `higgsfield-media`, `jev`, `kuinetic`, `meilisearch`, `opentelemetry`, `posthog`, `resend`, `sentry`, `shadcn-ui`, `slide-design`, `software-engineering`, `supabase`, and `ui-ux-design`.

### Skipped packages

| Packages | Reason |
| --- | --- |
| `wordpress`, `site-import`, `site-compliance` | CMS, site migration, and hosted-site compliance workflows. |
| `netlify`, `vercel`, `github-pages`, `cloudflare`, `fly`, `railway`, `render`, `s3-compatible` | Published skills focus on site or deployment operations. |
| `formspree`, `google-forms` | Integrate with a site's form delivery. |
| `shopify`, `commerce`, `stripe` | Storefront, hosted checkout, and site payments. |
| `google-login` | Site member sign-in and hosted Supabase Auth setup. |
| `langfuse` | Provider-only site tracing contribution. |

### Where to look

- `apps/desktop/src/main/plugins/bundled-catalog.ts` resolves the curated package exports and seeds the existing plugin registry. `bundled-guidance.ts` supplies host-specific guidance.
- `apps/desktop/src/main/plugins/higgsfield-*.ts` binds the hosted endpoint, published connect-card declaration, and native approval. `apps/desktop/src/main/desktop-{mcp,vault}-wiring.ts` composes the existing external MCP service and injects the vault.
- `apps/desktop/src/renderer/pages/agent-plugins/PluginConnectCard.tsx` renders the browser sign-in action. `packages/mcp-oauth/` composes published Jini OAuth and vault primitives behind an injected API.

### Owner walkthrough

1. Open **Agent Plugins → Installed**. Look for the **Bundled** label and **Disabled** switch. Open a plugin's details to inspect package files, local improvements, notes, and data. Save a note and reopen it after relaunching.
2. Enable **Higgsfield**. In **Connect Higgsfield**, click **Sign in with browser**, sign in, and return to **Integrations → External MCP**. Check readiness and allow **read** for a discovery or status tool. After a restart, use **Check connection** to reopen the saved connection.
3. Start a Codex or Claude Code chat and ask what image or video models the connected account offers. For an image request, grant **Allow writes** to the advertised generator and start a fresh chat with external writes enabled. When the desktop dialog appears, choose **Cancel** to exercise the no-spend path. Confirm only if you want the displayed request to run against your workspace credits.
4. If a task plugin such as Apply to Jobs enforces read-only external tools, turn it off before starting a generation chat.

### Gaps and Jini requests

- The verification was limited to the requested build, typecheck, and gates commands. Live OAuth, generation, approval clicks, and packaged startup on macOS and Windows still need an owner walkthrough.
- Higgsfield says existing dynamically registered clients stop working on **January 1, 2027**. The sign-in implementation uses dynamic registration. Continuing after that date requires a publicly hosted Client ID Metadata Document and a compatible callback. For Jini, expose a desktop metadata-client identity and redirect receiver that the host can supply to the OAuth flow. [Higgsfield migration notice](https://higgsfield.ai/blog/higgsfield-mcp-moves-to-cimd)
- Vendor-specific host contributions and credential schemes outside the Higgsfield browser flow await their own desktop wiring. Chart rendering currently supports pies. Generated assets are available in Higgsfield Assets or through the returned URL.
- DIFM uses a narrow synchronous SQLite vault adapter on the existing `app.db` handle. For Jini, expose a vault persistence adapter for hosts sharing a `node:sqlite` handle with synchronous feature writers, plus a desktop connect-card binder.

### Commits

- `9d2551d` Seed the curated Jini agent plugin catalog.
- `7d114ed` Connect Higgsfield with encrypted OAuth and call approval.

The root gates, typecheck, and build passed. The `@difm/mcp-oauth` workspace typecheck and build passed as well.
