# Browser startup script

The production renderer built from `7dba2d8a` starts with `index-DGCax5XM.js`.
It is 4,520,915 bytes minified and 1,342,794 bytes with gzip. The HTML also
preloads the bundler runtime and loads a 430,763-byte stylesheet. The
estimates below assign generated source-map spans to their originating
modules. They describe minified code and are approximate.

| Code in the entry script | Approximate size |
| --- | ---: |
| Shared UI package, including settings translations | 593 kB |
| Shared chat package | 459 kB |
| Charting and chart math | 326 kB |
| Rich-text editor libraries and extensions | 470 kB |
| Rendering runtime | 215 kB |
| Schema validation | 163 kB |
| HTML parsing and entities | 151 kB |
| CSV parsers | 70 kB |

The rest includes the shell, bridge, contracts, feature compositions, shared
helpers, locale strings and generated code. The workbook engine and the
embedded editor already have separate on-demand entries.

Potential follow-up splits that can preserve the first paint:

- **Settings translations.** About 357 kB comes from settings dictionaries.
  Keep the selected locale and its fallback ready. Load the other settings
  dictionaries when the user switches locale.
- **Charts and CSV.** The chat and chart playground compositions import chart
  rendering eagerly. Load it when a chart route or chart-bearing conversation
  resolves, before showing that content. Move CSV parsing behind selecting or
  opening a CSV source.
- **Rich-text and slides.** Load editor-only extensions when opening a document.
  Keep the editor ready when restoring a document route. Move slide export
  parsing behind the export action after checking that previews and any shared
  parser callers keep the code they need. The build reported static imports
  that keep the document composition and export module in the entry graph.

The bundle layout is unchanged. A browser run on a cold load and a reload is
needed to measure the transfer and cache savings. Any future split needs a
first-paint comparison on direct and restored routes, including saved charts
and non-default locales.

The browser host uses `@jini-ai/http-kit/node-bridge` for immutable built assets
and negotiated gzip copies of built text files. Its generated shell HTML stays
`no-store`. The package accepts precompressed file handles and lacks a
negotiated response for an in-memory HTML document assembled at startup.
