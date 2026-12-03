import './toggle-switch.css';

/** An on/off switch with no visible text: the translated label is its accessible name and tooltip. */
export function ToggleSwitch({ label, checked, disabled, onChange }: {
  label: string; checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void;
}) {
  return <button type="button" role="switch" className="difm-switch" aria-checked={checked} aria-label={label} title={label}
    disabled={disabled} onClick={() => onChange(!checked)}><span className="difm-switch-thumb" aria-hidden="true" /></button>;
}
