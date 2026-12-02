import { useEffect, useState, type FormEvent } from 'react';
import type { AudioBridge, AudioPreferences, AudioProvider, AudioSettings, AudioVoice } from '../../contracts/audio.ts';
import type { SecretsBridge, SecretSummary } from '../../contracts/secrets.ts';
import { browserProvider } from './browser-provider.ts';
import type { AudioState } from './use-audio-settings.ts';
import { pushToTalkShortcut } from './use-push-to-talk.ts';
import './audio.css';

function ProviderPicker({ label, value, options, change }: {
  label: string; value: string | null; options: AudioProvider[]; change: (value: string | null) => void;
}) {
  const selected = options.find(({ id }) => id === value);
  return <label>{label}<select value={value ?? ''} onChange={(event) => change(event.currentTarget.value || null)}>
    <option value="">Off</option>
    {value && (!selected || !selected.enabled) && <option value={value} disabled>{selected?.name ?? value} (unavailable)</option>}
    {options.filter(({ enabled }) => enabled).map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
  </select></label>;
}

function PrepareBrowser({ provider }: { provider?: AudioProvider }) {
  const prepare = browserProvider(provider)?.prepare;
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ message: string; error?: boolean }>();
  if (!prepare) return null;
  const install = async () => {
    setBusy(true);
    setResult(undefined);
    try { await prepare(); setResult({ message: 'On-device speech is ready for your browser language.' }); }
    catch (error) { setResult({ message: error instanceof Error ? error.message : 'Could not prepare on-device speech.', error: true }); }
    finally { setBusy(false); }
  };
  return <div>
    <button type="button" className="difm-button" disabled={busy} onClick={() => void install()}>
      {busy ? 'Preparing…' : 'Prepare on-device speech'}
    </button>
    {result && <p role={result.error ? 'alert' : 'status'}>{result.message}</p>}
  </div>;
}

function useVoices(provider?: AudioProvider) {
  const browser = browserProvider(provider);
  const [local, setLocal] = useState<AudioVoice[]>([]);
  useEffect(() => {
    const refresh = () => setLocal(browser?.voices?.() ?? []);
    refresh();
    return browser?.onVoicesChanged?.(refresh);
  }, [browser]);
  return browser ? local : provider?.voices ?? [];
}

function ReplyFields({ provider, preferences, change }: {
  provider?: AudioProvider; preferences: AudioPreferences; change: (input: Partial<AudioPreferences>) => void;
}) {
  const voices = useVoices(provider);
  const { voice, speed } = preferences;
  if (!preferences.replies) return null;
  return <>
    {voices.length > 0
      ? <label>Voice<select value={voice} onChange={(event) => change({ voice: event.currentTarget.value })}>
        <option value="">Provider default</option>
        {voice && !voices.some(({ id }) => id === voice) && <option value={voice} disabled>{voice} (unavailable)</option>}
        {voices.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
      </select></label>
      : <label>Voice<input value={voice} maxLength={160} placeholder="Provider default"
        onChange={(event) => change({ voice: event.currentTarget.value })} /></label>}
    <label>Speed <input type="number" required min={0.5} max={2} step="any" value={Number.isFinite(speed) ? speed : ''}
      onChange={(event) => change({ speed: event.currentTarget.valueAsNumber })} /></label>
    {provider?.kind === 'server' && <p>Replies are sent to the provider to generate an AI voice.</p>}
  </>;
}

function useVault(secrets?: SecretsBridge) {
  const [list, setList] = useState<SecretSummary[]>();
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    void secrets?.list().then((value) => { if (active) setList(value); }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [secrets]);
  return { list, error };
}

type Credentials = Record<string, string | null>;

function VaultFields({ providers, secrets, credentials, change, busy }: {
  providers: AudioProvider[]; secrets?: SecretsBridge; credentials: Credentials; change: (id: string, secret: string | null) => void; busy: boolean;
}) {
  const { list, error } = useVault(secrets);
  const needsKey = providers.filter(({ enabled, credentialLabel }) => enabled && credentialLabel);
  if (!needsKey.length) return null;
  return <fieldset className="difm-card difm-voice-fields" disabled={busy}>
    <legend>Provider credentials</legend>
    <p>Create or rotate keys in <a href="#/secrets">Secrets</a>, then select a saved key here.</p>
    {error && <p role="alert">Could not list saved vault secrets.</p>}
    {needsKey.map(({ id, name, credentialId, credentialLabel }) => {
      const selected = Object.hasOwn(credentials, id) ? credentials[id] : credentialId;
      return <label key={id}>{name} · {credentialLabel}
        <select value={selected ?? ''} disabled={!list} onChange={(event) => change(id, event.currentTarget.value || null)}>
          <option value="">No saved key</option>
          {selected && !list?.some(({ id: key }) => key === selected) && <option value={selected} disabled>Saved key unavailable</option>}
          {list?.map(({ id: key, label, last4 }) => <option key={key} value={key}>{last4 ? `${label} (…${last4})` : label}</option>)}
        </select>
      </label>;
    })}
  </fieldset>;
}

function useVoiceForm({ bridge, settings, accept }: { bridge: AudioBridge; settings: AudioSettings; accept: AudioState['accept'] }) {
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
      accept(await bridge.save({ preferences, credentials }));
      setChanges({});
      setCredentials({});
      setResult({ message: 'Voice settings saved.' });
    } catch (error) {
      setResult({ message: error instanceof Error ? error.message : 'Could not save Voice settings.', error: true });
    } finally { setBusy(false); }
  };
  return { preferences, credentials, change, connect, save, busy, result,
    dirty: Boolean(Object.keys(changes).length || Object.keys(credentials).length) };
}

