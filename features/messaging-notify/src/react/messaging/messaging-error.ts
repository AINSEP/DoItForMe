export const unavailable = 'Messaging settings are unavailable.';
export function messagingError(error: unknown) {
  return error instanceof Error ? error.message.replace(/^.*?Error: /u, '') : unavailable;
}
