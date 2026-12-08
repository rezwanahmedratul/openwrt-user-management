import React, { useImperativeHandle, useRef } from 'react';
import { parseSmartPaste, type SmartPasteResult } from '../lib/validators';

export interface MacSegmentInputHandle {
  focusFirst: () => void;
}

interface MacSegmentInputProps {
  octets: string[];
  onChange: (nextOctets: string[]) => void;
  onSmartPasteName?: (name: string) => void;
  onSmartPaste?: (parsed: SmartPasteResult) => void;
  disabled?: boolean;
}

export const MacSegmentInput = React.forwardRef<MacSegmentInputHandle, MacSegmentInputProps>(
  ({ octets, onChange, onSmartPasteName, onSmartPaste, disabled = false }, ref) => {
    const inputRefs = useRef<Array<HTMLInputElement | null>>([
      null,
      null,
      null,
      null,
      null,
      null,
    ]);

    useImperativeHandle(ref, () => ({
      focusFirst: () => {
        inputRefs.current[0]?.focus();
        inputRefs.current[0]?.select();
      },
    }));

    const handleBoxChange = (index: number, raw: string) => {
      const cleaned = raw.replace(/[^0-9A-Fa-f]/g, '').toUpperCase();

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
        const prevVal = octets[index - 1] ?? '';
        const nextVal = prevVal.slice(0, -1);
        if (prevVal.length > 0) {
          const next = [...octets];
          next[index - 1] = nextVal;
          onChange(next);
        }
        const prevInput = inputRefs.current[index - 1];
        if (prevInput) {
          prevInput.focus();
          const endPos = nextVal.length;
          window.requestAnimationFrame(() => {
            prevInput.setSelectionRange(endPos, endPos);
          });
        }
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
        if (onSmartPaste) {
          onSmartPaste(parsed);
        } else if (parsed.name && onSmartPasteName) {
          onSmartPasteName(parsed.name);
        }
        inputRefs.current[5]?.focus();
      }
    };

    return (
      <div
        className="flex items-center gap-1 sm:gap-1.5"
        role="group"
        aria-label="MAC address segments"
      >
        {octets.map((val, idx) => (
          <React.Fragment key={idx}>
            <input
              ref={(el) => {
                inputRefs.current[idx] = el;
              }}
              type="text"
              inputMode="text"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={2}
              disabled={disabled}
              aria-label={`MAC octet ${idx + 1}`}
              placeholder="00"
              value={val}
              onChange={(e) => handleBoxChange(idx, e.target.value)}
              onKeyDown={(e) => handleKeyDown(idx, e)}
              onPaste={handlePaste}
              className="w-full min-w-0 h-12 sm:h-11 rounded-xl border border-hairline-strong bg-canvas px-1 text-center font-mono text-sm font-semibold uppercase tracking-wider text-ink placeholder:text-ink-subtle/35 focus:border-brand focus:outline-none! focus-visible:outline-none! transition-colors tabular-nums"
            />
            {idx < 5 && (
              <span
                aria-hidden="true"
                className="font-mono text-sm text-ink-subtle select-none shrink-0"
              >
                :
              </span>
            )}
          </React.Fragment>
        ))}
      </div>
    );
  }
);

MacSegmentInput.displayName = 'MacSegmentInput';
