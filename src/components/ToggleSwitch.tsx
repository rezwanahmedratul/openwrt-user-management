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
  const trackSize = size === 'sm' ? 'h-6 w-10' : 'h-7 w-12';
  const thumbSize = size === 'sm' ? 'h-4 w-4' : 'h-5 w-5';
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
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled) onChange(!checked);
      }}
      className={`relative inline-flex shrink-0 items-center justify-start rounded-full border transition-colors duration-75 ease-out touch-manipulation select-none ${trackSize} ${
        checked
          ? 'border-accent bg-accent'
          : 'border-hairline-strong bg-surface-2'
      } ${disabled ? 'opacity-35 cursor-not-allowed' : 'active:scale-95'}`}
    >
      {/* Expanded 44px touch target */}
      <span aria-hidden="true" className="absolute -inset-2 sm:-inset-1" />
      <span
        aria-hidden="true"
        className={`pointer-events-none inline-block rounded-full transition-transform duration-75 ease-out will-change-transform ${thumbSize} ${translate} ${
          checked ? 'bg-on-accent' : 'bg-ink-muted'
        }`}
      />
    </button>
  );
};
