export type FrameHost = {
  url(token: string): string;
  followLink(event: MessageEvent, token: string): boolean;
  reportRelease(error: unknown): void;
  /** Sends the app theme over a frame's port until the returned function is called. */
  theme(port: MessagePort): () => void;
};
