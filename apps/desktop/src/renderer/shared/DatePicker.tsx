import { useRef } from 'react';
import { useT } from '@jini-ai/ui';
import { IconButton } from './IconButton.tsx';
import './date-picker.css';

export function DatePicker({ date, onSelect, disabled, useTHook = useT }: {
  date: string; onSelect: (date: string) => void; disabled?: boolean; useTHook?: typeof useT;
}) {
  const t = useTHook();
  const picker = useRef<HTMLInputElement>(null);
  return <>
    <input className="difm-native-date-picker" ref={picker} type="date" tabIndex={-1} aria-hidden="true" value={date} disabled={disabled}
      onChange={(event) => onSelect(event.currentTarget.value)} />
    <IconButton icon="calendar-line" label={t('Choose date')} disabled={disabled} onClick={() => picker.current?.showPicker()} />
  </>;
}
