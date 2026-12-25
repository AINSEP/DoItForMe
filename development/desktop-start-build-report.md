# Desktop development build timings

Baseline measured from main on Linux with Node 24.22.3 and pnpm 10.33.2.
The clean run started without build outputs. The edited run appended a comment to the desktop main entry point.
Times are wall-clock seconds. Totals sum the listed commands and exclude outer pnpm launch overhead.

| Step | Clean | Unchanged | One main file edited |
| --- | ---: | ---: | ---: |
| Six workspace package builds (parallel) | 8.297 | 6.401 | 8.363 |
| TypeScript workspace references | 52.619 | 0.727 | 0.978 |
| Copy feature assets | 0.131 | 0.089 | 0.115 |
| Repeat PDF | 2.847 | 2.322 | 3.024 |
| Repeat MCP OAuth | 2.108 | 2.190 | 1.927 |
| Repeat Memory | 2.080 | 1.876 | 1.873 |
| Repeat Sheets | 3.649 | 3.496 | 3.321 |
| Repeat Scheduler | 2.369 | 1.836 | 1.873 |
| Clean desktop output | 0.217 | 0.126 | 0.113 |
| Bundle agent plugins | 12.112 | 12.242 | 11.971 |
| Bundle browser companion | 1.536 | 1.996 | 1.763 |
| Compile desktop main | 9.838 | 11.045 | 11.603 |
| Build preload | 2.320 | 3.058 | 2.318 |
| Total | 100.123 | 47.404 | 49.242 |
