import { useT } from '@jini-ai/ui';

export function PriorityField({ name, value }: { name: string; value?: string }) {
  const t = useT();
  return <label>{t('Priority')}<select name={name} defaultValue={value ?? ''}>
    <option value="">{t('No priority')}</option>
    <option value="low">{t('Low priority')}</option>
    <option value="normal">{t('Normal priority')}</option>
    <option value="high">{t('High priority')}</option>
  </select></label>;
}
