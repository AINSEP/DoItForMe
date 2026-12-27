import { operationError } from '@difm/contracts';
import { useEffect, useState } from 'react';
import type { z } from 'zod';
import { triggerLabels, type DesktopNotificationPreferences, type NotificationPermission, type NotificationTrigger } from '@difm/contracts';
import type { notificationPreferenceUpdate } from '@difm/contracts';
import type { PreferenceReads, NotificationSettingsUi } from '../ports.ts';
import './notifications.css';

type Preferences = DesktopNotificationPreferences;
type Updates = z.input<typeof notificationPreferenceUpdate>;
const triggers = Object.keys(triggerLabels) as NotificationTrigger[];

function QuietHoursFields({ ui, hours, update, busy }: { ui: NotificationSettingsUi; hours: Preferences['quietHours']; update: (hours: Preferences['quietHours']) => void; busy: boolean }) {
  const t = ui.useT();
  return <fieldset className="difm-notification-preference" disabled={busy}>
    <legend>{t('Quiet hours')}</legend>
    <label><input type="checkbox" checked={Boolean(hours)} onChange={(event) =>
      update(event.currentTarget.checked ? { start: '22:00', end: '07:00' } : null)} /> {' '}{t('Pause desktop alerts during quiet hours')}</label>
    {hours && <div className="difm-notification-times">
      <label>{t('Start')}{' '}<input type="time" required value={hours.start}
        onChange={(event) => update({ ...hours, start: event.currentTarget.value })} /></label>
      <label>{t('End')}{' '}<input type="time" required value={hours.end}
        onChange={(event) => update({ ...hours, end: event.currentTarget.value })} /></label>
    </div>}
    <p>{t('Uses this computer’s local time. New items still appear in the notification inbox.')}</p>
  </fieldset>;
}

function PreferencesForm({ initial, ui }: { initial: Preferences; ui: NotificationSettingsUi }) {
  const t = ui.useT();
  const [updates, setUpdates] = useState<Updates>({});
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const sendTest = () => {
    setBusy(true);
    setError('');
    setStatus('');
    void ui.test().then(() => setStatus('Test notification added to the bell.'))
      .catch((error: unknown) => setError(operationError({ error, fallback: 'The task operation could not finish.' }))).finally(() => setBusy(false));
  };
  const dirty = Object.keys(updates).length > 0;
  const quietHours = updates.quietHours === undefined ? initial.quietHours : updates.quietHours;
  return <form className="difm-notification-settings" onSubmit={(event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setStatus('');
    void ui.save(updates).then(() => {
      setUpdates({});
      setStatus('Notification preferences saved.');
    }).catch((error: unknown) => setError(operationError({ error, fallback: 'The task operation could not finish.' }))).finally(() => setBusy(false));
  }}>
    <fieldset disabled={busy} className="difm-notification-preference">
      <legend>{t('Notify me when')}</legend>
      {triggers.map((name) => <label key={name}>
        <input type="checkbox" checked={updates.triggers?.[name] ?? initial.triggers[name]} onChange={(event) =>
          setUpdates({ ...updates, triggers: { ...updates.triggers, [name]: event.currentTarget.checked } })} />
        {t(triggerLabels[name])}
      </label>)}
    </fieldset>
    <QuietHoursFields ui={ui} hours={quietHours} busy={busy} update={(quietHours) => setUpdates({ ...updates, quietHours })} />
    <div className="difm-notification-save">
      <button type="submit" className="difm-button is-primary" disabled={!dirty || busy}>{t('Save preferences')}</button>
      <button type="button" className="difm-button" disabled={busy} onClick={sendTest}>{t('Send test notification')}</button>
      {error && <span role="alert">{t(error)}</span>}
      {status && <span role="status">{t(status)}</span>}
    </div>
  </form>;
}

