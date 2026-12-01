# @difm/memory

Curated local memory for hosts that share one library across assistant engines. A host supplies its existing SQLite handle, clock, and ID source. Call `migrateMemory({ db })` in a host migration transaction, then pass `createSqliteMemoryStorage({ db })` to `createMemory`. Other hosts can implement the storage port.

Manual entries are immediately available to assistants. Assistant proposals stay in Candidates until accepted. Rejection deletes the pending row. The store limits pending candidates to eight per run and 200 overall, and deduplicates exact kind and text pairs. Writes are limited to 500 UTF-16 code units and screened with published Jini validation and secret scanners plus local heuristics for instruction overrides, exfiltration, and invisible Unicode. Screening is heuristic. Review candidate text before accepting it.

The assistant can search accepted entries with FTS5. A run's Markdown digest contains at most eight entries and 2,200 UTF-16 code units, including its framing. It selects pinned entries, relevant unpinned entries ranked by full-text match, and then recent unpinned entries. Search and digest recall record when the selected entries were last used. The host composes the digest once at run start. SQLite remains the source of truth.

## Moving to Jini

Publish the API as `@jini-ai/memory/curated`. Replace the self-dependency on `@jini-ai/memory` with the internal note validation helper and keep the injected SQLite adapter and host migration. DIFM stages suggestions from its active CLI via `memory_propose`. Jini hosts with provider credentials can use the existing `extractFacts` and stage its output through the proposal API. A model-independent extraction result validator would let both paths share the same candidate normalization.
