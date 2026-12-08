/** Authentication is supplied by the host. API consumers never see the OAuth client or token store. */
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
  | { kind: 'create' | 'update'; id: string; etag?: string; event: CalendarEventFields; notify: 'none' | 'all' | 'externalOnly' }
  | { kind: 'delete'; id: string; etag?: string };

/** The cursor is opaque to the local Calendar plugin. A null cursor starts a full snapshot. */
export interface CalendarSyncProvider {
  id: string;
  pull(input: { cursor: string | null; page?: string }, signal: AbortSignal): Promise<
    { reset: true } | { changes: RemoteCalendarChange[]; page?: string; cursor?: string }
  >;
  push(input: CalendarWrite, signal: AbortSignal): Promise<{ state: 'applied' | 'changed'; remote: RemoteCalendarChange }>;
}

export type CalendarCredentials = { clientId: string; clientSecret?: string };
export interface CalendarConnection {
  status(): 'disconnected' | 'connected' | 'unconfigured' | 'expired';
  connect(input: { advanced?: CalendarCredentials }, signal: AbortSignal): Promise<void>;
  disconnect(revoke: boolean): Promise<void>;
}
