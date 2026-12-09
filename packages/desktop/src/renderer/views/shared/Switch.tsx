import type { ReactNode } from 'react';

/** On/off switch (`role="switch"`). The label is part of the button, so clicking it toggles too. */
export function Switch({
  checked,
  onChange,
  children,
  disabled,
  title,
  className,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
  disabled?: boolean;
  title?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className={`switch${checked ? ' is-on' : ''}${className ? ` ${className}` : ''}`}
      disabled={disabled}
      title={title}
      onClick={() => onChange(!checked)}
    >
      <span className="switch__track" aria-hidden="true">
        <span className="switch__thumb" />
      </span>
      <span className="switch__label">{children}</span>
    </button>
  );
}