function BrowserPermission({ ui }: { ui: NotificationSettingsUi }) {
  const t = ui.useT();
  const [permission, setPermission] = useState(() => 'Notification' in window ? Notification.permission : 'denied');
  const [error, setError] = useState('');
  return <>
    <p>{t(permission === 'granted' ? 'Browser notifications are allowed.' : 'Allow notifications in your browser to see banners.')}</p>
    {permission === 'default' && <button type="button" className="difm-button" onClick={() => {
      void Notification.requestPermission().then(setPermission).catch((error: unknown) => setError(operationError({ error, fallback: 'The task operation could not finish.' })));
    }}>{t('Enable browser notifications')}</button>}
    {error && <p role="alert">{t(error)}</p>}
  </>;
}

function SystemPermission({ ui, supported, settingsAvailable }: NotificationPermission & { ui: NotificationSettingsUi }) {
  const t = ui.useT();
  const [error, setError] = useState('');
  const [opened, setOpened] = useState(false);
  return <>
    <p>{t(supported ? 'Allow notifications for Do It For Me in system settings.' : 'Desktop banners are unavailable on this system.')}</p>
    {settingsAvailable && <button type="button" className="difm-button" onClick={() => {
      setError('');
      void ui.openSettings().then((result) => setOpened(result.opened))
        .catch((error: unknown) => setError(operationError({ error, fallback: 'The task operation could not finish.' })));
    }}>{t('Open system notification settings')}</button>}
    {opened && <p role="status">{t('Turn on Allow Notifications for Do It For Me in the pane that opened.')}</p>}
    {error && <p role="alert">{t(error)}</p>}
  </>;
}

export function useDesktopPermission(ui: Pick<NotificationSettingsUi, 'permission'>) {
  const [state, setState] = useState<NotificationPermission>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    void ui.permission().then((status) => { if (active) setState(status); })
      .catch((error: unknown) => { if (active) setError(operationError({ error, fallback: 'The task operation could not finish.' })); });
    return () => { active = false; };
  }, [ui]);
  return { state, error };
}

function DesktopPermission({ ui }: { ui: NotificationSettingsUi }) {
  const t = ui.useT();
  const { state, error } = ui.useDesktopPermission(ui);
  if (!state && !error) return null;
  return <section className="difm-notification-permission" aria-label={t('Desktop banners')}>
    <h2>{t('Desktop banners')}</h2>
    {state?.host === 'browser' && <BrowserPermission ui={ui} />}
    {state?.host === 'electron' && <SystemPermission ui={ui} {...state} />}
    {error && <p role="alert">{t(error)}</p>}
  </section>;
}

export function usePreferences(reads: PreferenceReads | undefined) {
  const [initial, setInitial] = useState<Preferences>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    let sequence = 0;
    const refresh = () => {
      const request = ++sequence;
      void reads?.preferences().then((preferences) => {
        if (!current || request !== sequence) return;
        setInitial(preferences);
        setError('');
      }).catch((error: unknown) => { if (current && request === sequence) setError(operationError({ error, fallback: 'The task operation could not finish.' })); });
    };
    refresh();
    const unsubscribe = reads?.onChanged({ listener: refresh });
    return () => { current = false; unsubscribe?.(); };
  }, [reads, attempt]);
  const retry = () => { setError(''); setAttempt((value) => value + 1); };
  return { initial, error, retry };
}

export function NotificationSettings({ reads, ui }: { reads: PreferenceReads | undefined; ui: NotificationSettingsUi }) {
  const t = ui.useT();
  const { initial, error, retry } = ui.usePreferences(reads);
  if (!reads) return <p>{t('Open Do It For Me in the desktop app to manage notification preferences.')}</p>;
  if (error) return <>
    <p role="alert">{t(error)}</p>
    {!initial && <button className="difm-button" type="button" onClick={retry}>{t('Retry')}</button>}
  </>;
  if (!initial) return <p role="status">{t('Loading notification preferences…')}</p>;
  return <><DesktopPermission ui={ui} /><PreferencesForm initial={initial} ui={ui} /></>;
}
