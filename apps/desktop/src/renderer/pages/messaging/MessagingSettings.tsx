import { useEffect, useRef, useState, type FormEvent } from 'react';
import { SecretInput } from '@jini-ai/ui-kit/react';
import type { MessagingAction, MessagingBridge, MessagingChannelView, MessagingSettings as Status } from '../../../contracts/messaging.ts';
import { ChannelSetupHelp } from './ChannelSetupHelp.tsx';
import './messaging.css';

function useMessaging({ bridge, id }: { bridge: MessagingBridge; id: string }) {
  const [status, setStatus] = useState<Status>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const revision = useRef(0);
  useEffect(() => {
    let active = true;
    const refresh = () => {
      const current = revision.current;
      void bridge.request({ id, action: 'status' }).then((value) => {
        if (active && current === revision.current) setStatus(value);
      }).catch(() => { if (active && current === revision.current) setError('Messaging settings are unavailable.'); });
    };
    refresh();
    const timer = window.setInterval(refresh, 2_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [bridge, id]);
  const run = async (input: MessagingAction) => {
    revision.current += 1;
    setBusy(true);
    setError('');
    try { setStatus(await bridge.request({ ...input, id })); }
    catch (error) { setError(error instanceof Error ? error.message.replace(/^.*?Error: /u, '') : 'Messaging settings are unavailable.'); }
    finally { revision.current += 1; setBusy(false); }
  };
  return { status, error, busy, run };
}

type ConnectPorts = {
  channel: MessagingChannelView; busy: boolean; error: string; run: (request: MessagingAction) => Promise<void>;
};

function CredentialDialog({ channel, busy, error, run, close }: ConnectPorts & { close: () => void }) {
  const field = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const input = field.current;
    if (!input) return;
    const credential = input.value;
    input.value = '';
    void run({ action: 'connect', credential });
  };
  const title = `difm-${channel.id}-credential-title`;
  return <dialog className="difm-messaging-dialog" ref={dialog} aria-labelledby={title} onClose={close}
    onCancel={(event) => { if (busy) event.preventDefault(); }}>
    <form className="difm-messaging-settings" onSubmit={submit}>
      <h2 id={title}>{channel.name} API keys</h2>
      <p>{channel.credentialInstructions}</p>
      {channel.setupHelp && <ChannelSetupHelp {...channel.setupHelp} />}
      <label htmlFor={`difm-${channel.id}-credential`}>{channel.credentialLabel}</label>
      <SecretInput id={`difm-${channel.id}-credential`} ref={field} label={channel.credentialLabel} autoComplete="off" required maxLength={4096} disabled={busy} />
      {error && <p role="alert">{error}</p>}
      <div className="difm-page-actions">
        <button className="difm-button is-primary" type="submit" disabled={busy}>{busy ? 'Connecting…' : `Save and connect ${channel.accountLabel}`}</button>
        <button className="difm-button" type="button" disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button>
      </div>
    </form>
  </dialog>;
}

function ConnectAccount(ports: ConnectPorts) {
  const [open, setOpen] = useState(false);
  return <div className="difm-page-actions">
    <button type="button" className="difm-button is-primary" onClick={() => setOpen(true)}>Connect {ports.channel.accountLabel}</button>
    {open && <CredentialDialog {...ports} close={() => setOpen(false)} />}
  </div>;
}

function PairingCode({ challenge, account, channel }: { challenge: NonNullable<Status['challenge']>; account: string; channel: MessagingChannelView }) {
  const command = channel.pairingCommand.replace('{code}', challenge.code);
  return <div className="difm-messaging-settings">
    <label htmlFor={`difm-${channel.id}-pair`}>{channel.pairingMessage.replace('{account}', account)}</label>
    <input id={`difm-${channel.id}-pair`} readOnly value={command} onFocus={(event) => event.currentTarget.select()} />
    <small>Expires at {new Date(challenge.expiresAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.</small>
  </div>;
}

function ConnectedAccount({ account, channel, status, busy, run }: {
  account: string; channel: MessagingChannelView; status: Status; busy: boolean; run: (request: MessagingAction) => Promise<void>;
}) {
  const { paired, challenge, pollingProblem } = status;
  return <div className="difm-messaging-settings">
    <p role="status">{account} · {paired ? 'Paired' : 'Ready to pair'}</p>
    {challenge && <PairingCode challenge={challenge} account={account} channel={channel} />}
    {pollingProblem && <p role="alert">{pollingProblem}</p>}
    <div className="difm-page-actions">
      {paired
        ? <button className="difm-button" type="button" disabled={busy} onClick={() => void run({ action: 'unpair' })}>Unpair</button>
        : <button className="difm-button is-primary" type="button" disabled={busy} onClick={() => void run({ action: 'pair' })}>
          {challenge ? 'Get a new code' : 'Get a pairing code'}
        </button>}
      <button className="difm-button" type="button" disabled={busy} onClick={() => void run({ action: 'disconnect' })}>Disconnect {channel.accountLabel}</button>
    </div>
  </div>;
}

function ChannelSettings({ bridge, channel }: { bridge: MessagingBridge; channel: MessagingChannelView }) {
  const { status, error, busy, run } = useMessaging({ bridge, id: channel.id });
  return <section className="difm-messaging-settings">
    <h3>{channel.name}</h3>
    <p>{channel.description}</p>
    <p>Follows your notification triggers and quiet hours.</p>
    {channel.setupHelp && <ChannelSetupHelp {...channel.setupHelp} />}
    {error && (!status || status.account) && <p role="alert">{error}</p>}
    {status
      ? status.account
        ? <ConnectedAccount account={channel.addressPrefix + status.account.label} {...{ channel, status, busy, run }} />
        : <ConnectAccount {...{ channel, busy, error, run }} />
      : !error && <p role="status">Loading channel settings…</p>}
  </section>;
}

export function MessagingSettings({ bridge }: { bridge: MessagingBridge | undefined }) {
  const [channels, setChannels] = useState<MessagingChannelView[]>();
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    void bridge?.list().then((value) => { if (active) setChannels(value); })
      .catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [bridge]);
  if (!bridge || error) return <p role="status">Messaging settings are unavailable.</p>;
  if (!channels) return <p role="status">Loading messaging settings…</p>;
  if (!channels.length) return <p>Enable a channel plugin in Agent Plugins to manage its connection here.</p>;
  return channels.map((channel) => <ChannelSettings key={channel.id} bridge={bridge} channel={channel} />);
}
