import { forwardRef, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes, useId } from 'react';
import { cn } from '@/lib/utils';

interface Wrap { label?: string; error?: string; hint?: string; required?: boolean; className?: string; children: (id: string) => ReactNode }
export function FieldWrap({ label, error, hint, required, className, children }: Wrap) {
  const id = useId();
  return (
    <div className={className}>
      {label && <label htmlFor={id} className="label">{label}{required && <span className="text-red-500"> *</span>}</label>}
      {children(id)}
      {error ? <p role="alert" className="mt-1 text-xs text-red-600">{error}</p> : hint ? <p className="mt-1 text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}

type Common = { label?: string; error?: string; hint?: string; wrapClass?: string };

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & Common>(
  ({ label, error, hint, wrapClass, className, required, ...rest }, ref) => (
    <FieldWrap label={label} error={error} hint={hint} required={required} className={wrapClass}>
      {(id) => <input id={id} ref={ref} aria-invalid={!!error} className={cn('input', error && 'border-red-400', className)} {...rest} />}
    </FieldWrap>
  ),
);
Input.displayName = 'Input';

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & Common & { options: { value: string; label: string }[]; placeholder?: string }>(
  ({ label, error, hint, wrapClass, className, options, placeholder, required, ...rest }, ref) => (
    <FieldWrap label={label} error={error} hint={hint} required={required} className={wrapClass}>
      {(id) => (
        <select id={id} ref={ref} aria-invalid={!!error} className={cn('input', error && 'border-red-400', className)} {...rest}>
          {placeholder !== undefined && <option value="">{placeholder}</option>}
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      )}
    </FieldWrap>
  ),
);
Select.displayName = 'Select';

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & Common>(
  ({ label, error, hint, wrapClass, className, required, ...rest }, ref) => (
    <FieldWrap label={label} error={error} hint={hint} required={required} className={wrapClass}>
      {(id) => <textarea id={id} ref={ref} rows={3} aria-invalid={!!error} className={cn('input', error && 'border-red-400', className)} {...rest} />}
    </FieldWrap>
  ),
);
Textarea.displayName = 'Textarea';
