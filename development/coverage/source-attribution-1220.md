# Coverage source attribution

The baseline is `origin/main` at `6f1886c1`. The manual coverage runner recorded 965 tests, with 957 passing, six failing and two marked TODO. The six failures were three SQLite trace-provider assertions and three tests that require Playwright's bundled Chromium, whose download was blocked in Cloud.

Both reports use the same V8 capture to isolate the reporting change. The seven packages' emitted JavaScript hashes matched after removing the source-map comments. Source paths receive the coverage and excluded paths remain absent. The baseline already had 58 covered editor source lines.

| Scope | Lines before → after | Branches before → after | Functions before → after |
| --- | --- | --- | --- |
| Overall | 28.88% (36833/127508) → 32.31% (41210/127508) | 67.57% (6745/9981) → 69.58% (7817/11233) | 41.98% (2130/5073) → 45.66% (2591/5674) |
| packages/editor | 3.37% (58/1721) → 72.39% (1246/1721) | 23.07% (3/13) → 83.69% (231/276) | 8.69% (2/23) → 40.39% (103/255) |
| packages/memory | 0.00% (0/380) → 96.31% (366/380) | 0.00% (0/7) → 85.60% (107/125) | 0.00% (0/7) → 100.00% (42/42) |
| packages/sheets | 0.00% (0/979) → 50.56% (495/979) | 0.00% (0/12) → 66.51% (151/227) | 0.00% (0/12) → 72.85% (51/70) |
| packages/notifications | 0.00% (0/327) → 92.04% (301/327) | 0.00% (0/6) → 86.66% (52/60) | 0.00% (0/6) → 94.11% (32/34) |
| packages/mcp-oauth | 0.00% (0/63) → 53.96% (34/63) | 0.00% (0/3) → 33.33% (1/3) | 0.00% (0/3) → 12.50% (1/8) |
| features/learning | 0.00% (0/831) → 78.21% (650/831) | 0.00% (0/22) → 87.69% (228/260) | 0.00% (0/22) → 83.67% (82/98) |
| features/messaging-notify | 0.00% (0/2445) → 54.92% (1343/2445) | 0.00% (0/36) → 76.25% (305/400) | 0.00% (0/36) → 74.87% (152/203) |

The existing document-image fix, `186e5695`, is on main. The image file passed all 14 tests there. After rebuilding with source maps, the six focused test files passed all 62 tests, including all 14 image tests.
