import { useState } from 'react';
import type { CalendarActions, CalendarBridge, CalendarRead } from '@difm/contracts/calendar';
import type { CalendarUi } from '../../../../../apps/desktop/src/renderer/composition/calendar-ui.ts';

export function CalendarConnection({ ui, bridge, data, reportError }: {
  ui: CalendarUi; bridge: CalendarBridge; data: CalendarRead; reportError(error: unknown): void;
}) {
  const { t } = ui.useI18n();
  type Advanced = CalendarActions['connectAdvanced'][0];
  const [choice, setChoice] = useState<{ advanced?: Advanced; count: number }>();
  const connect = async (advanced?: Advanced, uploadExisting?: boolean) => {
    try {
      const result = advanced ? await bridge.request({ action: 'connectAdvanced', input: { ...advanced, uploadExisting } })
        : await bridge.request({ action: 'connect', input: { uploadExisting } });
      if (result.status === 'needs-upload-choice') setChoice({ advanced, count: result.existing });
      else setChoice(undefined);
    } catch (error) { reportError(error); }
  };
  if (data.google === 'connecting') return <>
    <p role="status">{t('Complete Google consent in your browser.')}</p>
    <button type="button" onClick={() => { void bridge.request({ action: 'cancelConnect', input: undefined }).catch(reportError); }}>{t('Cancel sign-in')}</button>
  </>;
  if (data.google === 'write') return <div className="difm-calendar-form">
    <label className="difm-calendar-checkbox"><input type="checkbox" checked={data.approvalRequired} onChange={(event) => {
      void bridge.request({ action: 'setApproval', input: { required: event.target.checked } }).catch(reportError);
    }} />{t('Ask before writing changes to Google Calendar')}</label>
    {data.approvalRequired && data.pending > 0 && <button type="button" onClick={() => {
      void bridge.request({ action: 'approveSync', input: { revision: data.revision } }).catch(reportError);
    }}>{t('Review pending Google changes')}</button>}
    <button type="button" onClick={() => { void bridge.request({ action: 'disconnect', input: undefined }).catch(reportError); }}>{t('Disconnect Google Calendar')}</button>
  </div>;
  if (choice) return <div className="difm-calendar-form" role="group" aria-label={t('Upload existing events?')}>
    <p>{t('Upload existing events?')} ({choice.count})</p>
    <button type="button" onClick={() => { void connect(choice.advanced, true); }}>{t('Upload existing events')}</button>
    <button type="button" onClick={() => { void connect(choice.advanced, false); }}>{t('Sync new events only')}</button>
    <button type="button" onClick={() => setChoice(undefined)}>{t('Cancel')}</button>
  </div>;
  return <div className="difm-calendar-form">
    <p>{t('Sign in to sync events with your primary Google Calendar.')}</p>
    <button type="button" disabled={!data.configured} onClick={() => { void connect(); }}>{t('Sign in with Google')}</button>
    {!data.configured && <p>{t('This build does not include a Google sign-in client.')}</p>}
    <details>
      <summary>{t('Advanced')}</summary>
      <form className="difm-calendar-form" onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        void connect({ clientId: String(form.get('clientId') ?? ''), clientSecret: String(form.get('clientSecret') ?? '') || undefined });
        event.currentTarget.reset();
      }}>
        <label>{t('Google OAuth client ID')}<input name="clientId" maxLength={300} required /></label>
        <label>{t('Google OAuth client secret')}<input name="clientSecret" type="password" maxLength={300} autoComplete="off" /></label>
        <button type="submit">{t('Sign in with your OAuth client')}</button>
      </form>
    </details>
  </div>;
}
