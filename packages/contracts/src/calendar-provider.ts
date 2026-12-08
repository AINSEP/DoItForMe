/** Reserved authentication seam. DIFM Calendar does not mount an implementation. */
export interface GoogleAuthPort {
  getGoogleToken(scopes: readonly string[], signal: AbortSignal): Promise<string | null>;
  signIn(scopes: readonly string[], signal: AbortSignal): Promise<void>;
  signOut(): Promise<void>;
}
export type CalendarEventFields = {
  title: string; start: string; end: string; allDay: boolean; timeZone?: string; location?: string; notes?: string;
};
export type RemoteCalendarChange = {
  id: string; etag?: string; updated?: string; event: CalendarEventFields | null;
};
export type CalendarWrite =
  | { kind: 'create' | 'update'; id: string; etag?: string; event: CalendarEventFields }
  | { kind: 'delete'; id: string; etag?: string };

// Each approved action binds to the live account session. Reconnecting requires a new review.

/** Reserved sync seam. A null cursor starts a full snapshot. No provider is wired. */
export interface CalendarSyncProvider {
  id: string;
  pull(input: { cursor: string | null; page?: string }, signal: AbortSignal): Promise<
    { reset: true } | { changes: RemoteCalendarChange[]; page?: string; cursor?: string }
  >;
  push(input: CalendarWrite, signal: AbortSignal): Promise<{ state: 'applied' | 'changed'; remote: RemoteCalendarChange }>;
}
