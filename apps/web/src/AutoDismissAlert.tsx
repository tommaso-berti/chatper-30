import { useEffect, useState } from 'react';
import { Alert, type AlertProps } from '@mui/material';

type AutoDismissAlertProps = AlertProps & {
  durationMs?: number;
  messageKey: string | number;
  onDismiss?: () => void;
};

export function AutoDismissAlert({ durationMs = 6000, messageKey, onDismiss, children, ...props }: AutoDismissAlertProps) {
  const [open, setOpen] = useState(true);
  const { onClose, ...alertProps } = props;

  useEffect(() => {
    setOpen(true);
  }, [messageKey]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      setOpen(false);
      onDismiss?.();
    }, durationMs);
    return () => window.clearTimeout(timer);
  }, [durationMs, onDismiss, open, messageKey]);

  if (!open) return null;
  return <Alert {...alertProps} onClose={(event) => {
    setOpen(false);
    onDismiss?.();
    onClose?.(event);
  }}>{children}</Alert>;
}
