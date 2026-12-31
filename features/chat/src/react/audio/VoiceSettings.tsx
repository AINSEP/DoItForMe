import { describeFailure, reportRendererFailure } from '../failures.js';
import type { useT } from '@jini-ai/ui';

type TextUi = { useT: typeof useT; browserProvider: ReadBrowserAudio };
import { useEffect, useState, type FormEvent } from 'react';
import { isAudioCancelled, type AudioBridge, type AudioPreferences, type AudioProvider, type AudioSettings, type AudioVoice } from '@difm/contracts/audio';
import type { SecretsBridge, SecretSummary } from '@difm/contracts';
import type { ReadBrowserAudio } from './voice-ports.js';
import type { AudioState } from './use-audio-settings.js';
import { pushToTalkShortcut } from './voice-shortcut.js';
import './audio.css';

function ProviderPicker({ label, value, options, change, ui }: { ui: TextUi;
  label: string; value: string | null; options: AudioProvider[]; change: (value: string | null) => void;
}) {
  const t = ui.useT();
  const selected = options.find(({ id }) => id === value);
  return <label>{label}<select value={value ?? ''} onChange={(event) => change(event.currentTarget.value || null)}>
    <option value="">{t('Off')}</option>
    {value && (!selected || !selected.enabled) && <option value={value} disabled>{selected?.name ?? value} {t('(unavailable)')}</option>}
    {options.filter(({ enabled }) => enabled).map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
  </select></label>;
}

function PrepareBrowser({ provider, ui }: { provider?: AudioProvider; ui: TextUi }) {
  const t = ui.useT();
  const prepare = ui.browserProvider(provider)?.prepare;
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ message: string; error?: boolean }>();
  if (!prepare) return null;
  const install = async () => {
    setBusy(true);
    setResult(undefined);
    try { await prepare(); setResult({ message: 'On-device speech is ready for your browser language.' }); }
    catch (error) { setResult({ message: describeFailure(error, 'Could not prepare on-device speech.'), error: true }); }
    finally { setBusy(false); }
  };
  return <div>
    <button type="button" className="difm-button" disabled={busy} onClick={() => void install()}>
      {busy ? t('Preparing…') : t('Prepare on-device speech')}
    </button>
    {result && <p role={result.error ? 'alert' : 'status'}>{t(result.message)}</p>}
  </div>;
}

function BrowserServiceNote({ provider, ui }: { provider?: AudioProvider; ui: TextUi }) {
  const t = ui.useT();
  const browser = ui.browserProvider(provider);
  if (browser?.notOffered) return <p>{t('This choice does not work in the Mac app. Choose another microphone provider.')}</p>;
  if (!browser?.sendsToBrowserService) return null;
  return <p>{t("Your microphone audio is sent to your browser's speech service, which turns it into text.")}</p>;
}

function useVoices(browserProvider: ReadBrowserAudio, provider?: AudioProvider) {
  const browser = browserProvider(provider);
  const [local, setLocal] = useState<AudioVoice[]>([]);
  useEffect(() => {
    const refresh = () => setLocal(browser?.voices?.() ?? []);
    refresh();
    return browser?.onVoicesChanged?.(refresh);
  }, [browser]);
  return browser ? local : provider?.voices ?? [];
}

function ReplyFields({ provider, preferences, change, ui, useVoiceOptions = useVoices }: { ui: TextUi; useVoiceOptions?: typeof useVoices;
  provider?: AudioProvider; preferences: AudioPreferences; change: (input: Partial<AudioPreferences>) => void;
}) {
  const t = ui.useT();
  const voices = useVoiceOptions(ui.browserProvider, provider);
  const { voice, speed } = preferences;
  if (!preferences.replies) return null;
  return <>
    {voices.length > 0
      ? <label>{t('Voice')}<select value={voice} onChange={(event) => change({ voice: event.currentTarget.value })}>
        <option value="">{t('Provider default')}</option>
        {voice && !voices.some(({ id }) => id === voice) && <option value={voice} disabled>{voice} {t('(unavailable)')}</option>}
        {voices.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
      </select></label>
      : <label>{t('Voice')}<input value={voice} maxLength={160} placeholder={t('Provider default')}
        onChange={(event) => change({ voice: event.currentTarget.value })} /></label>}
    <label>{t('Speed')} <input type="number" required min={0.5} max={2} step="any" value={Number.isFinite(speed) ? speed : ''}
      onChange={(event) => change({ speed: event.currentTarget.valueAsNumber })} /></label>
    {provider?.kind === 'server' && <p>{t('Replies are sent to the provider to generate an AI voice.')}</p>}
  </>;
}

function useVault(secrets?: SecretsBridge) {
  const [list, setList] = useState<SecretSummary[]>();
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    void secrets?.list().then((value) => { if (active) setList(value); }).catch((error: unknown) => { if (active) { reportRendererFailure(error, 'List saved voice credentials'); setError(true); } });
    return () => { active = false; };
  }, [secrets]);
  return { list, error };
}

type Credentials = Record<string, string | null>;

