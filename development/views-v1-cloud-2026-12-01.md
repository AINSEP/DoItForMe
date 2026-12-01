# Editable Views v1

Implemented on local branch `local/views-v1` from main `89286f3`. The build uses the existing DIFM A2UI registry hook and shared Electron and loopback browser service. All editable catalog nodes render through the same React canvas in chat and on saved view pages. The weather plugin skill places its forecast with a Stack, DataTable, Chart, and source action. Previously saved forecasts continue through the legacy renderer, which shares the sortable table and chart components.

## View lifecycle

- `view.place` validates a spec, creates its backing record in `app.db`, and places a live card in the current conversation. Save adds it to Studio → Views. Pin also saves it and adds a sidebar page.
- `view.get` returns the current spec and revision. `view.update` accepts a batch of patches against that revision. Chat tools can access views from the current conversation and the saved view open when a chat turn starts.
- Studio → Views supports creation, reopening, JSON editing with a component picker and property schemas, and undo. Literal table and checklist edits can be saved directly in the canvas. A stale revision is rejected. Undo restores the last content revision and advances the revision number.
- The catalog includes Stack, Grid, Tabs, Card, Stat, Markdown, Library Image, DataTable, Chart, List, Checklist, Form, DateTime, Timeline, Calendar, Badge, Button, Diff, and McpUi. Chart styles include line, bar, area, and pie.

## Bindings and actions

A node's props are literal values or fallbacks. A binding names the node and property slot and supplies a source, refresh policy, and optional array of property names and array indices to select from the result. Sources are literal values, the `view.params` or `tasks.list` queries, and enabled plugin or granted external MCP reads. Refresh policies are manual, on open, and timed refresh while the view is visible. External tools require an explicit read-only declaration and a current read grant. Credentials remain with the host integrations.

For example, this binding fills a Stat node's `value` from the first high returned by the weather plugin. The draft must define a `city` param or use a literal city in the arguments.

```json
{
  "node": "high",
  "slot": "value",
  "source": {
    "kind": "connector",
    "target": "plugin",
    "id": "weather",
    "tool": "weather_forecast",
    "args": { "city": { "$param": "city" }, "days": 1, "units": "F" }
  },
  "refresh": { "mode": "onOpen" },
  "select": ["days", 0, "high"]
}
```

A user-triggered action declares a `command` and `args`. Use `view.setParams` to save parameter changes and `link.open` for HTTP(S) links. A top-level argument like `{"$value":"name"}` takes its value from a named field. For a table or checklist action, the input name is `rows` or `items`. An argument like `{"$param":"name"}` reads a saved parameter. Charts and tables from the default weather skill use a snapshot of the live tool result so unit edits can preserve the forecast and its source.

The `McpUi` slot accepts a `ui://` resource with inline `text/html` or an HTTPS `text/uri-list`. Inline resources render with scripts disabled. HTTPS widgets are loaded on selection in an opaque-origin sandbox that allows scripts. The frame has no application action bridge. Embedding still depends on the provider's frame policy.

## Verification

The follow-up `npm run gates` passed in full, including desktop lint, typechecking, and the production build. The gate includes `npm run typecheck` and `npm run build`. No automated test suite ran.

## Browser hand-check

Passed in Chrome on macOS with disposable browser and application profiles. The browser host listened on loopback port 5182. Codex CLI with GPT-6.2 Sol used file-based sign-in.

| Step | Result | Screenshot |
| --- | --- | --- |
| Enable Weather and ask “Show me the 5-day LA forecast.” | Pass. The live plugin returned five Fahrenheit rows. The editable card showed a high/low chart and the National Weather Service source link. | [Fahrenheit in chat](views-v1-2026-12-01/01-chat-fahrenheit.png) |
| Ask “Make it Celsius.” | Pass. `view.update` changed the existing A2UI surface in place. The first high and low went from 64°F and 53°F to 18°C and 12°C. All five dates, conditions, and precipitation values carried through. | [Celsius in chat](views-v1-2026-12-01/02-chat-celsius.png) |
| Save and reopen | Pass. The saved forecast appeared in Studio → Views and reopened in Celsius. | [Saved view list](views-v1-2026-12-01/03-saved-in-studio.png) |
| Pin and reload | Pass. The sidebar entry and pinned route reopened in Celsius with all five rows, the chart, and the source link. | [Pinned view after reload](views-v1-2026-12-01/04-pinned-after-reload.png) |
| Undo one edit | Pass. One click restored the original five Fahrenheit rows and chart on the same pinned page. | [Pinned view after undo](views-v1-2026-12-01/05-pinned-after-undo.png) |

The run recorded `invoke_plugin_tool`, `view.place`, `view.get`, and `view.update`. After the walkthrough, browser host PID 47555 and Chrome PID 47558 were stopped by PID. The tracked descendants exited and both listeners cleared.

## Remaining owner checks

1. Relaunch the host with the same isolated profile and check that the pinned view reopens. Reopen an older forecast to check the legacy renderer, and open the source link from the new card.
2. Open the assistant dock on a saved view and ask for an edit. With the JSON editor open in another browser tab, confirm a stale save preserves the draft and offers to load the latest revision.
3. Create a view with a sortable table, a checklist, and a form action. Edit a sorted row, then bind a Stat or Markdown slot to a form value through `view.params`. Check manual, on-open, and interval refresh and a failed selection with a literal fallback.
4. Try the plugin binding above, revoke a read grant while an external connector view is open, and load both supported MCP-UI resource types. Check the calendar, remaining chart styles, and nested layouts.
