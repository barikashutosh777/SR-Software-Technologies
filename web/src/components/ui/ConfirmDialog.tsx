import { useState } from 'react';
import { Modal } from './Modal';
import { Button } from './Button';
import { Textarea } from './Field';

interface Props {
  open: boolean; title: string; message: string; confirmText?: string; danger?: boolean; loading?: boolean;
  requireReason?: boolean; onConfirm: (reason: string) => void; onClose: () => void;
}

/** Destructive actions always go through this dialog; financial ones require a written reason for the audit log. */
export function ConfirmDialog({ open, title, message, confirmText = 'Confirm', danger = true, loading, requireReason, onConfirm, onClose }: Props) {
  const [reason, setReason] = useState('');
  const invalid = requireReason && reason.trim().length < 5;
  return (
    <Modal open={open} onClose={() => { setReason(''); onClose(); }} title={title} size="sm"
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button variant={danger ? 'danger' : 'primary'} loading={loading} disabled={invalid} onClick={() => onConfirm(reason.trim())}>{confirmText}</Button>
      </>}>
      <p className="text-sm text-slate-600">{message}</p>
      {requireReason && <Textarea wrapClass="mt-3" label="Reason" required value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} hint="Minimum 5 characters. Saved in the audit log." />}
    </Modal>
  );
}
