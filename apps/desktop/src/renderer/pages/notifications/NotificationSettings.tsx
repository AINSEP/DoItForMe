import { useT } from '@jini-ai/ui';
import { useEffect, useState } from 'react';
import type { z } from 'zod';
import { triggerLabels, type DesktopNotificationPreferences, type NotificationPermission, type NotificationsBridge, type NotificationTrigger } from '../../../contracts/notifications.ts';
import type { notificationPreferenceUpdate } from '../../../contracts/notifications.ts';
import { taskError } from '../../shared/operation-error.ts';
import { invoke } from '../../bridge.ts';
import './notifications.css';

type Preferences = DesktopNotificationPreferences;
type Updates = z.input<typeof notificationPreferenceUpdate>;
const triggers = Object.keys(triggerLabels) as NotificationTrigger[];

function QuietHoursFields({ hours, update, busy }: { hours: Preferences['quietHours']; update: (hours: Preferences['quietHours']) => void; busy: boolean }) {
  const t = useT();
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

function PreferencesForm({ initial, bridge }: { initial: Preferences; bridge: NotificationsBridge }) {
  const t = useT();
  const [updates, setUpdates] = useState<Updates>({});
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const sendTest = () => {
    setBusy(true);
    setError('');
    setStatus('');
    void invoke('notification.test', {}).then(() => setStatus('Test notification added to the bell.'))
      .catch((error: unknown) => setError(taskError({ error }))).finally(() => setBusy(false));
  };
  const dirty = Object.keys(updates).length > 0;
  const quietHours = updates.quietHours === undefined ? initial.quietHours : updates.quietHours;
  return <form className="difm-notification-settings" onSubmit={(event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setStatus('');
    void bridge.request({ action: 'save', preferences: updates }).then(() => {
      setUpdates({});
      setStatus('Notification preferences saved.');
    }).catch((error: unknown) => setError(taskError({ error }))).finally(() => setBusy(false));
  }}>
    <fieldset disabled={busy} className="difm-notification-preference">
      <legend>{t('Notify me when')}</legend>
      {triggers.map((name) => <label key={name}>
        <input type="checkbox" checked={updates.triggers?.[name] ?? initial.triggers[name]} onChange={(event) =>
          setUpdates({ ...updates, triggers: { ...updates.triggers, [name]: event.currentTarget.checked } })} />
        {t(triggerLabels[name])}
      </label>)}
    </fieldset>
    <QuietHoursFields hours={quietHours} busy={busy} update={(quietHours) => setUpdates({ ...updates, quietHours })} />
    <div className="difm-notification-save">
      <button type="submit" className="difm-button is-primary" disabled={!dirty || busy}>{t('Save preferences')}</button>
      <button type="button" className="difm-button" disabled={busy} onClick={sendTest}>{t('Send test notification')}</button>
      {error && <span role="alert">{t(error)}</span>}
      {status && <span role="status">{t(status)}</span>}
    </div>
  </form>;
}

function BrowserPermission() {
  const t = useT();
  const [permission, setPermission] = useState(() => 'Notification' in window ? Notification.permission : 'denied');
  return <>
    <p>{t(permission === 'granted' ? 'Browser notifications are allowed.' : 'Allow notifications in your browser to see banners.')}</p>
    {permission === 'default' && <button type="button" className="difm-button" onClick={() => {
      void Notification.requestPermission().then(setPermission).catch(() => {});
    }}>{t('Enable browser notifications')}</button>}
  </>;
}

function SystemPermission({ supported, settingsAvailable }: NotificationPermission) {
  const t = useT();
  const [error, setError] = useState('');
  const [opened, setOpened] = useState(false);
  return <>
    <p>{t(supported ? 'Allow notifications for Do It For Me in system settings.' : 'Desktop banners are unavailable on this system.')}</p>
    {settingsAvailable && <button type="button" className="difm-button" onClick={() => {
      setError('');
      void invoke('notification.openSettings', {}).then((result) => setOpened(result.opened))
        .catch((error: unknown) => setError(taskError({ error })));
    }}>{t('Open system notification settings')}</button>}
    {opened && <p role="status">{t('Turn on Allow Notifications for Do It For Me in the pane that opened.')}</p>}
    {error && <p role="alert">{t(error)}</p>}
  </>;
}

function DesktopPermission() {
  const t = useT();
  const [state, setState] = useState<NotificationPermission>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    void invoke('notification.permission', {}).then((status) => { if (active) setState(status); })
      .catch((error: unknown) => { if (active) setError(taskError({ error })); });
    return () => { active = false; };
  }, []);
  if (!state && !error) return null;
  return <section className="difm-notification-permission" aria-label={t('Desktop banners')}>
    <h2>{t('Desktop banners')}</h2>
    {state?.host === 'browser' && <BrowserPermission />}
    {state?.host === 'electron' && <SystemPermission {...state} />}
    {error && <p role="alert">{t(error)}</p>}
  </section>;
}

export function NotificationSettings({ bridge }: { bridge: NotificationsBridge | undefined }) {
  const t = useT();
  const [initial, setInitial] = useState<Preferences>();
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    let sequence = 0;
    const refresh = () => {
      const request = ++sequence;
      void bridge?.request({ action: 'preferences' }).then((preferences) => {
        if (!current || request !== sequence) return;
        setInitial(preferences);
        setError('');
      }).catch((error: unknown) => { if (current && request === sequence) setError(taskError({ error })); });
    };
    refresh();
    const unsubscribe = bridge?.onChanged({ listener: refresh });
    return () => { current = false; unsubscribe?.(); };
  }, [bridge]);
  if (!bridge) return <p>{t('Open Do It For Me in Electron to manage notification preferences.')}</p>;
  if (error) return <p role="alert">{t(error)}</p>;
  if (!initial) return <p role="status">{t('Loading notification preferences…')}</p>;
  return <><DesktopPermission /><PreferencesForm initial={initial} bridge={bridge} /></>;
}
