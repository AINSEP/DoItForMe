---
name: us-forecast
description: Show live weather forecasts for cities worldwide and change existing forecasts between Fahrenheit and Celsius.
---

Use `invoke_plugin_tool` with id `weather`, tool `weather_forecast`, and arguments containing the city, requested number of days, and units (`F` or `C`). Include `state` (full state or region name) or `countryCode` (two-letter ISO code) when known. LA means Los Angeles, California for US requests. If the tool reports multiple matches, ask the user which region or country they mean and retry with their answer. If a provider fails, relay the retry guidance. Keep missing forecast values null.

Use `view.place` to show the returned forecast. If the tool is exposed through the delegated gateway, call `execute_delegated_tool` with `toolId: "view.place"` and the view input below. Put the location in `spec.title` and the forecast request's `city`, `days`, `units`, and any supplied `state` and `countryCode` in `params`. Supply `bindings: []` and a spec containing `title`, `root: "root"`, and these nodes.

- `root` is a `Stack` with `props: {}` and child IDs for each node below.
- `forecast` is a `DataTable`. Set `props.columns` to day, date, high with unit, low with unit, conditions, and precipitation chance (%). Set `props.rows` to arrays in that order.
- `temperature` is a `Chart` with `props.style: "line"`, `series: "High"`, `comparisonSeries: "Low"`, and `unit: "°F"` or `"°C"`. Use `rows` of `{name, value, comparison?}`, taking the high as the value and omitting comparisons for missing lows.
- `source` is a `Button` with `props.label: "Forecast source"` and `props.action: {"command":"link.open","args":{"url":"<source URL>"}}`. Use the source URL exactly as returned. If unavailable, omit this node and its child ID and tell the user.

For a unit change, take the existing `viewId` from the A2UI root or the active saved view. Call `view.get` with its ID to read the current revision and props. Convert the existing high and low values using (F − 32) × 5/9 for Celsius or C × 9/5 + 32 for Fahrenheit, rounded to whole degrees. Keep missing lows null in the table and omit their chart comparisons. Submit one `view.update` with `id`, `revision`, and `patches` containing a `putNode` for each updated table and chart node and a `setParam` for `units`. Keep all other values and the source. For an older `difm.data-view` forecast, use the existing legacy render tool and the same surface ID, sending a replacement root with the converted values.
