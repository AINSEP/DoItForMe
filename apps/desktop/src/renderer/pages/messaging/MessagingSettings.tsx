import { useFormats } from '../../i18n/index.ts';
import { usePluginText } from '../../i18n/plugin-text.ts';
import { useT } from '@jini-ai/ui';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { VaultSecretInput } from '../../components/VaultSecretInput.tsx';
import type { MessagingAction, MessagingBridge, MessagingChannelView, MessagingSettings as Status } from '../../../contracts/messaging.ts';
import { WorkspaceDialog } from '../../components/WorkspaceDialog.tsx';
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
  return <WorkspaceDialog title={t('{channel} API keys', { channel: pluginText(channel.name) })} onClose={close} pending={busy}>
    <form className="difm-messaging-settings" onSubmit={submit}>
      <p>{pluginText(channel.credentialInstructions)}</p>
      {channel.setupHelp && <ChannelSetupHelp {...channel.setupHelp} label={pluginText(channel.setupHelp.label)} />}
      <label htmlFor={`difm-${channel.id}-credential`}>{pluginText(channel.credentialLabel)}</label>
      <VaultSecretInput id={`difm-${channel.id}-credential`} ref={field} label={pluginText(channel.credentialLabel)} autoComplete="off" toggleLabels={{ show: t('Show secret value'), hide: t('Hide secret value') }} required maxLength={4096} disabled={busy} />
      {error && <p role="alert">{pluginText(error)}</p>}
      <div className="difm-page-actions">
        <button className="difm-button is-primary" type="submit" disabled={busy}>{busy ? t('Connecting…') : t('Save and connect {accountLabel}', { accountLabel: channel.accountLabel })}</button>
        <button className="difm-button" type="button" disabled={busy} onClick={close}>{t('Cancel')}</button>
      </div>
    </form>
  </WorkspaceDialog>;
}

function ConnectAccount(ports: ConnectPorts) {
  const t = useT();
  const pluginText = usePluginText(ports.channel.i18n);
  const [open, setOpen] = useState(false);
  return <div className="difm-page-actions">
    <button type="button" className="difm-button is-primary" onClick={() => setOpen(true)}>{t('Connect {account}', { account: pluginText(ports.channel.accountLabel) })}</button>
    {open && <CredentialDialog {...ports} close={() => setOpen(false)} />}
  </div>;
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
  const { paired, challenge, pollingProblem, voiceProblem } = status;
  return <div className="difm-messaging-settings">
    <p role="status">{account} · {paired ? t('Paired') : t('Ready to pair')}</p>
    {challenge && <PairingCode challenge={challenge} account={account} channel={channel} />}
    {pollingProblem && <p role="alert">{pluginText(pollingProblem)}</p>}
    {paired && voiceProblem && <p role="alert">{pluginText(voiceProblem)}</p>}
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
    {channel.setupHelp && <ChannelSetupHelp {...channel.setupHelp} label={pluginText(channel.setupHelp.label)} />}
    {error && (!status || status.account) && <p role="alert">{pluginText(error)}</p>}
    {status
      ? status.account
        ? <ConnectedAccount account={channel.addressPrefix + status.account.label} {...{ channel, status, busy, run }} />
        : <ConnectAccount {...{ channel, busy, error, run }} />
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
