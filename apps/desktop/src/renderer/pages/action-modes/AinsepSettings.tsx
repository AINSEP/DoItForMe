import { useCallback, useEffect, useState } from 'react';
import { useT } from '@jini-ai/ui';
import type { AinsepStatus } from '../../../contracts/ainsep-browser.ts';
import { invoke } from '../../bridge.ts';

function statusText(status: AinsepStatus) {
  if (!status.enabled) return 'AINSEP is turned off in Agent Plugins.';
  if (!status.installed) return 'AINSEP is not installed.';
  if (!status.compatible) return 'Update AINSEP to browser bridge version 14 or later.';
  if (status.browsers === null) return 'Could not check browser connections. Try refreshing after reconnecting AINSEP.';
  if (!status.browsers.length) return 'AINSEP is installed. Connect Chrome or Firefox in the AINSEP extension.';
  return 'Connected browsers: {browsers}';
}

const browserLabels = { chrome: 'Chrome', chromium: 'Chromium', 'chrome-for-testing': 'Chrome for Testing', firefox: 'Firefox' };

export function AinsepSettings() {
  const t = useT();
  const [status, setStatus] = useState<AinsepStatus>();
  const [checking, setChecking] = useState(true);
  const [failed, setFailed] = useState(false);
  const refresh = useCallback(() => {
    setChecking(true);
    setFailed(false);
    void invoke('browser.ainsep_status', {}).then(setStatus, () => setFailed(true)).finally(() => setChecking(false));
  }, []);

  useEffect(refresh, [refresh]);
  const copy = failed ? 'AINSEP status is unavailable.' : checking ? 'Checking AINSEP…' : status ? statusText(status) : 'AINSEP status is unavailable.';
  const browsers = status?.browsers?.map((name) => browserLabels[name]).join(', ') ?? '';
  return <section className="difm-card difm-action-card" aria-labelledby="ainsep-settings-heading">
    <h3 id="ainsep-settings-heading">{t('AINSEP in Browsers')}</h3>
    <p>{t('First choice for websites in your Chrome or Firefox.')}</p>
    <p role="status">{t(copy, { browsers })}</p>
    <div className="difm-action-runtime">
      {status?.installUrl && <a className="difm-inline-link" href={status.installUrl} target="_blank" rel="noopener noreferrer">{t('How to install')}</a>}
      <button className="difm-button" type="button" disabled={checking} onClick={refresh}>{t('Refresh AINSEP status')}</button>
    </div>
  </section>;
}
