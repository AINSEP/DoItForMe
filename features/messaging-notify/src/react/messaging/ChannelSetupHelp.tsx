import type { MessagingChannelView } from '@difm/contracts';

export function ChannelSetupHelp({ url, label, open }: NonNullable<MessagingChannelView['setupHelp']> & { open?: (url: string) => void }) {
  return <a href={url} target="_blank" rel="noreferrer" onClick={(event) => {
    if (!open) return;
    event.preventDefault();
    open(url);
  }}>{label}</a>;
}
