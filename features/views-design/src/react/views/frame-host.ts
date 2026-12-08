export type FrameHost = {
  url(token: string): string;
  followLink(event: MessageEvent, token: string): boolean;
  reportRelease(error: unknown): void;
};
