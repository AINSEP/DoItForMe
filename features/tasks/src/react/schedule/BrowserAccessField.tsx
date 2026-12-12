import { useState } from 'react';
import { browserAccessInput, browserAccessDetail, browserAccessOptions, defaultBrowserAccess, type BrowserAccess } from '@difm/contracts';
import type { TaskUi } from '../ui.ts';

export function BrowserAccessField({ ui, initial }: { ui: TaskUi; initial?: BrowserAccess }) {
  const t = ui.useT();
  const [access, setAccess] = useState(initial ?? defaultBrowserAccess);
  return <label>{t('Browser access')}
    <select name="browserAccess" value={access} onChange={(event) => setAccess(browserAccessInput.parse(event.currentTarget.value))}>
      {browserAccessOptions.map(({ value, label }) => <option key={value} value={value}>{t(label)}</option>)}
    </select>
    <small>{t(browserAccessDetail(access, 'schedule.update'))}</small>
  </label>;
}
