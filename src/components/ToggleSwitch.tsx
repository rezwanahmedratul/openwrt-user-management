import React from 'react';

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  label: string;
  size?: 'sm' | 'md';
}

export const ToggleSwitch: React.FC<ToggleSwitchProps> = ({
  checked,
  onChange,
  disabled = false,
  label,
  size = 'md',
}) => {
  const trackSize = size === 'sm' ? 'h-5 w-9' : 'h-6 w-11';
  const thumbSize = size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4';
  const translate = checked
    ? size === 'sm'
      ? 'translate-x-[18px]'
      : 'translate-x-[22px]'
    : 'translate-x-[3px]';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => !disabled && onChange(!checked)}
      className={`relative inline-flex shrink-0 items-center rounded-full border transition-colors duration-150 ${trackSize} ${
        checked
          ? 'border-accent bg-accent'
          : 'border-hairline-strong bg-surface-2'
      } ${disabled ? 'opacity-40 cursor-not-allowed' : 'hover:opacity-90'}`}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none inline-block rounded-full transition-transform duration-150 ${thumbSize} ${translate} ${
          checked ? 'bg-on-accent' : 'bg-ink-muted'
        }`}
      />
    </button>
  );
};
