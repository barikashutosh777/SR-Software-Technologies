import { z } from 'zod';
import { passwordRules } from '@/lib/security';

export const newPasswordSchema = z.object({
  password: z.string().regex(passwordRules.regex, passwordRules.message),
  confirm: z.string(),
}).refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'Passwords do not match' });

export function PasswordStrength({ value }: { value: string }) {
  const checks = [value.length >= 8, /[a-z]/.test(value) && /[A-Z]/.test(value), /\d/.test(value), /[^A-Za-z0-9]/.test(value)];
  const score = checks.filter(Boolean).length;
  const colors = ['bg-slate-200', 'bg-red-500', 'bg-orange-500', 'bg-yellow-500', 'bg-green-500'];
  return (
    <div className="mt-1 flex gap-1" aria-label={`Password strength ${score} of 4`}>
      {[0, 1, 2, 3].map((i) => <div key={i} className={`h-1.5 flex-1 rounded ${i < score ? colors[score] : 'bg-slate-200'}`} />)}
    </div>
  );
}
