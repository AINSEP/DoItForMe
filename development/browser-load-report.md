# Browser startup script

The production renderer built from `7dba2d8a` starts with `index-DGCax5XM.js`.
It is 4,520,915 bytes minified and the web build serves a 1,330,853-byte gzip
copy. The decoded bytes match the baseline build. The HTML also preloads
the bundler runtime and loads a 430,763-byte stylesheet. The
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

In a throwaway browser profile, the entry script transferred 1,331,153 bytes
on cold navigation and zero bytes on repeat navigation and reload. The browser
received the shell HTML with `no-store`. A run against a real workspace is
needed to measure startup latency with saved state. Any future split needs a
first-paint comparison on direct and restored routes, including saved charts
and non-default locales.

The browser host uses `@jini-ai/http-kit/node-bridge` for immutable built assets
and negotiated gzip copies of built text files. Its generated shell HTML stays
`no-store`. The package accepts precompressed file handles and lacks a
negotiated response for an in-memory HTML document assembled at startup.

## Cloud verification

| Check | Result |
| --- | --- |
| CI workflow guard, React hook guard, workspace build, gates and guard fixtures | Passed |
| `pnpm test` | 2,228 passed |
| `xvfb-run -a pnpm run tool-coverage` | 567 of 567 executable tools covered |
| Focused HTTP tests | 13 passed |
| `xvfb-run -a pnpm run coverage` | All floors passed. One instrumented fixture failed. |

| Coverage metric | Measured | Floor |
| --- | ---: | ---: |
| Line | 48.26% | 47.8% |
| Branch | 77.21% | 77.1% |
| Function | 57.70% | 57.4% |

Cloud setup could not run privileged system package installation, and the
pinned browser download returned HTTP 403. The checks used the available
system browser and a task-local virtual display. The instrumented chat-stop
fixture included the stopped turn in the next engine prompt. It passed in tool
coverage and reproduced under instrumentation on both the branch and the
original main commit. The coverage command exited 1 for that assertion.

## App-side follow-up

The combined branch's production web entry dropped from 4,782,868 to
3,811,386 bytes minified (20.3%). The served gzip variant dropped from
1,409,361 to 1,121,776 bytes (20.4%).

The Vite manifest places chart rendering, CSV parsing and the note editor
behind dynamic imports. The slide export entry loads only for exports.
Slide previews keep their shared rendering dependencies. The full document
editor already loaded on demand. Jini's shared translations and the code
used by previews continue to load where their callers need them.

The production browser regression opens a saved chart and a formatted
note directly and again after reload. It checks the rendered plot, the
saved formatting and the persisted Spanish locale. The chart data tests
exercise pasted CSV, blank cells and invalid values. The chart rendering
tests exercise pie and donut labels and tooltips.
