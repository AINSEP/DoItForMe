export const eventLinkChannel = 'difm:event-links:request';
export const eventLinkRevealChannel = 'difm:event-links:reveal';

export type EventLinkDesktopBridge = {
  request: <T>(input: unknown) => Promise<T>;
  reveal?: (input: { id: string }) => Promise<string | null>;
};