function VoiceForm({ bridge, settings, accept, secrets }: {
  bridge: AudioBridge; settings: AudioSettings; accept: AudioState['accept']; secrets?: SecretsBridge;
}) {
  const providers = settings.providers;
  const transcribers = providers.filter(({ transcribe }) => transcribe);
  const speakers = providers.filter(({ synthesize }) => synthesize);
  const form = useVoiceForm({ bridge, settings, accept });
  const { preferences, change, credentials, connect, busy, result, dirty } = form;
  const microphone = transcribers.find(({ id }) => id === preferences.microphone);
  const replies = speakers.find(({ id }) => id === preferences.replies);
  return <form className="difm-voice-settings" onSubmit={(event) => void form.save(event)}>
    <p>Manage providers in <a href="#/agent-plugins">Agent Plugins</a>.</p>
    <fieldset className="difm-card difm-voice-fields" disabled={busy}>
      <legend>Microphone and voice notes</legend>
      <ProviderPicker label="Microphone provider" value={preferences.microphone} options={transcribers}
        change={(microphone) => change({ microphone })} />
      <p>Hold the microphone button or {pushToTalkShortcut}, then release to insert the transcript into your draft.</p>
      {microphone?.kind === 'server' && <p>Microphone recordings are sent to the selected provider for transcription.</p>}
      <PrepareBrowser key={microphone?.id} provider={microphone} />
      <ProviderPicker label="Voice-note transcription provider" value={preferences.voiceNotes}
        options={transcribers.filter(({ kind }) => kind === 'server')} change={(voiceNotes) => change({ voiceNotes })} />
      <p>Voice notes from paired messaging accounts are sent to this provider. Their transcripts open in Chat.</p>
    </fieldset>
    <fieldset className="difm-card difm-voice-fields" disabled={busy}>
      <legend>Spoken replies</legend>
      <ProviderPicker label="Spoken reply provider" value={preferences.replies} options={speakers}
        change={(replies) => change({ replies, voice: '' })} />
      <ReplyFields provider={replies} preferences={preferences} change={change} />
    </fieldset>
    <VaultFields providers={providers} secrets={secrets} credentials={credentials} change={connect} busy={busy} />
    <div className="difm-page-actions"><button type="submit" className="difm-button is-primary" disabled={busy || !dirty}>Save voice settings</button></div>
    {result && <p role={result.error ? 'alert' : 'status'}>{result.message}</p>}
  </form>;
}

export function VoiceSettings({ bridge, state, secrets }: { bridge?: AudioBridge; state?: AudioState; secrets?: SecretsBridge }) {
  if (!bridge || !state || state.error) return <p role="status">Voice settings are unavailable.</p>;
  if (!state.settings) return <p role="status">Loading voice settings…</p>;
  return <VoiceForm bridge={bridge} settings={state.settings} accept={state.accept} secrets={secrets} />;
}
