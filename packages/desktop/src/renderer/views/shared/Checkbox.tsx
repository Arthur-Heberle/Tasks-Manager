import { Icon } from './Icon.js';

/** The square checkbox with rounded corners used on every task. */
export function Checkbox({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      className={`checkbox${checked ? ' checkbox--checked' : ''}`}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        // Keep Space/Enter on the checkbox from also reaching the card.
        if (e.key === ' ' || e.key === 'Enter') e.stopPropagation();
      }}
    >
      <Icon name="check" size={12} className="checkbox__mark" />
    </button>
  );
}
