---
name: us-forecast
description: Show live US weather and change existing forecasts between Fahrenheit and Celsius.
---

Use `invoke_plugin_tool` with id `weather`, tool `weather_forecast`, and arguments containing the city, full state name, requested number of days, and units (`F` or `C`). LA means Los Angeles, California. Never replace missing values with estimates.

Render the returned data using the desktop render tool. Use one `difm.data-view` root with a title showing the location, a table with day, high, low, conditions and precipitation chance, a line chart of highs and lows, and a link block for the National Weather Service source. Use the source URL exactly as returned. If the URL is missing or masked, omit the link and say the source URL was unavailable. The chart uses rows of `name`, `value`, and optional `comparison`, with the unit shown as `°F` or `°C`. Keep missing lows null in the table and omit those comparisons in the chart.

For a unit change, reuse the existing surfaceId. Convert the existing high and low values using (F − 32) × 5/9 for Celsius or C × 9/5 + 32 for Fahrenheit. Round to the nearest whole degree, keep all other values and the source, and send the complete replacement root. The prior surface values are available in the chat context.
