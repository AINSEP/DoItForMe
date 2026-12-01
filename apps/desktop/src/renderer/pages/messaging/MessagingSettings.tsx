import { useEffect, useRef, useState, type FormEvent } from 'react';
import { SecretInput } from '@jini-ai/ui-kit/react';
import type { MessagingBridge, MessagingRequest, MessagingSettings as Status } from '../../../contracts/messaging.ts';
import './messaging.css';

function useMessaging({ bridge }: { bridge: MessagingBridge }) {
  const [status, setStatus] = useState<Status>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const revision = useRef(0);
  useEffect(() => {
    let active = true;
    const refresh = () => {
      const current = revision.current;
      void bridge.request({ action: 'status' }).then((value) => {
        if (active && current === revision.current) setStatus(value);
      }).catch(() => { if (active && current === revision.current) setError('Messaging settings are unavailable.'); });
    };
    refresh();
    const timer = window.setInterval(refresh, 2_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [bridge]);
  const run = async (input: MessagingRequest) => {
    revision.current += 1;
    setBusy(true);
    setError('');
    try { setStatus(await bridge.request(input)); }
    catch (error) { setError(error instanceof Error ? error.message.replace(/^.*?Error: /u, '') : 'Messaging settings are unavailable.'); }
    finally { revision.current += 1; setBusy(false); }
  };
  return { status, error, busy, run };
}

function ConnectBot({ busy, run }: { busy: boolean; run: (request: MessagingRequest) => Promise<void> }) {
  const field = useRef<HTMLInputElement>(null);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const input = field.current;
    if (!input) return;
    const token = input.value;
    input.value = '';
    void run({ action: 'connect', token });
  };
  return <form className="difm-messaging-settings" onSubmit={submit}>
    <p>Create a bot with @BotFather in Telegram and dedicate it to this DIFM installation.</p>
    <label htmlFor="difm-telegram-token">Bot token</label>
    <SecretInput id="difm-telegram-token" ref={field} label="bot token" autoComplete="off" required maxLength={120} disabled={busy} />
    <div className="difm-page-actions">
      <button className="difm-button is-primary" type="submit" disabled={busy}>{busy ? 'Connecting…' : 'Connect bot'}</button>
    </div>
  </form>;
}

function PairingCode({ challenge, bot }: { challenge: NonNullable<Status['challenge']>; bot: string }) {
  const command = '/pair ' + challenge.code;
  return <div className="difm-messaging-settings">
    <label htmlFor="difm-telegram-pair">Send this command in a private message to @{bot}</label>
    <input id="difm-telegram-pair" readOnly value={command} onFocus={(event) => event.currentTarget.select()} />
    <small>Expires at {new Date(challenge.expiresAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.</small>
  </div>;
}

function ConnectedBot({ bot, status, busy, run }: {
  bot: string; status: Status; busy: boolean; run: (request: MessagingRequest) => Promise<void>;
}) {
  const { paired, challenge, pollingProblem } = status;
  return <div className="difm-messaging-settings">
    <p role="status">@{bot} · {paired ? 'Paired' : 'Ready to pair'}</p>
    {challenge && <PairingCode challenge={challenge} bot={bot} />}
    {pollingProblem && <p role="alert">{pollingProblem}</p>}
    <div className="difm-page-actions">
      {paired
        ? <button className="difm-button" type="button" disabled={busy} onClick={() => void run({ action: 'unpair' })}>Unpair</button>
        : <button className="difm-button is-primary" type="button" disabled={busy} onClick={() => void run({ action: 'pair' })}>
          {challenge ? 'Get a new code' : 'Get a pairing code'}
        </button>}
      <button className="difm-button" type="button" disabled={busy} onClick={() => void run({ action: 'disconnect' })}>Disconnect bot</button>
    </div>
  </div>;
}

function TelegramSettings({ bridge }: { bridge: MessagingBridge }) {
  const { status, error, busy, run } = useMessaging({ bridge });
  return <section className="difm-messaging-settings">
    <h3>Telegram</h3>
    <p>Get DIFM notifications in one private chat while the desktop app is running. Reply to a review message to approve or reject it.</p>
    <p>Telegram follows your notification triggers and quiet hours.</p>
    {error && <p role="alert">{error}</p>}
    {status
      ? status.account
        ? <ConnectedBot bot={status.account.label} {...{ status, busy, run }} />
        : <ConnectBot {...{ busy, run }} />
      : !error && <p role="status">Loading Telegram settings…</p>}
  </section>;
}

export function MessagingSettings({ bridge }: { bridge: MessagingBridge | undefined }) {
  return bridge ? <TelegramSettings bridge={bridge} /> : <p>Open Do It For Me to manage messaging.</p>;
}
