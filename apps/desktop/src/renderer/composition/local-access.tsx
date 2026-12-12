import { useEffect, useState } from 'react';
import { useT } from '@jini-ai/ui';
import { invoke, readBridge } from '../bridge.ts';

type Status = { localAccess: 'open' | 'locked'; mcpToken?: string };

function reportFailure(error: unknown) {
  console.warn('Could not update local access.', error instanceof Error ? error.name : typeof error);
}

export function useLocalAccessSection() {
  const t = useT();
  const [status, setStatus] = useState<Status>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    const refresh = () => {
      void invoke('settings.local_access.get', {}).then((value) => {
        if (active) { setStatus(value); setFailed(false); }
      }, (error: unknown) => { if (active) { reportFailure(error); setFailed(true); } });
    };
    const unsubscribe = readBridge({ win: window })?.appData.onDisplayChanged?.({ listener: refresh });
    refresh();
    return () => { active = false; unsubscribe?.(); };
  }, []);
  const locked = status?.localAccess === 'locked';
  const toggle = async () => {
    setBusy(true);
    try {
      setStatus(await invoke('settings.local_access.set', { localAccess: locked ? 'open' : 'locked' }));
      setFailed(false);
    } catch (error) { reportFailure(error); setFailed(true); }
    finally { setBusy(false); }
  };
  const label = t('Local access');
  const mode = locked ? t('Locked') : t('Open');
  return {
    id: 'local-access', label: status ? label + ' · ' + mode : label,
    panel: <section className="difm-card">
      <h3>{label}</h3>
      {failed && <p role="alert">{t('Could not update local access.')}</p>}
      {status && <>
        <strong>{mode}</strong>
        <p>{locked ? t('Local clients need a token. The browser uses a private cookie.')
          : t('Any program on this computer can call the API. Other websites are blocked.')}</p>
        <button type="button" disabled={busy} onClick={() => void toggle()}>
          {locked ? t('Allow all local programs') : t('Lock local access')}
        </button>
        {locked && (status.mcpToken
          ? <p><label>{t('MCP bearer token for this launch')} <input readOnly value={status.mcpToken} onFocus={(event) => event.target.select()} /></label></p>
          : <p>{t('Open browser Settings for the MCP token.')}</p>)}
      </>}
    </section>,
  };
}