function VaultFields({ providers, list, error, credentials, change, busy, ui }: { ui: TextUi;
  providers: AudioProvider[]; list?: SecretSummary[]; error: boolean; credentials: Credentials; change: (id: string, secret: string | null) => void; busy: boolean;
}) {
  const t = ui.useT();
  const needsKey = providers.filter(({ enabled, credentialLabel }) => enabled && credentialLabel);
  if (!needsKey.length) return null;
  return <fieldset className="difm-card difm-voice-fields" disabled={busy}>
    <legend>{t('Provider credentials')}</legend>
    <p>{t('Create or rotate keys in')} <a href="/secrets">{t('Secrets')}</a>{t(', then select a saved key here.')}</p>
    {error && <p role="alert">{t('Could not list saved vault secrets.')}</p>}
    {needsKey.map(({ id, name, credentialId, credentialLabel }) => {
      const selected = Object.hasOwn(credentials, id) ? credentials[id] : credentialId;
      return <label key={id}>{name} · {credentialLabel}
        <select value={selected ?? ''} disabled={!list} onChange={(event) => change(id, event.currentTarget.value || null)}>
          <option value="">{t('No saved key')}</option>
          {selected && !list?.some(({ id: key }) => key === selected) && <option value={selected} disabled>{t('Saved key unavailable')}</option>}
          {list?.map(({ id: key, label, last4 }) => <option key={key} value={key}>{last4 ? t('{label} (…{last4})', { label, last4 }) : label}</option>)}
        </select>
      </label>;
    })}
  </fieldset>;
}

function useVoiceForm({ saveSettings, settings, accept }: { saveSettings: AudioBridge['save']; settings: AudioSettings; accept: AudioState['accept'] }) {
  const [changes, setChanges] = useState<Partial<AudioPreferences>>({});
  const [credentials, setCredentials] = useState<Credentials>({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ message: string; error?: boolean }>();
  const preferences = { ...settings.preferences, ...changes };
  const change = (input: Partial<AudioPreferences>) => { setChanges((current) => ({ ...current, ...input })); setResult(undefined); };
  const connect = (id: string, secretId: string | null) => {
    setCredentials((current) => ({ ...current, [id]: secretId })); setResult(undefined);
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setResult(undefined);
    try {
      const saved = await saveSettings({ preferences, credentials });
      if (isAudioCancelled(saved)) return;
      accept(saved);
      setChanges({});
      setCredentials({});
      setResult({ message: 'Voice settings saved.' });
    } catch (error) {
      setResult({ message: describeFailure(error, 'Could not save Voice settings.'), error: true });
    } finally { setBusy(false); }
  };
  return { preferences, credentials, change, connect, save, busy, result,
    dirty: Boolean(Object.keys(changes).length || Object.keys(credentials).length) };
}

function VoiceForm({ saveSettings, settings, accept, secrets, ui, useForm = useVoiceForm, useKeys = useVault }: { ui: TextUi; useForm?: typeof useVoiceForm; useKeys?: typeof useVault;
  saveSettings: AudioBridge['save']; settings: AudioSettings; accept: AudioState['accept']; secrets?: SecretsBridge;
}) {
  const t = ui.useT();
  const { list, error } = useKeys(secrets);
  const providers = settings.providers;
  const transcribers = providers.filter(({ transcribe }) => transcribe);
  const speakers = providers.filter(({ synthesize }) => synthesize);
  const form = useForm({ saveSettings, settings, accept });
  const { preferences, change, credentials, connect, busy, result, dirty } = form;
  const microphone = transcribers.find(({ id }) => id === preferences.microphone);
  // A choice this window cannot run is left out, unless it is the saved one: then it is named and explained.
  const microphones = transcribers.filter((provider) => provider === microphone || !ui.browserProvider(provider)?.notOffered);
  const replies = speakers.find(({ id }) => id === preferences.replies);
  return <form className="difm-voice-settings" onSubmit={(event) => void form.save(event)}>
    <p>{t('Manage providers in')} <a href="/agent-plugins">{t('Agent Plugins')}</a>.</p>
    <fieldset className="difm-card difm-voice-fields" disabled={busy}>
      <legend>{t('Microphone and voice notes')}</legend>
      <ProviderPicker ui={ui} label={t('Microphone provider')} value={preferences.microphone} options={microphones}
        change={(microphone) => change({ microphone })} />
      <p>{t('Hold the microphone button or')} {pushToTalkShortcut}{t(', then release to insert the transcript into your draft.')}</p>
      {microphone?.kind === 'server' && <p>{t('Microphone recordings are sent to the selected provider for transcription.')}</p>}
      <BrowserServiceNote ui={ui} provider={microphone} />
      <PrepareBrowser ui={ui} key={microphone?.id} provider={microphone} />
      <ProviderPicker ui={ui} label={t('Voice-note transcription provider')} value={preferences.voiceNotes}
        options={transcribers.filter(({ kind }) => kind === 'server')} change={(voiceNotes) => change({ voiceNotes })} />
      <p>{t('Voice notes from paired messaging accounts are sent to this provider. Their transcripts open in Chat.')}</p>
    </fieldset>
    <fieldset className="difm-card difm-voice-fields" disabled={busy}>
      <legend>{t('Spoken replies')}</legend>
      <ProviderPicker ui={ui} label={t('Spoken reply provider')} value={preferences.replies} options={speakers}
        change={(replies) => change({ replies, voice: '' })} />
      <ReplyFields ui={ui} provider={replies} preferences={preferences} change={change} />
    </fieldset>
    <VaultFields ui={ui} providers={providers} list={list} error={error} credentials={credentials} change={connect} busy={busy} />
    <div className="difm-page-actions"><button type="submit" className="difm-button is-primary" disabled={busy || !dirty}>{t('Save voice settings')}</button></div>
    {result && <p role={result.error ? 'alert' : 'status'}>{t(result.message)}</p>}
  </form>;
}

export function VoiceSettings({ saveSettings, state, secrets, ui }: { ui: TextUi; saveSettings?: AudioBridge['save']; state?: AudioState; secrets?: SecretsBridge }) {
  const t = ui.useT();
  if (!saveSettings || !state || state.error) return <p role="status">{t('Voice settings are unavailable.')}</p>;
  if (!state.settings) return <p role="status">{t('Loading voice settings…')}</p>;
  return <VoiceForm ui={ui} saveSettings={saveSettings} settings={state.settings} accept={state.accept} secrets={secrets} />;
}
