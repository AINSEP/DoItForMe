import type { IpcMainInvokeEvent, WebContents } from 'electron';

export type SenderPorts = {
  ownContents: () => WebContents | undefined;
  isTrustedFrame: (input: { frameUrl: string }) => boolean;
};

export function assertChatSender({ event, ports }: { event: IpcMainInvokeEvent; ports: SenderPorts }): void {
  const frame = event.senderFrame;
  if (event.sender !== ports.ownContents() || !frame || frame !== event.sender.mainFrame || frame.detached || frame.parent !== null || !ports.isTrustedFrame({ frameUrl: frame.url })) {
    throw new Error('Rejected chat request from an untrusted frame.');
  }
}
