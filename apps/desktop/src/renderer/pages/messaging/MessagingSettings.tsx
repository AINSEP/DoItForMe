import { useFormats } from '../../i18n/index.ts';
import { usePluginText } from '../../i18n/plugin-text.ts';
import { useT } from '@jini-ai/ui';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { SecretInput } from '../../components/SecretInput.tsx';
import type { MessagingAction, MessagingBridge, MessagingChannelView, MessagingSettings as Status } from '../../../contracts/messaging.ts';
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

function ConnectAccount({ channel, busy, run }: { channel: MessagingChannelView; busy: boolean; run: (request: MessagingAction) => Promise<void> }) {
  const t = useT();
  const pluginText = usePluginText(channel.i18n);
  const field = useRef<HTMLInputElement>(null);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const input = field.current;
    if (!input) return;
    const credential = input.value;
    input.value = '';
    void run({ action: 'connect', credential });
  };
  return <form className="difm-messaging-settings" onSubmit={submit}>
    <p>{pluginText(channel.credentialInstructions)}</p>
    <label htmlFor={`difm-${channel.id}-credential`}>{pluginText(channel.credentialLabel)}</label>
    <SecretInput id={`difm-${channel.id}-credential`} ref={field} label={pluginText(channel.credentialLabel)} autoComplete="off" required maxLength={4096} disabled={busy} />
    <div className="difm-page-actions">
      <button className="difm-button is-primary" type="submit" disabled={busy}>{busy ? t('Connecting…') : t('Connect {v1}', { v1: pluginText(channel.accountLabel) })}</button>
    </div>
  </form>;
}

function PairingCode({ challenge, account, channel }: { challenge: NonNullable<Status['challenge']>; account: string; channel: MessagingChannelView }) {
  const { t, date } = useFormats();
  const pluginText = usePluginText(channel.i18n);
  const command = channel.pairingCommand.replace('{code}', challenge.code);
  return <div className="difm-messaging-settings">
    <label htmlFor={`difm-${channel.id}-pair`}>{pluginText(channel.pairingMessage, { account })}</label>
    <input id={`difm-${channel.id}-pair`} readOnly value={command} onFocus={(event) => event.currentTarget.select()} />
    <small>{t('Expires at {time}.', { time: date(new Date(challenge.expiresAt), { timeStyle: "short" }) })}</small>
  </div>;
}

function ConnectedAccount({ account, channel, status, busy, run }: {
  account: string; channel: MessagingChannelView; status: Status; busy: boolean; run: (request: MessagingAction) => Promise<void>;
}) {
  const t = useT();
  const pluginText = usePluginText(channel.i18n);
  const { paired, challenge, pollingProblem } = status;
  return <div className="difm-messaging-settings">
    <p role="status">{account} · {paired ? t('Paired') : t('Ready to pair')}</p>
    {challenge && <PairingCode challenge={challenge} account={account} channel={channel} />}
    {pollingProblem && <p role="alert">{pluginText(pollingProblem)}</p>}
    <div className="difm-page-actions">
      {paired
        ? <button className="difm-button" type="button" disabled={busy} onClick={() => void run({ action: 'unpair' })}>{t('Unpair')}</button>
        : <button className="difm-button is-primary" type="button" disabled={busy} onClick={() => void run({ action: 'pair' })}>
          {challenge ? t('Get a new code') : t('Get a pairing code')}
        </button>}
      <button className="difm-button" type="button" disabled={busy} onClick={() => void run({ action: 'disconnect' })}>{t('Disconnect {account}', { account: pluginText(channel.accountLabel) })}</button>
    </div>
  </div>;
}

function ChannelSettings({ bridge, channel }: { bridge: MessagingBridge; channel: MessagingChannelView }) {
  const t = useT();
  const pluginText = usePluginText(channel.i18n);
  const { status, error, busy, run } = useMessaging({ bridge, id: channel.id });
  return <section className="difm-messaging-settings">
    <h3>{pluginText(channel.name)}</h3>
    <p>{pluginText(channel.description)}</p>
    <p>{t('Follows your notification triggers and quiet hours.')}</p>
    {error && <p role="alert">{pluginText(error)}</p>}
    {status
      ? status.account
        ? <ConnectedAccount account={channel.addressPrefix + status.account.label} {...{ channel, status, busy, run }} />
        : <ConnectAccount {...{ channel, busy, run }} />
      : !error && <p role="status">{t('Loading channel settings…')}</p>}
  </section>;
}

export function MessagingSettings({ bridge }: { bridge: MessagingBridge | undefined }) {
  const t = useT();
  const [channels, setChannels] = useState<MessagingChannelView[]>();
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    void bridge?.list().then((value) => { if (active) setChannels(value); })
      .catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [bridge]);
  if (!bridge || error) return <p role="status">{t('Messaging settings are unavailable.')}</p>;
  if (!channels) return <p role="status">{t('Loading messaging settings…')}</p>;
  if (!channels.length) return <p>{t('Enable a channel plugin in Agent Plugins to manage its connection here.')}</p>;
  return channels.map((channel) => <ChannelSettings key={channel.id} bridge={bridge} channel={channel} />);
}
