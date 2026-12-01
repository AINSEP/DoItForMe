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

Ran `npm run gates` once. The workspace package checks completed. Desktop lint stopped the run on two complexity limits in the app and view renderer. Both functions were simplified after that result. Desktop lint after the fixes, desktop typechecking, and the build remain unverified. No automated test suite was run.

## Owner hand-check

Use an isolated local profile and an unused port if opening the loopback client. No application was launched during this task. Agent tool discovery, runtime connector behavior, rendering, and persistence across relaunch need hand-checking.

1. In a supported scoped chat, request a three-day forecast, then ask for Celsius. Confirm the same card updates, the source opens in the browser, nulls remain null, and Undo restores Fahrenheit. If available, reopen an older forecast and confirm it still renders.
2. Save the new card, reopen it under Studio → Views, edit the JSON, and pin it. Relaunch in the same isolated profile, verify the sidebar page and Undo, then unpin it. Open the assistant dock on the saved page and ask for an edit. With an editor open in another tab, confirm a stale save preserves the draft and offers to load the latest revision.
3. Create a view with a sortable table, checklist, and form action. Edit a sorted row and confirm the original row changes. Save form values into params and bind a Stat or Markdown slot to a value from the `view.params` query. Check manual, on-open, and interval refresh as well as a failed slot selection with a literal fallback.
4. Try the plugin binding above and a read-granted external connector, including revoking the grant while the view is open. Load a scriptless MCP-UI resource and an HTTPS widget that permits framing. Check the calendar grid, all chart styles, and nested layouts in both the workspace and chat.
