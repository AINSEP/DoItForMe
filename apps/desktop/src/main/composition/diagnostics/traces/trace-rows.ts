/** Rows the main thread hands to the trace writer. Only fixed labels and redacted text; never SQL, binds, query strings or caller objects. */
type Correlation = { traceId?: string; spanId?: string };

export type TraceRow =
  | { kind: 'operation'; spanId: string; traceId: string; parentSpanId?: string; name: string; at: number; durationMs?: number;
    outcome?: string; failed?: boolean; actor?: string; origin?: string; turn?: string }
  | (Correlation & { kind: 'error'; errorId: string; at: number; operation: string; level?: string; label?: string; message: string;
    stack?: string; synthetic?: boolean })
  | (Correlation & { kind: 'query'; at: number; system: string; operation?: string; table?: string; durationMs: number; error?: string })
  | (Correlation & { kind: 'outbound'; at: number; method: string; target: string; status?: number; durationMs: number; error?: string });

export type TraceWorkerRequest =
  | { type: 'rows'; rows: TraceRow[]; dropped: number }
  | { type: 'flush'; id: number }
  | { type: 'close'; id: number };

export type TraceWorkerResponse = { type: 'ready'; recreated: boolean } | { type: 'done'; id: number } | { type: 'failed'; stage: 'open' | 'prune' | 'write'; name: string };
