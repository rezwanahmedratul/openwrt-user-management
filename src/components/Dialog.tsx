import React, { useRef } from 'react';
import { useDialogA11y } from '../lib/ui-hooks';

interface DialogProps {
  open: boolean;
  onClose: () => void;
  titleId?: string;
  maxWidthClass?: string;
  zIndexClass?: string;
  variant?: 'center' | 'sheet';
  disableClose?: boolean;
  panelClassName?: string;
  children: React.ReactNode;
}

export const Dialog: React.FC<DialogProps> = ({
  open,
  onClose,
  titleId,
  maxWidthClass = 'sm:max-w-md',
  zIndexClass = 'z-50',
  variant = 'sheet',
  disableClose = false,
  panelClassName = '',
  children,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogA11y(open, onClose, panelRef, disableClose);

  if (!open) return null;

  const wrapperClass =
    variant === 'sheet'
      ? `fixed inset-0 ${zIndexClass} flex items-end sm:items-center justify-center sm:p-4`
      : `fixed inset-0 ${zIndexClass} flex items-center justify-center p-4`;

  const panelBase =
    variant === 'sheet'
      ? `relative z-10 w-full ${maxWidthClass} max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl float-surface overflow-hidden outline-none`
      : `relative z-10 w-full ${maxWidthClass} rounded-2xl border border-hairline bg-surface shadow-soft outline-none`;

  return (
    <div className={wrapperClass}>
      <div
        className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`${panelBase} ${panelClassName}`}
      >
        {children}
      </div>
    </div>
  );
};
