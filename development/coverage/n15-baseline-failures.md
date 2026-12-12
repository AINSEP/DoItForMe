# Baseline failure verification

On `a5e09555` (Node 24.22.3), the targeted run without coverage reproduced all 12 failures. The historical 647-test run recorded 633 passes, 12 failures and 2 TODOs. The full selection was not rerun.

| Target | Passed before | Passed after |
| --- | ---: | ---: |
| Hybrid XFA, including parent | 0/10 | 10/10 |
| Rendering-dependent XFA, including parent | New | 10/10 |
| AcroForm labels | 0/1 | 1/1 |
| Technical name fallback | New | 1/1 |
| Library rollback, memory and SQLite | 1/2 | 2/2 |
| Total | 1/13 | 24/24 |

The final targeted run passed both with and without V8 coverage. Node selected `^xfa` in the PDF fixture matrix and `AcroForm controls|rolls back failed batches` in the field and repository tests using the coverage runner's source and renderer imports.

The XFA generator starts with usable AcroForm widgets. A variant with NeedsRendering exercises the unsupported path. The label check covers a readable camelCase key while retaining a generic label for an indexed path. Only SQLite failed the Library contract, at the strict link comparison before either failed insert. Both adapters now pass checks for each rollback and the previously committed link.
