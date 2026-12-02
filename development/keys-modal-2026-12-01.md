# API keys modal · December 1, 2026

The top-bar key icon opens **Add your API keys**. The dialog groups AI model providers, installed plugin credentials, and custom keys. Custom keys record which catalog entries they work with. **Manage all secrets** opens the Secrets page, which is also available from the sidebar.

- Model provider rows come from the published Jini BYOK presets. DIFM supplies missing console links and declares read-only probes for the presets with fixed public endpoints. Azure OpenAI keeps its resource-specific setup link. Ollama needs no key.
- Installed plugin rows use Jini credential cards, MCP bearer declarations, and DIFM’s existing OAuth and messaging contributions. The browser sign-in action uses the registered host connection, such as Higgsfield. This branch’s Google Workspace plugin describes a site-hosted Google Sheets connection. Gmail and Calendar desktop OAuth handlers are absent from the installed declarations. The bundled Weather plugin uses the public National Weather Service. Brave and WhatsApp have no installed credential declarations in the isolated profile.
- The dialog saves keys into DIFM’s existing desktop vault. The Secrets page lists and manages the new keys alongside legacy entries. Modal read-back carries summaries and the vault’s last-four hints for long keys. Probes discard response bodies, and credential operations return fixed errors.
- Chat can call `ui.open_keys` with an empty object. The tool opens the dialog and returns an acknowledgement. Existing agent execution continues to use the selected CLI and its authentication configuration.

Provider reference links for the connection metadata are in the [OpenAI API reference](https://developers.openai.com/api/reference/overview), [Claude API key guide](https://platform.claude.com/docs/en/get-api-key), [Gemini API docs](https://ai.google.dev/gemini-api/docs/api-key), [Microsoft Foundry documentation](https://learn.microsoft.com/azure/foundry/openai/how-to/role-based-access-control), and [OpenRouter key reference](https://openrouter.ai/docs/api/api-reference/api-keys/get-current-key).

## Verification

`npm run gates` passed after the final toolbar change. Verification consisted of the gates and the browser walkthrough below.

The walkthrough used a visible Google Chrome window in browser mode at `http://localhost:5184/`. DIFM and Chrome each used a disposable profile. An incognito window avoided a macOS backup-service stall during Chrome’s fresh-profile startup.

| Check | Result |
| --- | --- |
| Open the modal | The single top-bar key button opened all three sections. [Modal](keys-modal-2026-12-01/01-api-keys-modal.png) |
| Save and reload the fake OpenAI key | The provider row showed `Saved` and a mask ending in `Q7A4` after reload. [Provider](keys-modal-2026-12-01/02-provider-masked-after-reload.png) |
| Save and reload the fake GitHub plugin token | The plugin row showed `Saved` and a mask ending in `P9B3` after reload. [Plugin](keys-modal-2026-12-01/03-plugin-masked-after-reload.png) |
| Remove both fake credentials | Both rows returned to `Missing`. **Manage all secrets** opened `#/secrets`, showing an empty inventory. [Secrets after removal](keys-modal-2026-12-01/04-secrets-after-removal.png) |

The walkthrough exercised local saves, masking, removal, and navigation. Live vendor tests, OAuth sign-in, and chat invocation were outside this walkthrough. The browser host and Chrome were stopped by PID.
