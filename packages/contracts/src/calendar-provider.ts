export type CalendarAccess = 'unavailable' | 'read' | 'write';
export type CalendarOperation = 'list' | 'create' | 'update';

/** A calendar account with current grants. The host adapter owns provider IDs, credentials and wire decoding. */
export type CalendarProvider<Signal> = {
  access: () => { level: CalendarAccess; binding: unknown; canCreate: boolean; canUpdate: boolean };
  restore: (signal: Signal) => Promise<void>;
  call: (operation: CalendarOperation, args: Record<string, unknown>, signal: Signal) => Promise<unknown>;
  propose: (args: Record<string, unknown>, signal: Signal) => Promise<unknown>;
};
