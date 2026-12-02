import { useT } from '@jini-ai/ui';
import { useEffect, useState } from 'react';
import { triggerLabels, type DesktopNotificationPreferences, type NotificationsBridge, type NotificationTrigger } from '../../../contracts/notifications.ts';
import { taskError } from '../tasks/task-query.ts';
import './notifications.css';

type Preferences = DesktopNotificationPreferences;
const triggers = Object.keys(triggerLabels) as NotificationTrigger[];

function QuietHoursFields({ hours, update }: { hours: Preferences['quietHours']; update: (hours: Preferences['quietHours']) => void }) {
  const t = useT();
  return <fieldset className="difm-notification-preference">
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
  const [preferences, setPreferences] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const dirty = preferences !== saved;
  return <form className="difm-notification-settings" onSubmit={(event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setStatus('');
    void bridge.request({ action: 'save', preferences }).then(() => {
      setSaved(preferences);
      setStatus('Notification preferences saved.');
    }).catch((error: unknown) => setError(taskError({ error }))).finally(() => setBusy(false));
  }}>
    <fieldset disabled={busy} className="difm-notification-preference">
      <legend>{t('Notify me when')}</legend>
      {triggers.map((name) => <label key={name}>
        <input type="checkbox" checked={preferences.triggers[name]} onChange={(event) =>
          setPreferences({ ...preferences, triggers: { ...preferences.triggers, [name]: event.currentTarget.checked } })} />
        {t(triggerLabels[name])}
      </label>)}
    </fieldset>
    <QuietHoursFields hours={preferences.quietHours} update={(quietHours) => setPreferences({ ...preferences, quietHours })} />
    <div className="difm-notification-save">
      <button type="submit" className="difm-button is-primary" disabled={!dirty || busy}>{t('Save preferences')}</button>
      {error && <span role="alert">{t(error)}</span>}
      {status && !dirty && <span role="status">{t(status)}</span>}
    </div>
  </form>;
}

export function NotificationSettings({ bridge }: { bridge: NotificationsBridge | undefined }) {
  const t = useT();
  const [initial, setInitial] = useState<Preferences>();
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    void bridge?.request({ action: 'preferences' }).then((preferences) => { if (current) setInitial(preferences); })
      .catch((error: unknown) => { if (current) setError(taskError({ error })); });
    return () => { current = false; };
  }, [bridge]);
  if (!bridge) return <p>{t('Open Do It For Me in Electron to manage notification preferences.')}</p>;
  if (error) return <p role="alert">{t(error)}</p>;
  if (!initial) return <p role="status">{t('Loading notification preferences…')}</p>;
  return <PreferencesForm initial={initial} bridge={bridge} />;
}
