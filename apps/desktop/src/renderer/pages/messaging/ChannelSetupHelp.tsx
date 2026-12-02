import type { MessagingChannelView } from '../../../contracts/messaging.ts';
import { readBridge } from '../../bridge.ts';

export function ChannelSetupHelp({ url, label }: NonNullable<MessagingChannelView['setupHelp']>) {
  return <a href={url} target="_blank" rel="noreferrer" onClick={(event) => {
    const open = readBridge({ win: window })?.chat.openPublicLink;
    if (!open) return;
    event.preventDefault();
    void open({ url }).catch(() => {});
  }}>{label}</a>;
}
