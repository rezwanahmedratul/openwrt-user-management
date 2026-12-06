import React, { useRef } from 'react';
import { parseSmartPaste } from '../lib/validators';

interface MacSegmentInputProps {
  octets: string[];
  onChange: (nextOctets: string[]) => void;
  onSmartPasteName?: (name: string) => void;
  disabled?: boolean;
}

export const MacSegmentInput: React.FC<MacSegmentInputProps> = ({
  octets,
  onChange,
  onSmartPasteName,
  disabled = false,
}) => {
  const inputRefs = useRef<Array<HTMLInputElement | null>>([null, null, null, null, null, null]);

  const handleBoxChange = (index: number, raw: string) => {
    const cleaned = raw.replace(/[^0-9A-Fa-f]/g, '').toUpperCase();

    // Handle multi-char paste or autocomplete directly into a box
    if (cleaned.length > 2) {
      const next = [...octets];
      let cursor = index;
      for (let i = 0; i < cleaned.length && cursor < 6; i += 2) {
        next[cursor] = cleaned.slice(i, i + 2);
        cursor++;
      }
      onChange(next);
      const focusIdx = Math.min(cursor, 5);
      inputRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...octets];
    next[index] = cleaned.slice(0, 2);
    onChange(next);

    if (cleaned.length === 2 && index < 5) {
      inputRefs.current[index + 1]?.focus();
      inputRefs.current[index + 1]?.select();
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && octets[index] === '' && index > 0) {
      e.preventDefault();
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      const input = e.currentTarget;
      if (input.selectionStart === 0) {
        e.preventDefault();
        inputRefs.current[index - 1]?.focus();
      }
    } else if (e.key === 'ArrowRight' && index < 5) {
      const input = e.currentTarget;
      if (input.selectionStart === input.value.length) {
        e.preventDefault();
        inputRefs.current[index + 1]?.focus();
      }
    } else if (e.key === ':' || e.key === '-') {
      e.preventDefault();
      if (index < 5) {
        inputRefs.current[index + 1]?.focus();
      }
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text');
    if (!text) return;
    const parsed = parseSmartPaste(text);
    if (parsed.mac) {
      e.preventDefault();
      onChange(parsed.octets);
      if (parsed.name && onSmartPasteName) {
        onSmartPasteName(parsed.name);
      }
      inputRefs.current[5]?.focus();
    }
  };

  return (
    <div className="flex items-center gap-1 sm:gap-1.5" role="group" aria-label="MAC address 6 hex segments">
      {octets.map((val, idx) => (
        <React.Fragment key={idx}>
          <input
            ref={(el) => {
              inputRefs.current[idx] = el;
            }}
            type="text"
            inputMode="text"
            autoComplete="off"
            spellCheck={false}
            maxLength={2}
            disabled={disabled}
            aria-label={`MAC octet ${idx + 1}`}
            placeholder="00"
            value={val}
            onChange={(e) => handleBoxChange(idx, e.target.value)}
            onKeyDown={(e) => handleKeyDown(idx, e)}
            onPaste={handlePaste}
            className="w-full min-w-0 h-11 rounded-md border border-hairline-strong bg-canvas px-1 text-center font-mono text-sm font-medium uppercase tracking-wider text-ink placeholder:text-ink-subtle/40 focus:border-ink transition-colors tabular-nums"
          />
          {idx < 5 && (
            <span aria-hidden="true" className="font-mono text-sm text-ink-subtle select-none shrink-0">
              :
            </span>
          )}
        </React.Fragment>
      ))}
    </div>
  );
};
